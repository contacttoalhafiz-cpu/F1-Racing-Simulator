import { create } from 'zustand';
import type { InspectionCameraMode } from '@/data/gameConfig';
import type { VehicleTelemetryState } from '@/game/physics/types';
import type { CockpitDebugOverrides } from '@/game/vehicle/types';

export type EngineStatus = 'idle' | 'initializing' | 'ready' | 'error';

export interface LiveVehiclePose {
  position: [number, number, number];
  yaw: number;
  pitchRad: number;
  rollRad: number;
  speedMs: number;
  longitudinalG: number;
  lateralG: number;
}

/**
 * Shared mutable pose updated every animation frame by the physics loop
 * so CameraRig can track the moving car with zero React re-renders.
 */
export const liveVehiclePose: LiveVehiclePose = {
  position: [0, 0.16, 0],
  yaw: 0,
  pitchRad: 0,
  rollRad: 0,
  speedMs: 0,
  longitudinalG: 0,
  lateralG: 0,
};

export interface SessionState {
  engineStatus: EngineStatus;
  errorMessage: string | null;
  inspectionCamera: InspectionCameraMode;
  showFps: boolean;
  isPaused: boolean;
  debugOverlayEnabled: boolean;
  physicsDebugEnabled: boolean;
  cockpitDebugOverrides: CockpitDebugOverrides | null;
  telemetry: VehicleTelemetryState | null;
  resetSignal: number;
  setEngineStatus: (status: EngineStatus, errorMessage?: string | null) => void;
  setInspectionCamera: (mode: InspectionCameraMode) => void;
  setShowFps: (show: boolean) => void;
  setIsPaused: (paused: boolean) => void;
  setDebugOverlayEnabled: (enabled: boolean) => void;
  setPhysicsDebugEnabled: (enabled: boolean) => void;
  setCockpitDebugOverrides: (overrides: CockpitDebugOverrides | null) => void;
  setTelemetry: (telemetry: VehicleTelemetryState | null) => void;
  triggerVehicleReset: () => void;
  resetSession: () => void;
}

export const useSessionStore = create<SessionState>((set) => ({
  engineStatus: 'idle',
  errorMessage: null,
  inspectionCamera: 'overview',
  showFps: false,
  isPaused: false,
  debugOverlayEnabled: false,
  physicsDebugEnabled: false,
  cockpitDebugOverrides: null,
  telemetry: null,
  resetSignal: 0,
  setEngineStatus: (engineStatus, errorMessage = null) =>
    set({ engineStatus, errorMessage }),
  setInspectionCamera: (inspectionCamera) => set({ inspectionCamera }),
  setShowFps: (showFps) => set({ showFps }),
  setIsPaused: (isPaused) => set({ isPaused }),
  setDebugOverlayEnabled: (debugOverlayEnabled) => set({ debugOverlayEnabled }),
  setPhysicsDebugEnabled: (physicsDebugEnabled) => set({ physicsDebugEnabled }),
  setCockpitDebugOverrides: (cockpitDebugOverrides) => set({ cockpitDebugOverrides }),
  setTelemetry: (telemetry) => set({ telemetry }),
  triggerVehicleReset: () => set((s) => ({ resetSignal: s.resetSignal + 1 })),
  resetSession: () =>
    set({
      engineStatus: 'idle',
      errorMessage: null,
      isPaused: false,
      debugOverlayEnabled: false,
      physicsDebugEnabled: false,
      cockpitDebugOverrides: null,
      telemetry: null,
    }),
}));
