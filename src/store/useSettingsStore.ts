import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import {
  CameraPreset,
  GAME_CONFIG,
  GraphicsQuality,
} from '@/data/gameConfig';
import type { TransmissionMode } from '@/game/physics/types';

export interface SettingsState {
  graphicsQuality: GraphicsQuality;
  shadowsEnabled: boolean;
  cockpitFov: number;
  chaseFov: number;
  chaseFixedDistance: boolean;
  cockpitHeadMovement: boolean;
  hudVisible: boolean;
  hudScale: number;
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
  setShowGrid: (show: boolean) => void;
  setCameraPreset: (preset: CameraPreset) => void;
  setTransmissionMode: (mode: TransmissionMode) => void;
  setAbsEnabled: (enabled: boolean) => void;
  setTcEnabled: (enabled: boolean) => void;
  setSteeringSensitivity: (sensitivity: number) => void;
  setCameraVibration: (vibration: number) => void;
  resetDefaults: () => void;
}

const DEFAULT_SETTINGS = {
  graphicsQuality: 'high' as GraphicsQuality,
  shadowsEnabled: true,
  cockpitFov: GAME_CONFIG.defaultFov,
  chaseFov: GAME_CONFIG.defaultChaseFov,
  chaseFixedDistance: false,
  cockpitHeadMovement: false,
  hudVisible: true,
  hudScale: 1.0,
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
      setShowGrid: (showGrid) => set({ showGrid }),
      setCameraPreset: (cameraPreset) => set({ cameraPreset }),
      setTransmissionMode: (transmissionMode) => set({ transmissionMode }),
      setAbsEnabled: (absEnabled) => set({ absEnabled }),
      setTcEnabled: (tcEnabled) => set({ tcEnabled }),
      setSteeringSensitivity: (steeringSensitivity) =>
        set({ steeringSensitivity: Math.max(0.4, Math.min(2.0, steeringSensitivity)) }),
      setCameraVibration: (cameraVibration) =>
        set({ cameraVibration: Math.max(0, Math.min(1, cameraVibration)) }),
      resetDefaults: () => set(DEFAULT_SETTINGS),
    }),
    {
      name: 'f1-sim-settings-v2',
    },
  ),
);
