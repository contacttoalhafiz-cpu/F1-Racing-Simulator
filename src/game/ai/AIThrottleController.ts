import * as THREE from 'three';

/**
 * Traction-aware throttle controller for AI corner exits and straights.
 */
export class AIThrottleController {
  private prevThrottle = 0;

  public reset(): void {
    this.prevThrottle = 0;
  }

  public compute(
    dt: number,
    speedMs: number,
    targetSpeedMs: number,
    brake01: number,
    steerAbs: number,
    maxEffort = 1.0,
  ): number {
    if (brake01 > 0.06) {
      this.prevThrottle = 0;
      return 0;
    }

    const speedDiff = targetSpeedMs - speedMs;
    let targetThrottle = 0;
    if (speedDiff > 3.5) {
      targetThrottle = maxEffort;
    } else if (speedDiff > -0.8) {
      targetThrottle = THREE.MathUtils.clamp((speedDiff + 0.8) / 4.3, 0.15, maxEffort);
    } else {
      targetThrottle = 0;
    }

    // Smooth corner-exit throttle modulation when steering angle is high
    if (steerAbs > 0.45 && speedMs > 12) {
      const cornerCap = Math.max(0.42, 1 - (steerAbs - 0.45) * 0.68);
      targetThrottle = Math.min(targetThrottle, cornerCap);
    }

    const rate = targetThrottle > this.prevThrottle ? 7.5 : 14.0;
    this.prevThrottle += (targetThrottle - this.prevThrottle) * Math.min(1, rate * dt);
    return THREE.MathUtils.clamp(this.prevThrottle, 0, 1);
  }
}

