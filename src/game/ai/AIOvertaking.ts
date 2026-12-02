import type { AIDifficultyScaling, AIDriverProfile } from './AIConfig';
import type { AIDebugTelemetry } from './AITelemetry';
import type { TrafficAwarenessResult } from './AITrafficAwareness';

export interface OvertakeDecision {
  state: AIDebugTelemetry['overtakingState'];
  desiredLateralOffsetM: number | null;
}

/**
 * Evaluates passing opportunities on straights and corners with commitment
 * and cooldown timers to avoid left-right oscillation.
 */
export class AIOvertaking {
  private currentState: AIDebugTelemetry['overtakingState'] = 'none';
  private chosenSide: -1 | 1 | 0 = 0; // -1 left, +1 right
  private commitmentTimerSec = 0;
  private cooldownTimerSec = 0;

  public reset(): void {
    this.currentState = 'none';
    this.chosenSide = 0;
    this.commitmentTimerSec = 0;
    this.cooldownTimerSec = 0;
  }

  public update(
    dt: number,
    egoLateralM: number,
    egoSpeedMs: number,
    traffic: TrafficAwarenessResult,
    difficulty: AIDifficultyScaling,
    profile: AIDriverProfile,
    trackHalfWidthM = 6.2,
  ): OvertakeDecision {
    if (this.cooldownTimerSec > 0) {
      this.cooldownTimerSec = Math.max(0, this.cooldownTimerSec - dt);
    }

    if (this.commitmentTimerSec > 0) {
      this.commitmentTimerSec = Math.max(0, this.commitmentTimerSec - dt);
      // Abort if chosen side becomes blocked alongside
      if (
        (this.chosenSide === -1 && traffic.alongsideLeft) ||
        (this.chosenSide === 1 && traffic.alongsideRight)
      ) {
        this.currentState = 'aborting';
        this.commitmentTimerSec = 0;
        this.cooldownTimerSec = 0.9;
        this.chosenSide = 0;
        return { state: 'aborting', desiredLateralOffsetM: null };
      }
      if (this.commitmentTimerSec === 0) {
        this.currentState = 'none';
        this.chosenSide = 0;
      } else {
        const targetLat = this.chosenSide * Math.min(3.3, trackHalfWidthM - 2.1);
        return { state: this.currentState, desiredLateralOffsetM: targetLat };
      }
    }

    const ahead = traffic.carAhead;
    if (!ahead || this.cooldownTimerSec > 0) {
      this.currentState = 'none';
      return { state: 'none', desiredLateralOffsetM: null };
    }

    const desire = difficulty.overtakingDesire * (0.6 + profile.overtakingAbility * 0.45);
    const shouldPass =
      ahead.longDistM < 34 &&
      (ahead.closingSpeedMs > 1.2 || egoSpeedMs > ahead.speedMs + 1.0) &&
      desire > 0.28;

    if (!shouldPass) {
      this.currentState = 'none';
      return { state: 'none', desiredLateralOffsetM: null };
    }

    // Evaluate left vs right space
    const spaceLeft = ahead.lateralOffsetM - (-trackHalfWidthM + 1.6);
    const spaceRight = trackHalfWidthM - 1.6 - ahead.lateralOffsetM;

    let side: -1 | 1 | 0 = 0;
    if (spaceLeft > 2.6 && !traffic.alongsideLeft && (spaceLeft >= spaceRight || egoLateralM < ahead.lateralOffsetM)) {
      side = -1;
    } else if (spaceRight > 2.6 && !traffic.alongsideRight) {
      side = 1;
    } else if (spaceLeft > 2.4 && !traffic.alongsideLeft) {
      side = -1;
    }

    if (side === 0) {
      this.currentState = 'evaluating';
      return { state: 'evaluating', desiredLateralOffsetM: null };
    }

    this.chosenSide = side;
    this.commitmentTimerSec = 1.7;
    this.currentState = side === -1 ? 'passing-left' : 'passing-right';
    const targetLat = side * Math.min(3.3, trackHalfWidthM - 2.1);
    return { state: this.currentState, desiredLateralOffsetM: targetLat };
  }
}

