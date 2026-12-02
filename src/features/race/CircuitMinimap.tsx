import { memo, useEffect, useMemo, useRef } from 'react';
import type { BuiltTrackData } from '@/game/track/TrackBuilder';
import { liveVehiclePose, useSessionStore } from '@/store/useSessionStore';
import { type MinimapOrientation, useSettingsStore } from '@/store/useSettingsStore';

export interface MinimapOpponent {
  id: string;
  driverNumber?: string;
  position: [number, number, number];
  yaw: number;
  color: string;
  selected?: boolean;
  inPitLane?: boolean;
}

interface CircuitMinimapProps {
  trackData: BuiltTrackData;
  opponents?: MinimapOpponent[];
  yellowFlagSectors?: number[];
}

export interface MinimapProjection {
  viewBox: string;
  toSvg: (worldX: number, worldZ: number) => [number, number];
  trackPath: string;
  pitPath: string;
  startFinishLine: { x1: number; y1: number; x2: number; y2: number };
  sectorMarkers: Array<{ sector: number; x: number; y: number }>;
}

const DYNAMIC_PLAYER_ANCHOR_Y = 36; // Lower-middle in -100..100 SVG space (more upcoming track ahead)

export function shortestAngleDiffRad(current: number, target: number): number {
  return Math.atan2(Math.sin(target - current), Math.cos(target - current));
}

/**
 * Computes dynamic minimap scale and world-to-SVG transform parameters.
 * At low speed: closer zoom (0.86); at high speed: wider view (0.46) to reveal upcoming corners.
 */
export function computeDynamicMinimapTransform(
  playerX: number,
  playerZ: number,
  yawRad: number,
  speedMs: number,
  orientation: MinimapOrientation,
  autoZoom: boolean,
  manualZoom: number,
): {
  zoom: number;
  rotationDeg: number;
  playerHeadingDeg: number;
  worldTransform: string;
  playerTransform: string;
} {
  const speedFrac = Math.min(1, Math.max(0, speedMs) / 85);
  const zoom = autoZoom ? 0.86 - speedFrac * 0.4 : 0.68 * manualZoom;

  const fwdX = -Math.sin(yawRad);
  const fwdZ = -Math.cos(yawRad);
  const headingDeg = (Math.atan2(fwdX, -fwdZ) * 180) / Math.PI;

  if (orientation === 'heading-up') {
    return {
      zoom,
      rotationDeg: -headingDeg,
      playerHeadingDeg: 0,
      worldTransform: `translate(0, ${DYNAMIC_PLAYER_ANCHOR_Y}) scale(${zoom.toFixed(4)}) rotate(${(-headingDeg).toFixed(2)}) translate(${(-playerX).toFixed(2)}, ${(-playerZ).toFixed(2)})`,
      playerTransform: `translate(0, ${DYNAMIC_PLAYER_ANCHOR_Y})`,
    };
  }

  return {
    zoom,
    rotationDeg: 0,
    playerHeadingDeg: headingDeg,
    worldTransform: `translate(0, ${DYNAMIC_PLAYER_ANCHOR_Y}) scale(${zoom.toFixed(4)}) translate(${(-playerX).toFixed(2)}, ${(-playerZ).toFixed(2)})`,
    playerTransform: `translate(0, ${DYNAMIC_PLAYER_ANCHOR_Y}) rotate(${headingDeg.toFixed(2)})`,
  };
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
 * EA Sports F1-inspired bottom-left circuit minimap supporting Dynamic (player-following,
 * heading-up, speed-dependent zoom) and Full Circuit modes via direct RAF SVG transforms.
 */
export const CircuitMinimap = memo(function CircuitMinimap({
  trackData,
  opponents = [],
  yellowFlagSectors = [],
}: CircuitMinimapProps) {
  const hudVisible = useSettingsStore((s) => s.hudVisible);
  const minimapMode = useSettingsStore((s) => s.minimapMode);
  const minimapOrientation = useSettingsStore((s) => s.minimapOrientation);
  const minimapAutoZoom = useSettingsStore((s) => s.minimapAutoZoom);
  const minimapZoom = useSettingsStore((s) => s.minimapZoom);
  const minimapSize = useSettingsStore((s) => s.minimapSize);
  const minimapOpacity = useSettingsStore((s) => s.minimapOpacity);
  const minimapShowBackground = useSettingsStore((s) => s.minimapShowBackground);
  const minimapShowSectors = useSettingsStore((s) => s.minimapShowSectors);

  const projection = useMemo(() => buildMinimapProjection(trackData), [trackData]);
  const minimapOpponents = useSessionStore((s) => s.minimapOpponents);
  const worldGroupRef = useRef<SVGGElement>(null);
  const playerMarkerRef = useRef<SVGGElement>(null);
  const smoothedYawRef = useRef<number>(liveVehiclePose.yaw);
  const smoothedSpeedRef = useRef<number>(liveVehiclePose.speedMs);
  const initializedRef = useRef<boolean>(false);

  useEffect(() => {
    if (!hudVisible || minimapMode === 'off') return;
    initializedRef.current = false;
    let rafId = 0;
    let lastTime = performance.now();

    const updateMarker = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const [px, , pz] = liveVehiclePose.position;

      if (!initializedRef.current) {
        smoothedYawRef.current = liveVehiclePose.yaw;
        smoothedSpeedRef.current = liveVehiclePose.speedMs;
        initializedRef.current = true;
      } else {
        const yawDiff = shortestAngleDiffRad(smoothedYawRef.current, liveVehiclePose.yaw);
        smoothedYawRef.current += yawDiff * (1 - Math.exp(-9.0 * dt));
        smoothedSpeedRef.current +=
          (liveVehiclePose.speedMs - smoothedSpeedRef.current) * (1 - Math.exp(-4.5 * dt));
      }

      if (minimapMode === 'dynamic') {
        const tf = computeDynamicMinimapTransform(
          px,
          pz,
          smoothedYawRef.current,
          smoothedSpeedRef.current,
          minimapOrientation,
          minimapAutoZoom,
          minimapZoom,
        );
        worldGroupRef.current?.setAttribute('transform', tf.worldTransform);
        playerMarkerRef.current?.setAttribute('transform', tf.playerTransform);
      } else {
        worldGroupRef.current?.setAttribute('transform', '');
        const fwdX = -Math.sin(smoothedYawRef.current);
        const fwdZ = -Math.cos(smoothedYawRef.current);
        const deg = (Math.atan2(fwdX, -fwdZ) * 180) / Math.PI;
        playerMarkerRef.current?.setAttribute(
          'transform',
          `translate(${px.toFixed(2)}, ${pz.toFixed(2)}) rotate(${deg.toFixed(1)})`,
        );
      }

      rafId = requestAnimationFrame(updateMarker);
    };

    rafId = requestAnimationFrame(updateMarker);
    return () => cancelAnimationFrame(rafId);
  }, [
    hudVisible,
    minimapMode,
    minimapOrientation,
    minimapAutoZoom,
    minimapZoom,
  ]);

  if (!hudVisible || minimapMode === 'off') return null;

  const isDynamic = minimapMode === 'dynamic';
  const viewBox = isDynamic ? '-100 -100 200 200' : projection.viewBox;
  const strokeOuter = isDynamic ? 22 : 34;
  const strokeInner = isDynamic ? 15 : 21;
  const pitStroke = isDynamic ? 9 : 14;

  return (
    <div
      className={`f1-minimap ${!minimapShowBackground ? 'f1-minimap--no-bg' : ''}`}
      style={{
        width: `${minimapSize}px`,
        height: `${isDynamic ? minimapSize : Math.round(minimapSize * 0.72)}px`,
        opacity: minimapOpacity,
      }}
      aria-label="Circuit Minimap"
    >
      <svg viewBox={viewBox} className="f1-minimap__svg" preserveAspectRatio="xMidYMid meet">
        <g ref={worldGroupRef}>
          {/* Pit lane */}
          <path
            d={projection.pitPath}
            fill="none"
            stroke="rgba(148, 163, 184, 0.42)"
            strokeWidth={pitStroke}
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Thin light-grey track boundary */}
          <path
            d={projection.trackPath}
            fill="none"
            stroke="rgba(226, 232, 240, 0.78)"
            strokeWidth={strokeOuter}
            strokeLinejoin="round"
          />

          {/* Dark grey track surface */}
          <path
            d={projection.trackPath}
            fill="none"
            stroke="#1e2430"
            strokeWidth={strokeInner}
            strokeLinejoin="round"
          />

          {/* Sector markers & optional yellow flag highlight */}
          {minimapShowSectors &&
            projection.sectorMarkers.map((m) => {
              const isYellow = yellowFlagSectors.includes(m.sector);
              return (
                <circle
                  key={m.sector}
                  cx={m.x}
                  cy={m.y}
                  r={isDynamic ? 10 : 16}
                  fill={isYellow ? '#facc15' : 'rgba(56, 189, 248, 0.8)'}
                />
              );
            })}

          {/* Start / Finish checkered marker */}
          <line
            x1={projection.startFinishLine.x1}
            y1={projection.startFinishLine.y1}
            x2={projection.startFinishLine.x2}
            y2={projection.startFinishLine.y2}
            stroke="#ffffff"
            strokeWidth={isDynamic ? 10 : 14}
            strokeDasharray={isDynamic ? '4 4' : '6 6'}
          />

          {/* Live AI opponent markers */}
          {(opponents.length > 0
            ? opponents
            : minimapOpponents.map((o) => ({
                id: o.id,
                position: [o.x, 0, o.z] as [number, number, number],
                color: o.color,
                selected: false,
                inPitLane: false,
              }))
          ).map((opp) => (
            <g
              key={opp.id}
              transform={`translate(${opp.position[0].toFixed(1)}, ${opp.position[2].toFixed(1)})`}
            >
              <circle
                r={isDynamic ? 6.5 : 18}
                fill={opp.color}
                stroke="#ffffff"
                strokeWidth={isDynamic ? 1.5 : 4}
                opacity={opp.inPitLane ? 0.65 : 1}
              />
            </g>
          ))}
        </g>

        {/* Player arrow marker with subtle highlight */}
        <g ref={playerMarkerRef}>
          {isDynamic ? (
            <>
              <circle r={11} fill="rgba(225, 6, 0, 0.28)" />
              <polygon
                points="0,-9 6.5,7 0,3.5 -6.5,7"
                fill="#e10600"
                stroke="#ffffff"
                strokeWidth={1.8}
                strokeLinejoin="round"
              />
            </>
          ) : (
            <polygon
              points="0,-34 24,26 0,14 -24,26"
              fill="#e10600"
              stroke="#ffffff"
              strokeWidth={7}
              strokeLinejoin="round"
            />
          )}
        </g>
      </svg>
    </div>
  );
});
