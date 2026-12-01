import * as THREE from 'three';
import { VEHICLE_CONFIG } from '@/game/vehicle/VehicleConfig';
import type { VehiclePhysicsParams } from './types';

/**
 * Authoritative SI physical parameters for the AV-01 Formula car.
 */
export const AV01_PHYSICS_PARAMS: VehiclePhysicsParams = {
  massKg: 798,
  yawInertiaKgM2: 1240,
  cgHeightMeters: VEHICLE_CONFIG.mounts.centreOfMassOffset[1],
  frontWeightBias: 0.47,
  wheelbaseMeters: VEHICLE_CONFIG.dimensions.wheelbaseMeters,
  frontTrackWidthMeters: VEHICLE_CONFIG.dimensions.frontTrackWidthMeters,
  rearTrackWidthMeters: VEHICLE_CONFIG.dimensions.rearTrackWidthMeters,
  tyreRadiusMeters: VEHICLE_CONFIG.wheels.fl.tyreRadius,
  suspensionRestLengthMeters: 0.08,
  suspensionTravelMeters: 0.055,
  springStiffnessFrontNPerM: 92000,
  springStiffnessRearNPerM: 104000,
  damperFrontNSPerM: 6400,
  damperRearNSPerM: 7100,
  dragAreaCdA: 1.02,
  downforceAreaClA: 3.35,
  frontAeroBalance: 0.44,
  rollingResistanceCoeff: 0.015,
  maxBrakeForceN: 22000,
  brakeBiasFront: 0.68,
  maxSteerRad: THREE.MathUtils.degToRad(26),
  gearRatios: {
    [-1]: -2.9,
    0: 0,
    1: 3.15,
    2: 2.38,
    3: 1.86,
    4: 1.5,
    5: 1.24,
    6: 1.05,
    7: 0.9,
    8: 0.78,
  },
  finalDriveRatio: 4.15,
  idleRpm: 3800,
  shiftUpRpm: 12200,
  shiftDownRpm: 7600,
  redlineRpm: 12800,
  revLimiterRpm: 13000,
  wheelInertiaKgM2: 1.25,
};

/**
 * Speed-dependent steering limit table (km/h -> max front wheel angle in degrees).
 * Ensures parking maneuverability while preventing high-speed snap spins.
 */
const STEER_LIMIT_CURVE: Array<[number, number]> = [
  [0, 26.0],
  [30, 20.0],
  [60, 14.0],
  [120, 7.5],
  [200, 4.0],
  [300, 2.5],
];

export function getMaxSteerAngleRad(speedKmh: number): number {
  const s = Math.max(0, speedKmh);
  for (let i = 0; i < STEER_LIMIT_CURVE.length - 1; i++) {
    const [s0, deg0] = STEER_LIMIT_CURVE[i];
    const [s1, deg1] = STEER_LIMIT_CURVE[i + 1];
    if (s <= s1) {
      const t = (s - s0) / (s1 - s0);
      return THREE.MathUtils.degToRad(deg0 + (deg1 - deg0) * t);
    }
  }
  return THREE.MathUtils.degToRad(STEER_LIMIT_CURVE[STEER_LIMIT_CURVE.length - 1][1]);
}

/**
 * Formula V6 Hybrid-style torque curve (Nm) vs engine RPM.
 */
export function getEngineTorqueNm(rpm: number): number {
  const clamped = Math.max(3000, Math.min(13200, rpm));
  if (clamped < 6000) {
    return 320 + ((clamped - 3000) / 3000) * 140;
  }
  if (clamped < 10500) {
    return 460 + ((clamped - 6000) / 4500) * 110;
  }
  if (clamped < 12600) {
    return 570 - ((clamped - 10500) / 2100) * 55;
  }
  return Math.max(0, 515 * (1 - (clamped - 12600) / 600));
}
