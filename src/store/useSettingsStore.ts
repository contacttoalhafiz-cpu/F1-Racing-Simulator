import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import {
  CameraPreset,
  GAME_CONFIG,
  GraphicsQuality,
} from '@/data/gameConfig';

export interface SettingsState {
  graphicsQuality: GraphicsQuality;
  shadowsEnabled: boolean;
  cockpitFov: number;
  showGrid: boolean;
  cameraPreset: CameraPreset;
  setGraphicsQuality: (quality: GraphicsQuality) => void;
  setShadowsEnabled: (enabled: boolean) => void;
  setCockpitFov: (fov: number) => void;
  setShowGrid: (show: boolean) => void;
  setCameraPreset: (preset: CameraPreset) => void;
  resetDefaults: () => void;
}

const DEFAULT_SETTINGS = {
  graphicsQuality: 'high' as GraphicsQuality,
  shadowsEnabled: true,
  cockpitFov: GAME_CONFIG.defaultFov,
  showGrid: true,
  cameraPreset: 'overview' as CameraPreset,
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
      setShowGrid: (showGrid) => set({ showGrid }),
      setCameraPreset: (cameraPreset) => set({ cameraPreset }),
      resetDefaults: () => set(DEFAULT_SETTINGS),
    }),
    {
      name: 'f1-sim-settings-v1',
    },
  ),
);
