import type * as THREE from 'three';

/**
 * Vehicle domain contracts for modular rendering and future physics integration.
 * Coordinate convention:
 *   +X = lateral right, +Y = vertical up, -Z = forward (racing direction).
 *   Origin (0, 0, 0) = ground contact plane at geometric centre of wheelbase.
 */
export interface VehicleDimensions {
  lengthMeters: number;
  widthMeters: number;
  wheelbaseMeters: number;
  frontTrackWidthMeters: number;
  rearTrackWidthMeters: number;
  tyreDiameterMeters: number;
  frontTyreWidthMeters: number;
  rearTyreWidthMeters: number;
}

export interface VehicleMountPoints {
  cockpitCameraOffset: [number, number, number];
  cockpitCameraTargetOffset: [number, number, number];
  centreOfMassOffset: [number, number, number];
  steeringWheelPivot: [number, number, number];
  steeringWheelTiltRad: number;
  rearWingFlapPivot: [number, number, number];
}

export interface WheelMountConfig {
  id: 'fl' | 'fr' | 'rl' | 'rr';
  isFront: boolean;
  isLeft: boolean;
  position: [number, number, number];
  tyreRadius: number;
  tyreWidth: number;
}

export interface VehicleSpec {
  id: string;
  name: string;
  racingNumber: string;
  dimensions: VehicleDimensions;
  mounts: VehicleMountPoints;
  wheels: Record<'fl' | 'fr' | 'rl' | 'rr', WheelMountConfig>;
}

export interface VehicleRigRefs {
  chassisRoot: THREE.Group | null;
  frontLeftSteer: THREE.Group | null;
  frontRightSteer: THREE.Group | null;
  wheelSpin: Record<'fl' | 'fr' | 'rl' | 'rr', THREE.Group | null>;
  steeringWheel: THREE.Group | null;
  rearWingFlap: THREE.Group | null;
}
