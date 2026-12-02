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
import { AIDefending } from './AIDefending';
import { AIDriver, type AIDecisionContext } from './AIDriver';
import { AIOvertaking } from './AIOvertaking';
import { AIRecovery } from './AIRecovery';
import type { AIDebugTelemetry } from './AITelemetry';
import { AITrafficAwareness, type VehicleSpatialSnapshot } from './AITrafficAwareness';

export interface AIOpponentRuntime {
  driver: AIDriver;
  traffic: AITrafficAwareness;
  overtaking: AIOvertaking;
  defending: AIDefending;
  recovery: AIRecovery;
  telemetry: VehicleTelemetryState;
  debug: AIDebugTelemetry;
  gridSlot: number;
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

      this.opponents.push({
        driver,
        traffic: new AITrafficAwareness(),
        overtaking: new AIOvertaking(),
        defending: new AIDefending(),
        recovery: new AIRecovery(),
        telemetry: driver.getTelemetry(),
        debug: driver.getDebugTelemetry(),
        gridSlot: slotNum,
      });
    }
    this.standings = [];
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
      opp.overtaking.reset();
      opp.defending.reset();
      opp.recovery.reset();
      opp.telemetry = opp.driver.getTelemetry();
      opp.debug = opp.driver.getDebugTelemetry();
    }
    this.standings = [];
    this.standingsTimerSec = 0;
  }

  public step(
    dt: number,
    playerPhysics: VehiclePhysicsEngine,
    playerTelemetry: VehicleTelemetryState,
  ): void {
    if (!this.config.enabled || this.opponents.length === 0) {
      return;
    }

    // Build spatial snapshots once per frame for all vehicles
    const playerWorld = playerPhysics.getWorldState();
    this.tempVec.set(playerWorld.posX, 0, playerWorld.posZ);
    const playerNearest = this.trackData.getNearestCentrelinePoint(this.tempVec);

    const snapshots: VehicleSpatialSnapshot[] = [
      {
        id: 'player',
        isPlayer: true,
        posX: playerWorld.posX,
        posZ: playerWorld.posZ,
        velX: playerWorld.velX,
        velZ: playerWorld.velZ,
        yaw: playerWorld.yaw,
        speedMs: playerTelemetry.speedMs,
        trackDistance: playerNearest.distance,
        lateralOffsetM: playerNearest.lateralOffset,
      },
    ];

    for (const opp of this.opponents) {
      const w = opp.driver.physics.getWorldState();
      this.tempVec.set(w.posX, 0, w.posZ);
      const nearest = this.trackData.getNearestCentrelinePoint(this.tempVec);
      snapshots.push({
        id: opp.driver.profile.id,
        isPlayer: false,
        posX: w.posX,
        posZ: w.posZ,
        velX: w.velX,
        velZ: w.velZ,
        yaw: w.yaw,
        speedMs: opp.telemetry.speedMs,
        trackDistance: nearest.distance,
        lateralOffsetM: nearest.lateralOffset,
      });
    }

    const diffScaling = this.opponents[0]?.driver['difficulty'];

    // Step each AI driver with traffic, overtaking, defending, and recovery decisions
    for (let i = 0; i < this.opponents.length; i++) {
      const opp = this.opponents[i];
      const ego = snapshots[i + 1];
      const lineState = opp.driver.racingLine.update(
        ego.posX,
        ego.posZ,
        ego.yaw,
        ego.speedMs,
        0,
      );

      const traffic = opp.traffic.evaluate(ego, snapshots);
      const recovery = opp.recovery.update(
        dt,
        ego.speedMs,
        lineState.crossTrackErrorM,
        lineState.headingErrorRad,
      );

      let targetLat = 0;
      let behaviour: AIDecisionContext['behaviour'] = 'racing';
      let overtakingState: AIDecisionContext['overtakingState'] = 'none';
      let defensiveState: AIDecisionContext['defensiveState'] = 'none';

      if (recovery.active) {
        behaviour = 'recovering';
        targetLat = recovery.desiredLateralOffsetM ?? 0;
      } else {
        const overtake = opp.overtaking.update(
          dt,
          ego.lateralOffsetM,
          ego.speedMs,
          traffic,
          diffScaling,
          opp.driver.profile,
        );
        overtakingState = overtake.state;

        if (overtake.desiredLateralOffsetM !== null) {
          targetLat = overtake.desiredLateralOffsetM;
          behaviour = 'overtaking';
        } else {
          const defense = opp.defending.update(
            dt,
            opp.telemetry.brake > 0.25,
            lineState.upcomingCornerSign,
            traffic,
            diffScaling,
            opp.driver.profile,
          );
          defensiveState = defense.state;
          if (defense.desiredLateralOffsetM !== null) {
            targetLat = defense.desiredLateralOffsetM;
            behaviour = 'defending';
          } else if (traffic.collisionRisk > 0.35) {
            behaviour = 'avoiding';
          } else if (traffic.trafficSpeedCapMs !== null) {
            behaviour = 'following';
          }
        }
      }

      const decisionCtx: AIDecisionContext = {
        targetLateralOffsetM: targetLat,
        trafficSpeedCapMs: traffic.trafficSpeedCapMs,
        behaviour,
        nearbyVehicleId: traffic.nearestId,
        nearbyDistanceM: traffic.nearestDistM,
        overtakingState,
        defensiveState,
        collisionRisk: traffic.collisionRisk,
        recoveryActive: recovery.active,
        emergencyBrake: traffic.emergencyBrake,
        overrideSteer: recovery.overrideSteer,
        overrideReverse: recovery.overrideReverse,
      };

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

