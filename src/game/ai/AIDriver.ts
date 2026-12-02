import type { BuiltTrackData } from '@/game/track/TrackBuilder';
import type { BuiltRacingLine } from '@/game/track/RacingLineBuilder';
import type { DriverInputs, VehicleTelemetryState } from '@/game/physics/types';
import { VehiclePhysicsEngine } from '@/game/physics/VehiclePhysicsEngine';
import { AIBrakingController } from './AIBrakingController';
import {
  type AIDifficultyScaling,
  type AIDriverProfile,
  resolveDifficultyScaling,
} from './AIConfig';
import { AIRacingLine } from './AIRacingLine';
import { AISpeedPlanner } from './AISpeedPlanner';
import { AISteeringController } from './AISteeringController';
import { AIThrottleController } from './AIThrottleController';
import type { AIBehaviourState, AIDebugTelemetry, AIRaceStartState } from './AITelemetry';

/**
 * Deterministic PRNG (Mulberry32) so AI personalities and mistakes are reproducible.
 */
function createSeededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s += 0x6d2b79f5;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface AIDecisionContext {
  targetLateralOffsetM: number;
  speedMultiplier?: number;
  trafficSpeedCapMs: number | null;
  behaviour: AIBehaviourState;
  raceStartState?: AIRaceStartState;
  gridHold?: boolean;
  launchHoldInputs?: boolean;
  trackProgressM?: number;
  nearbyVehicleId: string | null;
  nearbyDistanceM: number | null;
  overtakingState: AIDebugTelemetry['overtakingState'];
  defensiveState: AIDebugTelemetry['defensiveState'];
  collisionRisk: number;
  recoveryActive: boolean;
  emergencyBrake: number;
  overrideSteer: number | null;
  overrideReverse: number;
}

/**
 * Individual AI competitor driven exclusively through VehiclePhysicsEngine
 * via control inputs (steer, throttle, brake, reverse).
 */
export class AIDriver {
  public readonly profile: AIDriverProfile;
  public readonly physics: VehiclePhysicsEngine;
  public readonly racingLine: AIRacingLine;

  private readonly speedPlanner = new AISpeedPlanner();
  private readonly steeringCtrl = new AISteeringController();
  private readonly brakingCtrl = new AIBrakingController();
  private readonly throttleCtrl = new AIThrottleController();
  private readonly rng: () => number;

  private difficulty: AIDifficultyScaling;
  private mistakesEnabled = true;
  private decisionTimerSec = 0;
  private mistakeTimerSec = 0;
  private activeMistakeBias = 0;
  private lastInputs: DriverInputs = { throttle: 0, brake: 0, reverse: 0, steer: 0 };
  private lastTelemetry: VehicleTelemetryState;
  private lastDebug: AIDebugTelemetry;

  constructor(
    profile: AIDriverProfile,
    trackData: BuiltTrackData,
    builtLine: BuiltRacingLine,
    difficulty = 50,
    seedOffset = 1,
  ) {
    this.profile = profile;
    this.physics = new VehiclePhysicsEngine(trackData);
    // AI uses physics directly with Stability Control 'low' at lower difficulties for smooth racing
    this.difficulty = resolveDifficultyScaling(difficulty);
    this.physics.setDrivingAssistSettings({
      preset: 'off',
      steering: 'off',
      braking: 'off',
      throttle: 'off',
      stabilityControl: difficulty < 70 ? 'low' : 'off',
      correctionStrength: 1.0,
      manualOverride: true,
    });
    this.racingLine = new AIRacingLine(builtLine);
    this.rng = createSeededRng(profile.number * 7919 + seedOffset * 131);

    this.lastTelemetry = this.physics.stepFrame(0, this.lastInputs);
    this.lastDebug = {
      driverId: profile.id,
      abbr: profile.abbr,
      behaviour: 'racing',
      raceStartState: 'GRID_HOLD',
      gridHold: false,
      gear: 1,
      signedLongVelMs: 0,
      reverseInput: 0,
      headingErrorRad: 0,
      trackProgressM: 0,
      targetSpeedKmh: 0,
      actualSpeedKmh: 0,
      steerInput: 0,
      throttleInput: 0,
      brakeInput: 0,
      racingLineDeviationM: 0,
      targetLateralOffsetM: 0,
      nearbyVehicleId: null,
      nearbyDistanceM: null,
      overtakingState: 'none',
      defensiveState: 'none',
      collisionRisk: 0,
      recoveryActive: false,
      targetWorldPoint: [0, 0, 0],
    };
  }

  public setDifficulty(difficulty: number, mistakesEnabled: boolean): void {
    this.difficulty = resolveDifficultyScaling(difficulty);
    this.mistakesEnabled = mistakesEnabled;
    this.physics.setDrivingAssistSettings({
      preset: 'off',
      steering: 'off',
      braking: 'off',
      throttle: 'off',
      stabilityControl: difficulty < 70 ? 'low' : 'off',
      correctionStrength: 1.0,
      manualOverride: true,
    });
  }

  public setGridSlot(position: [number, number, number], rotationY: number): void {
    this.physics.setGridSpawn(position, rotationY);
    this.reset();
  }

  public reset(): void {
    this.physics.resetToGrid();
    this.racingLine.reset();
    this.steeringCtrl.reset();
    this.brakingCtrl.reset();
    this.throttleCtrl.reset();
    this.decisionTimerSec = 0;
    this.mistakeTimerSec = 0;
    this.activeMistakeBias = 0;
    this.lastInputs = { throttle: 0, brake: 0, reverse: 0, steer: 0 };
    this.lastTelemetry = this.physics.stepFrame(0, this.lastInputs);
  }

  public step(
    dt: number,
    decisionCtx?: AIDecisionContext,
  ): VehicleTelemetryState {
    const world = this.physics.getWorldState();
    const speedMs = this.physics.getSpeedMs();

    const ctx: AIDecisionContext = decisionCtx ?? {
      targetLateralOffsetM: 0,
      trafficSpeedCapMs: null,
      behaviour: 'racing',
      nearbyVehicleId: null,
      nearbyDistanceM: null,
      overtakingState: 'none',
      defensiveState: 'none',
      collisionRisk: 0,
      recoveryActive: false,
      emergencyBrake: 0,
      overrideSteer: null,
      overrideReverse: 0,
    };

    // Occasional believable mistakes based on difficulty & driver consistency
    this.mistakeTimerSec += dt;
    if (this.mistakesEnabled && this.mistakeTimerSec >= 2.5) {
      this.mistakeTimerSec = 0;
      const roll = this.rng();
      const prob = this.difficulty.mistakeRate * (1.15 - this.profile.consistency * 0.7);
      if (roll < prob) {
        // Small early/late braking or line-apex imperfection
        this.activeMistakeBias = (this.rng() - 0.45) * 1.4;
      } else {
        this.activeMistakeBias *= 0.25;
      }
    } else if (!this.mistakesEnabled) {
      this.activeMistakeBias = 0;
    }

    const lineState = this.racingLine.update(
      world.posX,
      world.posZ,
      world.yaw,
      speedMs,
      ctx.targetLateralOffsetM + (this.mistakesEnabled ? this.activeMistakeBias * 0.55 : 0),
    );

    // Run high-level speed planning at 20 Hz (every 50ms) to optimize CPU on full grids
    this.decisionTimerSec += dt;
    let targetSpeedMs = lineState.nearestSample.targetSpeedMs * this.difficulty.speedFactor;
    let requiredBrake = 0;

    if (ctx.launchHoldInputs) {
      targetSpeedMs = 0;
      this.lastInputs = {
        throttle: 0.35,
        brake: 0,
        reverse: 0,
        steer: 0,
      };
    } else {
      const plan = this.speedPlanner.plan(
        speedMs,
        this.racingLine.getRacingLine(),
        lineState,
        this.difficulty,
        this.profile,
        ctx.trafficSpeedCapMs,
        this.activeMistakeBias,
      );
      targetSpeedMs = plan.targetSpeedMs * (ctx.speedMultiplier ?? 1.0);
      requiredBrake = Math.max(plan.requiredBrake01, ctx.emergencyBrake);
      if (this.decisionTimerSec >= 0.05) {
        this.decisionTimerSec = 0;
      }

      const steer =
        ctx.overrideSteer !== null
          ? ctx.overrideSteer
          : this.steeringCtrl.compute(
              dt,
              world.posX,
              world.posZ,
              world.yaw,
              speedMs,
              lineState,
              this.difficulty.lineAccuracy,
              requiredBrake,
            );

      const safeReverse = ctx.recoveryActive ? ctx.overrideReverse : 0;
      const brake = safeReverse > 0.1 ? 0 : this.brakingCtrl.compute(dt, requiredBrake);
      const throttle =
        safeReverse > 0.1
          ? 0
          : this.throttleCtrl.compute(
              dt,
              speedMs,
              targetSpeedMs,
              brake,
              Math.abs(steer),
              Math.min(1.0, 0.88 + this.difficulty.speedFactor * 0.12),
            );

      this.lastInputs = {
        throttle,
        brake,
        reverse: safeReverse,
        steer,
      };
    }

    this.lastTelemetry = this.physics.stepFrame(dt, this.lastInputs);
    const postWorld = this.physics.getWorldState();
    const fwdX = -Math.sin(postWorld.yaw);
    const fwdZ = -Math.cos(postWorld.yaw);
    const signedLongVelMs = postWorld.velX * fwdX + postWorld.velZ * fwdZ;

    this.lastDebug = {
      driverId: this.profile.id,
      abbr: this.profile.abbr,
      behaviour: ctx.behaviour,
      raceStartState: ctx.raceStartState ?? 'NORMAL_RACING',
      gridHold: Boolean(ctx.gridHold),
      gear: this.lastTelemetry.gear,
      signedLongVelMs,
      reverseInput: this.lastInputs.reverse,
      headingErrorRad: lineState.headingErrorRad,
      trackProgressM: ctx.trackProgressM ?? 0,
      targetSpeedKmh: targetSpeedMs * 3.6,
      actualSpeedKmh: this.lastTelemetry.speedKmh,
      steerInput: this.lastInputs.steer,
      throttleInput: this.lastInputs.throttle,
      brakeInput: this.lastInputs.brake,
      racingLineDeviationM: lineState.crossTrackErrorM,
      targetLateralOffsetM: ctx.targetLateralOffsetM,
      nearbyVehicleId: ctx.nearbyVehicleId,
      nearbyDistanceM: ctx.nearbyDistanceM,
      overtakingState: ctx.overtakingState,
      defensiveState: ctx.defensiveState,
      collisionRisk: ctx.collisionRisk,
      recoveryActive: ctx.recoveryActive,
      targetWorldPoint: [
        lineState.lookAheadPoint.x,
        lineState.lookAheadPoint.y,
        lineState.lookAheadPoint.z,
      ],
    };

    return this.lastTelemetry;
  }

  public getTelemetry(): VehicleTelemetryState {
    return this.lastTelemetry;
  }

  public getDebugTelemetry(): AIDebugTelemetry {
    return this.lastDebug;
  }
}

