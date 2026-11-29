import { useMemo } from 'react';
import * as THREE from 'three';
import type { VehicleMaterialSet } from './VehicleMaterials';

interface VehicleHaloProps {
  materials: VehicleMaterialSet;
  shadowsEnabled: boolean;
}

/**
 * Carbon-black Halo cockpit protection structure and left/right side mirrors.
 */
export function VehicleHalo({ materials, shadowsEnabled }: VehicleHaloProps) {
  const { haloCurveGeometry, pylonGeometry } = useMemo(() => {
    const hoopCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.27, 0.66, 0.36),
      new THREE.Vector3(-0.26, 0.76, 0.05),
      new THREE.Vector3(-0.14, 0.76, -0.3),
      new THREE.Vector3(0, 0.74, -0.44),
      new THREE.Vector3(0.14, 0.76, -0.3),
      new THREE.Vector3(0.26, 0.76, 0.05),
      new THREE.Vector3(0.27, 0.66, 0.36),
    ]);
    const hoopGeo = new THREE.TubeGeometry(hoopCurve, 32, 0.028, 10, false);

    const pylonCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.53, -0.56),
      new THREE.Vector3(0, 0.64, -0.49),
      new THREE.Vector3(0, 0.74, -0.43),
    ]);
    const pylonGeo = new THREE.TubeGeometry(pylonCurve, 10, 0.026, 8, false);

    return { haloCurveGeometry: hoopGeo, pylonGeometry: pylonGeo };
  }, []);

  return (
    <group name="vehicle-halo-and-mirrors">
      {/* Curved upper halo hoop & central forward support */}
      <mesh geometry={haloCurveGeometry} material={materials.carbonGloss} castShadow={shadowsEnabled} />
      <mesh geometry={pylonGeometry} material={materials.carbonGloss} castShadow={shadowsEnabled} />

      {/* Left & Right aerodynamic side mirrors */}
      {([-1, 1] as const).map((side) => (
        <group key={side} position={[side * 0.49, 0.63, -0.22]} name={side < 0 ? 'mirror-left' : 'mirror-right'}>
          {/* Mirror stalk */}
          <mesh position={[-side * 0.09, -0.04, 0]} rotation={[0, 0, side * 0.42]} material={materials.carbon}>
            <boxGeometry args={[0.18, 0.022, 0.035]} />
          </mesh>
          {/* Mirror housing */}
          <mesh material={materials.bodyRed} castShadow={shadowsEnabled}>
            <boxGeometry args={[0.15, 0.075, 0.085]} />
          </mesh>
          {/* Mirror glass facing driver */}
          <mesh position={[0, 0, 0.044]} material={materials.mirrorGlass}>
            <planeGeometry args={[0.125, 0.055]} />
          </mesh>
        </group>
      ))}
    </group>
  );
}
