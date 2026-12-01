import type { TrackSurfaceType } from '@/game/track/types';
import type { AssistTelemetry } from '@/game/assist/DrivingAssistConfig';
import type { LapTimingTelemetry } from '@/game/race/types';

export type TransmissionMode = 'auto' | 'manual';

export type PhysicsSurfaceType = TrackSurfaceType | 'pit-lane';

export interface VehiclePhysicsParams {
  massKg: number;
  yawInertiaKgM2: number;
  cgHeightMeters: number;
  frontWeightBias: number;
  wheelbaseMeters: number;
  frontTrackWidthMeters: number;
  rearTrackWidthMeters: number;
  tyreRadiusMeters: number;
  suspensionRestLengthMeters: number;
  suspensionTravelMeters: number;
  springStiffnessFrontNPerM: number;
  springStiffnessRearNPerM: number;
  damperFrontNSPerM: number;
  damperRearNSPerM: number;
  dragAreaCdA: number;
  downforceAreaClA: number;
  frontAeroBalance: number;
  rollingResistanceCoeff: number;
  maxBrakeForceN: number;
  brakeBiasFront: number;
  maxSteerRad: number;
  gearRatios: Record<number, number>;
  finalDriveRatio: number;
  idleRpm: number;
  shiftUpRpm: number;
  shiftDownRpm: number;
  redlineRpm: number;
  revLimiterRpm: number;
  wheelInertiaKgM2: number;
}

export interface DriverInputs {
  throttle: number;
  brake: number;
  reverse: number;
  steer: number;
}

export interface WheelPhysicsState {
  id: 'fl' | 'fr' | 'rl' | 'rr';
  surface: PhysicsSurfaceType;
  inContact: boolean;
  compressionMeters: number;
  normalLoadN: number;
  slipRatio: number;
  slipAngleRad: number;
  longitudinalForceN: number;
  lateralForceN: number;
  angularVelocityRadS: number;
  rotationRad: number;
  steerRad: number;
  locked: boolean;
  spinning: boolean;
}

export interface VehicleDynamicsTelemetry {
  frontAxleLoadN: number;
  rearAxleLoadN: number;
  longWeightTransferN: number;
  frontLatGripUtil: number;
  rearLatGripUtil: number;
  frontCombinedUtil: number;
  rearCombinedUtil: number;
  frontSlipAngleDeg: number;
  rearSlipAngleDeg: number;
  brakeBiasFront: number;
  yawRateRadS: number;
  yawAccelRadS2: number;
  steerAngleDeg: number;
  manualBrake: number;
  autoBrake: number;
}

export interface VehicleTelemetryState {
  position: [number, number, number];
  rawPosition: [number, number, number];
  prevPosition: [number, number, number];
  quaternion: [number, number, number, number];
  yaw: number;
  speedMs: number;
  speedKmh: number;
  rpm: number;
  gear: number; // -1 = R, 0 = N, 1..8 = forward gears
  throttle: number;
  brake: number;
  steer: number;
  pitchRad: number;
  rollRad: number;
  downforceN: number;
  dragN: number;
  lateralG: number;
  longitudinalG: number;
  surface: PhysicsSurfaceType;
  transmissionMode: TransmissionMode;
  absEnabled: boolean;
  tcEnabled: boolean;
  physicsTick: number;
  substepsThisFrame: number;
  fixedDt: number;
  accumulator: number;
  alpha: number;
  wheels: Record<'fl' | 'fr' | 'rl' | 'rr', WheelPhysicsState>;
  assist?: AssistTelemetry;
  lapTiming?: LapTimingTelemetry;
  dynamics?: VehicleDynamicsTelemetry;
}

