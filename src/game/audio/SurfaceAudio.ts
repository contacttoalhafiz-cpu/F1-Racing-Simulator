import type { VehicleTelemetryState } from '@/game/physics/types';
import type { AudioAssetLoader } from './AudioAssetLoader';
import type { CameraAudioProfile } from './AudioConfig';

/**
 * Wheel-contact surface audio: asphalt roll, rhythmic kerb rumble,
 * grass rustle, and gravel crunch.
 */
export class SurfaceAudio {
  private readonly ctx: AudioContext;

  private readonly asphaltSrc: AudioBufferSourceNode;
  private readonly asphaltFilter: BiquadFilterNode;
  private readonly asphaltGain: GainNode;

  private readonly kerbSrc: AudioBufferSourceNode;
  private readonly kerbFilter: BiquadFilterNode;
  private readonly kerbLfo: OscillatorNode;
  private readonly kerbLfoGain: GainNode;
  private readonly kerbBaseGain: GainNode;

  private readonly grassSrc: AudioBufferSourceNode;
  private readonly grassFilter: BiquadFilterNode;
  private readonly grassGain: GainNode;

  private readonly gravelSrc: AudioBufferSourceNode;
  private readonly gravelFilter: BiquadFilterNode;
  private readonly gravelGain: GainNode;

  private started = false;
  private disposed = false;

  constructor(ctx: AudioContext, loader: AudioAssetLoader, destination: AudioNode) {
    this.ctx = ctx;
    const noise = loader.getNoiseBuffer();

    // Asphalt subtle rolling noise
    this.asphaltSrc = ctx.createBufferSource();
    this.asphaltSrc.buffer = noise;
    this.asphaltSrc.loop = true;
    this.asphaltFilter = ctx.createBiquadFilter();
    this.asphaltFilter.type = 'lowpass';
    this.asphaltFilter.frequency.value = 140;
    this.asphaltGain = ctx.createGain();
    this.asphaltGain.gain.value = 0.0001;
    this.asphaltSrc.connect(this.asphaltFilter);
    this.asphaltFilter.connect(this.asphaltGain);
    this.asphaltGain.connect(destination);

    // Kerb rumble strip (amplitude-modulated low thrum)
    this.kerbSrc = ctx.createBufferSource();
    this.kerbSrc.buffer = noise;
    this.kerbSrc.loop = true;
    this.kerbFilter = ctx.createBiquadFilter();
    this.kerbFilter.type = 'bandpass';
    this.kerbFilter.frequency.value = 175;
    this.kerbFilter.Q.value = 1.4;
    this.kerbLfo = ctx.createOscillator();
    this.kerbLfo.type = 'sine';
    this.kerbLfo.frequency.value = 26;
    this.kerbLfoGain = ctx.createGain();
    this.kerbLfoGain.gain.value = 0.0;
    this.kerbBaseGain = ctx.createGain();
    this.kerbBaseGain.gain.value = 0.0001;

    this.kerbSrc.connect(this.kerbFilter);
    this.kerbFilter.connect(this.kerbBaseGain);
    this.kerbLfo.connect(this.kerbLfoGain);
    this.kerbLfoGain.connect(this.kerbBaseGain.gain);
    this.kerbBaseGain.connect(destination);

    // Grass rustling
    this.grassSrc = ctx.createBufferSource();
    this.grassSrc.buffer = noise;
    this.grassSrc.loop = true;
    this.grassFilter = ctx.createBiquadFilter();
    this.grassFilter.type = 'bandpass';
    this.grassFilter.frequency.value = 1150;
    this.grassFilter.Q.value = 0.9;
    this.grassGain = ctx.createGain();
    this.grassGain.gain.value = 0.0001;
    this.grassSrc.connect(this.grassFilter);
    this.grassFilter.connect(this.grassGain);
    this.grassGain.connect(destination);

    // Gravel granular crunch
    this.gravelSrc = ctx.createBufferSource();
    this.gravelSrc.buffer = noise;
    this.gravelSrc.loop = true;
    this.gravelFilter = ctx.createBiquadFilter();
    this.gravelFilter.type = 'bandpass';
    this.gravelFilter.frequency.value = 2650;
    this.gravelFilter.Q.value = 1.3;
    this.gravelGain = ctx.createGain();
    this.gravelGain.gain.value = 0.0001;
    this.gravelSrc.connect(this.gravelFilter);
    this.gravelFilter.connect(this.gravelGain);
    this.gravelGain.connect(destination);
  }

  public start(): void {
    if (this.started || this.disposed) return;
    this.started = true;
    const now = this.ctx.currentTime;
    this.asphaltSrc.start(now);
    this.kerbSrc.start(now);
    this.kerbLfo.start(now);
    this.grassSrc.start(now);
    this.gravelSrc.start(now);
  }

  public update(telemetry: VehicleTelemetryState, profile: CameraAudioProfile): void {
    if (!this.started || this.disposed) return;

    const now = this.ctx.currentTime;
    const tau = 0.035;
    const speedMs = telemetry.speedMs;
    const speedNorm = Math.min(1, speedMs / 75);

    if (speedMs < 1.0) {
      this.silence();
      return;
    }

    const wheels = [
      telemetry.wheels.fl,
      telemetry.wheels.fr,
      telemetry.wheels.rl,
      telemetry.wheels.rr,
    ];

    let kerbCount = 0;
    let grassCount = 0;
    let gravelCount = 0;
    let asphaltCount = 0;

    for (const w of wheels) {
      if (w.surface === 'kerb') kerbCount += 1;
      else if (w.surface === 'grass') grassCount += 1;
      else if (w.surface === 'gravel') gravelCount += 1;
      else asphaltCount += 1;
    }

    const sGain = profile.surfaceGain;
    this.asphaltFilter.frequency.setTargetAtTime(110 + speedNorm * 140, now, tau);
    this.asphaltGain.gain.setTargetAtTime(
      Math.max(0.0001, 0.08 * speedNorm * (asphaltCount / 4) * sGain),
      now,
      tau,
    );

    const kerbActive = kerbCount > 0;
    this.kerbLfo.frequency.setTargetAtTime(16 + speedNorm * 22, now, tau);
    const kerbLevel = kerbActive ? 0.24 * (0.4 + 0.6 * (kerbCount / 4)) * speedNorm * sGain : 0.0001;
    this.kerbBaseGain.gain.setTargetAtTime(kerbLevel, now, 0.02);
    this.kerbLfoGain.gain.setTargetAtTime(kerbActive ? kerbLevel * 0.6 : 0, now, 0.02);

    this.grassGain.gain.setTargetAtTime(
      Math.max(0.0001, 0.22 * (grassCount / 4) * speedNorm * sGain),
      now,
      tau,
    );
    this.gravelGain.gain.setTargetAtTime(
      Math.max(0.0001, 0.34 * (gravelCount / 4) * speedNorm * sGain),
      now,
      tau,
    );
  }

  public silence(): void {
    if (this.disposed) return;
    const now = this.ctx.currentTime;
    this.asphaltGain.gain.setTargetAtTime(0.0001, now, 0.03);
    this.kerbBaseGain.gain.setTargetAtTime(0.0001, now, 0.03);
    this.kerbLfoGain.gain.setTargetAtTime(0, now, 0.03);
    this.grassGain.gain.setTargetAtTime(0.0001, now, 0.03);
    this.gravelGain.gain.setTargetAtTime(0.0001, now, 0.03);
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    const sources: Array<{ stop?: () => void; disconnect: () => void }> = [
      this.asphaltSrc,
      this.kerbSrc,
      this.kerbLfo,
      this.grassSrc,
      this.gravelSrc,
    ];
    for (const s of sources) {
      try {
        if (this.started && s.stop) s.stop();
        s.disconnect();
      } catch {
        // Ignore cleanup errors
      }
    }
  }
}

