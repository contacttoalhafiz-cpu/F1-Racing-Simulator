import type { AudioAssetLoader } from './AudioAssetLoader';
import type { CameraAudioProfile } from './AudioConfig';

/**
 * Aerodynamic wind noise, circuit ambience bed, and collision impact effects.
 */
export class EnvironmentAudio {
  private readonly ctx: AudioContext;
  private readonly loader: AudioAssetLoader;
  private readonly effectsDestination: AudioNode;

  private readonly windSrc: AudioBufferSourceNode;
  private readonly windFilter: BiquadFilterNode;
  private readonly windGain: GainNode;

  private readonly ambienceSrc: AudioBufferSourceNode;
  private readonly ambienceFilter: BiquadFilterNode;
  private readonly ambienceGain: GainNode;

  private started = false;
  private disposed = false;
  private lastImpactTimeSec = -1;

  constructor(
    ctx: AudioContext,
    loader: AudioAssetLoader,
    windDestination: AudioNode,
    environmentDestination: AudioNode,
    effectsDestination: AudioNode,
  ) {
    this.ctx = ctx;
    this.loader = loader;
    this.effectsDestination = effectsDestination;

    const noise = loader.getNoiseBuffer();

    // Speed-dependent aerodynamic wind noise
    this.windSrc = ctx.createBufferSource();
    this.windSrc.buffer = noise;
    this.windSrc.loop = true;
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.frequency.value = 320;
    this.windFilter.Q.value = 0.7;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0.0001;
    this.windSrc.connect(this.windFilter);
    this.windFilter.connect(this.windGain);
    this.windGain.connect(windDestination);

    // Subtle circuit outdoor ambience
    this.ambienceSrc = ctx.createBufferSource();
    this.ambienceSrc.buffer = noise;
    this.ambienceSrc.loop = true;
    this.ambienceFilter = ctx.createBiquadFilter();
    this.ambienceFilter.type = 'lowpass';
    this.ambienceFilter.frequency.value = 260;
    this.ambienceGain = ctx.createGain();
    this.ambienceGain.gain.value = 0.0001;
    this.ambienceSrc.connect(this.ambienceFilter);
    this.ambienceFilter.connect(this.ambienceGain);
    this.ambienceGain.connect(environmentDestination);
  }

  public start(): void {
    if (this.started || this.disposed) return;
    this.started = true;
    const now = this.ctx.currentTime;
    this.windSrc.start(now);
    this.ambienceSrc.start(now);
  }

  public update(speedMs: number, profile: CameraAudioProfile): void {
    if (!this.started || this.disposed) return;

    const now = this.ctx.currentTime;
    const tau = 0.05;
    const speedNorm = Math.max(0, Math.min(1, speedMs / 88));
    const windCurve = Math.pow(speedNorm, 1.55);

    this.windFilter.frequency.setTargetAtTime(240 + windCurve * 820, now, tau);
    this.windGain.gain.setTargetAtTime(
      Math.max(0.0001, 0.15 * windCurve * profile.windGain),
      now,
      tau,
    );
    this.ambienceGain.gain.setTargetAtTime(0.025, now, 0.15);
  }

  public triggerCollision(severity01: number): void {
    if (!this.started || this.disposed) return;
    const now = this.ctx.currentTime;
    if (now - this.lastImpactTimeSec < 0.35) return;
    this.lastImpactTimeSec = now;

    const clamped = Math.max(0.1, Math.min(1, severity01));
    const src = this.ctx.createBufferSource();
    src.buffer = this.loader.getImpactBuffer();
    src.playbackRate.value = 0.72 + clamped * 0.3;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.45 * clamped, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);

    src.connect(gain);
    gain.connect(this.effectsDestination);
    src.start(now);
    src.stop(now + 0.3);
  }

  public silence(): void {
    if (this.disposed) return;
    const now = this.ctx.currentTime;
    this.windGain.gain.setTargetAtTime(0.0001, now, 0.04);
    this.ambienceGain.gain.setTargetAtTime(0.0001, now, 0.04);
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    try {
      if (this.started) {
        this.windSrc.stop();
        this.ambienceSrc.stop();
      }
      this.windSrc.disconnect();
      this.windFilter.disconnect();
      this.windGain.disconnect();
      this.ambienceSrc.disconnect();
      this.ambienceFilter.disconnect();
      this.ambienceGain.disconnect();
    } catch {
      // Ignore cleanup errors
    }
  }
}

