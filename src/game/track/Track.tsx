import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import type { InspectionCameraMode } from '@/data/gameConfig';
import { InputManager } from '@/game/physics/InputManager';
import { VehiclePhysicsEngine } from '@/game/physics/VehiclePhysicsEngine';
import { FormulaCar } from '@/game/vehicle/FormulaCar';
import type { VehicleRigRefs } from '@/game/vehicle/types';
import { liveVehiclePose, useSessionStore } from '@/store/useSessionStore';
import { useSettingsStore } from '@/store/useSettingsStore';
import { PitLane } from './PitLane';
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
 * Complete 3D Grand Prix circuit assembly with fixed-timestep vehicle physics,
 * keyboard/gamepad input handling, and live AV-01 visual integration.
 */
export function Track() {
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

  const physics = useMemo(() => new VehiclePhysicsEngine(trackData), [trackData]);
  const inputManager = useMemo(() => new InputManager(), []);
  const hudTimerRef = useRef(0);

  // Sync settings to physics & input manager
  useEffect(() => {
    physics.setTransmissionMode(transmissionMode);
  }, [physics, transmissionMode]);

  useEffect(() => {
    physics.setAssists(absEnabled, tcEnabled);
  }, [physics, absEnabled, tcEnabled]);

  useEffect(() => {
    inputManager.setSteeringSensitivity(steeringSensitivity);
  }, [inputManager, steeringSensitivity]);

  // Handle reset button / signal
  useEffect(() => {
    if (resetSignal > 0) {
      physics.resetToGrid();
      inputManager.reset();
    }
  }, [physics, inputManager, resetSignal]);

  // Attach keyboard/gamepad listeners
  useEffect(() => {
    inputManager.setCallbacks({
      onUpshift: () => physics.upshift(),
      onDownshift: () => physics.downshift(),
      onReset: () => {
        physics.resetToGrid();
        inputManager.reset();
      },
      onCameraCycle: () => {
        const current = useSessionStore.getState().inspectionCamera;
        const idx = CAMERA_CYCLE_ORDER.indexOf(current);
        const next = CAMERA_CYCLE_ORDER[(idx + 1) % CAMERA_CYCLE_ORDER.length];
        setInspectionCamera(next);
      },
      onPauseToggle: () => {
        setIsPaused(!useSessionStore.getState().isPaused);
      },
    });
    return inputManager.attach();
  }, [inputManager, physics, setInspectionCamera, setIsPaused]);

  // Initialize shared pose on mount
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

  useFrame((_, delta) => {
    if (isPaused) return;

    const inputs = inputManager.sample(delta);
    const state = physics.stepFrame(delta, inputs);

    // Update shared pose for CameraRig (zero React re-renders)
    liveVehiclePose.position[0] = state.position[0];
    liveVehiclePose.position[1] = state.position[1];
    liveVehiclePose.position[2] = state.position[2];
    liveVehiclePose.yaw = state.yaw;
    liveVehiclePose.pitchRad = state.pitchRad;
    liveVehiclePose.rollRad = state.rollRad;
    liveVehiclePose.speedMs = state.speedMs;
    liveVehiclePose.longitudinalG = state.longitudinalG;
    liveVehiclePose.lateralG = state.lateralG;

    // Apply transforms directly to AV-01 Three.js rig refs
    const rig = carRef.current;
    if (rig) {
      if (rig.chassisRoot) {
        rig.chassisRoot.position.set(state.position[0], state.position[1], state.position[2]);
        rig.chassisRoot.rotation.set(state.pitchRad, state.yaw, state.rollRad, 'YXZ');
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

    // Throttle React HUD telemetry updates to ~20 Hz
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
      <TrackKerbs trackData={trackData} />
      <TrackBarriers trackData={trackData} />
      <PitLane trackData={trackData} />
      <FormulaCar
        ref={carRef}
        position={trackData.carSpawn.position}
        rotationY={trackData.carSpawn.rotationY}
      />
    </group>
  );
}
