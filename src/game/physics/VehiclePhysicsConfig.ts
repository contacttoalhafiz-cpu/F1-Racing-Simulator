import * as THREE from 'three';
import { VEHICLE_CONFIG } from '@/game/vehicle/VehicleConfig';
import type { VehiclePhysicsParams } from './types';

/**
 * Authoritative SI physical parameters for the AV-01 Formula car.
 */
export const AV01_PHYSICS_PARAMS: VehiclePhysicsParams = {
  massKg: 798,
  yawInertiaKgM2: 1210,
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
  downforceAreaClA: 3.6,
  frontAeroBalance: 0.435,
  rollingResistanceCoeff: 0.015,
  maxBrakeForceN: 24000,
  brakeBiasFront: 0.72,
  maxSteerRad: THREE.MathUtils.degToRad(28),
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
 * Calibrated for Apex Valley Circuit hairpins, medium S-sections, and high-speed sweepers.
 */
const STEER_LIMIT_CURVE: Array<[number, number]> = [
  [0, 27.5],
  [40, 20.5],
  [80, 11.8],
  [120, 8.6],
  [160, 5.6],
  [200, 4.0],
  [250, 2.9],
  [300, 2.3],
  [320, 2.1],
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
 * Computes Ackermann inner/outer front wheel steering angles for a center steer angle.
 * Positive centerSteerRad = turning left (+Y).
 */
export function getAckermannWheelAngles(
  centerSteerRad: number,
  wheelbase: number,
  trackWidth: number,
): { left: number; right: number } {
  if (Math.abs(centerSteerRad) < 1e-4) {
    return { left: 0, right: 0 };
  }
  const tanC = Math.tan(Math.abs(centerSteerRad));
  const turnRadius = wheelbase / tanC;
  const halfT = trackWidth * 0.5;
  const inner = Math.atan2(wheelbase, Math.max(0.5, turnRadius - halfT));
  const outer = Math.atan2(wheelbase, turnRadius + halfT);
  return centerSteerRad > 0
    ? { left: inner, right: outer }
    : { left: -outer, right: -inner };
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
