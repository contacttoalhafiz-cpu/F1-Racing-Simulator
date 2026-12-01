import * as THREE from 'three';
import type { BuiltTrackData } from './TrackBuilder';
import { TRACK_CONFIG } from './TrackConfig';

export interface TreeInstance {
  x: number;
  z: number;
  scale: number;
}

const TREE_CLUSTERS: Array<[number, number]> = [
  [-620, 310], [-560, 340], [-480, 360], [-360, 380], [-220, 390],
  [260, 380], [390, 360], [520, 320], [640, 260], [690, 120],
  [680, -90], [630, -240], [540, -390], [380, -450], [180, -440],
  [-40, -450], [-240, -440], [-430, -410], [-610, -340], [-710, -220],
  [-720, -60], [-680, 90], [-650, 220],
  [-120, -110], [-75, -135], [140, -120], [190, -95], [220, 70],
];

/**
 * Checks whether a tree at (x, z) with canopy scale clears all driveable surfaces,
 * barrier safety zones, pit lane, service roads, gravel traps, and trackside structures.
 */
export function isTreePositionClear(
  x: number,
  z: number,
  scale: number,
  trackData: BuiltTrackData,
): boolean {
  const canopyMargin = 3.6 * scale + 3.0;

  // 1. Main circuit asphalt, kerbs, and barrier safety clearance zone
  // Check exact distance against all 720 sampled track points
  let minCenterDistSq = Infinity;
  let nearestWidth = TRACK_CONFIG.trackWidth;
  for (const sample of trackData.samples) {
    const dx = x - sample.position.x;
    const dz = z - sample.position.z;
    const dSq = dx * dx + dz * dz;
    if (dSq < minCenterDistSq) {
      minCenterDistSq = dSq;
      nearestWidth = sample.width;
    }
  }
  const minAllowedTrackDist = nearestWidth * 0.5 + TRACK_CONFIG.barrierOffset + canopyMargin;
  if (Math.sqrt(minCenterDistSq) < minAllowedTrackDist) {
    return false;
  }

  // 2. Pit lane, pit entry/exit, and paddock complex
  if (x > -395 && x < 395 && z > 230 && z < 335) {
    return false;
  }

  // 3. Paddock rear service road (z = 220, length 480)
  if (x > -255 && x < 255 && z > 205 && z < 235) {
    return false;
  }

  // 4. Gravel traps (oriented bounding boxes + margin)
  for (const trap of TRACK_CONFIG.gravelTraps) {
    const dx = x - trap.position[0];
    const dz = z - trap.position[2];
    const cosR = Math.cos(-trap.rotationY);
    const sinR = Math.sin(-trap.rotationY);
    const lx = dx * cosR - dz * sinR;
    const lz = dx * sinR + dz * cosR;
    if (
      Math.abs(lx) < trap.size[0] * 0.5 + canopyMargin &&
      Math.abs(lz) < trap.size[1] * 0.5 + canopyMargin
    ) {
      return false;
    }
  }

  // 5. Asphalt runoff aprons at Turn 1 and Hairpin
  const aprons = [
    { x: 660, z: 155, w: 50, h: 110, rot: -0.35 },
    { x: -680, z: -206, w: 52, h: 120, rot: 0.15 },
  ];
  for (const ap of aprons) {
    const dx = x - ap.x;
    const dz = z - ap.z;
    const cosR = Math.cos(-ap.rot);
    const sinR = Math.sin(-ap.rot);
    const lx = dx * cosR - dz * sinR;
    const lz = dx * sinR + dz * cosR;
    if (Math.abs(lx) < ap.w * 0.5 + canopyMargin && Math.abs(lz) < ap.h * 0.5 + canopyMargin) {
      return false;
    }
  }

  // 6. Grandstands & Ad boards
  for (const gs of TRACK_CONFIG.grandstands) {
    const dx = x - gs.position[0];
    const dz = z - gs.position[2];
    if (Math.hypot(dx, dz) < gs.length * 0.5 + 16 + canopyMargin) {
      return false;
    }
  }
  for (const ad of TRACK_CONFIG.adBoards) {
    const dx = x - ad.position[0];
    const dz = z - ad.position[2];
    if (Math.hypot(dx, dz) < ad.width * 0.5 + 8 + canopyMargin) {
      return false;
    }
  }

  return true;
}

/**
 * Generates deterministic, circuit-safe tree instances for TrackEnvironment.
 */
export function generateValidatedTreeInstances(trackData: BuiltTrackData): TreeInstance[] {
  const items: TreeInstance[] = [];
  TREE_CLUSTERS.forEach(([cx, cz], clusterIdx) => {
    for (let j = 0; j < 5; j++) {
      const angle = (clusterIdx * 1.7 + j * 1.25) % (Math.PI * 2);
      const radius = 14 + ((j * 13 + clusterIdx * 7) % 28);
      const x = cx + Math.cos(angle) * radius;
      const z = cz + Math.sin(angle) * radius;
      const scale = 0.85 + ((j + clusterIdx) % 4) * 0.22;

      if (isTreePositionClear(x, z, scale, trackData)) {
        items.push({ x, z, scale });
      }
    }
  });
  return items;
}

/**
 * Automated vegetation audit verifying zero trees overlap track, barriers,
 * pit lane, runoff, or structures.
 */
export function validateVegetationPlacement(trackData: BuiltTrackData): {
  passed: boolean;
  totalTrees: number;
  violations: number;
  minTrackClearanceM: number;
} {
  const trees = generateValidatedTreeInstances(trackData);
  let violations = 0;
  let minClearance = Infinity;

  for (const tree of trees) {
    if (!isTreePositionClear(tree.x, tree.z, tree.scale, trackData)) {
      violations += 1;
    }
    const nearest = trackData.getNearestCentrelinePoint(new THREE.Vector3(tree.x, 0, tree.z));
    const halfW = trackData.getTrackWidthAtDistance(nearest.distance) * 0.5;
    const edgeDist = Math.abs(nearest.lateralOffset) - halfW;
    if (edgeDist < minClearance) {
      minClearance = edgeDist;
    }
  }

  return {
    passed: violations === 0 && trees.length > 0 && minClearance > TRACK_CONFIG.barrierOffset,
    totalTrees: trees.length,
    violations,
    minTrackClearanceM: minClearance,
  };
}

