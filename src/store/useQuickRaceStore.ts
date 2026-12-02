import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type {
  AssistPreset,
  StabilityControlLevel,
} from '@/game/assist/DrivingAssistConfig';
import type { TransmissionMode } from '@/game/physics/types';

export type QuickRaceLaps = 3 | 5 | 10 | 20;
export type QuickRaceOpponents = 5 | 10 | 15 | 19;

export interface QuickRaceConfigState {
  circuitId: 'apex-valley';
  laps: QuickRaceLaps;
  opponentCount: QuickRaceOpponents;
  difficulty: number;
  playerGridPosition: number;
  assistPreset: AssistPreset;
  stabilityControl: StabilityControlLevel;
  transmissionMode: TransmissionMode;
  aiMistakesEnabled: boolean;
  cinematicIntroEnabled: boolean;
  startingCamera: 'chase' | 'cockpit';
  setLaps: (laps: QuickRaceLaps) => void;
  setOpponentCount: (count: QuickRaceOpponents) => void;
  setDifficulty: (difficulty: number) => void;
  setPlayerGridPosition: (pos: number) => void;
  setAssistPreset: (preset: AssistPreset) => void;
  setStabilityControl: (sc: StabilityControlLevel) => void;
  setTransmissionMode: (mode: TransmissionMode) => void;
  setAiMistakesEnabled: (enabled: boolean) => void;
  setCinematicIntroEnabled: (enabled: boolean) => void;
  setStartingCamera: (cam: 'chase' | 'cockpit') => void;
  resetQuickRaceDefaults: () => void;
}

const DEFAULT_QUICK_RACE_CONFIG = {
  circuitId: 'apex-valley' as const,
  laps: 5 as QuickRaceLaps,
  opponentCount: 19 as QuickRaceOpponents,
  difficulty: 50,
  playerGridPosition: 10,
  assistPreset: 'medium' as AssistPreset,
  stabilityControl: 'medium' as StabilityControlLevel,
  transmissionMode: 'auto' as TransmissionMode,
  aiMistakesEnabled: true,
  cinematicIntroEnabled: true,
  startingCamera: 'chase' as const,
};

export const useQuickRaceStore = create<QuickRaceConfigState>()(
  persist(
    (set) => ({
      ...DEFAULT_QUICK_RACE_CONFIG,
      setLaps: (laps) => set({ laps }),
      setOpponentCount: (opponentCount) =>
        set((s) => ({
          opponentCount,
          playerGridPosition: Math.min(s.playerGridPosition, opponentCount + 1),
        })),
      setDifficulty: (difficulty) =>
        set({ difficulty: Math.max(0, Math.min(110, Math.round(difficulty))) }),
      setPlayerGridPosition: (pos) =>
        set((s) => ({
          playerGridPosition: Math.max(1, Math.min(s.opponentCount + 1, Math.round(pos))),
        })),
      setAssistPreset: (assistPreset) => set({ assistPreset }),
      setStabilityControl: (stabilityControl) => set({ stabilityControl }),
      setTransmissionMode: (transmissionMode) => set({ transmissionMode }),
      setAiMistakesEnabled: (aiMistakesEnabled) => set({ aiMistakesEnabled }),
      setCinematicIntroEnabled: (cinematicIntroEnabled) => set({ cinematicIntroEnabled }),
      setStartingCamera: (startingCamera) => set({ startingCamera }),
      resetQuickRaceDefaults: () => set(DEFAULT_QUICK_RACE_CONFIG),
    }),
    {
      name: 'f1-sim-quick-race-v1',
      version: 1,
    },
  ),
);

