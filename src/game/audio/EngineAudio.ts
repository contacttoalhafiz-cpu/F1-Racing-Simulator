import type { AudioAssetLoader } from './AudioAssetLoader';
import { type CameraAudioProfile, ENGINE_AUDIO_RPM } from './AudioConfig';

/**
 * Asymmetric combustion-style soft saturation curve (even + odd harmonics)
 * so the exhaust has warm internal-combustion bite rather than sterile synth clipping.
 */
function makeAsymmetricExhaustCurve(): Float32Array<ArrayBuffer> {
  const n = 512;
  const buf = new ArrayBuffer(n * 4);
  const curve = new Float32Array(buf);
  for (let i = 0; i < n; i += 1) {
    const x = (i * 2) / (n - 1) - 1;
    const biased = x + 0.12 * x * x;
    curve[i] = Math.tanh(biased * 2.4) / Math.tanh(2.4);
  }
  return curve;
}

/**
 * Combustion-pulse Formula 1 V6 Turbo-Hybrid engine synthesizer.
 * Uses a 12-cycle asymmetric firing-pulse buffer (with cylinder irregularity),
 * dual exhaust formant resonators, load-driven intake induction roar,
 * subtle turbo spool, off-throttle overrun burble, and rev-limiter fuel cut.
 */
export class EngineAudio {
  private readonly ctx: AudioContext;
  private readonly baseFiringHz: number;
  private readonly outputGain: GainNode;
  private readonly profileFilter: BiquadFilterNode;
  private readonly limiterGain: GainNode;

  private readonly lowCombustionSrc: AudioBufferSourceNode;
  private readonly lowExhaustFilter: BiquadFilterNode;
  private readonly lowGain: GainNode;

  private readonly highCombustionSrc: AudioBufferSourceNode;
  private readonly exhaustShaper: WaveShaperNode;
  private readonly midExhaustFormant: BiquadFilterNode;
  private readonly highGain: GainNode;

  private readonly intakeNoise: AudioBufferSourceNode;
  private readonly intakeFilter: BiquadFilterNode;
  private readonly intakeGain: GainNode;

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
    const { buffer: combBuf, baseFiringHz } = loader.getCombustionBuffer();
    this.baseFiringHz = baseFiringHz;

    this.outputGain = ctx.createGain();
    this.outputGain.gain.value = 0.0001;

    this.profileFilter = ctx.createBiquadFilter();
    this.profileFilter.type = 'lowpass';
    this.profileFilter.frequency.value = 4800;
    this.profileFilter.Q.value = 0.7;

    this.limiterGain = ctx.createGain();
    this.limiterGain.gain.value = 1.0;

    this.limiterGain.connect(this.profileFilter);
    this.profileFilter.connect(this.outputGain);
    this.outputGain.connect(destination);

    // Layer 1: Deep V6 crankshaft & exhaust chest resonance (idle -> mid RPM)
    this.lowCombustionSrc = ctx.createBufferSource();
    this.lowCombustionSrc.buffer = combBuf;
    this.lowCombustionSrc.loop = true;
    this.lowExhaustFilter = ctx.createBiquadFilter();
    this.lowExhaustFilter.type = 'lowpass';
    this.lowExhaustFilter.frequency.value = 480;
    this.lowExhaustFilter.Q.value = 1.4;
    this.lowGain = ctx.createGain();
    this.lowCombustionSrc.connect(this.lowExhaustFilter);
    this.lowExhaustFilter.connect(this.lowGain);
    this.lowGain.connect(this.limiterGain);

    // Layer 2: Asymmetric saturated exhaust header bark & high-RPM scream
    this.highCombustionSrc = ctx.createBufferSource();
    this.highCombustionSrc.buffer = combBuf;
    this.highCombustionSrc.loop = true;
    this.exhaustShaper = ctx.createWaveShaper();
    this.exhaustShaper.curve = makeAsymmetricExhaustCurve();
    this.exhaustShaper.oversample = '2x';
    this.midExhaustFormant = ctx.createBiquadFilter();
    this.midExhaustFormant.type = 'peaking';
    this.midExhaustFormant.frequency.value = 820;
    this.midExhaustFormant.Q.value = 1.3;
    this.midExhaustFormant.gain.value = 5.5;
    this.highGain = ctx.createGain();
    this.highCombustionSrc.connect(this.exhaustShaper);
    this.exhaustShaper.connect(this.midExhaustFormant);
    this.midExhaustFormant.connect(this.highGain);
    this.highGain.connect(this.limiterGain);

    // Layer 3: Throttle-driven airbox intake induction roar & mechanical texture
    this.intakeNoise = ctx.createBufferSource();
    this.intakeNoise.buffer = loader.getNoiseBuffer();
    this.intakeNoise.loop = true;
    this.intakeFilter = ctx.createBiquadFilter();
    this.intakeFilter.type = 'bandpass';
    this.intakeFilter.frequency.value = 950;
    this.intakeFilter.Q.value = 1.1;
    this.intakeGain = ctx.createGain();
    this.intakeNoise.connect(this.intakeFilter);
    this.intakeFilter.connect(this.intakeGain);
    this.intakeGain.connect(this.limiterGain);

    // Layer 4: Subtle background turbocharger spool (kept secondary to combustion)
    this.turboOsc = ctx.createOscillator();
    this.turboOsc.type = 'sine';
    this.turboGain = ctx.createGain();
    this.turboOsc.connect(this.turboGain);
    this.turboGain.connect(this.outputGain);

    // Layer 5: Off-throttle overrun / engine braking rumble
    this.overrunNoise = ctx.createBufferSource();
    this.overrunNoise.buffer = loader.getNoiseBuffer();
    this.overrunNoise.loop = true;
    this.overrunFilter = ctx.createBiquadFilter();
    this.overrunFilter.type = 'bandpass';
    this.overrunFilter.frequency.value = 260;
    this.overrunFilter.Q.value = 1.8;
    this.overrunGain = ctx.createGain();
    this.overrunNoise.connect(this.overrunFilter);
    this.overrunFilter.connect(this.overrunGain);
    this.overrunGain.connect(this.profileFilter);

    // Layer 6: Rev-limiter fuel-cut LFO
    this.limiterLfo = ctx.createOscillator();
    this.limiterLfo.type = 'square';
    this.limiterLfo.frequency.value = 23;
    this.limiterLfoDepth = ctx.createGain();
    this.limiterLfoDepth.gain.value = 0.0;
    this.limiterLfo.connect(this.limiterLfoDepth);
    this.limiterLfoDepth.connect(this.limiterGain.gain);
  }

  public start(): void {
    if (this.started || this.disposed) return;
    this.started = true;
    const now = this.ctx.currentTime;
    this.lowCombustionSrc.start(now);
    this.highCombustionSrc.start(now);
    this.intakeNoise.start(now);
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
    const load = Math.max(0.18, Math.min(1, 0.22 + throttle * 0.78));

    // V6 4-stroke firing frequency: 3 combustion events per crank revolution = rpm / 20
    const firingHz = (clampedRpm / 20) * dopplerRatio;
    const playbackRate = Math.max(0.5, Math.min(8.0, firingHz / this.baseFiringHz));

    this.lowCombustionSrc.playbackRate.setTargetAtTime(playbackRate, now, tau);
    this.highCombustionSrc.playbackRate.setTargetAtTime(playbackRate, now, tau);

    // Smooth crossfade from deep idle/low combustion bark to full high-RPM exhaust scream
    const lowWeight = Math.max(0.28, 1 - rpmNorm * 0.72);
    const highWeight = 0.22 + Math.pow(rpmNorm, 1.1) * 0.78;

    this.lowExhaustFilter.frequency.setTargetAtTime(360 + rpmNorm * 520 + throttle * 220, now, tau);
    this.lowGain.gain.setTargetAtTime(0.46 * (0.45 + 0.55 * load) * lowWeight, now, tau);

    this.midExhaustFormant.frequency.setTargetAtTime(620 + rpmNorm * 1450, now, tau);
    this.highGain.gain.setTargetAtTime(
      0.34 * profile.exhaustGain * load * highWeight,
      now,
      tau,
    );

    // Intake induction roar (prominent under throttle)
    this.intakeFilter.frequency.setTargetAtTime(650 + rpmNorm * 1650, now, tau);
    this.intakeGain.gain.setTargetAtTime(0.085 * throttle * (0.35 + 0.65 * rpmNorm), now, tau);

    // Subtle turbocharger spool (secondary, never electric-motor loud)
    const turboSpool = Math.max(0, Math.min(1, (rpmNorm - 0.2) * (0.3 + 0.7 * throttle)));
    this.turboOsc.frequency.setTargetAtTime(
      (1650 + turboSpool * 2600) * dopplerRatio,
      now,
      0.06,
    );
    this.turboGain.gain.setTargetAtTime(
      0.008 * turboSpool * (0.35 + 0.65 * throttle) * profile.transmissionGain,
      now,
      0.05,
    );

    // Off-throttle overrun / engine braking rumble
    const offThrottle = throttle < 0.08 && rpmNorm > 0.2 && speedMs > 8 ? 1 : 0;
    const overrunLevel = offThrottle * (0.055 + 0.065 * rpmNorm + 0.03 * brake);
    this.overrunFilter.frequency.setTargetAtTime(220 + rpmNorm * 460, now, tau);
    this.overrunGain.gain.setTargetAtTime(overrunLevel * profile.exhaustGain, now, 0.04);

    // Rev limiter fuel-cut modulation ONLY near revLimiterRpm
    const limiterActive = clampedRpm >= ENGINE_AUDIO_RPM.revLimiterRpm - 250;
    this.limiterLfoDepth.gain.setTargetAtTime(limiterActive ? 0.45 : 0.0, now, 0.015);

    this.profileFilter.frequency.setTargetAtTime(profile.engineLowpassHz, now, 0.08);
    const totalGain =
      profile.engineGain * distanceAttenuation * (0.52 + 0.34 * load + 0.14 * rpmNorm);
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
      this.lowCombustionSrc,
      this.highCombustionSrc,
      this.intakeNoise,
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
