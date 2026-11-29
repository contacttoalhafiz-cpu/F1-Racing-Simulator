import { useMemo } from 'react';
import * as THREE from 'three';
import type { VehicleMaterialSet } from './VehicleMaterials';

interface VehicleSuspensionProps {
  materials: VehicleMaterialSet;
  shadowsEnabled: boolean;
}

interface StrutDef {
  id: string;
  start: [number, number, number];
  end: [number, number, number];
  radius?: number;
}

function SuspensionStrut({
  start,
  end,
  radius = 0.014,
  material,
  shadowsEnabled,
}: {
  start: [number, number, number];
  end: [number, number, number];
  radius?: number;
  material: THREE.Material;
  shadowsEnabled: boolean;
}) {
  const { position, quaternion, length } = useMemo(() => {
    const a = new THREE.Vector3(...start);
    const b = new THREE.Vector3(...end);
    const mid = a.clone().add(b).multiplyScalar(0.5);
    const dir = b.clone().sub(a);
    const len = dir.length();
    const quat = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      dir.normalize(),
    );
    return { position: mid, quaternion: quat, length: len };
  }, [start, end]);

  return (
    <mesh
      position={position}
      quaternion={quaternion}
      material={material}
      castShadow={shadowsEnabled}
    >
      <cylinderGeometry args={[radius, radius, length, 8]} />
    </mesh>
  );
}

/**
 * Simplified Formula double-wishbone suspension, pushrods, and steering links
 * connecting chassis pickup points to all four wheel hubs.
 */
export function VehicleSuspension({ materials, shadowsEnabled }: VehicleSuspensionProps) {
  const struts = useMemo<StrutDef[]>(() => {
    const list: StrutDef[] = [];

    ([-1, 1] as const).forEach((side) => {
      const tag = side < 0 ? 'l' : 'r';
      // Front axle (z = -1.80, hub x = side * 0.72, y = 0.36)
      list.push(
        { id: `f-upper-f-${tag}`, start: [side * 0.18, 0.41, -1.96], end: [side * 0.7, 0.43, -1.8] },
        { id: `f-upper-r-${tag}`, start: [side * 0.18, 0.41, -1.58], end: [side * 0.7, 0.43, -1.8] },
        { id: `f-lower-f-${tag}`, start: [side * 0.16, 0.21, -1.98], end: [side * 0.7, 0.26, -1.8] },
        { id: `f-lower-r-${tag}`, start: [side * 0.16, 0.21, -1.56], end: [side * 0.7, 0.26, -1.8] },
        { id: `f-pushrod-${tag}`, start: [side * 0.19, 0.45, -1.74], end: [side * 0.68, 0.27, -1.8], radius: 0.011 },
        { id: `f-steer-${tag}`, start: [side * 0.15, 0.31, -1.88], end: [side * 0.7, 0.34, -1.86], radius: 0.01 },
      );

      // Rear axle (z = +1.80, hub x = side * 0.64, y = 0.36)
      list.push(
        { id: `r-upper-f-${tag}`, start: [side * 0.16, 0.42, 1.56], end: [side * 0.62, 0.44, 1.8] },
        { id: `r-upper-r-${tag}`, start: [side * 0.14, 0.42, 2.02], end: [side * 0.62, 0.44, 1.8] },
        { id: `r-lower-f-${tag}`, start: [side * 0.16, 0.2, 1.54], end: [side * 0.62, 0.25, 1.8] },
        { id: `r-lower-r-${tag}`, start: [side * 0.14, 0.2, 2.02], end: [side * 0.62, 0.25, 1.8] },
        { id: `r-pullrod-${tag}`, start: [side * 0.16, 0.24, 1.76], end: [side * 0.6, 0.43, 1.8], radius: 0.011 },
      );
    });

    return list;
  }, []);

  return (
    <group name="vehicle-suspension">
      {struts.map((s) => (
        <SuspensionStrut
          key={s.id}
          start={s.start}
          end={s.end}
          radius={s.radius}
          material={materials.suspension}
          shadowsEnabled={shadowsEnabled}
        />
      ))}
    </group>
  );
}
