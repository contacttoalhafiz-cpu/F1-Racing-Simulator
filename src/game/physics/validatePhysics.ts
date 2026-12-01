import { buildTrackData } from '@/game/track/TrackBuilder';
import { TRACK_CONFIG } from '@/game/track/TrackConfig';
import { InputManager } from './InputManager';
import { TrackCollision } from './TrackCollision';
import { VehiclePhysicsEngine } from './VehiclePhysicsEngine';

export interface PhysicsValidationResult {
  passed: boolean;
  checks: Array<{ name: string; passed: boolean; detail: string }>;
}

function stepSeconds(
  engine: VehiclePhysicsEngine,
  seconds: number,
  fps: number,
  inputs: { throttle: number; brake: number; steer: number },
) {
  const steps = Math.round(seconds * fps);
  const dt = 1 / fps;
  let state = engine.stepFrame(dt, inputs);
  for (let i = 1; i < steps; i++) {
    state = engine.stepFrame(dt, inputs);
  }
  return state;
}

/**
 * Comprehensive 20-test deterministic physics & stability validation suite.
 */
export function validateVehiclePhysics(): PhysicsValidationResult {
  const trackData = buildTrackData(TRACK_CONFIG);
  const collision = new TrackCollision(trackData);
  const checks: Array<{ name: string; passed: boolean; detail: string }> = [];
  const spawnYaw = trackData.carSpawn.rotationY;
  const spawnPos = trackData.carSpawn.position;

  const makeEngine = () => new VehiclePhysicsEngine(trackData);

  // 1. Stationary stability with no inputs for 10 seconds
  {
    const e = makeEngine();
    const s = stepSeconds(e, 10, 60, { throttle: 0, brake: 0, steer: 0 });
    const dbg = e.getDebugSnapshot();
    const drift = Math.hypot(s.position[0] - spawnPos[0], s.position[2] - spawnPos[2]);
    const yawDiff = Math.abs(s.yaw - spawnYaw);
    checks.push({
      name: '1. Stationary stability (10s zero input)',
      passed: drift < 1e-4 && yawDiff < 1e-4 && s.speedKmh < 1e-3 && Math.abs(dbg.yawRate) < 1e-4,
      detail: `drift=${drift.toExponential(2)}m, yawDiff=${yawDiff.toExponential(2)}rad, speed=${s.speedKmh.toFixed(4)}km/h`,
    });
  }

  // 2. Straight-line acceleration with zero steering
  {
    const e = makeEngine();
    const s = stepSeconds(e, 4, 60, { throttle: 1, brake: 0, steer: 0 });
    const dbg = e.getDebugSnapshot();
    const yawDiff = Math.abs(s.yaw - spawnYaw);
    checks.push({
      name: '2. Straight-line acceleration (zero steering)',
      passed: s.speedKmh > 125 && yawDiff < 0.002 && Math.abs(dbg.yawRate) < 0.002,
      detail: `speed=${s.speedKmh.toFixed(1)}km/h, gear=${s.gear}, yawDiff=${yawDiff.toExponential(2)}rad`,
    });
  }

  // 3. Straight-line coasting with zero steering
  {
    const e = makeEngine();
    stepSeconds(e, 3, 60, { throttle: 1, brake: 0, steer: 0 });
    const s = stepSeconds(e, 3, 60, { throttle: 0, brake: 0, steer: 0 });
    const yawDiff = Math.abs(s.yaw - spawnYaw);
    checks.push({
      name: '3. Straight-line coasting (zero steering)',
      passed: s.speedKmh > 20 && yawDiff < 0.002,
      detail: `coastSpeed=${s.speedKmh.toFixed(1)}km/h, yawDiff=${yawDiff.toExponential(2)}rad`,
    });
  }

  // 4. Straight-line heavy braking
  {
    const e = makeEngine();
    const pre = stepSeconds(e, 4, 60, { throttle: 1, brake: 0, steer: 0 });
    let minLongG = 0;
    let s = pre;
    for (let i = 0; i < 90; i++) {
      s = e.stepFrame(1 / 60, { throttle: 0, brake: 1, steer: 0 });
      if (s.longitudinalG < minLongG) minLongG = s.longitudinalG;
    }
    const yawDiff = Math.abs(s.yaw - spawnYaw);
    checks.push({
      name: '4. Straight-line heavy braking',
      passed: s.speedKmh < pre.speedKmh * 0.4 && minLongG < -1.0 && yawDiff < 0.005,
      detail: `postBrake=${s.speedKmh.toFixed(1)}km/h, peakLongG=${minLongG.toFixed(2)}g, yawDiff=${yawDiff.toExponential(2)}`,
    });
  }

  // 5 & 6 & 7. Small left/right steering at multiple speeds & symmetry
  {
    const eL = makeEngine();
    stepSeconds(eL, 2.5, 60, { throttle: 1, brake: 0, steer: 0 });
    const sL = stepSeconds(eL, 1.0, 60, { throttle: 0.6, brake: 0, steer: 0.25 });
    const dyL = sL.yaw - spawnYaw;

    const eR = makeEngine();
    stepSeconds(eR, 2.5, 60, { throttle: 1, brake: 0, steer: 0 });
    const sR = stepSeconds(eR, 1.0, 60, { throttle: 0.6, brake: 0, steer: -0.25 });
    const dyR = sR.yaw - spawnYaw;

    checks.push({
      name: '5. Small left steering input',
      passed: dyL > 0.05 && dyL < 1.2 && Math.abs(eL.getDebugSnapshot().yawRate) < 1.5,
      detail: `yawDelta=${dyL.toFixed(3)}rad, yawRate=${eL.getDebugSnapshot().yawRate.toFixed(3)}rad/s`,
    });
    checks.push({
      name: '6. Small right steering input',
      passed: dyR < -0.05 && dyR > -1.2 && Math.abs(eR.getDebugSnapshot().yawRate) < 1.5,
      detail: `yawDelta=${dyR.toFixed(3)}rad, yawRate=${eR.getDebugSnapshot().yawRate.toFixed(3)}rad/s`,
    });
    const symErr = Math.abs(dyL + dyR);
    checks.push({
      name: '7. Left/right handling symmetry',
      passed: symErr < 0.015,
      detail: `|dyL + dyR|=${symErr.toFixed(4)}rad (dyL=${dyL.toFixed(3)}, dyR=${dyR.toFixed(3)})`,
    });
  }

  // 8. Steering release and recovery
  {
    const e = makeEngine();
    stepSeconds(e, 2.5, 60, { throttle: 1, brake: 0, steer: 0 });
    stepSeconds(e, 0.7, 60, { throttle: 0.6, brake: 0, steer: 0.35 });
    const peakYawRate = Math.abs(e.getDebugSnapshot().yawRate);
    stepSeconds(e, 0.6, 60, { throttle: 0.5, brake: 0, steer: 0 });
    const recoveredYawRate = Math.abs(e.getDebugSnapshot().yawRate);
    checks.push({
      name: '8. Steering release and yaw recovery',
      passed: peakYawRate > 0.1 && recoveredYawRate < 0.03,
      detail: `peakYawRate=${peakYawRate.toFixed(3)} -> recovered=${recoveredYawRate.toFixed(4)}rad/s`,
    });
  }

  // 9. Sustained cornering stability (1.5s steady turn on straight)
  {
    const e = makeEngine();
    stepSeconds(e, 2.5, 60, { throttle: 1, brake: 0, steer: 0 });
    const s = stepSeconds(e, 1.5, 60, { throttle: 0.65, brake: 0, steer: 0.22 });
    const yawRate = Math.abs(e.getDebugSnapshot().yawRate);
    checks.push({
      name: '9. Sustained cornering stability (1.5s)',
      passed: yawRate < 1.6 && s.speedKmh > 40 && Math.abs(s.lateralG) > 0.2,
      detail: `speed=${s.speedKmh.toFixed(1)}km/h, yawRate=${yawRate.toFixed(3)}rad/s, latG=${s.lateralG.toFixed(2)}g`,
    });
  }

  // 10. Low-speed steering stability
  {
    const e = makeEngine();
    stepSeconds(e, 1.0, 60, { throttle: 0.4, brake: 0, steer: 0 });
    const s = stepSeconds(e, 1.5, 60, { throttle: 0.35, brake: 0, steer: 0.9 });
    const yawRate = Math.abs(e.getDebugSnapshot().yawRate);
    checks.push({
      name: '10. Low-speed steering stability',
      passed: yawRate < 2.0 && s.speedKmh > 10 && Number.isFinite(s.yaw),
      detail: `speed=${s.speedKmh.toFixed(1)}km/h, yawRate=${yawRate.toFixed(3)}rad/s`,
    });
  }

  // 11. High-speed steering stability (200+ km/h tap does not spin)
  {
    const e = makeEngine();
    const pre = stepSeconds(e, 6.5, 60, { throttle: 1, brake: 0, steer: 0 });
    stepSeconds(e, 0.3, 60, { throttle: 1, brake: 0, steer: 0.3 });
    const post = stepSeconds(e, 1.0, 60, { throttle: 1, brake: 0, steer: 0 });
    const yawRate = Math.abs(e.getDebugSnapshot().yawRate);
    checks.push({
      name: '11. High-speed steering stability (~200+ km/h)',
      passed: pre.speedKmh > 175 && yawRate < 0.05 && post.speedKmh > 160,
      detail: `pre=${pre.speedKmh.toFixed(1)}km/h, post=${post.speedKmh.toFixed(1)}km/h, yawRate=${yawRate.toFixed(4)}`,
    });
  }

  // 12. Combined braking and steering
  {
    const e = makeEngine();
    stepSeconds(e, 3.0, 60, { throttle: 1, brake: 0, steer: 0 });
    const s = stepSeconds(e, 1.0, 60, { throttle: 0, brake: 0.85, steer: 0.35 });
    const yawRate = Math.abs(e.getDebugSnapshot().yawRate);
    checks.push({
      name: '12. Combined braking and steering stability',
      passed: yawRate < 1.8 && Number.isFinite(s.speedKmh),
      detail: `speed=${s.speedKmh.toFixed(1)}km/h, yawRate=${yawRate.toFixed(3)}rad/s`,
    });
  }

  // 13. Combined acceleration and steering
  {
    const e = makeEngine();
    stepSeconds(e, 2.0, 60, { throttle: 1, brake: 0, steer: 0 });
    const s = stepSeconds(e, 1.5, 60, { throttle: 0.9, brake: 0, steer: 0.3 });
    const yawRate = Math.abs(e.getDebugSnapshot().yawRate);
    checks.push({
      name: '13. Combined acceleration and steering stability',
      passed: yawRate < 1.6 && s.speedKmh > 60,
      detail: `speed=${s.speedKmh.toFixed(1)}km/h, yawRate=${yawRate.toFixed(3)}rad/s`,
    });
  }

  // 14. Controlled oversteer (TC off) and recovery
  {
    const e = makeEngine();
    e.setAssists(true, false);
    stepSeconds(e, 1.8, 60, { throttle: 1, brake: 0, steer: 0 });
    stepSeconds(e, 0.7, 60, { throttle: 1, brake: 0, steer: 0.75 });
    const oversteerYaw = Math.abs(e.getDebugSnapshot().yawRate);
    stepSeconds(e, 0.6, 60, { throttle: 0.2, brake: 0, steer: 0 });
    const recoveredYaw = Math.abs(e.getDebugSnapshot().yawRate);
    checks.push({
      name: '14. Controlled oversteer (TC off) & recovery',
      passed: oversteerYaw > 0.25 && recoveredYaw < 0.05,
      detail: `peakYaw=${oversteerYaw.toFixed(3)} -> recovered=${recoveredYaw.toFixed(4)}rad/s`,
    });
  }

  // 15. Barrier collision recovery
  {
    const e = makeEngine();
    stepSeconds(e, 2.0, 60, { throttle: 1, brake: 0, steer: 0 });
    const s = stepSeconds(e, 3.0, 60, { throttle: 0.7, brake: 0, steer: 0.8 });
    const barrierCheck = collision.resolveBarrierCollision(s.position[0], s.position[2]);
    checks.push({
      name: '15. Barrier collision containment & recovery',
      passed: !barrierCheck.collided && Number.isFinite(s.position[0]) && Number.isFinite(s.speedKmh),
      detail: `pos=[${s.position[0].toFixed(1)}, ${s.position[2].toFixed(1)}], speed=${s.speedKmh.toFixed(1)}km/h`,
    });
  }

  // 16. Frame-rate independence at 30, 60, and 120 FPS
  {
    const runAtFps = (fps: number) => {
      const e = makeEngine();
      return stepSeconds(e, 3.0, fps, { throttle: 1, brake: 0, steer: 0.15 });
    };
    const s30 = runAtFps(30);
    const s60 = runAtFps(60);
    const s120 = runAtFps(120);
    const speedSpread =
      Math.max(s30.speedKmh, s60.speedKmh, s120.speedKmh) -
      Math.min(s30.speedKmh, s60.speedKmh, s120.speedKmh);
    const yawSpread =
      Math.max(s30.yaw, s60.yaw, s120.yaw) - Math.min(s30.yaw, s60.yaw, s120.yaw);
    checks.push({
      name: '16. Frame-rate independence (30/60/120 FPS)',
      passed: speedSpread < 1.5 && yawSpread < 0.02,
      detail: `speeds=[${s30.speedKmh.toFixed(1)}, ${s60.speedKmh.toFixed(1)}, ${s120.speedKmh.toFixed(1)}]km/h, yawSpread=${yawSpread.toFixed(4)}`,
    });
  }

  // 17. InputManager dead-zone & neutral state
  {
    const im = new InputManager();
    const sampled = im.sample(1 / 60);
    checks.push({
      name: '17. InputManager neutral & dead-zone safety',
      passed: sampled.throttle === 0 && sampled.brake === 0 && sampled.steer === 0,
      detail: `throttle=${sampled.throttle}, brake=${sampled.brake}, steer=${sampled.steer}`,
    });
  }

  // 18. Numerical stability & finite-value checks
  {
    const e = makeEngine();
    const s = stepSeconds(e, 5.0, 60, { throttle: 1, brake: 0, steer: 0.5 });
    const allFinite =
      Number.isFinite(s.speedKmh) &&
      Number.isFinite(s.yaw) &&
      Number.isFinite(s.rpm) &&
      Object.values(s.wheels).every(
        (w) =>
          Number.isFinite(w.normalLoadN) &&
          Number.isFinite(w.lateralForceN) &&
          Number.isFinite(w.longitudinalForceN),
      );
    checks.push({
      name: '18. Numerical stability (no NaN/Infinity)',
      passed: allFinite,
      detail: `allFinite=${allFinite}, rpm=${Math.round(s.rpm)}`,
    });
  }

  // 19. Vehicle reset behaviour
  {
    const e = makeEngine();
    stepSeconds(e, 3.0, 60, { throttle: 1, brake: 0, steer: 0.4 });
    e.resetToGrid();
    const s = e.stepFrame(1 / 60, { throttle: 0, brake: 0, steer: 0 });
    const dist = Math.hypot(s.position[0] - spawnPos[0], s.position[2] - spawnPos[2]);
    checks.push({
      name: '19. Safe vehicle reset to starting grid',
      passed: dist < 1e-3 && s.speedKmh < 1e-3 && s.gear === 1,
      detail: `dist=${dist.toFixed(4)}m, speed=${s.speedKmh.toFixed(4)}km/h, gear=${s.gear}`,
    });
  }

  // 20. Surface friction differentiation
  {
    const asphaltSurf = collision.sampleWheelSurface(spawnPos[0], spawnPos[2]);
    const gravelTrap = TRACK_CONFIG.gravelTraps[0];
    const gravelSurf = collision.sampleWheelSurface(gravelTrap.position[0], gravelTrap.position[2]);
    const grassSurf = collision.sampleWheelSurface(0, 0);
    checks.push({
      name: '20. Surface friction differentiation (asphalt > grass > gravel)',
      passed:
        asphaltSurf.surface === 'asphalt' &&
        gravelSurf.surface === 'gravel' &&
        grassSurf.surface === 'grass' &&
        asphaltSurf.frictionMultiplier > grassSurf.frictionMultiplier &&
        grassSurf.frictionMultiplier > gravelSurf.frictionMultiplier,
      detail: `asphalt=${asphaltSurf.frictionMultiplier}, grass=${grassSurf.frictionMultiplier}, gravel=${gravelSurf.frictionMultiplier}`,
    });
  }

  return {
    passed: checks.every((c) => c.passed),
    checks,
  };
}
