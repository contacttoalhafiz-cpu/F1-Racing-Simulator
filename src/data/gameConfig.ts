export type GraphicsQuality = 'low' | 'medium' | 'high';
export type CameraPreset = 'overview' | 'cockpit';
export type InspectionCameraMode =
  | 'overview'
  | 'main-straight'
  | 'hairpin'
  | 'pit-lane'
  | 'cockpit'
  | 'chase'
  | 'car-inspection';

export interface QualityPresetConfig {
  label: string;
  dpr: [number, number];
  shadowMapSize: number;
  antialias: boolean;
}

export const GAME_CONFIG = {
  title: 'F1 RACING SIMULATOR',
  subtitle: 'FORMULA TELEMETRY & CHASSIS FOUNDATION',
  version: '0.1.0-alpha',
  milestone: 'Task 1.2B // Circuit Realism & Scale',
  sceneBackground: '#0f1218',
  /** Vertical FOV in degrees (Three.js PerspectiveCamera uses vertical FOV). */
  defaultFov: 65,
  minFov: 50,
  maxFov: 90,
  cameraNear: 0.25,
  cameraFar: 4500,
  cameraMounts: {
    overview: {
      position: [0, 720, 860] as [number, number, number],
      target: [0, 0, -25] as [number, number, number],
    },
    'main-straight': {
      position: [-80, 5.2, 325] as [number, number, number],
      target: [30, 1.5, 318] as [number, number, number],
    },
    hairpin: {
      position: [-550, 46, -310] as [number, number, number],
      target: [-620, 0, -165] as [number, number, number],
    },
    'pit-lane': {
      position: [-230, 16, 296] as [number, number, number],
      target: [50, 3, 280] as [number, number, number],
    },
    cockpit: {
      position: [0, 0.69, 0.16] as [number, number, number],
      target: [0, -0.25, -17.84] as [number, number, number],
    },
    chase: {
      position: [0, 1.85, 5.4] as [number, number, number],
      target: [0, 0.75, -8.0] as [number, number, number],
    },
    'car-inspection': {
      position: [-3.8, 1.75, -4.4] as [number, number, number],
      target: [0, 0.48, 0] as [number, number, number],
    },
  },
} as const;

export const QUALITY_PRESETS: Record<GraphicsQuality, QualityPresetConfig> = {
  low: {
    label: 'Low',
    dpr: [1, 1],
    shadowMapSize: 512,
    antialias: false,
  },
  medium: {
    label: 'Medium',
    dpr: [1, 1.5],
    shadowMapSize: 1024,
    antialias: true,
  },
  high: {
    label: 'High',
    dpr: [1, 2],
    shadowMapSize: 2048,
    antialias: true,
  },
};
