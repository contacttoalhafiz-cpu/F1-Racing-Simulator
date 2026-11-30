import type { RefObject } from 'react';
import type * as THREE from 'three';
import { SteeringWheel } from './SteeringWheel';
import type { VehicleMaterialSet } from './VehicleMaterials';

interface VehicleCockpitProps {
  materials: VehicleMaterialSet;
  shadowsEnabled: boolean;
  steeringWheelRef?: RefObject<THREE.Group>;
}

/**
 * Open Formula cockpit cavity: carbon tub floor, interior padding,
 * reclined moulded driver seat, future driver animation anchors,
 * and mounted steering wheel.
 */
export function VehicleCockpit({
  materials,
  shadowsEnabled,
  steeringWheelRef,
}: VehicleCockpitProps) {
  return (
    <group name="vehicle-cockpit">
      {/* Recessed carbon cockpit tub floor */}
      <mesh position={[0, 0.15, -0.04]} material={materials.carbon} receiveShadow={shadowsEnabled}>
        <boxGeometry args={[0.42, 0.035, 0.94]} />
      </mesh>

      {/* Interior carbon tub sidewalls */}
      <mesh position={[-0.215, 0.34, -0.04]} material={materials.carbon} receiveShadow={shadowsEnabled}>
        <boxGeometry args={[0.025, 0.36, 0.9]} />
      </mesh>
      <mesh position={[0.215, 0.34, -0.04]} material={materials.carbon} receiveShadow={shadowsEnabled}>
        <boxGeometry args={[0.025, 0.36, 0.9]} />
      </mesh>

      {/* Forward footwell bulkhead & pedal bay */}
      <mesh position={[0, 0.3, -0.5]} material={materials.carbon}>
        <boxGeometry args={[0.38, 0.32, 0.04]} />
      </mesh>

      {/* Reclined moulded driver seat backrest & cushion */}
      <mesh
        position={[0, 0.39, 0.24]}
        rotation={[0.45, 0, 0]}
        material={materials.cockpitPadding}
        receiveShadow={shadowsEnabled}
      >
        <boxGeometry args={[0.34, 0.44, 0.05]} />
      </mesh>
      <mesh position={[0, 0.2, 0.0]} material={materials.cockpitPadding} receiveShadow={shadowsEnabled}>
        <boxGeometry args={[0.34, 0.055, 0.44]} />
      </mesh>

      {/* Subtle racing harness shoulder straps */}
      <mesh position={[-0.075, 0.42, 0.22]} rotation={[0.45, 0, 0]} material={materials.bodyRed}>
        <boxGeometry args={[0.04, 0.36, 0.058]} />
      </mesh>
      <mesh position={[0.075, 0.42, 0.22]} rotation={[0.45, 0, 0]} material={materials.bodyRed}>
        <boxGeometry args={[0.04, 0.36, 0.058]} />
      </mesh>

      {/* Headrest & lateral cockpit impact padding */}
      <mesh position={[0, 0.59, 0.34]} material={materials.cockpitPadding}>
        <boxGeometry args={[0.24, 0.16, 0.07]} />
      </mesh>
      <mesh position={[-0.185, 0.52, 0.16]} material={materials.cockpitPadding}>
        <boxGeometry args={[0.035, 0.13, 0.42]} />
      </mesh>
      <mesh position={[0.185, 0.52, 0.16]} material={materials.cockpitPadding}>
        <boxGeometry args={[0.035, 0.13, 0.42]} />
      </mesh>

      {/* Optional attachment points for future driver character / hand animations */}
      <group name="driver-torso-anchor" position={[0, 0.42, 0.16]} />
      <group name="driver-head-anchor" position={[0, 0.69, 0.16]} />

      {/* Formula steering wheel */}
      <SteeringWheel materials={materials} steeringWheelRef={steeringWheelRef} />
    </group>
  );
}
