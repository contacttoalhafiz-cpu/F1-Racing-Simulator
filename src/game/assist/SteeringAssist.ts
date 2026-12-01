import * as THREE from 'three';
import { getMaxSteerAngleRad } from '@/game/physics/VehiclePhysicsConfig';
import { VEHICLE_CONFIG } from '@/game/vehicle/VehicleConfig';
import { type AssistLevel, STEERING_ASSIST_GAINS } from './DrivingAssistConfig';
import type { TrackedRacingLineState } from './RacingLineTracker';

/**
 * Predictive Pure-Pursuit + heading-error steering controller.
 * Outputs normalized steering [-1, 1] scaled for the vehicle's speed-dependent
 * steering limit, with rate limiting and manual-override blending.
 */
export class SteeringAssist {
  private prevAssistSteer = 0;

  public reset(): void {
    this.prevAssistSteer = 0;
  }

  public compute(
    dt: number,
    worldX: number,
    worldZ: number,
    vehicleYaw: number,
    speedMs: number,
    playerSteer: number,
    tracked: TrackedRacingLineState,
    level: AssistLevel,
    correctionStrength: number,
    manualOverride: boolean,
    activeBrake = 0,
  ): { finalSteer: number; assistSteer: number; active: boolean } {
    const cfg = STEERING_ASSIST_GAINS[level];
    if (level === 'off' || correctionStrength <= 0.01 || cfg.weight <= 0) {
      this.prevAssistSteer = 0;
      return { finalSteer: playerSteer, assistSteer: 0, active: false };
    }

    // Pure Pursuit angle to look-ahead point in vehicle-local XZ
    const fwdX = -Math.sin(vehicleYaw);
    const fwdZ = -Math.cos(vehicleYaw);
    const rightX = Math.cos(vehicleYaw);
    const rightZ = -Math.sin(vehicleYaw);

    const dx = tracked.lookAheadPoint.x - worldX;
    const dz = tracked.lookAheadPoint.z - worldZ;
    const localFwd = dx * fwdX + dz * fwdZ;
    const localRight = dx * rightX + dz * rightZ;
    const dist = Math.max(2.0, Math.hypot(localFwd, localRight));

    // Positive alpha = target is to the LEFT (-localRight)
    const alpha = Math.atan2(-localRight, Math.max(0.5, localFwd));
    const wheelbase = VEHICLE_CONFIG.dimensions.wheelbaseMeters;
    const desiredWheelAngle = Math.atan2(2.0 * wheelbase * Math.sin(alpha), dist);

    // Map physical wheel angle to normalized [-1, 1] input using speed-dependent max steer
    const maxSteerAtSpeed = Math.max(0.03, getMaxSteerAngleRad(speedMs * 3.6));
    let rawAssistSteer = THREE.MathUtils.clamp(desiredWheelAngle / maxSteerAtSpeed, -1, 1);

    // Dampen correction slightly if far off-track to prevent violent snap-backs
    const offTrackDamp = Math.abs(tracked.crossTrackErrorM) > 6.5 ? 0.65 : 1.0;
    rawAssistSteer *= offTrackDamp;

    // Rate-limit assistant steering for smooth cornering without oscillations
    const maxStep = cfg.rateLimitPerSec * dt;
    const diff = rawAssistSteer - this.prevAssistSteer;
    const smoothedAssist =
      this.prevAssistSteer + THREE.MathUtils.clamp(diff, -maxStep, maxStep);
    this.prevAssistSteer = smoothedAssist;

    const brakeStabilityScale =
      level === 'full'
        ? 1.0 - 0.18 * THREE.MathUtils.clamp((activeBrake - 0.4) / 0.6, 0, 1)
        : 1.0 - 0.55 * THREE.MathUtils.clamp((activeBrake - 0.25) / 0.65, 0, 1);
    const authority = cfg.weight * correctionStrength * brakeStabilityScale;
    const clampedAssist = THREE.MathUtils.clamp(
      smoothedAssist * authority,
      -cfg.maxAuthority,
      cfg.maxAuthority,
    );

    if (level === 'full' && Math.abs(playerSteer) < 0.05) {
      return {
        finalSteer: THREE.MathUtils.clamp(smoothedAssist * correctionStrength, -1, 1),
        assistSteer: smoothedAssist,
        active: Math.abs(smoothedAssist) > 0.02,
      };
    }

    // Manual override reduces assist authority when player intentionally steers hard
    const playerMag = Math.abs(playerSteer);
    const overrideFactor = manualOverride ? Math.max(0.15, 1 - playerMag * 0.85) : 1.0;
    const blended = THREE.MathUtils.clamp(
      playerSteer + (clampedAssist - playerSteer * authority) * overrideFactor,
      -1,
      1,
    );

    return {
      finalSteer: blended,
      assistSteer: clampedAssist,
      active: Math.abs(blended - playerSteer) > 0.025,
    };
  }
}

