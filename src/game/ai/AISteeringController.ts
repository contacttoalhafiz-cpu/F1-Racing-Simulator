import * as THREE from 'three';
import { getMaxSteerAngleRad } from '@/game/physics/VehiclePhysicsConfig';
import { VEHICLE_CONFIG } from '@/game/vehicle/VehicleConfig';
import type { AIRacingLineState } from './AIRacingLine';

/**
 * Pure Pursuit + heading-error steering controller outputting normalized [-1, 1] steering.
 */
export class AISteeringController {
  private prevSteer = 0;

  public reset(): void {
    this.prevSteer = 0;
  }

  public compute(
    dt: number,
    worldX: number,
    worldZ: number,
    yaw: number,
    speedMs: number,
    lineState: AIRacingLineState,
    lineAccuracy = 1.0,
    brake01 = 0,
  ): number {
    const fwdX = -Math.sin(yaw);
    const fwdZ = -Math.cos(yaw);
    const rightX = Math.cos(yaw);
    const rightZ = -Math.sin(yaw);

    const dx = lineState.lookAheadPoint.x - worldX;
    const dz = lineState.lookAheadPoint.z - worldZ;
    const localFwd = dx * fwdX + dz * fwdZ;
    const localRight = dx * rightX + dz * rightZ;
    const dist = Math.max(2.0, Math.hypot(localFwd, localRight));

    const alpha = Math.atan2(-localRight, Math.max(0.5, localFwd));
    const wheelbase = VEHICLE_CONFIG.dimensions.wheelbaseMeters;
    const desiredWheelAngle = Math.atan2(2.0 * wheelbase * Math.sin(alpha), dist);

    const maxSteerAtSpeed = Math.max(0.028, getMaxSteerAngleRad(speedMs * 3.6));
    let targetSteer = THREE.MathUtils.clamp(desiredWheelAngle / maxSteerAtSpeed, -1, 1);

    // Gentle stability taper under heavy braking so AI doesn't snap rear into corners
    if (brake01 > 0.35) {
      targetSteer *= 1 - 0.25 * THREE.MathUtils.clamp((brake01 - 0.35) / 0.65, 0, 1);
    }

    const rateLimit = (2.6 + lineAccuracy * 1.4) * dt;
    this.prevSteer += THREE.MathUtils.clamp(targetSteer - this.prevSteer, -rateLimit, rateLimit);
    return THREE.MathUtils.clamp(this.prevSteer, -1, 1);
  }
}

