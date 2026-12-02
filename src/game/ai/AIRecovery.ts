import * as THREE from 'three';

export interface RecoveryDecision {
  active: boolean;
  overrideSteer: number | null;
  overrideReverse: number;
  desiredLateralOffsetM: number | null;
}

/**
 * Handles off-track excursions, spins, wrong-way orientation, and stalled AI cars
 * without teleporting into traffic.
 */
export class AIRecovery {
  private stuckTimerSec = 0;
  private reverseTimerSec = 0;

  public reset(): void {
    this.stuckTimerSec = 0;
    this.reverseTimerSec = 0;
  }

  public update(
    dt: number,
    speedMs: number,
    crossTrackErrorM: number,
    headingErrorRad: number,
    allowRecovery = true,
  ): RecoveryDecision {
    if (!allowRecovery) {
      this.stuckTimerSec = 0;
      this.reverseTimerSec = 0;
      return {
        active: false,
        overrideSteer: null,
        overrideReverse: 0,
        desiredLateralOffsetM: null,
      };
    }

    if (speedMs < 1.0) {
      this.stuckTimerSec += dt;
    } else {
      this.stuckTimerSec = 0;
    }

    if (this.stuckTimerSec > 2.4 && this.reverseTimerSec <= 0) {
      this.reverseTimerSec = 0.85;
      this.stuckTimerSec = 0;
    }

    if (this.reverseTimerSec > 0) {
      this.reverseTimerSec = Math.max(0, this.reverseTimerSec - dt);
      const steerSign = crossTrackErrorM > 0 ? -0.7 : 0.7;
      return {
        active: true,
        overrideSteer: steerSign,
        overrideReverse: 0.8,
        desiredLateralOffsetM: 0,
      };
    }

    const offTrack = Math.abs(crossTrackErrorM) > 5.8;
    const wrongWay = Math.abs(headingErrorRad) > 1.75;
    if (offTrack || wrongWay) {
      // Guide back toward centerline smoothly
      const recoverySteer = wrongWay
        ? THREE.MathUtils.clamp(-Math.sign(headingErrorRad) * 0.9, -1, 1)
        : null;
      return {
        active: true,
        overrideSteer: recoverySteer,
        overrideReverse: 0,
        desiredLateralOffsetM: 0,
      };
    }

    return {
      active: false,
      overrideSteer: null,
      overrideReverse: 0,
      desiredLateralOffsetM: null,
    };
  }
}

