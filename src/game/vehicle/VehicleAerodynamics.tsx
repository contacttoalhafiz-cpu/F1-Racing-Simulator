import type { RefObject } from 'react';
import type * as THREE from 'three';
import { VEHICLE_CONFIG } from './VehicleConfig';
import type { VehicleMaterialSet } from './VehicleMaterials';

interface VehicleAerodynamicsProps {
  materials: VehicleMaterialSet;
  shadowsEnabled: boolean;
  rearWingFlapRef?: RefObject<THREE.Group>;
}

/**
 * Independent aerodynamic assemblies: multi-element front wing,
 * carbon underbody floor with rear diffuser, and rear wing with separable DRS flap.
 */
export function VehicleAerodynamics({
  materials,
  shadowsEnabled,
  rearWingFlapRef,
}: VehicleAerodynamicsProps) {
  const flapPivot = VEHICLE_CONFIG.mounts.rearWingFlapPivot;

  return (
    <group name="vehicle-aerodynamics">
      {/* === FRONT WING ASSEMBLY (overall width: 2.00m) === */}
      <group position={[0, 0.1, -2.55]} name="front-wing">
        {/* Main lower plane */}
        <mesh position={[0, 0, 0]} material={materials.carbon} castShadow={shadowsEnabled}>
          <boxGeometry args={[1.96, 0.032, 0.46]} />
        </mesh>
        {/* Secondary cascade flap */}
        <mesh
          position={[0, 0.042, 0.09]}
          rotation={[0.14, 0, 0]}
          material={materials.bodyRed}
          castShadow={shadowsEnabled}
        >
          <boxGeometry args={[1.9, 0.024, 0.24]} />
        </mesh>
        {/* Upper trim flap */}
        <mesh
          position={[0, 0.075, 0.17]}
          rotation={[0.24, 0, 0]}
          material={materials.bodyWhite}
          castShadow={shadowsEnabled}
        >
          <boxGeometry args={[1.82, 0.018, 0.12]} />
        </mesh>
        {/* Sculpted endplates */}
        <mesh position={[-0.98, 0.11, 0.02]} material={materials.bodyRed} castShadow={shadowsEnabled}>
          <boxGeometry args={[0.04, 0.24, 0.52]} />
        </mesh>
        <mesh position={[0.98, 0.11, 0.02]} material={materials.bodyRed} castShadow={shadowsEnabled}>
          <boxGeometry args={[0.04, 0.24, 0.52]} />
        </mesh>
        {/* Twin nose mounting pylons */}
        <mesh position={[-0.11, 0.07, 0.02]} material={materials.carbonGloss}>
          <boxGeometry args={[0.03, 0.14, 0.24]} />
        </mesh>
        <mesh position={[0.11, 0.07, 0.02]} material={materials.carbonGloss}>
          <boxGeometry args={[0.03, 0.14, 0.24]} />
        </mesh>
      </group>

      {/* === UNDERBODY FLOOR & REAR DIFFUSER === */}
      <group name="underbody-floor">
        {/* Flat carbon floor */}
        <mesh
          position={[0, 0.09, 0.35]}
          material={materials.carbon}
          castShadow={shadowsEnabled}
          receiveShadow={shadowsEnabled}
        >
          <boxGeometry args={[1.64, 0.035, 3.25]} />
        </mesh>
        {/* Floor edge strakes */}
        <mesh position={[-0.81, 0.12, 0.35]} material={materials.carbonGloss}>
          <boxGeometry args={[0.03, 0.05, 3.15]} />
        </mesh>
        <mesh position={[0.81, 0.12, 0.35]} material={materials.carbonGloss}>
          <boxGeometry args={[0.03, 0.05, 3.15]} />
        </mesh>
        {/* Angled rear diffuser & vertical strakes */}
        <mesh
          position={[0, 0.16, 2.22]}
          rotation={[-0.24, 0, 0]}
          material={materials.carbonGloss}
          castShadow={shadowsEnabled}
        >
          <boxGeometry args={[1.18, 0.035, 0.58]} />
        </mesh>
        {[-0.36, -0.12, 0.12, 0.36].map((x, idx) => (
          <mesh key={idx} position={[x, 0.15, 2.26]} material={materials.carbon}>
            <boxGeometry args={[0.025, 0.13, 0.45]} />
          </mesh>
        ))}
      </group>

      {/* === REAR WING ASSEMBLY === */}
      <group name="rear-wing">
        {/* Central swan-neck support pylon */}
        <mesh position={[0, 0.64, 2.26]} material={materials.carbonGloss} castShadow={shadowsEnabled}>
          <boxGeometry args={[0.05, 0.64, 0.22]} />
        </mesh>
        {/* Lower beam wing */}
        <mesh position={[0, 0.44, 2.36]} material={materials.carbon} castShadow={shadowsEnabled}>
          <boxGeometry args={[0.96, 0.03, 0.2]} />
        </mesh>
        {/* Main rear wing plane */}
        <mesh
          position={[0, 0.88, 2.34]}
          rotation={[0.1, 0, 0]}
          material={materials.carbon}
          castShadow={shadowsEnabled}
        >
          <boxGeometry args={[1.14, 0.04, 0.32]} />
        </mesh>
        {/* Left & Right endplates */}
        <mesh position={[-0.58, 0.72, 2.36]} material={materials.bodyRed} castShadow={shadowsEnabled}>
          <boxGeometry args={[0.035, 0.58, 0.46]} />
        </mesh>
        <mesh position={[0.58, 0.72, 2.36]} material={materials.bodyRed} castShadow={shadowsEnabled}>
          <boxGeometry args={[0.035, 0.58, 0.46]} />
        </mesh>

        {/* Separable upper flap for future DRS / active aero */}
        <group ref={rearWingFlapRef} position={flapPivot} name="rear-wing-flap">
          <mesh
            position={[0, 0.02, 0.06]}
            rotation={[0.28, 0, 0]}
            material={materials.bodyWhite}
            castShadow={shadowsEnabled}
          >
            <boxGeometry args={[1.1, 0.028, 0.18]} />
          </mesh>
        </group>
      </group>
    </group>
  );
}
