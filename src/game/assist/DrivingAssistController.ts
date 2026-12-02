import type { DriverInputs } from '@/game/physics/types';
import type { BuiltRacingLine } from '@/game/track/RacingLineBuilder';
import { AI_DRIVER_ROSTER, resolveDifficultyScaling } from '@/game/ai/AIConfig';
import { MultiTrajectoryPlanner } from '@/game/ai/MultiTrajectoryPlanner';
import {
  evaluatePredictiveTraffic,
  type SharedVehicleSnapshot,
} from '@/game/ai/PredictiveTraffic';
import { BrakingAssist } from './BrakingAssist';
import type { AssistTelemetry, DrivingAssistSettings } from './DrivingAssistConfig';
import { RacingLineTracker } from './RacingLineTracker';
import { SteeringAssist } from './SteeringAssist';
import { ThrottleAssist } from './ThrottleAssist';

export const DEFAULT_ASSIST_SETTINGS: DrivingAssistSettings = {
  preset: 'medium',
  steering: 'medium',
  braking: 'low',
  throttle: 'medium',
  correctionStrength: 1.0,
  manualOverride: true,
};

/**
 * Coordinates predictive racing-line tracking, steering, braking, and throttle
 * assistance inside the fixed physics timestep. Never mutates vehicle state directly.
 */
export class DrivingAssistController {
  private tracker: RacingLineTracker;
  private steeringAssist = new SteeringAssist();
  private brakingAssist = new BrakingAssist();
  private throttleAssist = new ThrottleAssist();
  private readonly trajectoryPlanner = new MultiTrajectoryPlanner();
  private trafficEgo: SharedVehicleSnapshot | null = null;
  private trafficOthers: SharedVehicleSnapshot[] = [];
  private totalTrackLengthM = 3980;
  private settings: DrivingAssistSettings = { ...DEFAULT_ASSIST_SETTINGS };

  constructor(racingLine: BuiltRacingLine) {
    this.tracker = new RacingLineTracker(racingLine);
  }

  public setSettings(settings: DrivingAssistSettings): void {
    this.settings = { ...settings };
  }

  public reset(): void {
    this.tracker.reset();
    this.steeringAssist.reset();
    this.brakingAssist.reset();
    this.throttleAssist.reset();
    this.trajectoryPlanner.reset(0);
    this.trafficEgo = null;
    this.trafficOthers = [];
  }

  public setTrafficContext(
    ego: SharedVehicleSnapshot | null,
    others: SharedVehicleSnapshot[],
    totalTrackLengthM: number,
  ): void {
    this.trafficEgo = ego;
    this.trafficOthers = others;
    this.totalTrackLengthM = totalTrackLengthM;
  }

  public process(
    dt: number,
    worldX: number,
    worldZ: number,
    vehicleYaw: number,
    speedMs: number,
    gear: number,
    playerInputs: DriverInputs,
  ): { inputs: DriverInputs; telemetry: AssistTelemetry } {
    let desiredOffsetM = 0;
    let trafficCapMs: number | null = null;
    let trafficEmergencyBrake = 0;

    if (
      this.settings.preset !== 'off' &&
      gear >= 0 &&
      playerInputs.reverse <= 0.05 &&
      this.trafficEgo &&
      this.trafficOthers.length > 1
    ) {
      const preTracked = this.tracker.update(worldX, worldZ, vehicleYaw, speedMs, 0);
      const traffic = evaluatePredictiveTraffic(
        this.trafficEgo,
        this.trafficOthers,
        this.totalTrackLengthM,
      );
      const planned = this.trajectoryPlanner.plan(
        dt,
        this.trafficEgo,
        this.trafficOthers,
        traffic,
        this.totalTrackLengthM,
        Math.sign(preTracked.nearestSample.curvature),
        preTracked.nearestSample.lateralOffset,
        10,
        this.trafficEgo.lateralOffsetM,
        resolveDifficultyScaling(85),
        AI_DRIVER_ROSTER[1],
        playerInputs.brake > 0.2,
      );

      const isHighOrFull = this.settings.preset === 'high' || this.settings.preset === 'full';
      if (this.settings.steering !== 'off') {
        if (isHighOrFull) {
          desiredOffsetM = planned.targetLateralOffsetM;
        } else if (Math.abs(playerInputs.steer) < 0.15 && planned.collisionRisk > 0.45) {
          // Low/Medium: gentle collision avoidance only, never fight deliberate player overtaking
          desiredOffsetM = planned.targetLateralOffsetM * 0.35;
        }
      }
      if (this.settings.throttle === 'medium' || this.settings.throttle === 'high' || this.settings.throttle === 'full') {
        trafficCapMs = planned.trafficSpeedCapMs;
      }
      if (this.settings.braking === 'high' || this.settings.braking === 'full') {
        trafficEmergencyBrake = planned.emergencyBrake;
      }
    }

    const tracked = this.tracker.update(worldX, worldZ, vehicleYaw, speedMs, desiredOffsetM);
    if (trafficCapMs !== null) {
      tracked.immediateTargetSpeedMs = Math.min(tracked.immediateTargetSpeedMs, trafficCapMs);
    }

    // Disable assistance during reverse gear or active reverse request
    if (gear < 0 || playerInputs.reverse > 0.05) {
      return {
        inputs: playerInputs,
        telemetry: {
          preset: this.settings.preset,
          steeringActive: false,
          brakingActive: false,
          throttleActive: false,
          crossTrackErrorM: tracked.crossTrackErrorM,
          headingErrorRad: tracked.headingErrorRad,
          targetSpeedKmh: tracked.immediateTargetSpeedMs * 3.6,
          lookAheadDistanceM: tracked.lookAheadDistanceM,
          playerSteer: playerInputs.steer,
          assistSteer: 0,
          finalSteer: playerInputs.steer,
          autoBrake: 0,
          throttleLimit: 1,
        },
      };
    }

    const brakeRes = this.brakingAssist.compute(
      dt,
      speedMs,
      Math.max(playerInputs.brake, trafficEmergencyBrake),
      this.tracker.getRacingLine(),
      tracked,
      this.settings.braking,
      this.settings.correctionStrength,
    );

    const steerRes = this.steeringAssist.compute(
      dt,
      worldX,
      worldZ,
      vehicleYaw,
      speedMs,
      playerInputs.steer,
      tracked,
      this.settings.steering,
      this.settings.correctionStrength,
      this.settings.manualOverride,
      brakeRes.finalBrake,
    );

    const throttleRes = this.throttleAssist.compute(
      dt,
      speedMs,
      playerInputs.throttle,
      brakeRes.finalBrake,
      tracked,
      this.settings.throttle,
      this.settings.correctionStrength,
    );

    // Spacebar braking always takes priority over throttle
    const finalThrottle = brakeRes.finalBrake > 0.05 ? 0 : throttleRes.finalThrottle;

    return {
      inputs: {
        throttle: finalThrottle,
        brake: brakeRes.finalBrake,
        reverse: playerInputs.reverse,
        steer: steerRes.finalSteer,
      },
      telemetry: {
        preset: this.settings.preset,
        steeringActive: steerRes.active,
        brakingActive: brakeRes.active,
        throttleActive: throttleRes.active,
        crossTrackErrorM: tracked.crossTrackErrorM,
        headingErrorRad: tracked.headingErrorRad,
        targetSpeedKmh: tracked.immediateTargetSpeedMs * 3.6,
        lookAheadDistanceM: tracked.lookAheadDistanceM,
        playerSteer: playerInputs.steer,
        assistSteer: steerRes.assistSteer,
        finalSteer: steerRes.finalSteer,
        autoBrake: brakeRes.autoBrake,
        throttleLimit: throttleRes.throttleLimit,
      },
    };
  }
}

