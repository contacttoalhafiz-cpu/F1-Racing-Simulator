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
 * Open Formula cockpit cavity: carbon sidewalls, contoured seat shell,
 * headrest padding, and mounted steering wheel.
 */
export function VehicleCockpit({
  materials,
  shadowsEnabled,
  steeringWheelRef,
}: VehicleCockpitProps) {
  return (
    <group name="vehicle-cockpit">
      {/* Recessed cockpit tub floor */}
      <mesh position={[0, 0.19, -0.04]} material={materials.carbon} receiveShadow={shadowsEnabled}>
        <boxGeometry args={[0.46, 0.04, 0.96]} />
      </mesh>

      {/* Left & Right cockpit coaming sidewalls */}
      <mesh
        position={[-0.26, 0.42, -0.02]}
        material={materials.bodyRed}
        castShadow={shadowsEnabled}
        receiveShadow={shadowsEnabled}
      >
        <boxGeometry args={[0.07, 0.44, 0.98]} />
      </mesh>
      <mesh
        position={[0.26, 0.42, -0.02]}
        material={materials.bodyRed}
        castShadow={shadowsEnabled}
        receiveShadow={shadowsEnabled}
      >
        <boxGeometry args={[0.07, 0.44, 0.98]} />
      </mesh>

      {/* Contoured driver seat backrest & cushion */}
      <mesh
        position={[0, 0.42, 0.25]}
        rotation={[0.42, 0, 0]}
        material={materials.cockpitPadding}
      >
        <boxGeometry args={[0.36, 0.44, 0.06]} />
      </mesh>
      <mesh position={[0, 0.24, 0.02]} material={materials.cockpitPadding}>
        <boxGeometry args={[0.36, 0.06, 0.46]} />
      </mesh>

      {/* Headrest & side cockpit padding */}
      <mesh position={[0, 0.61, 0.38]} material={materials.cockpitPadding}>
        <boxGeometry args={[0.26, 0.16, 0.08]} />
      </mesh>
      <mesh position={[-0.2, 0.56, 0.16]} material={materials.cockpitPadding}>
        <boxGeometry args={[0.04, 0.14, 0.48]} />
      </mesh>
      <mesh position={[0.2, 0.56, 0.16]} material={materials.cockpitPadding}>
        <boxGeometry args={[0.04, 0.14, 0.48]} />
      </mesh>

      {/* Formula steering wheel */}
      <SteeringWheel materials={materials} steeringWheelRef={steeringWheelRef} />
    </group>
  );
}
