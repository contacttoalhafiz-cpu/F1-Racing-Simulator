import { VEHICLE_CONFIG } from './VehicleConfig';
import { getLocalCockpitMount } from './VehicleMounts';

export interface VehicleValidationResult {
  passed: boolean;
  checks: Array<{ name: string; passed: boolean; detail: string }>;
}

/**
 * Validates vehicle coordinate convention (-Z forward), wheel symmetry & ground contact,
 * cockpit eye clearance below halo & behind steering wheel, and forward-axis alignment.
 */
export function validateVehicleConfiguration(): VehicleValidationResult {
  const checks: Array<{ name: string; passed: boolean; detail: string }> = [];
  const { wheels, mounts, dimensions } = VEHICLE_CONFIG;

  // 1. Wheelbase & axle Z convention (-Z forward, +Z rear)
  const frontZ = wheels.fl.position[2];
  const rearZ = wheels.rl.position[2];
  const wheelbase = rearZ - frontZ;
  checks.push({
    name: 'Forward-axis axle ordering (-Z front, +Z rear)',
    passed: frontZ < 0 && rearZ > 0 && Math.abs(wheelbase - dimensions.wheelbaseMeters) < 1e-4,
    detail: `frontZ=${frontZ}, rearZ=${rearZ}, wheelbase=${wheelbase.toFixed(2)}m`,
  });

  // 2. Tyre ground contact (center Y == tyreRadius)
  const allTouchGround = Object.values(wheels).every(
    (w) => Math.abs(w.position[1] - w.tyreRadius) < 1e-4,
  );
  checks.push({
    name: 'All four tyres contact ground plane (y = 0)',
    passed: allTouchGround,
    detail: `tyreRadius=${wheels.fl.tyreRadius}m`,
  });

  // 3. Rear tyres wider than front tyres & symmetric X
  const rearWider = wheels.rl.tyreWidth > wheels.fl.tyreWidth;
  const symmetricX =
    Math.abs(wheels.fl.position[0] + wheels.fr.position[0]) < 1e-4 &&
    Math.abs(wheels.rl.position[0] + wheels.rr.position[0]) < 1e-4;
  checks.push({
    name: 'Wheel lateral symmetry and rear tyre width > front',
    passed: rearWider && symmetricX,
    detail: `frontW=${wheels.fl.tyreWidth}m, rearW=${wheels.rl.tyreWidth}m`,
  });

  // 4. Driver eye behind steering wheel and between axles
  const { position: eyePos, target: lookTarget } = getLocalCockpitMount();
  const swZ = mounts.steeringWheelPivot[2];
  checks.push({
    name: 'Driver eye behind steering wheel & laterally centered',
    passed: eyePos.x === 0 && eyePos.z > swZ && eyePos.z < rearZ && eyePos.z > frontZ,
    detail: `eye=[${eyePos.x}, ${eyePos.y}, ${eyePos.z}], swZ=${swZ}`,
  });

  // 5. Camera forward direction (-Z) and below halo apex (y=0.80)
  const forwardDir = lookTarget.clone().sub(eyePos).normalize();
  const haloApexY = 0.8;
  checks.push({
    name: 'Cockpit camera faces forward (-Z) and sits below halo hoop',
    passed: forwardDir.z < -0.95 && eyePos.y < haloApexY - 0.05,
    detail: `dirZ=${forwardDir.z.toFixed(4)}, eyeY=${eyePos.y} < haloApexY=${haloApexY}`,
  });

  // 6. Rear wing flap behind rear axle
  checks.push({
    name: 'Rear wing flap mount behind rear axle (+Z)',
    passed: mounts.rearWingFlapPivot[2] > rearZ,
    detail: `flapZ=${mounts.rearWingFlapPivot[2]} > rearZ=${rearZ}`,
  });

  // 7. Underfloor ground clearance & mirror camera symmetry
  const mirrorSym =
    Math.abs(mounts.mirrorCameraLeft[0] + mounts.mirrorCameraRight[0]) < 1e-4 &&
    mounts.mirrorCameraLeft[1] === mounts.mirrorCameraRight[1] &&
    mounts.mirrorCameraLeft[2] === mounts.mirrorCameraRight[2];
  checks.push({
    name: 'Underfloor ground clearance > 0 & mirror camera mount symmetry',
    passed: dimensions.underfloorClearanceMeters > 0.04 && mirrorSym,
    detail: `clearance=${dimensions.underfloorClearanceMeters}m, mirrorX=±${mounts.mirrorCameraRight[0]}m`,
  });

  return {
    passed: checks.every((c) => c.passed),
    checks,
  };
}
