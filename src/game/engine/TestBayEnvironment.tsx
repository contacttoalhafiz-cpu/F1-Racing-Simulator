import { Grid } from '@react-three/drei';
import { GAME_CONFIG } from '@/data/gameConfig';
import { useSettingsStore } from '@/store/useSettingsStore';

/**
 * 3D motorsport test-bay environment: asphalt floor, distinct raised inspection
 * platform with perimeter trim, toggleable reference grid, and depth fog.
 */
export function TestBayEnvironment() {
  const shadowsEnabled = useSettingsStore((state) => state.shadowsEnabled);
  const showGrid = useSettingsStore((state) => state.showGrid);

  return (
    <>
      <color attach="background" args={[GAME_CONFIG.sceneBackground]} />
      <fog attach="fog" args={[GAME_CONFIG.sceneBackground, 18, 60]} />

      {/* Main test-bay asphalt floor */}
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, -0.02, 0]}
        receiveShadow={shadowsEnabled}
      >
        <planeGeometry args={[120, 120]} />
        <meshStandardMaterial color="#171b24" roughness={0.82} metalness={0.14} />
      </mesh>

      {/* Raised chassis inspection platform */}
      <mesh position={[0, 0, 0]} receiveShadow={shadowsEnabled}>
        <boxGeometry args={[4.4, 0.05, 7.4]} />
        <meshStandardMaterial color="#232836" roughness={0.55} metalness={0.32} />
      </mesh>

      {/* Platform perimeter trim (front, rear, left, right) */}
      <mesh position={[0, 0.01, -3.72]}>
        <boxGeometry args={[4.48, 0.035, 0.05]} />
        <meshStandardMaterial color="#e10600" emissive="#e10600" emissiveIntensity={0.4} />
      </mesh>
      <mesh position={[0, 0.01, 3.72]}>
        <boxGeometry args={[4.48, 0.035, 0.05]} />
        <meshStandardMaterial color="#e10600" emissive="#e10600" emissiveIntensity={0.4} />
      </mesh>
      <mesh position={[-2.22, 0.01, 0]}>
        <boxGeometry args={[0.05, 0.035, 7.4]} />
        <meshStandardMaterial color="#475569" roughness={0.4} metalness={0.6} />
      </mesh>
      <mesh position={[2.22, 0.01, 0]}>
        <boxGeometry args={[0.05, 0.035, 7.4]} />
        <meshStandardMaterial color="#475569" roughness={0.4} metalness={0.6} />
      </mesh>

      {showGrid && (
        <Grid
          position={[0, 0.002, 0]}
          args={[64, 64]}
          cellSize={1}
          cellThickness={0.65}
          cellColor="#2d3444"
          sectionSize={5}
          sectionThickness={1.15}
          sectionColor="#e10600"
          fadeDistance={38}
          fadeStrength={1.5}
        />
      )}
    </>
  );
}
