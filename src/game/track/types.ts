import type * as THREE from 'three';

/**
 * Track domain contracts for circuit geometry, sector timing, and race infrastructure.
 */
export interface TrackMetadata {
  id: string;
  name: string;
  country: string;
  lengthMeters: number;
  sectorCount: number;
}

export type TrackSurfaceType = 'asphalt' | 'pit-lane' | 'kerb' | 'gravel' | 'grass';

export interface TrackSamplePoint {
  t: number;
  distance: number;
  width: number;
  position: THREE.Vector3;
  tangent: THREE.Vector3;
  normal: THREE.Vector3; // Right-hand lateral normal in XZ plane
  curvature: number;
}

export interface GridSlotTransform {
  slot: number;
  position: [number, number, number];
  rotationY: number;
}

export interface SectorBoundary {
  sector: 1 | 2 | 3;
  startDistance: number;
  endDistance: number;
  position: THREE.Vector3;
}

export interface KerbZoneConfig {
  id: string;
  startT: number;
  endT: number;
  side: 'left' | 'right' | 'both';
}

export interface GravelTrapConfig {
  id: string;
  position: [number, number, number];
  size: [number, number];
  rotationY: number;
}

export interface BrakingBoardConfig {
  id: string;
  distanceBeforeCornerT: number;
  side: -1 | 1;
  markers: Array<'150' | '100' | '50'>;
}

export interface GrandstandConfig {
  id: string;
  position: [number, number, number];
  rotationY: number;
  length: number;
  rows: number;
}

export interface AdBoardConfig {
  id: string;
  position: [number, number, number];
  rotationY: number;
  width: number;
  brand: string;
  accentColor: string;
}

export interface PitLaneConfig {
  offsetFromMainStraight: number;
  width: number;
  entryX: number;
  exitX: number;
  mainStraightZ: number;
  buildingZ: number;
  controlPoints: Array<[number, number, number]>;
}

export interface TrackConfigData {
  metadata: TrackMetadata;
  trackWidth: number;
  mainStraightWidth: number;
  samplingResolution: number;
  kerbWidth: number;
  kerbLengthStep: number;
  barrierOffset: number;
  barrierHeight: number;
  startFinishT: number;
  gridSlots: number;
  controlPoints: Array<[number, number, number]>;
  kerbZones: KerbZoneConfig[];
  gravelTraps: GravelTrapConfig[];
  brakingBoards: BrakingBoardConfig[];
  grandstands: GrandstandConfig[];
  adBoards: AdBoardConfig[];
  pitLane: PitLaneConfig;
}
