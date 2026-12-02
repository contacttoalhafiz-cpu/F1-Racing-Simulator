export interface CollidableCarProxy {
  id: string;
  posX: number;
  posZ: number;
  velX: number;
  velZ: number;
  yaw: number;
  applyImpulse: (pushX: number, pushZ: number, dvx: number, dvz: number) => void;
}

export interface CarCollisionEvent {
  carA: string;
  carB: string;
  impactSpeedMs: number;
}

const AXLE_OFFSET_M = 1.42;
const CIRCLE_RADIUS_M = 1.02;
const MIN_SEPARATION_M = CIRCLE_RADIUS_M * 2;
const BROADPHASE_RADIUS_SQ = (AXLE_OFFSET_M * 2 + MIN_SEPARATION_M + 0.5) ** 2;

/**
 * 2-circle rigid-body proxy collision solver for Formula cars at 120 Hz.
 * Prevents car-to-car interpenetration and violent bouncing while supporting
 * clean side-by-side wheel-to-wheel contact.
 */
export function resolveMultiCarCollisions(cars: CollidableCarProxy[]): CarCollisionEvent[] {
  const events: CarCollisionEvent[] = [];
  const n = cars.length;
  if (n < 2) return events;

  for (let i = 0; i < n; i++) {
    const a = cars[i];
    const afx = -Math.sin(a.yaw) * AXLE_OFFSET_M;
    const afz = -Math.cos(a.yaw) * AXLE_OFFSET_M;

    for (let j = i + 1; j < n; j++) {
      const b = cars[j];
      const cdx = b.posX - a.posX;
      const cdz = b.posZ - a.posZ;
      if (cdx * cdx + cdz * cdz > BROADPHASE_RADIUS_SQ) continue;

      const bfx = -Math.sin(b.yaw) * AXLE_OFFSET_M;
      const bfz = -Math.cos(b.yaw) * AXLE_OFFSET_M;

      // Test 4 circle pairs (front/rear of A vs front/rear of B), pick deepest penetration
      let maxPen = 0;
      let bestNx = 0;
      let bestNz = 0;

      const pairs: Array<[number, number, number, number]> = [
        [a.posX + afx, a.posZ + afz, b.posX + bfx, b.posZ + bfz],
        [a.posX + afx, a.posZ + afz, b.posX - bfx, b.posZ - bfz],
        [a.posX - afx, a.posZ - afz, b.posX + bfx, b.posZ + bfz],
        [a.posX - afx, a.posZ - afz, b.posX - bfx, b.posZ - bfz],
      ];

      for (const [ax, az, bx, bz] of pairs) {
        const dx = bx - ax;
        const dz = bz - az;
        const dSq = dx * dx + dz * dz;
        if (dSq < MIN_SEPARATION_M * MIN_SEPARATION_M && dSq > 1e-8) {
          const d = Math.sqrt(dSq);
          const pen = MIN_SEPARATION_M - d;
          if (pen > maxPen) {
            maxPen = pen;
            bestNx = dx / d;
            bestNz = dz / d;
          }
        }
      }

      if (maxPen > 0.002) {
        // Gentle Baumgarte positional separation (prevents oscillation)
        const push = Math.min(0.35, maxPen * 0.48);
        const rvx = b.velX - a.velX;
        const rvz = b.velZ - a.velZ;
        const vn = rvx * bestNx + rvz * bestNz;

        let impulseMag = 0;
        if (vn < 0) {
          // Equal-mass F1 car restitution e = 0.22 (low bounce, solid contact)
          impulseMag = -(1 + 0.22) * vn * 0.5;
          events.push({ carA: a.id, carB: b.id, impactSpeedMs: -vn });
        }

        const dvx = bestNx * impulseMag;
        const dvz = bestNz * impulseMag;
        a.applyImpulse(-bestNx * push, -bestNz * push, -dvx, -dvz);
        b.applyImpulse(bestNx * push, bestNz * push, dvx, dvz);
      }
    }
  }

  return events;
}

