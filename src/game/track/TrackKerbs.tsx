import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useSettingsStore } from '@/store/useSettingsStore';
import type { BuiltTrackData } from './TrackBuilder';
import { TRACK_CONFIG } from './TrackConfig';

interface TrackKerbsProps {
  trackData: BuiltTrackData;
}

interface KerbInstance {
  position: THREE.Vector3;
  yaw: number;
}

/**
 * Renders alternating red-and-white corner kerbs (1.0m wide) using InstancedMesh
 * along configured corner zones, flush with variable track widths.
 */
export function TrackKerbs({ trackData }: TrackKerbsProps) {
  const shadowsEnabled = useSettingsStore((state) => state.shadowsEnabled);
  const redMeshRef = useRef<THREE.InstancedMesh>(null);
  const whiteMeshRef = useRef<THREE.InstancedMesh>(null);

  const { redInstances, whiteInstances } = useMemo(() => {
    const red: KerbInstance[] = [];
    const white: KerbInstance[] = [];
    const up = new THREE.Vector3(0, 1, 0);

    for (const zone of TRACK_CONFIG.kerbZones) {
      const steps = Math.max(
        10,
        Math.floor(((zone.endT - zone.startT) * trackData.totalLength) / TRACK_CONFIG.kerbLengthStep),
      );
      for (let i = 0; i < steps; i++) {
        const t = (zone.startT + ((i + 0.5) / steps) * (zone.endT - zone.startT)) % 1;
        const dist = t * trackData.totalLength;
        const pos = trackData.curve.getPointAt(t);
        const tan = trackData.curve.getTangentAt(t).setY(0).normalize();
        const normal = new THREE.Vector3().crossVectors(tan, up).normalize();
        const halfTrack = trackData.getTrackWidthAtDistance(dist) / 2;
        const kerbOffset = halfTrack + TRACK_CONFIG.kerbWidth / 2 - 0.08;
        const yaw = Math.atan2(tan.x, tan.z);
        const isRed = i % 2 === 0;

        const sides: Array<-1 | 1> =
          zone.side === 'both' ? [-1, 1] : zone.side === 'left' ? [-1] : [1];

        for (const side of sides) {
          const instance: KerbInstance = {
            position: pos.clone().addScaledVector(normal, side * kerbOffset).setY(0.185),
            yaw,
          };
          if (isRed) {
            red.push(instance);
          } else {
            white.push(instance);
          }
        }
      }
    }

    return { redInstances: red, whiteInstances: white };
  }, [trackData]);

  useLayoutEffect(() => {
    const dummy = new THREE.Object3D();

    if (redMeshRef.current) {
      redInstances.forEach((inst, idx) => {
        dummy.position.copy(inst.position);
        dummy.rotation.set(0, inst.yaw, 0);
        dummy.updateMatrix();
        redMeshRef.current?.setMatrixAt(idx, dummy.matrix);
      });
      redMeshRef.current.instanceMatrix.needsUpdate = true;
    }

    if (whiteMeshRef.current) {
      whiteInstances.forEach((inst, idx) => {
        dummy.position.copy(inst.position);
        dummy.rotation.set(0, inst.yaw, 0);
        dummy.updateMatrix();
        whiteMeshRef.current?.setMatrixAt(idx, dummy.matrix);
      });
      whiteMeshRef.current.instanceMatrix.needsUpdate = true;
    }
  }, [redInstances, whiteInstances]);

  return (
    <group name="track-kerbs">
      <instancedMesh
        ref={redMeshRef}
        args={[undefined, undefined, redInstances.length]}
        receiveShadow={shadowsEnabled}
      >
        <boxGeometry args={[TRACK_CONFIG.kerbWidth, 0.05, TRACK_CONFIG.kerbLengthStep * 0.96]} />
        <meshStandardMaterial
          color="#dc2626"
          roughness={0.55}
          polygonOffset
          polygonOffsetFactor={-2}
          polygonOffsetUnits={-2}
        />
      </instancedMesh>

      <instancedMesh
        ref={whiteMeshRef}
        args={[undefined, undefined, whiteInstances.length]}
        receiveShadow={shadowsEnabled}
      >
        <boxGeometry args={[TRACK_CONFIG.kerbWidth, 0.05, TRACK_CONFIG.kerbLengthStep * 0.96]} />
        <meshStandardMaterial
          color="#f1f5f9"
          roughness={0.55}
          polygonOffset
          polygonOffsetFactor={-2}
          polygonOffsetUnits={-2}
        />
      </instancedMesh>
    </group>
  );
}
