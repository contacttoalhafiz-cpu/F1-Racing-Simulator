import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import {
  CameraPreset,
  GAME_CONFIG,
  GraphicsQuality,
} from '@/data/gameConfig';
import type { TransmissionMode } from '@/game/physics/types';
import {
  ASSIST_PRESET_MAP,
  type AssistLevel,
  type AssistPreset,
  type StabilityControlLevel,
} from '@/game/assist/DrivingAssistConfig';

export type RacingLineMode = 'full' | 'corners' | 'off';
export type MinimapMode = 'dynamic' | 'full' | 'off';
export type MinimapOrientation = 'heading-up' | 'fixed';
export type MirrorQuality = 'off' | 'low' | 'medium' | 'high';
export type OpponentCountOption = 0 | 5 | 10 | 15 | 19;
export type LeaderboardMode = 'compact' | 'full';
export type LeaderboardGapMode = 'leader' | 'interval';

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
  minimapMode: MinimapMode;
  minimapOrientation: MinimapOrientation;
  minimapAutoZoom: boolean;
  minimapZoom: number;
  minimapSize: number;
  minimapOpacity: number;
  minimapShowBackground: boolean;
  minimapShowSectors: boolean;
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
  assistPreset: AssistPreset;
  steeringAssist: AssistLevel;
  brakingAssist: AssistLevel;
  throttleAssist: AssistLevel;
  stabilityControl: StabilityControlLevel;
  assistStrength: number;
  assistManualOverride: boolean;
  assistHudIndicators: boolean;
  aiEnabled: boolean;
  aiOpponentCount: OpponentCountOption;
  aiDifficulty: number;
  playerGridPosition: number;
  aiMistakesEnabled: boolean;
  leaderboardVisible: boolean;
  leaderboardMode: LeaderboardMode;
  leaderboardGapMode: LeaderboardGapMode;
  rearBrakingIndicatorsEnabled: boolean;
  mirrorQuality: MirrorQuality;
  aiDebugEnabled: boolean;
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
  setMinimapMode: (mode: MinimapMode) => void;
  setMinimapOrientation: (orientation: MinimapOrientation) => void;
  setMinimapAutoZoom: (enabled: boolean) => void;
  setMinimapZoom: (zoom: number) => void;
  setMinimapSize: (size: number) => void;
  setMinimapOpacity: (opacity: number) => void;
  setMinimapShowBackground: (show: boolean) => void;
  setMinimapShowSectors: (show: boolean) => void;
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
  setAssistPreset: (preset: AssistLevel) => void;
  setSteeringAssist: (level: AssistLevel) => void;
  setBrakingAssist: (level: AssistLevel) => void;
  setThrottleAssist: (level: AssistLevel) => void;
  setStabilityControl: (level: StabilityControlLevel) => void;
  setAssistStrength: (strength: number) => void;
  setAssistManualOverride: (enabled: boolean) => void;
  setAssistHudIndicators: (enabled: boolean) => void;
  setAiEnabled: (enabled: boolean) => void;
  setAiOpponentCount: (count: OpponentCountOption) => void;
  setAiDifficulty: (difficulty: number) => void;
  setPlayerGridPosition: (pos: number) => void;
  setAiMistakesEnabled: (enabled: boolean) => void;
  setLeaderboardVisible: (visible: boolean) => void;
  setLeaderboardMode: (mode: LeaderboardMode) => void;
  setLeaderboardGapMode: (mode: LeaderboardGapMode) => void;
  setRearBrakingIndicatorsEnabled: (enabled: boolean) => void;
  setMirrorQuality: (quality: MirrorQuality) => void;
  setAiDebugEnabled: (enabled: boolean) => void;
  resetAiDefaults: () => void;
  resetAssistDefaults: () => void;
  resetMinimapDefaults: () => void;
  resetHudDefaults: () => void;
  resetDefaults: () => void;
}

const DEFAULT_MINIMAP_SETTINGS = {
  minimapVisible: true,
  minimapMode: 'dynamic' as MinimapMode,
  minimapOrientation: 'heading-up' as MinimapOrientation,
  minimapAutoZoom: true,
  minimapZoom: 1.0,
  minimapSize: 200,
  minimapOpacity: 0.92,
  minimapShowBackground: true,
  minimapShowSectors: true,
};

const DEFAULT_HUD_SETTINGS = {
  hudVisible: true,
  hudScale: 1.0,
  hudOpacity: 0.92,
  speedometerVisible: true,
  timingPanelVisible: true,
  ...DEFAULT_MINIMAP_SETTINGS,
  racingLineMode: 'full' as RacingLineMode,
  racingLineOpacity: 0.85,
  developerMode: false,
};

const DEFAULT_ASSIST_STORE_SETTINGS = {
  assistPreset: 'medium' as AssistPreset,
  steeringAssist: ASSIST_PRESET_MAP.medium.steering,
  brakingAssist: ASSIST_PRESET_MAP.medium.braking,
  throttleAssist: ASSIST_PRESET_MAP.medium.throttle,
  stabilityControl: ASSIST_PRESET_MAP.medium.stabilityControl,
  assistStrength: 1.0,
  assistManualOverride: true,
  assistHudIndicators: true,
};

const DEFAULT_AI_SETTINGS = {
  aiEnabled: true,
  aiOpponentCount: 10 as OpponentCountOption,
  aiDifficulty: 50,
  playerGridPosition: 11,
  aiMistakesEnabled: true,
  leaderboardVisible: true,
  leaderboardMode: 'compact' as LeaderboardMode,
  leaderboardGapMode: 'interval' as LeaderboardGapMode,
  rearBrakingIndicatorsEnabled: true,
  mirrorQuality: 'medium' as MirrorQuality,
  aiDebugEnabled: false,
};

const DEFAULT_SETTINGS = {
  graphicsQuality: 'high' as GraphicsQuality,
  shadowsEnabled: true,
  cockpitFov: GAME_CONFIG.defaultFov,
  chaseFov: GAME_CONFIG.defaultChaseFov,
  chaseFixedDistance: true,
  cockpitHeadMovement: false,
  ...DEFAULT_HUD_SETTINGS,
  ...DEFAULT_ASSIST_STORE_SETTINGS,
  ...DEFAULT_AI_SETTINGS,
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
      setMinimapVisible: (minimapVisible) =>
        set({
          minimapVisible,
          minimapMode: minimapVisible ? 'dynamic' : 'off',
        }),
      setMinimapMode: (minimapMode) =>
        set({
          minimapMode,
          minimapVisible: minimapMode !== 'off',
        }),
      setMinimapOrientation: (minimapOrientation) => set({ minimapOrientation }),
      setMinimapAutoZoom: (minimapAutoZoom) => set({ minimapAutoZoom }),
      setMinimapZoom: (minimapZoom) => set({ minimapZoom: Math.max(0.6, Math.min(2.0, minimapZoom)) }),
      setMinimapSize: (minimapSize) => set({ minimapSize: Math.max(140, Math.min(280, minimapSize)) }),
      setMinimapOpacity: (minimapOpacity) =>
        set({ minimapOpacity: Math.max(0.35, Math.min(1.0, minimapOpacity)) }),
      setMinimapShowBackground: (minimapShowBackground) => set({ minimapShowBackground }),
      setMinimapShowSectors: (minimapShowSectors) => set({ minimapShowSectors }),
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
      setAssistPreset: (preset) =>
        set({
          assistPreset: preset,
          steeringAssist: ASSIST_PRESET_MAP[preset].steering,
          brakingAssist: ASSIST_PRESET_MAP[preset].braking,
          throttleAssist: ASSIST_PRESET_MAP[preset].throttle,
          stabilityControl: ASSIST_PRESET_MAP[preset].stabilityControl,
        }),
      setSteeringAssist: (steeringAssist) =>
        set({ steeringAssist, assistPreset: 'custom' }),
      setBrakingAssist: (brakingAssist) =>
        set({ brakingAssist, assistPreset: 'custom' }),
      setThrottleAssist: (throttleAssist) =>
        set({ throttleAssist, assistPreset: 'custom' }),
      setStabilityControl: (stabilityControl) =>
        set({ stabilityControl, assistPreset: 'custom' }),
      setAssistStrength: (assistStrength) =>
        set({ assistStrength: Math.max(0, Math.min(1, assistStrength)) }),
      setAssistManualOverride: (assistManualOverride) => set({ assistManualOverride }),
      setAssistHudIndicators: (assistHudIndicators) => set({ assistHudIndicators }),
      setAiEnabled: (aiEnabled) => set({ aiEnabled }),
      setAiOpponentCount: (aiOpponentCount) => set({ aiOpponentCount }),
      setAiDifficulty: (aiDifficulty) =>
        set({ aiDifficulty: Math.max(0, Math.min(110, Math.round(aiDifficulty))) }),
      setPlayerGridPosition: (playerGridPosition) =>
        set({ playerGridPosition: Math.max(1, Math.min(20, Math.round(playerGridPosition))) }),
      setAiMistakesEnabled: (aiMistakesEnabled) => set({ aiMistakesEnabled }),
      setLeaderboardVisible: (leaderboardVisible) => set({ leaderboardVisible }),
      setLeaderboardMode: (leaderboardMode) => set({ leaderboardMode }),
      setLeaderboardGapMode: (leaderboardGapMode) => set({ leaderboardGapMode }),
      setRearBrakingIndicatorsEnabled: (rearBrakingIndicatorsEnabled) =>
        set({ rearBrakingIndicatorsEnabled }),
      setMirrorQuality: (mirrorQuality) => set({ mirrorQuality }),
      setAiDebugEnabled: (aiDebugEnabled) => set({ aiDebugEnabled }),
      resetAiDefaults: () => set(DEFAULT_AI_SETTINGS),
      resetAssistDefaults: () => set(DEFAULT_ASSIST_STORE_SETTINGS),
      resetMinimapDefaults: () => set(DEFAULT_MINIMAP_SETTINGS),
      resetHudDefaults: () => set(DEFAULT_HUD_SETTINGS),
      resetDefaults: () => set(DEFAULT_SETTINGS),
    }),
    {
      name: 'f1-sim-settings-v2',
      version: 2,
      merge: (persistedState, currentState) => ({
        ...currentState,
        ...(typeof persistedState === 'object' && persistedState !== null
          ? (persistedState as Partial<SettingsState>)
          : {}),
      }),
    },
  ),
);
