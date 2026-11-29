import { type RefObject, useMemo } from 'react';
import * as THREE from 'three';
import type { WheelMountConfig } from './types';
import type { VehicleMaterialSet } from './VehicleMaterials';

interface VehicleWheelProps {
  config: WheelMountConfig;
  materials: VehicleMaterialSet;
  shadowsEnabled: boolean;
  steerRef?: RefObject<THREE.Group>;
  spinRef?: RefObject<THREE.Group>;
}

function createSlickTyreGeometry(radius: number, width: number): THREE.LatheGeometry {
  const halfW = width / 2;
  const shoulder = 0.045;
  const innerRimR = radius * 0.58;
  const treadR = radius;

  const profile: THREE.Vector2[] = [
    new THREE.Vector2(innerRimR, -halfW + 0.015),
    new THREE.Vector2(treadR - shoulder, -halfW),
    new THREE.Vector2(treadR - 0.012, -halfW + shoulder * 0.65),
    new THREE.Vector2(treadR, -halfW + shoulder * 1.4),
    new THREE.Vector2(treadR, halfW - shoulder * 1.4),
    new THREE.Vector2(treadR - 0.012, halfW - shoulder * 0.65),
    new THREE.Vector2(treadR - shoulder, halfW),
    new THREE.Vector2(innerRimR, halfW - 0.015),
  ];

  const geo = new THREE.LatheGeometry(profile, 36);
  geo.rotateZ(Math.PI / 2);
  return geo;
}

/**
 * Independent Formula wheel assembly with rounded-shoulder slick tyre,
 * metallic rim, centre-lock hub, and hierarchical steering/spin pivots.
 */
export function VehicleWheel({
  config,
  materials,
  shadowsEnabled,
  steerRef,
  spinRef,
}: VehicleWheelProps) {
  const tyreGeometry = useMemo(
    () => createSlickTyreGeometry(config.tyreRadius, config.tyreWidth),
    [config.tyreRadius, config.tyreWidth],
  );

  const outerSign = config.isLeft ? -1 : 1;
  const sidewallX = outerSign * (config.tyreWidth / 2 - 0.008);
  const rimR = config.tyreRadius * 0.58;

  const wheelContent = (
    <group ref={spinRef} name={`wheel-spin-${config.id}`}>
      {/* Slick rubber tyre */}
      <mesh
        geometry={tyreGeometry}
        material={materials.rubber}
        castShadow={shadowsEnabled}
        receiveShadow={shadowsEnabled}
      />

      {/* Metallic wheel rim barrel */}
      <mesh rotation={[0, 0, Math.PI / 2]} material={materials.rimMetal}>
        <cylinderGeometry args={[rimR, rimR, config.tyreWidth * 0.88, 24]} />
      </mesh>

      {/* Subtle red compound sidewall ring */}
      <mesh position={[sidewallX, 0, 0]} rotation={[0, Math.PI / 2, 0]} material={materials.tyreStripe}>
        <torusGeometry args={[config.tyreRadius * 0.74, 0.009, 8, 32]} />
      </mesh>

      {/* Centre-lock wheel hub nut */}
      <mesh
        position={[outerSign * (config.tyreWidth * 0.44), 0, 0]}
        rotation={[0, 0, Math.PI / 2]}
        material={materials.hubNut}
      >
        <cylinderGeometry args={[0.055, 0.065, 0.04, 12]} />
      </mesh>
    </group>
  );

  return (
    <group position={config.position} name={`wheel-mount-${config.id}`}>
      {config.isFront ? (
        <group ref={steerRef} name={`wheel-steer-${config.id}`}>
          {wheelContent}
        </group>
      ) : (
        wheelContent
      )}
    </group>
  );
}
