import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { useSettingsStore } from '@/store/useSettingsStore';
import { TRACK_CONFIG } from './TrackConfig';

const HORIZON_COLOR = '#bdd9f0';
const ZENITH_COLOR = '#3b7dc4';

function createGrassTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#35633b';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 4000; i++) {
      const x = Math.random() * size;
      const y = Math.random() * size;
      const g = 86 + Math.floor(Math.random() * 28);
      ctx.fillStyle = `rgb(${Math.floor(g * 0.52)}, ${g}, ${Math.floor(g * 0.58)})`;
      ctx.fillRect(x, y, 3, 3);
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(70, 70);
  return texture;
}

const TREE_CLUSTERS: Array<[number, number]> = [
  [-620, 310], [-560, 340], [-480, 360], [-360, 380], [-220, 390],
  [260, 380], [390, 360], [520, 320], [640, 260], [690, 120],
  [680, -90], [630, -240], [540, -390], [380, -450], [180, -440],
  [-40, -450], [-240, -440], [-430, -410], [-610, -340], [-710, -220],
  [-720, -60], [-680, 90], [-650, 220],
  [-120, -110], [-75, -135], [140, -120], [190, -95], [220, 70],
];

const DISTANT_HILLS: Array<{ pos: [number, number, number]; scale: [number, number, number] }> = [
  { pos: [-1100, 0, -950], scale: [460, 120, 340] },
  { pos: [-350, 0, -1150], scale: [520, 145, 360] },
  { pos: [450, 0, -1100], scale: [480, 130, 340] },
  { pos: [1150, 0, -750], scale: [420, 115, 380] },
  { pos: [1200, 0, 250], scale: [380, 105, 480] },
  { pos: [-1200, 0, 150], scale: [400, 110, 480] },
  { pos: [0, 0, 1250], scale: [700, 95, 360] },
];

/**
 * Outdoor motorsport environment: natural gradient sky dome, scene-level fog,
 * horizon-extending grass terrain, distant hills, instanced trees, runoff, and grandstands.
 */
export function TrackEnvironment() {
  const { scene } = useThree();
  const shadowsEnabled = useSettingsStore((state) => state.shadowsEnabled);
  const grassTexture = useMemo(() => createGrassTexture(), []);

  const skyMeshRef = useRef<THREE.Mesh>(null);

  const skyMaterial = useMemo(
    () =>
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        depthTest: false,
        fog: false,
        uniforms: {
          topColor: { value: new THREE.Color(ZENITH_COLOR) },
          bottomColor: { value: new THREE.Color(HORIZON_COLOR) },
        },
        vertexShader: `
          varying vec3 vLocalDir;
          void main() {
            vLocalDir = normalize(position);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform vec3 topColor;
          uniform vec3 bottomColor;
          varying vec3 vLocalDir;
          void main() {
            float h = clamp(vLocalDir.y, 0.0, 1.0);
            vec3 col = mix(bottomColor, topColor, pow(h, 0.55));
            gl_FragColor = vec4(col, 1.0);
          }
        `,
      }),
    [],
  );

  useFrame(({ camera }) => {
    if (skyMeshRef.current) {
      skyMeshRef.current.position.copy(camera.position);
    }
  });

  // Attach background & fog directly to THREE.Scene (not a child Group)
  useEffect(() => {
    const prevBg = scene.background;
    const prevFog = scene.fog;
    scene.background = new THREE.Color(HORIZON_COLOR);
    scene.fog = new THREE.Fog(HORIZON_COLOR, 650, 2400);
    return () => {
      scene.background = prevBg;
      scene.fog = prevFog;
    };
  }, [scene]);

  const trunkRef = useRef<THREE.InstancedMesh>(null);
  const canopyRef = useRef<THREE.InstancedMesh>(null);

  const treeInstances = useMemo(() => {
    const items: Array<{ x: number; z: number; scale: number }> = [];
    TREE_CLUSTERS.forEach(([cx, cz], clusterIdx) => {
      for (let j = 0; j < 5; j++) {
        const angle = (clusterIdx * 1.7 + j * 1.25) % (Math.PI * 2);
        const radius = 14 + ((j * 13 + clusterIdx * 7) % 28);
        items.push({
          x: cx + Math.cos(angle) * radius,
          z: cz + Math.sin(angle) * radius,
          scale: 0.85 + ((j + clusterIdx) % 4) * 0.22,
        });
      }
    });
    return items;
  }, []);

  useLayoutEffect(() => {
    const dummy = new THREE.Object3D();
    if (trunkRef.current) {
      treeInstances.forEach((tree, idx) => {
        dummy.position.set(tree.x, 2.5 * tree.scale, tree.z);
        dummy.scale.set(tree.scale, tree.scale, tree.scale);
        dummy.updateMatrix();
        trunkRef.current?.setMatrixAt(idx, dummy.matrix);
      });
      trunkRef.current.instanceMatrix.needsUpdate = true;
    }
    if (canopyRef.current) {
      treeInstances.forEach((tree, idx) => {
        dummy.position.set(tree.x, 7.2 * tree.scale, tree.z);
        dummy.scale.set(tree.scale, tree.scale, tree.scale);
        dummy.updateMatrix();
        canopyRef.current?.setMatrixAt(idx, dummy.matrix);
      });
      canopyRef.current.instanceMatrix.needsUpdate = true;
    }
  }, [treeInstances]);

  return (
    <group name="track-environment">
      {/* Camera-centered continuous gradient sky dome (immune to far-plane clipping) */}
      <mesh ref={skyMeshRef} material={skyMaterial} renderOrder={-1000} frustumCulled={false}>
        <sphereGeometry args={[1800, 48, 32]} />
      </mesh>

      {/* Horizon-extending grass terrain */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} receiveShadow={shadowsEnabled}>
        <planeGeometry args={[5600, 5600]} />
        <meshStandardMaterial map={grassTexture} roughness={0.95} metalness={0.02} />
      </mesh>

      {/* Distant landscape hills */}
      {DISTANT_HILLS.map((hill, idx) => (
        <mesh key={idx} position={hill.pos} scale={hill.scale}>
          <coneGeometry args={[1, 1, 7]} />
          <meshStandardMaterial color="#3c6648" roughness={0.95} />
        </mesh>
      ))}

      {/* Instanced trackside & infield trees */}
      <instancedMesh
        ref={trunkRef}
        args={[undefined, undefined, treeInstances.length]}
        castShadow={shadowsEnabled}
      >
        <cylinderGeometry args={[0.45, 0.65, 5, 6]} />
        <meshStandardMaterial color="#5c4033" roughness={0.9} />
      </instancedMesh>
      <instancedMesh
        ref={canopyRef}
        args={[undefined, undefined, treeInstances.length]}
        castShadow={shadowsEnabled}
        receiveShadow={shadowsEnabled}
      >
        <coneGeometry args={[3.6, 8.5, 7]} />
        <meshStandardMaterial color="#274e2e" roughness={0.9} />
      </instancedMesh>

      {/* Paddock rear service road */}
      <mesh position={[0, 0.08, 220]} receiveShadow={shadowsEnabled}>
        <boxGeometry args={[480, 0.02, 9]} />
        <meshStandardMaterial
          color="#373c47"
          roughness={0.88}
          polygonOffset
          polygonOffsetFactor={-1}
          polygonOffsetUnits={-1}
        />
      </mesh>

      {/* Asphalt runoff aprons at Turn 1 and Hairpin */}
      <mesh position={[660, 0.08, 155]} rotation={[-Math.PI / 2, 0, -0.35]} receiveShadow={shadowsEnabled}>
        <planeGeometry args={[50, 110]} />
        <meshStandardMaterial
          color="#343842"
          roughness={0.85}
          polygonOffset
          polygonOffsetFactor={-1}
          polygonOffsetUnits={-1}
        />
      </mesh>
      <mesh position={[-680, 0.08, -206]} rotation={[-Math.PI / 2, 0, 0.15]} receiveShadow={shadowsEnabled}>
        <planeGeometry args={[52, 120]} />
        <meshStandardMaterial
          color="#343842"
          roughness={0.85}
          polygonOffset
          polygonOffsetFactor={-1}
          polygonOffsetUnits={-1}
        />
      </mesh>

      {/* Gravel runoff traps */}
      {TRACK_CONFIG.gravelTraps.map((trap) => (
        <mesh
          key={trap.id}
          position={[trap.position[0], 0.1, trap.position[2]]}
          rotation={[-Math.PI / 2, 0, trap.rotationY]}
          receiveShadow={shadowsEnabled}
        >
          <planeGeometry args={trap.size} />
          <meshStandardMaterial
            color="#b5a387"
            roughness={0.95}
            polygonOffset
            polygonOffsetFactor={-2}
            polygonOffsetUnits={-2}
          />
        </mesh>
      ))}

      {/* Detailed Grandstands with tiered seating, supports, stairways, and roof */}
      {TRACK_CONFIG.grandstands.map((gs) => (
        <group key={gs.id} position={gs.position} rotation={[0, gs.rotationY, 0]}>
          {Array.from({ length: gs.rows }).map((_, row) => (
            <mesh
              key={row}
              position={[0, 1.0 + row * 1.15, -row * 1.6]}
              castShadow={shadowsEnabled}
              receiveShadow={shadowsEnabled}
            >
              <boxGeometry args={[gs.length, 1.15, 1.75]} />
              <meshStandardMaterial
                color={row % 2 === 0 ? '#334155' : '#475569'}
                roughness={0.75}
              />
            </mesh>
          ))}
          {[-gs.length * 0.3, 0, gs.length * 0.3].map((stairX, sIdx) => (
            <mesh
              key={sIdx}
              position={[stairX, 0.6 + (gs.rows * 1.15) / 2, -(gs.rows * 1.6) / 2]}
              rotation={[0.62, 0, 0]}
            >
              <boxGeometry args={[2.4, 0.25, gs.rows * 2.0]} />
              <meshStandardMaterial color="#94a3b8" roughness={0.7} />
            </mesh>
          ))}
          {[-gs.length * 0.44, 0, gs.length * 0.44].map((colX, cIdx) => (
            <mesh
              key={cIdx}
              position={[colX, 1.5 + gs.rows * 0.65, -gs.rows * 1.6 - 1.2]}
              castShadow={shadowsEnabled}
            >
              <boxGeometry args={[0.9, 3.0 + gs.rows * 1.3, 0.9]} />
              <meshStandardMaterial color="#1e293b" roughness={0.5} metalness={0.5} />
            </mesh>
          ))}
          <mesh
            position={[0, 3.2 + gs.rows * 1.15, -(gs.rows * 1.6) / 2]}
            castShadow={shadowsEnabled}
          >
            <boxGeometry args={[gs.length + 4, 0.45, gs.rows * 1.85]} />
            <meshStandardMaterial color="#e2e8f0" roughness={0.5} metalness={0.25} />
          </mesh>
        </group>
      ))}

      {/* Fictional trackside advertising panels */}
      {TRACK_CONFIG.adBoards.map((board) => (
        <group key={board.id} position={board.position} rotation={[0, board.rotationY, 0]}>
          <mesh position={[0, 1.5, 0]} castShadow={shadowsEnabled}>
            <boxGeometry args={[board.width, 2.2, 0.4]} />
            <meshStandardMaterial color="#0f172a" roughness={0.5} />
          </mesh>
          <mesh position={[0, 1.5, 0.22]}>
            <boxGeometry args={[board.width - 1.2, 0.65, 0.05]} />
            <meshStandardMaterial color={board.accentColor} roughness={0.4} />
          </mesh>
        </group>
      ))}
    </group>
  );
}
