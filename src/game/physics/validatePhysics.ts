import * as THREE from 'three';
import { buildTrackData } from '@/game/track/TrackBuilder';
import { TRACK_CONFIG } from '@/game/track/TrackConfig';
import { TrackCollision } from './TrackCollision';
import { VehiclePhysicsEngine } from './VehiclePhysicsEngine';

export interface PhysicsValidationResult {
  passed: boolean;
  checks: Array<{ name: string; passed: boolean; detail: string }>;
}

/**
 * Runs deterministic headless simulation checks on VehiclePhysicsEngine & TrackCollision:
 * straight-line acceleration, heavy braking, cornering, surface detection,
 * barrier containment, and grid reset.
 */
export function validateVehiclePhysics(): PhysicsValidationResult {
  const trackData = buildTrackData(TRACK_CONFIG);
  const engine = new VehiclePhysicsEngine(trackData);
  const collision = new TrackCollision(trackData);
  const checks: Array<{ name: string; passed: boolean; detail: string }> = [];

  // 1. Straight-line acceleration (4 seconds full throttle)
  let state = engine.stepFrame(1 / 60, { throttle: 1, brake: 0, steer: 0 });
  for (let i = 0; i < 240; i++) {
    state = engine.stepFrame(1 / 60, { throttle: 1, brake: 0, steer: 0 });
  }
  const accelSpeed = state.speedKmh;
  checks.push({
    name: 'Straight-line acceleration & auto upshift',
    passed: accelSpeed > 125 && state.gear >= 3 && state.downforceN > 1500,
    detail: `4s speed=${accelSpeed.toFixed(1)} km/h, gear=${state.gear}, downforce=${Math.round(state.downforceN)}N`,
  });

  // 2. Heavy braking (1.5 seconds full brake, sample peak deceleration during stop)
  let minLongG = 0;
  for (let i = 0; i < 90; i++) {
    state = engine.stepFrame(1 / 60, { throttle: 0, brake: 1, steer: 0 });
    if (state.longitudinalG < minLongG) minLongG = state.longitudinalG;
  }
  checks.push({
    name: 'Heavy braking deceleration & longitudinal weight transfer',
    passed: state.speedKmh < accelSpeed * 0.35 && minLongG < -1.0,
    detail: `after brake speed=${state.speedKmh.toFixed(1)} km/h, peakLongG=${minLongG.toFixed(2)}g`,
  });

  // 3. Cornering response (left steer at ~100 km/h)
  engine.resetToGrid();
  for (let i = 0; i < 90; i++) {
    state = engine.stepFrame(1 / 60, { throttle: 1, brake: 0, steer: 0 });
  }
  const yawBeforeTurn = state.yaw;
  for (let i = 0; i < 60; i++) {
    state = engine.stepFrame(1 / 60, { throttle: 0.7, brake: 0, steer: 0.8 });
  }
  const yawDelta = state.yaw - yawBeforeTurn;
  checks.push({
    name: 'Cornering yaw & lateral G response',
    passed: yawDelta > 0.15 && Math.abs(state.lateralG) > 0.3,
    detail: `yawDelta=${yawDelta.toFixed(3)} rad, latG=${state.lateralG.toFixed(2)}g`,
  });

  // 4. Surface detection (asphalt, gravel trap, grass)
  const startPos = trackData.carSpawn.position;
  const asphaltSurf = collision.sampleWheelSurface(startPos[0], startPos[2]);
  const gravelTrap = TRACK_CONFIG.gravelTraps[0];
  const gravelSurf = collision.sampleWheelSurface(gravelTrap.position[0], gravelTrap.position[2]);
  const grassSurf = collision.sampleWheelSurface(0, 0);
  checks.push({
    name: 'Surface friction differentiation (asphalt > grass > gravel)',
    passed:
      asphaltSurf.surface === 'asphalt' &&
      gravelSurf.surface === 'gravel' &&
      grassSurf.surface === 'grass' &&
      asphaltSurf.frictionMultiplier > grassSurf.frictionMultiplier &&
      grassSurf.frictionMultiplier > gravelSurf.frictionMultiplier,
    detail: `asphalt=${asphaltSurf.frictionMultiplier}, grass=${grassSurf.frictionMultiplier}, gravel=${gravelSurf.frictionMultiplier}`,
  });

  // 5. Barrier collision containment
  const barrierTest = collision.resolveBarrierCollision(
    trackData.startFinishLine.position.x,
    trackData.startFinishLine.position.z + 25,
  );
  checks.push({
    name: 'Barrier collision detection outside track bounds',
    passed: barrierTest.collided && Number.isFinite(barrierTest.pushZ),
    detail: `collided=${barrierTest.collided}, pushZ=${barrierTest.pushZ.toFixed(2)}m`,
  });

  // 6. Vehicle reset
  engine.resetToGrid();
  const resetState = engine.stepFrame(1 / 60, { throttle: 0, brake: 0, steer: 0 });
  const distFromSpawn = new THREE.Vector2(
    resetState.position[0] - startPos[0],
    resetState.position[2] - startPos[2],
  ).length();
  checks.push({
    name: 'Safe vehicle reset to starting grid',
    passed: distFromSpawn < 0.01 && resetState.speedKmh < 0.1 && resetState.gear === 1,
    detail: `dist=${distFromSpawn.toFixed(4)}m, speed=${resetState.speedKmh.toFixed(2)} km/h`,
  });

  return {
    passed: checks.every((c) => c.passed),
    checks,
  };
}

