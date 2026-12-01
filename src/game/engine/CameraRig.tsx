import { useEffect, useMemo, useRef } from 'react';
import { OrbitControls } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { GAME_CONFIG, type InspectionCameraMode } from '@/data/gameConfig';
import type { CockpitDebugOverrides } from '@/game/vehicle/types';
import { getLocalCockpitMount } from '@/game/vehicle/VehicleMounts';
import { type LiveVehiclePose, liveVehiclePose, useSessionStore } from '@/store/useSessionStore';
import { useSettingsStore } from '@/store/useSettingsStore';

export const CHASE_BASE_DISTANCE_M = 4.8;
export const CHASE_MAX_SPEED_OFFSET_M = 0.3;
export const CHASE_HEIGHT_M = 1.88;
export const CHASE_MAX_DYNAMIC_FOV_DEG = 2.0;

export interface ChaseCameraDebugTelemetry {
  configuredDistanceM: number;
  actualHorizontalDistanceM: number;
  actual3dDistanceM: number;
  cameraHeightM: number;
  currentVerticalFovDeg: number;
  speedOffsetM: number;
  vehicleSpeedKmh: number;
  cameraHeadingRad: number;
}

export const liveCameraDebug: ChaseCameraDebugTelemetry = {
  configuredDistanceM: CHASE_BASE_DISTANCE_M,
  actualHorizontalDistanceM: CHASE_BASE_DISTANCE_M,
  actual3dDistanceM: Math.hypot(CHASE_BASE_DISTANCE_M, CHASE_HEIGHT_M),
  cameraHeightM: CHASE_HEIGHT_M,
  currentVerticalFovDeg: GAME_CONFIG.defaultChaseFov,
  speedOffsetM: 0,
  vehicleSpeedKmh: 0,
  cameraHeadingRad: 0,
};

function shortestAngleDiff(current: number, target: number): number {
  return Math.atan2(Math.sin(target - current), Math.cos(target - current));
}

function getBaseFovForMode(
  mode: InspectionCameraMode,
  cockpitFov: number,
  chaseFov: number,
): number {
  if (mode === 'cockpit') return cockpitFov;
  if (mode === 'chase') return chaseFov;
  if (mode === 'car-inspection') return GAME_CONFIG.carInspectionFov;
  return GAME_CONFIG.trackInspectionFov;
}

/**
 * Computes the rigid world-space cockpit camera position and target directly
 * from the vehicle's current interpolated chassis pose (zero positional/rotational lag).
 */
export function computeCockpitWorldTransform(
  pose: Pick<LiveVehiclePose, 'position' | 'yaw' | 'pitchRad' | 'rollRad'>,
  overrides?: CockpitDebugOverrides | null,
): { position: THREE.Vector3; target: THREE.Vector3; up: THREE.Vector3 } {
  const local = getLocalCockpitMount(overrides);
  const euler = new THREE.Euler(pose.pitchRad, pose.yaw, pose.rollRad, 'YXZ');
  const quat = new THREE.Quaternion().setFromEuler(euler);
  const origin = new THREE.Vector3(...pose.position);

  const position = local.position.clone().applyQuaternion(quat).add(origin);
  const target = local.target.clone().applyQuaternion(quat).add(origin);
  const up = new THREE.Vector3(0, 1, 0).applyQuaternion(quat).normalize();

  return { position, target, up };
}

/**
 * Computes chase camera position directly relative to the vehicle's current pose
 * (preventing world-space velocity lag at high speeds).
 */
export function computeChaseCameraTransform(
  vehiclePosition: [number, number, number],
  smoothedHeadingYaw: number,
  speedMs: number,
  fixedDistance: boolean,
): { position: THREE.Vector3; target: THREE.Vector3; distanceM: number; speedOffsetM: number } {
  const speedFrac = Math.min(1, Math.max(0, speedMs) / 85);
  const speedOffsetM = fixedDistance ? 0 : speedFrac * CHASE_MAX_SPEED_OFFSET_M;
  const distanceM = CHASE_BASE_DISTANCE_M + speedOffsetM;

  const quat = new THREE.Quaternion().setFromAxisAngle(
    new THREE.Vector3(0, 1, 0),
    smoothedHeadingYaw,
  );
  const origin = new THREE.Vector3(...vehiclePosition);

  const position = new THREE.Vector3(0, CHASE_HEIGHT_M, distanceM).applyQuaternion(quat).add(origin);
  const target = new THREE.Vector3(0, 0.72, -6.5).applyQuaternion(quat).add(origin);

  return { position, target, distanceM, speedOffsetM };
}

/**
 * Synchronizes the R3F PerspectiveCamera with per-mode vertical FOVs,
 * rigidly locked cockpit mount, relative-offset chase camera (zero world lag),
 * and track/car inspection cameras.
 */
export function CameraRig() {
  const { camera } = useThree();
  const cockpitFov = useSettingsStore((state) => state.cockpitFov);
  const chaseFov = useSettingsStore((state) => state.chaseFov);
  const chaseFixedDistance = useSettingsStore((state) => state.chaseFixedDistance);
  const cameraPreset = useSettingsStore((state) => state.cameraPreset);
  const inspectionCamera = useSessionStore((state) => state.inspectionCamera);
  const setInspectionCamera = useSessionStore((state) => state.setInspectionCamera);
  const cockpitDebugOverrides = useSessionStore((state) => state.cockpitDebugOverrides);

  const orbitRef = useRef<OrbitControlsImpl>(null);
  const chaseYawRef = useRef(0);
  const chaseOffsetSmoothedRef = useRef(0);
  const chaseInitializedRef = useRef(false);

  const scratchQuat = useMemo(() => new THREE.Quaternion(), []);
  const scratchEuler = useMemo(() => new THREE.Euler(0, 0, 0, 'YXZ'), []);
  const scratchOrigin = useMemo(() => new THREE.Vector3(), []);
  const scratchPos = useMemo(() => new THREE.Vector3(), []);
  const scratchTarget = useMemo(() => new THREE.Vector3(), []);
  const scratchUp = useMemo(() => new THREE.Vector3(), []);
  const upAxis = useMemo(() => new THREE.Vector3(0, 1, 0), []);

  useEffect(() => {
    setInspectionCamera(cameraPreset);
  }, [cameraPreset, setInspectionCamera]);

  useEffect(() => {
    if (inspectionCamera === 'car-inspection') {
      const [px, py, pz] = liveVehiclePose.position;
      const mount = GAME_CONFIG.cameraMounts['car-inspection'];
      scratchOrigin.set(px, py, pz);
      scratchQuat.setFromAxisAngle(upAxis, liveVehiclePose.yaw);
      camera.position.set(...mount.position).applyQuaternion(scratchQuat).add(scratchOrigin);
      camera.up.set(0, 1, 0);
      camera.lookAt(
        scratchTarget.set(...mount.target).applyQuaternion(scratchQuat).add(scratchOrigin),
      );
    } else if (inspectionCamera !== 'cockpit' && inspectionCamera !== 'chase') {
      const mount = GAME_CONFIG.cameraMounts[inspectionCamera];
      camera.position.set(...mount.position);
      camera.up.set(0, 1, 0);
      camera.lookAt(scratchTarget.set(...mount.target));
    } else {
      chaseInitializedRef.current = false;
    }

    if (camera instanceof THREE.PerspectiveCamera) {
      camera.fov = getBaseFovForMode(inspectionCamera, cockpitFov, chaseFov);
      camera.near =
        inspectionCamera === 'overview'
          ? 8
          : inspectionCamera === 'cockpit'
            ? 0.08
            : inspectionCamera === 'car-inspection' || inspectionCamera === 'chase'
              ? 0.15
              : 0.35;
      camera.far = 3500;
      camera.updateProjectionMatrix();
    }
  }, [
    camera,
    cockpitFov,
    chaseFov,
    inspectionCamera,
    scratchOrigin,
    scratchQuat,
    scratchTarget,
    upAxis,
  ]);

  useFrame((_, delta) => {
    const [px, py, pz] = liveVehiclePose.position;
    scratchOrigin.set(px, py, pz);

    if (inspectionCamera === 'cockpit') {
      // Rigidly locked to interpolated chassis mount: zero surge, bobbing, vibration, or FOV shift
      const local = getLocalCockpitMount(cockpitDebugOverrides);

      scratchEuler.set(liveVehiclePose.pitchRad, liveVehiclePose.yaw, liveVehiclePose.rollRad, 'YXZ');
      scratchQuat.setFromEuler(scratchEuler);

      scratchPos.copy(local.position).applyQuaternion(scratchQuat).add(scratchOrigin);
      scratchTarget.copy(local.target).applyQuaternion(scratchQuat).add(scratchOrigin);
      scratchUp.set(0, 1, 0).applyQuaternion(scratchQuat).normalize();

      camera.position.copy(scratchPos);
      camera.up.copy(scratchUp);
      camera.lookAt(scratchTarget);
    } else if (inspectionCamera === 'chase') {
      const clampedDt = Math.min(0.05, delta);
      const speedFrac = Math.min(1, liveVehiclePose.speedMs / 85);
      const targetSpeedOffset = chaseFixedDistance ? 0 : speedFrac * CHASE_MAX_SPEED_OFFSET_M;

      if (!chaseInitializedRef.current) {
        chaseYawRef.current = liveVehiclePose.yaw;
        chaseOffsetSmoothedRef.current = targetSpeedOffset;
        chaseInitializedRef.current = true;
      } else {
        const yawDiff = shortestAngleDiff(chaseYawRef.current, liveVehiclePose.yaw);
        const yawAlpha = 1 - Math.exp(-5.0 * clampedDt);
        chaseYawRef.current += yawDiff * yawAlpha;

        const offsetAlpha = 1 - Math.exp(-6.0 * clampedDt);
        chaseOffsetSmoothedRef.current +=
          (targetSpeedOffset - chaseOffsetSmoothedRef.current) * offsetAlpha;
      }

      const chaseDist = CHASE_BASE_DISTANCE_M + chaseOffsetSmoothedRef.current;
      scratchQuat.setFromAxisAngle(upAxis, chaseYawRef.current);

      // Computed directly relative to vehicleOrigin (zero world-space velocity lag)
      scratchPos.set(0, CHASE_HEIGHT_M, chaseDist).applyQuaternion(scratchQuat).add(scratchOrigin);
      scratchTarget.set(0, 0.72, -6.5).applyQuaternion(scratchQuat).add(scratchOrigin);

      camera.position.copy(scratchPos);
      camera.up.set(0, 1, 0);
      camera.lookAt(scratchTarget);

      let activeFov = chaseFov;
      if (camera instanceof THREE.PerspectiveCamera) {
        activeFov = chaseFov + (chaseFixedDistance ? 0 : speedFrac * CHASE_MAX_DYNAMIC_FOV_DEG);
        if (Math.abs(camera.fov - activeFov) > 0.02) {
          camera.fov = activeFov;
          camera.updateProjectionMatrix();
        }
      }

      const horizDist = Math.hypot(camera.position.x - px, camera.position.z - pz);
      const dist3d = camera.position.distanceTo(scratchOrigin);
      liveCameraDebug.configuredDistanceM = chaseDist;
      liveCameraDebug.actualHorizontalDistanceM = horizDist;
      liveCameraDebug.actual3dDistanceM = dist3d;
      liveCameraDebug.cameraHeightM = camera.position.y - py;
      liveCameraDebug.currentVerticalFovDeg = activeFov;
      liveCameraDebug.speedOffsetM = chaseOffsetSmoothedRef.current;
      liveCameraDebug.vehicleSpeedKmh = liveVehiclePose.speedMs * 3.6;
      liveCameraDebug.cameraHeadingRad = chaseYawRef.current;
    } else if (inspectionCamera === 'car-inspection' && orbitRef.current) {
      orbitRef.current.target.set(px, py + 0.48, pz);
      orbitRef.current.update();
    }
  });

  if (inspectionCamera === 'car-inspection') {
    return (
      <OrbitControls
        ref={orbitRef}
        enablePan={false}
        minDistance={2.8}
        maxDistance={16}
        maxPolarAngle={Math.PI * 0.485}
      />
    );
  }

  return null;
}
