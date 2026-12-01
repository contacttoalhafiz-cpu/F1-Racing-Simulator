import * as THREE from 'three';
import type { BuiltTrackData } from '@/game/track/TrackBuilder';
import { TRACK_CONFIG } from '@/game/track/TrackConfig';
import type { PhysicsSurfaceType } from './types';

export interface SurfaceProperties {
  surface: PhysicsSurfaceType;
  frictionMultiplier: number;
  rollingResistanceMultiplier: number;
  groundHeight: number;
}

export interface BarrierCollisionResult {
  collided: boolean;
  pushX: number;
  pushZ: number;
  normalX: number;
  normalZ: number;
}

const SURFACE_PHYSICS: Record<
  PhysicsSurfaceType,
  { friction: number; rolling: number; height: number }
> = {
  asphalt: { friction: 1.0, rolling: 1.0, height: 0.16 },
  'pit-lane': { friction: 0.96, rolling: 1.05, height: 0.12 },
  kerb: { friction: 0.9, rolling: 1.35, height: 0.195 },
  grass: { friction: 0.52, rolling: 4.5, height: 0.04 },
  gravel: { friction: 0.4, rolling: 8.5, height: 0.03 },
};

/**
 * Spatial query & collision helper for Apex Valley Circuit:
 * resolves per-wheel surface type, kerb bumps, pit-lane, gravel traps,
 * and safety barrier boundary collisions.
 */
export class TrackCollision {
  private trackData: BuiltTrackData;
  private pitSamples: THREE.Vector3[];

  constructor(trackData: BuiltTrackData) {
    this.trackData = trackData;
    this.pitSamples = trackData.pitLaneCurve.getPoints(90);
  }

  public sampleWheelSurface(worldX: number, worldZ: number): SurfaceProperties {
    // 1. Check main circuit asphalt / kerb
    const nearest = this.trackData.getNearestCentrelinePoint(
      new THREE.Vector3(worldX, 0, worldZ),
    );
    const halfW = this.trackData.getTrackWidthAtDistance(nearest.distance) / 2;
    const absLat = Math.abs(nearest.lateralOffset);

    if (absLat <= halfW) {
      return {
        surface: 'asphalt',
        frictionMultiplier: SURFACE_PHYSICS.asphalt.friction,
        rollingResistanceMultiplier: SURFACE_PHYSICS.asphalt.rolling,
        groundHeight: SURFACE_PHYSICS.asphalt.height,
      };
    }

    if (absLat <= halfW + TRACK_CONFIG.kerbWidth) {
      const t = (nearest.distance / this.trackData.totalLength) % 1;
      const inKerbZone = TRACK_CONFIG.kerbZones.some((z) => {
        if (t < z.startT || t > z.endT) return false;
        if (z.side === 'both') return true;
        return z.side === 'left' ? nearest.lateralOffset < 0 : nearest.lateralOffset > 0;
      });

      if (inKerbZone) {
        // Subtle periodic kerb ripple along track distance
        const ripple = Math.sin((nearest.distance / TRACK_CONFIG.kerbLengthStep) * Math.PI * 2) * 0.008;
        return {
          surface: 'kerb',
          frictionMultiplier: SURFACE_PHYSICS.kerb.friction,
          rollingResistanceMultiplier: SURFACE_PHYSICS.kerb.rolling,
          groundHeight: SURFACE_PHYSICS.kerb.height + Math.max(0, ripple),
        };
      }
    }

    // 2. Check pit lane ribbon
    if (worldZ > 260 && worldZ < 316 && Math.abs(worldX) < 375) {
      const halfPitW = TRACK_CONFIG.pitLane.width / 2;
      for (let i = 0; i < this.pitSamples.length; i++) {
        const p = this.pitSamples[i];
        const dx = worldX - p.x;
        const dz = worldZ - p.z;
        if (dx * dx + dz * dz <= halfPitW * halfPitW) {
          return {
            surface: 'pit-lane',
            frictionMultiplier: SURFACE_PHYSICS['pit-lane'].friction,
            rollingResistanceMultiplier: SURFACE_PHYSICS['pit-lane'].rolling,
            groundHeight: SURFACE_PHYSICS['pit-lane'].height,
          };
        }
      }
    }

    // 3. Check gravel traps (oriented boxes)
    for (const trap of TRACK_CONFIG.gravelTraps) {
      const dx = worldX - trap.position[0];
      const dz = worldZ - trap.position[2];
      const cosR = Math.cos(-trap.rotationY);
      const sinR = Math.sin(-trap.rotationY);
      const localX = dx * cosR - dz * sinR;
      const localZ = dx * sinR + dz * cosR;
      if (Math.abs(localX) <= trap.size[0] / 2 && Math.abs(localZ) <= trap.size[1] / 2) {
        return {
          surface: 'gravel',
          frictionMultiplier: SURFACE_PHYSICS.gravel.friction,
          rollingResistanceMultiplier: SURFACE_PHYSICS.gravel.rolling,
          groundHeight: SURFACE_PHYSICS.gravel.height,
        };
      }
    }

    // 4. Default grass runoff
    return {
      surface: 'grass',
      frictionMultiplier: SURFACE_PHYSICS.grass.friction,
      rollingResistanceMultiplier: SURFACE_PHYSICS.grass.rolling,
      groundHeight: SURFACE_PHYSICS.grass.height,
    };
  }

  /**
   * Checks and resolves collisions against outer/inner track safety barriers
   * and the pit-lane wall/paddock boundary.
   */
  public resolveBarrierCollision(worldX: number, worldZ: number): BarrierCollisionResult {
    const carRadius = 1.05;

    // Pit wall separating main straight (z ~ 318) and pit lane (z ~ 286)
    const wallZ = TRACK_CONFIG.pitLane.mainStraightZ - TRACK_CONFIG.mainStraightWidth / 2 - 4.5;
    if (Math.abs(worldX) < 250 && Math.abs(worldZ - wallZ) < 0.35 + carRadius) {
      const sign = worldZ >= wallZ ? 1 : -1;
      const pen = 0.35 + carRadius - Math.abs(worldZ - wallZ) + 0.005;
      return {
        collided: true,
        pushX: 0,
        pushZ: sign * pen,
        normalX: 0,
        normalZ: sign,
      };
    }

    // Paddock building boundary (z = 265)
    if (Math.abs(worldX) < 195 && worldZ < 265 + carRadius && worldZ > 240) {
      return {
        collided: true,
        pushX: 0,
        pushZ: 265 + carRadius - worldZ + 0.005,
        normalX: 0,
        normalZ: 1,
      };
    }

    const nearest = this.trackData.getNearestCentrelinePoint(
      new THREE.Vector3(worldX, 0, worldZ),
    );
    const halfW = this.trackData.getTrackWidthAtDistance(nearest.distance) / 2;
    const maxLat = halfW + TRACK_CONFIG.barrierOffset - carRadius;

    // Allow pit-lane opening on inner main straight
    const inPitOpening = worldZ < 312 && worldZ > 264 && Math.abs(worldX) < 370;
    if (!inPitOpening && Math.abs(nearest.lateralOffset) > maxLat) {
      const norm = this.trackData.getNormalAtDistance(nearest.distance);
      const sign = Math.sign(nearest.lateralOffset);
      const penetration = Math.abs(nearest.lateralOffset) - maxLat + 0.005;
      return {
        collided: true,
        pushX: -norm.x * sign * penetration,
        pushZ: -norm.z * sign * penetration,
        normalX: -norm.x * sign,
        normalZ: -norm.z * sign,
      };
    }

    return { collided: false, pushX: 0, pushZ: 0, normalX: 0, normalZ: 0 };
  }
}

