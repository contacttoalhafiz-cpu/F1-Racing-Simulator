import * as THREE from 'three';
import type { BuiltRacingLine, RacingLineSample } from '@/game/track/RacingLineBuilder';

export interface TrackedRacingLineState {
  nearestIndex: number;
  nearestSample: RacingLineSample;
  crossTrackErrorM: number;
  headingErrorRad: number;
  lookAheadPoint: THREE.Vector3;
  lookAheadDistanceM: number;
  immediateTargetSpeedMs: number;
}

/**
 * Tracks vehicle progress along the authoritative closed-loop racing line
 * using a localized search window to prevent jumping to unrelated track sections.
 */
export class RacingLineTracker {
  private racingLine: BuiltRacingLine;
  private lastIndex = -1;

  constructor(racingLine: BuiltRacingLine) {
    this.racingLine = racingLine;
  }

  public reset(): void {
    this.lastIndex = -1;
  }

  public getRacingLine(): BuiltRacingLine {
    return this.racingLine;
  }

  public update(
    worldX: number,
    worldZ: number,
    vehicleYaw: number,
    speedMs: number,
    desiredLateralOffsetM = 0,
  ): TrackedRacingLineState {
    const samples = this.racingLine.samples;
    const n = samples.length;

    let bestIdx = 0;
    let bestDistSq = Infinity;

    if (this.lastIndex < 0) {
      for (let i = 0; i < n; i++) {
        const s = samples[i];
        const dx = worldX - s.position.x;
        const dz = worldZ - s.position.z;
        const dSq = dx * dx + dz * dz;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestIdx = i;
        }
      }
    } else {
      // Search +/-45 samples around last known index (~250m window)
      for (let offset = -30; offset <= 45; offset++) {
        const i = (this.lastIndex + offset + n) % n;
        const s = samples[i];
        const dx = worldX - s.position.x;
        const dz = worldZ - s.position.z;
        const dSq = dx * dx + dz * dz;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestIdx = i;
        }
      }
      // Fallback full scan only if vehicle teleported / went very far off track
      if (bestDistSq > 45 * 45) {
        for (let i = 0; i < n; i++) {
          const s = samples[i];
          const dx = worldX - s.position.x;
          const dz = worldZ - s.position.z;
          const dSq = dx * dx + dz * dz;
          if (dSq < bestDistSq) {
            bestDistSq = dSq;
            bestIdx = i;
          }
        }
      }
    }

    this.lastIndex = bestIdx;
    const nearest = samples[bestIdx];

    // Vehicle forward (-Z) and right (+X) in world XZ
    const fwdX = -Math.sin(vehicleYaw);
    const fwdZ = -Math.cos(vehicleYaw);

    // Racing line right normal (in XZ: (-tan.z, tan.x))
    const lineRightX = -nearest.tangent.z;
    const lineRightZ = nearest.tangent.x;

    const dx = worldX - nearest.position.x;
    const dz = worldZ - nearest.position.z;
    const crossTrackErrorM = dx * lineRightX + dz * lineRightZ;

    const lineYaw = Math.atan2(-nearest.tangent.x, -nearest.tangent.z);
    const headingErrorRad = Math.atan2(
      Math.sin(lineYaw - vehicleYaw),
      Math.cos(lineYaw - vehicleYaw),
    );

    // Speed-dependent look-ahead distance (9m at low speed -> 28m at 300 km/h)
    const lookAheadDistanceM = THREE.MathUtils.clamp(9.0 + speedMs * 0.24, 9.0, 28.0);
    const avgStep = this.racingLine.totalLength / n;
    const stepsAhead = Math.max(1, Math.round(lookAheadDistanceM / avgStep));
    const lookSample = samples[(bestIdx + stepsAhead) % n];

    // Also inspect immediate upcoming curvature target speed (next ~15m)
    const immediateSteps = Math.max(1, Math.round(14.0 / avgStep));
    let immediateTargetSpeedMs = nearest.targetSpeedMs;
    for (let k = 0; k <= immediateSteps; k++) {
      const s = samples[(bestIdx + k) % n];
      if (s.targetSpeedMs < immediateTargetSpeedMs) {
        immediateTargetSpeedMs = s.targetSpeedMs;
      }
    }

    // Verify look-ahead alignment is in front of car
    const chosenSample =
      (lookSample.position.x - worldX) * fwdX + (lookSample.position.z - worldZ) * fwdZ > 0.5
        ? lookSample
        : samples[(bestIdx + stepsAhead * 2) % n];

    const lookAheadPoint = chosenSample.position.clone();
    if (Math.abs(desiredLateralOffsetM) > 0.02) {
      const maxTrackHalf = 4.15;
      const clampedTotal = THREE.MathUtils.clamp(
        chosenSample.lateralOffset + desiredLateralOffsetM,
        -maxTrackHalf,
        maxTrackHalf,
      );
      const safeShift = clampedTotal - chosenSample.lateralOffset;
      lookAheadPoint.x += -chosenSample.tangent.z * safeShift;
      lookAheadPoint.z += chosenSample.tangent.x * safeShift;
    }

    return {
      nearestIndex: bestIdx,
      nearestSample: nearest,
      crossTrackErrorM,
      headingErrorRad,
      lookAheadPoint,
      lookAheadDistanceM,
      immediateTargetSpeedMs,
    };
  }
}

