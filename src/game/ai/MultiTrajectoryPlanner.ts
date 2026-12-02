import * as THREE from 'three';
import type { AIDifficultyScaling, AIDriverProfile } from './AIConfig';
import type { AIBehaviourState, AIDebugTelemetry } from './AITelemetry';
import {
  evaluateLaneRisk,
  type PredictiveTrafficSummary,
  type SharedVehicleSnapshot,
} from './PredictiveTraffic';

export type TrajectoryKind =
  | 'optimal'
  | 'inside'
  | 'outside'
  | 'defensive'
  | 'following'
  | 'switchback'
  | 'early-apex'
  | 'late-apex'
  | 'avoidance';

export interface PlannedTrajectory {
  kind: TrajectoryKind;
  targetLateralOffsetM: number;
  speedMultiplier: number;
  trafficSpeedCapMs: number | null;
  emergencyBrake: number;
  behaviour: AIBehaviourState;
  overtakingState: AIDebugTelemetry['overtakingState'];
  defensiveState: AIDebugTelemetry['defensiveState'];
  collisionRisk: number;
}

/**
 * Multi-trajectory planner & risk-based scorer.
 * Evaluates 7 smooth candidate track-relative paths (optimal, inside, outside,
 * defensive, following, switchback, avoidance) with hysteresis, side-by-side
 * space reservation, and first-corner lane discipline.
 */
export class MultiTrajectoryPlanner {
  private committedKind: TrajectoryKind = 'optimal';
  private commitmentTimerSec = 0;
  private smoothedOffsetM = 0;
  private defensiveSwitchesThisStraight = 0;
  private lastCornerSign = 0;

  public reset(initialOffsetM = 0): void {
    this.committedKind = 'optimal';
    this.smoothedOffsetM = initialOffsetM;
    this.commitmentTimerSec = 0;
    this.defensiveSwitchesThisStraight = 0;
    this.lastCornerSign = 0;
  }

  public plan(
    dt: number,
    ego: SharedVehicleSnapshot,
    others: SharedVehicleSnapshot[],
    traffic: PredictiveTrafficSummary,
    totalTrackLengthM: number,
    upcomingCornerSign: number,
    optimalLineOffsetM: number,
    raceElapsedSec: number,
    initialGridOffsetM: number,
    difficulty: AIDifficultyScaling,
    profile: AIDriverProfile,
    isBraking: boolean,
  ): PlannedTrajectory {
    if (this.commitmentTimerSec > 0) {
      this.commitmentTimerSec = Math.max(0, this.commitmentTimerSec - dt);
    }
    if (upcomingCornerSign !== 0 && upcomingCornerSign !== this.lastCornerSign) {
      this.defensiveSwitchesThisStraight = 0;
      this.lastCornerSign = upcomingCornerSign;
    }

    const maxSafeLat = Math.max(1.6, ego.trackHalfWidthM - 1.95);
    const insideSign = upcomingCornerSign !== 0 ? -upcomingCornerSign : -1;
    const outsideSign = -insideSign;
    const hasAhead = Boolean(traffic.carAhead && traffic.carAhead.longDistM < 42);
    const paceAdvantage =
      Boolean(traffic.carAhead) &&
      (traffic.carAhead!.closingSpeedMs > 0.6 ||
        traffic.carAhead!.braking01 > 0.25 ||
        ego.speedMs > traffic.carAhead!.speedMs + 1.2);

    // Build candidate trajectories in track-relative lateral coordinates
    const candidates: Array<{
      kind: TrajectoryKind;
      offsetM: number;
      speedMult: number;
      baseScore: number;
    }> = [
      {
        kind: 'optimal',
        offsetM: THREE.MathUtils.clamp(optimalLineOffsetM, -maxSafeLat, maxSafeLat),
        speedMult: 1.0,
        // Optimal is preferred in clean air, but yields when a slower car blocks the lane ahead
        baseScore: hasAhead && paceAdvantage ? 14 : 21,
      },
      {
        kind: 'inside',
        offsetM: THREE.MathUtils.clamp(insideSign * 2.55, -maxSafeLat, maxSafeLat),
        speedMult: upcomingCornerSign !== 0 ? 0.915 : 0.99,
        baseScore: 13 + profile.aggression * 5 + profile.overtakingAbility * 4,
      },
      {
        kind: 'outside',
        offsetM: THREE.MathUtils.clamp(outsideSign * 2.65, -maxSafeLat, maxSafeLat),
        speedMult: upcomingCornerSign !== 0 ? 0.94 : 0.99,
        baseScore: 13 + profile.racecraft * 4 + profile.riskTolerance * 3,
      },
      {
        kind: 'early-apex',
        offsetM: THREE.MathUtils.clamp(
          optimalLineOffsetM * 0.55 + insideSign * 1.65,
          -maxSafeLat,
          maxSafeLat,
        ),
        speedMult: 0.965,
        baseScore: 11 + profile.aggression * 4,
      },
      {
        kind: 'late-apex',
        offsetM: THREE.MathUtils.clamp(
          optimalLineOffsetM * 0.55 + outsideSign * 1.75,
          -maxSafeLat,
          maxSafeLat,
        ),
        speedMult: 0.985,
        baseScore: 11 + profile.consistency * 4,
      },
    ];

    // Defensive candidate (only when not braking, not alongside, and <= 1 move per straight)
    if (
      !isBraking &&
      !traffic.alongsideLeft &&
      !traffic.alongsideRight &&
      this.defensiveSwitchesThisStraight < 1 &&
      traffic.carBehind &&
      traffic.carBehind.longDistM > -26 &&
      traffic.carBehind.closingSpeedMs > 1.0
    ) {
      candidates.push({
        kind: 'defensive',
        offsetM: THREE.MathUtils.clamp(insideSign * 2.4, -maxSafeLat, maxSafeLat),
        speedMult: 0.975,
        baseScore: 15 + difficulty.defensiveAwareness * profile.defensiveAbility * 14,
      });
    }

    // Following / switchback / avoidance when a slower car is ahead
    if (traffic.carAhead) {
      const aheadLat = traffic.carAhead.lateralOffsetM;
      candidates.push({
        kind: 'following',
        offsetM: THREE.MathUtils.clamp(aheadLat, -maxSafeLat, maxSafeLat),
        speedMult: 0.96,
        baseScore: paceAdvantage ? 7 : 12,
      });

      // Switchback: opposite lateral side of car ahead to maximize corner exit
      const switchSide = aheadLat >= 0 ? -1 : 1;
      candidates.push({
        kind: 'switchback',
        offsetM: THREE.MathUtils.clamp(switchSide * 3.1, -maxSafeLat, maxSafeLat),
        speedMult: 0.98,
        baseScore: 15 + profile.racecraft * 8 + (traffic.carAhead.braking01 > 0.2 ? 4 : 0),
      });

      // Avoidance: widest open lateral space
      const leftClear = aheadLat - -maxSafeLat;
      const rightClear = maxSafeLat - aheadLat;
      const avoidOffset = leftClear >= rightClear ? -maxSafeLat + 0.35 : maxSafeLat - 0.35;
      candidates.push({
        kind: 'avoidance',
        offsetM: avoidOffset,
        speedMult: 0.94,
        baseScore: 10,
      });
    }

    let best = {
      kind: 'optimal' as TrajectoryKind,
      offsetM: optimalLineOffsetM,
      speedMult: 1.0,
      score: -Infinity,
      risk: 0,
      speedCapMs: traffic.trafficSpeedCapMs as number | null,
    };

    const isRaceStartPack = raceElapsedSec < 5.0;

    for (const cand of candidates) {
      const evalRes = evaluateLaneRisk(ego, cand.offsetM, others, totalTrackLengthM);

      // Hard constraint: if car is alongside, NEVER pick a lane that crosses into its lateral band
      if (traffic.alongsideLeft && cand.offsetM < ego.lateralOffsetM - 0.4) {
        continue;
      }
      if (traffic.alongsideRight && cand.offsetM > ego.lateralOffsetM + 0.4) {
        continue;
      }

      let score = cand.baseScore;

      // Race start lane discipline: prefer holding grid lane during opening 5 seconds
      if (isRaceStartPack) {
        score -= Math.abs(cand.offsetM - initialGridOffsetM) * 4.5;
      }

      // Risk & occupancy penalty (scaled by driver aggression & risk tolerance)
      const riskWeight = 115 - profile.aggression * 28 - profile.riskTolerance * 18;
      score -= evalRes.risk * riskWeight;
      if (evalRes.blocked) score -= 70;

      // Speed advantage & free-air passing lane bonus
      if (evalRes.speedCapMs === null && traffic.carAhead && traffic.carAhead.longDistM < 40) {
        score +=
          (14 + (paceAdvantage ? 8 : 0)) *
          difficulty.overtakingDesire *
          profile.overtakingAbility;
      } else if (evalRes.speedCapMs !== null) {
        score -= Math.max(0, ego.speedMs - evalRes.speedCapMs) * 1.65;
      }

      // Steering effort penalty (avoid abrupt cross-track jumps)
      score -= Math.abs(cand.offsetM - this.smoothedOffsetM) * 1.4;

      // Hysteresis bonus to prevent left-right trajectory oscillation
      if (this.commitmentTimerSec > 0 && cand.kind === this.committedKind) {
        score += 18;
      }

      if (score > best.score) {
        best = {
          kind: cand.kind,
          offsetM: cand.offsetM,
          speedMult: cand.speedMult,
          score,
          risk: evalRes.risk,
          speedCapMs: evalRes.speedCapMs,
        };
      }
    }

    // Update commitment & defensive move counter
    if (best.kind !== this.committedKind) {
      if (best.kind === 'defensive') {
        this.defensiveSwitchesThisStraight += 1;
      }
      this.committedKind = best.kind;
      if (
        best.kind === 'inside' ||
        best.kind === 'outside' ||
        best.kind === 'switchback' ||
        best.kind === 'early-apex' ||
        best.kind === 'late-apex'
      ) {
        this.commitmentTimerSec = 1.75;
      }
    }

    // Smooth lateral transition (2.8 m/s max lateral shift rate)
    const maxStep = 2.8 * dt;
    this.smoothedOffsetM += THREE.MathUtils.clamp(
      best.offsetM - this.smoothedOffsetM,
      -maxStep,
      maxStep,
    );

    // Map trajectory kind to telemetry states
    let behaviour: AIBehaviourState = 'racing';
    let overtakingState: AIDebugTelemetry['overtakingState'] = 'none';
    let defensiveState: AIDebugTelemetry['defensiveState'] = 'none';

    if (best.kind === 'defensive') {
      behaviour = 'defending';
      defensiveState = 'covering-inside';
    } else if (best.kind === 'following') {
      behaviour = 'following';
    } else if (best.kind === 'avoidance' || best.risk > 0.55) {
      behaviour = 'avoiding';
    } else if (
      traffic.carAhead &&
      (best.kind === 'inside' || best.kind === 'outside' || best.kind === 'switchback')
    ) {
      behaviour = 'overtaking';
      overtakingState =
        best.offsetM < traffic.carAhead.lateralOffsetM ? 'passing-left' : 'passing-right';
    }

    // Note: relative offset to apply on top of base racing line
    const deltaFromOptimal = this.smoothedOffsetM - optimalLineOffsetM;

    return {
      kind: best.kind,
      targetLateralOffsetM: deltaFromOptimal,
      speedMultiplier: best.speedMult,
      trafficSpeedCapMs: best.speedCapMs,
      emergencyBrake: Math.max(traffic.emergencyBrake, best.risk > 0.85 ? 0.65 : 0),
      behaviour,
      overtakingState,
      defensiveState,
      collisionRisk: Math.max(traffic.collisionRisk, best.risk),
    };
  }
}
