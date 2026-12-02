import { create } from 'zustand';
import type { InspectionCameraMode } from '@/data/gameConfig';
import type { VehicleTelemetryState } from '@/game/physics/types';
import type { AIDebugTelemetry } from '@/game/ai/AITelemetry';
import type { MinimapCompetitorDot } from '@/game/ai/AIManager';
import type { RaceStandingEntry } from '@/game/race/RacePositionTracker';
import type { RaceSessionSnapshot } from '@/game/race/RaceSessionController';
import type { CockpitDebugOverrides } from '@/game/vehicle/types';

export type EngineStatus = 'idle' | 'initializing' | 'ready' | 'error';
export type SyncRenderMode = 'interpolated' | 'raw';

export interface LiveVehiclePose {
  position: [number, number, number];
  quaternion: [number, number, number, number];
  yaw: number;
  pitchRad: number;
  rollRad: number;
  speedMs: number;
  longitudinalG: number;
  lateralG: number;
}

export interface SyncDiagnosticsSnapshot {
  renderFrame: number;
  physicsTick: number;
  substepsThisFrame: number;
  fixedDt: number;
  renderDelta: number;
  accumulator: number;
  alpha: number;
  prevPhysicsPos: [number, number, number];
  currPhysicsPos: [number, number, number];
  interpRenderPos: [number, number, number];
  actualChassisPos: [number, number, number];
  cameraWorldPos: [number, number, number];
  actualChaseDist: number;
  cockpitLocalPosErrMm: number;
  cockpitLocalRotErrDeg: number;
  speedKmh: number;
  frameTimeMs: number;
}

export const liveVehiclePose: LiveVehiclePose = {
  position: [0, 0.16, 0],
  quaternion: [0, 0, 0, 1],
  yaw: 0,
  pitchRad: 0,
  rollRad: 0,
  speedMs: 0,
  longitudinalG: 0,
  lateralG: 0,
};

export const liveSyncDiagnostics: SyncDiagnosticsSnapshot = {
  renderFrame: 0,
  physicsTick: 0,
  substepsThisFrame: 0,
  fixedDt: 1 / 120,
  renderDelta: 0,
  accumulator: 0,
  alpha: 0,
  prevPhysicsPos: [0, 0.16, 0],
  currPhysicsPos: [0, 0.16, 0],
  interpRenderPos: [0, 0.16, 0],
  actualChassisPos: [0, 0.16, 0],
  cameraWorldPos: [0, 0, 0],
  actualChaseDist: 5.35,
  cockpitLocalPosErrMm: 0,
  cockpitLocalRotErrDeg: 0,
  speedKmh: 0,
  frameTimeMs: 16.67,
};

export interface SessionState {
  engineStatus: EngineStatus;
  errorMessage: string | null;
  inspectionCamera: InspectionCameraMode;
  showFps: boolean;
  isPaused: boolean;
  debugOverlayEnabled: boolean;
  physicsDebugEnabled: boolean;
  syncDebugEnabled: boolean;
  syncRenderMode: SyncRenderMode;
  cockpitDebugOverrides: CockpitDebugOverrides | null;
  telemetry: VehicleTelemetryState | null;
  standings: RaceStandingEntry[];
  minimapOpponents: MinimapCompetitorDot[];
  aiDebugList: AIDebugTelemetry[];
  raceSnapshot: RaceSessionSnapshot | null;
  skipCinematicSignal: number;
  resetSignal: number;
  setEngineStatus: (status: EngineStatus, errorMessage?: string | null) => void;
  setInspectionCamera: (mode: InspectionCameraMode) => void;
  setShowFps: (show: boolean) => void;
  setIsPaused: (paused: boolean) => void;
  setDebugOverlayEnabled: (enabled: boolean) => void;
  setPhysicsDebugEnabled: (enabled: boolean) => void;
  setSyncDebugEnabled: (enabled: boolean) => void;
  setSyncRenderMode: (mode: SyncRenderMode) => void;
  setCockpitDebugOverrides: (overrides: CockpitDebugOverrides | null) => void;
  setTelemetry: (telemetry: VehicleTelemetryState | null) => void;
  setRaceState: (
    standings: RaceStandingEntry[],
    minimapOpponents: MinimapCompetitorDot[],
    aiDebugList: AIDebugTelemetry[],
  ) => void;
  setRaceSnapshot: (snapshot: RaceSessionSnapshot | null) => void;
  triggerSkipCinematic: () => void;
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
  syncDebugEnabled: false,
  syncRenderMode: 'interpolated',
  cockpitDebugOverrides: null,
  telemetry: null,
  standings: [],
  minimapOpponents: [],
  aiDebugList: [],
  raceSnapshot: null,
  skipCinematicSignal: 0,
  resetSignal: 0,
  setEngineStatus: (engineStatus, errorMessage = null) =>
    set({ engineStatus, errorMessage }),
  setInspectionCamera: (inspectionCamera) => set({ inspectionCamera }),
  setShowFps: (showFps) => set({ showFps }),
  setIsPaused: (isPaused) => set({ isPaused }),
  setDebugOverlayEnabled: (debugOverlayEnabled) => set({ debugOverlayEnabled }),
  setPhysicsDebugEnabled: (physicsDebugEnabled) => set({ physicsDebugEnabled }),
  setSyncDebugEnabled: (syncDebugEnabled) => set({ syncDebugEnabled }),
  setSyncRenderMode: (syncRenderMode) => set({ syncRenderMode }),
  setCockpitDebugOverrides: (cockpitDebugOverrides) => set({ cockpitDebugOverrides }),
  setTelemetry: (telemetry) => set({ telemetry }),
  setRaceState: (standings, minimapOpponents, aiDebugList) =>
    set({ standings, minimapOpponents, aiDebugList }),
  setRaceSnapshot: (raceSnapshot) => set({ raceSnapshot }),
  triggerSkipCinematic: () =>
    set((s) => ({ skipCinematicSignal: s.skipCinematicSignal + 1 })),
  triggerVehicleReset: () => set((s) => ({ resetSignal: s.resetSignal + 1 })),
  resetSession: () =>
    set({
      engineStatus: 'idle',
      errorMessage: null,
      isPaused: false,
      debugOverlayEnabled: false,
      physicsDebugEnabled: false,
      syncDebugEnabled: false,
      syncRenderMode: 'interpolated',
      cockpitDebugOverrides: null,
      telemetry: null,
      standings: [],
      minimapOpponents: [],
      aiDebugList: [],
      raceSnapshot: null,
    }),
}));
