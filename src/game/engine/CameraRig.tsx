import { useEffect, useMemo } from 'react';
import { OrbitControls } from '@react-three/drei';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { GAME_CONFIG } from '@/data/gameConfig';
import { buildTrackData } from '@/game/track/TrackBuilder';
import { TRACK_CONFIG } from '@/game/track/TrackConfig';
import { getWorldCockpitMount } from '@/game/vehicle/VehicleMounts';
import { useSessionStore } from '@/store/useSessionStore';
import { useSettingsStore } from '@/store/useSettingsStore';

/**
 * Synchronizes the R3F PerspectiveCamera with user vertical FOV and inspection camera mode.
 * Supports full circuit overview, trackside views, static cockpit mount,
 * and interactive OrbitControls exclusively in Car Inspection mode.
 */
export function CameraRig() {
  const { camera } = useThree();
  const cockpitFov = useSettingsStore((state) => state.cockpitFov);
  const cameraPreset = useSettingsStore((state) => state.cameraPreset);
  const inspectionCamera = useSessionStore((state) => state.inspectionCamera);
  const setInspectionCamera = useSessionStore((state) => state.setInspectionCamera);
  const cockpitDebugOverrides = useSessionStore((state) => state.cockpitDebugOverrides);
  const trackData = useMemo(() => buildTrackData(TRACK_CONFIG), []);

  useEffect(() => {
    setInspectionCamera(cameraPreset);
  }, [cameraPreset, setInspectionCamera]);

  const carInspectionTarget = useMemo(() => {
    const [x, y, z] = trackData.carSpawn.position;
    return [x, y + 0.48, z] as [number, number, number];
  }, [trackData.carSpawn.position]);

  useEffect(() => {
    if (inspectionCamera === 'cockpit') {
      const { position, target } = getWorldCockpitMount(
        trackData.carSpawn.position,
        trackData.carSpawn.rotationY,
        cockpitDebugOverrides,
      );
      camera.position.copy(position);
      camera.lookAt(target);
    } else if (inspectionCamera === 'car-inspection') {
      const { position, rotationY } = trackData.carSpawn;
      const mount = GAME_CONFIG.cameraMounts['car-inspection'];
      const carOrigin = new THREE.Vector3(...position);
      const yawQuat = new THREE.Quaternion().setFromAxisAngle(
        new THREE.Vector3(0, 1, 0),
        rotationY,
      );
      const worldPos = new THREE.Vector3(...mount.position)
        .applyQuaternion(yawQuat)
        .add(carOrigin);
      const worldTarget = new THREE.Vector3(...mount.target)
        .applyQuaternion(yawQuat)
        .add(carOrigin);

      camera.position.copy(worldPos);
      camera.lookAt(worldTarget);
    } else {
      const mount = GAME_CONFIG.cameraMounts[inspectionCamera];
      camera.position.set(...mount.position);
      camera.lookAt(new THREE.Vector3(...mount.target));
    }

    if (camera instanceof THREE.PerspectiveCamera) {
      camera.fov = cockpitFov;
      camera.near =
        inspectionCamera === 'overview'
          ? 8
          : inspectionCamera === 'cockpit'
            ? 0.08
            : inspectionCamera === 'car-inspection'
              ? 0.15
              : 0.35;
      camera.far = 3200;
      camera.updateProjectionMatrix();
    }
  }, [camera, cockpitFov, inspectionCamera, trackData, cockpitDebugOverrides]);

  if (inspectionCamera === 'car-inspection') {
    return (
      <OrbitControls
        target={carInspectionTarget}
        enablePan={false}
        minDistance={2.8}
        maxDistance={16}
        maxPolarAngle={Math.PI * 0.485}
      />
    );
  }

  return null;
}
