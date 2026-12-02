import * as THREE from 'three';

/**
 * Smooth progressive braking controller for AI drivers.
 */
export class AIBrakingController {
  private prevBrake = 0;

  public reset(): void {
    this.prevBrake = 0;
  }

  public compute(dt: number, requiredBrake01: number): number {
    const target = THREE.MathUtils.clamp(requiredBrake01, 0, 1);
    const rate = target > this.prevBrake ? 11.0 : 15.0;
    this.prevBrake += (target - this.prevBrake) * Math.min(1, rate * dt);
    if (target === 0 && this.prevBrake < 0.01) this.prevBrake = 0;
    return this.prevBrake;
  }
}

