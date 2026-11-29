import * as THREE from 'three';
import { TRACK_CONFIG } from './TrackConfig';
import type {
  GridSlotTransform,
  SectorBoundary,
  TrackConfigData,
  TrackSamplePoint,
  TrackSurfaceType,
} from './types';

export interface BuiltTrackData {
  curve: THREE.CatmullRomCurve3;
  pitLaneCurve: THREE.CatmullRomCurve3;
  samples: TrackSamplePoint[];
  totalLength: number;
  startFinishSample: TrackSamplePoint;
  startFinishLine: {
    distance: number;
    position: THREE.Vector3;
    direction: THREE.Vector3;
    width: number;
  };
  startingGrid: GridSlotTransform[];
  sectors: SectorBoundary[];
  pitEntry: { distanceOnTrack: number; position: THREE.Vector3 };
  pitExit: { distanceOnTrack: number; position: THREE.Vector3 };
  boundaries: {
    left: THREE.Vector3[];
    right: THREE.Vector3[];
  };
  carSpawn: {
    position: [number, number, number];
    rotationY: number;
  };
  getPositionAtDistance: (distanceMeters: number) => THREE.Vector3;
  getDirectionAtDistance: (distanceMeters: number) => THREE.Vector3;
  getNormalAtDistance: (distanceMeters: number) => THREE.Vector3;
  getTrackWidthAtDistance: (distanceMeters: number) => number;
  getNearestCentrelinePoint: (worldPos: THREE.Vector3) => {
    distance: number;
    point: THREE.Vector3;
    lateralOffset: number;
  };
  getSurfaceTypeAt: (worldPos: THREE.Vector3) => TrackSurfaceType;
}

function computeTrackWidthAtT(t: number, config: TrackConfigData): number {
  // Smoothly widen to mainStraightWidth along the main straight (t in [0.95..1] or [0..0.10])
  const inMainStraight = t <= 0.085 || t >= 0.965;
  if (inMainStraight) {
    return config.mainStraightWidth;
  }
  if (t > 0.085 && t < 0.125) {
    const alpha = (t - 0.085) / 0.04;
    const blend = 0.5 - 0.5 * Math.cos(Math.PI * alpha);
    return THREE.MathUtils.lerp(config.mainStraightWidth, config.trackWidth, blend);
  }
  if (t > 0.925 && t < 0.965) {
    const alpha = (t - 0.925) / 0.04;
    const blend = 0.5 - 0.5 * Math.cos(Math.PI * alpha);
    return THREE.MathUtils.lerp(config.trackWidth, config.mainStraightWidth, blend);
  }
  return config.trackWidth;
}

/**
 * Builds the authoritative closed-loop circuit geometry and simulation query API
 * from TrackConfigData. All lengths and coordinates are in metres (1 unit = 1m).
 */
export function buildTrackData(config: TrackConfigData = TRACK_CONFIG): BuiltTrackData {
  const vectors = config.controlPoints.map(([x, y, z]) => new THREE.Vector3(x, y, z));
  const curve = new THREE.CatmullRomCurve3(vectors, true, 'centripetal', 0.5);
  const totalLength = curve.getLength();

  const pitVectors = config.pitLane.controlPoints.map(([x, y, z]) => new THREE.Vector3(x, y, z));
  const pitLaneCurve = new THREE.CatmullRomCurve3(pitVectors, false, 'centripetal', 0.5);

  const samples: TrackSamplePoint[] = [];
  const leftBoundary: THREE.Vector3[] = [];
  const rightBoundary: THREE.Vector3[] = [];
  const up = new THREE.Vector3(0, 1, 0);

  for (let i = 0; i < config.samplingResolution; i++) {
    const t = i / config.samplingResolution;
    const distance = t * totalLength;
    const width = computeTrackWidthAtT(t, config);
    const position = curve.getPointAt(t);
    const tangent = curve.getTangentAt(t).setY(0).normalize();
    const normal = new THREE.Vector3().crossVectors(tangent, up).normalize();

    const prevT = (t - 1 / config.samplingResolution + 1) % 1;
    const nextT = (t + 1 / config.samplingResolution) % 1;
    const prevTan = curve.getTangentAt(prevT).setY(0).normalize();
    const nextTan = curve.getTangentAt(nextT).setY(0).normalize();
    const curvature = prevTan.angleTo(nextTan);

    samples.push({ t, distance, width, position, tangent, normal, curvature });
    leftBoundary.push(position.clone().addScaledVector(normal, -width / 2));
    rightBoundary.push(position.clone().addScaledVector(normal, width / 2));
  }

  const startPos = curve.getPointAt(config.startFinishT);
  const startTan = curve.getTangentAt(config.startFinishT).setY(0).normalize();
  const startNormal = new THREE.Vector3().crossVectors(startTan, up).normalize();
  const startDistance = config.startFinishT * totalLength;
  const startWidth = computeTrackWidthAtT(config.startFinishT, config);

  const startFinishSample: TrackSamplePoint = {
    t: config.startFinishT,
    distance: startDistance,
    width: startWidth,
    position: startPos,
    tangent: startTan,
    normal: startNormal,
    curvature: 0,
  };

  const startingGrid: GridSlotTransform[] = [];
  const gridYaw = Math.atan2(-startTan.x, -startTan.z);
  for (let i = 0; i < config.gridSlots; i++) {
    const row = Math.floor(i / 2);
    const isLeft = i % 2 === 0;
    const longitudinalOffset = -8 - row * 16 - (isLeft ? 0 : 8);
    const lateralOffset = isLeft ? -3.2 : 3.2;
    const slotPos = startPos
      .clone()
      .addScaledVector(startTan, longitudinalOffset)
      .addScaledVector(startNormal, lateralOffset);

    startingGrid.push({
      slot: i + 1,
      position: [slotPos.x, 0.16, slotPos.z],
      rotationY: gridYaw,
    });
  }

  const sectors: SectorBoundary[] = ([1, 2, 3] as const).map((sector, idx) => {
    const startDist = (idx * totalLength) / 3;
    const endDist = ((idx + 1) * totalLength) / 3;
    return {
      sector,
      startDistance: startDist,
      endDistance: endDist,
      position: curve.getPointAt((startDist / totalLength) % 1),
    };
  });

  const normalizeDistance = (d: number) => ((d % totalLength) + totalLength) % totalLength;

  const getPositionAtDistance = (distanceMeters: number) =>
    curve.getPointAt(normalizeDistance(distanceMeters) / totalLength);

  const getDirectionAtDistance = (distanceMeters: number) =>
    curve.getTangentAt(normalizeDistance(distanceMeters) / totalLength).setY(0).normalize();

  const getNormalAtDistance = (distanceMeters: number) =>
    new THREE.Vector3().crossVectors(getDirectionAtDistance(distanceMeters), up).normalize();

  const getTrackWidthAtDistance = (distanceMeters: number) =>
    computeTrackWidthAtT(normalizeDistance(distanceMeters) / totalLength, config);

  const getNearestCentrelinePoint = (worldPos: THREE.Vector3) => {
    let bestSample = samples[0];
    let minDistSq = Infinity;
    for (const s of samples) {
      const dx = worldPos.x - s.position.x;
      const dz = worldPos.z - s.position.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < minDistSq) {
        minDistSq = dSq;
        bestSample = s;
      }
    }
    const delta = new THREE.Vector3(
      worldPos.x - bestSample.position.x,
      0,
      worldPos.z - bestSample.position.z,
    );
    const lateralOffset = delta.dot(bestSample.normal);
    return {
      distance: bestSample.distance,
      point: bestSample.position.clone(),
      lateralOffset,
    };
  };

  const getSurfaceTypeAt = (worldPos: THREE.Vector3): TrackSurfaceType => {
    const nearest = getNearestCentrelinePoint(worldPos);
    const halfW = getTrackWidthAtDistance(nearest.distance) / 2;
    if (Math.abs(nearest.lateralOffset) <= halfW) {
      return 'asphalt';
    }
    if (Math.abs(nearest.lateralOffset) <= halfW + config.kerbWidth) {
      return 'kerb';
    }
    const pitZ = config.pitLane.mainStraightZ - config.pitLane.offsetFromMainStraight;
    if (
      worldPos.x >= config.pitLane.entryX &&
      worldPos.x <= config.pitLane.exitX &&
      Math.abs(worldPos.z - pitZ) <= config.pitLane.width / 2
    ) {
      return 'pit-lane';
    }
    return 'grass';
  };

  const pitEntryPos = pitLaneCurve.getPointAt(0);
  const pitExitPos = pitLaneCurve.getPointAt(1);

  return {
    curve,
    pitLaneCurve,
    samples,
    totalLength,
    startFinishSample,
    startFinishLine: {
      distance: startDistance,
      position: startPos,
      direction: startTan,
      width: startWidth,
    },
    startingGrid,
    sectors,
    pitEntry: {
      distanceOnTrack: getNearestCentrelinePoint(pitEntryPos).distance,
      position: pitEntryPos,
    },
    pitExit: {
      distanceOnTrack: getNearestCentrelinePoint(pitExitPos).distance,
      position: pitExitPos,
    },
    boundaries: {
      left: leftBoundary,
      right: rightBoundary,
    },
    carSpawn: {
      position: startingGrid[0].position,
      rotationY: startingGrid[0].rotationY,
    },
    getPositionAtDistance,
    getDirectionAtDistance,
    getNormalAtDistance,
    getTrackWidthAtDistance,
    getNearestCentrelinePoint,
    getSurfaceTypeAt,
  };
}
