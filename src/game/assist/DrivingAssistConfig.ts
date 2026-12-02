export type AssistLevel = 'off' | 'low' | 'medium' | 'high' | 'full';
export type AssistPreset = AssistLevel | 'custom';
export type StabilityControlLevel = 'off' | 'low' | 'medium' | 'high';

export interface DrivingAssistSettings {
  preset: AssistPreset;
  steering: AssistLevel;
  braking: AssistLevel;
  throttle: AssistLevel;
  stabilityControl?: StabilityControlLevel;
  correctionStrength: number; // 0.0 .. 1.0
  manualOverride: boolean;
}

export interface AssistTelemetry {
  preset: AssistPreset;
  steeringActive: boolean;
  brakingActive: boolean;
  throttleActive: boolean;
  crossTrackErrorM: number;
  headingErrorRad: number;
  targetSpeedKmh: number;
  lookAheadDistanceM: number;
  playerSteer: number;
  assistSteer: number;
  finalSteer: number;
  autoBrake: number;
  throttleLimit: number;
}

export const ASSIST_PRESET_MAP: Record<
  AssistLevel,
  {
    steering: AssistLevel;
    braking: AssistLevel;
    throttle: AssistLevel;
    stabilityControl: StabilityControlLevel;
  }
> = {
  off: { steering: 'off', braking: 'off', throttle: 'off', stabilityControl: 'off' },
  low: { steering: 'low', braking: 'off', throttle: 'low', stabilityControl: 'low' },
  medium: { steering: 'medium', braking: 'low', throttle: 'medium', stabilityControl: 'medium' },
  high: { steering: 'high', braking: 'high', throttle: 'high', stabilityControl: 'high' },
  full: { steering: 'full', braking: 'full', throttle: 'full', stabilityControl: 'high' },
};

export const STEERING_ASSIST_GAINS: Record<
  AssistLevel,
  { weight: number; maxAuthority: number; rateLimitPerSec: number }
> = {
  off: { weight: 0, maxAuthority: 0, rateLimitPerSec: 0 },
  low: { weight: 0.25, maxAuthority: 0.28, rateLimitPerSec: 2.2 },
  medium: { weight: 0.52, maxAuthority: 0.55, rateLimitPerSec: 3.2 },
  high: { weight: 0.82, maxAuthority: 0.85, rateLimitPerSec: 4.5 },
  full: { weight: 1.0, maxAuthority: 1.0, rateLimitPerSec: 5.5 },
};

export const BRAKING_ASSIST_GAINS: Record<
  AssistLevel,
  { enabled: boolean; maxBrake: number; comfortDecelMs2: number; triggerRatio: number }
> = {
  off: { enabled: false, maxBrake: 0, comfortDecelMs2: 20, triggerRatio: 1.5 },
  low: { enabled: true, maxBrake: 0.45, comfortDecelMs2: 19.5, triggerRatio: 0.92 },
  medium: { enabled: true, maxBrake: 0.72, comfortDecelMs2: 18.8, triggerRatio: 0.85 },
  high: { enabled: true, maxBrake: 0.95, comfortDecelMs2: 18.0, triggerRatio: 0.78 },
  full: { enabled: true, maxBrake: 1.0, comfortDecelMs2: 17.5, triggerRatio: 0.74 },
};

export const THROTTLE_ASSIST_GAINS: Record<
  AssistLevel,
  { enabled: boolean; autoAccelerate: boolean; limitStrength: number }
> = {
  off: { enabled: false, autoAccelerate: false, limitStrength: 0 },
  low: { enabled: true, autoAccelerate: false, limitStrength: 0.35 },
  medium: { enabled: true, autoAccelerate: false, limitStrength: 0.65 },
  high: { enabled: true, autoAccelerate: false, limitStrength: 0.95 },
  full: { enabled: true, autoAccelerate: true, limitStrength: 1.0 },
};

