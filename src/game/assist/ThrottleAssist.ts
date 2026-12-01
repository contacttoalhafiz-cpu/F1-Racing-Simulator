import * as THREE from 'three';
import { type AssistLevel, THROTTLE_ASSIST_GAINS } from './DrivingAssistConfig';
import type { TrackedRacingLineState } from './RacingLineTracker';

/**
 * Predictive throttle assistant:
 * - Limits excessive player throttle when approaching/in corners above target speed.
 * - Zeroes throttle during active braking.
 * - Only Full mode automatically applies throttle without player input.
 */
export class ThrottleAssist {
  private prevThrottle = 0;

  public reset(): void {
    this.prevThrottle = 0;
  }

  public compute(
    dt: number,
    speedMs: number,
    playerThrottle: number,
    activeBrake: number,
    tracked: TrackedRacingLineState,
    level: AssistLevel,
    correctionStrength: number,
  ): { finalThrottle: number; throttleLimit: number; active: boolean } {
    const cfg = THROTTLE_ASSIST_GAINS[level];
    if (!cfg.enabled || correctionStrength <= 0.01) {
      this.prevThrottle = playerThrottle;
      return { finalThrottle: playerThrottle, throttleLimit: 1, active: false };
    }

    if (activeBrake > 0.08) {
      this.prevThrottle += (0 - this.prevThrottle) * Math.min(1, 18 * dt);
      return {
        finalThrottle: cfg.autoAccelerate ? 0 : Math.min(playerThrottle, this.prevThrottle),
        throttleLimit: 0,
        active: playerThrottle > 0.05 || cfg.autoAccelerate,
      };
    }

    const targetSpeed = tracked.immediateTargetSpeedMs;
    const speedMargin = speedMs - targetSpeed;
    let limit = 1.0;

    if (speedMargin > -1.5) {
      const overFrac = THREE.MathUtils.clamp((speedMargin + 1.5) / 8.0, 0, 1);
      limit = 1.0 - overFrac * cfg.limitStrength * correctionStrength;
    }

    // Gentle throttle modulation if significantly off the racing line at speed
    if (Math.abs(tracked.crossTrackErrorM) > 4.5 && speedMs > 25) {
      limit = Math.min(limit, 0.75);
    }

    const desired = cfg.autoAccelerate
      ? Math.max(playerThrottle, limit)
      : Math.min(playerThrottle, limit);

    this.prevThrottle += (desired - this.prevThrottle) * Math.min(1, 12 * dt);
    const finalThrottle = THREE.MathUtils.clamp(this.prevThrottle, 0, 1);

    return {
      finalThrottle,
      throttleLimit: limit,
      active: Math.abs(finalThrottle - playerThrottle) > 0.04,
    };
  }
}

