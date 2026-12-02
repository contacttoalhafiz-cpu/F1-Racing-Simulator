import type { InspectionCameraMode } from '@/data/gameConfig';
import type { VehicleTelemetryState } from '@/game/physics/types';
import { AudioAssetLoader } from './AudioAssetLoader';
import {
  CAMERA_AUDIO_PROFILES,
  type AudioSettings,
  DEFAULT_AUDIO_SETTINGS,
  resolveCameraAudioProfile,
} from './AudioConfig';
import { EngineAudio } from './EngineAudio';
import { EnvironmentAudio } from './EnvironmentAudio';
import {
  computeDistanceAttenuation,
  computeDopplerPitchRatio,
  SpatialAudioEmitter,
} from './SpatialAudio';
import { SurfaceAudio } from './SurfaceAudio';
import { TransmissionAudio } from './TransmissionAudio';
import { TyreAudio } from './TyreAudio';

export interface AudioLifecycleSnapshot {
  initialized: boolean;
  sessionActive: boolean;
  paused: boolean;
  contextState: string;
  contextCount: number;
}

/**
 * Central Web Audio coordinator with separate buses, DynamicsCompressor anti-clipping,
 * browser autoplay handling, tab-visibility handling, and clean session teardown.
 */
class AudioManager {
  private ctx: AudioContext | null = null;
  private contextCreationCount = 0;
  private loader: AudioAssetLoader | null = null;

  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private engineBus: GainNode | null = null;
  private opponentEngineBus: GainNode | null = null;
  private transmissionBus: GainNode | null = null;
  private tyresBus: GainNode | null = null;
  private windBus: GainNode | null = null;
  private environmentBus: GainNode | null = null;
  private effectsBus: GainNode | null = null;
  private uiBus: GainNode | null = null;

  private playerSpatial: SpatialAudioEmitter | null = null;
  private engineAudio: EngineAudio | null = null;
  private opponentPool: Array<{
    spatial: SpatialAudioEmitter;
    engine: EngineAudio;
  }> = [];
  private transmissionAudio: TransmissionAudio | null = null;
  private tyreAudio: TyreAudio | null = null;
  private surfaceAudio: SurfaceAudio | null = null;
  private environmentAudio: EnvironmentAudio | null = null;

  private settings: AudioSettings = { ...DEFAULT_AUDIO_SETTINGS };
  private sessionActive = false;
  private paused = false;
  private prevSpeedMs = 0;
  private visibilityListenerAttached = false;

  public ensureInitialized(): boolean {
    if (typeof window === 'undefined') return false;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return false;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this.contextCreationCount += 1;
      this.loader = new AudioAssetLoader(this.ctx);

      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.value = -8;
      this.compressor.knee.value = 12;
      this.compressor.ratio.value = 4;
      this.compressor.attack.value = 0.005;
      this.compressor.release.value = 0.12;

      this.masterGain = this.ctx.createGain();
      this.engineBus = this.ctx.createGain();
      this.opponentEngineBus = this.ctx.createGain();
      this.transmissionBus = this.ctx.createGain();
      this.tyresBus = this.ctx.createGain();
      this.windBus = this.ctx.createGain();
      this.environmentBus = this.ctx.createGain();
      this.effectsBus = this.ctx.createGain();
      this.uiBus = this.ctx.createGain();

      this.engineBus.connect(this.masterGain);
      this.opponentEngineBus.connect(this.masterGain);
      this.transmissionBus.connect(this.masterGain);
      this.tyresBus.connect(this.masterGain);
      this.windBus.connect(this.masterGain);
      this.environmentBus.connect(this.masterGain);
      this.effectsBus.connect(this.masterGain);
      this.uiBus.connect(this.masterGain);

      this.masterGain.connect(this.compressor);
      this.compressor.connect(this.ctx.destination);

      this.applySettings(this.settings);
      this.attachVisibilityListener();
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return true;
  }

  public startSession(): void {
    if (!this.ensureInitialized() || !this.ctx || !this.loader) return;
    if (this.sessionActive) {
      if (this.ctx.state === 'suspended' && !this.paused) {
        void this.ctx.resume().catch(() => {});
      }
      return;
    }

    this.sessionActive = true;
    this.paused = false;
    this.prevSpeedMs = 0;

    if (this.engineBus && this.transmissionBus && this.tyresBus && this.windBus && this.environmentBus && this.effectsBus) {
      this.playerSpatial = new SpatialAudioEmitter(this.ctx, 'player-av01', this.engineBus);
      this.playerSpatial.setSpatialEnabled(this.settings.spatialAudioEnabled, this.engineBus);

      this.engineAudio = new EngineAudio(this.ctx, this.loader, this.playerSpatial.input);
      this.transmissionAudio = new TransmissionAudio(this.ctx, this.loader, this.transmissionBus);
      this.tyreAudio = new TyreAudio(this.ctx, this.loader, this.tyresBus);
      this.surfaceAudio = new SurfaceAudio(this.ctx, this.loader, this.tyresBus);
      this.environmentAudio = new EnvironmentAudio(
        this.ctx,
        this.loader,
        this.windBus,
        this.environmentBus,
        this.effectsBus,
      );

      this.engineAudio.start();
      this.transmissionAudio.start();
      this.tyreAudio.start();
      this.surfaceAudio.start();
      this.environmentAudio.start();

      // Pool of up to 4 prioritized spatial AI engine emitters
      if (this.opponentEngineBus) {
        this.opponentPool = [];
        for (let i = 0; i < 4; i++) {
          const spatial = new SpatialAudioEmitter(
            this.ctx,
            `ai-slot-${i}`,
            this.opponentEngineBus,
          );
          spatial.setSpatialEnabled(this.settings.spatialAudioEnabled, this.opponentEngineBus);
          const engine = new EngineAudio(this.ctx, this.loader, spatial.input);
          engine.start();
          this.opponentPool.push({ spatial, engine });
        }
      }
    }
  }

  public stopSession(): void {
    this.sessionActive = false;
    this.paused = false;
    this.engineAudio?.dispose();
    this.transmissionAudio?.dispose();
    this.tyreAudio?.dispose();
    this.surfaceAudio?.dispose();
    this.environmentAudio?.dispose();
    this.playerSpatial?.dispose();
    for (const ch of this.opponentPool) {
      ch.engine.dispose();
      ch.spatial.dispose();
    }
    this.opponentPool = [];

    this.engineAudio = null;
    this.transmissionAudio = null;
    this.tyreAudio = null;
    this.surfaceAudio = null;
    this.environmentAudio = null;
    this.playerSpatial = null;
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
    if (!this.ctx || !this.sessionActive) return;

    if (paused) {
      this.engineAudio?.silence();
      for (const ch of this.opponentPool) ch.engine.silence();
      this.transmissionAudio?.silence();
      this.tyreAudio?.silence();
      this.surfaceAudio?.silence();
      this.environmentAudio?.silence();
    } else if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
  }

  public applySettings(next: AudioSettings): void {
    this.settings = { ...next };
    if (!this.ctx || !this.masterGain) return;

    const now = this.ctx.currentTime;
    const tau = 0.03;
    const master = next.muted ? 0.0 : next.masterVolume;

    this.masterGain.gain.setTargetAtTime(master, now, tau);
    this.engineBus?.gain.setTargetAtTime(next.engineVolume, now, tau);
    this.opponentEngineBus?.gain.setTargetAtTime(next.opponentEngineVolume * 0.68, now, tau);
    this.transmissionBus?.gain.setTargetAtTime(next.transmissionVolume, now, tau);
    this.tyresBus?.gain.setTargetAtTime(next.tyresVolume, now, tau);
    this.windBus?.gain.setTargetAtTime(next.windVolume, now, tau);
    this.environmentBus?.gain.setTargetAtTime(next.environmentVolume, now, tau);
    this.effectsBus?.gain.setTargetAtTime(next.effectsVolume, now, tau);
    this.uiBus?.gain.setTargetAtTime(next.uiVolume, now, tau);

    if (this.playerSpatial && this.engineBus) {
      this.playerSpatial.setSpatialEnabled(next.spatialAudioEnabled, this.engineBus);
    }
    if (this.opponentEngineBus) {
      for (const ch of this.opponentPool) {
        ch.spatial.setSpatialEnabled(next.spatialAudioEnabled, this.opponentEngineBus);
      }
    }
  }

  public updateOpponents(
    opponents: Array<{
      posX: number;
      posY: number;
      posZ: number;
      velX: number;
      velZ: number;
      rpm: number;
      throttle: number;
      brake: number;
      speedMs: number;
    }>,
    cameraPos: { x: number; y: number; z: number },
    listenerVel: { x: number; y: number; z: number },
  ): void {
    if (!this.ctx || !this.sessionActive || this.paused || this.opponentPool.length === 0) return;
    if (this.ctx.state === 'suspended') return;

    const now = this.ctx.currentTime;
    const sorted = opponents
      .map((o) => ({
        o,
        distSq:
          (o.posX - cameraPos.x) ** 2 +
          (o.posY - cameraPos.y) ** 2 +
          (o.posZ - cameraPos.z) ** 2,
      }))
      .sort((a, b) => a.distSq - b.distSq);

    const extProfile = CAMERA_AUDIO_PROFILES.external;
    for (let i = 0; i < this.opponentPool.length; i++) {
      const ch = this.opponentPool[i];
      const item = sorted[i];
      if (!item || item.distSq > 220 * 220) {
        ch.engine.silence();
        continue;
      }
      const o = item.o;
      const dist = Math.sqrt(item.distSq);
      const atten = computeDistanceAttenuation(dist, 220);
      const doppler = computeDopplerPitchRatio(
        { x: o.posX, y: o.posY, z: o.posZ },
        { x: o.velX, y: 0, z: o.velZ },
        cameraPos,
        listenerVel,
      );
      ch.spatial.setPosition(o.posX, o.posY + 0.4, o.posZ, now);
      ch.engine.update(
        o.rpm,
        o.throttle,
        o.brake,
        o.speedMs,
        extProfile,
        doppler,
        atten * 0.72,
      );
    }
  }

  public updateFromTelemetry(
    telemetry: VehicleTelemetryState,
    cameraMode: InspectionCameraMode,
    cameraPos: { x: number; y: number; z: number },
    cameraForward: { x: number; y: number; z: number },
    cameraUp: { x: number; y: number; z: number },
    dt: number,
  ): void {
    if (!this.ctx || !this.sessionActive || this.paused) return;
    if (this.ctx.state === 'suspended') return;

    const now = this.ctx.currentTime;
    const profile = resolveCameraAudioProfile(cameraMode);

    // Update Web Audio listener orientation & position
    const listener = this.ctx.listener;
    if (listener.positionX) {
      listener.positionX.setTargetAtTime(cameraPos.x, now, 0.02);
      listener.positionY.setTargetAtTime(cameraPos.y, now, 0.02);
      listener.positionZ.setTargetAtTime(cameraPos.z, now, 0.02);
      listener.forwardX.setTargetAtTime(cameraForward.x, now, 0.02);
      listener.forwardY.setTargetAtTime(cameraForward.y, now, 0.02);
      listener.forwardZ.setTargetAtTime(cameraForward.z, now, 0.02);
      listener.upX.setTargetAtTime(cameraUp.x, now, 0.02);
      listener.upY.setTargetAtTime(cameraUp.y, now, 0.02);
      listener.upZ.setTargetAtTime(cameraUp.z, now, 0.02);
    }

    const [vx, vy, vz] = telemetry.position;
    this.playerSpatial?.setPosition(vx, vy + 0.4, vz, now);

    const dist = Math.hypot(vx - cameraPos.x, vy - cameraPos.y, vz - cameraPos.z);
    const distAtten =
      cameraMode === 'cockpit' || cameraMode === 'chase'
        ? 1.0
        : Math.max(0.15, Math.min(1.0, 14 / Math.max(8, dist)));

    this.engineAudio?.update(
      telemetry.rpm,
      telemetry.throttle,
      telemetry.brake,
      telemetry.speedMs,
      profile,
      1.0,
      distAtten,
    );
    this.transmissionAudio?.update(
      telemetry.gear,
      telemetry.speedMs,
      telemetry.throttle,
      telemetry.brake,
      profile,
      1.0,
      distAtten,
    );
    this.tyreAudio?.update(telemetry, profile);
    this.surfaceAudio?.update(telemetry, profile);
    this.environmentAudio?.update(telemetry.speedMs, profile);

    // Detect sharp collision impact from sudden longitudinal deceleration spike
    if (dt > 0.001 && this.prevSpeedMs > 6.0) {
      const speedDrop = this.prevSpeedMs - telemetry.speedMs;
      if (speedDrop > 4.5 && telemetry.longitudinalG < -3.6) {
        this.environmentAudio?.triggerCollision(Math.min(1, speedDrop / 18));
      }
    }
    this.prevSpeedMs = telemetry.speedMs;
  }

  public playUiClick(): void {
    if (!this.ensureInitialized() || !this.ctx || !this.uiBus || this.settings.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(680, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.045);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.05);

    osc.connect(gain);
    gain.connect(this.uiBus);
    osc.start(now);
    osc.stop(now + 0.055);
  }

  public playStartLightCue(): void {
    if (!this.ensureInitialized() || !this.ctx || !this.effectsBus || this.settings.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(440, now);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);

    osc.connect(gain);
    gain.connect(this.effectsBus);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  public playLightsOutCue(): void {
    if (!this.ensureInitialized() || !this.ctx || !this.effectsBus || this.settings.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(880, now);
    osc.frequency.exponentialRampToValueAtTime(1046, now + 0.18);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 2200;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.32);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.effectsBus);
    osc.start(now);
    osc.stop(now + 0.34);
  }

  public getLifecycleSnapshot(): AudioLifecycleSnapshot {
    return {
      initialized: this.ctx !== null,
      sessionActive: this.sessionActive,
      paused: this.paused,
      contextState: this.ctx?.state ?? 'uninitialized',
      contextCount: this.contextCreationCount,
    };
  }

  private attachVisibilityListener(): void {
    if (this.visibilityListenerAttached || typeof document === 'undefined') return;
    this.visibilityListenerAttached = true;
    document.addEventListener('visibilitychange', () => {
      if (!this.ctx) return;
      if (document.hidden) {
        if (this.ctx.state === 'running') {
          void this.ctx.suspend().catch(() => {});
        }
      } else if (this.sessionActive && !this.paused && this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
    });
  }
}

export const audioManager = new AudioManager();

