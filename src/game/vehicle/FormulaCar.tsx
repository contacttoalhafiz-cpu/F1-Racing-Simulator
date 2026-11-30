import { useEffect, useImperativeHandle, useMemo, useRef, forwardRef } from 'react';
import type * as THREE from 'three';
import { useSessionStore } from '@/store/useSessionStore';
import { useSettingsStore } from '@/store/useSettingsStore';
import type { VehicleRigRefs } from './types';
import { VehicleAerodynamics } from './VehicleAerodynamics';
import { VehicleChassis } from './VehicleChassis';
import { VehicleCockpit } from './VehicleCockpit';
import { VEHICLE_CONFIG } from './VehicleConfig';
import { VehicleDebugMarkers } from './VehicleDebugMarkers';
import { VehicleHalo } from './VehicleHalo';
import { createVehicleMaterials, disposeVehicleMaterials } from './VehicleMaterials';
import { VehicleSuspension } from './VehicleSuspension';
import { VehicleWheel } from './VehicleWheel';

export interface FormulaCarProps {
  position?: [number, number, number];
  rotationY?: number;
}

/**
 * Modular AV-01 Formula racing car assembly.
 * Exposes VehicleRigRefs for future physics, steering, wheel rotation,
 * and active aero integration, decoupling simulation from visual geometry
 * so procedural meshes can later be swapped for a GLTF/GLB asset.
 */
export const FormulaCar = forwardRef<VehicleRigRefs, FormulaCarProps>(function FormulaCar(
  { position = [0, 0, 0], rotationY = 0 },
  ref,
) {
  const shadowsEnabled = useSettingsStore((state) => state.shadowsEnabled);
  const debugOverlayEnabled = useSessionStore((state) => state.debugOverlayEnabled);
  const cockpitDebugOverrides = useSessionStore((state) => state.cockpitDebugOverrides);
  const materials = useMemo(() => createVehicleMaterials(), []);

  useEffect(() => {
    return () => {
      disposeVehicleMaterials(materials);
    };
  }, [materials]);

  const chassisRootRef = useRef<THREE.Group>(null);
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

  useImperativeHandle(
    ref,
    () => ({
      chassisRoot: chassisRootRef.current,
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
    }),
    [],
  );

  return (
    <group
      ref={chassisRootRef}
      position={position}
      rotation={[0, rotationY, 0]}
      name={VEHICLE_CONFIG.id}
    >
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
});
