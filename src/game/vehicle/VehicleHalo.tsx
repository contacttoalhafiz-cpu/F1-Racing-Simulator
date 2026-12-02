import { type RefObject, useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { VEHICLE_CONFIG } from './VehicleConfig';
import type { VehicleMaterialSet } from './VehicleMaterials';

interface VehicleHaloProps {
  materials: VehicleMaterialSet;
  shadowsEnabled: boolean;
  mirrorCameraLeftRef?: RefObject<THREE.Group>;
  mirrorCameraRightRef?: RefObject<THREE.Group>;
}

/**
 * Formula Halo cockpit protection structure and physically mounted left/right side mirrors
 * with dedicated mirror display meshes and rear-facing camera attachment points.
 * Coordinate convention: +X = Right, +Y = Up, -Z = Forward.
 */
export function VehicleHalo({
  materials,
  shadowsEnabled,
  mirrorCameraLeftRef,
  mirrorCameraRightRef,
}: VehicleHaloProps) {
  const { haloCurveGeometry, pylonGeometry } = useMemo(() => {
    const hoopCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.25, 0.67, 0.34),
      new THREE.Vector3(-0.25, 0.80, 0.04),
      new THREE.Vector3(-0.14, 0.81, -0.28),
      new THREE.Vector3(0, 0.80, -0.40),
      new THREE.Vector3(0.14, 0.81, -0.28),
      new THREE.Vector3(0.25, 0.80, 0.04),
      new THREE.Vector3(0.25, 0.67, 0.34),
    ]);
    const hoopGeo = new THREE.TubeGeometry(hoopCurve, 36, 0.019, 12, false);

    const pylonCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.51, -0.56),
      new THREE.Vector3(0, 0.66, -0.47),
      new THREE.Vector3(0, 0.80, -0.40),
    ]);
    const pylonGeo = new THREE.TubeGeometry(pylonCurve, 12, 0.015, 10, false);

    return { haloCurveGeometry: hoopGeo, pylonGeometry: pylonGeo };
  }, []);

  useEffect(() => {
    return () => {
      haloCurveGeometry.dispose();
      pylonGeometry.dispose();
    };
  }, [haloCurveGeometry, pylonGeometry]);

  const leftMount = VEHICLE_CONFIG.mounts.mirrorCameraLeft;
  const rightMount = VEHICLE_CONFIG.mounts.mirrorCameraRight;

  return (
    <group name="vehicle-halo-and-mirrors">
      {/* Curved upper halo hoop & narrow central forward support */}
      <mesh
        geometry={haloCurveGeometry}
        material={materials.haloSatin}
        castShadow={shadowsEnabled}
        name="halo-hoop"
      />
      <mesh
        geometry={pylonGeometry}
        material={materials.haloSatin}
        castShadow={shadowsEnabled}
        name="halo-central-pylon"
      />

      {/* Rear halo mounting collars integrated into monocoque shoulders */}
      {([-1, 1] as const).map((side) => (
        <mesh
          key={`halo-rear-${side}`}
          position={[side * 0.25, 0.66, 0.35]}
          rotation={[0.25, 0, 0]}
          material={materials.carbon}
          castShadow={shadowsEnabled}
        >
          <cylinderGeometry args={[0.026, 0.032, 0.08, 10]} />
        </mesh>
      ))}

      {/* Left & Right aerodynamic side mirrors angled toward driver eye */}
      {([-1, 1] as const).map((side) => {
        const isLeft = side < 0;
        const mountPos = isLeft ? leftMount : rightMount;
        const camRef = isLeft ? mirrorCameraLeftRef : mirrorCameraRightRef;
        return (
          <group
            key={side}
            position={mountPos}
            rotation={[0, -side * 0.22, 0]}
            name={isLeft ? 'mirror-left' : 'mirror-right'}
          >
            {/* Primary diagonal stalk connecting physically to monocoque shoulder */}
            <mesh
              position={[-side * 0.09, -0.058, 0.018]}
              rotation={[0.14, 0, side * 0.58]}
              material={materials.carbon}
              castShadow={shadowsEnabled}
            >
              <boxGeometry args={[0.18, 0.015, 0.026]} />
            </mesh>
            {/* Secondary vertical aero stay */}
            <mesh
              position={[-side * 0.032, -0.06, 0.0]}
              rotation={[0, 0, side * 0.24]}
              material={materials.carbon}
            >
              <boxGeometry args={[0.014, 0.105, 0.022]} />
            </mesh>
            {/* Slim aerodynamic mirror housing */}
            <mesh material={materials.bodyRed} castShadow={shadowsEnabled}>
              <boxGeometry args={[0.13, 0.058, 0.07]} />
            </mesh>
            {/* Carbon mirror bezel */}
            <mesh position={[0, 0, 0.032]} material={materials.carbon}>
              <boxGeometry args={[0.124, 0.052, 0.008]} />
            </mesh>
            {/* Separate mirror display mesh (receives live render texture in cockpit view) */}
            <mesh
              position={[0, 0, 0.037]}
              material={isLeft ? materials.mirrorLeft : materials.mirrorRight}
              name={isLeft ? 'mirror-display-left' : 'mirror-display-right'}
            >
              <planeGeometry args={[0.112, 0.042]} />
            </mesh>
            {/* Rear-facing (+Z) camera attachment point for future mirror rendering */}
            <group
              ref={camRef}
              position={[0, 0, 0.04]}
              rotation={[0, Math.PI, 0]}
              name={isLeft ? 'mirror-camera-left' : 'mirror-camera-right'}
            />
          </group>
        );
      })}
    </group>
  );
}
