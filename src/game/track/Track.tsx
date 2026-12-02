import { memo, useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import type { InspectionCameraMode } from '@/data/gameConfig';
import {
  type ChaseRuntimeState,
  updateDrivenCamera,
} from '@/game/engine/CameraRig';
import { InputManager } from '@/game/physics/InputManager';
import { VehiclePhysicsEngine } from '@/game/physics/VehiclePhysicsEngine';
import { FormulaCar } from '@/game/vehicle/FormulaCar';
import type { VehicleRigRefs } from '@/game/vehicle/types';
import {
  liveSyncDiagnostics,
  liveVehiclePose,
  useSessionStore,
} from '@/store/useSessionStore';
import { useSettingsStore } from '@/store/useSettingsStore';
import { audioManager } from '@/game/audio/AudioManager';
import { PitLane } from './PitLane';
import { RacingLine3D } from './RacingLine3D';
import { TrackBarriers } from './TrackBarriers';
import { buildTrackData } from './TrackBuilder';
import { TRACK_CONFIG } from './TrackConfig';
import { TrackEnvironment } from './TrackEnvironment';
import { TrackKerbs } from './TrackKerbs';
import { TrackSurface } from './TrackSurface';

const CAMERA_CYCLE_ORDER: InspectionCameraMode[] = [
  'cockpit',
  'chase',
  'car-inspection',
  'main-straight',
  'hairpin',
  'pit-lane',
  'overview',
];

/**
 * Complete 3D Grand Prix circuit assembly & single authoritative simulation-to-render
 * coordinator. Executes in strict order every frame:
 *   1. Read input -> 2. Fixed-timestep physics -> 3. Authoritative render pose ->
 *   4. Apply vehicle transforms -> 5. updateMatrixWorld -> 6. Update camera ->
 *   7. Auxiliary displays & diagnostics -> 8. Throttled HUD telemetry.
 */
export const Track = memo(function Track() {
  const trackData = useMemo(() => buildTrackData(TRACK_CONFIG), []);
  const carRef = useRef<VehicleRigRefs>(null);

  const isPaused = useSessionStore((s) => s.isPaused);
  const resetSignal = useSessionStore((s) => s.resetSignal);
  const setTelemetry = useSessionStore((s) => s.setTelemetry);
  const setIsPaused = useSessionStore((s) => s.setIsPaused);
  const setInspectionCamera = useSessionStore((s) => s.setInspectionCamera);

  const transmissionMode = useSettingsStore((s) => s.transmissionMode);
  const absEnabled = useSettingsStore((s) => s.absEnabled);
  const tcEnabled = useSettingsStore((s) => s.tcEnabled);
  const steeringSensitivity = useSettingsStore((s) => s.steeringSensitivity);
  const assistPreset = useSettingsStore((s) => s.assistPreset);
  const steeringAssist = useSettingsStore((s) => s.steeringAssist);
  const brakingAssist = useSettingsStore((s) => s.brakingAssist);
  const throttleAssist = useSettingsStore((s) => s.throttleAssist);
  const stabilityControl = useSettingsStore((s) => s.stabilityControl);
  const assistStrength = useSettingsStore((s) => s.assistStrength);
  const assistManualOverride = useSettingsStore((s) => s.assistManualOverride);

  const physics = useMemo(() => new VehiclePhysicsEngine(trackData), [trackData]);
  const inputManager = useMemo(() => new InputManager(), []);
  const hudTimerRef = useRef(0);
  const renderFrameRef = useRef(0);
  const camForwardRef = useRef(new THREE.Vector3());
  const camUpRef = useRef(new THREE.Vector3());
  const chaseStateRef = useRef<ChaseRuntimeState>({
    initialized: false,
    yaw: trackData.carSpawn.rotationY,
    speedOffset: 0,
  });

  useEffect(() => {
    physics.setTransmissionMode(transmissionMode);
  }, [physics, transmissionMode]);

  useEffect(() => {
    physics.setAssists(absEnabled, tcEnabled);
  }, [physics, absEnabled, tcEnabled]);

  useEffect(() => {
    physics.setDrivingAssistSettings({
      preset: assistPreset,
      steering: steeringAssist,
      braking: brakingAssist,
      throttle: throttleAssist,
      stabilityControl,
      correctionStrength: assistStrength,
      manualOverride: assistManualOverride,
    });
  }, [
    physics,
    assistPreset,
    steeringAssist,
    brakingAssist,
    throttleAssist,
    stabilityControl,
    assistStrength,
    assistManualOverride,
  ]);

  useEffect(() => {
    inputManager.setSteeringSensitivity(steeringSensitivity);
  }, [inputManager, steeringSensitivity]);

  useEffect(() => {
    if (resetSignal > 0) {
      physics.resetToGrid();
      inputManager.reset();
      chaseStateRef.current.initialized = false;
    }
  }, [physics, inputManager, resetSignal]);

  useEffect(() => {
    inputManager.setCallbacks({
      onUpshift: () => physics.upshift(),
      onDownshift: () => physics.downshift(),
      onReset: () => {
        physics.resetToGrid();
        inputManager.reset();
        chaseStateRef.current.initialized = false;
      },
      onCameraCycle: () => {
        const current = useSessionStore.getState().inspectionCamera;
        const idx = CAMERA_CYCLE_ORDER.indexOf(current);
        const next = CAMERA_CYCLE_ORDER[(idx + 1) % CAMERA_CYCLE_ORDER.length];
        chaseStateRef.current.initialized = false;
        setInspectionCamera(next);
      },
      onPauseToggle: () => {
        setIsPaused(!useSessionStore.getState().isPaused);
      },
      onDeveloperToggle: () => {
        const current = useSettingsStore.getState().developerMode;
        useSettingsStore.getState().setDeveloperMode(!current);
      },
    });
    return inputManager.attach();
  }, [inputManager, physics, setInspectionCamera, setIsPaused]);

  useEffect(() => {
    const { position, rotationY } = trackData.carSpawn;
    liveVehiclePose.position = [...position];
    liveVehiclePose.yaw = rotationY;
    liveVehiclePose.pitchRad = 0;
    liveVehiclePose.rollRad = 0;
    liveVehiclePose.speedMs = 0;
    liveVehiclePose.longitudinalG = 0;
    liveVehiclePose.lateralG = 0;
  }, [trackData]);

  useFrame(({ camera }, delta) => {
    const sessionState = useSessionStore.getState();
    const settingsState = useSettingsStore.getState();

    if (isPaused) {
      updateDrivenCamera(
        camera,
        carRef.current,
        liveVehiclePose,
        sessionState.inspectionCamera,
        0,
        chaseStateRef.current,
        settingsState.cockpitFov,
        settingsState.chaseFov,
        settingsState.chaseFixedDistance,
      );
      return;
    }

    renderFrameRef.current += 1;

    // 1. Read input
    const inputs = inputManager.sample(delta, physics.getSpeedMs() * 3.6);

    // 2. Advance fixed-timestep physics
    const state = physics.stepFrame(delta, inputs);

    // 3. Calculate single authoritative render pose (interpolated vs raw diagnostic mode)
    const useRaw = sessionState.syncRenderMode === 'raw';
    const renderPos = useRaw ? state.rawPosition : state.position;

    liveVehiclePose.position[0] = renderPos[0];
    liveVehiclePose.position[1] = renderPos[1];
    liveVehiclePose.position[2] = renderPos[2];
    liveVehiclePose.quaternion[0] = state.quaternion[0];
    liveVehiclePose.quaternion[1] = state.quaternion[1];
    liveVehiclePose.quaternion[2] = state.quaternion[2];
    liveVehiclePose.quaternion[3] = state.quaternion[3];
    liveVehiclePose.yaw = state.yaw;
    liveVehiclePose.pitchRad = state.pitchRad;
    liveVehiclePose.rollRad = state.rollRad;
    liveVehiclePose.speedMs = state.speedMs;
    liveVehiclePose.longitudinalG = state.longitudinalG;
    liveVehiclePose.lateralG = state.lateralG;

    // 4. Apply visual vehicle transforms & 5. Update world matrices
    const rig = carRef.current;
    if (rig) {
      if (rig.chassisRoot) {
        rig.chassisRoot.position.set(renderPos[0], renderPos[1], renderPos[2]);
        if (useRaw) {
          rig.chassisRoot.rotation.set(state.pitchRad, state.yaw, state.rollRad, 'YXZ');
        } else {
          rig.chassisRoot.quaternion.set(
            state.quaternion[0],
            state.quaternion[1],
            state.quaternion[2],
            state.quaternion[3],
          );
        }
        rig.chassisRoot.updateMatrixWorld(true);
      }
      if (rig.frontLeftSteer) {
        rig.frontLeftSteer.rotation.y = state.wheels.fl.steerRad;
      }
      if (rig.frontRightSteer) {
        rig.frontRightSteer.rotation.y = state.wheels.fr.steerRad;
      }
      (['fl', 'fr', 'rl', 'rr'] as const).forEach((id) => {
        const spinGroup = rig.wheelSpin[id];
        if (spinGroup) {
          spinGroup.rotation.x = state.wheels[id].rotationRad;
          spinGroup.position.y = state.wheels[id].compressionMeters - 0.02;
        }
      });
      if (rig.steeringWheel) {
        rig.steeringWheel.rotation.z = state.steer * 1.35;
        const updateDisplay = rig.steeringWheel.userData.updateTelemetry as
          | ((speedKmh: number, gear: number, rpm: number) => void)
          | undefined;
        updateDisplay?.(state.speedKmh, state.gear, state.rpm);
      }
    }

    // 6. Synchronously update camera from authoritative chassis / pose
    updateDrivenCamera(
      camera,
      rig,
      liveVehiclePose,
      sessionState.inspectionCamera,
      delta,
      chaseStateRef.current,
      settingsState.cockpitFov,
      settingsState.chaseFov,
      settingsState.chaseFixedDistance,
    );

    // 6b. Update telemetry-driven racing audio without allocating per-frame objects
    camera.getWorldDirection(camForwardRef.current);
    camUpRef.current.set(0, 1, 0).applyQuaternion(camera.quaternion);
    audioManager.updateFromTelemetry(
      state,
      sessionState.inspectionCamera,
      camera.position,
      camForwardRef.current,
      camUpRef.current,
      delta,
    );

    // 7. Update runtime synchronization diagnostics
    liveSyncDiagnostics.renderFrame = renderFrameRef.current;
    liveSyncDiagnostics.physicsTick = state.physicsTick;
    liveSyncDiagnostics.substepsThisFrame = state.substepsThisFrame;
    liveSyncDiagnostics.fixedDt = state.fixedDt;
    liveSyncDiagnostics.renderDelta = delta;
    liveSyncDiagnostics.accumulator = state.accumulator;
    liveSyncDiagnostics.alpha = state.alpha;
    liveSyncDiagnostics.prevPhysicsPos = state.prevPosition;
    liveSyncDiagnostics.currPhysicsPos = state.rawPosition;
    liveSyncDiagnostics.interpRenderPos = state.position;
    if (rig?.chassisRoot) {
      liveSyncDiagnostics.actualChassisPos = [
        rig.chassisRoot.position.x,
        rig.chassisRoot.position.y,
        rig.chassisRoot.position.z,
      ];
    }
    liveSyncDiagnostics.cameraWorldPos = [
      camera.position.x,
      camera.position.y,
      camera.position.z,
    ];
    liveSyncDiagnostics.speedKmh = state.speedKmh;
    liveSyncDiagnostics.frameTimeMs = delta * 1000;

    // 8. Throttled HUD telemetry updates (~20 Hz, isolated from GameCanvas)
    hudTimerRef.current += delta;
    if (hudTimerRef.current >= 0.05) {
      hudTimerRef.current = 0;
      setTelemetry(state);
    }
  });

  return (
    <group name="apex-valley-circuit">
      <TrackEnvironment />
      <TrackSurface trackData={trackData} />
      <RacingLine3D trackData={trackData} />
      <TrackKerbs trackData={trackData} />
      <TrackBarriers trackData={trackData} />
      <PitLane trackData={trackData} />
      <FormulaCar
        ref={carRef}
        initialPosition={trackData.carSpawn.position}
        initialRotationY={trackData.carSpawn.rotationY}
      />
    </group>
  );
});
