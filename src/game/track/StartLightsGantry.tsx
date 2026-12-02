import { useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { liveRaceLights } from '@/game/race/RaceSessionController';
import type { BuiltTrackData } from './TrackBuilder';

interface StartLightsGantryProps {
  trackData: BuiltTrackData;
}

/**
 * Physical 3D F1 starting gantry positioned above the main straight.
 * Reads liveRaceLights.litCount directly in useFrame to illuminate 5 red light pods
 * and extinguish them simultaneously at lights out.
 */
export function StartLightsGantry({ trackData }: StartLightsGantryProps) {
  const { position, rotationY } = useMemo(() => {
    const sf = trackData.startFinishLine;
    const pos = sf.position.clone().addScaledVector(sf.direction, 18);
    const rotY = Math.atan2(-sf.direction.x, -sf.direction.z);
    return { position: [pos.x, 0, pos.z] as [number, number, number], rotationY: rotY };
  }, [trackData]);

  const lightMats = useMemo(
    () =>
      Array.from({ length: 5 }, () =>
        new THREE.MeshStandardMaterial({
          color: '#1f0909',
          emissive: '#ef4444',
          emissiveIntensity: 0.05,
          roughness: 0.25,
        }),
      ),
    [],
  );

  useFrame(() => {
    const lit = liveRaceLights.litCount;
    for (let i = 0; i < 5; i++) {
      const active = i < lit;
      lightMats[i].emissiveIntensity = active ? 3.2 : 0.04;
      lightMats[i].color.set(active ? '#ef4444' : '#1f0909');
    }
  });

  return (
    <group position={position} rotation={[0, rotationY, 0]} name="start-lights-gantry">
      {/* Left & Right support pillars */}
      <mesh position={[-7.8, 3.2, 0]} castShadow>
        <boxGeometry args={[0.45, 6.4, 0.45]} />
        <meshStandardMaterial color="#1e293b" metalness={0.6} roughness={0.35} />
      </mesh>
      <mesh position={[7.8, 3.2, 0]} castShadow>
        <boxGeometry args={[0.45, 6.4, 0.45]} />
        <meshStandardMaterial color="#1e293b" metalness={0.6} roughness={0.35} />
      </mesh>

      {/* Overhead gantry truss */}
      <mesh position={[0, 6.2, 0]} castShadow>
        <boxGeometry args={[16.2, 0.55, 0.7]} />
        <meshStandardMaterial color="#0f172a" metalness={0.7} roughness={0.3} />
      </mesh>

      {/* Five light pods facing approaching cars (+Z in gantry local frame) */}
      {[-2.2, -1.1, 0, 1.1, 2.2].map((x, idx) => (
        <group key={idx} position={[x, 5.45, 0]}>
          <mesh>
            <boxGeometry args={[0.68, 1.05, 0.46]} />
            <meshStandardMaterial color="#090d16" roughness={0.4} metalness={0.4} />
          </mesh>
          <mesh position={[0, -0.2, 0.24]} material={lightMats[idx]}>
            <sphereGeometry args={[0.16, 14, 14]} />
          </mesh>
          <mesh position={[0, 0.2, 0.24]} material={lightMats[idx]}>
            <sphereGeometry args={[0.16, 14, 14]} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

export default StartLightsGantry;

