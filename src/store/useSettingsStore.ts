import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import {
  CameraPreset,
  GAME_CONFIG,
  GraphicsQuality,
} from '@/data/gameConfig';
import type { TransmissionMode } from '@/game/physics/types';

export type RacingLineMode = 'full' | 'corners' | 'off';

export interface SettingsState {
  graphicsQuality: GraphicsQuality;
  shadowsEnabled: boolean;
  cockpitFov: number;
  chaseFov: number;
  chaseFixedDistance: boolean;
  cockpitHeadMovement: boolean;
  hudVisible: boolean;
  hudScale: number;
  hudOpacity: number;
  speedometerVisible: boolean;
  timingPanelVisible: boolean;
  minimapVisible: boolean;
  minimapSize: number;
  minimapOpacity: number;
  racingLineMode: RacingLineMode;
  racingLineOpacity: number;
  developerMode: boolean;
  showGrid: boolean;
  cameraPreset: CameraPreset;
  transmissionMode: TransmissionMode;
  absEnabled: boolean;
  tcEnabled: boolean;
  steeringSensitivity: number;
  cameraVibration: number;
  setGraphicsQuality: (quality: GraphicsQuality) => void;
  setShadowsEnabled: (enabled: boolean) => void;
  setCockpitFov: (fov: number) => void;
  setChaseFov: (fov: number) => void;
  setChaseFixedDistance: (fixed: boolean) => void;
  setCockpitHeadMovement: (enabled: boolean) => void;
  setHudVisible: (visible: boolean) => void;
  setHudScale: (scale: number) => void;
  setHudOpacity: (opacity: number) => void;
  setSpeedometerVisible: (visible: boolean) => void;
  setTimingPanelVisible: (visible: boolean) => void;
  setMinimapVisible: (visible: boolean) => void;
  setMinimapSize: (size: number) => void;
  setMinimapOpacity: (opacity: number) => void;
  setRacingLineMode: (mode: RacingLineMode) => void;
  setRacingLineOpacity: (opacity: number) => void;
  setDeveloperMode: (enabled: boolean) => void;
  setShowGrid: (show: boolean) => void;
  setCameraPreset: (preset: CameraPreset) => void;
  setTransmissionMode: (mode: TransmissionMode) => void;
  setAbsEnabled: (enabled: boolean) => void;
  setTcEnabled: (enabled: boolean) => void;
  setSteeringSensitivity: (sensitivity: number) => void;
  setCameraVibration: (vibration: number) => void;
  resetHudDefaults: () => void;
  resetDefaults: () => void;
}

const DEFAULT_HUD_SETTINGS = {
  hudVisible: true,
  hudScale: 1.0,
  hudOpacity: 0.92,
  speedometerVisible: true,
  timingPanelVisible: true,
  minimapVisible: true,
  minimapSize: 190,
  minimapOpacity: 0.9,
  racingLineMode: 'full' as RacingLineMode,
  racingLineOpacity: 0.85,
  developerMode: false,
};

const DEFAULT_SETTINGS = {
  graphicsQuality: 'high' as GraphicsQuality,
  shadowsEnabled: true,
  cockpitFov: GAME_CONFIG.defaultFov,
  chaseFov: GAME_CONFIG.defaultChaseFov,
  chaseFixedDistance: true,
  cockpitHeadMovement: false,
  ...DEFAULT_HUD_SETTINGS,
  showGrid: true,
  cameraPreset: 'overview' as CameraPreset,
  transmissionMode: 'auto' as TransmissionMode,
  absEnabled: true,
  tcEnabled: true,
  steeringSensitivity: 1.0,
  cameraVibration: 0.25,
};

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      ...DEFAULT_SETTINGS,
      setGraphicsQuality: (graphicsQuality) => set({ graphicsQuality }),
      setShadowsEnabled: (shadowsEnabled) => set({ shadowsEnabled }),
      setCockpitFov: (cockpitFov) =>
        set({
          cockpitFov: Math.min(
            GAME_CONFIG.maxFov,
            Math.max(GAME_CONFIG.minFov, cockpitFov),
          ),
        }),
      setChaseFov: (chaseFov) =>
        set({
          chaseFov: Math.min(
            GAME_CONFIG.maxFov,
            Math.max(GAME_CONFIG.minFov, chaseFov),
          ),
        }),
      setChaseFixedDistance: (chaseFixedDistance) => set({ chaseFixedDistance }),
      setCockpitHeadMovement: (cockpitHeadMovement) => set({ cockpitHeadMovement }),
      setHudVisible: (hudVisible) => set({ hudVisible }),
      setHudScale: (hudScale) => set({ hudScale: Math.max(0.75, Math.min(1.25, hudScale)) }),
      setHudOpacity: (hudOpacity) => set({ hudOpacity: Math.max(0.4, Math.min(1.0, hudOpacity)) }),
      setSpeedometerVisible: (speedometerVisible) => set({ speedometerVisible }),
      setTimingPanelVisible: (timingPanelVisible) => set({ timingPanelVisible }),
      setMinimapVisible: (minimapVisible) => set({ minimapVisible }),
      setMinimapSize: (minimapSize) => set({ minimapSize: Math.max(130, Math.min(280, minimapSize)) }),
      setMinimapOpacity: (minimapOpacity) =>
        set({ minimapOpacity: Math.max(0.35, Math.min(1.0, minimapOpacity)) }),
      setRacingLineMode: (racingLineMode) => set({ racingLineMode }),
      setRacingLineOpacity: (racingLineOpacity) =>
        set({ racingLineOpacity: Math.max(0.2, Math.min(1.0, racingLineOpacity)) }),
      setDeveloperMode: (developerMode) => set({ developerMode }),
      setShowGrid: (showGrid) => set({ showGrid }),
      setCameraPreset: (cameraPreset) => set({ cameraPreset }),
      setTransmissionMode: (transmissionMode) => set({ transmissionMode }),
      setAbsEnabled: (absEnabled) => set({ absEnabled }),
      setTcEnabled: (tcEnabled) => set({ tcEnabled }),
      setSteeringSensitivity: (steeringSensitivity) =>
        set({ steeringSensitivity: Math.max(0.4, Math.min(2.0, steeringSensitivity)) }),
      setCameraVibration: (cameraVibration) =>
        set({ cameraVibration: Math.max(0, Math.min(1, cameraVibration)) }),
      resetHudDefaults: () => set(DEFAULT_HUD_SETTINGS),
      resetDefaults: () => set(DEFAULT_SETTINGS),
    }),
    {
      name: 'f1-sim-settings-v2',
    },
  ),
);
