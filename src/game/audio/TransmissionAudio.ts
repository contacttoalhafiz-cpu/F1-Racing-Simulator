import type { AudioAssetLoader } from './AudioAssetLoader';
import type { CameraAudioProfile } from './AudioConfig';

/**
 * Sequential gearbox whine and distinct upshift/downshift event audio.
 * Supports automatic, manual, and reverse gears without duplicate shift triggers.
 */
export class TransmissionAudio {
  private readonly ctx: AudioContext;
  private readonly loader: AudioAssetLoader;
  private readonly busDestination: AudioNode;
  private readonly whineOsc: OscillatorNode;
  private readonly whineHarmOsc: OscillatorNode;
  private readonly whineFilter: BiquadFilterNode;
  private readonly whineGain: GainNode;

  private started = false;
  private disposed = false;
  private prevGear = 1;
  private lastShiftTimeSec = -1;

  constructor(ctx: AudioContext, loader: AudioAssetLoader, destination: AudioNode) {
    this.ctx = ctx;
    this.loader = loader;
    this.busDestination = destination;

    this.whineOsc = ctx.createOscillator();
    this.whineOsc.type = 'triangle';

    this.whineHarmOsc = ctx.createOscillator();
    this.whineHarmOsc.type = 'sine';

    this.whineFilter = ctx.createBiquadFilter();
    this.whineFilter.type = 'bandpass';
    this.whineFilter.frequency.value = 1100;
    this.whineFilter.Q.value = 1.3;

    this.whineGain = ctx.createGain();
    this.whineGain.gain.value = 0.0001;

    this.whineOsc.connect(this.whineFilter);
    this.whineHarmOsc.connect(this.whineFilter);
    this.whineFilter.connect(this.whineGain);
    this.whineGain.connect(destination);
  }

  public start(): void {
    if (this.started || this.disposed) return;
    this.started = true;
    const now = this.ctx.currentTime;
    this.whineOsc.start(now);
    this.whineHarmOsc.start(now);
  }

  public resetGear(gear = 1): void {
    this.prevGear = gear;
  }

  public update(
    gear: number,
    speedMs: number,
    throttle: number,
    brake: number,
    profile: CameraAudioProfile,
    dopplerRatio = 1.0,
    distanceAttenuation = 1.0,
  ): void {
    if (!this.started || this.disposed) return;

    const now = this.ctx.currentTime;
    const tau = 0.03;

    // Straight-cut sequential gearbox whine proportional to speed + gear load
    const speedNorm = Math.max(0, Math.min(1, speedMs / 88));
    const isReverse = gear === -1;
    const whineHz =
      (isReverse ? 580 + speedMs * 48 : 420 + speedNorm * 1950 + Math.abs(gear) * 65) *
      dopplerRatio;

    this.whineOsc.frequency.setTargetAtTime(whineHz, now, tau);
    this.whineHarmOsc.frequency.setTargetAtTime(whineHz * 1.5, now, tau);
    this.whineFilter.frequency.setTargetAtTime(Math.min(4500, whineHz * 1.15), now, tau);

    const loadFactor = Math.max(0.15, throttle * 0.85 + brake * 0.5);
    const activeLevel = gear === 0 || speedMs < 1.0 ? 0.0001 : 0.022 * speedNorm * loadFactor;
    this.whineGain.gain.setTargetAtTime(
      activeLevel * profile.transmissionGain * distanceAttenuation,
      now,
      tau,
    );

    // Trigger upshift / downshift ONLY when gear actually changes (with 80ms debounce)
    if (gear !== this.prevGear && now - this.lastShiftTimeSec > 0.08) {
      if (gear > this.prevGear && gear > 0) {
        this.triggerShiftSound('up', profile.transmissionGain * distanceAttenuation);
      } else if (gear < this.prevGear) {
        this.triggerShiftSound('down', profile.transmissionGain * distanceAttenuation);
      }
      this.prevGear = gear;
      this.lastShiftTimeSec = now;
    } else {
      this.prevGear = gear;
    }
  }

  private triggerShiftSound(direction: 'up' | 'down', gainScale: number): void {
    if (gainScale < 0.02) return;
    const now = this.ctx.currentTime;

    // Mechanical actuator thump from cached impulse buffer
    const src = this.ctx.createBufferSource();
    src.buffer = this.loader.getImpactBuffer();
    src.playbackRate.value = direction === 'up' ? 1.35 : 0.92;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = direction === 'up' ? 280 : 210;
    filter.Q.value = 1.6;

    const env = this.ctx.createGain();
    const peak = Math.min(0.45, (direction === 'up' ? 0.24 : 0.2) * gainScale);
    env.gain.setValueAtTime(peak, now);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.13);

    src.connect(filter);
    filter.connect(env);
    env.connect(this.busDestination);
    src.start(now);
    src.stop(now + 0.16);
  }

  public silence(): void {
    if (this.disposed) return;
    this.whineGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.03);
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    try {
      if (this.started) {
        this.whineOsc.stop();
        this.whineHarmOsc.stop();
      }
      this.whineOsc.disconnect();
      this.whineHarmOsc.disconnect();
      this.whineFilter.disconnect();
      this.whineGain.disconnect();
    } catch {
      // Ignore cleanup errors
    }
  }
}

