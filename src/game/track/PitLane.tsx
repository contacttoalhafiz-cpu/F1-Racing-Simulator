import { useMemo } from 'react';
import * as THREE from 'three';
import { useSettingsStore } from '@/store/useSettingsStore';
import type { BuiltTrackData } from './TrackBuilder';
import { TRACK_CONFIG } from './TrackConfig';

interface PitLaneProps {
  trackData: BuiltTrackData;
}

const GARAGE_COUNT = 10;
const TEAM_COLORS = ['#e10600', '#0284c7', '#10b981', '#f59e0b', '#6366f1'];

function buildPitRibbonGeometry(
  curve: THREE.CatmullRomCurve3,
  width: number,
  segments: number,
  yOffset: number,
): THREE.BufferGeometry {
  const halfW = width / 2;
  const up = new THREE.Vector3(0, 1, 0);
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const pos = curve.getPointAt(t);
    const tan = curve.getTangentAt(t).setY(0).normalize();
    const norm = new THREE.Vector3().crossVectors(tan, up).normalize();

    const pLeft = pos.clone().addScaledVector(norm, -halfW);
    const pRight = pos.clone().addScaledVector(norm, halfW);

    positions.push(pLeft.x, yOffset, pLeft.z);
    positions.push(pRight.x, yOffset, pRight.z);
    normals.push(0, 1, 0, 0, 1, 0);
    uvs.push(0, t, 1, t);

    if (i < segments) {
      const base = i * 2;
      indices.push(base, base + 1, base + 2);
      indices.push(base + 1, base + 3, base + 2);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  return geometry;
}

/**
 * Continuous spline-based pit lane (8m wide) with smooth entry/exit connections,
 * pit wall, pit box markings, and detailed 10-bay paddock/garage complex.
 */
export function PitLane({ trackData }: PitLaneProps) {
  const shadowsEnabled = useSettingsStore((state) => state.shadowsEnabled);
  const {
    offsetFromMainStraight,
    width,
    mainStraightZ,
    buildingZ,
  } = TRACK_CONFIG.pitLane;

  const pitZ = mainStraightZ - offsetFromMainStraight;
  const pitStraightLength = 490;
  const wallLength = 500;
  const wallZ = mainStraightZ - TRACK_CONFIG.mainStraightWidth / 2 - 4.5;

  const pitGeometry = useMemo(
    () => buildPitRibbonGeometry(trackData.pitLaneCurve, width, 110, 0.12),
    [trackData.pitLaneCurve, width],
  );

  return (
    <group name="pit-lane">
      {/* Continuous pit lane asphalt ribbon */}
      <mesh geometry={pitGeometry} receiveShadow={shadowsEnabled}>
        <meshStandardMaterial
          color="#272b33"
          roughness={0.86}
          metalness={0.08}
          polygonOffset
          polygonOffsetFactor={-1}
          polygonOffsetUnits={-1}
        />
      </mesh>

      {/* Pit lane white & yellow speed-limit markings */}
      <mesh position={[0, 0.132, pitZ + width / 2 - 0.35]}>
        <boxGeometry args={[pitStraightLength, 0.008, 0.2]} />
        <meshStandardMaterial
          color="#f8fafc"
          roughness={0.5}
          polygonOffset
          polygonOffsetFactor={-3}
          polygonOffsetUnits={-3}
        />
      </mesh>
      <mesh position={[0, 0.132, pitZ - width / 2 + 0.35]}>
        <boxGeometry args={[pitStraightLength, 0.008, 0.2]} />
        <meshStandardMaterial
          color="#facc15"
          roughness={0.5}
          polygonOffset
          polygonOffsetFactor={-3}
          polygonOffsetUnits={-3}
        />
      </mesh>

      {/* Pit wall separating main straight and pit lane */}
      <mesh
        position={[0, 0.55, wallZ]}
        castShadow={shadowsEnabled}
        receiveShadow={shadowsEnabled}
      >
        <boxGeometry args={[wallLength, 1.1, 0.55]} />
        <meshStandardMaterial color="#cbd5e1" roughness={0.52} metalness={0.22} />
      </mesh>
      <mesh position={[0, 1.16, wallZ]}>
        <boxGeometry args={[wallLength, 0.14, 0.62]} />
        <meshStandardMaterial color="#dc2626" roughness={0.45} />
      </mesh>

      {/* Pit boxes & 10-bay paddock/garage complex */}
      <group position={[0, 0, buildingZ]}>
        {/* Concrete pit apron */}
        <mesh position={[0, 0.07, 18]} receiveShadow={shadowsEnabled}>
          <boxGeometry args={[410, 0.02, 24]} />
          <meshStandardMaterial
            color="#3b404c"
            roughness={0.82}
            polygonOffset
            polygonOffsetFactor={-1}
            polygonOffsetUnits={-1}
          />
        </mesh>

        {/* Main paddock structure */}
        <mesh position={[0, 5.2, 0]} castShadow={shadowsEnabled} receiveShadow={shadowsEnabled}>
          <boxGeometry args={[380, 10.4, 22]} />
          <meshStandardMaterial color="#334155" roughness={0.68} metalness={0.2} />
        </mesh>

        {/* Roof fascia & upper terrace overhang */}
        <mesh position={[0, 10.7, 1.2]} castShadow={shadowsEnabled}>
          <boxGeometry args={[386, 0.65, 25]} />
          <meshStandardMaterial color="#0f172a" roughness={0.5} metalness={0.4} />
        </mesh>

        {/* Upper hospitality glass window band */}
        <mesh position={[0, 7.8, 11.08]}>
          <boxGeometry args={[368, 2.2, 0.12]} />
          <meshStandardMaterial color="#1e293b" roughness={0.2} metalness={0.8} />
        </mesh>

        {/* Red motorsport architectural trim */}
        <mesh position={[0, 9.6, 11.12]}>
          <boxGeometry args={[380, 0.45, 0.18]} />
          <meshStandardMaterial color="#e10600" roughness={0.4} />
        </mesh>

        {/* Individual garage bays, pit box markings & fictional team signage */}
        {Array.from({ length: GARAGE_COUNT }).map((_, i) => {
          const x = -((GARAGE_COUNT - 1) * 35) / 2 + i * 35;
          const teamColor = TEAM_COLORS[i % TEAM_COLORS.length];
          return (
            <group key={i} position={[x, 0, 0]}>
              {/* Garage door */}
              <mesh position={[0, 2.4, 11.08]}>
                <boxGeometry args={[22, 4.8, 0.16]} />
                <meshStandardMaterial color="#0f172a" roughness={0.7} />
              </mesh>
              {/* Team signage fascia */}
              <mesh position={[0, 5.4, 11.15]}>
                <boxGeometry args={[24, 0.9, 0.18]} />
                <meshStandardMaterial color={teamColor} roughness={0.4} />
              </mesh>
              {/* Pit box white floor marking in front of garage */}
              <mesh position={[0, 0.132, 26]}>
                <boxGeometry args={[12, 0.008, 0.25]} />
                <meshStandardMaterial
                  color="#f8fafc"
                  roughness={0.5}
                  polygonOffset
                  polygonOffsetFactor={-3}
                  polygonOffsetUnits={-3}
                />
              </mesh>
              <mesh position={[-6, 0.132, 23.5]}>
                <boxGeometry args={[0.25, 0.008, 5.2]} />
                <meshStandardMaterial
                  color="#f8fafc"
                  roughness={0.5}
                  polygonOffset
                  polygonOffsetFactor={-3}
                  polygonOffsetUnits={-3}
                />
              </mesh>
              <mesh position={[6, 0.132, 23.5]}>
                <boxGeometry args={[0.25, 0.008, 5.2]} />
                <meshStandardMaterial
                  color="#f8fafc"
                  roughness={0.5}
                  polygonOffset
                  polygonOffsetFactor={-3}
                  polygonOffsetUnits={-3}
                />
              </mesh>
            </group>
          );
        })}
      </group>
    </group>
  );
}
