import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useSettingsStore } from '@/store/useSettingsStore';
import type { BuiltTrackData } from './TrackBuilder';
import { TRACK_CONFIG } from './TrackConfig';

interface TrackBarriersProps {
  trackData: BuiltTrackData;
}

interface BarrierSegment {
  position: THREE.Vector3;
  yaw: number;
  length: number;
}

const MARSHAL_POST_TS = [0.14, 0.31, 0.51, 0.69, 0.88];

/**
 * Instanced safety guardrails, catch fencing posts, and marshal huts
 * around the circuit perimeter. Leaves the pit-lane opening clear.
 */
export function TrackBarriers({ trackData }: TrackBarriersProps) {
  const shadowsEnabled = useSettingsStore((state) => state.shadowsEnabled);
  const railRef = useRef<THREE.InstancedMesh>(null);
  const postRef = useRef<THREE.InstancedMesh>(null);
  const fenceRef = useRef<THREE.InstancedMesh>(null);

  const segments = useMemo(() => {
    const list: BarrierSegment[] = [];
    const { samples } = trackData;
    const step = 2;

    for (let i = 0; i < samples.length; i += step) {
      const current = samples[i];
      const next = samples[(i + step) % samples.length];

      for (const side of [-1, 1] as const) {
        const offset1 = current.width / 2 + TRACK_CONFIG.barrierOffset;
        const offset2 = next.width / 2 + TRACK_CONFIG.barrierOffset;
        const p1 = current.position.clone().addScaledVector(current.normal, side * offset1);
        const p2 = next.position.clone().addScaledVector(next.normal, side * offset2);

        const mid = p1.clone().add(p2).multiplyScalar(0.5);
        // Leave inner main straight open for pit entry, pit lane, and pit exit
        if (side === -1 && mid.z > 240 && mid.z < 316 && mid.x > -390 && mid.x < 390) {
          continue;
        }

        const dir = p2.clone().sub(p1);
        const length = dir.length();
        const yaw = Math.atan2(dir.x, dir.z);

        list.push({
          position: mid.setY(TRACK_CONFIG.barrierHeight * 0.5),
          yaw,
          length,
        });
      }
    }

    return list;
  }, [trackData]);

  const marshalPosts = useMemo(() => {
    const up = new THREE.Vector3(0, 1, 0);
    return MARSHAL_POST_TS.map((t, idx) => {
      const pos = trackData.curve.getPointAt(t);
      const tan = trackData.curve.getTangentAt(t).setY(0).normalize();
      const norm = new THREE.Vector3().crossVectors(tan, up).normalize();
      const hw = trackData.getTrackWidthAtDistance(t * trackData.totalLength) / 2;
      const postPos = pos.clone().addScaledVector(norm, hw + TRACK_CONFIG.barrierOffset + 3.2);
      return {
        id: `marshal-${idx}`,
        position: [postPos.x, 0, postPos.z] as [number, number, number],
        yaw: Math.atan2(tan.x, tan.z),
      };
    });
  }, [trackData]);

  useLayoutEffect(() => {
    const dummy = new THREE.Object3D();

    if (railRef.current) {
      segments.forEach((seg, idx) => {
        dummy.position.copy(seg.position);
        dummy.rotation.set(0, seg.yaw, 0);
        dummy.scale.set(1, 1, seg.length + 0.25);
        dummy.updateMatrix();
        railRef.current?.setMatrixAt(idx, dummy.matrix);
      });
      railRef.current.instanceMatrix.needsUpdate = true;
    }

    if (postRef.current) {
      segments.forEach((seg, idx) => {
        dummy.position.set(seg.position.x, 1.5, seg.position.z);
        dummy.rotation.set(0, seg.yaw, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        postRef.current?.setMatrixAt(idx, dummy.matrix);
      });
      postRef.current.instanceMatrix.needsUpdate = true;
    }

    if (fenceRef.current) {
      segments.forEach((seg, idx) => {
        dummy.position.set(seg.position.x, 2.35, seg.position.z);
        dummy.rotation.set(0, seg.yaw, 0);
        dummy.scale.set(1, 1, seg.length + 0.25);
        dummy.updateMatrix();
        fenceRef.current?.setMatrixAt(idx, dummy.matrix);
      });
      fenceRef.current.instanceMatrix.needsUpdate = true;
    }
  }, [segments]);

  return (
    <group name="track-barriers">
      {/* Steel guardrail / concrete safety barrier */}
      <instancedMesh
        ref={railRef}
        args={[undefined, undefined, segments.length]}
        castShadow={shadowsEnabled}
        receiveShadow={shadowsEnabled}
      >
        <boxGeometry args={[0.35, TRACK_CONFIG.barrierHeight, 1]} />
        <meshStandardMaterial color="#cbd5e1" roughness={0.48} metalness={0.5} />
      </instancedMesh>

      {/* Catch-fencing vertical stanchions */}
      <instancedMesh
        ref={postRef}
        args={[undefined, undefined, segments.length]}
        castShadow={shadowsEnabled}
      >
        <boxGeometry args={[0.14, 3.0, 0.14]} />
        <meshStandardMaterial color="#475569" roughness={0.5} metalness={0.6} />
      </instancedMesh>

      {/* Upper catch-fence top rail */}
      <instancedMesh ref={fenceRef} args={[undefined, undefined, segments.length]}>
        <boxGeometry args={[0.08, 1.25, 1]} />
        <meshStandardMaterial
          color="#94a3b8"
          roughness={0.6}
          metalness={0.5}
          transparent
          opacity={0.32}
        />
      </instancedMesh>

      {/* Trackside Marshal Posts */}
      {marshalPosts.map((hut) => (
        <group key={hut.id} position={hut.position} rotation={[0, hut.yaw, 0]}>
          <mesh position={[0, 1.25, 0]} castShadow={shadowsEnabled} receiveShadow={shadowsEnabled}>
            <boxGeometry args={[2.6, 2.5, 2.6]} />
            <meshStandardMaterial color="#e2e8f0" roughness={0.6} />
          </mesh>
          <mesh position={[0, 2.6, 0]}>
            <boxGeometry args={[2.8, 0.22, 2.8]} />
            <meshStandardMaterial color="#f97316" roughness={0.45} />
          </mesh>
        </group>
      ))}
    </group>
  );
}
