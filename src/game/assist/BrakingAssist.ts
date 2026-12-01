import * as THREE from 'three';
import type { BuiltRacingLine } from '@/game/track/RacingLineBuilder';
import { type AssistLevel, BRAKING_ASSIST_GAINS } from './DrivingAssistConfig';
import type { TrackedRacingLineState } from './RacingLineTracker';

/**
 * Predictive braking-zone assistant scanning ahead along the racing line speed profile.
 * Applies progressive brake pressure when required deceleration approaches corner limits,
 * and never overrides stronger manual Spacebar braking.
 */
export class BrakingAssist {
  private prevBrake = 0;

  public reset(): void {
    this.prevBrake = 0;
  }

  public compute(
    dt: number,
    speedMs: number,
    playerBrake: number,
    racingLine: BuiltRacingLine,
    tracked: TrackedRacingLineState,
    level: AssistLevel,
    correctionStrength: number,
  ): { finalBrake: number; autoBrake: number; active: boolean } {
    const cfg = BRAKING_ASSIST_GAINS[level];
    if (!cfg.enabled || correctionStrength <= 0.01 || speedMs < 4.0) {
      this.prevBrake = 0;
      return { finalBrake: playerBrake, autoBrake: 0, active: false };
    }

    const samples = racingLine.samples;
    const n = samples.length;
    const avgStep = racingLine.totalLength / n;
    const scanSamples = Math.round(140 / avgStep);

    let maxRequiredDecel = 0;
    for (let k = 1; k <= scanSamples; k++) {
      const s = samples[(tracked.nearestIndex + k) % n];
      const dist = Math.max(2.0, k * avgStep);
      if (speedMs > s.targetSpeedMs + 0.5) {
        const reqDecel = (speedMs * speedMs - s.targetSpeedMs * s.targetSpeedMs) / (2 * dist);
        if (reqDecel > maxRequiredDecel) {
          maxRequiredDecel = reqDecel;
        }
      }
    }

    // Immediate over-speed check at current sample (with deadband to prevent brake/throttle oscillation)
    if (speedMs > tracked.immediateTargetSpeedMs + 2.0) {
      const immediateDecel = (speedMs - tracked.immediateTargetSpeedMs) * 4.5;
      maxRequiredDecel = Math.max(maxRequiredDecel, immediateDecel);
    }

    const triggerDecel = cfg.comfortDecelMs2 * cfg.triggerRatio;
    let targetBrake = 0;
    if (maxRequiredDecel > triggerDecel) {
      const norm = (maxRequiredDecel - triggerDecel) / (cfg.comfortDecelMs2 * 0.45);
      targetBrake = THREE.MathUtils.clamp(norm, 0, 1) * cfg.maxBrake * correctionStrength;
    }

    // Smooth brake ramp to avoid abrupt lockups or jitter
    const rate = targetBrake > this.prevBrake ? 10.0 : 14.0;
    this.prevBrake += (targetBrake - this.prevBrake) * Math.min(1, rate * dt);
    if (targetBrake === 0 && this.prevBrake < 0.01) this.prevBrake = 0;

    const finalBrake = Math.max(playerBrake, this.prevBrake);
    return {
      finalBrake,
      autoBrake: this.prevBrake,
      active: this.prevBrake > 0.03 && this.prevBrake > playerBrake + 0.02,
    };
  }
}

