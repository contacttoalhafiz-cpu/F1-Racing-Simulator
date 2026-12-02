/**
 * Generates and caches procedural AudioBuffers once per AudioContext
 * so runtime frames never allocate buffers or cause GC spikes.
 */
export class AudioAssetLoader {
  private readonly ctx: BaseAudioContext;
  private noiseBuffer: AudioBuffer | null = null;
  private impactBuffer: AudioBuffer | null = null;
  private combustionBuffer: AudioBuffer | null = null;
  private sampleCache = new Map<string, AudioBuffer>();

  constructor(ctx: BaseAudioContext) {
    this.ctx = ctx;
  }

  /**
   * 2-second seamless pink-tinted noise buffer for wind, tyres, gravel, grass, and turbo hiss.
   */
  public getNoiseBuffer(): AudioBuffer {
    if (this.noiseBuffer) return this.noiseBuffer;

    const sampleRate = this.ctx.sampleRate;
    const length = Math.floor(sampleRate * 2.0);
    const buffer = this.ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);

    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;

    for (let i = 0; i < length; i += 1) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.969 * b2 + white * 0.153852;
      b3 = 0.8665 * b3 + white * 0.3104856;
      b4 = 0.55 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.016898;
      const pink = b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362;
      b6 = white * 0.115926;
      data[i] = Math.max(-1, Math.min(1, pink * 0.11));
    }

    // Crossfade the last 256 samples with the start for a seamless loop
    const fadeSamples = Math.min(256, Math.floor(length * 0.05));
    for (let i = 0; i < fadeSamples; i += 1) {
      const t = i / fadeSamples;
      const tailIdx = length - fadeSamples + i;
      data[tailIdx] = data[tailIdx] * (1 - t) + data[i] * t;
    }

    this.noiseBuffer = buffer;
    return buffer;
  }

  /**
   * Short damped impact/thump impulse buffer for gear shifts and barrier collisions.
   */
  public getImpactBuffer(): AudioBuffer {
    if (this.impactBuffer) return this.impactBuffer;

    const sampleRate = this.ctx.sampleRate;
    const length = Math.floor(sampleRate * 0.28);
    const buffer = this.ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);

    for (let i = 0; i < length; i += 1) {
      const t = i / sampleRate;
      const env = Math.exp(-t * 22);
      const thump = Math.sin(2 * Math.PI * (95 - t * 140) * t);
      const crunch = (Math.random() * 2 - 1) * Math.exp(-t * 32) * 0.45;
      data[i] = (thump * 0.75 + crunch) * env;
    }

    this.impactBuffer = buffer;
    return buffer;
  }

  /**
   * 12-firing-cycle (4 crankshaft revolutions) V6 4-stroke combustion pulse buffer
   * at a 100 Hz base firing rate, with realistic asymmetric pressure pulses and
   * subtle cylinder-to-cylinder irregularity so it sounds like combustion, not a synth.
   */
  public getCombustionBuffer(): { buffer: AudioBuffer; baseFiringHz: number } {
    const baseFiringHz = 100;
    if (this.combustionBuffer) {
      return { buffer: this.combustionBuffer, baseFiringHz };
    }

    const sampleRate = this.ctx.sampleRate;
    const cycles = 12; // 12 combustion events = 4 crankshaft revolutions of a V6
    const cycleSamples = sampleRate / baseFiringHz;
    const length = Math.round(cycles * cycleSamples);
    const buffer = this.ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);

    // Deterministic cylinder-to-cylinder variation for organic V6 texture
    const cylAmp = [1.04, 0.96, 1.02, 0.94, 1.05, 0.98, 1.01, 0.95, 1.03, 0.97, 1.02, 0.96];
    const cylPhase = [0.0, 0.012, -0.01, 0.015, -0.008, 0.01, 0.005, -0.012, 0.009, -0.006, 0.011, -0.008];

    for (let i = 0; i < length; i += 1) {
      const exactCycle = i / cycleSamples;
      const cIdx = Math.floor(exactCycle) % cycles;
      const u = exactCycle - Math.floor(exactCycle); // 0..1 within firing event
      const shiftedU = Math.max(0, Math.min(1, u + cylPhase[cIdx]));

      // Asymmetric combustion pressure pulse: fast ignition rise + rich exhaust tail
      const attack = Math.min(1, shiftedU / 0.09);
      const decay = Math.exp(-shiftedU * 4.6);
      const subPulse = Math.sin(shiftedU * Math.PI * 2) * 0.42;
      const harm2 = Math.sin(shiftedU * Math.PI * 4 + 0.4) * 0.28 * Math.exp(-shiftedU * 2.5);
      const harm3 = Math.sin(shiftedU * Math.PI * 6 + 0.9) * 0.16 * Math.exp(-shiftedU * 3.0);
      const rasp = (Math.random() * 2 - 1) * 0.055 * Math.exp(-shiftedU * 6.0);

      const sample = (attack * decay * 1.15 + subPulse + harm2 + harm3 + rasp - 0.18) * cylAmp[cIdx];
      data[i] = Math.max(-0.95, Math.min(0.95, sample * 0.68));
    }

    // Remove DC offset so low-frequency filtering stays clean
    let mean = 0;
    for (let i = 0; i < length; i += 1) mean += data[i];
    mean /= length;
    for (let i = 0; i < length; i += 1) data[i] -= mean;

    this.combustionBuffer = buffer;
    return { buffer, baseFiringHz };
  }

  /**
   * Optional loader for future external recorded audio samples (.ogg / .wav).
   */
  public async loadSample(url: string): Promise<AudioBuffer | null> {
    const cached = this.sampleCache.get(url);
    if (cached) return cached;
    try {
      const res = await fetch(url);
      if (!res.ok) return null;
      const arr = await res.arrayBuffer();
      const decoded = await this.ctx.decodeAudioData(arr);
      this.sampleCache.set(url, decoded);
      return decoded;
    } catch {
      return null;
    }
  }

  public dispose(): void {
    this.noiseBuffer = null;
    this.impactBuffer = null;
    this.combustionBuffer = null;
    this.sampleCache.clear();
  }
}

