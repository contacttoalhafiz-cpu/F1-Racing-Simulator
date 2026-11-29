import { useEffect, useMemo, useRef } from 'react';
import type * as THREE from 'three';
import { useSettingsStore } from '@/store/useSettingsStore';
import { VehicleAerodynamics } from './VehicleAerodynamics';
import { VehicleChassis } from './VehicleChassis';
import { VehicleCockpit } from './VehicleCockpit';
import { VEHICLE_CONFIG } from './VehicleConfig';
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
 * Exposes independent transform groups for steering, wheel rotation,
 * steering wheel, and rear wing flap for future physics integration.
 */
export function FormulaCar({
  position = [0, 0, 0],
  rotationY = 0,
}: FormulaCarProps) {
  const shadowsEnabled = useSettingsStore((state) => state.shadowsEnabled);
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
      <VehicleHalo materials={materials} shadowsEnabled={shadowsEnabled} />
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
    </group>
  );
}
