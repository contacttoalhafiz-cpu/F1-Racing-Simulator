import type { DriverInputs } from '@/game/physics/types';
import type { BuiltRacingLine } from '@/game/track/RacingLineBuilder';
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
    const tracked = this.tracker.update(worldX, worldZ, vehicleYaw, speedMs);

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
      playerInputs.brake,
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

