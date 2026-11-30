import { type RefObject, useEffect, useMemo } from 'react';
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

/**
 * Creates a closed, watertight slick tyre LatheGeometry with rounded shoulders,
 * enclosed inner and outer sidewalls, and a closed inner bead seat so no
 * backface culling or see-through gaps occur from any camera angle.
 */
function createSlickTyreGeometry(radius: number, width: number): THREE.LatheGeometry {
  const halfW = width / 2;
  const shoulder = 0.048;
  const rimR = radius * 0.58;
  const beadSeatR = rimR - 0.012;
  const treadR = radius;

  // Closed CCW profile in (r, y) so outward normals point away from the tyre cross-section
  const profile: THREE.Vector2[] = [
    new THREE.Vector2(beadSeatR, -halfW + 0.022),
    new THREE.Vector2(rimR + 0.018, -halfW + 0.012),
    new THREE.Vector2(treadR - shoulder, -halfW),
    new THREE.Vector2(treadR - 0.014, -halfW + shoulder * 0.65),
    new THREE.Vector2(treadR, -halfW + shoulder * 1.45),
    new THREE.Vector2(treadR, halfW - shoulder * 1.45),
    new THREE.Vector2(treadR - 0.014, halfW - shoulder * 0.65),
    new THREE.Vector2(treadR - shoulder, halfW),
    new THREE.Vector2(rimR + 0.018, halfW - 0.012),
    new THREE.Vector2(beadSeatR, halfW - 0.022),
    // Close the inner bead wall back to start so the tyre is a solid manifold
    new THREE.Vector2(beadSeatR, -halfW + 0.022),
  ];

  const geo = new THREE.LatheGeometry(profile, 36);
  geo.rotateZ(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Independent Formula wheel assembly with watertight slick tyre,
 * solid wheel rim barrel, enclosed inner hub/brake drum, 5-spoke star,
 * centre-lock nut, and hierarchical steering/spin pivots.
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

  useEffect(() => {
    return () => {
      tyreGeometry.dispose();
    };
  }, [tyreGeometry]);

  const outerSign = config.isLeft ? -1 : 1;
  const sidewallX = outerSign * (config.tyreWidth / 2 - 0.008);
  const rimR = config.tyreRadius * 0.58;
  const dishX = outerSign * (config.tyreWidth * 0.25);

  const wheelContent = (
    <group ref={spinRef} name={`wheel-spin-${config.id}`}>
      {/* Watertight slick rubber tyre */}
      <mesh
        geometry={tyreGeometry}
        material={materials.rubber}
        castShadow={shadowsEnabled}
        receiveShadow={shadowsEnabled}
      />

      {/* Solid closed metallic rim barrel (no open ends) */}
      <mesh rotation={[0, 0, Math.PI / 2]} material={materials.rimMetal}>
        <cylinderGeometry args={[rimR, rimR, config.tyreWidth * 0.9, 24, 1, false]} />
      </mesh>

      {/* Enclosed inner brake drum / wheel core spanning full inner width */}
      <mesh rotation={[0, 0, Math.PI / 2]} material={materials.carbonGloss}>
        <cylinderGeometry args={[rimR * 0.92, rimR * 0.92, config.tyreWidth * 0.84, 24]} />
      </mesh>

      {/* Outer rim lip ring */}
      <mesh position={[outerSign * (config.tyreWidth * 0.44), 0, 0]} rotation={[0, Math.PI / 2, 0]} material={materials.rimMetal}>
        <torusGeometry args={[rimR * 0.96, 0.01, 8, 28]} />
      </mesh>

      {/* 5-spoke metallic wheel star on outer face */}
      {[0, 1, 2, 3, 4].map((spokeIdx) => (
        <mesh
          key={spokeIdx}
          position={[dishX, 0, 0]}
          rotation={[(spokeIdx * Math.PI * 2) / 5, 0, 0]}
          material={materials.rimMetal}
        >
          <boxGeometry args={[0.026, rimR * 1.82, 0.028]} />
        </mesh>
      ))}

      {/* Subtle red compound sidewall ring */}
      <mesh position={[sidewallX, 0, 0]} rotation={[0, Math.PI / 2, 0]} material={materials.tyreStripe}>
        <torusGeometry args={[config.tyreRadius * 0.74, 0.009, 8, 32]} />
      </mesh>

      {/* Centre-lock wheel hub nut */}
      <mesh
        position={[outerSign * (config.tyreWidth * 0.36), 0, 0]}
        rotation={[0, 0, Math.PI / 2]}
        material={materials.hubNut}
      >
        <cylinderGeometry args={[0.048, 0.06, 0.048, 12]} />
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
