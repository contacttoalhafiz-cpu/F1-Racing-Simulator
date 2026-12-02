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
  underfloorClearanceMeters: number;
}

export interface VehicleMountPoints {
  /** Seated driver eye position [x, y, z] in vehicle-local space. */
  cockpitCameraOffset: [number, number, number];
  /** Default forward look target [x, y, z] in vehicle-local space. */
  cockpitCameraTargetOffset: [number, number, number];
  /** Default cockpit camera pitch in degrees (negative = pitched slightly downward). */
  cockpitCameraPitchDeg: number;
  centreOfMassOffset: [number, number, number];
  steeringWheelPivot: [number, number, number];
  steeringWheelTiltRad: number;
  rearWingFlapPivot: [number, number, number];
  /** Rear-facing camera attachment points [x, y, z] for future mirror render textures. */
  mirrorCameraLeft: [number, number, number];
  mirrorCameraRight: [number, number, number];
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

/**
 * Stable transform hierarchy exposed by any visual vehicle model (procedural or GLTF/GLB)
 * so physics, controls, wheel animation, and telemetry remain decoupled from rendering.
 */
export interface VehicleRigRefs {
  chassisRoot: THREE.Group | null;
  driverEyeMount: THREE.Object3D | null;
  frontLeftSteer: THREE.Group | null;
  frontRightSteer: THREE.Group | null;
  wheelSpin: Record<'fl' | 'fr' | 'rl' | 'rr', THREE.Group | null>;
  steeringWheel: THREE.Group | null;
  rearWingFlap: THREE.Group | null;
  mirrorCameraLeft: THREE.Group | null;
  mirrorCameraRight: THREE.Group | null;
  mirrorLeftMaterial?: THREE.MeshBasicMaterial;
  mirrorRightMaterial?: THREE.MeshBasicMaterial;
  brakeLightMaterial?: THREE.MeshStandardMaterial;
}

export interface CockpitDebugOverrides {
  eyeHeightOffset: number;
  eyeLongitudinalOffset: number;
  pitchDeg: number;
}
