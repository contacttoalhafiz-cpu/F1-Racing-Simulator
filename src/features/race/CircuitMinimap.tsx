import { memo, useEffect, useMemo, useRef } from 'react';
import type { BuiltTrackData } from '@/game/track/TrackBuilder';
import { liveVehiclePose } from '@/store/useSessionStore';
import { useSettingsStore } from '@/store/useSettingsStore';

export interface MinimapOpponent {
  id: string;
  position: [number, number, number];
  yaw: number;
  color: string;
}

interface CircuitMinimapProps {
  trackData: BuiltTrackData;
  opponents?: MinimapOpponent[];
}

export interface MinimapProjection {
  viewBox: string;
  toSvg: (worldX: number, worldZ: number) => [number, number];
  trackPath: string;
  pitPath: string;
  startFinishLine: { x1: number; y1: number; x2: number; y2: number };
  sectorMarkers: Array<{ sector: number; x: number; y: number }>;
}

/**
 * Projects 3D world XZ track geometry into a centered, aspect-ratio-preserving SVG viewBox.
 */
export function buildMinimapProjection(trackData: BuiltTrackData): MinimapProjection {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;

  for (const s of trackData.samples) {
    if (s.position.x < minX) minX = s.position.x;
    if (s.position.x > maxX) maxX = s.position.x;
    if (s.position.z < minZ) minZ = s.position.z;
    if (s.position.z > maxZ) maxZ = s.position.z;
  }

  const spanX = Math.max(1, maxX - minX);
  const spanZ = Math.max(1, maxZ - minZ);
  const padding = Math.max(spanX, spanZ) * 0.08;
  const vbX = minX - padding;
  const vbZ = minZ - padding;
  const vbW = spanX + padding * 2;
  const vbH = spanZ + padding * 2;

  const toSvg = (wx: number, wz: number): [number, number] => [wx, wz];

  const trackPath =
    trackData.samples
      .map((s, idx) => `${idx === 0 ? 'M' : 'L'} ${s.position.x.toFixed(1)} ${s.position.z.toFixed(1)}`)
      .join(' ') + ' Z';

  const pitPts = trackData.pitLaneCurve.getPoints(48);
  const pitPath = pitPts
    .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.z.toFixed(1)}`)
    .join(' ');

  const sf = trackData.startFinishSample;
  const halfSf = sf.width * 0.85;
  const startFinishLine = {
    x1: sf.position.x - sf.normal.x * halfSf,
    y1: sf.position.z - sf.normal.z * halfSf,
    x2: sf.position.x + sf.normal.x * halfSf,
    y2: sf.position.z + sf.normal.z * halfSf,
  };

  const sectorMarkers = trackData.sectors.map((sec) => {
    const pt = trackData.getPositionAtDistance(sec.startDistance);
    return { sector: sec.sector, x: pt.x, y: pt.z };
  });

  return {
    viewBox: `${vbX.toFixed(1)} ${vbZ.toFixed(1)} ${vbW.toFixed(1)} ${vbH.toFixed(1)}`,
    toSvg,
    trackPath,
    pitPath,
    startFinishLine,
    sectorMarkers,
  };
}

/**
 * Live bottom-left SVG circuit minimap driven directly from trackData and
 * liveVehiclePose via requestAnimationFrame (zero React re-renders).
 */
export const CircuitMinimap = memo(function CircuitMinimap({
  trackData,
  opponents = [],
}: CircuitMinimapProps) {
  const hudVisible = useSettingsStore((s) => s.hudVisible);
  const minimapVisible = useSettingsStore((s) => s.minimapVisible);
  const minimapSize = useSettingsStore((s) => s.minimapSize);
  const minimapOpacity = useSettingsStore((s) => s.minimapOpacity);

  const projection = useMemo(() => buildMinimapProjection(trackData), [trackData]);
  const playerMarkerRef = useRef<SVGGElement>(null);

  useEffect(() => {
    if (!hudVisible || !minimapVisible) return;
    let rafId = 0;

    const updateMarker = () => {
      const el = playerMarkerRef.current;
      if (el) {
        const [px, , pz] = liveVehiclePose.position;
        const fwdX = -Math.sin(liveVehiclePose.yaw);
        const fwdZ = -Math.cos(liveVehiclePose.yaw);
        const deg = (Math.atan2(fwdX, -fwdZ) * 180) / Math.PI;
        el.setAttribute(
          'transform',
          `translate(${px.toFixed(2)}, ${pz.toFixed(2)}) rotate(${deg.toFixed(1)})`,
        );
      }
      rafId = requestAnimationFrame(updateMarker);
    };

    rafId = requestAnimationFrame(updateMarker);
    return () => cancelAnimationFrame(rafId);
  }, [hudVisible, minimapVisible]);

  if (!hudVisible || !minimapVisible) return null;

  return (
    <div
      className="f1-minimap"
      style={{
        width: `${minimapSize}px`,
        height: `${Math.round(minimapSize * 0.72)}px`,
        opacity: minimapOpacity,
      }}
      aria-label="Circuit Minimap"
    >
      <svg viewBox={projection.viewBox} className="f1-minimap__svg" preserveAspectRatio="xMidYMid meet">
        {/* Pit lane outline */}
        <path
          d={projection.pitPath}
          fill="none"
          stroke="rgba(148, 163, 184, 0.45)"
          strokeWidth={14}
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Track outer border */}
        <path
          d={projection.trackPath}
          fill="none"
          stroke="rgba(15, 23, 42, 0.9)"
          strokeWidth={34}
          strokeLinejoin="round"
        />

        {/* Main circuit ribbon */}
        <path
          d={projection.trackPath}
          fill="none"
          stroke="rgba(226, 232, 240, 0.72)"
          strokeWidth={20}
          strokeLinejoin="round"
        />

        {/* Sector markers */}
        {projection.sectorMarkers.map((m) => (
          <circle
            key={m.sector}
            cx={m.x}
            cy={m.y}
            r={16}
            fill="rgba(56, 189, 248, 0.75)"
          />
        ))}

        {/* Start / Finish line */}
        <line
          x1={projection.startFinishLine.x1}
          y1={projection.startFinishLine.y1}
          x2={projection.startFinishLine.x2}
          y2={projection.startFinishLine.y2}
          stroke="#e10600"
          strokeWidth={14}
          strokeLinecap="butt"
        />

        {/* Future AI opponent markers */}
        {opponents.map((opp) => (
          <circle
            key={opp.id}
            cx={opp.position[0]}
            cy={opp.position[2]}
            r={22}
            fill={opp.color}
            stroke="#0f172a"
            strokeWidth={6}
          />
        ))}

        {/* Live player marker */}
        <g ref={playerMarkerRef}>
          <polygon
            points="0,-34 24,26 0,14 -24,26"
            fill="#e10600"
            stroke="#ffffff"
            strokeWidth={7}
            strokeLinejoin="round"
          />
        </g>
      </svg>
    </div>
  );
});

