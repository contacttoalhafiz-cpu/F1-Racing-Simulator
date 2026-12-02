import * as THREE from 'three';
import { buildRacingLine } from '@/game/track/RacingLineBuilder';
import type { BuiltTrackData } from '@/game/track/TrackBuilder';
import type { VehicleTelemetryState } from '@/game/physics/types';
import { VehiclePhysicsEngine } from '@/game/physics/VehiclePhysicsEngine';
import {
  RacePositionTracker,
  type RaceStandingEntry,
} from '@/game/race/RacePositionTracker';
import { resolveMultiCarCollisions, type CollidableCarProxy } from './AICollisionAvoidance';
import { AI_DRIVER_ROSTER } from './AIConfig';
import { AIDriver, type AIDecisionContext } from './AIDriver';
import { MultiTrajectoryPlanner } from './MultiTrajectoryPlanner';
import {
  buildSharedVehicleSnapshot,
  evaluatePredictiveTraffic,
  type SharedVehicleSnapshot,
} from './PredictiveTraffic';
import { AIRecovery } from './AIRecovery';
import type { AIDebugTelemetry, AIRaceStartState } from './AITelemetry';
import type { RaceSessionController } from '@/game/race/RaceSessionController';

export interface AIOpponentRuntime {
  driver: AIDriver;
  planner: MultiTrajectoryPlanner;
  recovery: AIRecovery;
  telemetry: VehicleTelemetryState;
  debug: AIDebugTelemetry;
  gridSlot: number;
  initialGridLateralM: number;
  postReactionSec: number;
}

export interface AIManagerConfig {
  enabled: boolean;
  opponentCount: number; // 0, 5, 10, 15, 19
  difficulty: number; // 0..110
  playerGridSlot: number; // 1..20
  mistakesEnabled: boolean;
}

export interface MinimapCompetitorDot {
  id: string;
  x: number;
  z: number;
  yaw: number;
  color: string;
  isPlayer: boolean;
  abbr: string;
}

/**
 * Orchestrates up to 19 AI opponents alongside the player vehicle:
 * staggered grid placement, traffic/overtaking/defending/recovery decisions,
 * 2-circle multi-car collisions, and shared race standings.
 */
export class AIManager {
  private readonly trackData: BuiltTrackData;
  private readonly positionTracker: RacePositionTracker;
  private readonly builtLine;
  private readonly tempVec = new THREE.Vector3();

  private opponents: AIOpponentRuntime[] = [];
  private config: AIManagerConfig;
  private standings: RaceStandingEntry[] = [];
  private standingsTimerSec = 0;
  private raceElapsedSec = 0;

  constructor(trackData: BuiltTrackData, config: AIManagerConfig) {
    this.trackData = trackData;
    this.builtLine = buildRacingLine(trackData);
    this.positionTracker = new RacePositionTracker(trackData);
    this.config = { ...config };
    this.rebuildGrid(config);
  }

  public getConfig(): AIManagerConfig {
    return { ...this.config };
  }

  public rebuildGrid(config: AIManagerConfig): void {
    this.config = { ...config };
    const count = config.enabled
      ? Math.max(0, Math.min(AI_DRIVER_ROSTER.length, config.opponentCount))
      : 0;

    // Assign grid slots 1..N+1, reserving playerGridSlot for player
    const totalCars = count + 1;
    const clampedPlayerSlot = Math.max(1, Math.min(totalCars, config.playerGridSlot));
    const aiSlots: number[] = [];
    for (let s = 1; s <= totalCars; s++) {
      if (s !== clampedPlayerSlot) aiSlots.push(s);
    }

    this.opponents = [];
    for (let i = 0; i < count; i++) {
      const profile = AI_DRIVER_ROSTER[i];
      const slotNum = aiSlots[i];
      const gridTransform =
        this.trackData.startingGrid[slotNum - 1] ?? this.trackData.startingGrid[0];

      const driver = new AIDriver(
        profile,
        this.trackData,
        this.builtLine,
        config.difficulty,
        i + 1,
      );
      driver.setDifficulty(config.difficulty, config.mistakesEnabled);
      driver.setGridSlot(gridTransform.position, gridTransform.rotationY);
      this.tempVec.set(gridTransform.position[0], 0, gridTransform.position[2]);
      const gridNearest = this.trackData.getNearestCentrelinePoint(this.tempVec);
      const planner = new MultiTrajectoryPlanner();
      planner.reset(gridNearest.lateralOffset);

      this.opponents.push({
        driver,
        planner,
        recovery: new AIRecovery(),
        telemetry: driver.getTelemetry(),
        debug: driver.getDebugTelemetry(),
        gridSlot: slotNum,
        initialGridLateralM: gridNearest.lateralOffset,
        postReactionSec: 0,
      });
    }
    this.standings = [];
    this.raceElapsedSec = 0;
  }

  public getPlayerSpawn(): { position: [number, number, number]; rotationY: number } {
    if (!this.config.enabled || this.opponents.length === 0) {
      return this.trackData.carSpawn;
    }
    const totalCars = this.opponents.length + 1;
    const slot = Math.max(1, Math.min(totalCars, this.config.playerGridSlot));
    const grid = this.trackData.startingGrid[slot - 1] ?? this.trackData.carSpawn;
    return { position: grid.position, rotationY: grid.rotationY };
  }

  public updateSettings(config: AIManagerConfig): boolean {
    const needsRebuild =
      config.enabled !== this.config.enabled ||
      config.opponentCount !== this.config.opponentCount ||
      config.playerGridSlot !== this.config.playerGridSlot;

    if (needsRebuild) {
      this.rebuildGrid(config);
      return true;
    }

    this.config = { ...config };
    for (const opp of this.opponents) {
      opp.driver.setDifficulty(config.difficulty, config.mistakesEnabled);
    }
    return false;
  }

  public resetAll(): void {
    for (const opp of this.opponents) {
      opp.driver.reset();
      opp.planner.reset(opp.initialGridLateralM);
      opp.recovery.reset();
      opp.postReactionSec = 0;
      opp.telemetry = opp.driver.getTelemetry();
      opp.debug = opp.driver.getDebugTelemetry();
    }
    this.standings = [];
    this.standingsTimerSec = 0;
    this.raceElapsedSec = 0;
  }

  public step(
    dt: number,
    playerPhysics: VehiclePhysicsEngine,
    playerTelemetry: VehicleTelemetryState,
    raceController: RaceSessionController | null = null,
  ): void {
    if (!this.config.enabled || this.opponents.length === 0) {
      playerPhysics.setSlipstreamDragScale(1.0);
      playerPhysics.setAssistTrafficContext(null, [], this.trackData.totalLength);
      return;
    }

    this.raceElapsedSec += dt;
    const totalLength = this.trackData.totalLength;

    // 1. Build synchronized shared snapshot for player + all AI (prevents update-order bias)
    const playerWorld = playerPhysics.getWorldState();
    this.tempVec.set(playerWorld.posX, 0, playerWorld.posZ);
    const playerNearest = this.trackData.getNearestCentrelinePoint(this.tempVec);
    const playerHalfW = this.trackData.getTrackWidthAtDistance(playerNearest.distance) * 0.5;

    const snapshots: SharedVehicleSnapshot[] = [
      buildSharedVehicleSnapshot(
        'player',
        true,
        playerWorld.posX,
        playerWorld.posZ,
        playerWorld.velX,
        playerWorld.velZ,
        playerWorld.yaw,
        playerTelemetry.speedMs,
        playerTelemetry.longitudinalG * 9.81,
        playerTelemetry.brake,
        playerNearest.distance,
        playerNearest.lateralOffset,
        playerHalfW,
      ),
    ];

    for (const opp of this.opponents) {
      const w = opp.driver.physics.getWorldState();
      this.tempVec.set(w.posX, 0, w.posZ);
      const nearest = this.trackData.getNearestCentrelinePoint(this.tempVec);
      const halfW = this.trackData.getTrackWidthAtDistance(nearest.distance) * 0.5;
      snapshots.push(
        buildSharedVehicleSnapshot(
          opp.driver.profile.id,
          false,
          w.posX,
          w.posZ,
          w.velX,
          w.velZ,
          w.yaw,
          opp.telemetry.speedMs,
          opp.telemetry.longitudinalG * 9.81,
          opp.telemetry.brake,
          nearest.distance,
          nearest.lateralOffset,
          halfW,
        ),
      );
    }

    // 2. Apply physically plausible slipstream drag reduction equally to player & AI
    const computeSlipstreamScale = (ego: SharedVehicleSnapshot): number => {
      if (ego.speedMs < 25) return 1.0;
      let bestDragScale = 1.0;
      const halfLen = totalLength * 0.5;
      for (const other of snapshots) {
        if (other.id === ego.id) continue;
        let dLong = other.trackDistanceM - ego.trackDistanceM;
        if (dLong > halfLen) dLong -= totalLength;
        if (dLong < -halfLen) dLong += totalLength;
        if (dLong > 6 && dLong < 32 && Math.abs(other.lateralOffsetM - ego.lateralOffsetM) < 1.8) {
          const distFactor = 1 - Math.abs(dLong - 16) / 18;
          const scale = 1 - Math.max(0, distFactor) * 0.13; // Up to 13% drag reduction
          if (scale < bestDragScale) bestDragScale = scale;
        }
      }
      return bestDragScale;
    };

    playerPhysics.setSlipstreamDragScale(computeSlipstreamScale(snapshots[0]));
    playerPhysics.setAssistTrafficContext(snapshots[0], snapshots, totalLength);

    const diffScaling = this.opponents[0]?.driver['difficulty'];

    // 3. Evaluate multi-trajectory racecraft for each AI driver from the shared snapshot
    const lightsOut = raceController ? raceController.getSnapshot().lightsOut : true;
    for (let i = 0; i < this.opponents.length; i++) {
      const opp = this.opponents[i];
      const ego = snapshots[i + 1];
      opp.driver.physics.setSlipstreamDragScale(computeSlipstreamScale(ego));

      const aiGridHold = raceController
        ? raceController.isAiGridHoldActive(opp.driver.profile.id)
        : false;

      const lineState = opp.driver.racingLine.update(
        ego.posX,
        ego.posZ,
        ego.yaw,
        ego.speedMs,
        0,
      );

      const traffic = evaluatePredictiveTraffic(ego, snapshots, totalLength);

      let decisionCtx: AIDecisionContext;
      if (aiGridHold) {
        opp.recovery.reset();
        opp.postReactionSec = 0;
        const holdState: AIRaceStartState = lightsOut
          ? 'WAITING_FOR_REACTION'
          : 'GRID_HOLD';
        decisionCtx = {
          targetLateralOffsetM: opp.initialGridLateralM,
          speedMultiplier: 1.0,
          trafficSpeedCapMs: null,
          behaviour: 'racing',
          raceStartState: holdState,
          gridHold: true,
          launchHoldInputs: true,
          trackProgressM: ego.trackDistanceM,
          nearbyVehicleId: traffic.nearestId,
          nearbyDistanceM: traffic.nearestDistM,
          overtakingState: 'none',
          defensiveState: 'none',
          collisionRisk: 0,
          recoveryActive: false,
          emergencyBrake: 0,
          overrideSteer: 0,
          overrideReverse: 0,
        };
      } else {
        opp.postReactionSec += dt;
        const inLaunchPhase = opp.postReactionSec < 2.4 && ego.speedMs < 50;
        const allowRecovery = !inLaunchPhase;
        const recovery = opp.recovery.update(
          dt,
          ego.speedMs,
          lineState.crossTrackErrorM,
          lineState.headingErrorRad,
          allowRecovery,
        );

        if (recovery.active) {
          decisionCtx = {
            targetLateralOffsetM: recovery.desiredLateralOffsetM ?? 0,
            speedMultiplier: 0.9,
            trafficSpeedCapMs: traffic.trafficSpeedCapMs,
            behaviour: 'recovering',
            raceStartState: 'RECOVERY',
            gridHold: false,
            launchHoldInputs: false,
            trackProgressM: ego.trackDistanceM,
            nearbyVehicleId: traffic.nearestId,
            nearbyDistanceM: traffic.nearestDistM,
            overtakingState: 'none',
            defensiveState: 'none',
            collisionRisk: traffic.collisionRisk,
            recoveryActive: true,
            emergencyBrake: traffic.emergencyBrake,
            overrideSteer: recovery.overrideSteer,
            overrideReverse: recovery.overrideReverse,
          };
        } else if (inLaunchPhase) {
          const laneBlend = Math.min(1, Math.max(0, (opp.postReactionSec - 0.9) / 1.5));
          const maxShift = Math.max(0.5, ego.trackHalfWidthM - 1.3);
          const safeGridOffset = THREE.MathUtils.clamp(
            opp.initialGridLateralM,
            -maxShift,
            maxShift,
          );
          const planned = opp.planner.plan(
            dt,
            ego,
            snapshots,
            traffic,
            totalLength,
            lineState.upcomingCornerSign,
            lineState.nearestSample.lateralOffset,
            this.raceElapsedSec,
            opp.initialGridLateralM,
            diffScaling,
            opp.driver.profile,
            opp.telemetry.brake > 0.25,
          );
          const blendedOffset =
            safeGridOffset * (1 - laneBlend) + planned.targetLateralOffsetM * laneBlend;
          const startState: AIRaceStartState =
            opp.postReactionSec < 0.9
              ? 'LAUNCH'
              : traffic.collisionRisk > 0.35
                ? 'START_TRAFFIC'
                : 'GRID_LANE_FOLLOW';

          decisionCtx = {
            targetLateralOffsetM: blendedOffset,
            speedMultiplier: planned.speedMultiplier,
            trafficSpeedCapMs: planned.trafficSpeedCapMs,
            behaviour: traffic.collisionRisk > 0.35 ? 'following' : 'racing',
            raceStartState: startState,
            gridHold: false,
            launchHoldInputs: false,
            trackProgressM: ego.trackDistanceM,
            nearbyVehicleId: traffic.nearestId,
            nearbyDistanceM: traffic.nearestDistM,
            overtakingState: planned.overtakingState,
            defensiveState: 'none',
            collisionRisk: planned.collisionRisk,
            recoveryActive: false,
            emergencyBrake: planned.emergencyBrake,
            overrideSteer: null,
            overrideReverse: 0,
          };
        } else {
          const planned = opp.planner.plan(
            dt,
            ego,
            snapshots,
            traffic,
            totalLength,
            lineState.upcomingCornerSign,
            lineState.nearestSample.lateralOffset,
            this.raceElapsedSec,
            opp.initialGridLateralM,
            diffScaling,
            opp.driver.profile,
            opp.telemetry.brake > 0.25,
          );

          decisionCtx = {
            targetLateralOffsetM: planned.targetLateralOffsetM,
            speedMultiplier: planned.speedMultiplier,
            trafficSpeedCapMs: planned.trafficSpeedCapMs,
            behaviour: planned.behaviour,
            raceStartState: 'NORMAL_RACING',
            gridHold: false,
            launchHoldInputs: false,
            trackProgressM: ego.trackDistanceM,
            nearbyVehicleId: traffic.nearestId,
            nearbyDistanceM: traffic.nearestDistM,
            overtakingState: planned.overtakingState,
            defensiveState: planned.defensiveState,
            collisionRisk: planned.collisionRisk,
            recoveryActive: false,
            emergencyBrake: planned.emergencyBrake,
            overrideSteer: null,
            overrideReverse: 0,
          };
        }
      }

      opp.telemetry = opp.driver.step(dt, decisionCtx);
      opp.debug = opp.driver.getDebugTelemetry();
    }

    // Resolve multi-car physical collisions (player + all AI cars)
    const proxies: CollidableCarProxy[] = [
      {
        id: 'player',
        posX: playerWorld.posX,
        posZ: playerWorld.posZ,
        velX: playerWorld.velX,
        velZ: playerWorld.velZ,
        yaw: playerWorld.yaw,
        applyImpulse: (px, pz, dvx, dvz) => playerPhysics.applyCollisionImpulse(px, pz, dvx, dvz),
      },
      ...this.opponents.map((opp) => {
        const w = opp.driver.physics.getWorldState();
        return {
          id: opp.driver.profile.id,
          posX: w.posX,
          posZ: w.posZ,
          velX: w.velX,
          velZ: w.velZ,
          yaw: w.yaw,
          applyImpulse: (px: number, pz: number, dvx: number, dvz: number) =>
            opp.driver.physics.applyCollisionImpulse(px, pz, dvx, dvz),
        };
      }),
    ];
    resolveMultiCarCollisions(proxies);

    // Update race standings at 10 Hz to avoid unnecessary UI churn
    this.standingsTimerSec += dt;
    if (this.standingsTimerSec >= 0.1 || this.standings.length === 0) {
      this.standingsTimerSec = 0;
      const competitors = [
        {
          id: 'player',
          abbr: 'YOU',
          name: 'Player',
          number: 1,
          teamColor: '#e10600',
          isPlayer: true,
          posX: playerWorld.posX,
          posZ: playerWorld.posZ,
          speedMs: playerTelemetry.speedMs,
          completedLaps: playerTelemetry.lapTiming?.completedLaps ?? 0,
          lapNumber: playerTelemetry.lapTiming?.lapNumber ?? 0,
          currentLapTimeSec: playerTelemetry.lapTiming?.currentLapTimeSec ?? 0,
          bestLapTimeSec: playerTelemetry.lapTiming?.bestLapTimeSec ?? null,
        },
        ...this.opponents.map((opp) => {
          const w = opp.driver.physics.getWorldState();
          const lap = opp.telemetry.lapTiming;
          return {
            id: opp.driver.profile.id,
            abbr: opp.driver.profile.abbr,
            name: opp.driver.profile.name,
            number: opp.driver.profile.number,
            teamColor: opp.driver.profile.primaryColor,
            isPlayer: false,
            posX: w.posX,
            posZ: w.posZ,
            speedMs: opp.telemetry.speedMs,
            completedLaps: lap?.completedLaps ?? 0,
            lapNumber: lap?.lapNumber ?? 0,
            currentLapTimeSec: lap?.currentLapTimeSec ?? 0,
            bestLapTimeSec: lap?.bestLapTimeSec ?? null,
          };
        }),
      ];
      this.standings = this.positionTracker.computeStandings(competitors);
    }
  }

  public getOpponents(): AIOpponentRuntime[] {
    return this.opponents;
  }

  public getStandings(): RaceStandingEntry[] {
    return this.standings;
  }

  public getMinimapDots(): MinimapCompetitorDot[] {
    return this.opponents.map((opp) => ({
      id: opp.driver.profile.id,
      x: opp.telemetry.position[0],
      z: opp.telemetry.position[2],
      yaw: opp.telemetry.yaw,
      color: opp.driver.profile.primaryColor,
      isPlayer: false,
      abbr: opp.driver.profile.abbr,
    }));
  }
}

