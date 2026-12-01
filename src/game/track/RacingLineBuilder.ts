import * as THREE from 'three';
import { AV01_PHYSICS_PARAMS } from '@/game/physics/VehiclePhysicsConfig';
import type { BuiltTrackData } from './TrackBuilder';

export type RacingLineGuidanceLevel = 0 | 1 | 2 | 3; // 0=Green, 1=Yellow, 2=Orange, 3=Red

export interface RacingLineSample {
  index: number;
  distance: number;
  lateralOffset: number;
  position: THREE.Vector3;
  tangent: THREE.Vector3;
  yaw: number;
  curvature: number;
  targetSpeedMs: number;
  isCorner: boolean;
}

export interface BuiltRacingLine {
  samples: RacingLineSample[];
  totalLength: number;
  minTrackMarginM: number;
}

const TRACK_EDGE_MARGIN_M = 1.45;
const RELAXATION_ITERATIONS = 180;
const RELAXATION_STEP = 0.42;
const GRAVITY = 9.81;
const AIR_DENSITY = 1.225;
const MAX_STRAIGHT_SPEED_MS = 93.0; // ~335 km/h

/**
 * Generates an outside-inside-outside curvature-minimized racing trajectory
 * and a physically achievable backward-braking / forward-acceleration speed profile
 * around the complete closed-loop circuit.
 */
export function buildRacingLine(
  trackData: BuiltTrackData,
  gripMultiplier = 1.0,
): BuiltRacingLine {
  const baseSamples = trackData.samples;
  const n = baseSamples.length;
  const offsets = new Float64Array(n);

  // 1. Iterative curvature-minimizing lateral offset relaxation
  const qPrev = new THREE.Vector3();
  const qNext = new THREE.Vector3();
  const mid = new THREE.Vector3();
  const delta = new THREE.Vector3();

  for (let iter = 0; iter < RELAXATION_ITERATIONS; iter++) {
    for (let i = 0; i < n; i++) {
      const prevIdx = (i - 1 + n) % n;
      const nextIdx = (i + 1) % n;

      const sPrev = baseSamples[prevIdx];
      const sCurr = baseSamples[i];
      const sNext = baseSamples[nextIdx];

      qPrev.copy(sPrev.position).addScaledVector(sPrev.normal, offsets[prevIdx]);
      qNext.copy(sNext.position).addScaledVector(sNext.normal, offsets[nextIdx]);
      mid.copy(qPrev).add(qNext).multiplyScalar(0.5);

      delta.copy(mid).sub(sCurr.position);
      const targetOffset = delta.dot(sCurr.normal);
      const maxOffset = Math.max(0.5, sCurr.width * 0.5 - TRACK_EDGE_MARGIN_M);

      const blended = offsets[i] + (targetOffset - offsets[i]) * RELAXATION_STEP;
      offsets[i] = Math.max(-maxOffset, Math.min(maxOffset, blended));
    }
  }

  // Smooth lateral offsets cyclically to eliminate high-frequency jitter
  const smoothed = new Float64Array(n);
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < n; i++) {
      const prev = offsets[(i - 1 + n) % n];
      const curr = offsets[i];
      const next = offsets[(i + 1) % n];
      const maxOffset = Math.max(0.5, baseSamples[i].width * 0.5 - TRACK_EDGE_MARGIN_M);
      smoothed[i] = Math.max(-maxOffset, Math.min(maxOffset, 0.25 * prev + 0.5 * curr + 0.25 * next));
    }
    offsets.set(smoothed);
  }

  // 2. Construct optimized trajectory positions, tangents, arc lengths & curvature
  const positions: THREE.Vector3[] = new Array(n);
  for (let i = 0; i < n; i++) {
    positions[i] = baseSamples[i].position
      .clone()
      .addScaledVector(baseSamples[i].normal, offsets[i]);
  }

  const segLengths = new Float64Array(n);
  const tangents: THREE.Vector3[] = new Array(n);
  const curvatures = new Float64Array(n);
  let totalLength = 0;

  for (let i = 0; i < n; i++) {
    const prev = positions[(i - 1 + n) % n];
    const curr = positions[i];
    const next = positions[(i + 1) % n];

    segLengths[i] = curr.distanceTo(next);
    totalLength += segLengths[i];

    const t = next.clone().sub(prev).setY(0).normalize();
    tangents[i] = t;
  }

  for (let i = 0; i < n; i++) {
    const tPrev = tangents[(i - 1 + n) % n];
    const tNext = tangents[(i + 1) % n];
    const ds = (segLengths[(i - 1 + n) % n] + segLengths[i]) * 0.5;
    const dAngle = tPrev.angleTo(tNext);
    curvatures[i] = ds > 1e-4 ? dAngle / ds : 0;
  }

  // 3. Cornering speed limits (lateral grip + aero downforce)
  const { massKg, downforceAreaClA } = AV01_PHYSICS_PARAMS;
  const muEff = 1.62 * gripMultiplier;
  const targetSpeeds = new Float64Array(n);

  for (let i = 0; i < n; i++) {
    const k = curvatures[i];
    if (k < 1e-4) {
      targetSpeeds[i] = MAX_STRAIGHT_SPEED_MS;
      continue;
    }
    // Solve v^2 * k = muEff * (g + (0.5 * rho * ClA * v^2) / m)
    const aeroTerm = (muEff * 0.5 * AIR_DENSITY * downforceAreaClA) / massKg;
    const denom = k - aeroTerm;
    if (denom <= 1e-4) {
      targetSpeeds[i] = MAX_STRAIGHT_SPEED_MS;
    } else {
      const vMax = Math.sqrt((muEff * GRAVITY) / denom);
      targetSpeeds[i] = Math.min(MAX_STRAIGHT_SPEED_MS, Math.max(11.0, vMax));
    }
  }

  // 4. Backward braking pass (2 cyclic loops)
  const brakeDecel = 22.5 * gripMultiplier;
  for (let pass = 0; pass < 2; pass++) {
    for (let i = n - 1; i >= 0; i--) {
      const nextIdx = (i + 1) % n;
      const vAllowed = Math.sqrt(
        targetSpeeds[nextIdx] * targetSpeeds[nextIdx] + 2 * brakeDecel * segLengths[i],
      );
      if (vAllowed < targetSpeeds[i]) {
        targetSpeeds[i] = vAllowed;
      }
    }
  }

  // 5. Forward acceleration pass (2 cyclic loops)
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < n; i++) {
      const nextIdx = (i + 1) % n;
      const vCurr = targetSpeeds[i];
      const accel = Math.max(2.5, 13.5 - 0.11 * vCurr);
      const vReachable = Math.sqrt(vCurr * vCurr + 2 * accel * segLengths[i]);
      if (vReachable < targetSpeeds[nextIdx]) {
        targetSpeeds[nextIdx] = vReachable;
      }
    }
  }

  // 6. Corner zone flagging (curvature threshold + 6-sample braking/exit buffer)
  const isCornerArr = new Array<boolean>(n).fill(false);
  for (let i = 0; i < n; i++) {
    if (curvatures[i] > 0.0028 || targetSpeeds[i] < MAX_STRAIGHT_SPEED_MS * 0.86) {
      for (let b = -8; b <= 5; b++) {
        isCornerArr[(i + b + n) % n] = true;
      }
    }
  }

  let runningDist = 0;
  let minMargin = Infinity;
  const samples: RacingLineSample[] = [];
  for (let i = 0; i < n; i++) {
    const margin = baseSamples[i].width * 0.5 - Math.abs(offsets[i]);
    if (margin < minMargin) minMargin = margin;

    samples.push({
      index: i,
      distance: runningDist,
      lateralOffset: offsets[i],
      position: positions[i],
      tangent: tangents[i],
      yaw: Math.atan2(tangents[i].x, tangents[i].z),
      curvature: curvatures[i],
      targetSpeedMs: targetSpeeds[i],
      isCorner: isCornerArr[i],
    });
    runningDist += segLengths[i];
  }

  return {
    samples,
    totalLength,
    minTrackMarginM: minMargin,
  };
}

/**
 * Classifies dynamic colour guidance (0=Green, 1=Yellow, 2=Orange, 3=Red)
 * from player speed vs target speed with hysteresis to prevent flickering.
 */
export function classifyRacingLineColor(
  playerSpeedMs: number,
  targetSpeedMs: number,
  prevLevel: RacingLineGuidanceLevel = 0,
): RacingLineGuidanceLevel {
  const excess = playerSpeedMs - targetSpeedMs;
  const h = 0.8; // m/s hysteresis band

  if (prevLevel === 3) {
    if (excess > 9.5 - h) return 3;
  } else if (excess > 9.5) {
    return 3;
  }

  if (prevLevel >= 2) {
    if (excess > 3.2 - h) return 2;
  } else if (excess > 3.2) {
    return 2;
  }

  if (prevLevel >= 1) {
    if (excess > -2.2 - h) return 1;
  } else if (excess > -2.2) {
    return 1;
  }

  return 0;
}

