import { useEffect, useMemo, useRef } from 'react';
import { OrbitControls } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { GAME_CONFIG } from '@/data/gameConfig';
import { buildTrackData } from '@/game/track/TrackBuilder';
import { TRACK_CONFIG } from '@/game/track/TrackConfig';
import { getLocalCockpitMount } from '@/game/vehicle/VehicleMounts';
import { liveVehiclePose, useSessionStore } from '@/store/useSessionStore';
import { useSettingsStore } from '@/store/useSettingsStore';

/**
 * Synchronizes the R3F PerspectiveCamera with user vertical FOV, inspection cameras,
 * dynamic cockpit camera (G-force movement + vibration), and damped chase camera.
 */
export function CameraRig() {
  const { camera } = useThree();
  const cockpitFov = useSettingsStore((state) => state.cockpitFov);
  const cameraPreset = useSettingsStore((state) => state.cameraPreset);
  const cameraVibration = useSettingsStore((state) => state.cameraVibration);
  const inspectionCamera = useSessionStore((state) => state.inspectionCamera);
  const setInspectionCamera = useSessionStore((state) => state.setInspectionCamera);
  const cockpitDebugOverrides = useSessionStore((state) => state.cockpitDebugOverrides);
  const trackData = useMemo(() => buildTrackData(TRACK_CONFIG), []);

  const orbitRef = useRef<OrbitControlsImpl>(null);
  const chasePosRef = useRef(new THREE.Vector3());
  const chaseLookRef = useRef(new THREE.Vector3());
  const chaseInitializedRef = useRef(false);

  // Reusable scratch vectors to avoid per-frame allocations
  const scratchQuat = useMemo(() => new THREE.Quaternion(), []);
  const scratchEuler = useMemo(() => new THREE.Euler(0, 0, 0, 'YXZ'), []);
  const scratchOrigin = useMemo(() => new THREE.Vector3(), []);
  const scratchPos = useMemo(() => new THREE.Vector3(), []);
  const scratchTarget = useMemo(() => new THREE.Vector3(), []);

  useEffect(() => {
    setInspectionCamera(cameraPreset);
  }, [cameraPreset, setInspectionCamera]);

  useEffect(() => {
    if (inspectionCamera !== 'cockpit' && inspectionCamera !== 'chase') {
      if (inspectionCamera === 'car-inspection') {
        const [px, py, pz] = liveVehiclePose.position;
        const mount = GAME_CONFIG.cameraMounts['car-inspection'];
        scratchOrigin.set(px, py, pz);
        scratchQuat.setFromAxisAngle(new THREE.Vector3(0, 1, 0), liveVehiclePose.yaw);
        camera.position.set(...mount.position).applyQuaternion(scratchQuat).add(scratchOrigin);
        camera.lookAt(
          scratchTarget.set(...mount.target).applyQuaternion(scratchQuat).add(scratchOrigin),
        );
      } else {
        const mount = GAME_CONFIG.cameraMounts[inspectionCamera];
        camera.position.set(...mount.position);
        camera.lookAt(scratchTarget.set(...mount.target));
      }
    } else {
      chaseInitializedRef.current = false;
    }

    if (camera instanceof THREE.PerspectiveCamera) {
      camera.fov = cockpitFov;
      camera.near =
        inspectionCamera === 'overview'
          ? 8
          : inspectionCamera === 'cockpit'
            ? 0.08
            : inspectionCamera === 'car-inspection' || inspectionCamera === 'chase'
              ? 0.12
              : 0.35;
      camera.far = 2600;
      camera.updateProjectionMatrix();
    }
  }, [camera, cockpitFov, inspectionCamera, trackData, scratchOrigin, scratchQuat, scratchTarget]);

  useFrame((state, delta) => {
    const [px, py, pz] = liveVehiclePose.position;
    scratchOrigin.set(px, py, pz);

    if (inspectionCamera === 'cockpit') {
      const local = getLocalCockpitMount(cockpitDebugOverrides);

      // Subtle G-force head movement (clamped to prevent clipping into halo/wheel)
      const gSurge = THREE.MathUtils.clamp(-liveVehiclePose.longitudinalG * 0.012, -0.02, 0.025);
      const gSway = THREE.MathUtils.clamp(-liveVehiclePose.lateralG * 0.016, -0.03, 0.03);
      const speedFrac = Math.min(1, liveVehiclePose.speedMs / 80);
      const t = state.clock.elapsedTime;
      const vibAmp = cameraVibration * speedFrac * 0.0025;
      const vibX = Math.sin(t * 43) * vibAmp;
      const vibY = Math.cos(t * 59) * vibAmp;

      scratchEuler.set(liveVehiclePose.pitchRad, liveVehiclePose.yaw, liveVehiclePose.rollRad, 'YXZ');
      scratchQuat.setFromEuler(scratchEuler);

      scratchPos
        .set(local.position.x + gSway + vibX, local.position.y + vibY, local.position.z + gSurge)
        .applyQuaternion(scratchQuat)
        .add(scratchOrigin);

      scratchTarget
        .set(local.target.x + gSway * 2, local.target.y + vibY * 2, local.target.z)
        .applyQuaternion(scratchQuat)
        .add(scratchOrigin);

      camera.position.copy(scratchPos);
      camera.lookAt(scratchTarget);
    } else if (inspectionCamera === 'chase') {
      scratchQuat.setFromAxisAngle(new THREE.Vector3(0, 1, 0), liveVehiclePose.yaw);
      const chaseMount = GAME_CONFIG.cameraMounts.chase;

      scratchPos.set(...chaseMount.position).applyQuaternion(scratchQuat).add(scratchOrigin);
      scratchTarget.set(...chaseMount.target).applyQuaternion(scratchQuat).add(scratchOrigin);

      if (!chaseInitializedRef.current) {
        chasePosRef.current.copy(scratchPos);
        chaseLookRef.current.copy(scratchTarget);
        chaseInitializedRef.current = true;
      } else {
        const smooth = 1 - Math.exp(-10 * delta);
        chasePosRef.current.lerp(scratchPos, smooth);
        chaseLookRef.current.lerp(scratchTarget, smooth);
      }

      camera.position.copy(chasePosRef.current);
      camera.lookAt(chaseLookRef.current);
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
