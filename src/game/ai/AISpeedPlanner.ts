import * as THREE from 'three';
import type { AIDifficultyScaling, AIDriverProfile } from './AIConfig';
import type { AIRacingLineState } from './AIRacingLine';
import type { BuiltRacingLine } from '@/game/track/RacingLineBuilder';

export interface AISpeedPlan {
  targetSpeedMs: number;
  requiredBrake01: number;
  cornerApproaching: boolean;
}

/**
 * Predictive speed planner scanning ahead along the racing line,
 * respecting physical tyre limits, driver braking confidence, and traffic speed caps.
 */
export class AISpeedPlanner {
  public plan(
    speedMs: number,
    line: BuiltRacingLine,
    lineState: AIRacingLineState,
    difficulty: AIDifficultyScaling,
    profile: AIDriverProfile,
    trafficSpeedCapMs: number | null,
    mistakeBias = 0,
  ): AISpeedPlan {
    const samples = line.samples;
    const n = samples.length;
    const avgStep = line.totalLength / n;
    const scanSteps = Math.round(155 / avgStep);

    // Overall pace multiplier from difficulty + driver skill (never > 1.03)
    const paceScale = THREE.MathUtils.clamp(
      difficulty.speedFactor * (0.94 + (profile.skill - 0.9) * 0.65) + mistakeBias * 0.04,
      0.68,
      1.02,
    );

    let immediateTarget = lineState.nearestSample.targetSpeedMs * paceScale;
    if (trafficSpeedCapMs !== null) {
      immediateTarget = Math.min(immediateTarget, trafficSpeedCapMs);
    }

    // Physical braking capability scaled by braking precision & confidence
    const comfortDecelMs2 =
      (13.5 + difficulty.brakingPrecision * 7.5) * (0.9 + profile.brakingConfidence * 0.14);

    let maxReqDecel = 0;
    let cornerApproaching = false;

    for (let k = 1; k <= scanSteps; k++) {
      const s = samples[(lineState.nearestIndex + k) % n];
      const targetV = s.targetSpeedMs * paceScale;
      const dist = Math.max(2.0, k * avgStep);
      if (speedMs > targetV + 0.6) {
        const reqDecel = (speedMs * speedMs - targetV * targetV) / (2 * dist);
        if (reqDecel > maxReqDecel) {
          maxReqDecel = reqDecel;
        }
        if (targetV < speedMs * 0.8 && dist < 110) {
          cornerApproaching = true;
        }
      }
    }

    if (speedMs > immediateTarget + 1.2) {
      maxReqDecel = Math.max(maxReqDecel, (speedMs - immediateTarget) * 3.8);
    }

    let requiredBrake01 = 0;
    if (maxReqDecel > comfortDecelMs2 * 0.58) {
      const norm = (maxReqDecel - comfortDecelMs2 * 0.58) / (comfortDecelMs2 * 0.48);
      requiredBrake01 = THREE.MathUtils.clamp(norm, 0, 1);
    }

    return {
      targetSpeedMs: immediateTarget,
      requiredBrake01,
      cornerApproaching,
    };
  }
}

