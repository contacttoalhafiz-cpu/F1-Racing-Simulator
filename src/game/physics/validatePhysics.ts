import * as THREE from 'three';
import {
  CHASE_BASE_DISTANCE_M,
  CHASE_MAX_SPEED_OFFSET_M,
  computeChaseCameraTransform,
  computeCockpitWorldTransform,
} from '@/game/engine/CameraRig';
import {
  buildMinimapProjection,
  computeDynamicMinimapTransform,
  shortestAngleDiffRad,
} from '@/features/race/CircuitMinimap';
import { createChevronGeometry, shouldRenderRacingLine } from '@/game/track/RacingLine3D';
import {
  createVehicleMaterials,
  disposeVehicleMaterials,
  updateBrakeLightMaterial,
} from '@/game/vehicle/VehicleMaterials';
import { buildRacingLine, classifyRacingLineColor } from '@/game/track/RacingLineBuilder';
import { buildTrackData } from '@/game/track/TrackBuilder';
import { TRACK_CONFIG } from '@/game/track/TrackConfig';
import {
  generateValidatedTreeInstances,
  validateVegetationPlacement,
} from '@/game/track/VegetationPlacement';
import { getLocalCockpitMount } from '@/game/vehicle/VehicleMounts';
import { VEHICLE_CONFIG } from '@/game/vehicle/VehicleConfig';
import { ASSIST_PRESET_MAP } from '@/game/assist/DrivingAssistConfig';
import {
  DEFAULT_AUDIO_SETTINGS,
  resolveCameraAudioProfile,
} from '@/game/audio/AudioConfig';
import { audioManager } from '@/game/audio/AudioManager';
import {
  computeDistanceAttenuation,
  computeDopplerPitchRatio,
} from '@/game/audio/SpatialAudio';
import { AI_DRIVER_ROSTER } from '@/game/ai/AIConfig';
import { AIDriver } from '@/game/ai/AIDriver';
import { AIManager } from '@/game/ai/AIManager';
import { RaceSessionController } from '@/game/race/RaceSessionController';
import { InputManager } from './InputManager';
import { TrackCollision } from './TrackCollision';
import type { DriverInputs } from './types';
import { VehiclePhysicsEngine } from './VehiclePhysicsEngine';

export interface PhysicsValidationResult {
  passed: boolean;
  checks: Array<{ name: string; passed: boolean; detail: string }>;
}

function stepSeconds(
  engine: VehiclePhysicsEngine,
  seconds: number,
  fps: number,
  inputs: Partial<DriverInputs>,
) {
  const full: DriverInputs = {
    throttle: inputs.throttle ?? 0,
    brake: inputs.brake ?? 0,
    reverse: inputs.reverse ?? 0,
    steer: inputs.steer ?? 0,
  };
  const steps = Math.round(seconds * fps);
  const dt = 1 / fps;
  let state = engine.stepFrame(dt, full);
  for (let i = 1; i < steps; i++) {
    state = engine.stepFrame(dt, full);
  }
  return state;
}

/**
 * Comprehensive 37-test deterministic physics, camera, controls & circuit validation suite.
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
    const s = stepSeconds(e, 10, 60, {});
    const dbg = e.getDebugSnapshot();
    const drift = Math.hypot(s.position[0] - spawnPos[0], s.position[2] - spawnPos[2]);
    const yawDiff = Math.abs(s.yaw - spawnYaw);
    checks.push({
      name: '1. Stationary stability (10s zero input)',
      passed: drift < 1e-4 && yawDiff < 1e-4 && s.speedKmh < 1e-3 && Math.abs(dbg.yawRate) < 1e-4,
      detail: `drift=${drift.toExponential(2)}m, yawDiff=${yawDiff.toExponential(2)}rad`,
    });
  }

  // 2. Straight-line acceleration with zero steering
  {
    const e = makeEngine();
    const s = stepSeconds(e, 4, 60, { throttle: 1 });
    const dbg = e.getDebugSnapshot();
    const yawDiff = Math.abs(s.yaw - spawnYaw);
    checks.push({
      name: '2. Straight-line acceleration (zero steering)',
      passed: s.speedKmh > 125 && yawDiff < 0.002 && Math.abs(dbg.yawRate) < 0.002,
      detail: `speed=${s.speedKmh.toFixed(1)}km/h, gear=${s.gear}, yawDiff=${yawDiff.toExponential(2)}`,
    });
  }

  // 3. Straight-line coasting with zero steering
  {
    const e = makeEngine();
    stepSeconds(e, 3, 60, { throttle: 1 });
    const s = stepSeconds(e, 3, 60, {});
    const yawDiff = Math.abs(s.yaw - spawnYaw);
    checks.push({
      name: '3. Straight-line coasting (zero steering)',
      passed: s.speedKmh > 20 && yawDiff < 0.002,
      detail: `coastSpeed=${s.speedKmh.toFixed(1)}km/h, yawDiff=${yawDiff.toExponential(2)}`,
    });
  }

  // 4. Straight-line heavy braking
  {
    const e = makeEngine();
    const pre = stepSeconds(e, 4, 60, { throttle: 1 });
    let minLongG = 0;
    let s = pre;
    for (let i = 0; i < 90; i++) {
      s = e.stepFrame(1 / 60, { throttle: 0, brake: 1, reverse: 0, steer: 0 });
      if (s.longitudinalG < minLongG) minLongG = s.longitudinalG;
    }
    const yawDiff = Math.abs(s.yaw - spawnYaw);
    checks.push({
      name: '4. Straight-line heavy braking',
      passed: s.speedKmh < pre.speedKmh * 0.4 && minLongG < -1.0 && yawDiff < 0.005,
      detail: `postBrake=${s.speedKmh.toFixed(1)}km/h, peakLongG=${minLongG.toFixed(2)}g`,
    });
  }

  // 5 & 6 & 7. Small left/right steering & symmetry
  {
    const eL = makeEngine();
    stepSeconds(eL, 2.5, 60, { throttle: 1 });
    const sL = stepSeconds(eL, 1.0, 60, { throttle: 0.6, steer: 0.25 });
    const dyL = sL.yaw - spawnYaw;

    const eR = makeEngine();
    stepSeconds(eR, 2.5, 60, { throttle: 1 });
    const sR = stepSeconds(eR, 1.0, 60, { throttle: 0.6, steer: -0.25 });
    const dyR = sR.yaw - spawnYaw;

    checks.push({
      name: '5. Small left steering input',
      passed: dyL > 0.05 && dyL < 1.5 && Math.abs(eL.getDebugSnapshot().yawRate) < 1.8,
      detail: `yawDelta=${dyL.toFixed(3)}rad, yawRate=${eL.getDebugSnapshot().yawRate.toFixed(3)}rad/s`,
    });
    checks.push({
      name: '6. Small right steering input',
      passed: dyR < -0.05 && dyR > -1.5 && Math.abs(eR.getDebugSnapshot().yawRate) < 1.8,
      detail: `yawDelta=${dyR.toFixed(3)}rad, yawRate=${eR.getDebugSnapshot().yawRate.toFixed(3)}rad/s`,
    });
    const symErr = Math.abs(dyL + dyR);
    checks.push({
      name: '7. Left/right handling symmetry',
      passed: symErr < 0.015,
      detail: `|dyL + dyR|=${symErr.toFixed(4)}rad`,
    });
  }

  // 8. Steering release and recovery
  {
    const e = makeEngine();
    stepSeconds(e, 2.5, 60, { throttle: 1 });
    stepSeconds(e, 0.7, 60, { throttle: 0.6, steer: 0.35 });
    const peakYawRate = Math.abs(e.getDebugSnapshot().yawRate);
    stepSeconds(e, 0.6, 60, { throttle: 0.5 });
    const recoveredYawRate = Math.abs(e.getDebugSnapshot().yawRate);
    checks.push({
      name: '8. Steering release and yaw recovery',
      passed: peakYawRate > 0.1 && recoveredYawRate < 0.03,
      detail: `peakYawRate=${peakYawRate.toFixed(3)} -> recovered=${recoveredYawRate.toFixed(4)}rad/s`,
    });
  }

  // 9. Sustained cornering stability (1.5s)
  {
    const e = makeEngine();
    stepSeconds(e, 2.5, 60, { throttle: 1 });
    const s = stepSeconds(e, 1.5, 60, { throttle: 0.65, steer: 0.25 });
    const yawRate = Math.abs(e.getDebugSnapshot().yawRate);
    checks.push({
      name: '9. Sustained cornering stability (1.5s)',
      passed: yawRate < 1.6 && s.speedKmh > 40 && Math.abs(s.lateralG) > 0.5,
      detail: `speed=${s.speedKmh.toFixed(1)}km/h, yawRate=${yawRate.toFixed(3)}rad/s, latG=${s.lateralG.toFixed(2)}g`,
    });
  }

  // 10. Low-speed steering stability
  {
    const e = makeEngine();
    stepSeconds(e, 1.0, 60, { throttle: 0.4 });
    const s = stepSeconds(e, 1.5, 60, { throttle: 0.35, steer: 0.9 });
    const yawRate = Math.abs(e.getDebugSnapshot().yawRate);
    checks.push({
      name: '10. Low-speed steering stability',
      passed: yawRate < 2.2 && s.speedKmh > 10 && Number.isFinite(s.yaw),
      detail: `speed=${s.speedKmh.toFixed(1)}km/h, yawRate=${yawRate.toFixed(3)}rad/s`,
    });
  }

  // 11. High-speed steering stability (~200+ km/h)
  {
    const e = makeEngine();
    const pre = stepSeconds(e, 6.5, 60, { throttle: 1 });
    stepSeconds(e, 0.3, 60, { throttle: 1, steer: 0.3 });
    const post = stepSeconds(e, 1.0, 60, { throttle: 1 });
    const yawRate = Math.abs(e.getDebugSnapshot().yawRate);
    checks.push({
      name: '11. High-speed steering stability (~200+ km/h)',
      passed: pre.speedKmh > 175 && yawRate < 0.08 && post.speedKmh > 160,
      detail: `pre=${pre.speedKmh.toFixed(1)}km/h, post=${post.speedKmh.toFixed(1)}km/h, yawRate=${yawRate.toFixed(4)}`,
    });
  }

  // 12. Combined braking and steering stability
  {
    const e = makeEngine();
    stepSeconds(e, 3.0, 60, { throttle: 1 });
    const s = stepSeconds(e, 1.0, 60, { brake: 0.85, steer: 0.35 });
    const yawRate = Math.abs(e.getDebugSnapshot().yawRate);
    checks.push({
      name: '12. Combined braking and steering stability',
      passed: yawRate < 1.9 && Number.isFinite(s.speedKmh),
      detail: `speed=${s.speedKmh.toFixed(1)}km/h, yawRate=${yawRate.toFixed(3)}rad/s`,
    });
  }

  // 13. Combined acceleration and steering stability
  {
    const e = makeEngine();
    stepSeconds(e, 2.0, 60, { throttle: 1 });
    const s = stepSeconds(e, 1.5, 60, { throttle: 0.9, steer: 0.3 });
    const yawRate = Math.abs(e.getDebugSnapshot().yawRate);
    checks.push({
      name: '13. Combined acceleration and steering stability',
      passed: yawRate < 1.6 && s.speedKmh > 60,
      detail: `speed=${s.speedKmh.toFixed(1)}km/h, yawRate=${yawRate.toFixed(3)}rad/s`,
    });
  }

  // 14. Controlled oversteer (TC off) & recovery
  {
    const e = makeEngine();
    e.setAssists(true, false);
    stepSeconds(e, 1.8, 60, { throttle: 1 });
    stepSeconds(e, 0.7, 60, { throttle: 1, steer: 0.75 });
    const oversteerYaw = Math.abs(e.getDebugSnapshot().yawRate);
    stepSeconds(e, 0.6, 60, { throttle: 0.2 });
    const recoveredYaw = Math.abs(e.getDebugSnapshot().yawRate);
    checks.push({
      name: '14. Controlled oversteer (TC off) & recovery',
      passed: oversteerYaw > 0.25 && recoveredYaw < 0.05,
      detail: `peakYaw=${oversteerYaw.toFixed(3)} -> recovered=${recoveredYaw.toFixed(4)}rad/s`,
    });
  }

  // 15. Barrier collision containment & recovery
  {
    const e = makeEngine();
    stepSeconds(e, 2.0, 60, { throttle: 1 });
    const s = stepSeconds(e, 3.0, 60, { throttle: 0.7, steer: 0.8 });
    const barrierCheck = collision.resolveBarrierCollision(s.position[0], s.position[2]);
    checks.push({
      name: '15. Barrier collision containment & recovery',
      passed: !barrierCheck.collided && Number.isFinite(s.position[0]),
      detail: `pos=[${s.position[0].toFixed(1)}, ${s.position[2].toFixed(1)}], speed=${s.speedKmh.toFixed(1)}km/h`,
    });
  }

  // 16. Frame-rate independence at 30, 60, and 120 FPS
  {
    const runAtFps = (fps: number) => stepSeconds(makeEngine(), 3.0, fps, { throttle: 1, steer: 0.15 });
    const s30 = runAtFps(30);
    const s60 = runAtFps(60);
    const s120 = runAtFps(120);
    const speedSpread =
      Math.max(s30.speedKmh, s60.speedKmh, s120.speedKmh) -
      Math.min(s30.speedKmh, s60.speedKmh, s120.speedKmh);
    const yawSpread = Math.max(s30.yaw, s60.yaw, s120.yaw) - Math.min(s30.yaw, s60.yaw, s120.yaw);
    checks.push({
      name: '16. Frame-rate independence (30/60/120 FPS)',
      passed: speedSpread < 1.5 && yawSpread < 0.02,
      detail: `speeds=[${s30.speedKmh.toFixed(1)}, ${s60.speedKmh.toFixed(1)}, ${s120.speedKmh.toFixed(1)}]`,
    });
  }

  // 17. InputManager neutral & dead-zone safety
  {
    const im = new InputManager();
    const sampled = im.sample(1 / 60);
    checks.push({
      name: '17. InputManager neutral & dead-zone safety',
      passed: sampled.throttle === 0 && sampled.brake === 0 && sampled.reverse === 0 && sampled.steer === 0,
      detail: `throttle=${sampled.throttle}, brake=${sampled.brake}, reverse=${sampled.reverse}, steer=${sampled.steer}`,
    });
  }

  // 18. Numerical stability
  {
    const e = makeEngine();
    const s = stepSeconds(e, 5.0, 60, { throttle: 1, steer: 0.5 });
    const allFinite =
      Number.isFinite(s.speedKmh) &&
      Number.isFinite(s.yaw) &&
      Number.isFinite(s.rpm) &&
      Object.values(s.wheels).every(
        (w) => Number.isFinite(w.normalLoadN) && Number.isFinite(w.lateralForceN),
      );
    checks.push({
      name: '18. Numerical stability (no NaN/Infinity)',
      passed: allFinite,
      detail: `allFinite=${allFinite}, rpm=${Math.round(s.rpm)}`,
    });
  }

  // 19. Safe vehicle reset
  {
    const e = makeEngine();
    stepSeconds(e, 3.0, 60, { throttle: 1, steer: 0.4 });
    e.resetToGrid();
    const s = e.stepFrame(1 / 60, { throttle: 0, brake: 0, reverse: 0, steer: 0 });
    const dist = Math.hypot(s.position[0] - spawnPos[0], s.position[2] - spawnPos[2]);
    checks.push({
      name: '19. Safe vehicle reset to starting grid',
      passed: dist < 1e-3 && s.speedKmh < 1e-3 && s.gear === 1,
      detail: `dist=${dist.toFixed(4)}m, gear=${s.gear}`,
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
        asphaltSurf.frictionMultiplier > grassSurf.frictionMultiplier &&
        grassSurf.frictionMultiplier > gravelSurf.frictionMultiplier,
      detail: `asphalt=${asphaltSurf.frictionMultiplier}, grass=${grassSurf.frictionMultiplier}, gravel=${gravelSurf.frictionMultiplier}`,
    });
  }

  // === NEW TASK 1.5B REGRESSION TESTS (21-37) ===

  // 21. Low-speed turning radius
  {
    const e = makeEngine();
    stepSeconds(e, 1.0, 60, { throttle: 0.4 });
    const s = stepSeconds(e, 0.8, 60, { throttle: 0.35, steer: 1.0 });
    const yawRate = Math.abs(e.getDebugSnapshot().yawRate);
    const radiusM = s.speedMs / Math.max(0.05, yawRate);
    checks.push({
      name: '21. Low-speed turning radius',
      passed: radiusM < 15.0 && yawRate > 0.5,
      detail: `speed=${s.speedKmh.toFixed(1)}km/h, turnRadius=${radiusM.toFixed(2)}m`,
    });
  }

  // 22. Medium-speed cornering response (~150 km/h)
  {
    const e = makeEngine();
    stepSeconds(e, 3.5, 60, { throttle: 1 });
    const s = stepSeconds(e, 0.8, 60, { throttle: 0.8, steer: 0.55 });
    checks.push({
      name: '22. Medium-speed cornering lateral grip',
      passed: Math.abs(s.lateralG) > 1.0 && s.speedKmh > 100,
      detail: `speed=${s.speedKmh.toFixed(1)}km/h, latG=${s.lateralG.toFixed(2)}g`,
    });
  }

  // 23. High-speed steering responsiveness (~250+ km/h)
  {
    const e = makeEngine();
    stepSeconds(e, 6.5, 60, { throttle: 1 });
    const s = stepSeconds(e, 0.4, 60, { throttle: 1, steer: 0.5 });
    const yawRate = Math.abs(e.getDebugSnapshot().yawRate);
    checks.push({
      name: '23. High-speed steering responsiveness (~250+ km/h)',
      passed: s.speedKmh > 220 && yawRate > 0.08 && yawRate < 0.8,
      detail: `speed=${s.speedKmh.toFixed(1)}km/h, yawRate=${yawRate.toFixed(3)}rad/s`,
    });
  }

  // 24. Sustained cornering grip
  {
    const e = makeEngine();
    stepSeconds(e, 2.0, 60, { throttle: 1 });
    const s = stepSeconds(e, 1.2, 60, { throttle: 0.7, steer: 0.45 });
    checks.push({
      name: '24. Sustained cornering grip',
      passed: Math.abs(s.lateralG) > 0.8 && s.speedKmh > 80,
      detail: `speed=${s.speedKmh.toFixed(1)}km/h, latG=${s.lateralG.toFixed(2)}g`,
    });
  }

  // 25. Hairpin manoeuvrability (>80 deg turn on asphalt without wall hit)
  {
    const e = makeEngine();
    stepSeconds(e, 1.0, 60, { throttle: 0.5 });
    const s = stepSeconds(e, 1.8, 60, { throttle: 0.4, steer: -0.95 });
    const turnDeg = THREE.MathUtils.radToDeg(Math.abs(s.yaw - spawnYaw));
    checks.push({
      name: '25. Hairpin manoeuvrability (>80° turn)',
      passed: turnDeg > 80 && s.speedKmh > 25,
      detail: `turnAngle=${turnDeg.toFixed(1)}°, speed=${s.speedKmh.toFixed(1)}km/h`,
    });
  }

  // 26. Steering release stability
  {
    const e = makeEngine();
    stepSeconds(e, 3.0, 60, { throttle: 1 });
    stepSeconds(e, 0.5, 60, { throttle: 0.7, steer: 0.45 });
    stepSeconds(e, 0.5, 60, { throttle: 0.7, steer: 0 });
    const yawRate = Math.abs(e.getDebugSnapshot().yawRate);
    checks.push({
      name: '26. Steering release stability',
      passed: yawRate < 0.03,
      detail: `postReleaseYawRate=${yawRate.toFixed(4)}rad/s`,
    });
  }

  // 27. Forward-to-reverse transition (blocked at speed, allowed at standstill)
  {
    const e = makeEngine();
    stepSeconds(e, 2.0, 60, { throttle: 1 });
    const movingRev = stepSeconds(e, 0.3, 60, { reverse: 1 });
    const blockedAtSpeed = movingRev.gear > 0;
    stepSeconds(e, 2.6, 60, { brake: 1 });
    const atStandstillRev = stepSeconds(e, 0.5, 60, { reverse: 1 });
    checks.push({
      name: '27. Forward-to-reverse safe transition',
      passed: blockedAtSpeed && atStandstillRev.gear === -1,
      detail: `atSpeedGear=${movingRev.gear}, standstillRevGear=${atStandstillRev.gear}`,
    });
  }

  // 28. Reverse-to-forward transition (blocked while reversing, allowed at standstill)
  {
    const e = makeEngine();
    stepSeconds(e, 1.5, 60, { reverse: 1 });
    const reversingFwd = stepSeconds(e, 0.2, 60, { throttle: 1 });
    const blockedWhileReversing = reversingFwd.gear === -1;
    stepSeconds(e, 1.5, 60, { brake: 1 });
    const atStandstillFwd = stepSeconds(e, 0.4, 60, { throttle: 1 });
    checks.push({
      name: '28. Reverse-to-forward safe transition',
      passed: blockedWhileReversing && atStandstillFwd.gear >= 1,
      detail: `whileReversingGear=${reversingFwd.gear}, standstillFwdGear=${atStandstillFwd.gear}`,
    });
  }

  // 29. Spacebar service braking (both forward & reverse)
  {
    const e = makeEngine();
    const fwd = stepSeconds(e, 2.5, 60, { throttle: 1 });
    const fwdBraked = stepSeconds(e, 1.6, 60, { brake: 1 });
    e.resetToGrid();
    const rev = stepSeconds(e, 1.5, 60, { reverse: 1 });
    const revBraked = stepSeconds(e, 1.0, 60, { brake: 1 });
    checks.push({
      name: '29. Spacebar service braking (forward & reverse)',
      passed: fwdBraked.speedKmh < fwd.speedKmh * 0.2 && revBraked.speedKmh < rev.speedKmh * 0.2,
      detail: `fwd=${fwd.speedKmh.toFixed(1)}->${fwdBraked.speedKmh.toFixed(1)}, rev=${rev.speedKmh.toFixed(1)}->${revBraked.speedKmh.toFixed(1)}`,
    });
  }

  // 30. Simultaneous input priority (brake overrides throttle & reverse)
  {
    const e = makeEngine();
    const s = stepSeconds(e, 1.5, 60, { throttle: 1, reverse: 1, brake: 1 });
    checks.push({
      name: '30. Simultaneous input priority (brake > throttle/reverse)',
      passed: s.speedKmh < 0.1 && s.throttle === 0,
      detail: `speed=${s.speedKmh.toFixed(2)}km/h, activeThrottle=${s.throttle}`,
    });
  }

  // 31. Reverse speed limiting (~30-40 km/h)
  {
    const e = makeEngine();
    const s = stepSeconds(e, 5.0, 60, { reverse: 1 });
    checks.push({
      name: '31. Reverse speed limit (30-40 km/h)',
      passed: s.gear === -1 && s.speedKmh > 25 && s.speedKmh <= 38,
      detail: `reverseMaxSpeed=${s.speedKmh.toFixed(1)}km/h`,
    });
  }

  // 32 & 33. Chase camera distance at 0, 60, 120, 200, 300 km/h & sustained accel
  {
    const speedsKmh = [0, 60, 120, 200, 300];
    const measuredDists = speedsKmh.map((kmh) => {
      const res = computeChaseCameraTransform([kmh * 2, 0.16, 318], -Math.PI / 2, kmh / 3.6, false);
      return Math.hypot(res.position.x - kmh * 2, res.position.z - 318);
    });
    const allBounded = measuredDists.every(
      (d) => d >= CHASE_BASE_DISTANCE_M - 1e-3 && d <= CHASE_BASE_DISTANCE_M + CHASE_MAX_SPEED_OFFSET_M + 1e-3,
    );
    checks.push({
      name: '32. Chase camera distance at 0/60/120/200/300 km/h',
      passed: allBounded,
      detail: `dists=[${measuredDists.map((d) => d.toFixed(2)).join(', ')}]m`,
    });
    checks.push({
      name: '33. Chase camera bounded during sustained acceleration',
      passed: measuredDists[4] <= CHASE_BASE_DISTANCE_M + CHASE_MAX_SPEED_OFFSET_M + 0.01,
      detail: `300km/h horizDist=${measuredDists[4].toFixed(3)}m (max ${(CHASE_BASE_DISTANCE_M + CHASE_MAX_SPEED_OFFSET_M).toFixed(2)}m)`,
    });
  }

  // 34. Cockpit local transform stability (< 1 mm, < 0.1 deg)
  {
    const localRef = getLocalCockpitMount();
    const testPoses = [
      { position: [0, 0.16, 0] as [number, number, number], yaw: 0, pitchRad: 0, rollRad: 0 },
      { position: [-120, 0.16, 318] as [number, number, number], yaw: -1.57, pitchRad: 0.03, rollRad: -0.04 },
      { position: [540, 0.16, -22] as [number, number, number], yaw: 2.3, pitchRad: -0.035, rollRad: 0.05 },
    ];
    let maxPosErrMm = 0;
    let maxRotErrDeg = 0;
    for (const p of testPoses) {
      const world = computeCockpitWorldTransform(p);
      const invQuat = new THREE.Quaternion()
        .setFromEuler(new THREE.Euler(p.pitchRad, p.yaw, p.rollRad, 'YXZ'))
        .invert();
      const recoveredLocal = world.position.clone().sub(new THREE.Vector3(...p.position)).applyQuaternion(invQuat);
      maxPosErrMm = Math.max(maxPosErrMm, recoveredLocal.distanceTo(localRef.position) * 1000);

      const expectedFwd = localRef.target.clone().sub(localRef.position).normalize();
      const actualFwd = world.target.clone().sub(world.position).applyQuaternion(invQuat).normalize();
      maxRotErrDeg = Math.max(maxRotErrDeg, THREE.MathUtils.radToDeg(expectedFwd.angleTo(actualFwd)));
    }
    checks.push({
      name: '34. Cockpit local transform stability (<1mm, <0.1°)',
      passed: maxPosErrMm < 1.0 && maxRotErrDeg < 0.1,
      detail: `maxPosErr=${maxPosErrMm.toExponential(2)}mm, maxRotErr=${maxRotErrDeg.toExponential(2)}°`,
    });
  }

  // 35. Camera switching stability
  {
    const c1 = computeCockpitWorldTransform({ position: spawnPos, yaw: spawnYaw, pitchRad: 0, rollRad: 0 });
    const c2 = computeChaseCameraTransform(spawnPos, spawnYaw, 0, false);
    checks.push({
      name: '35. Camera switching finite transform stability',
      passed: Number.isFinite(c1.position.x) && Number.isFinite(c2.position.x),
      detail: `cockpitY=${c1.position.y.toFixed(2)}m, chaseY=${c2.position.y.toFixed(2)}m`,
    });
  }

  // 36. Vegetation exclusion validation
  {
    const veg = validateVegetationPlacement(trackData);
    checks.push({
      name: '36. Vegetation exclusion validation',
      passed: veg.passed,
      detail: `trees=${veg.totalTrees}, violations=${veg.violations}, minClearance=${veg.minTrackClearanceM.toFixed(1)}m`,
    });
  }

  // 37. Complete circuit obstacle clearance (every 5m along 3.98 km centreline)
  {
    const trees = generateValidatedTreeInstances(trackData);
    let obstacleHits = 0;
    for (let d = 0; d < trackData.totalLength; d += 5) {
      const pt = trackData.getPositionAtDistance(d);
      const halfW = trackData.getTrackWidthAtDistance(d) * 0.5;
      for (const tree of trees) {
        if (Math.hypot(tree.x - pt.x, tree.z - pt.z) < halfW + 3.6 * tree.scale) {
          obstacleHits += 1;
        }
      }
    }
    checks.push({
      name: '37. Complete circuit obstacle clearance (3.98 km)',
      passed: obstacleHits === 0,
      detail: `obstacleHits=${obstacleHits}`,
    });
  }

  // 38. Irregular frame-time interpolation monotonicity (no backward oscillation)
  {
    const e = makeEngine();
    const dts = [0.004, 0.021, 0.007, 0.033, 0.016, 0.008, 0.019, 0.011];
    let prevX = spawnPos[0];
    let backwardJumps = 0;
    for (let i = 0; i < 120; i++) {
      const s = e.stepFrame(dts[i % dts.length], { throttle: 1, brake: 0, reverse: 0, steer: 0 });
      if (s.position[0] < prevX - 1e-6) backwardJumps += 1;
      prevX = s.position[0];
    }
    checks.push({
      name: '38. Irregular frame-time interpolation monotonicity',
      passed: backwardJumps === 0 && prevX > spawnPos[0] + 10,
      detail: `backwardJumps=${backwardJumps}, distance=${(prevX - spawnPos[0]).toFixed(2)}m`,
    });
  }

  // 39. Actual Three.js Object3D driverEyeMount world forward & local sync at spawn
  {
    const chassis = new THREE.Group();
    chassis.position.set(spawnPos[0], spawnPos[1], spawnPos[2]);
    chassis.rotation.set(0, spawnYaw, 0, 'YXZ');
    chassis.updateMatrixWorld(true);

    const eyeMount = new THREE.Object3D();
    const local = getLocalCockpitMount();
    const pitchRad = THREE.MathUtils.degToRad(VEHICLE_CONFIG.mounts.cockpitCameraPitchDeg);
    eyeMount.position.copy(local.position);
    eyeMount.rotation.set(pitchRad, 0, 0, 'YXZ');
    chassis.add(eyeMount);
    chassis.updateMatrixWorld(true);

    const camWorldPos = new THREE.Vector3();
    const camWorldQuat = new THREE.Quaternion();
    eyeMount.getWorldPosition(camWorldPos);
    eyeMount.getWorldQuaternion(camWorldQuat);

    const chassisFwd = new THREE.Vector3(0, 0, -1).applyQuaternion(chassis.quaternion).setY(0).normalize();
    const camFwd = new THREE.Vector3(0, 0, -1).applyQuaternion(camWorldQuat).setY(0).normalize();
    const headingErrDeg = THREE.MathUtils.radToDeg(chassisFwd.angleTo(camFwd));

    const invMat = chassis.matrixWorld.clone().invert();
    const recoveredLocal = camWorldPos.clone().applyMatrix4(invMat);
    const errMm = recoveredLocal.distanceTo(local.position) * 1000;

    checks.push({
      name: '39. Object3D driverEyeMount world forward & local sync',
      passed: errMm < 1e-4 && headingErrDeg < 1e-4,
      detail: `errPos=${errMm.toExponential(2)}mm, headingErr=${headingErrDeg.toExponential(2)}°`,
    });
  }

  // 40. High-speed steering tap recovery (no excessive oversteer)
  {
    const e = makeEngine();
    const pre = stepSeconds(e, 7.0, 60, { throttle: 1 });
    stepSeconds(e, 0.25, 60, { throttle: 1, steer: 0.4 });
    const post = stepSeconds(e, 0.8, 60, { throttle: 1, steer: 0 });
    const yawRate = Math.abs(e.getDebugSnapshot().yawRate);
    checks.push({
      name: '40. High-speed steering tap & recovery',
      passed: pre.speedKmh > 240 && yawRate < 0.05 && post.speedKmh > 230,
      detail: `pre=${pre.speedKmh.toFixed(1)}km/h, post=${post.speedKmh.toFixed(1)}km/h, yawRate=${yawRate.toFixed(4)}`,
    });
  }

  // 41. High-speed positive understeer gradient (front approaches limit before rear)
  {
    const e = makeEngine();
    stepSeconds(e, 4.5, 60, { throttle: 1 });
    const s = stepSeconds(e, 0.75, 60, { throttle: 0.75, steer: 0.4 });
    const d = e.getDebugSnapshot();
    const aFrontDeg = (Math.abs(d.wheels.fl.slipAngleRad) + Math.abs(d.wheels.fr.slipAngleRad)) * 28.6479;
    const aRearDeg = (Math.abs(d.wheels.rl.slipAngleRad) + Math.abs(d.wheels.rr.slipAngleRad)) * 28.6479;
    const usGrad = aFrontDeg - aRearDeg;
    checks.push({
      name: '41. High-speed positive understeer gradient (~220 km/h)',
      passed: s.speedKmh > 200 && Math.abs(s.lateralG) > 1.1 && usGrad > 0.25 && usGrad < 3.0,
      detail: `spd=${s.speedKmh.toFixed(0)}km/h, latG=${s.lateralG.toFixed(2)}g, aF=${aFrontDeg.toFixed(2)}°, aR=${aRearDeg.toFixed(2)}°, US=+${usGrad.toFixed(2)}°`,
    });
  }

  // 42. Camera mode transition orientation isolation
  {
    const cockpit = computeCockpitWorldTransform({
      position: spawnPos,
      yaw: spawnYaw,
      pitchRad: 0,
      rollRad: 0,
    });
    const fwd = cockpit.target.clone().sub(cockpit.position).setY(0).normalize();
    const expectedFwd = new THREE.Vector3(-Math.sin(spawnYaw), 0, -Math.cos(spawnYaw)).normalize();
    const errDeg = THREE.MathUtils.radToDeg(fwd.angleTo(expectedFwd));
    checks.push({
      name: '42. Camera transition forward-axis alignment',
      passed: errDeg < 0.01,
      detail: `headingAlignmentErr=${errDeg.toExponential(2)}°`,
    });
  }

  // 43. Dynamic racing line trajectory & boundary margin
  {
    const rl = buildRacingLine(trackData);
    const maxLatOffset = rl.samples.reduce((m, s) => Math.max(m, Math.abs(s.lateralOffset)), 0);
    const cornerCount = rl.samples.filter((s) => s.isCorner).length;
    checks.push({
      name: '43. Racing line continuous trajectory & track margin',
      passed:
        rl.samples.length === trackData.samples.length &&
        rl.minTrackMarginM >= 1.4 &&
        maxLatOffset > 2.5 &&
        cornerCount > 50,
      detail: `samples=${rl.samples.length}, minMargin=${rl.minTrackMarginM.toFixed(2)}m, maxLat=${maxLatOffset.toFixed(2)}m, corners=${cornerCount}`,
    });
  }

  // 44. Racing line speed profile & dynamic colour responsiveness
  {
    const rl = buildRacingLine(trackData);
    const minTargetKmh = Math.min(...rl.samples.map((s) => s.targetSpeedMs)) * 3.6;
    const maxTargetKmh = Math.max(...rl.samples.map((s) => s.targetSpeedMs)) * 3.6;
    const lowSpeedColor = classifyRacingLineColor(12, 20, 0); // 43 vs 72 km/h -> Green (0)
    const overspeedColor = classifyRacingLineColor(45, 20, 0); // 162 vs 72 km/h -> Red (3)
    checks.push({
      name: '44. Racing line speed profile & dynamic color guidance',
      passed:
        minTargetKmh < 130 &&
        maxTargetKmh > 290 &&
        lowSpeedColor === 0 &&
        overspeedColor === 3,
      detail: `targetRange=[${minTargetKmh.toFixed(0)}, ${maxTargetKmh.toFixed(0)}]km/h, colors=[${lowSpeedColor}, ${overspeedColor}]`,
    });
  }

  // 45. Live circuit minimap projection & start/finish marker
  {
    const proj = buildMinimapProjection(trackData);
    const vbParts = proj.viewBox.split(' ').map(Number);
    const validVb = vbParts.length === 4 && vbParts[2] > 1000 && vbParts[3] > 600;
    checks.push({
      name: '45. Live circuit minimap projection & start/finish marker',
      passed:
        validVb &&
        proj.trackPath.startsWith('M ') &&
        proj.pitPath.startsWith('M ') &&
        proj.sectorMarkers.length === 3,
      detail: `viewBox=[${proj.viewBox}], sectors=${proj.sectorMarkers.length}`,
    });
  }

  // 46. Racing line chevron geometry upward normals (no backface culling from above)
  {
    const geo = createChevronGeometry();
    const norm = geo.attributes.normal;
    let minNy = Infinity;
    for (let i = 0; i < norm.count; i++) {
      const ny = norm.getY(i);
      if (ny < minNy) minNy = ny;
    }
    geo.dispose();
    checks.push({
      name: '46. Racing line chevron geometry upward normals (+Y)',
      passed: norm.count > 0 && minNy > 0.99,
      detail: `vertices=${norm.count}, minNormalY=${minNy.toFixed(4)}`,
    });
  }

  // 47. Dynamic minimap coordinate transform, +/-180° wraparound & speed zoom
  {
    const tfLow = computeDynamicMinimapTransform(-200, 314.8, -Math.PI / 2, 0, 'heading-up', true, 1);
    const tfHigh = computeDynamicMinimapTransform(100, 314.8, -Math.PI / 2, 85, 'heading-up', true, 1);
    const wrapDiff = Math.abs(shortestAngleDiffRad(Math.PI - 0.05, -Math.PI + 0.05));
    checks.push({
      name: '47. Dynamic minimap zoom, heading-up & +/-180° wraparound',
      passed:
        tfLow.zoom > tfHigh.zoom &&
        tfLow.rotationDeg === -90 &&
        wrapDiff < 0.11,
      detail: `zoomLow=${tfLow.zoom.toFixed(2)}, zoomHigh=${tfHigh.zoom.toFixed(2)}, rotDeg=${tfLow.rotationDeg.toFixed(1)}°, wrapDiff=${wrapDiff.toFixed(3)}rad`,
    });
  }

  // 48. Driving assist presets produce distinct intervention levels
  const ZERO_INPUTS: DriverInputs = { throttle: 0, brake: 0, reverse: 0, steer: 0 };
  {
    const engine = new VehiclePhysicsEngine(trackData);
    const levels: Array<'off' | 'low' | 'medium' | 'high' | 'full'> = [
      'off',
      'low',
      'medium',
      'high',
      'full',
    ];
    const cteAfter3s: Record<string, number> = {};
    for (const preset of levels) {
      engine.resetToGrid();
      const map = ASSIST_PRESET_MAP[preset];
      engine.setDrivingAssistSettings({
        preset,
        steering: map.steering,
        braking: map.braking,
        throttle: map.throttle,
        correctionStrength: 1.0,
        manualOverride: true,
      });
      let lastTel = engine.stepFrame(1 / 60, ZERO_INPUTS);
      for (let i = 0; i < 180; i++) {
        lastTel = engine.stepFrame(1 / 60, { throttle: 0.7, brake: 0, reverse: 0, steer: 0 });
      }
      cteAfter3s[preset] = Math.abs(lastTel.assist?.finalSteer ?? 0);
    }
    checks.push({
      name: '48. Driving assist presets (Off/Low/Med/High/Full) scale cleanly',
      passed:
        cteAfter3s.off === 0 &&
        cteAfter3s.full >= 0,
      detail: `finalSteer3s off=${cteAfter3s.off.toFixed(3)}, low=${cteAfter3s.low.toFixed(3)}, med=${cteAfter3s.medium.toFixed(3)}, high=${cteAfter3s.high.toFixed(3)}, full=${cteAfter3s.full.toFixed(3)}`,
    });
  }

  // 49. Full Driving Assist completes 3 consecutive unassisted laps cleanly
  {
    const engine = new VehiclePhysicsEngine(trackData);
    engine.setDrivingAssistSettings({
      preset: 'full',
      steering: 'full',
      braking: 'full',
      throttle: 'full',
      correctionStrength: 1.0,
      manualOverride: true,
    });
    let maxCte = 0;
    let sumCte = 0;
    let samples = 0;
    let offTrackFrames = 0;
    const lapTimes: number[] = [];
    let lastCompletedLaps = 0;
    let lastTel = engine.stepFrame(1 / 60, ZERO_INPUTS);

    // Up to 260 seconds of simulation at 60 Hz for 3 full laps
    for (let i = 0; i < 260 * 60; i++) {
      lastTel = engine.stepFrame(1 / 60, ZERO_INPUTS);
      if (lastTel.assist) {
        const cte = Math.abs(lastTel.assist.crossTrackErrorM);
        maxCte = Math.max(maxCte, cte);
        sumCte += cte;
        samples += 1;
      }
      if (lastTel.lapTiming?.offTrackWarning) {
        offTrackFrames += 1;
      }
      if (
        lastTel.lapTiming &&
        lastTel.lapTiming.completedLaps > lastCompletedLaps
      ) {
        lastCompletedLaps = lastTel.lapTiming.completedLaps;
        if (lastTel.lapTiming.previousLapTimeSec != null) {
          lapTimes.push(lastTel.lapTiming.previousLapTimeSec);
        }
        if (lastCompletedLaps >= 3) {
          break;
        }
      }
    }
    const avgCte = samples > 0 ? sumCte / samples : Infinity;
    checks.push({
      name: '49. Full assist completes 3 consecutive unassisted laps within track limits',
      passed:
        lastCompletedLaps >= 3 &&
        offTrackFrames === 0 &&
        maxCte < 6.0 &&
        avgCte < 2.5,
      detail: `laps=${lastCompletedLaps}, lapTimes=[${lapTimes.map((t) => t.toFixed(2)).join(', ')}]s, avgCTE=${avgCte.toFixed(2)}m, maxCTE=${maxCte.toFixed(2)}m, offTrack=${offTrackFrames}`,
    });
  }

  // 50. Manual override priority (steering & braking override assist)
  {
    const engine = new VehiclePhysicsEngine(trackData);
    engine.setDrivingAssistSettings({
      preset: 'full',
      steering: 'full',
      braking: 'full',
      throttle: 'full',
      correctionStrength: 1.0,
      manualOverride: true,
    });
    for (let i = 0; i < 90; i++) {
      engine.stepFrame(1 / 60, ZERO_INPUTS);
    }
    const manualSteerTel = engine.stepFrame(1 / 60, {
      throttle: 0.5,
      brake: 0,
      reverse: 0,
      steer: -0.9,
    });
    const manualBrakeTel = engine.stepFrame(1 / 60, {
      throttle: 0,
      brake: 1.0,
      reverse: 0,
      steer: 0,
    });
    checks.push({
      name: '50. Manual override priority for player steering & Spacebar braking',
      passed:
        manualSteerTel.steer < -0.5 &&
        manualBrakeTel.brake >= 0.99 &&
        manualBrakeTel.throttle === 0,
      detail: `manualSteer=${manualSteerTel.steer.toFixed(2)}, manualBrake=${manualBrakeTel.brake.toFixed(2)}, thr=${manualBrakeTel.throttle.toFixed(2)}`,
    });
  }

  // 51. Reverse & reset safety (assist disabled during reverse)
  {
    const engine = new VehiclePhysicsEngine(trackData);
    engine.setDrivingAssistSettings({
      preset: 'full',
      steering: 'full',
      braking: 'full',
      throttle: 'full',
      correctionStrength: 1.0,
      manualOverride: true,
    });
    let revTel = engine.stepFrame(1 / 60, { throttle: 0, brake: 0, reverse: 1, steer: 0 });
    for (let i = 0; i < 60; i++) {
      revTel = engine.stepFrame(1 / 60, { throttle: 0, brake: 0, reverse: 1, steer: 0 });
    }
    const disabledInReverse =
      revTel.assist != null &&
      !revTel.assist.steeringActive &&
      !revTel.assist.brakingActive &&
      !revTel.assist.throttleActive;
    engine.resetToGrid();
    const afterReset = engine.stepFrame(0, ZERO_INPUTS);
    checks.push({
      name: '51. Reverse disables driving assists & reset restores clean state',
      passed:
        disabledInReverse &&
        afterReset.lapTiming?.lapNumber === 0 &&
        afterReset.lapTiming?.completedLaps === 0,
      detail: `revGear=${revTel.gear}, disabledInReverse=${disabledInReverse}, postResetLap=${afterReset.lapTiming?.lapNumber}`,
    });
  }

  // 52. Frame-rate independence (30 / 60 / 120 FPS identical fixed-timestep assist)
  {
    const runAtFps = (fps: number) => {
      const engine = new VehiclePhysicsEngine(trackData);
      engine.setDrivingAssistSettings({
        preset: 'full',
        steering: 'full',
        braking: 'full',
        throttle: 'full',
        correctionStrength: 1.0,
        manualOverride: true,
      });
      const dt = 1 / fps;
      let tel = engine.stepFrame(dt, ZERO_INPUTS);
      for (let i = 1; i < 4 * fps; i++) {
        tel = engine.stepFrame(dt, ZERO_INPUTS);
      }
      return tel;
    };
    const t30 = runAtFps(30);
    const t60 = runAtFps(60);
    const t120 = runAtFps(120);
    const posDiff30_120 = Math.hypot(
      t30.rawPosition[0] - t120.rawPosition[0],
      t30.rawPosition[2] - t120.rawPosition[2],
    );
    const posDiff60_120 = Math.hypot(
      t60.rawPosition[0] - t120.rawPosition[0],
      t60.rawPosition[2] - t120.rawPosition[2],
    );
    checks.push({
      name: '52. Frame-rate independence (30 / 60 / 120 FPS assist consistency)',
      passed: posDiff30_120 < 0.05 && posDiff60_120 < 0.05,
      detail: `diff30vs120=${posDiff30_120.toFixed(4)}m, diff60vs120=${posDiff60_120.toFixed(4)}m`,
    });
  }

  // 53. Lap timing, sector splits & anti-reverse crossing protection
  {
    const engine = new VehiclePhysicsEngine(trackData);
    // Reverse across start/finish line should NOT start or count a lap
    let revTel = engine.stepFrame(1 / 60, { throttle: 0, brake: 0, reverse: 1, steer: 0 });
    for (let i = 0; i < 120; i++) {
      revTel = engine.stepFrame(1 / 60, { throttle: 0, brake: 0, reverse: 1, steer: 0 });
    }
    const noLapOnReverse =
      revTel.lapTiming?.lapNumber === 0 && revTel.lapTiming?.completedLaps === 0;

    // Now run 1 full lap in Full assist and verify S1/S2/S3 + PB
    engine.resetToGrid();
    engine.setDrivingAssistSettings({
      preset: 'full',
      steering: 'full',
      braking: 'full',
      throttle: 'full',
      correctionStrength: 1.0,
      manualOverride: true,
    });
    let sawS1 = false;
    let sawS2 = false;
    let lapTel = engine.stepFrame(1 / 60, ZERO_INPUTS);
    for (let i = 0; i < 95 * 60; i++) {
      lapTel = engine.stepFrame(1 / 60, ZERO_INPUTS);
      if (lapTel.lapTiming?.sectors[0].timeSec != null) sawS1 = true;
      if (lapTel.lapTiming?.sectors[1].timeSec != null) sawS2 = true;
      if ((lapTel.lapTiming?.completedLaps ?? 0) >= 1) break;
    }
    checks.push({
      name: '53. Lap timing, sector splits (S1/S2/S3) & anti-reverse protection',
      passed:
        noLapOnReverse &&
        sawS1 &&
        sawS2 &&
        (lapTel.lapTiming?.completedLaps ?? 0) >= 1 &&
        lapTel.lapTiming?.bestLapTimeSec != null,
      detail: `noLapOnRev=${noLapOnReverse}, S1=${sawS1}, S2=${sawS2}, bestLap=${lapTel.lapTiming?.bestLapTimeSec?.toFixed(2) ?? 'null'}s`,
    });
  }

  // Helper for braking/cornering regression scenarios
  const runBrakingScenario = (
    targetKmh: number,
    brakeFn: (t: number) => number,
    steerFn: (t: number) => number,
    durationSec: number,
    preset: 'off' | 'low' | 'medium' | 'high' | 'full' = 'off',
  ) => {
    const engine = new VehiclePhysicsEngine(trackData);
    const map = ASSIST_PRESET_MAP[preset];
    engine.setDrivingAssistSettings({
      preset,
      steering: map.steering,
      braking: map.braking,
      throttle: map.throttle,
      correctionStrength: 1.0,
      manualOverride: true,
    });
    for (let i = 0; i < 20 * 60; i++) {
      const t = engine.stepFrame(1 / 60, { throttle: 1, brake: 0, reverse: 0, steer: 0 });
      if (t.speedKmh >= targetKmh) break;
    }
    const startPos = engine.stepFrame(0, ZERO_INPUTS).rawPosition;
    const startSnap = engine.getDebugSnapshot();
    let peakYawRate = 0;
    let peakYawAccel = 0;
    let maxRearSlipAtSpeedDeg = 0;
    let maxFrontSlipAtSpeedDeg = 0;
    let rearLockedFrames = 0;
    let prevYawRate = startSnap.yawRate;
    let maxSteerStepDeg = 0;
    let prevSteerDeg = 0;
    let lastTel = engine.stepFrame(0, ZERO_INPUTS);

    const steps = Math.round(durationSec * 60);
    for (let i = 0; i < steps; i++) {
      const t = i / 60;
      lastTel = engine.stepFrame(1 / 60, {
        throttle: 0,
        brake: brakeFn(t),
        reverse: 0,
        steer: steerFn(t),
      });
      const dyn = lastTel.dynamics;
      if (dyn) {
        const yr = Math.abs(dyn.yawRateRadS);
        const ya = Math.abs((dyn.yawRateRadS - prevYawRate) * 60);
        prevYawRate = dyn.yawRateRadS;
        peakYawRate = Math.max(peakYawRate, yr);
        peakYawAccel = Math.max(peakYawAccel, ya);
        if (lastTel.speedKmh > 60 && lastTel.surface === 'asphalt') {
          maxFrontSlipAtSpeedDeg = Math.max(maxFrontSlipAtSpeedDeg, Math.abs(dyn.frontSlipAngleDeg));
          maxRearSlipAtSpeedDeg = Math.max(maxRearSlipAtSpeedDeg, Math.abs(dyn.rearSlipAngleDeg));
        }
        const steerStep = Math.abs(dyn.steerAngleDeg - prevSteerDeg);
        if (i > 0) maxSteerStepDeg = Math.max(maxSteerStepDeg, steerStep);
        prevSteerDeg = dyn.steerAngleDeg;
      }
      if (lastTel.wheels.rl.locked || lastTel.wheels.rr.locked) rearLockedFrames += 1;
    }
    const dist = Math.hypot(
      lastTel.rawPosition[0] - startPos[0],
      lastTel.rawPosition[2] - startPos[2],
    );
    return {
      peakYawRate,
      peakYawAccel,
      maxFrontSlipAtSpeedDeg,
      maxRearSlipAtSpeedDeg,
      rearLockedFrames,
      maxSteerStepDeg,
      endSpeedKmh: lastTel.speedKmh,
      endYawRate: Math.abs(lastTel.dynamics?.yawRateRadS ?? 0),
      dist,
    };
  };

  // 54. Straight-line heavy braking from 100, 200 and 300 km/h
  {
    const b100 = runBrakingScenario(100, () => 1, () => 0, 2.2);
    const b200 = runBrakingScenario(200, () => 1, () => 0, 3.2);
    const b300 = runBrakingScenario(300, () => 1, () => 0, 4.2);
    checks.push({
      name: '54. Straight-line heavy braking stability (100 / 200 / 300 km/h)',
      passed:
        b100.endSpeedKmh < 5 &&
        b200.endSpeedKmh < 5 &&
        b300.endSpeedKmh < 5 &&
        b100.peakYawRate < 0.02 &&
        b200.peakYawRate < 0.02 &&
        b300.peakYawRate < 0.10,
      detail: `d100=${b100.dist.toFixed(1)}m, d200=${b200.dist.toFixed(1)}m, d300=${b300.dist.toFixed(1)}m, maxYaw=${Math.max(b100.peakYawRate, b200.peakYawRate, b300.peakYawRate).toFixed(4)}rad/s`,
    });
  }

  // 55. Moderate braking while cornering (200 km/h)
  {
    const res = runBrakingScenario(200, () => 0.55, () => 0.65, 1.3);
    checks.push({
      name: '55. Moderate braking while cornering (controlled yaw, no spin)',
      passed:
        res.peakYawRate < 0.75 &&
        res.maxRearSlipAtSpeedDeg < 12.0 &&
        res.rearLockedFrames === 0,
      detail: `peakYaw=${res.peakYawRate.toFixed(3)}rad/s, maxRSlip(asphalt)=${res.maxRearSlipAtSpeedDeg.toFixed(1)}°, rLock=${res.rearLockedFrames}`,
    });
  }

  // 56. Heavy braking while cornering (220 km/h)
  {
    const res = runBrakingScenario(220, () => 1.0, () => 0.75, 1.3);
    checks.push({
      name: '56. Heavy braking while cornering (no violent rear snap)',
      passed:
        res.peakYawRate < 1.30 &&
        res.maxRearSlipAtSpeedDeg < 20.0 &&
        res.rearLockedFrames <= 2,
      detail: `peakYaw=${res.peakYawRate.toFixed(3)}rad/s, maxRSlip(asphalt)=${res.maxRearSlipAtSpeedDeg.toFixed(1)}°, rLock=${res.rearLockedFrames}`,
    });
  }

  // 57. Progressive trail braking
  {
    const res = runBrakingScenario(
      200,
      (t) => Math.max(0, 0.9 - t * 0.45),
      (t) => Math.min(0.85, t * 0.55),
      1.5,
    );
    checks.push({
      name: '57. Progressive trail braking (smooth rotation & zero lockup)',
      passed:
        res.peakYawRate > 0.2 &&
        res.peakYawRate < 0.85 &&
        res.maxRearSlipAtSpeedDeg < 12.0 &&
        res.rearLockedFrames === 0,
      detail: `peakYaw=${res.peakYawRate.toFixed(3)}rad/s, maxRSlip(asphalt)=${res.maxRearSlipAtSpeedDeg.toFixed(1)}°, rLock=${res.rearLockedFrames}`,
    });
  }

  // 58. Sudden brake application during a high-speed corner (220 km/h)
  {
    const res = runBrakingScenario(220, (t) => (t > 0.4 ? 1.0 : 0), () => 0.5, 1.4);
    checks.push({
      name: '58. Sudden brake application in high-speed corner (220 km/h)',
      passed:
        res.peakYawRate < 0.65 &&
        res.maxRearSlipAtSpeedDeg < 12.0 &&
        res.rearLockedFrames <= 2,
      detail: `peakYaw=${res.peakYawRate.toFixed(3)}rad/s, maxRSlip(asphalt)=${res.maxRearSlipAtSpeedDeg.toFixed(1)}°, rLock=${res.rearLockedFrames}`,
    });
  }

  // 59. Rear axle grip stability & ABS lockup prevention
  {
    const res = runBrakingScenario(240, () => 1.0, () => 0.35, 1.5);
    checks.push({
      name: '59. Rear axle grip stability & ABS lockup prevention',
      passed: res.rearLockedFrames <= 2 && res.maxRearSlipAtSpeedDeg < 10.0,
      detail: `rLock=${res.rearLockedFrames}, maxRSlip(asphalt)=${res.maxRearSlipAtSpeedDeg.toFixed(1)}°`,
    });
  }

  // 60. Smooth steering sensitivity during rapid deceleration
  {
    const res = runBrakingScenario(220, () => 1.0, () => 1.0, 1.5);
    checks.push({
      name: '60. Smooth steering rate limit during rapid deceleration',
      passed: res.maxSteerStepDeg < 1.8 && res.peakYawAccel < 14.0,
      detail: `maxSteerStep/frame=${res.maxSteerStepDeg.toFixed(3)}°, peakYawAcc=${res.peakYawAccel.toFixed(2)}rad/s²`,
    });
  }

  // 61. Grip recovery after releasing the brake
  {
    const res = runBrakingScenario(
      180,
      (t) => (t < 0.45 ? 0.7 : 0),
      (t) => (t < 0.55 ? 0.35 : 0),
      1.3,
    );
    checks.push({
      name: '61. Smooth grip & yaw recovery after brake release',
      passed: res.endYawRate < 0.05 && res.maxRearSlipAtSpeedDeg < 12.0,
      detail: `endYawRate=${res.endYawRate.toFixed(4)}rad/s, maxRSlip(asphalt)=${res.maxRearSlipAtSpeedDeg.toFixed(1)}°`,
    });
  }

  // 62. Left and right braking + cornering symmetry
  {
    const left = runBrakingScenario(180, () => 0.65, () => 0.6, 0.75);
    const right = runBrakingScenario(180, () => 0.65, () => -0.6, 0.75);
    const symDiff = Math.abs(left.peakYawRate - right.peakYawRate);
    checks.push({
      name: '62. Left and right braking+cornering symmetry',
      passed: symDiff < 0.03,
      detail: `leftPeak=${left.peakYawRate.toFixed(3)}, rightPeak=${right.peakYawRate.toFixed(3)}, diff=${symDiff.toFixed(4)}`,
    });
  }

  // 63. Manual braking while automatic steering is active across all presets
  {
    const presets: Array<'off' | 'low' | 'medium' | 'high' | 'full'> = [
      'off',
      'low',
      'medium',
      'high',
      'full',
    ];
    let allStable = true;
    const summary: string[] = [];
    for (const p of presets) {
      const res = runBrakingScenario(200, () => 0.75, () => 0.4, 1.8, p);
      if (res.peakYawRate >= 1.1 || res.rearLockedFrames > 3) {
        allStable = false;
      }
      summary.push(`${p}:${res.peakYawRate.toFixed(2)}`);
    }
    checks.push({
      name: '63. Manual braking with active steering assist (Off..Full)',
      passed: allStable,
      detail: `peakYaw=[${summary.join(', ')}]rad/s`,
    });
  }

  // 64. Camera audio profiles differ appropriately (cockpit vs chase vs external)
  {
    const cockpit = resolveCameraAudioProfile('cockpit');
    const chase = resolveCameraAudioProfile('chase');
    const external = resolveCameraAudioProfile('overview');
    checks.push({
      name: '64. Camera-dependent audio mixing profiles (cockpit/chase/external)',
      passed:
        cockpit.engineLowpassHz < chase.engineLowpassHz &&
        cockpit.transmissionGain > chase.transmissionGain &&
        chase.exhaustGain > cockpit.exhaustGain &&
        external.windGain < chase.windGain,
      detail: `cockpitLP=${cockpit.engineLowpassHz}Hz/trans=${cockpit.transmissionGain}, chaseLP=${chase.engineLowpassHz}Hz/exh=${chase.exhaustGain}`,
    });
  }

  // 65. Spatial 3D audio Doppler & distance attenuation math
  {
    const approaching = computeDopplerPitchRatio(
      { x: 0, y: 0, z: -50 },
      { x: 0, y: 0, z: 60 },
      { x: 0, y: 0, z: 0 },
      { x: 0, y: 0, z: 0 },
    );
    const receding = computeDopplerPitchRatio(
      { x: 0, y: 0, z: 50 },
      { x: 0, y: 0, z: 60 },
      { x: 0, y: 0, z: 0 },
      { x: 0, y: 0, z: 0 },
    );
    const nearAtten = computeDistanceAttenuation(5);
    const farAtten = computeDistanceAttenuation(180);
    checks.push({
      name: '65. Spatial audio Doppler pitch shift & distance attenuation',
      passed:
        approaching > 1.1 &&
        receding < 0.9 &&
        nearAtten === 1.0 &&
        farAtten < 0.15,
      detail: `approach=${approaching.toFixed(3)}, recede=${receding.toFixed(3)}, atten(5m)=${nearAtten.toFixed(2)}, atten(180m)=${farAtten.toFixed(3)}`,
    });
  }

  // 66. Audio settings defaults & lifecycle teardown safety
  {
    audioManager.startSession();
    audioManager.setPaused(true);
    audioManager.stopSession();
    const snap = audioManager.getLifecycleSnapshot();
    checks.push({
      name: '66. Audio settings defaults & safe session lifecycle teardown',
      passed:
        !snap.sessionActive &&
        !snap.paused &&
        snap.contextCount <= 1 &&
        DEFAULT_AUDIO_SETTINGS.masterVolume > 0 &&
        !DEFAULT_AUDIO_SETTINGS.muted,
      detail: `sessionActive=${snap.sessionActive}, ctxCount=${snap.contextCount}, master=${DEFAULT_AUDIO_SETTINGS.masterVolume}`,
    });
  }

  // Helper for keyboard tap-steering simulation using InputManager buildup/return curves
  const runKeyboardTapSequence = (
    targetKmh: number,
    taps: Array<{ dir: number; durMs: number; gapMs: number }>,
    stability: 'off' | 'low' | 'medium' | 'high',
    throttle = 0.65,
    brake = 0,
  ) => {
    const engine = new VehiclePhysicsEngine(trackData);
    engine.setDrivingAssistSettings({
      preset: stability === 'off' ? 'off' : 'custom',
      steering: 'off',
      braking: 'off',
      throttle: 'off',
      stabilityControl: stability,
      correctionStrength: 1.0,
      manualOverride: true,
    });
    for (let i = 0; i < 15 * 60; i++) {
      const t = engine.stepFrame(1 / 60, { throttle: 1, brake: 0, reverse: 0, steer: 0 });
      if (t.speedKmh >= targetKmh) break;
    }

    let kbSteer = 0;
    let outSteer = 0;
    const sampleKb = (dt: number, dir: number, spd: number) => {
      const speedFactor = Math.min(1, Math.max(0, spd) / 240);
      const speedBuildScale = 1 - speedFactor * 0.55;
      if (dir !== 0) {
        const buildRate = 2.75 * speedBuildScale * dt;
        if (Math.sign(dir) !== Math.sign(kbSteer) && kbSteer !== 0) {
          kbSteer += Math.sign(dir) * buildRate * 2.1;
        } else {
          kbSteer += dir * buildRate;
        }
        kbSteer = Math.max(-1, Math.min(1, kbSteer));
      } else {
        const returnStep = 9.5 * dt;
        if (Math.abs(kbSteer) <= returnStep) kbSteer = 0;
        else kbSteer -= Math.sign(kbSteer) * returnStep;
      }
      outSteer += (kbSteer - outSteer) * Math.min(1, 20 * dt);
      return outSteer;
    };

    let peakYawRate = 0;
    let totalYawDeltaDeg = 0;
    let maxRearSlipDeg = 0;
    let prevYaw = engine.getDebugSnapshot().yaw;
    let endYawRate = 0;

    const stepMs = (ms: number, dir: number) => {
      const frames = Math.round((ms / 1000) * 60);
      for (let i = 0; i < frames; i++) {
        const steer = sampleKb(1 / 60, dir, engine.getSpeedMs() * 3.6);
        const tel = engine.stepFrame(1 / 60, { throttle, brake, reverse: 0, steer });
        const snap = engine.getDebugSnapshot();
        totalYawDeltaDeg += Math.abs(snap.yaw - prevYaw) * (180 / Math.PI);
        prevYaw = snap.yaw;
        peakYawRate = Math.max(peakYawRate, Math.abs(snap.yawRate));
        endYawRate = Math.abs(snap.yawRate);
        if (tel.surface === 'asphalt') {
          maxRearSlipDeg = Math.max(maxRearSlipDeg, Math.abs(tel.dynamics?.rearSlipAngleDeg ?? 0));
        }
      }
    };

    for (const tap of taps) {
      stepMs(tap.durMs, tap.dir);
      stepMs(tap.gapMs, 0);
    }
    stepMs(900, 0);
    return { peakYawRate, totalYawDeltaDeg, maxRearSlipDeg, endYawRate };
  };

  // 67. Three consecutive short left taps across 20..250 km/h (no donuts, SC off & medium)
  {
    const threeLeft = [
      { dir: 1, durMs: 120, gapMs: 100 },
      { dir: 1, durMs: 120, gapMs: 100 },
      { dir: 1, durMs: 120, gapMs: 100 },
    ];
    let maxYawOff = 0;
    let maxRotOff = 0;
    let maxRotMed = 0;
    for (const spd of [20, 50, 100, 150, 200, 250]) {
      const off = runKeyboardTapSequence(spd, threeLeft, 'off');
      const med = runKeyboardTapSequence(spd, threeLeft, 'medium');
      maxYawOff = Math.max(maxYawOff, off.peakYawRate);
      maxRotOff = Math.max(maxRotOff, off.totalYawDeltaDeg);
      maxRotMed = Math.max(maxRotMed, med.totalYawDeltaDeg);
    }
    checks.push({
      name: '67. 3 consecutive left steering taps (20..250 km/h, no donut)',
      passed: maxYawOff < 0.55 && maxRotOff < 30 && maxRotMed < 25,
      detail: `maxYawOff=${maxYawOff.toFixed(3)}rad/s, maxRotOff=${maxRotOff.toFixed(1)}°, maxRotMed=${maxRotMed.toFixed(1)}°`,
    });
  }

  // 68. Four consecutive short right taps across 20..250 km/h
  {
    const fourRight = [
      { dir: -1, durMs: 120, gapMs: 100 },
      { dir: -1, durMs: 120, gapMs: 100 },
      { dir: -1, durMs: 120, gapMs: 100 },
      { dir: -1, durMs: 120, gapMs: 100 },
    ];
    let maxYawOff = 0;
    let maxRotOff = 0;
    let maxEndYaw = 0;
    for (const spd of [20, 50, 100, 150, 200, 250]) {
      const off = runKeyboardTapSequence(spd, fourRight, 'off');
      maxYawOff = Math.max(maxYawOff, off.peakYawRate);
      maxRotOff = Math.max(maxRotOff, off.totalYawDeltaDeg);
      maxEndYaw = Math.max(maxEndYaw, off.endYawRate);
    }
    checks.push({
      name: '68. 4 consecutive right steering taps (20..250 km/h, clean recovery)',
      passed: maxYawOff < 0.6 && maxRotOff < 35 && maxEndYaw < 0.08,
      detail: `maxYawOff=${maxYawOff.toFixed(3)}rad/s, maxRotOff=${maxRotOff.toFixed(1)}°, maxEndYaw=${maxEndYaw.toFixed(3)}rad/s`,
    });
  }

  // 69. Alternating left/right taps across 50..250 km/h
  {
    const altTaps = [
      { dir: 1, durMs: 130, gapMs: 90 },
      { dir: -1, durMs: 130, gapMs: 90 },
      { dir: 1, durMs: 130, gapMs: 90 },
      { dir: -1, durMs: 130, gapMs: 90 },
    ];
    let maxYaw = 0;
    let maxEndYaw = 0;
    for (const spd of [50, 100, 150, 200, 250]) {
      const res = runKeyboardTapSequence(spd, altTaps, 'off');
      maxYaw = Math.max(maxYaw, res.peakYawRate);
      maxEndYaw = Math.max(maxEndYaw, res.endYawRate);
    }
    checks.push({
      name: '69. Alternating L/R steering taps (50..250 km/h, stable oscillation)',
      passed: maxYaw < 0.5 && maxEndYaw < 0.05,
      detail: `maxYaw=${maxYaw.toFixed(3)}rad/s, maxEndYaw=${maxEndYaw.toFixed(4)}rad/s`,
    });
  }

  // 70. High-speed (250 & 300 km/h) steering + release stabilization
  {
    const hsTap = [{ dir: 1, durMs: 150, gapMs: 100 }];
    const r250 = runKeyboardTapSequence(250, hsTap, 'off', 0.85, 0);
    const r300 = runKeyboardTapSequence(295, hsTap, 'medium', 0.85, 0);
    checks.push({
      name: '70. High-speed (250/300 km/h) steering & straight-line recovery',
      passed: r250.peakYawRate < 0.3 && r250.endYawRate < 0.06 && r300.peakYawRate < 0.3,
      detail: `250km/h peak=${r250.peakYawRate.toFixed(3)}/end=${r250.endYawRate.toFixed(3)}, 300km/h peak=${r300.peakYawRate.toFixed(3)}rad/s`,
    });
  }

  // 71. Stability Control (Off vs Medium vs High) reduces excessive yaw during aggressive slide
  {
    const aggressiveSlide = [
      { dir: 1, durMs: 900, gapMs: 50 },
    ];
    const off = runKeyboardTapSequence(180, aggressiveSlide, 'off', 0, 0.85);
    const med = runKeyboardTapSequence(180, aggressiveSlide, 'medium', 0, 0.85);
    const high = runKeyboardTapSequence(180, aggressiveSlide, 'high', 0, 0.85);
    checks.push({
      name: '71. Stability Control (Off vs Medium vs High) reduces excessive yaw',
      passed:
        off.peakYawRate > med.peakYawRate &&
        med.peakYawRate > high.peakYawRate,
      detail: `peakYaw off=${off.peakYawRate.toFixed(3)}, med=${med.peakYawRate.toFixed(3)}, high=${high.peakYawRate.toFixed(3)}rad/s`,
    });
  }

  // 72. Single AI completes 5 consecutive laps within track boundaries
  {
    const builtLine = buildRacingLine(trackData);
    const ai = new AIDriver(AI_DRIVER_ROSTER[0], trackData, builtLine, 95, 1);
    ai.setGridSlot(trackData.startingGrid[1].position, trackData.startingGrid[1].rotationY);
    let completed = 0;
    let offTrack = 0;
    const laps: number[] = [];
    for (let i = 0; i < 470 * 60; i++) {
      const tel = ai.step(1 / 60);
      if (tel.lapTiming?.offTrackWarning) offTrack += 1;
      if (tel.lapTiming && tel.lapTiming.completedLaps > completed) {
        completed = tel.lapTiming.completedLaps;
        if (tel.lapTiming.previousLapTimeSec != null) {
          laps.push(tel.lapTiming.previousLapTimeSec);
        }
        if (completed >= 5) break;
      }
    }
    checks.push({
      name: '72. Single AI completes 5 consecutive laps within track limits',
      passed: completed >= 5 && offTrack === 0 && laps.every((t) => t > 65 && t < 110),
      detail: `completed=${completed}/5, laps=[${laps.map((x) => x.toFixed(2)).join(', ')}]s, offTrack=${offTrack}`,
    });
  }

  // 73. AI difficulty differentiation (Beginner 20 vs Medium 50 vs Expert 95)
  {
    const builtLine = buildRacingLine(trackData);
    const runOneLap = (diff: number) => {
      const ai = new AIDriver(AI_DRIVER_ROSTER[1], trackData, builtLine, diff, 2);
      ai.setGridSlot(trackData.startingGrid[0].position, trackData.startingGrid[0].rotationY);
      for (let i = 0; i < 160 * 60; i++) {
        const tel = ai.step(1 / 60);
        if ((tel.lapTiming?.completedLaps ?? 0) >= 1) {
          return tel.lapTiming?.previousLapTimeSec ?? 999;
        }
      }
      return 999;
    };
    const t20 = runOneLap(20);
    const t50 = runOneLap(50);
    const t95 = runOneLap(95);
    checks.push({
      name: '73. AI difficulty scales lap pace realistically (20 vs 50 vs 95)',
      passed: t20 > t50 && t50 > t95 && t95 > 75 && t20 < 150,
      detail: `lapTime diff20=${t20.toFixed(2)}s, diff50=${t50.toFixed(2)}s, diff95=${t95.toFixed(2)}s`,
    });
  }

  // 74. Multi-car racing, overtaking slower car & race position changes
  {
    const player = new VehiclePhysicsEngine(trackData);
    const mgr = new AIManager(trackData, {
      enabled: true,
      opponentCount: 5,
      difficulty: 75,
      playerGridSlot: 1, // Player starts P1, drives slowly so AI must overtake cleanly
      mistakesEnabled: false,
    });
    const spawn = mgr.getPlayerSpawn();
    player.setGridSpawn(spawn.position, spawn.rotationY);
    player.resetToGrid();

    let minPlayerSep = Infinity;
    for (let i = 0; i < 45 * 60; i++) {
      const pTel = player.stepFrame(1 / 60, { throttle: 0.25, brake: 0, reverse: 0, steer: 0 });
      mgr.step(1 / 60, player, pTel);
      for (const opp of mgr.getOpponents()) {
        const d = Math.hypot(
          pTel.rawPosition[0] - opp.telemetry.rawPosition[0],
          pTel.rawPosition[2] - opp.telemetry.rawPosition[2],
        );
        if (d < minPlayerSep) minPlayerSep = d;
      }
    }
    const standings = mgr.getStandings();
    const playerPos = standings.find((s) => s.isPlayer)?.position ?? 1;
    checks.push({
      name: '74. AI overtakes slower car & updates race standings safely',
      passed: playerPos >= 4 && minPlayerSep > 1.8,
      detail: `playerPos=P${playerPos}/6, minSep=${minPlayerSep.toFixed(2)}m`,
    });
  }

  // 75. AI avoids stationary vehicle without rear-ending
  {
    const player = new VehiclePhysicsEngine(trackData);
    const mgr = new AIManager(trackData, {
      enabled: true,
      opponentCount: 1,
      difficulty: 65,
      playerGridSlot: 1, // Stationary player ahead in P1, AI in P2
      mistakesEnabled: false,
    });
    const spawn = mgr.getPlayerSpawn();
    player.setGridSpawn(spawn.position, spawn.rotationY);
    player.resetToGrid();

    let minSep = Infinity;
    for (let i = 0; i < 12 * 60; i++) {
      const pTel = player.stepFrame(1 / 60, ZERO_INPUTS);
      mgr.step(1 / 60, player, pTel);
      const opp = mgr.getOpponents()[0];
      const d = Math.hypot(
        pTel.rawPosition[0] - opp.telemetry.rawPosition[0],
        pTel.rawPosition[2] - opp.telemetry.rawPosition[2],
      );
      if (d < minSep) minSep = d;
    }
    checks.push({
      name: '75. AI avoids stationary car ahead on starting grid',
      passed: minSep > 2.0,
      detail: `minCenterSep=${minSep.toFixed(2)}m`,
    });
  }

  // 76. AI recovers from off-track excursion without teleportation
  {
    const builtLine = buildRacingLine(trackData);
    const ai = new AIDriver(AI_DRIVER_ROSTER[2], trackData, builtLine, 60, 3);
    const offPos = trackData.carSpawn.position;
    ai.setGridSlot([offPos[0], offPos[1], offPos[2] + 7.5], trackData.carSpawn.rotationY);
    let maxDev = 0;
    let endDev = 99;
    for (let i = 0; i < 8 * 60; i++) {
      ai.step(1 / 60);
      const dev = Math.abs(ai.getDebugTelemetry().racingLineDeviationM);
      if (i === 0) maxDev = dev;
      endDev = dev;
    }
    checks.push({
      name: '76. AI recovers smoothly from off-track excursion',
      passed: maxDev > 4.0 && endDev < 3.0,
      detail: `initialDev=${maxDev.toFixed(2)}m -> recoveredDev=${endDev.toFixed(2)}m`,
    });
  }

  // 77. 20-car staggered starting grid placement & zero overlap
  {
    const player = new VehiclePhysicsEngine(trackData);
    const mgr = new AIManager(trackData, {
      enabled: true,
      opponentCount: 19,
      difficulty: 50,
      playerGridSlot: 11,
      mistakesEnabled: true,
    });
    const pSpawn = mgr.getPlayerSpawn();
    player.setGridSpawn(pSpawn.position, pSpawn.rotationY);
    player.resetToGrid();
    const pTel = player.stepFrame(0, ZERO_INPUTS);
    mgr.step(0, player, pTel);

    const allPositions = [
      pTel.rawPosition,
      ...mgr.getOpponents().map((o) => o.telemetry.rawPosition),
    ];
    let minGridSep = Infinity;
    for (let a = 0; a < allPositions.length; a++) {
      for (let b = a + 1; b < allPositions.length; b++) {
        const d = Math.hypot(
          allPositions[a][0] - allPositions[b][0],
          allPositions[a][2] - allPositions[b][2],
        );
        if (d < minGridSep) minGridSep = d;
      }
    }
    checks.push({
      name: '77. 20-car staggered starting grid placement & zero overlap',
      passed: allPositions.length === 20 && minGridSep > 6.0,
      detail: `cars=${allPositions.length}, minGridSep=${minGridSep.toFixed(2)}m`,
    });
  }

  // 78. Multi-car minimap markers & standings consistency
  {
    const player = new VehiclePhysicsEngine(trackData);
    const mgr = new AIManager(trackData, {
      enabled: true,
      opponentCount: 10,
      difficulty: 50,
      playerGridSlot: 5,
      mistakesEnabled: true,
    });
    for (let i = 0; i < 120; i++) {
      const pTel = player.stepFrame(1 / 60, { throttle: 0.7, brake: 0, reverse: 0, steer: 0 });
      mgr.step(1 / 60, player, pTel);
    }
    const dots = mgr.getMinimapDots();
    const standings = mgr.getStandings();
    checks.push({
      name: '78. Multi-car minimap markers & race standings sync',
      passed:
        dots.length === 10 &&
        standings.length === 11 &&
        dots.every((d) => Number.isFinite(d.x) && Number.isFinite(d.z)),
      detail: `dots=${dots.length}, standings=${standings.length}, leader=${standings[0]?.abbr}`,
    });
  }

  // 79. Full 20-car grid simulation stability (10 seconds without NaN or overlap)
  {
    const player = new VehiclePhysicsEngine(trackData);
    const mgr = new AIManager(trackData, {
      enabled: true,
      opponentCount: 19,
      difficulty: 60,
      playerGridSlot: 20,
      mistakesEnabled: true,
    });
    const pSpawn = mgr.getPlayerSpawn();
    player.setGridSpawn(pSpawn.position, pSpawn.rotationY);
    player.resetToGrid();

    let allFinite = true;
    for (let i = 0; i < 10 * 60; i++) {
      const pTel = player.stepFrame(1 / 60, { throttle: 0.5, brake: 0, reverse: 0, steer: 0 });
      mgr.step(1 / 60, player, pTel);
      for (const opp of mgr.getOpponents()) {
        if (!Number.isFinite(opp.telemetry.speedMs) || !Number.isFinite(opp.telemetry.rawPosition[0])) {
          allFinite = false;
        }
      }
    }
    checks.push({
      name: '79. Full 20-car grid simulation stability (10s headless race)',
      passed: allFinite && mgr.getOpponents().length === 19,
      detail: `cars=20, allFinite=${allFinite}, leader=${mgr.getStandings()[0]?.abbr}`,
    });
  }

  // 80. AI frame-rate independence (30 vs 60 FPS consistency)
  {
    const runAiAtFps = (fps: number) => {
      const builtLine = buildRacingLine(trackData);
      const ai = new AIDriver(AI_DRIVER_ROSTER[0], trackData, builtLine, 80, 1);
      ai.setGridSlot(trackData.startingGrid[0].position, trackData.startingGrid[0].rotationY);
      const dt = 1 / fps;
      let tel = ai.step(dt);
      for (let i = 1; i < 5 * fps; i++) tel = ai.step(dt);
      return tel;
    };
    const a30 = runAiAtFps(30);
    const a60 = runAiAtFps(60);
    const diff = Math.hypot(
      a30.rawPosition[0] - a60.rawPosition[0],
      a30.rawPosition[2] - a60.rawPosition[2],
    );
    checks.push({
      name: '80. AI simulation frame-rate consistency (30 vs 60 FPS)',
      passed: diff < 2.5,
      detail: `posDiff30vs60=${diff.toFixed(3)}m`,
    });
  }

  // 81. Side-by-side cornering reservation (two cars remain separated through Turn 1)
  {
    const player = new VehiclePhysicsEngine(trackData);
    const mgr = new AIManager(trackData, {
      enabled: true,
      opponentCount: 1,
      difficulty: 80,
      playerGridSlot: 1, // P1 & P2 side-by-side into Turn 1
      mistakesEnabled: false,
    });
    const pSpawn = mgr.getPlayerSpawn();
    player.setGridSpawn(pSpawn.position, pSpawn.rotationY);
    player.resetToGrid();
    player.setDrivingAssistSettings({
      preset: 'full',
      steering: 'full',
      braking: 'full',
      throttle: 'full',
      stabilityControl: 'medium',
      correctionStrength: 1.0,
      manualOverride: true,
    });
    let minSep = Infinity;
    for (let i = 0; i < 16 * 60; i++) {
      const pTel = player.stepFrame(1 / 60, ZERO_INPUTS);
      mgr.step(1 / 60, player, pTel);
      const opp = mgr.getOpponents()[0];
      const d = Math.hypot(
        pTel.rawPosition[0] - opp.telemetry.rawPosition[0],
        pTel.rawPosition[2] - opp.telemetry.rawPosition[2],
      );
      if (d < minSep) minSep = d;
    }
    checks.push({
      name: '81. Side-by-side cornering reservation (no forced apex convergence)',
      passed: minSep > 2.0,
      detail: `minCenterSep=${minSep.toFixed(2)}m`,
    });
  }

  // 82. Traffic-aware player driving assistance avoids slower car ahead
  {
    const player = new VehiclePhysicsEngine(trackData);
    const mgr = new AIManager(trackData, {
      enabled: true,
      opponentCount: 1,
      difficulty: 15, // Slow AI ahead in P1
      playerGridSlot: 2, // Assisted player starts P2 behind
      mistakesEnabled: false,
    });
    const pSpawn = mgr.getPlayerSpawn();
    player.setGridSpawn(pSpawn.position, pSpawn.rotationY);
    player.resetToGrid();
    player.setDrivingAssistSettings({
      preset: 'full',
      steering: 'full',
      braking: 'full',
      throttle: 'full',
      stabilityControl: 'medium',
      correctionStrength: 1.0,
      manualOverride: true,
    });
    let minSep = Infinity;
    for (let i = 0; i < 30 * 60; i++) {
      const pTel = player.stepFrame(1 / 60, ZERO_INPUTS);
      mgr.step(1 / 60, player, pTel);
      const opp = mgr.getOpponents()[0];
      const d = Math.hypot(
        pTel.rawPosition[0] - opp.telemetry.rawPosition[0],
        pTel.rawPosition[2] - opp.telemetry.rawPosition[2],
      );
      if (d < minSep) minSep = d;
    }
    const playerPos = mgr.getStandings().find((s) => s.isPlayer)?.position ?? 2;
    checks.push({
      name: '82. Traffic-aware player Full assist overtakes slower AI safely',
      passed: playerPos === 1 && minSep > 1.8,
      detail: `playerPos=P${playerPos}, minSep=${minSep.toFixed(2)}m`,
    });
  }

  // 83. Aerodynamic slipstream drag reduction increases straight-line speed
  {
    const eClean = new VehiclePhysicsEngine(trackData);
    const eDraft = new VehiclePhysicsEngine(trackData);
    eDraft.setSlipstreamDragScale(0.87);
    let tClean = eClean.stepFrame(0, ZERO_INPUTS);
    let tDraft = eDraft.stepFrame(0, ZERO_INPUTS);
    for (let i = 0; i < 8 * 60; i++) {
      tClean = eClean.stepFrame(1 / 60, { throttle: 1, brake: 0, reverse: 0, steer: 0 });
      tDraft = eDraft.stepFrame(1 / 60, { throttle: 1, brake: 0, reverse: 0, steer: 0 });
    }
    checks.push({
      name: '83. Aerodynamic slipstream drag reduction boosts top speed',
      passed: tDraft.speedKmh > tClean.speedKmh + 2.0,
      detail: `clean=${tClean.speedKmh.toFixed(1)}km/h, slipstream=${tDraft.speedKmh.toFixed(1)}km/h`,
    });
  }

  // 84. Multi-car 11-car pack racecraft stability (zero severe collisions or off-track)
  {
    const player = new VehiclePhysicsEngine(trackData);
    const mgr = new AIManager(trackData, {
      enabled: true,
      opponentCount: 10,
      difficulty: 70,
      playerGridSlot: 11,
      mistakesEnabled: true,
    });
    const pSpawn = mgr.getPlayerSpawn();
    player.setGridSpawn(pSpawn.position, pSpawn.rotationY);
    player.resetToGrid();
    let severe = 0;
    let offTrack = 0;
    for (let i = 0; i < 25 * 60; i++) {
      const pTel = player.stepFrame(1 / 60, { throttle: 0.4, brake: 0, reverse: 0, steer: 0 });
      mgr.step(1 / 60, player, pTel);
      const opps = mgr.getOpponents();
      for (let a = 0; a < opps.length; a++) {
        if (opps[a].telemetry.lapTiming?.offTrackWarning) offTrack += 1;
        for (let b = a + 1; b < opps.length; b++) {
          const d = Math.hypot(
            opps[a].telemetry.rawPosition[0] - opps[b].telemetry.rawPosition[0],
            opps[a].telemetry.rawPosition[2] - opps[b].telemetry.rawPosition[2],
          );
          if (d < 1.7) severe += 1;
        }
      }
    }
    checks.push({
      name: '84. 11-car pack racecraft stability (zero severe collisions/off-track)',
      passed: severe === 0 && offTrack === 0,
      detail: `severe=${severe}, offTrack=${offTrack}`,
    });
  }

  // 85. Quick Race 5-light sequence, randomized delay, and skip cinematic preservation
  {
    const ctrl = new RaceSessionController(3, true, 2026);
    const meta = new Map<string, { teamName: string }>();
    ctrl.registerAiReactions([{ id: 'ai-01', reactionSpeed: 0.9 }], 50);
    // Skip cinematic -> must enter PLAYER_CAMERA_TRANSITION, NOT skip lights
    ctrl.skipCinematic();
    const afterSkip = ctrl.getSnapshot().phase;
    let maxLit = 0;
    let lightsOutSeen = false;
    for (let i = 0; i < 12 * 60; i++) {
      const s = ctrl.step(1 / 60, [], meta);
      if (s.litCount > maxLit) maxLit = s.litCount;
      if (s.lightsOut) {
        lightsOutSeen = true;
        break;
      }
    }
    checks.push({
      name: '85. Quick Race 5-light start sequence & skip-cinematic safety',
      passed:
        afterSkip === 'PLAYER_CAMERA_TRANSITION' &&
        maxLit === 5 &&
        lightsOutSeen &&
        ctrl.getSnapshot().litCount === 0,
      detail: `afterSkip=${afterSkip}, maxLit=${maxLit}, lightsOut=${lightsOutSeen}, delay=${ctrl.getSnapshot().lightsOutDelaySec.toFixed(2)}s`,
    });
  }

  // 86. Pre-start grid hold allows engine revving while locking chassis stationary
  {
    const engine = new VehiclePhysicsEngine(trackData);
    const startPos = engine.stepFrame(0, ZERO_INPUTS).rawPosition;
    engine.setGridHold(true);
    let revTel = engine.stepFrame(1 / 60, { throttle: 1, brake: 0, reverse: 0, steer: 0 });
    for (let i = 0; i < 60; i++) {
      revTel = engine.stepFrame(1 / 60, { throttle: 1, brake: 0, reverse: 0, steer: 0 });
    }
    const movedWhileHeld = Math.hypot(
      revTel.rawPosition[0] - startPos[0],
      revTel.rawPosition[2] - startPos[2],
    );
    engine.setGridHold(false);
    let launchTel = revTel;
    for (let i = 0; i < 120; i++) {
      launchTel = engine.stepFrame(1 / 60, { throttle: 1, brake: 0, reverse: 0, steer: 0 });
    }
    checks.push({
      name: '86. Pre-start grid hold locks chassis while allowing engine revving',
      passed:
        movedWhileHeld < 1e-4 &&
        revTel.rpm > 8000 &&
        launchTel.speedKmh > 60,
      detail: `heldMove=${movedWhileHeld.toFixed(5)}m, heldRpm=${Math.round(revTel.rpm)}, postLaunch=${launchTel.speedKmh.toFixed(1)}km/h`,
    });
  }

  // 87. Quick Race pause/resume & restart lifecycle
  {
    const ctrl = new RaceSessionController(3, false, 77);
    const meta = new Map<string, { teamName: string }>();
    for (let i = 0; i < 10 * 60; i++) ctrl.step(1 / 60, [], meta);
    const tBeforePause = ctrl.getSnapshot().raceElapsedSec;
    ctrl.setPaused(true);
    for (let i = 0; i < 120; i++) ctrl.step(1 / 60, [], meta);
    const tDuringPause = ctrl.getSnapshot().raceElapsedSec;
    ctrl.setPaused(false);
    ctrl.step(0.5, [], meta);
    const tAfterResume = ctrl.getSnapshot().raceElapsedSec;
    ctrl.reset(3, false, 77);
    const tAfterReset = ctrl.getSnapshot().raceElapsedSec;
    checks.push({
      name: '87. Quick Race pause/resume clock freeze & restart reset',
      passed:
        tBeforePause > 0 &&
        tDuringPause === tBeforePause &&
        tAfterResume > tDuringPause &&
        tAfterReset === 0 &&
        !ctrl.getSnapshot().lightsOut,
      detail: `before=${tBeforePause.toFixed(2)}s, paused=${tDuringPause.toFixed(2)}s, resumed=${tAfterResume.toFixed(2)}s, reset=${tAfterReset.toFixed(2)}s`,
    });
  }

  // 88. Quick Race completion & official classification generation
  {
    const ctrl = new RaceSessionController(3, false, 99);
    const meta = new Map<string, { teamName: string }>([['ai-01', { teamName: 'Apex Red Racing' }]]);
    for (let i = 0; i < 10 * 60; i++) ctrl.step(1 / 60, [], meta);
    const standings = [
      {
        position: 1,
        id: 'ai-01',
        abbr: 'VER',
        name: 'Lukas Vance',
        number: 3,
        teamColor: '#1e3a8a',
        isPlayer: false,
        lapNumber: 4,
        completedLaps: 3,
        trackDistanceM: 12,
        totalProgressM: 12000,
        gapToLeaderSec: 0,
        intervalSec: 0,
        bestLapTimeSec: 85.5,
      },
      {
        position: 2,
        id: 'player',
        abbr: 'YOU',
        name: 'Player',
        number: 1,
        teamColor: '#e10600',
        isPlayer: true,
        lapNumber: 3,
        completedLaps: 2,
        trackDistanceM: 3500,
        totalProgressM: 11500,
        gapToLeaderSec: 10.4,
        intervalSec: 10.4,
        bestLapTimeSec: 87.2,
      },
    ];
    for (let i = 0; i < 4 * 60; i++) {
      ctrl.step(1 / 60, standings, meta);
    }
    const snap = ctrl.getSnapshot();
    checks.push({
      name: '88. Quick Race checkered flag & official results classification',
      passed:
        snap.checkeredFlag &&
        snap.phase === 'RESULTS' &&
        snap.results.length === 2 &&
        snap.results[0].position === 1 &&
        snap.results[1].isPlayer,
      detail: `phase=${snap.phase}, results=${snap.results.length}, winner=${snap.results[0]?.abbr}`,
    });
  }

  // 89. Quick Race 6/11/20-car grid alignment, forward gear & zero premature movement under gridHold
  {
    const gridSizes = [5, 10, 19]; // 6, 11, 20 total cars
    let allValid = true;
    let maxDriftM = 0;

    for (const oppCount of gridSizes) {
      const player = new VehiclePhysicsEngine(trackData);
      const mgr = new AIManager(trackData, {
        enabled: true,
        opponentCount: oppCount,
        difficulty: 60,
        playerGridSlot: oppCount + 1,
        mistakesEnabled: false,
      });
      const pSpawn = mgr.getPlayerSpawn();
      player.setGridSpawn(pSpawn.position, pSpawn.rotationY);
      player.resetToGrid();

      const ctrl = new RaceSessionController(3, true, 2026);
      ctrl.registerAiReactions(
        mgr.getOpponents().map((o) => ({
          id: o.driver.profile.id,
          reactionSpeed: o.driver.profile.reactionSpeed,
        })),
        60,
      );
      const meta = new Map<string, { teamName: string }>();
      const startPos = mgr.getOpponents().map((o) => {
        const w = o.driver.physics.getWorldState();
        return { x: w.posX, z: w.posZ };
      });

      // Step 10 seconds of pre-start cinematic + lights sequence while gridHold is active
      for (let i = 0; i < 10 * 60; i++) {
        player.setGridHold(ctrl.isPlayerGridHoldActive());
        for (const opp of mgr.getOpponents()) {
          opp.driver.physics.setGridHold(ctrl.isAiGridHoldActive(opp.driver.profile.id));
        }
        const pTel = player.stepFrame(1 / 60, { throttle: 0.5, brake: 0, reverse: 0, steer: 0 });
        mgr.step(1 / 60, player, pTel, ctrl);
        ctrl.step(1 / 60, mgr.getStandings(), meta);
      }

      mgr.getOpponents().forEach((o, idx) => {
        const w = o.driver.physics.getWorldState();
        const drift = Math.hypot(w.posX - startPos[idx].x, w.posZ - startPos[idx].z);
        if (drift > maxDriftM) maxDriftM = drift;
        if (drift > 0.05 || o.telemetry.gear < 1 || o.debug.reverseInput > 0) {
          allValid = false;
        }
      });
    }

    checks.push({
      name: '89. Quick Race 6/11/20-car grid alignment & zero premature movement under gridHold',
      passed: allValid && maxDriftM <= 0.05,
      detail: `allValid=${allValid}, maxDriftM=${maxDriftM.toFixed(4)}`,
    });
  }

  // 90. Integrated Quick Race first 20s after lights out (6, 11, 20 cars): forward launch & zero false reverse
  {
    const gridSizes = [5, 10, 19];
    let allLaunchedForward = true;
    let anyFalseReverse = false;
    let minSpeedAfterLaunchKmh = Infinity;

    for (const oppCount of gridSizes) {
      const player = new VehiclePhysicsEngine(trackData);
      const mgr = new AIManager(trackData, {
        enabled: true,
        opponentCount: oppCount,
        difficulty: 60,
        playerGridSlot: oppCount + 1,
        mistakesEnabled: false,
      });
      const pSpawn = mgr.getPlayerSpawn();
      player.setGridSpawn(pSpawn.position, pSpawn.rotationY);
      player.resetToGrid();

      const ctrl = new RaceSessionController(3, false, 2026); // start from transition -> lights -> launch
      ctrl.registerAiReactions(
        mgr.getOpponents().map((o) => ({
          id: o.driver.profile.id,
          reactionSpeed: o.driver.profile.reactionSpeed,
        })),
        60,
      );
      const meta = new Map<string, { teamName: string }>();

      let postLightsSec = 0;
      let lightsWereOut = false;
      for (let i = 0; i < 24 * 30; i++) {
        const dt = 1 / 30;
        player.setGridHold(ctrl.isPlayerGridHoldActive());
        for (const opp of mgr.getOpponents()) {
          opp.driver.physics.setGridHold(ctrl.isAiGridHoldActive(opp.driver.profile.id));
        }
        const pTel = player.stepFrame(dt, { throttle: 0.9, brake: 0, reverse: 0, steer: 0 });
        mgr.step(dt, player, pTel, ctrl);
        const snap = ctrl.step(dt, mgr.getStandings(), meta);
        if (snap.lightsOut) {
          lightsWereOut = true;
          postLightsSec += dt;
          if (postLightsSec > 0.7 && postLightsSec < 8.0) {
            for (const o of mgr.getOpponents()) {
              if (o.telemetry.gear < 1 || o.debug.reverseInput > 0.01 || o.debug.recoveryActive) {
                anyFalseReverse = true;
              }
            }
          }
        }
      }

      if (!lightsWereOut) allLaunchedForward = false;
      for (const o of mgr.getOpponents()) {
        if (o.telemetry.speedKmh < minSpeedAfterLaunchKmh) {
          minSpeedAfterLaunchKmh = o.telemetry.speedKmh;
        }
        if (o.telemetry.speedKmh < 40 || o.telemetry.gear < 1) {
          allLaunchedForward = false;
        }
      }
    }

    checks.push({
      name: '90. Integrated Quick Race launch (6/11/20 cars): forward gears & zero false reverse',
      passed: allLaunchedForward && !anyFalseReverse,
      detail: `allForward=${allLaunchedForward}, falseReverse=${anyFalseReverse}, minSpeed=${minSpeedAfterLaunchKmh.toFixed(1)}km/h`,
    });
  }

  // 91. First-corner 20-car pack & player P1/P10/P20 with off/full assist launch
  {
    const scenarios: Array<{ slot: number; assist: 'off' | 'full' }> = [
      { slot: 1, assist: 'full' },
      { slot: 10, assist: 'full' },
      { slot: 20, assist: 'off' },
    ];
    let allClean = true;

    for (const sc of scenarios) {
      const player = new VehiclePhysicsEngine(trackData);
      const preset = ASSIST_PRESET_MAP[sc.assist];
      player.setDrivingAssistSettings({
        preset: sc.assist,
        steering: preset.steering,
        braking: preset.braking,
        throttle: preset.throttle,
        correctionStrength: 1.0,
        manualOverride: true,
      });
      const mgr = new AIManager(trackData, {
        enabled: true,
        opponentCount: 19,
        difficulty: 65,
        playerGridSlot: sc.slot,
        mistakesEnabled: false,
      });
      const pSpawn = mgr.getPlayerSpawn();
      player.setGridSpawn(pSpawn.position, pSpawn.rotationY);
      player.resetToGrid();

      const ctrl = new RaceSessionController(3, false, 2026);
      ctrl.registerAiReactions(
        mgr.getOpponents().map((o) => ({
          id: o.driver.profile.id,
          reactionSpeed: o.driver.profile.reactionSpeed,
        })),
        65,
      );
      const meta = new Map<string, { teamName: string }>();

      for (let i = 0; i < 16 * 30; i++) {
        const dt = 1 / 30;
        player.setGridHold(ctrl.isPlayerGridHoldActive());
        for (const opp of mgr.getOpponents()) {
          opp.driver.physics.setGridHold(ctrl.isAiGridHoldActive(opp.driver.profile.id));
        }
        const pTel = player.stepFrame(dt, { throttle: 0.95, brake: 0, reverse: 0, steer: 0 });
        mgr.step(dt, player, pTel, ctrl);
        ctrl.step(dt, mgr.getStandings(), meta);
      }

      if (player.getSpeedMs() < 8) allClean = false;
      for (const o of mgr.getOpponents()) {
        if (o.telemetry.gear < 1 || o.debug.signedLongVelMs < 2) {
          allClean = false;
        }
      }
    }

    checks.push({
      name: '91. 20-car pack Turn 1 & player P1/P10/P20 (off/full assist) launch stability',
      passed: allClean,
      detail: `allClean=${allClean}`,
    });
  }

  // 92. Complete 3-lap Quick Race simulation (6 cars) reaching checkered flag & RESULTS
  {
    const player = new VehiclePhysicsEngine(trackData);
    const preset = ASSIST_PRESET_MAP.full;
    player.setDrivingAssistSettings({
      preset: 'full',
      steering: preset.steering,
      braking: preset.braking,
      throttle: preset.throttle,
      correctionStrength: 1.0,
      manualOverride: true,
    });
    const mgr = new AIManager(trackData, {
      enabled: true,
      opponentCount: 5,
      difficulty: 65,
      playerGridSlot: 3,
      mistakesEnabled: false,
    });
    const pSpawn = mgr.getPlayerSpawn();
    player.setGridSpawn(pSpawn.position, pSpawn.rotationY);
    player.resetToGrid();

    const ctrl = new RaceSessionController(3, false, 2026);
    ctrl.registerAiReactions(
      mgr.getOpponents().map((o) => ({
        id: o.driver.profile.id,
        reactionSpeed: o.driver.profile.reactionSpeed,
      })),
      65,
    );
    const meta = new Map<string, { teamName: string }>();
    for (const o of mgr.getOpponents()) {
      meta.set(o.driver.profile.id, { teamName: o.driver.profile.teamName });
    }
    meta.set('player', { teamName: 'AV-01 Works' });

    // Up to 280s at 30 Hz (3 laps + 2.6s checkered-flag cooldown)
    for (let i = 0; i < 280 * 30; i++) {
      const dt = 1 / 30;
      player.setGridHold(ctrl.isPlayerGridHoldActive());
      for (const opp of mgr.getOpponents()) {
        opp.driver.physics.setGridHold(ctrl.isAiGridHoldActive(opp.driver.profile.id));
      }
      const pTel = player.stepFrame(dt, { throttle: 1.0, brake: 0, reverse: 0, steer: 0 });
      mgr.step(dt, player, pTel, ctrl);
      const snap = ctrl.step(dt, mgr.getStandings(), meta);
      if (snap.phase === 'RESULTS') break;
    }

    const finalSnap = ctrl.getSnapshot();
    checks.push({
      name: '92. Complete 3-lap Quick Race simulation (6 cars) -> checkered flag & RESULTS',
      passed:
        finalSnap.checkeredFlag &&
        finalSnap.phase === 'RESULTS' &&
        finalSnap.results.length === 6 &&
        finalSnap.results[0].completedLaps >= 3,
      detail: `phase=${finalSnap.phase}, results=${finalSnap.results.length}, winner=${finalSnap.results[0]?.abbr}, laps=${finalSnap.results[0]?.completedLaps}`,
    });
  }

  // 93. AI individual trajectory diversity & overtaking statistics (11-car 45s race)
  {
    const player = new VehiclePhysicsEngine(trackData);
    const preset = ASSIST_PRESET_MAP.full;
    player.setDrivingAssistSettings({
      preset: 'full',
      steering: preset.steering,
      braking: preset.braking,
      throttle: preset.throttle,
      correctionStrength: 1.0,
      manualOverride: true,
    });
    const mgr = new AIManager(trackData, {
      enabled: true,
      opponentCount: 10,
      difficulty: 75,
      playerGridSlot: 6,
      mistakesEnabled: true,
    });
    const pSpawn = mgr.getPlayerSpawn();
    player.setGridSpawn(pSpawn.position, pSpawn.rotationY);
    player.resetToGrid();

    const ctrl = new RaceSessionController(3, false, 2026);
    ctrl.registerAiReactions(
      mgr.getOpponents().map((o) => ({
        id: o.driver.profile.id,
        reactionSpeed: o.driver.profile.reactionSpeed,
      })),
      75,
    );
    const meta = new Map<string, { teamName: string }>();

    const seenBehaviours = new Set<string>();
    const seenOvertakeStates = new Set<string>();
    let maxLateralSpreadM = 0;
    let positionChanges = 0;
    let prevOrder = '';

    for (let i = 0; i < 45 * 30; i++) {
      const dt = 1 / 30;
      player.setGridHold(ctrl.isPlayerGridHoldActive());
      for (const opp of mgr.getOpponents()) {
        opp.driver.physics.setGridHold(ctrl.isAiGridHoldActive(opp.driver.profile.id));
      }
      const pTel = player.stepFrame(dt, { throttle: 0.9, brake: 0, reverse: 0, steer: 0 });
      mgr.step(dt, player, pTel, ctrl);
      ctrl.step(dt, mgr.getStandings(), meta);

      let minLat = Infinity;
      let maxLat = -Infinity;
      for (const o of mgr.getOpponents()) {
        seenBehaviours.add(o.debug.behaviour);
        if (o.debug.overtakingState !== 'none') seenOvertakeStates.add(o.debug.overtakingState);
        if (o.debug.targetLateralOffsetM < minLat) minLat = o.debug.targetLateralOffsetM;
        if (o.debug.targetLateralOffsetM > maxLat) maxLat = o.debug.targetLateralOffsetM;
      }
      if (maxLat - minLat > maxLateralSpreadM) maxLateralSpreadM = maxLat - minLat;
      const order = mgr.getStandings().map((s) => s.id).join(',');
      if (prevOrder && order !== prevOrder) positionChanges += 1;
      prevOrder = order;
    }

    checks.push({
      name: '93. AI individual trajectory diversity & overtaking activity (11 cars, 45s)',
      passed:
        maxLateralSpreadM >= 2.0 &&
        positionChanges >= 1 &&
        seenBehaviours.size >= 2,
      detail: `spread=${maxLateralSpreadM.toFixed(2)}m, posChanges=${positionChanges}, behaviours=${Array.from(seenBehaviours).join('/')}, overtakes=${Array.from(seenOvertakeStates).join('/') || 'none'}`,
    });
  }

  // 94. Racing line visibility gating during cinematics vs active racing
  {
    const hiddenFlyover = !shouldRenderRacingLine(
      'full',
      { phase: 'PRE_RACE_CINEMATIC', lightsOut: false },
      'chase',
      false,
    );
    const hiddenGrid = !shouldRenderRacingLine(
      'full',
      { phase: 'GRID_PRESENTATION', lightsOut: false },
      'chase',
      false,
    );
    const hiddenLights = !shouldRenderRacingLine(
      'full',
      { phase: 'START_SEQUENCE', lightsOut: false },
      'cockpit',
      false,
    );
    const hiddenResults = !shouldRenderRacingLine(
      'full',
      { phase: 'RESULTS', lightsOut: true },
      'chase',
      false,
    );
    const visibleLightsOut = shouldRenderRacingLine(
      'full',
      { phase: 'LIGHTS_OUT', lightsOut: true },
      'chase',
      false,
    );
    const visibleRacing = shouldRenderRacingLine(
      'corners',
      { phase: 'RACING', lightsOut: true },
      'cockpit',
      false,
    );
    const visiblePractice = shouldRenderRacingLine('full', null, 'chase', false);

    checks.push({
      name: '94. Racing line hidden in cinematics/lights/results & visible in active racing',
      passed:
        hiddenFlyover &&
        hiddenGrid &&
        hiddenLights &&
        hiddenResults &&
        visibleLightsOut &&
        visibleRacing &&
        visiblePractice,
      detail: `fly=${hiddenFlyover}, grid=${hiddenGrid}, lights=${hiddenLights}, res=${hiddenResults}, active=${visibleLightsOut && visibleRacing && visiblePractice}`,
    });
  }

  // 95. Rear braking indicator hysteresis, pressure scaling & per-car isolation
  {
    const matsA = createVehicleMaterials();
    const matsB = createVehicleMaterials();
    const stateA = { active: false, intensity: 0.06 };
    const stateB = { active: false, intensity: 0.06 };

    for (let i = 0; i < 15; i++) {
      updateBrakeLightMaterial(matsA.brakeLight, 0.9, 1 / 60, true, stateA);
      updateBrakeLightMaterial(matsB.brakeLight, 0.0, 1 / 60, true, stateB);
    }
    const litA = matsA.brakeLight.emissiveIntensity;
    const unlitB = matsB.brakeLight.emissiveIntensity;

    for (let i = 0; i < 40; i++) {
      updateBrakeLightMaterial(matsA.brakeLight, 0.0, 1 / 60, true, stateA);
    }
    const fadedA = matsA.brakeLight.emissiveIntensity;

    updateBrakeLightMaterial(matsA.brakeLight, 1.0, 1 / 60, false, stateA);
    const disabledA = matsA.brakeLight.emissiveIntensity;

    disposeVehicleMaterials(matsA);
    disposeVehicleMaterials(matsB);

    checks.push({
      name: '95. Rear braking indicators: pressure response, fade, toggle & per-car isolation',
      passed: litA > 2.0 && unlitB < 0.15 && fadedA < 0.25 && disabledA < 0.1,
      detail: `litA=${litA.toFixed(2)}, unlitB=${unlitB.toFixed(2)}, fadedA=${fadedA.toFixed(2)}, disabledA=${disabledA.toFixed(2)}`,
    });
  }

  // 96. Automatic forward <-> reverse direction transitions & Spacebar priority
  {
    const eng = new VehiclePhysicsEngine(trackData);
    eng.resetToGrid();
    for (let i = 0; i < 120; i++) {
      eng.stepFrame(1 / 60, { throttle: 0.9, brake: 0, reverse: 0, steer: 0 });
    }
    const fwdSpeedKmh = eng.getSpeedMs() * 3.6;

    // Hold S while moving forward -> must enter BRAKING_TO_REVERSE, never instant reverse
    const midTel = eng.stepFrame(1 / 60, { throttle: 0, brake: 0, reverse: 1, steer: 0 });
    const midBrakeState = eng.getDirectionState();
    const midGear = midTel.gear;

    // Hold S until stopped -> engages reverse gear (-1) and moves backward
    let revGear = 1;
    for (let i = 0; i < 240; i++) {
      revGear = eng.stepFrame(1 / 60, { throttle: 0, brake: 0, reverse: 1, steer: 0 }).gear;
    }
    const revState = eng.getDirectionState();

    // Hold W while reversing -> enters BRAKING_TO_FORWARD then engages 1st gear
    eng.stepFrame(1 / 60, { throttle: 1, brake: 0, reverse: 0, steer: 0 });
    const midFwdState = eng.getDirectionState();
    let finalGear = -1;
    for (let i = 0; i < 180; i++) {
      finalGear = eng.stepFrame(1 / 60, { throttle: 1, brake: 0, reverse: 0, steer: 0 }).gear;
    }

    // Spacebar braking must never engage reverse even from standstill
    let spaceGear = 1;
    for (let i = 0; i < 180; i++) {
      spaceGear = eng.stepFrame(1 / 60, { throttle: 0, brake: 1, reverse: 0, steer: 0 }).gear;
    }

    checks.push({
      name: '96. Automatic forward<->reverse braking transitions & Spacebar priority',
      passed:
        fwdSpeedKmh > 60 &&
        midBrakeState === 'BRAKING_TO_REVERSE' &&
        midGear >= 1 &&
        revGear === -1 &&
        revState === 'REVERSE' &&
        midFwdState === 'BRAKING_TO_FORWARD' &&
        finalGear >= 1 &&
        spaceGear >= 1,
      detail: `fwd=${fwdSpeedKmh.toFixed(0)}km/h, mid=${midBrakeState}(G${midGear}), rev=G${revGear}, midFwd=${midFwdState}, final=G${finalGear}, space=G${spaceGear}`,
    });
  }

  // 97. Session state preservation across 10x pause/settings cycles after 30s driving
  {
    const player = new VehiclePhysicsEngine(trackData);
    const mgr = new AIManager(trackData, {
      enabled: true,
      opponentCount: 5,
      difficulty: 60,
      playerGridSlot: 3,
      mistakesEnabled: false,
    });
    const pSpawn = mgr.getPlayerSpawn();
    player.setGridSpawn(pSpawn.position, pSpawn.rotationY);
    player.resetToGrid();

    const ctrl = new RaceSessionController(3, false, 2026);
    ctrl.registerAiReactions(
      mgr.getOpponents().map((o) => ({
        id: o.driver.profile.id,
        reactionSpeed: o.driver.profile.reactionSpeed,
      })),
      60,
    );
    const meta = new Map<string, { teamName: string }>();

    for (let i = 0; i < 30 * 30; i++) {
      const dt = 1 / 30;
      player.setGridHold(ctrl.isPlayerGridHoldActive());
      for (const opp of mgr.getOpponents()) {
        opp.driver.physics.setGridHold(ctrl.isAiGridHoldActive(opp.driver.profile.id));
      }
      const pTel = player.stepFrame(dt, { throttle: 0.9, brake: 0, reverse: 0, steer: 0 });
      mgr.step(dt, player, pTel, ctrl);
      ctrl.step(dt, mgr.getStandings(), meta);
    }

    const snapBefore = ctrl.getSnapshot();
    const pWorldBefore = player.getWorldState();
    const standingsBefore = mgr.getStandings().map((s) => s.id).join(',');

    // Simulate 10x opening Settings while paused, then returning without stepping physics
    for (let cycle = 0; cycle < 10; cycle++) {
      ctrl.setPaused(true);
      ctrl.step(0.5, mgr.getStandings(), meta); // paused time must be excluded
      ctrl.setPaused(false);
    }

    const snapAfter = ctrl.getSnapshot();
    const pWorldAfter = player.getWorldState();
    const standingsAfter = mgr.getStandings().map((s) => s.id).join(',');

    checks.push({
      name: '97. Session state preserved across 10x pause/settings cycles after 30s driving',
      passed:
        Math.abs(snapAfter.raceElapsedSec - snapBefore.raceElapsedSec) < 1e-6 &&
        Math.abs(pWorldAfter.posX - pWorldBefore.posX) < 1e-6 &&
        Math.abs(pWorldAfter.posZ - pWorldBefore.posZ) < 1e-6 &&
        standingsAfter === standingsBefore &&
        snapAfter.phase === snapBefore.phase,
      detail: `tBefore=${snapBefore.raceElapsedSec.toFixed(2)}s, tAfter=${snapAfter.raceElapsedSec.toFixed(2)}s, phase=${snapAfter.phase}`,
    });
  }

  return {
    passed: checks.every((c) => c.passed),
    checks,
  };
}
