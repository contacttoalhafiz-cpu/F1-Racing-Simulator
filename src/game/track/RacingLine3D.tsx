import { memo, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { InspectionCameraMode } from '@/data/gameConfig';
import { liveVehiclePose, useSessionStore } from '@/store/useSessionStore';
import { useSettingsStore, type RacingLineMode } from '@/store/useSettingsStore';
import type { RaceSessionSnapshot } from '@/game/race/RaceSessionController';
import {
  buildRacingLine,
  classifyRacingLineColor,
  type RacingLineGuidanceLevel,
} from './RacingLineBuilder';
import type { BuiltTrackData } from './TrackBuilder';

interface RacingLine3DProps {
  trackData: BuiltTrackData;
}

const LEVEL_COLORS: Record<RacingLineGuidanceLevel, THREE.Color> = {
  0: new THREE.Color('#22c55e'), // Green: accelerate / maintain
  1: new THREE.Color('#eab308'), // Yellow: lift / prepare to brake
  2: new THREE.Color('#f97316'), // Orange: moderate braking
  3: new THREE.Color('#ef4444'), // Red: significant braking
};

/**
 * Creates a sleek forward-pointing chevron/ribbon segment geometry lying flat in XZ.
 * Built with negated shape Y so rotateX(-PI/2) maps -Y -> +Z while preserving
 * CCW winding and upward (+Y) face normals (avoiding negative-scale backface culling).
 */
export function createChevronGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  // In XY before rotateX(-PI/2): shape.y = -z, so negative y points +Z (forward along sample yaw)
  shape.moveTo(-0.62, 1.05);
  shape.lineTo(0.0, 0.48);
  shape.lineTo(0.62, 1.05);
  shape.lineTo(0.62, -0.58);
  shape.lineTo(0.0, -1.18);
  shape.lineTo(-0.62, -0.58);
  shape.closePath();

  const geo = new THREE.ShapeGeometry(shape);
  geo.rotateX(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Instanced 3D dynamic racing line rendered flush with the track surface,
 * updating per-segment colour guidance from live vehicle speed with zero React re-renders.
 */
export function shouldRenderRacingLine(
  racingLineMode: RacingLineMode,
  raceSnapshot: Pick<RaceSessionSnapshot, 'phase' | 'lightsOut'> | null,
  inspectionCamera: InspectionCameraMode,
  developerMode: boolean,
): boolean {
  if (racingLineMode === 'off') return false;

  const isDrivingCam = inspectionCamera === 'cockpit' || inspectionCamera === 'chase';
  if (!isDrivingCam && !developerMode) return false;

  if (!raceSnapshot) {
    // Free Practice / non-race session
    return true;
  }

  const p = raceSnapshot.phase;
  if (p === 'LIGHTS_OUT' || p === 'RACING' || p === 'FINISHED') return true;
  if (p === 'PAUSED' && raceSnapshot.lightsOut) return true;
  return false;
}

export const RacingLine3D = memo(function RacingLine3D({ trackData }: RacingLine3DProps) {
  const racingLineMode = useSettingsStore((s) => s.racingLineMode);
  const racingLineOpacity = useSettingsStore((s) => s.racingLineOpacity);
  const developerMode = useSettingsStore((s) => s.developerMode);
  const raceSnapshot = useSessionStore((s) => s.raceSnapshot);
  const inspectionCamera = useSessionStore((s) => s.inspectionCamera);

  const isVisible = shouldRenderRacingLine(
    racingLineMode,
    raceSnapshot,
    inspectionCamera,
    developerMode,
  );

  const racingLine = useMemo(() => buildRacingLine(trackData), [trackData]);
  const chevronGeo = useMemo(() => createChevronGeometry(), []);
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const prevLevelsRef = useRef<Uint8Array>(new Uint8Array(racingLine.samples.length));
  const scratchColor = useMemo(() => new THREE.Color(), []);

  useEffect(() => {
    return () => {
      chevronGeo.dispose();
    };
  }, [chevronGeo]);

  // Populate static instance matrices & initial colors when mode changes
  useLayoutEffect(() => {
    const mesh = meshRef.current;
    if (!mesh || racingLineMode === 'off') return;

    const dummy = new THREE.Object3D();
    const cornersOnly = racingLineMode === 'corners';

    racingLine.samples.forEach((sample, idx) => {
      dummy.position.set(sample.position.x, 0.18, sample.position.z);
      dummy.rotation.set(0, sample.yaw, 0);
      const visible = !cornersOnly || sample.isCorner;
      dummy.scale.set(visible ? 1 : 0, visible ? 1 : 0, visible ? 1 : 0);
      dummy.updateMatrix();
      mesh.setMatrixAt(idx, dummy.matrix);
      mesh.setColorAt(idx, LEVEL_COLORS[0]);
      prevLevelsRef.current[idx] = 0;
    });

    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [racingLine, racingLineMode]);

  useFrame((_, delta) => {
    const mesh = meshRef.current;
    if (!mesh || racingLineMode === 'off' || !mesh.instanceColor) return;

    const playerSpeedMs = liveVehiclePose.speedMs;
    const samples = racingLine.samples;
    const prevLevels = prevLevelsRef.current;
    const lerpFactor = Math.min(1, 10 * delta);
    let dirty = false;

    for (let i = 0; i < samples.length; i++) {
      const s = samples[i];
      if (racingLineMode === 'corners' && !s.isCorner) continue;

      const prev = prevLevels[i] as RacingLineGuidanceLevel;
      const next = classifyRacingLineColor(playerSpeedMs, s.targetSpeedMs, prev);
      if (next !== prev) {
        prevLevels[i] = next;
      }

      mesh.getColorAt(i, scratchColor);
      const targetColor = LEVEL_COLORS[next];
      if (
        Math.abs(scratchColor.r - targetColor.r) > 0.01 ||
        Math.abs(scratchColor.g - targetColor.g) > 0.01 ||
        Math.abs(scratchColor.b - targetColor.b) > 0.01
      ) {
        scratchColor.lerp(targetColor, lerpFactor);
        mesh.setColorAt(i, scratchColor);
        dirty = true;
      }
    }

    if (dirty) {
      mesh.instanceColor.needsUpdate = true;
    }
  });

  if (racingLineMode === 'off') return null;

  return (
    <instancedMesh
      ref={meshRef}
      visible={isVisible}
      args={[chevronGeo, undefined, racingLine.samples.length]}
      frustumCulled={false}
      renderOrder={2}
      name="dynamic-racing-line"
    >
      <meshBasicMaterial
        transparent
        opacity={racingLineOpacity}
        depthWrite={false}
        polygonOffset
        polygonOffsetFactor={-5}
        polygonOffsetUnits={-5}
        toneMapped={false}
      />
    </instancedMesh>
  );
});
