import { useMemo } from 'react';
import * as THREE from 'three';
import { useSettingsStore } from '@/store/useSettingsStore';
import type { BuiltTrackData } from './TrackBuilder';
import { TRACK_CONFIG } from './TrackConfig';

interface TrackSurfaceProps {
  trackData: BuiltTrackData;
}

function createAsphaltTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#292d35';
    ctx.fillRect(0, 0, size, size);

    // Subtle racing-line rubber groove along center band
    const grad = ctx.createLinearGradient(0, 0, size, 0);
    grad.addColorStop(0, 'rgba(41, 45, 53, 0)');
    grad.addColorStop(0.32, 'rgba(20, 22, 27, 0.35)');
    grad.addColorStop(0.5, 'rgba(18, 20, 24, 0.45)');
    grad.addColorStop(0.68, 'rgba(20, 22, 27, 0.35)');
    grad.addColorStop(1, 'rgba(41, 45, 53, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    // Fine aggregate tarmac variation
    for (let i = 0; i < 5500; i++) {
      const x = Math.random() * size;
      const y = Math.random() * size;
      const shade = 34 + Math.floor(Math.random() * 24);
      ctx.fillStyle = `rgb(${shade}, ${shade + 2}, ${shade + 5})`;
      ctx.fillRect(x, y, 2, 2);
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(1, 380);
  return texture;
}

function buildVariableRibbonGeometry(
  trackData: BuiltTrackData,
  getOffsets: (halfWidth: number) => [number, number],
  yOffset: number,
): THREE.BufferGeometry {
  const { samples } = trackData;
  const count = samples.length;
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= count; i++) {
    const sample = samples[i % count];
    const [innerOffset, outerOffset] = getOffsets(sample.width / 2);
    const pInner = sample.position.clone().addScaledVector(sample.normal, innerOffset);
    const pOuter = sample.position.clone().addScaledVector(sample.normal, outerOffset);

    positions.push(pInner.x, yOffset, pInner.z);
    positions.push(pOuter.x, yOffset, pOuter.z);
    normals.push(0, 1, 0, 0, 1, 0);

    const v = i / count;
    uvs.push(0, v, 1, v);

    if (i < count) {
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
 * Renders the variable-width closed-loop racing asphalt, white edge markings,
 * checkered start/finish line, 10-slot starting grid, start gantry, and braking boards.
 */
export function TrackSurface({ trackData }: TrackSurfaceProps) {
  const shadowsEnabled = useSettingsStore((state) => state.shadowsEnabled);

  const {
    roadGeometry,
    leftLineGeometry,
    rightLineGeometry,
    asphaltTexture,
    finishWhiteMat,
    finishDarkMat,
    gridLineMat,
  } = useMemo(() => {
    const road = buildVariableRibbonGeometry(trackData, (hw) => [-hw, hw], 0.16);
    const leftLine = buildVariableRibbonGeometry(trackData, (hw) => [-hw + 0.14, -hw + 0.36], 0.172);
    const rightLine = buildVariableRibbonGeometry(trackData, (hw) => [hw - 0.36, hw - 0.14], 0.172);
    const tex = createAsphaltTexture();

    const fWhite = new THREE.MeshStandardMaterial({
      color: '#f8fafc',
      roughness: 0.5,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    });
    const fDark = new THREE.MeshStandardMaterial({
      color: '#0f172a',
      roughness: 0.55,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    });
    const gLine = new THREE.MeshStandardMaterial({
      color: '#f8fafc',
      roughness: 0.5,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    });

    return {
      roadGeometry: road,
      leftLineGeometry: leftLine,
      rightLineGeometry: rightLine,
      asphaltTexture: tex,
      finishWhiteMat: fWhite,
      finishDarkMat: fDark,
      gridLineMat: gLine,
    };
  }, [trackData]);

  const { startFinishSample, startingGrid } = trackData;
  const startYaw = Math.atan2(startFinishSample.tangent.x, startFinishSample.tangent.z);
  const startHalfW = startFinishSample.width / 2;

  const brakingBoardPlacements = useMemo(() => {
    const items: Array<{ id: string; position: [number, number, number]; yaw: number }> = [];
    for (const group of TRACK_CONFIG.brakingBoards) {
      group.markers.forEach((marker, idx) => {
        const dist = (group.distanceBeforeCornerT * trackData.totalLength) - (2 - idx) * 50;
        const pos = trackData.getPositionAtDistance(dist);
        const tan = trackData.getDirectionAtDistance(dist);
        const norm = trackData.getNormalAtDistance(dist);
        const hw = trackData.getTrackWidthAtDistance(dist) / 2;
        const boardPos = pos.clone().addScaledVector(norm, group.side * (hw + 4.2));
        items.push({
          id: `${group.id}-${marker}`,
          position: [boardPos.x, 0, boardPos.z],
          yaw: Math.atan2(tan.x, tan.z),
        });
      });
    }
    return items;
  }, [trackData]);

  return (
    <group name="track-surface">
      {/* Main asphalt ribbon */}
      <mesh geometry={roadGeometry} receiveShadow={shadowsEnabled}>
        <meshStandardMaterial
          map={asphaltTexture}
          roughness={0.86}
          metalness={0.08}
          polygonOffset
          polygonOffsetFactor={-1}
          polygonOffsetUnits={-1}
        />
      </mesh>

      {/* White track boundary lines */}
      <mesh geometry={leftLineGeometry}>
        <meshStandardMaterial
          color="#f1f5f9"
          roughness={0.6}
          polygonOffset
          polygonOffsetFactor={-3}
          polygonOffsetUnits={-3}
        />
      </mesh>
      <mesh geometry={rightLineGeometry}>
        <meshStandardMaterial
          color="#f1f5f9"
          roughness={0.6}
          polygonOffset
          polygonOffsetFactor={-3}
          polygonOffsetUnits={-3}
        />
      </mesh>

      {/* Checkered Start / Finish Line & Start Gantry */}
      <group
        position={[startFinishSample.position.x, 0.172, startFinishSample.position.z]}
        rotation={[0, startYaw, 0]}
      >
        {Array.from({ length: 14 }).map((_, col) =>
          [0, 1].map((row) => {
            const isWhite = (col + row) % 2 === 0;
            const xOffset = -startHalfW + 0.9 + col * ((startFinishSample.width - 1.8) / 13);
            const zOffset = (row - 0.5) * 0.9;
            return (
              <mesh
                key={`${col}-${row}`}
                position={[xOffset, 0, zOffset]}
                material={isWhite ? finishWhiteMat : finishDarkMat}
              >
                <boxGeometry args={[1.05, 0.008, 0.9]} />
              </mesh>
            );
          }),
        )}

        {/* Start/Finish Overhead Gantry */}
        <mesh position={[-startHalfW - 1.2, 3.8, 0]} castShadow={shadowsEnabled}>
          <boxGeometry args={[0.7, 7.6, 0.7]} />
          <meshStandardMaterial color="#334155" roughness={0.45} metalness={0.65} />
        </mesh>
        <mesh position={[startHalfW + 1.2, 3.8, 0]} castShadow={shadowsEnabled}>
          <boxGeometry args={[0.7, 7.6, 0.7]} />
          <meshStandardMaterial color="#334155" roughness={0.45} metalness={0.65} />
        </mesh>
        <mesh position={[0, 7.2, 0]} castShadow={shadowsEnabled}>
          <boxGeometry args={[startFinishSample.width + 3.2, 1.35, 1.1]} />
          <meshStandardMaterial color="#0f172a" roughness={0.4} metalness={0.5} />
        </mesh>
        <mesh position={[0, 7.2, -0.58]}>
          <boxGeometry args={[startFinishSample.width + 2.4, 0.25, 0.05]} />
          <meshStandardMaterial color="#e10600" roughness={0.4} />
        </mesh>

        {/* Five static starting light pods (no logic) */}
        {[-3.2, -1.6, 0, 1.6, 3.2].map((podX, idx) => (
          <mesh key={idx} position={[podX, 6.25, -0.25]}>
            <boxGeometry args={[0.65, 0.95, 0.35]} />
            <meshStandardMaterial color="#111827" roughness={0.4} metalness={0.6} />
          </mesh>
        ))}
      </group>

      {/* Staggered Starting Grid Boxes */}
      {startingGrid.map((slot) => (
        <group
          key={slot.slot}
          position={[slot.position[0], 0.172, slot.position[2]]}
          rotation={[0, slot.rotationY, 0]}
        >
          <mesh position={[0, 0, -2.9]} material={gridLineMat}>
            <boxGeometry args={[2.3, 0.008, 0.2]} />
          </mesh>
          <mesh position={[-1.05, 0, -2.2]} material={gridLineMat}>
            <boxGeometry args={[0.18, 0.008, 1.5]} />
          </mesh>
          <mesh position={[1.05, 0, -2.2]} material={gridLineMat}>
            <boxGeometry args={[0.18, 0.008, 1.5]} />
          </mesh>
        </group>
      ))}

      {/* Braking Distance Marker Boards (150m / 100m / 50m) */}
      {brakingBoardPlacements.map((board) => (
        <group key={board.id} position={board.position} rotation={[0, board.yaw, 0]}>
          <mesh position={[0, 0.85, 0]} castShadow={shadowsEnabled}>
            <boxGeometry args={[0.14, 1.7, 0.14]} />
            <meshStandardMaterial color="#475569" roughness={0.5} />
          </mesh>
          <mesh position={[0, 1.45, 0]} castShadow={shadowsEnabled}>
            <boxGeometry args={[1.6, 1.05, 0.16]} />
            <meshStandardMaterial color="#f8fafc" roughness={0.4} />
          </mesh>
          <mesh position={[0, 1.45, -0.09]}>
            <boxGeometry args={[1.25, 0.68, 0.02]} />
            <meshStandardMaterial color="#0f172a" roughness={0.5} />
          </mesh>
        </group>
      ))}
    </group>
  );
}
