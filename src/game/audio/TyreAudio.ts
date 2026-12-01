import type { VehicleTelemetryState } from '@/game/physics/types';
import type { AudioAssetLoader } from './AudioAssetLoader';
import type { CameraAudioProfile } from './AudioConfig';

/**
 * Physics-driven tyre scrub and squeal synthesizer.
 * Responds progressively to front understeer, rear oversteer, and wheel locking
 * without constant squeal during ordinary driving.
 */
export class TyreAudio {
  private readonly ctx: AudioContext;
  private readonly scrubSource: AudioBufferSourceNode;
  private readonly scrubFilter: BiquadFilterNode;
  private readonly scrubGain: GainNode;

  private readonly squealSource: AudioBufferSourceNode;
  private readonly squealFilter1: BiquadFilterNode;
  private readonly squealFilter2: BiquadFilterNode;
  private readonly squealGain: GainNode;

  private started = false;
  private disposed = false;

  constructor(ctx: AudioContext, loader: AudioAssetLoader, destination: AudioNode) {
    this.ctx = ctx;
    const noise = loader.getNoiseBuffer();

    // Subtle cornering scrub
    this.scrubSource = ctx.createBufferSource();
    this.scrubSource.buffer = noise;
    this.scrubSource.loop = true;

    this.scrubFilter = ctx.createBiquadFilter();
    this.scrubFilter.type = 'bandpass';
    this.scrubFilter.frequency.value = 620;
    this.scrubFilter.Q.value = 1.6;

    this.scrubGain = ctx.createGain();
    this.scrubGain.gain.value = 0.0001;

    this.scrubSource.connect(this.scrubFilter);
    this.scrubFilter.connect(this.scrubGain);
    this.scrubGain.connect(destination);

    // Progressive resonant tyre squeal
    this.squealSource = ctx.createBufferSource();
    this.squealSource.buffer = noise;
    this.squealSource.loop = true;

    this.squealFilter1 = ctx.createBiquadFilter();
    this.squealFilter1.type = 'bandpass';
    this.squealFilter1.frequency.value = 1220;
    this.squealFilter1.Q.value = 6.5;

    this.squealFilter2 = ctx.createBiquadFilter();
    this.squealFilter2.type = 'bandpass';
    this.squealFilter2.frequency.value = 1820;
    this.squealFilter2.Q.value = 7.0;

    this.squealGain = ctx.createGain();
    this.squealGain.gain.value = 0.0001;

    this.squealSource.connect(this.squealFilter1);
    this.squealSource.connect(this.squealFilter2);
    this.squealFilter1.connect(this.squealGain);
    this.squealFilter2.connect(this.squealGain);
    this.squealGain.connect(destination);
  }

  public start(): void {
    if (this.started || this.disposed) return;
    this.started = true;
    const now = this.ctx.currentTime;
    this.scrubSource.start(now);
    this.squealSource.start(now);
  }

  public update(telemetry: VehicleTelemetryState, profile: CameraAudioProfile): void {
    if (!this.started || this.disposed) return;

    const now = this.ctx.currentTime;
    const tau = 0.04;
    const speedMs = telemetry.speedMs;

    if (speedMs < 3.0) {
      this.scrubGain.gain.setTargetAtTime(0.0001, now, tau);
      this.squealGain.gain.setTargetAtTime(0.0001, now, tau);
      return;
    }

    const wheels = [
      telemetry.wheels.fl,
      telemetry.wheels.fr,
      telemetry.wheels.rl,
      telemetry.wheels.rr,
    ];

    let maxSlipAngleDeg = 0;
    let maxLongSlip = 0;
    let anyLocked = false;
    let asphaltCount = 0;

    for (const w of wheels) {
      const slipDeg = Math.abs(w.slipAngleRad) * (180 / Math.PI);
      if (slipDeg > maxSlipAngleDeg) maxSlipAngleDeg = slipDeg;
      const absSlip = Math.abs(w.slipRatio);
      if (absSlip > maxLongSlip) maxLongSlip = absSlip;
      if (w.locked) anyLocked = true;
      if (w.surface === 'asphalt' || w.surface === 'kerb') asphaltCount += 1;
    }

    const asphaltFactor = asphaltCount / 4;
    const speedFactor = Math.min(1, speedMs / 22);
    const latUtil = Math.max(
      telemetry.dynamics?.frontLatGripUtil ?? 0,
      telemetry.dynamics?.rearLatGripUtil ?? 0,
    );

    // Subtle cornering scrub when lateral grip utilization > 35%
    const scrubNorm = Math.max(0, Math.min(1, (latUtil - 0.35) / 0.55));
    const scrubLevel = 0.14 * scrubNorm * speedFactor * asphaltFactor * profile.tyreGain;
    this.scrubFilter.frequency.setTargetAtTime(520 + scrubNorm * 380, now, tau);
    this.scrubGain.gain.setTargetAtTime(Math.max(0.0001, scrubLevel), now, tau);

    // Tyre squeal only when exceeding ~5.5° slip angle, heavy longitudinal slip, or wheel lock
    const latSqueal = Math.max(0, Math.min(1, (maxSlipAngleDeg - 5.5) / 10.0));
    const longSqueal = Math.max(0, Math.min(1, (maxLongSlip - 0.16) / 0.28));
    const lockBoost = anyLocked ? 0.85 : 0;
    const squealIntensity = Math.min(1, Math.max(latSqueal, longSqueal, lockBoost));

    const pitchShift = 1.0 + Math.min(0.25, squealIntensity * 0.18 + (speedFactor * 0.08));
    this.squealFilter1.frequency.setTargetAtTime(1180 * pitchShift, now, tau);
    this.squealFilter2.frequency.setTargetAtTime(1780 * pitchShift, now, tau);

    const squealLevel = 0.22 * squealIntensity * speedFactor * asphaltFactor * profile.tyreGain;
    this.squealGain.gain.setTargetAtTime(Math.max(0.0001, squealLevel), now, tau);
  }

  public silence(): void {
    if (this.disposed) return;
    const now = this.ctx.currentTime;
    this.scrubGain.gain.setTargetAtTime(0.0001, now, 0.03);
    this.squealGain.gain.setTargetAtTime(0.0001, now, 0.03);
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    try {
      if (this.started) {
        this.scrubSource.stop();
        this.squealSource.stop();
      }
      this.scrubSource.disconnect();
      this.scrubFilter.disconnect();
      this.scrubGain.disconnect();
      this.squealSource.disconnect();
      this.squealFilter1.disconnect();
      this.squealFilter2.disconnect();
      this.squealGain.disconnect();
    } catch {
      // Ignore cleanup errors
    }
  }
}

