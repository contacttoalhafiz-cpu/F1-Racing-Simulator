import { useEffect, useMemo, useRef } from 'react';
import { OrbitControls } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { GAME_CONFIG, type InspectionCameraMode } from '@/data/gameConfig';
import { getLocalCockpitMount } from '@/game/vehicle/VehicleMounts';
import { liveVehiclePose, useSessionStore } from '@/store/useSessionStore';
import { useSettingsStore } from '@/store/useSettingsStore';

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
 * Synchronizes the R3F PerspectiveCamera with per-mode vertical FOVs,
 * fixed driver-eye cockpit mount, decoupled motorsport chase camera,
 * and track/car inspection cameras.
 */
export function CameraRig() {
  const { camera } = useThree();
  const cockpitFov = useSettingsStore((state) => state.cockpitFov);
  const chaseFov = useSettingsStore((state) => state.chaseFov);
  const cockpitHeadMovement = useSettingsStore((state) => state.cockpitHeadMovement);
  const cameraPreset = useSettingsStore((state) => state.cameraPreset);
  const cameraVibration = useSettingsStore((state) => state.cameraVibration);
  const inspectionCamera = useSessionStore((state) => state.inspectionCamera);
  const setInspectionCamera = useSessionStore((state) => state.setInspectionCamera);
  const cockpitDebugOverrides = useSessionStore((state) => state.cockpitDebugOverrides);

  const orbitRef = useRef<OrbitControlsImpl>(null);
  const chaseYawRef = useRef(0);
  const chasePosRef = useRef(new THREE.Vector3());
  const chaseLookRef = useRef(new THREE.Vector3());
  const chaseInitializedRef = useRef(false);

  const scratchQuat = useMemo(() => new THREE.Quaternion(), []);
  const scratchEuler = useMemo(() => new THREE.Euler(0, 0, 0, 'YXZ'), []);
  const scratchOrigin = useMemo(() => new THREE.Vector3(), []);
  const scratchPos = useMemo(() => new THREE.Vector3(), []);
  const scratchTarget = useMemo(() => new THREE.Vector3(), []);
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
      camera.lookAt(
        scratchTarget.set(...mount.target).applyQuaternion(scratchQuat).add(scratchOrigin),
      );
    } else if (inspectionCamera !== 'cockpit' && inspectionCamera !== 'chase') {
      const mount = GAME_CONFIG.cameraMounts[inspectionCamera];
      camera.position.set(...mount.position);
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

  useFrame((state, delta) => {
    const [px, py, pz] = liveVehiclePose.position;
    scratchOrigin.set(px, py, pz);

    if (inspectionCamera === 'cockpit') {
      const local = getLocalCockpitMount(cockpitDebugOverrides);

      // Rigid driver-eye mount by default; optional subtle head sway only if enabled
      let swayX = 0;
      let swayY = 0;
      if (cockpitHeadMovement) {
        const speedFrac = Math.min(1, liveVehiclePose.speedMs / 80);
        const t = state.clock.elapsedTime;
        const vibAmp = cameraVibration * speedFrac * 0.0018;
        swayX = THREE.MathUtils.clamp(-liveVehiclePose.lateralG * 0.012, -0.02, 0.02) + Math.sin(t * 43) * vibAmp;
        swayY = Math.cos(t * 59) * vibAmp;
      }

      scratchEuler.set(liveVehiclePose.pitchRad, liveVehiclePose.yaw, liveVehiclePose.rollRad, 'YXZ');
      scratchQuat.setFromEuler(scratchEuler);

      scratchPos
        .set(local.position.x + swayX, local.position.y + swayY, local.position.z)
        .applyQuaternion(scratchQuat)
        .add(scratchOrigin);

      scratchTarget
        .set(local.target.x + swayX, local.target.y + swayY, local.target.z)
        .applyQuaternion(scratchQuat)
        .add(scratchOrigin);

      camera.position.copy(scratchPos);
      camera.up.set(0, 1, 0);
      camera.lookAt(scratchTarget);
    } else if (inspectionCamera === 'chase') {
      const clampedDt = Math.min(0.05, delta);
      const speedFrac = Math.min(1, liveVehiclePose.speedMs / 85);

      if (!chaseInitializedRef.current) {
        chaseYawRef.current = liveVehiclePose.yaw;
      } else {
        // Decoupled, shortest-path heading interpolation prevents wild spin with chassis
        const yawDiff = shortestAngleDiff(chaseYawRef.current, liveVehiclePose.yaw);
        const yawAlpha = 1 - Math.exp(-4.2 * clampedDt);
        chaseYawRef.current += yawDiff * yawAlpha;
      }

      scratchQuat.setFromAxisAngle(upAxis, chaseYawRef.current);

      // Base 5.5m behind car + max 0.8m subtle speed offset
      const chaseDist = 5.5 + speedFrac * 0.8;
      const chaseHeight = 1.95;

      scratchPos.set(0, chaseHeight, chaseDist).applyQuaternion(scratchQuat).add(scratchOrigin);
      scratchTarget.set(0, 0.72, -6.5).applyQuaternion(scratchQuat).add(scratchOrigin);

      if (!chaseInitializedRef.current) {
        chasePosRef.current.copy(scratchPos);
        chaseLookRef.current.copy(scratchTarget);
        chaseInitializedRef.current = true;
      } else {
        const posAlpha = 1 - Math.exp(-10 * clampedDt);
        const lookAlpha = 1 - Math.exp(-12 * clampedDt);
        chasePosRef.current.lerp(scratchPos, posAlpha);
        chaseLookRef.current.lerp(scratchTarget, lookAlpha);
      }

      camera.position.copy(chasePosRef.current);
      camera.up.set(0, 1, 0);
      camera.lookAt(chaseLookRef.current);

      // Subtle dynamic FOV (+0° to +4° max) for natural sense of speed
      if (camera instanceof THREE.PerspectiveCamera) {
        const targetFov = chaseFov + speedFrac * 4.0;
        if (Math.abs(camera.fov - targetFov) > 0.05) {
          camera.fov = targetFov;
          camera.updateProjectionMatrix();
        }
      }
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
