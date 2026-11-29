import { QUALITY_PRESETS } from '@/data/gameConfig';
import { useSettingsStore } from '@/store/useSettingsStore';

/**
 * Daylight motorsport lighting rig with balanced sky/ground hemisphere fill
 * and wide-area directional shadows across the 4 km circuit.
 */
export function SceneLighting() {
  const shadowsEnabled = useSettingsStore((state) => state.shadowsEnabled);
  const graphicsQuality = useSettingsStore((state) => state.graphicsQuality);
  const shadowMapSize = QUALITY_PRESETS[graphicsQuality].shadowMapSize;

  return (
    <>
      <ambientLight intensity={0.45} color="#f1f5f9" />
      <hemisphereLight args={['#e2ecf7', '#3f5a3e', 0.9]} />

      {/* Primary sun directional light casting circuit-wide shadows */}
      <directionalLight
        position={[320, 560, 260]}
        intensity={2.2}
        color="#fffbeb"
        castShadow={shadowsEnabled}
        shadow-mapSize-width={shadowMapSize}
        shadow-mapSize-height={shadowMapSize}
        shadow-camera-near={50}
        shadow-camera-far={1600}
        shadow-camera-left={-750}
        shadow-camera-right={750}
        shadow-camera-top={750}
        shadow-camera-bottom={-750}
        shadow-bias={-0.0005}
      />

      {/* Cool sky fill light for opposite-side chassis & barrier definition */}
      <directionalLight position={[-380, 260, -320]} intensity={0.55} color="#cbd5e1" />
    </>
  );
}
