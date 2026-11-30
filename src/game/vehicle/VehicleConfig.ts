import type { VehicleSpec } from './types';

/**
 * Centralized prototype dimensions and mount points for the fictional AV-01 Formula.
 * Scale: 1 Three.js world unit = 1 metre.
 * Local coordinate convention:
 *   +X = Right, +Y = Up, -Z = Forward (racing direction).
 *   Origin (0, 0, 0) = asphalt contact plane at wheelbase centre.
 *
 * Camera FOV note:
 *   Three.js PerspectiveCamera uses VERTICAL FOV in degrees (default 65°, range 50°–90°).
 */
export const VEHICLE_CONFIG: VehicleSpec = {
  id: 'av-01-formula',
  name: 'AV-01 Formula',
  racingNumber: '01',
  dimensions: {
    lengthMeters: 5.5,
    widthMeters: 2.0,
    wheelbaseMeters: 3.6,
    frontTrackWidthMeters: 1.68,
    rearTrackWidthMeters: 1.6,
    tyreDiameterMeters: 0.72,
    frontTyreWidthMeters: 0.3,
    rearTyreWidthMeters: 0.4,
    underfloorClearanceMeters: 0.085,
  },
  mounts: {
    cockpitCameraOffset: [0, 0.69, 0.16],
    cockpitCameraTargetOffset: [0, -0.25, -17.84],
    cockpitCameraPitchDeg: -3.0,
    centreOfMassOffset: [0, 0.31, 0.14],
    steeringWheelPivot: [0, 0.55, -0.34],
    steeringWheelTiltRad: -0.34,
    rearWingFlapPivot: [0, 0.94, 2.38],
    mirrorCameraLeft: [-0.43, 0.63, -0.34],
    mirrorCameraRight: [0.43, 0.63, -0.34],
  },
  wheels: {
    fl: {
      id: 'fl',
      isFront: true,
      isLeft: true,
      position: [-0.84, 0.36, -1.8],
      tyreRadius: 0.36,
      tyreWidth: 0.3,
    },
    fr: {
      id: 'fr',
      isFront: true,
      isLeft: false,
      position: [0.84, 0.36, -1.8],
      tyreRadius: 0.36,
      tyreWidth: 0.3,
    },
    rl: {
      id: 'rl',
      isFront: false,
      isLeft: true,
      position: [-0.8, 0.36, 1.8],
      tyreRadius: 0.36,
      tyreWidth: 0.4,
    },
    rr: {
      id: 'rr',
      isFront: false,
      isLeft: false,
      position: [0.8, 0.36, 1.8],
      tyreRadius: 0.36,
      tyreWidth: 0.4,
    },
  },
};
