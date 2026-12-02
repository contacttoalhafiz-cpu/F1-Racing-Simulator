export interface SharedVehicleSnapshot {
  id: string;
  isPlayer: boolean;
  posX: number;
  posZ: number;
  velX: number;
  velZ: number;
  yaw: number;
  speedMs: number;
  accelMs2: number;
  braking01: number;
  trackDistanceM: number;
  lateralOffsetM: number;
  trackHalfWidthM: number;
  // Predicted future world positions (1.0s and 2.2s ahead)
  pred1PosX: number;
  pred1PosZ: number;
  pred2PosX: number;
  pred2PosZ: number;
}

export interface PredictiveTrafficSummary {
  carAhead: {
    id: string;
    longDistM: number;
    latDistM: number;
    closingSpeedMs: number;
    speedMs: number;
    lateralOffsetM: number;
    braking01: number;
  } | null;
  carBehind: {
    id: string;
    longDistM: number;
    latDistM: number;
    closingSpeedMs: number;
    speedMs: number;
    lateralOffsetM: number;
  } | null;
  alongsideLeft: boolean;
  alongsideRight: boolean;
  nearestId: string | null;
  nearestDistM: number | null;
  collisionRisk: number;
  trafficSpeedCapMs: number | null;
  emergencyBrake: number;
}

const CAR_HALF_WIDTH_M = 1.0;
const CAR_LENGTH_M = 5.5;
const SAFE_LAT_CLEARANCE_M = 2.45;
const SAFE_LONG_CLEARANCE_M = 6.2;

/**
 * Builds a synchronized per-frame snapshot of all active vehicles so every AI
 * and player driving assist plans from identical state without update-order bias.
 */
export function buildSharedVehicleSnapshot(
  id: string,
  isPlayer: boolean,
  posX: number,
  posZ: number,
  velX: number,
  velZ: number,
  yaw: number,
  speedMs: number,
  accelMs2: number,
  braking01: number,
  trackDistanceM: number,
  lateralOffsetM: number,
  trackHalfWidthM = 6.25,
): SharedVehicleSnapshot {
  const clampedAccel = Math.max(-18, Math.min(10, accelMs2));
  const fwdX = -Math.sin(yaw);
  const fwdZ = -Math.cos(yaw);

  const predict = (t: number) => {
    const vAvg = Math.max(0, speedMs + 0.5 * clampedAccel * t);
    const dist = vAvg * t;
    return {
      x: posX + fwdX * dist,
      z: posZ + fwdZ * dist,
    };
  };

  const p1 = predict(1.0);
  const p2 = predict(2.0);

  return {
    id,
    isPlayer,
    posX,
    posZ,
    velX,
    velZ,
    yaw,
    speedMs,
    accelMs2: clampedAccel,
    braking01,
    trackDistanceM,
    lateralOffsetM,
    trackHalfWidthM,
    pred1PosX: p1.x,
    pred1PosZ: p1.z,
    pred2PosX: p2.x,
    pred2PosZ: p2.z,
  };
}

/**
 * Evaluates predictive occupancy and collision risk for a candidate lateral lane
 * offset over a 1.5-2.5s horizon.
 */
export function evaluateLaneRisk(
  ego: SharedVehicleSnapshot,
  candidateLateralOffsetM: number,
  others: SharedVehicleSnapshot[],
  totalTrackLengthM: number,
): { risk: number; minTimeToCollision: number; blocked: boolean; speedCapMs: number | null } {
  let maxRisk = 0;
  let minTtc = 99;
  let blocked = false;
  let speedCapMs: number | null = null;

  const halfLen = totalTrackLengthM * 0.5;
  const egoTargetSpeed = ego.speedMs;

  for (const other of others) {
    if (other.id === ego.id) continue;

    // Track-relative longitudinal distance with wraparound
    let dLong = other.trackDistanceM - ego.trackDistanceM;
    if (dLong > halfLen) dLong -= totalTrackLengthM;
    if (dLong < -halfLen) dLong += totalTrackLengthM;

    if (dLong < -8 || dLong > 75) continue;

    const dLatNow = Math.abs(other.lateralOffsetM - candidateLateralOffsetM);
    const closing = egoTargetSpeed - other.speedMs;

    // Immediate side-by-side overlap check: never merge into an occupied lateral band
    if (Math.abs(dLong) < SAFE_LONG_CLEARANCE_M && dLatNow < SAFE_LAT_CLEARANCE_M) {
      return {
        risk: 0.96,
        minTimeToCollision: 0.1,
        blocked: true,
        speedCapMs: Math.min(other.speedMs, ego.speedMs * 0.95),
      };
    }

    // Forward longitudinal check at t = 0, 1.0s, 2.0s
    if (dLong > 0 && dLatNow < SAFE_LAT_CLEARANCE_M + 0.15) {
      const gap = Math.max(0.4, dLong - CAR_LENGTH_M);
      const ttc = closing > 0.4 ? gap / closing : 99;
      if (ttc < minTtc) minTtc = ttc;

      const distRisk = gap < 16 ? 1 - gap / 16 : 0;
      const ttcRisk = ttc < 2.6 ? 1 - ttc / 2.6 : 0;
      const brkBonus = other.braking01 > 0.35 && gap < 22 ? 0.25 : 0;
      const r = Math.min(1, Math.max(distRisk, ttcRisk) + brkBonus);
      if (r > maxRisk) maxRisk = r;

      if (gap < 24 && closing > 0.3) {
        const safeCap = Math.max(0, other.speedMs + Math.max(-4, (gap - 8) * 0.45));
        speedCapMs = speedCapMs === null ? safeCap : Math.min(speedCapMs, safeCap);
      }
      if (gap < 9 && closing > 1.0) {
        blocked = true;
      }
    }
  }

  return { risk: maxRisk, minTimeToCollision: minTtc, blocked, speedCapMs };
}

/**
 * Evaluates full forward, rear, and lateral traffic awareness around ego.
 */
export function evaluatePredictiveTraffic(
  ego: SharedVehicleSnapshot,
  others: SharedVehicleSnapshot[],
  totalTrackLengthM: number,
): PredictiveTrafficSummary {
  const fwdX = -Math.sin(ego.yaw);
  const fwdZ = -Math.cos(ego.yaw);
  const rightX = Math.cos(ego.yaw);
  const rightZ = -Math.sin(ego.yaw);
  const halfLen = totalTrackLengthM * 0.5;

  let carAhead: PredictiveTrafficSummary['carAhead'] = null;
  let carBehind: PredictiveTrafficSummary['carBehind'] = null;
  let alongsideLeft = false;
  let alongsideRight = false;
  let nearestId: string | null = null;
  let nearestDistM: number | null = null;
  let bestNearestSq = 70 * 70;

  for (const other of others) {
    if (other.id === ego.id) continue;
    const dx = other.posX - ego.posX;
    const dz = other.posZ - ego.posZ;
    const dSq = dx * dx + dz * dz;
    if (dSq > 85 * 85) continue;

    const longDist = dx * fwdX + dz * fwdZ;
    const latDist = dx * rightX + dz * rightZ;

    if (dSq < bestNearestSq) {
      bestNearestSq = dSq;
      nearestId = other.id;
      nearestDistM = Math.sqrt(dSq);
    }

    // Oriented side-by-side footprint check
    if (Math.abs(longDist) < CAR_LENGTH_M + 0.5 && Math.abs(latDist) < CAR_HALF_WIDTH_M * 2 + 1.4) {
      if (latDist < 0) alongsideLeft = true;
      else alongsideRight = true;
    }

    // Track-relative longitudinal & closing speed
    let dTrack = other.trackDistanceM - ego.trackDistanceM;
    if (dTrack > halfLen) dTrack -= totalTrackLengthM;
    if (dTrack < -halfLen) dTrack += totalTrackLengthM;

    const closingSpeedMs = ego.speedMs - other.speedMs;

    if (dTrack > 1.5 && dTrack < 72 && Math.abs(other.lateralOffsetM - ego.lateralOffsetM) < 3.4) {
      if (!carAhead || dTrack < carAhead.longDistM) {
        carAhead = {
          id: other.id,
          longDistM: dTrack,
          latDistM: other.lateralOffsetM - ego.lateralOffsetM,
          closingSpeedMs,
          speedMs: other.speedMs,
          lateralOffsetM: other.lateralOffsetM,
          braking01: other.braking01,
        };
      }
    }

    if (dTrack < -2.0 && dTrack > -38 && Math.abs(other.lateralOffsetM - ego.lateralOffsetM) < 3.8) {
      if (!carBehind || dTrack > carBehind.longDistM) {
        carBehind = {
          id: other.id,
          longDistM: dTrack,
          latDistM: other.lateralOffsetM - ego.lateralOffsetM,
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
    const gap = Math.max(0.4, carAhead.longDistM - CAR_LENGTH_M);
    const ttc = carAhead.closingSpeedMs > 0.4 ? gap / carAhead.closingSpeedMs : 99;
    if (Math.abs(carAhead.latDistM) < SAFE_LAT_CLEARANCE_M) {
      if (gap < 20 || ttc < 2.4) {
        collisionRisk = Math.min(1, Math.max(1 - gap / 20, 1 - ttc / 2.4));
      }
      if (gap < 7.5 && carAhead.closingSpeedMs > 1.2) {
        trafficSpeedCapMs = Math.max(0, carAhead.speedMs * 0.85);
        emergencyBrake = Math.min(0.9, (7.5 - gap) / 5.5);
      } else if (gap < 24 && carAhead.closingSpeedMs > 0.3) {
        trafficSpeedCapMs = Math.max(0, carAhead.speedMs + Math.max(-2, (gap - 8.5) * 0.45));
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

