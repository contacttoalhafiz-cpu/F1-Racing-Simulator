export interface VehicleSpatialSnapshot {
  id: string;
  isPlayer: boolean;
  posX: number;
  posZ: number;
  velX: number;
  velZ: number;
  yaw: number;
  speedMs: number;
  trackDistance: number;
  lateralOffsetM: number;
}

export interface NearbyVehicleInfo {
  id: string;
  longDistM: number; // + ahead, - behind
  latDistM: number; // + right, - left (in ego vehicle local frame)
  closingSpeedMs: number;
  speedMs: number;
  lateralOffsetM: number;
}

export interface TrafficAwarenessResult {
  carAhead: NearbyVehicleInfo | null;
  carBehind: NearbyVehicleInfo | null;
  alongsideLeft: boolean;
  alongsideRight: boolean;
  nearestId: string | null;
  nearestDistM: number | null;
  collisionRisk: number;
  trafficSpeedCapMs: number | null;
  emergencyBrake: number;
}

/**
 * Evaluates forward, rear, and lateral traffic around an AI vehicle
 * using fast 2D local-frame projections.
 */
export class AITrafficAwareness {
  public evaluate(
    ego: VehicleSpatialSnapshot,
    others: VehicleSpatialSnapshot[],
  ): TrafficAwarenessResult {
    const fwdX = -Math.sin(ego.yaw);
    const fwdZ = -Math.cos(ego.yaw);
    const rightX = Math.cos(ego.yaw);
    const rightZ = -Math.sin(ego.yaw);

    let carAhead: NearbyVehicleInfo | null = null;
    let carBehind: NearbyVehicleInfo | null = null;
    let alongsideLeft = false;
    let alongsideRight = false;
    let nearestId: string | null = null;
    let nearestDistM: number | null = null;
    let bestNearestSq = 65 * 65;

    for (const other of others) {
      if (other.id === ego.id) continue;
      const dx = other.posX - ego.posX;
      const dz = other.posZ - ego.posZ;
      const dSq = dx * dx + dz * dz;
      if (dSq > 80 * 80) continue;

      const longDist = dx * fwdX + dz * fwdZ;
      const latDist = dx * rightX + dz * rightZ;

      if (dSq < bestNearestSq) {
        bestNearestSq = dSq;
        nearestId = other.id;
        nearestDistM = Math.sqrt(dSq);
      }

      // Check side-by-side overlap (F1 car length ~5.5m, width ~2.0m)
      if (Math.abs(longDist) < 5.6 && Math.abs(latDist) < 3.4) {
        if (latDist < 0) alongsideLeft = true;
        else alongsideRight = true;
      }

      const relVx = other.velX - ego.velX;
      const relVz = other.velZ - ego.velZ;
      const relFwd = relVx * fwdX + relVz * fwdZ;
      const closingSpeedMs = -relFwd; // positive = approaching

      // Car ahead in same or overlapping lane
      if (longDist > 1.5 && longDist < 70 && Math.abs(latDist) < 3.0) {
        if (!carAhead || longDist < carAhead.longDistM) {
          carAhead = {
            id: other.id,
            longDistM: longDist,
            latDistM: latDist,
            closingSpeedMs,
            speedMs: other.speedMs,
            lateralOffsetM: other.lateralOffsetM,
          };
        }
      }

      // Car behind approaching fast
      if (longDist < -2.0 && longDist > -35 && Math.abs(latDist) < 3.5) {
        if (!carBehind || longDist > carBehind.longDistM) {
          carBehind = {
            id: other.id,
            longDistM: longDist,
            latDistM: latDist,
            closingSpeedMs: -closingSpeedMs,
            speedMs: other.speedMs,
            lateralOffsetM: other.lateralOffsetM,
          };
        }
      }
    }

    let collisionRisk = 0;
    let trafficSpeedCapMs: number | null = null;
    let emergencyBrake = 0;

    if (carAhead) {
      const gap = Math.max(0.5, carAhead.longDistM - 5.6);
      const ttc = carAhead.closingSpeedMs > 0.5 ? gap / carAhead.closingSpeedMs : 99;
      if (Math.abs(carAhead.latDistM) < 2.2) {
        if (gap < 14 || ttc < 1.6) {
          collisionRisk = Math.min(1, Math.max(1 - gap / 14, 1 - ttc / 1.6));
        }
        if (gap < 7.5 && carAhead.closingSpeedMs > 1.5) {
          trafficSpeedCapMs = Math.max(0, carAhead.speedMs * 0.88);
          emergencyBrake = Math.min(0.85, (7.5 - gap) / 6.0);
        } else if (gap < 22 && carAhead.closingSpeedMs > 0.5) {
          trafficSpeedCapMs = carAhead.speedMs + Math.max(0, (gap - 8) * 0.45);
        }
      }
    }

    return {
      carAhead,
      carBehind,
      alongsideLeft,
      alongsideRight,
      nearestId,
      nearestDistM,
      collisionRisk,
      trafficSpeedCapMs,
      emergencyBrake,
    };
  }
}

