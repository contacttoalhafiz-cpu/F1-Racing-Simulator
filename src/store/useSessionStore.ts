import { create } from 'zustand';
import type { InspectionCameraMode } from '@/data/gameConfig';
import type { CockpitDebugOverrides } from '@/game/vehicle/types';

export type EngineStatus = 'idle' | 'initializing' | 'ready' | 'error';

export interface SessionState {
  engineStatus: EngineStatus;
  errorMessage: string | null;
  inspectionCamera: InspectionCameraMode;
  showFps: boolean;
  debugOverlayEnabled: boolean;
  cockpitDebugOverrides: CockpitDebugOverrides | null;
  setEngineStatus: (status: EngineStatus, errorMessage?: string | null) => void;
  setInspectionCamera: (mode: InspectionCameraMode) => void;
  setShowFps: (show: boolean) => void;
  setDebugOverlayEnabled: (enabled: boolean) => void;
  setCockpitDebugOverrides: (overrides: CockpitDebugOverrides | null) => void;
  resetSession: () => void;
}

export const useSessionStore = create<SessionState>((set) => ({
  engineStatus: 'idle',
  errorMessage: null,
  inspectionCamera: 'overview',
  showFps: false,
  debugOverlayEnabled: false,
  cockpitDebugOverrides: null,
  setEngineStatus: (engineStatus, errorMessage = null) =>
    set({ engineStatus, errorMessage }),
  setInspectionCamera: (inspectionCamera) => set({ inspectionCamera }),
  setShowFps: (showFps) => set({ showFps }),
  setDebugOverlayEnabled: (debugOverlayEnabled) => set({ debugOverlayEnabled }),
  setCockpitDebugOverrides: (cockpitDebugOverrides) => set({ cockpitDebugOverrides }),
  resetSession: () =>
    set({
      engineStatus: 'idle',
      errorMessage: null,
      debugOverlayEnabled: false,
      cockpitDebugOverrides: null,
    }),
}));
