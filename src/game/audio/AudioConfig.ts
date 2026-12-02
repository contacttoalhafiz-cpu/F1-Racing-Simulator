import type { InspectionCameraMode } from '@/data/gameConfig';
import { AV01_PHYSICS_PARAMS } from '@/game/physics/VehiclePhysicsConfig';

export type AudioBusId =
  | 'master'
  | 'engine'
  | 'transmission'
  | 'tyres'
  | 'wind'
  | 'environment'
  | 'effects'
  | 'ui';

export type CameraAudioProfileId = 'cockpit' | 'chase' | 'external';

export interface CameraAudioProfile {
  id: CameraAudioProfileId;
  engineGain: number;
  engineLowpassHz: number;
  exhaustGain: number;
  transmissionGain: number;
  tyreGain: number;
  windGain: number;
  surfaceGain: number;
}

export interface AudioSettings {
  masterVolume: number;
  engineVolume: number;
  opponentEngineVolume: number;
  transmissionVolume: number;
  tyresVolume: number;
  windVolume: number;
  environmentVolume: number;
  effectsVolume: number;
  uiVolume: number;
  spatialAudioEnabled: boolean;
  muted: boolean;
}

export const DEFAULT_AUDIO_SETTINGS: AudioSettings = {
  masterVolume: 0.85,
  engineVolume: 0.85,
  opponentEngineVolume: 0.72,
  transmissionVolume: 0.75,
  tyresVolume: 0.8,
  windVolume: 0.65,
  environmentVolume: 0.5,
  effectsVolume: 0.85,
  uiVolume: 0.75,
  spatialAudioEnabled: true,
  muted: false,
};

export const ENGINE_AUDIO_RPM = {
  idleRpm: AV01_PHYSICS_PARAMS.idleRpm,
  shiftUpRpm: AV01_PHYSICS_PARAMS.shiftUpRpm,
  redlineRpm: AV01_PHYSICS_PARAMS.redlineRpm,
  revLimiterRpm: AV01_PHYSICS_PARAMS.revLimiterRpm,
} as const;

export const CAMERA_AUDIO_PROFILES: Record<CameraAudioProfileId, CameraAudioProfile> = {
  cockpit: {
    id: 'cockpit',
    engineGain: 0.78,
    engineLowpassHz: 2150,
    exhaustGain: 0.52,
    transmissionGain: 1.35,
    tyreGain: 0.9,
    windGain: 0.85,
    surfaceGain: 1.05,
  },
  chase: {
    id: 'chase',
    engineGain: 1.0,
    engineLowpassHz: 6400,
    exhaustGain: 1.15,
    transmissionGain: 0.7,
    tyreGain: 1.0,
    windGain: 1.0,
    surfaceGain: 0.95,
  },
  external: {
    id: 'external',
    engineGain: 0.95,
    engineLowpassHz: 4900,
    exhaustGain: 1.0,
    transmissionGain: 0.55,
    tyreGain: 0.85,
    windGain: 0.45,
    surfaceGain: 0.85,
  },
};

export function resolveCameraAudioProfile(mode: InspectionCameraMode): CameraAudioProfile {
  if (mode === 'cockpit') return CAMERA_AUDIO_PROFILES.cockpit;
  if (mode === 'chase') return CAMERA_AUDIO_PROFILES.chase;
  return CAMERA_AUDIO_PROFILES.external;
}

