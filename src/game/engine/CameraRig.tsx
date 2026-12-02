import { memo, useEffect, useMemo, useRef } from 'react';
import { OrbitControls } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { GAME_CONFIG, type InspectionCameraMode } from '@/data/gameConfig';
import type { CockpitDebugOverrides, VehicleRigRefs } from '@/game/vehicle/types';
import { getLocalCockpitMount } from '@/game/vehicle/VehicleMounts';
import {
  type LiveVehiclePose,
  liveSyncDiagnostics,
  liveVehiclePose,
  useSessionStore,
} from '@/store/useSessionStore';
import { useSettingsStore } from '@/store/useSettingsStore';

export const CHASE_BASE_DISTANCE_M = 5.35;
export const CHASE_MAX_SPEED_OFFSET_M = 0.2;
export const CHASE_HEIGHT_M = 2.08;
export const CHASE_MAX_DYNAMIC_FOV_DEG = 1.5;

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

export interface ChaseRuntimeState {
  initialized: boolean;
  yaw: number;
  speedOffset: number;
}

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

// Reusable scratch objects for zero-allocation per-frame camera updates
const _quat = new THREE.Quaternion();
const _invChassisMat = new THREE.Matrix4();
const _localCamPos = new THREE.Vector3();
const _expectedLocalPos = new THREE.Vector3();
const _localCamQuat = new THREE.Quaternion();
const _chassisQuat = new THREE.Quaternion();
const _origin = new THREE.Vector3();
const _target = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);

/**
 * Synchronous camera update called directly at the end of the single physics/render
 * coordinator frame AFTER chassisRoot.updateMatrixWorld(true).
 */
export function updateDrivenCamera(
  camera: THREE.Camera,
  rig: VehicleRigRefs | null,
  pose: LiveVehiclePose,
  mode: InspectionCameraMode,
  delta: number,
  chaseState: ChaseRuntimeState,
  cockpitFov: number,
  chaseFov: number,
  chaseFixedDistance: boolean,
): void {
  if (mode === 'cockpit') {
    if (rig?.driverEyeMount && rig.chassisRoot) {
      // Read exact world transform from the Object3D attached to rendered chassis
      rig.driverEyeMount.getWorldPosition(camera.position);
      rig.driverEyeMount.getWorldQuaternion(camera.quaternion);
      camera.updateMatrixWorld(true);

      // Measure actual rendered local error relative to chassisRoot
      _invChassisMat.copy(rig.chassisRoot.matrixWorld).invert();
      _localCamPos.copy(camera.position).applyMatrix4(_invChassisMat);
      _expectedLocalPos.copy(rig.driverEyeMount.position);
      liveSyncDiagnostics.cockpitLocalPosErrMm =
        _localCamPos.distanceTo(_expectedLocalPos) * 1000;

      rig.chassisRoot.getWorldQuaternion(_chassisQuat);
      _localCamQuat.copy(_chassisQuat).invert().multiply(camera.quaternion);
      const angleRad = _localCamQuat.angleTo(rig.driverEyeMount.quaternion);
      liveSyncDiagnostics.cockpitLocalRotErrDeg = THREE.MathUtils.radToDeg(angleRad);
    }
    if (camera instanceof THREE.PerspectiveCamera) {
      let projDirty = false;
      if (Math.abs(camera.fov - cockpitFov) > 0.01) {
        camera.fov = cockpitFov;
        projDirty = true;
      }
      if (Math.abs(camera.near - 0.08) > 0.005 || Math.abs(camera.far - 3500) > 1) {
        camera.near = 0.08;
        camera.far = 3500;
        projDirty = true;
      }
      if (projDirty) camera.updateProjectionMatrix();
    }
    return;
  }

  if (mode === 'chase') {
    const clampedDt = Math.min(0.05, Math.max(0, delta));
    const speedFrac = Math.min(1, pose.speedMs / 85);
    const targetSpeedOffset = chaseFixedDistance ? 0 : speedFrac * CHASE_MAX_SPEED_OFFSET_M;

    if (!chaseState.initialized) {
      chaseState.yaw = pose.yaw;
      chaseState.speedOffset = targetSpeedOffset;
      chaseState.initialized = true;
    } else {
      const yawDiff = shortestAngleDiff(chaseState.yaw, pose.yaw);
      chaseState.yaw += yawDiff * (1 - Math.exp(-5.5 * clampedDt));
      chaseState.speedOffset +=
        (targetSpeedOffset - chaseState.speedOffset) * (1 - Math.exp(-8.0 * clampedDt));
    }

    const chaseDist = CHASE_BASE_DISTANCE_M + chaseState.speedOffset;
    _quat.setFromAxisAngle(_up, chaseState.yaw);
    _origin.set(pose.position[0], pose.position[1], pose.position[2]);

    camera.position.set(0, CHASE_HEIGHT_M, chaseDist).applyQuaternion(_quat).add(_origin);
    _target.set(0, 0.72, -6.5).applyQuaternion(_quat).add(_origin);
    camera.up.set(0, 1, 0);
    camera.lookAt(_target);

    let activeFov = chaseFov;
    if (camera instanceof THREE.PerspectiveCamera) {
      activeFov = chaseFov + (chaseFixedDistance ? 0 : speedFrac * CHASE_MAX_DYNAMIC_FOV_DEG);
      let projDirty = false;
      if (Math.abs(camera.fov - activeFov) > 0.02) {
        camera.fov = activeFov;
        projDirty = true;
      }
      if (Math.abs(camera.near - 0.15) > 0.005 || Math.abs(camera.far - 3500) > 1) {
        camera.near = 0.15;
        camera.far = 3500;
        projDirty = true;
      }
      if (projDirty) camera.updateProjectionMatrix();
    }

    const horizDist = Math.hypot(
      camera.position.x - pose.position[0],
      camera.position.z - pose.position[2],
    );
    liveCameraDebug.configuredDistanceM = chaseDist;
    liveCameraDebug.actualHorizontalDistanceM = horizDist;
    liveCameraDebug.actual3dDistanceM = camera.position.distanceTo(_origin);
    liveCameraDebug.cameraHeightM = camera.position.y - pose.position[1];
    liveCameraDebug.currentVerticalFovDeg = activeFov;
    liveCameraDebug.speedOffsetM = chaseState.speedOffset;
    liveCameraDebug.vehicleSpeedKmh = pose.speedMs * 3.6;
    liveCameraDebug.cameraHeadingRad = chaseState.yaw;
    liveSyncDiagnostics.actualChaseDist = horizDist;
  }
}

/**
 * Manages camera mode transitions, per-mode FOV initialization,
 * and OrbitControls exclusively in Car Inspection mode.
 */
export interface CameraRigProps {
  sessionMode?: 'free-practice' | 'quick-race';
}

export const CameraRig = memo(function CameraRig({
  sessionMode = 'free-practice',
}: CameraRigProps) {
  const { camera } = useThree();
  const cockpitFov = useSettingsStore((state) => state.cockpitFov);
  const chaseFov = useSettingsStore((state) => state.chaseFov);
  const cameraPreset = useSettingsStore((state) => state.cameraPreset);
  const inspectionCamera = useSessionStore((state) => state.inspectionCamera);
  const setInspectionCamera = useSessionStore((state) => state.setInspectionCamera);

  const orbitRef = useRef<OrbitControlsImpl>(null);
  const scratchQuat = useMemo(() => new THREE.Quaternion(), []);
  const scratchOrigin = useMemo(() => new THREE.Vector3(), []);
  const scratchTarget = useMemo(() => new THREE.Vector3(), []);
  const upAxis = useMemo(() => new THREE.Vector3(0, 1, 0), []);

  useEffect(() => {
    if (sessionMode === 'free-practice') {
      setInspectionCamera(cameraPreset);
    }
  }, [cameraPreset, sessionMode, setInspectionCamera]);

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

  useFrame(() => {
    if (inspectionCamera === 'car-inspection' && orbitRef.current) {
      const [px, py, pz] = liveVehiclePose.position;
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
});
