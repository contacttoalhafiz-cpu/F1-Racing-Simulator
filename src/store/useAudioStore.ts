import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import {
  type AudioSettings,
  DEFAULT_AUDIO_SETTINGS,
} from '@/game/audio/AudioConfig';

export interface AudioStoreState extends AudioSettings {
  setMasterVolume: (v: number) => void;
  setEngineVolume: (v: number) => void;
  setOpponentEngineVolume: (v: number) => void;
  setTransmissionVolume: (v: number) => void;
  setTyresVolume: (v: number) => void;
  setWindVolume: (v: number) => void;
  setEnvironmentVolume: (v: number) => void;
  setEffectsVolume: (v: number) => void;
  setUiVolume: (v: number) => void;
  setSpatialAudioEnabled: (enabled: boolean) => void;
  setMuted: (muted: boolean) => void;
  resetAudioDefaults: () => void;
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

export const useAudioStore = create<AudioStoreState>()(
  persist(
    (set) => ({
      ...DEFAULT_AUDIO_SETTINGS,
      setMasterVolume: (masterVolume) => set({ masterVolume: clamp01(masterVolume) }),
      setEngineVolume: (engineVolume) => set({ engineVolume: clamp01(engineVolume) }),
      setOpponentEngineVolume: (opponentEngineVolume) =>
        set({ opponentEngineVolume: clamp01(opponentEngineVolume) }),
      setTransmissionVolume: (transmissionVolume) =>
        set({ transmissionVolume: clamp01(transmissionVolume) }),
      setTyresVolume: (tyresVolume) => set({ tyresVolume: clamp01(tyresVolume) }),
      setWindVolume: (windVolume) => set({ windVolume: clamp01(windVolume) }),
      setEnvironmentVolume: (environmentVolume) =>
        set({ environmentVolume: clamp01(environmentVolume) }),
      setEffectsVolume: (effectsVolume) => set({ effectsVolume: clamp01(effectsVolume) }),
      setUiVolume: (uiVolume) => set({ uiVolume: clamp01(uiVolume) }),
      setSpatialAudioEnabled: (spatialAudioEnabled) => set({ spatialAudioEnabled }),
      setMuted: (muted) => set({ muted }),
      resetAudioDefaults: () => set(DEFAULT_AUDIO_SETTINGS),
    }),
    {
      name: 'f1-sim-audio-v1',
      version: 1,
      merge: (persistedState, currentState) => ({
        ...currentState,
        ...(typeof persistedState === 'object' && persistedState !== null
          ? (persistedState as Partial<AudioStoreState>)
          : {}),
      }),
    },
  ),
);

