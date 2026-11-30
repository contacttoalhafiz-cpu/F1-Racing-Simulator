import * as THREE from 'three';
import type { CockpitDebugOverrides } from './types';
import { VEHICLE_CONFIG } from './VehicleConfig';

/**
 * Computes vehicle-local cockpit camera position and lookAt target
 * from VEHICLE_CONFIG.mounts plus optional debug calibration overrides.
 */
export function getLocalCockpitMount(overrides?: CockpitDebugOverrides | null): {
  position: THREE.Vector3;
  target: THREE.Vector3;
} {
  const [baseX, baseY, baseZ] = VEHICLE_CONFIG.mounts.cockpitCameraOffset;
  const eyeY = baseY + (overrides?.eyeHeightOffset ?? 0);
  const eyeZ = baseZ + (overrides?.eyeLongitudinalOffset ?? 0);
  const pitchDeg = overrides?.pitchDeg ?? VEHICLE_CONFIG.mounts.cockpitCameraPitchDeg;
  const pitchRad = THREE.MathUtils.degToRad(pitchDeg);

  const lookDist = 18;
  const position = new THREE.Vector3(baseX, eyeY, eyeZ);
  const target = new THREE.Vector3(
    baseX,
    eyeY + Math.sin(pitchRad) * lookDist,
    eyeZ - Math.cos(pitchRad) * lookDist,
  );

  return { position, target };
}

/**
 * Computes world-space camera position and lookAt target from a vehicle's
 * world transform and its configured cockpit mount offsets.
 */
export function getWorldCockpitMount(
  vehiclePosition: [number, number, number],
  vehicleRotationY: number,
  overrides?: CockpitDebugOverrides | null,
): { position: THREE.Vector3; target: THREE.Vector3 } {
  const origin = new THREE.Vector3(...vehiclePosition);
  const yawQuat = new THREE.Quaternion().setFromAxisAngle(
    new THREE.Vector3(0, 1, 0),
    vehicleRotationY,
  );

  const local = getLocalCockpitMount(overrides);
  const position = local.position.applyQuaternion(yawQuat).add(origin);
  const target = local.target.applyQuaternion(yawQuat).add(origin);

  return { position, target };
}
