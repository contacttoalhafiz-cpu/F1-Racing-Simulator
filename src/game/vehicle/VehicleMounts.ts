import * as THREE from 'three';
import { VEHICLE_CONFIG } from './VehicleConfig';

/**
 * Computes world-space camera position and lookAt target from a vehicle's
 * world transform and its configured cockpit mount offsets.
 */
export function getWorldCockpitMount(
  vehiclePosition: [number, number, number],
  vehicleRotationY: number,
): { position: THREE.Vector3; target: THREE.Vector3 } {
  const origin = new THREE.Vector3(...vehiclePosition);
  const yawQuat = new THREE.Quaternion().setFromAxisAngle(
    new THREE.Vector3(0, 1, 0),
    vehicleRotationY,
  );

  const position = new THREE.Vector3(...VEHICLE_CONFIG.mounts.cockpitCameraOffset)
    .applyQuaternion(yawQuat)
    .add(origin);

  const target = new THREE.Vector3(...VEHICLE_CONFIG.mounts.cockpitCameraTargetOffset)
    .applyQuaternion(yawQuat)
    .add(origin);

  return { position, target };
}
