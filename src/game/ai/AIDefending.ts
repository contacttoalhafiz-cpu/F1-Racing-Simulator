import type { AIDifficultyScaling, AIDriverProfile } from './AIConfig';
import type { AIDebugTelemetry } from './AITelemetry';
import type { TrafficAwarenessResult } from './AITrafficAwareness';

export interface DefenseDecision {
  state: AIDebugTelemetry['defensiveState'];
  desiredLateralOffsetM: number | null;
}

/**
 * Intelligent defensive positioning: covers the inside line when an attacker
 * approaches from behind, without weaving or moving under braking.
 */
export class AIDefending {
  private holdTimerSec = 0;
  private defensiveOffsetM = 0;

  public reset(): void {
    this.holdTimerSec = 0;
    this.defensiveOffsetM = 0;
  }

  public update(
    dt: number,
    isBraking: boolean,
    upcomingCornerSign: number,
    traffic: TrafficAwarenessResult,
    difficulty: AIDifficultyScaling,
    profile: AIDriverProfile,
  ): DefenseDecision {
    // Never move under braking or when a car is already alongside
    if (isBraking || traffic.alongsideLeft || traffic.alongsideRight) {
      this.holdTimerSec = 0;
      return { state: 'none', desiredLateralOffsetM: null };
    }

    if (this.holdTimerSec > 0) {
      this.holdTimerSec = Math.max(0, this.holdTimerSec - dt);
      return { state: 'covering-inside', desiredLateralOffsetM: this.defensiveOffsetM };
    }

    const behind = traffic.carBehind;
    if (!behind || behind.longDistM < -24 || behind.closingSpeedMs < 1.5) {
      return { state: 'none', desiredLateralOffsetM: null };
    }

    const defFactor = difficulty.defensiveAwareness * (0.55 + profile.defensiveAbility * 0.45);
    if (defFactor < 0.32) {
      return { state: 'none', desiredLateralOffsetM: null };
    }

    // Cover inside of upcoming corner (or slight inside offset on straight)
    const insideSign = upcomingCornerSign !== 0 ? -upcomingCornerSign : Math.sign(behind.latDistM || 1);
    this.defensiveOffsetM = insideSign * 2.1;
    this.holdTimerSec = 1.4;
    return { state: 'covering-inside', desiredLateralOffsetM: this.defensiveOffsetM };
  }
}

