const SPEED_OF_SOUND_MS = 343.0;

export interface Vec3Tuple {
  x: number;
  y: number;
  z: number;
}

/**
 * Computes Doppler pitch multiplier for a moving sound emitter relative to a moving listener.
 * Clamped safely to [0.72, 1.38] to avoid extreme artifacts.
 */
export function computeDopplerPitchRatio(
  emitterPos: Vec3Tuple,
  emitterVel: Vec3Tuple,
  listenerPos: Vec3Tuple,
  listenerVel: Vec3Tuple,
): number {
  const dx = emitterPos.x - listenerPos.x;
  const dy = emitterPos.y - listenerPos.y;
  const dz = emitterPos.z - listenerPos.z;
  const dist = Math.hypot(dx, dy, dz);
  if (dist < 0.25) return 1.0;

  const nx = dx / dist;
  const ny = dy / dist;
  const nz = dz / dist;

  // Radial velocities along line-of-sight (positive = moving away from listener)
  const vEmitterRadial = emitterVel.x * nx + emitterVel.y * ny + emitterVel.z * nz;
  const vListenerRadial = listenerVel.x * nx + listenerVel.y * ny + listenerVel.z * nz;

  const denom = Math.max(40, SPEED_OF_SOUND_MS + vEmitterRadial);
  const numer = Math.max(40, SPEED_OF_SOUND_MS + vListenerRadial);
  return Math.max(0.72, Math.min(1.38, numer / denom));
}

/**
 * Distance-based attenuation & LOD helper for prioritizing multiple simultaneous AI emitters.
 */
export function computeDistanceAttenuation(distanceM: number, maxDistanceM = 240): number {
  if (distanceM <= 6) return 1.0;
  if (distanceM >= maxDistanceM) return 0.0;
  const norm = (distanceM - 6) / (maxDistanceM - 6);
  return Math.max(0, Math.min(1, 1 / (1 + norm * norm * 14)));
}

/**
 * Spatial 3D emitter wrapper using Web Audio PannerNode,
 * designed for both the player vehicle and future AI opponents.
 */
export class SpatialAudioEmitter {
  public readonly id: string;
  public readonly input: GainNode;
  private readonly panner: PannerNode | null;
  private readonly bypassGain: GainNode;
  private spatialEnabled = true;

  constructor(ctx: BaseAudioContext, id: string, destination: AudioNode) {
    this.id = id;
    this.input = ctx.createGain();
    this.bypassGain = ctx.createGain();

    if (typeof (ctx as AudioContext).createPanner === 'function') {
      const panner = (ctx as AudioContext).createPanner();
      panner.panningModel = 'HRTF';
      panner.distanceModel = 'inverse';
      panner.refDistance = 7;
      panner.maxDistance = 260;
      panner.rolloffFactor = 1.1;
      panner.coneInnerAngle = 360;
      panner.coneOuterAngle = 360;
      panner.coneOuterGain = 1.0;
      this.panner = panner;

      this.input.connect(panner);
      panner.connect(destination);
    } else {
      this.panner = null;
      this.input.connect(this.bypassGain);
      this.bypassGain.connect(destination);
    }
  }

  public setSpatialEnabled(enabled: boolean, destination: AudioNode): void {
    if (this.spatialEnabled === enabled || !this.panner) return;
    this.spatialEnabled = enabled;
    try {
      this.input.disconnect();
      this.panner.disconnect();
      this.bypassGain.disconnect();
    } catch {
      // Ignore disconnect errors on unlinked nodes
    }
    if (enabled) {
      this.input.connect(this.panner);
      this.panner.connect(destination);
    } else {
      this.input.connect(this.bypassGain);
      this.bypassGain.connect(destination);
    }
  }

  public setPosition(x: number, y: number, z: number, now: number): void {
    if (!this.panner || !this.spatialEnabled) return;
    if (this.panner.positionX) {
      this.panner.positionX.setTargetAtTime(x, now, 0.02);
      this.panner.positionY.setTargetAtTime(y, now, 0.02);
      this.panner.positionZ.setTargetAtTime(z, now, 0.02);
    } else if (typeof this.panner.setPosition === 'function') {
      this.panner.setPosition(x, y, z);
    }
  }

  public dispose(): void {
    try {
      this.input.disconnect();
      this.panner?.disconnect();
      this.bypassGain.disconnect();
    } catch {
      // Ignore cleanup errors
    }
  }
}

