import {
  forwardRef,
  memo,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
} from 'react';
import * as THREE from 'three';
import { useSessionStore } from '@/store/useSessionStore';
import { useSettingsStore } from '@/store/useSettingsStore';
import type { VehicleRigRefs } from './types';
import { VehicleAerodynamics } from './VehicleAerodynamics';
import { VehicleChassis } from './VehicleChassis';
import { VehicleCockpit } from './VehicleCockpit';
import { VEHICLE_CONFIG } from './VehicleConfig';
import { VehicleDebugMarkers } from './VehicleDebugMarkers';
import { VehicleHalo } from './VehicleHalo';
import {
  createVehicleMaterials,
  disposeVehicleMaterials,
  type VehicleLiveryColors,
} from './VehicleMaterials';
import { getLocalCockpitMount } from './VehicleMounts';
import { VehicleSuspension } from './VehicleSuspension';
import { VehicleWheel } from './VehicleWheel';

export interface FormulaCarProps {
  initialPosition?: [number, number, number];
  initialRotationY?: number;
  livery?: VehicleLiveryColors;
}

/**
 * Modular AV-01 Formula racing car assembly.
 * Transform ownership belongs exclusively to the physics/render coordinator;
 * JSX props only set initial spawn transform on mount so React reconciles never
 * overwrite live chassis transforms.
 */
export const FormulaCar = memo(
  forwardRef<VehicleRigRefs, FormulaCarProps>(function FormulaCar(
    { initialPosition = [0, 0, 0], initialRotationY = 0, livery },
    ref,
  ) {
    const shadowsEnabled = useSettingsStore((state) => state.shadowsEnabled);
    const debugOverlayEnabled = useSessionStore((state) => state.debugOverlayEnabled);
    const cockpitDebugOverrides = useSessionStore((state) => state.cockpitDebugOverrides);
    const liveryPrimary = livery?.primaryColor;
    const liveryAccent = livery?.accentColor;
    const materials = useMemo(
      () =>
        createVehicleMaterials(
          liveryPrimary && liveryAccent
            ? { primaryColor: liveryPrimary, accentColor: liveryAccent }
            : undefined,
        ),
      [liveryPrimary, liveryAccent],
    );

    useEffect(() => {
      return () => {
        disposeVehicleMaterials(materials);
      };
    }, [materials]);

    const chassisRootRef = useRef<THREE.Group>(null);
    const driverEyeMountRef = useRef<THREE.Object3D>(null);
    const flSteerRef = useRef<THREE.Group>(null);
    const frSteerRef = useRef<THREE.Group>(null);
    const flSpinRef = useRef<THREE.Group>(null);
    const frSpinRef = useRef<THREE.Group>(null);
    const rlSpinRef = useRef<THREE.Group>(null);
    const rrSpinRef = useRef<THREE.Group>(null);
    const steeringWheelRef = useRef<THREE.Group>(null);
    const rearWingFlapRef = useRef<THREE.Group>(null);
    const mirrorCameraLeftRef = useRef<THREE.Group>(null);
    const mirrorCameraRightRef = useRef<THREE.Group>(null);

    // Apply initial spawn transform once on mount (never via reactive JSX props)
    useLayoutEffect(() => {
      if (chassisRootRef.current) {
        chassisRootRef.current.position.set(...initialPosition);
        chassisRootRef.current.rotation.set(0, initialRotationY, 0, 'YXZ');
        chassisRootRef.current.updateMatrixWorld(true);
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Keep local driver-eye Object3D mount synchronized with cockpit calibration overrides.
    // Vehicle forward is -Z and Three.js cameras look down local -Z, so local yaw=0, roll=0
    // aims straight ahead along the vehicle centerline with exact local pitch.
    useLayoutEffect(() => {
      const mount = driverEyeMountRef.current;
      if (!mount) return;
      const local = getLocalCockpitMount(cockpitDebugOverrides);
      const pitchDeg =
        cockpitDebugOverrides?.pitchDeg ?? VEHICLE_CONFIG.mounts.cockpitCameraPitchDeg;
      mount.position.copy(local.position);
      mount.rotation.set(THREE.MathUtils.degToRad(pitchDeg), 0, 0, 'YXZ');
    }, [cockpitDebugOverrides]);

    useImperativeHandle(
      ref,
      () => ({
        chassisRoot: chassisRootRef.current,
        driverEyeMount: driverEyeMountRef.current,
        frontLeftSteer: flSteerRef.current,
        frontRightSteer: frSteerRef.current,
        wheelSpin: {
          fl: flSpinRef.current,
          fr: frSpinRef.current,
          rl: rlSpinRef.current,
          rr: rrSpinRef.current,
        },
        steeringWheel: steeringWheelRef.current,
        rearWingFlap: rearWingFlapRef.current,
        mirrorCameraLeft: mirrorCameraLeftRef.current,
        mirrorCameraRight: mirrorCameraRightRef.current,
        mirrorLeftMaterial: materials.mirrorLeft,
        mirrorRightMaterial: materials.mirrorRight,
        brakeLightMaterial: materials.brakeLight,
      }),
      [materials],
    );

    return (
      <group ref={chassisRootRef} name={VEHICLE_CONFIG.id}>
        {/* Dedicated driver-eye Object3D mount attached directly to visual chassis */}
        <object3D ref={driverEyeMountRef} name="driver-eye-mount" />

        <VehicleChassis materials={materials} shadowsEnabled={shadowsEnabled} />
        <VehicleAerodynamics
          materials={materials}
          shadowsEnabled={shadowsEnabled}
          rearWingFlapRef={rearWingFlapRef}
        />
        <VehicleCockpit
          materials={materials}
          shadowsEnabled={shadowsEnabled}
          steeringWheelRef={steeringWheelRef}
        />
        <VehicleHalo
          materials={materials}
          shadowsEnabled={shadowsEnabled}
          mirrorCameraLeftRef={mirrorCameraLeftRef}
          mirrorCameraRightRef={mirrorCameraRightRef}
        />
        <VehicleSuspension materials={materials} shadowsEnabled={shadowsEnabled} />

        <VehicleWheel
          config={VEHICLE_CONFIG.wheels.fl}
          materials={materials}
          shadowsEnabled={shadowsEnabled}
          steerRef={flSteerRef}
          spinRef={flSpinRef}
        />
        <VehicleWheel
          config={VEHICLE_CONFIG.wheels.fr}
          materials={materials}
          shadowsEnabled={shadowsEnabled}
          steerRef={frSteerRef}
          spinRef={frSpinRef}
        />
        <VehicleWheel
          config={VEHICLE_CONFIG.wheels.rl}
          materials={materials}
          shadowsEnabled={shadowsEnabled}
          spinRef={rlSpinRef}
        />
        <VehicleWheel
          config={VEHICLE_CONFIG.wheels.rr}
          materials={materials}
          shadowsEnabled={shadowsEnabled}
          spinRef={rrSpinRef}
        />

        {debugOverlayEnabled && <VehicleDebugMarkers overrides={cockpitDebugOverrides} />}
      </group>
    );
  }),
);
