import { create } from 'zustand';
import type { InspectionCameraMode } from '@/data/gameConfig';

export type EngineStatus = 'idle' | 'initializing' | 'ready' | 'error';

export interface SessionState {
  engineStatus: EngineStatus;
  errorMessage: string | null;
  inspectionCamera: InspectionCameraMode;
  showFps: boolean;
  setEngineStatus: (status: EngineStatus, errorMessage?: string | null) => void;
  setInspectionCamera: (mode: InspectionCameraMode) => void;
  setShowFps: (show: boolean) => void;
  resetSession: () => void;
}

export const useSessionStore = create<SessionState>((set) => ({
  engineStatus: 'idle',
  errorMessage: null,
  inspectionCamera: 'overview',
  showFps: false,
  setEngineStatus: (engineStatus, errorMessage = null) =>
    set({ engineStatus, errorMessage }),
  setInspectionCamera: (inspectionCamera) => set({ inspectionCamera }),
  setShowFps: (showFps) => set({ showFps }),
  resetSession: () => set({ engineStatus: 'idle', errorMessage: null }),
}));
