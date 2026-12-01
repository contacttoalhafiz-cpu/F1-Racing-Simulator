import type { AudioAssetLoader } from './AudioAssetLoader';
import { type CameraAudioProfile, ENGINE_AUDIO_RPM } from './AudioConfig';

function makeSoftClipCurve(drive = 2.2): Float32Array<ArrayBuffer> {
  const n = 512;
  const buf = new ArrayBuffer(n * 4);
  const curve = new Float32Array(buf);
  for (let i = 0; i < n; i += 1) {
    const x = (i * 2) / (n - 1) - 1;
    curve[i] = Math.tanh(x * drive) / Math.tanh(drive);
  }
  return curve;
}

/**
 * Multi-layered procedural Formula 1 V6 Turbo-Hybrid engine synthesizer.
 * Supports smooth RPM/load/throttle crossfading, rev limiter, turbo spool,
 * off-throttle overrun, camera profile filtering, and Doppler pitch shifts.
 */
export class EngineAudio {
  private readonly ctx: AudioContext;
  private readonly outputGain: GainNode;
  private readonly profileFilter: BiquadFilterNode;
  private readonly limiterGain: GainNode;

  private readonly subOsc: OscillatorNode;
  private readonly subGain: GainNode;

  private readonly idleOsc: OscillatorNode;
  private readonly idleGain: GainNode;

  private readonly midOsc: OscillatorNode;
  private readonly midFilter: BiquadFilterNode;
  private readonly midGain: GainNode;

  private readonly highOsc: OscillatorNode;
  private readonly exhaustShaper: WaveShaperNode;
  private readonly highGain: GainNode;

  private readonly turboOsc: OscillatorNode;
  private readonly turboGain: GainNode;

  private readonly overrunNoise: AudioBufferSourceNode;
  private readonly overrunFilter: BiquadFilterNode;
  private readonly overrunGain: GainNode;

  private readonly limiterLfo: OscillatorNode;
  private readonly limiterLfoDepth: GainNode;

  private started = false;
  private disposed = false;

  constructor(ctx: AudioContext, loader: AudioAssetLoader, destination: AudioNode) {
    this.ctx = ctx;

    this.outputGain = ctx.createGain();
    this.outputGain.gain.value = 0.0001;

    this.profileFilter = ctx.createBiquadFilter();
    this.profileFilter.type = 'lowpass';
    this.profileFilter.frequency.value = 5000;
    this.profileFilter.Q.value = 0.8;

    this.limiterGain = ctx.createGain();
    this.limiterGain.gain.value = 1.0;

    this.limiterGain.connect(this.profileFilter);
    this.profileFilter.connect(this.outputGain);
    this.outputGain.connect(destination);

    // Layer 1: Crankshaft sub-harmonic & idle rumble
    this.subOsc = ctx.createOscillator();
    this.subOsc.type = 'triangle';
    this.subGain = ctx.createGain();
    this.subOsc.connect(this.subGain);
    this.subGain.connect(this.limiterGain);

    this.idleOsc = ctx.createOscillator();
    this.idleOsc.type = 'sawtooth';
    this.idleGain = ctx.createGain();
    this.idleOsc.connect(this.idleGain);
    this.idleGain.connect(this.limiterGain);

    // Layer 2: Midrange combustion harmonics
    this.midOsc = ctx.createOscillator();
    this.midOsc.type = 'sawtooth';
    this.midOsc.detune.value = 5;
    this.midFilter = ctx.createBiquadFilter();
    this.midFilter.type = 'bandpass';
    this.midFilter.frequency.value = 950;
    this.midFilter.Q.value = 1.2;
    this.midGain = ctx.createGain();
    this.midOsc.connect(this.midFilter);
    this.midFilter.connect(this.midGain);
    this.midGain.connect(this.limiterGain);

    // Layer 3: High-RPM exhaust scream with gentle soft-clipping
    this.highOsc = ctx.createOscillator();
    this.highOsc.type = 'sawtooth';
    this.highOsc.detune.value = -4;
    this.exhaustShaper = ctx.createWaveShaper();
    this.exhaustShaper.curve = makeSoftClipCurve(2.0);
    this.exhaustShaper.oversample = '2x';
    this.highGain = ctx.createGain();
    this.highOsc.connect(this.exhaustShaper);
    this.exhaustShaper.connect(this.highGain);
    this.highGain.connect(this.limiterGain);

    // Layer 4: Turbocharger spool whistle
    this.turboOsc = ctx.createOscillator();
    this.turboOsc.type = 'sine';
    this.turboGain = ctx.createGain();
    this.turboOsc.connect(this.turboGain);
    this.turboGain.connect(this.outputGain);

    // Layer 5: Off-throttle intake/overrun noise
    this.overrunNoise = ctx.createBufferSource();
    this.overrunNoise.buffer = loader.getNoiseBuffer();
    this.overrunNoise.loop = true;
    this.overrunFilter = ctx.createBiquadFilter();
    this.overrunFilter.type = 'bandpass';
    this.overrunFilter.frequency.value = 420;
    this.overrunFilter.Q.value = 1.4;
    this.overrunGain = ctx.createGain();
    this.overrunNoise.connect(this.overrunFilter);
    this.overrunFilter.connect(this.overrunGain);
    this.overrunGain.connect(this.profileFilter);

    // Layer 6: Rev-limiter fuel-cut LFO
    this.limiterLfo = ctx.createOscillator();
    this.limiterLfo.type = 'square';
    this.limiterLfo.frequency.value = 22;
    this.limiterLfoDepth = ctx.createGain();
    this.limiterLfoDepth.gain.value = 0.0;
    this.limiterLfo.connect(this.limiterLfoDepth);
    this.limiterLfoDepth.connect(this.limiterGain.gain);
  }

  public start(): void {
    if (this.started || this.disposed) return;
    this.started = true;
    const now = this.ctx.currentTime;
    this.subOsc.start(now);
    this.idleOsc.start(now);
    this.midOsc.start(now);
    this.highOsc.start(now);
    this.turboOsc.start(now);
    this.overrunNoise.start(now);
    this.limiterLfo.start(now);
  }

  public update(
    rpm: number,
    throttle: number,
    brake: number,
    speedMs: number,
    profile: CameraAudioProfile,
    dopplerRatio = 1.0,
    distanceAttenuation = 1.0,
  ): void {
    if (!this.started || this.disposed) return;

    const now = this.ctx.currentTime;
    const tau = 0.03;

    const clampedRpm = Math.max(
      ENGINE_AUDIO_RPM.idleRpm * 0.75,
      Math.min(ENGINE_AUDIO_RPM.revLimiterRpm + 200, rpm),
    );
    const rpmNorm = Math.max(
      0,
      Math.min(
        1,
        (clampedRpm - ENGINE_AUDIO_RPM.idleRpm) /
          (ENGINE_AUDIO_RPM.redlineRpm - ENGINE_AUDIO_RPM.idleRpm),
      ),
    );
    const load = Math.max(0.15, Math.min(1, 0.2 + throttle * 0.8));

    // V6 4-stroke firing frequency: 3 combustion events per revolution -> (rpm / 60) * 3 = rpm / 20
    const firingHz = (clampedRpm / 20) * dopplerRatio;

    this.subOsc.frequency.setTargetAtTime(firingHz * 0.5, now, tau);
    this.idleOsc.frequency.setTargetAtTime(firingHz, now, tau);
    this.midOsc.frequency.setTargetAtTime(firingHz * 2.0, now, tau);
    this.highOsc.frequency.setTargetAtTime(firingHz * 3.0, now, tau);

    // Smooth layer crossfading across idle -> low -> mid -> high RPM
    const idleWeight = Math.max(0.18, 1 - rpmNorm * 1.15);
    const midWeight = Math.sin(Math.min(1, rpmNorm * 1.15) * Math.PI * 0.85);
    const highWeight = Math.pow(Math.max(0, (rpmNorm - 0.25) / 0.75), 1.35);

    this.subGain.gain.setTargetAtTime(0.18 * (0.4 + 0.6 * load) * idleWeight, now, tau);
    this.idleGain.gain.setTargetAtTime(0.14 * (0.35 + 0.65 * load) * idleWeight, now, tau);

    this.midFilter.frequency.setTargetAtTime(550 + rpmNorm * 1750 + throttle * 500, now, tau);
    this.midGain.gain.setTargetAtTime(0.22 * load * (0.35 + 0.65 * midWeight), now, tau);

    this.highGain.gain.setTargetAtTime(
      0.16 * profile.exhaustGain * load * highWeight,
      now,
      tau,
    );

    // Turbocharger spool (audible under throttle above ~5500 RPM)
    const turboSpool = Math.max(0, Math.min(1, (rpmNorm - 0.15) * (0.35 + 0.65 * throttle)));
    this.turboOsc.frequency.setTargetAtTime(
      (1550 + turboSpool * 2850) * dopplerRatio,
      now,
      0.06,
    );
    this.turboGain.gain.setTargetAtTime(
      0.032 * turboSpool * (0.4 + 0.6 * throttle) * profile.transmissionGain,
      now,
      0.05,
    );

    // Off-throttle overrun / engine braking burble
    const offThrottle = throttle < 0.08 && rpmNorm > 0.22 && speedMs > 8 ? 1 : 0;
    const overrunLevel = offThrottle * (0.04 + 0.05 * rpmNorm + 0.03 * brake);
    this.overrunFilter.frequency.setTargetAtTime(320 + rpmNorm * 620, now, tau);
    this.overrunGain.gain.setTargetAtTime(overrunLevel * profile.exhaustGain, now, 0.04);

    // Rev limiter fuel-cut modulation ONLY near revLimiterRpm
    const limiterActive = clampedRpm >= ENGINE_AUDIO_RPM.revLimiterRpm - 250;
    this.limiterLfoDepth.gain.setTargetAtTime(limiterActive ? 0.42 : 0.0, now, 0.015);

    // Camera profile filter & total gain
    this.profileFilter.frequency.setTargetAtTime(profile.engineLowpassHz, now, 0.08);
    const totalGain =
      profile.engineGain * distanceAttenuation * (0.48 + 0.36 * load + 0.16 * rpmNorm);
    this.outputGain.gain.setTargetAtTime(totalGain, now, tau);
  }

  public silence(): void {
    if (this.disposed) return;
    this.outputGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.03);
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    const nodes: Array<{ stop?: () => void; disconnect: () => void }> = [
      this.subOsc,
      this.idleOsc,
      this.midOsc,
      this.highOsc,
      this.turboOsc,
      this.overrunNoise,
      this.limiterLfo,
    ];
    for (const n of nodes) {
      try {
        if (this.started && n.stop) n.stop();
        n.disconnect();
      } catch {
        // Ignore already-stopped nodes
      }
    }
    try {
      this.outputGain.disconnect();
      this.profileFilter.disconnect();
      this.limiterGain.disconnect();
    } catch {
      // Ignore cleanup errors
    }
  }
}

