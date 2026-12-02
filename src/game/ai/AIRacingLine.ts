import * as THREE from 'three';
import type { BuiltRacingLine, RacingLineSample } from '@/game/track/RacingLineBuilder';

export interface AIRacingLineState {
  nearestIndex: number;
  nearestSample: RacingLineSample;
  crossTrackErrorM: number;
  headingErrorRad: number;
  lookAheadPoint: THREE.Vector3;
  lookAheadDistanceM: number;
  upcomingCurvature: number;
  upcomingCornerSign: number; // +1 left, -1 right, 0 straight
}

/**
 * Wraps the authoritative BuiltRacingLine with dynamic lateral offset support
 * (inside/outside overtaking & defensive lines) clamped safely inside track boundaries.
 */
export class AIRacingLine {
  private readonly line: BuiltRacingLine;
  private lastIndex = 0;
  private hasInitialized = false;
  private readonly scratchTarget = new THREE.Vector3();

  constructor(line: BuiltRacingLine) {
    this.line = line;
  }

  public reset(): void {
    this.lastIndex = 0;
    this.hasInitialized = false;
  }

  public getRacingLine(): BuiltRacingLine {
    return this.line;
  }

  public update(
    worldX: number,
    worldZ: number,
    yaw: number,
    speedMs: number,
    desiredLateralOffsetM = 0,
  ): AIRacingLineState {
    const samples = this.line.samples;
    const n = samples.length;

    let bestIdx = this.lastIndex;
    let bestDistSq = Infinity;
    if (!this.hasInitialized) {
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
      this.hasInitialized = true;
    } else {
      for (let k = -30; k <= 50; k++) {
        const idx = (this.lastIndex + k + n) % n;
        const s = samples[idx];
        const dx = worldX - s.position.x;
        const dz = worldZ - s.position.z;
        const dSq = dx * dx + dz * dz;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestIdx = idx;
        }
      }
    }
    // Global fallback if far away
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
    this.lastIndex = bestIdx;
    const nearest = samples[bestIdx];

    // Cross-track error relative to base racing line
    const toCarX = worldX - nearest.position.x;
    const toCarZ = worldZ - nearest.position.z;
    const rightX = -nearest.tangent.z;
    const rightZ = nearest.tangent.x;
    const crossTrackErrorM = toCarX * rightX + toCarZ * rightZ;

    // Heading error relative to racing line tangent
    const carFwdX = -Math.sin(yaw);
    const carFwdZ = -Math.cos(yaw);
    const dot = THREE.MathUtils.clamp(
      carFwdX * nearest.tangent.x + carFwdZ * nearest.tangent.z,
      -1,
      1,
    );
    const cross = carFwdX * nearest.tangent.z - carFwdZ * nearest.tangent.x;
    const headingErrorRad = Math.atan2(cross, dot);

    // Speed-dependent look-ahead (10m .. 28m)
    const lookAheadDistanceM = THREE.MathUtils.clamp(9.5 + speedMs * 0.25, 9.5, 28.0);
    const avgStep = this.line.totalLength / n;
    const stepAhead = Math.max(1, Math.round(lookAheadDistanceM / avgStep));
    const targetSample = samples[(bestIdx + stepAhead) % n];

    // Clamp total track-relative lateral offset safely inside track edges (preserves alternative cornering lanes)
    const maxTrackHalf = 4.15;
    const totalOffset = THREE.MathUtils.clamp(
      targetSample.lateralOffset + desiredLateralOffsetM,
      -maxTrackHalf,
      maxTrackHalf,
    );
    const safeOffset = totalOffset - targetSample.lateralOffset;
    const tRightX = -targetSample.tangent.z;
    const tRightZ = targetSample.tangent.x;
    this.scratchTarget.set(
      targetSample.position.x + tRightX * safeOffset,
      targetSample.position.y,
      targetSample.position.z + tRightZ * safeOffset,
    );

    // Inspect upcoming curvature for cornering / overtaking decisions
    const curveIdx = (bestIdx + Math.round(65 / avgStep)) % n;
    const upcomingSample = samples[curveIdx];

    return {
      nearestIndex: bestIdx,
      nearestSample: nearest,
      crossTrackErrorM,
      headingErrorRad,
      lookAheadPoint: this.scratchTarget,
      lookAheadDistanceM,
      upcomingCurvature: Math.abs(upcomingSample.curvature),
      upcomingCornerSign: Math.sign(upcomingSample.curvature),
    };
  }
}

