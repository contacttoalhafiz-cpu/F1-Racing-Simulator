import { liveCameraDebug } from '@/game/engine/CameraRig';
import { buildRacingLine, classifyRacingLineColor } from '@/game/track/RacingLineBuilder';
import { buildTrackData } from '@/game/track/TrackBuilder';
import { TRACK_CONFIG } from '@/game/track/TrackConfig';
import { liveSyncDiagnostics, useSessionStore } from '@/store/useSessionStore';
import { useSettingsStore } from '@/store/useSettingsStore';
import { useMemo } from 'react';

const SHIFT_LEDS = [
  '#22c55e', '#22c55e', '#22c55e', '#22c55e', '#22c55e',
  '#ef4444', '#ef4444', '#ef4444', '#ef4444', '#ef4444',
  '#a855f7', '#a855f7', '#a855f7', '#a855f7', '#a855f7',
];

function fmtVec(v: [number, number, number]): string {
  return `[${v[0].toFixed(2)}, ${v[1].toFixed(2)}, ${v[2].toFixed(2)}]`;
}

/**
 * Top-right EA F1-inspired timing panel (prepared for future lap/sector timing;
 * displays honest unavailable states with zero fabricated lap times).
 */
export function TimingPanel() {
  const hudVisible = useSettingsStore((s) => s.hudVisible);
  const timingPanelVisible = useSettingsStore((s) => s.timingPanelVisible);
  const hudScale = useSettingsStore((s) => s.hudScale);
  const hudOpacity = useSettingsStore((s) => s.hudOpacity);
  const developerMode = useSettingsStore((s) => s.developerMode);

  if (!hudVisible || !timingPanelVisible || developerMode) return null;

  return (
    <aside
      className="f1-timing"
      style={{
        opacity: hudOpacity,
        transform: `scale(${hudScale})`,
        transformOrigin: 'top right',
      }}
      aria-label="Timing Information"
    >
      <div className="f1-timing__row f1-timing__row--primary">
        <span className="f1-timing__label">CURRENT</span>
        <span className="f1-timing__value">—:—.———</span>
      </div>
      <div className="f1-timing__subgrid">
        <div>
          <span className="f1-timing__sublabel">PREV</span>
          <span className="f1-timing__subval">—:—.———</span>
        </div>
        <div>
          <span className="f1-timing__sublabel">BEST</span>
          <span className="f1-timing__subval">—:—.———</span>
        </div>
        <div>
          <span className="f1-timing__sublabel">DELTA</span>
          <span className="f1-timing__subval">—.———</span>
        </div>
      </div>
      <div className="f1-timing__sectors" aria-label="Sector indicators">
        <span className="f1-timing__sector">S1 —</span>
        <span className="f1-timing__sector">S2 —</span>
        <span className="f1-timing__sector">S3 —</span>
      </div>
    </aside>
  );
}

/**
 * Bottom-right EA Sports F1-inspired digital racing instrument cluster.
 * Subscribes to 20 Hz telemetry independently of GameCanvas.
 */
export function DrivingTelemetryCluster() {
  const telemetry = useSessionStore((s) => s.telemetry);
  const inspectionCamera = useSessionStore((s) => s.inspectionCamera);
  const hudVisible = useSettingsStore((s) => s.hudVisible);
  const speedometerVisible = useSettingsStore((s) => s.speedometerVisible);
  const hudScale = useSettingsStore((s) => s.hudScale);
  const hudOpacity = useSettingsStore((s) => s.hudOpacity);
  const transmissionMode = useSettingsStore((s) => s.transmissionMode);
  const absEnabled = useSettingsStore((s) => s.absEnabled);
  const tcEnabled = useSettingsStore((s) => s.tcEnabled);

  const isDrivingCamera = inspectionCamera === 'chase' || inspectionCamera === 'cockpit';
  if (!hudVisible || !speedometerVisible || !isDrivingCamera) return null;

  const gearLabel =
    telemetry == null
      ? '1'
      : telemetry.gear === -1
        ? 'R'
        : telemetry.gear === 0
          ? 'N'
          : String(telemetry.gear);

  const rpm = telemetry?.rpm ?? 3800;
  const speedKmh = Math.round(telemetry?.speedKmh ?? 0);
  const rpmPct = Math.max(0, Math.min(100, ((rpm - 3500) / (13000 - 3500)) * 100));
  const ledFrac = Math.max(0, Math.min(1, (rpm - 7200) / (12800 - 7200)));
  const litLeds = Math.round(ledFrac * SHIFT_LEDS.length);
  const revLimiterActive = rpm >= 12750;

  const absIntervening =
    absEnabled &&
    telemetry != null &&
    (telemetry.wheels.fl.locked ||
      telemetry.wheels.fr.locked ||
      telemetry.wheels.rl.locked ||
      telemetry.wheels.rr.locked);

  const tcIntervening =
    tcEnabled &&
    telemetry != null &&
    (telemetry.wheels.rl.spinning || telemetry.wheels.rr.spinning);

  const isCompact = inspectionCamera === 'cockpit';

  return (
    <div
      className={`f1-cluster ${isCompact ? 'f1-cluster--compact' : ''} ${
        revLimiterActive ? 'f1-cluster--limiter' : ''
      }`}
      style={{
        opacity: hudOpacity,
        transform: `scale(${hudScale})`,
        transformOrigin: 'bottom right',
      }}
      aria-label="Vehicle Telemetry Cluster"
    >
      {!isCompact && (
        <>
          <div className="f1-cluster__leds" aria-label="Shift indicator LEDs">
            {SHIFT_LEDS.map((color, idx) => (
              <span
                key={idx}
                className="f1-cluster__led"
                style={{
                  backgroundColor: idx < litLeds ? color : 'rgba(255, 255, 255, 0.08)',
                }}
              />
            ))}
          </div>
          <div className="f1-cluster__rpm-bar" aria-label="Engine RPM bar">
            <div className="f1-cluster__rpm-fill" style={{ width: `${rpmPct}%` }} />
          </div>
        </>
      )}

      <div className="f1-cluster__body">
        <div className="f1-cluster__gear-col">
          <div
            className={`f1-cluster__gear ${
              gearLabel === 'R' ? 'is-reverse' : gearLabel === 'N' ? 'is-neutral' : ''
            }`}
          >
            {gearLabel}
          </div>
          <div className="f1-cluster__mode">{transmissionMode.toUpperCase()}</div>
        </div>

        <div className="f1-cluster__speed-col">
          <div className="f1-cluster__speed">{speedKmh}</div>
          <div className="f1-cluster__meta">
            <span>KM/H</span>
            <span>{Math.round(rpm)} RPM</span>
          </div>
        </div>

        {!isCompact && (
          <div className="f1-cluster__inputs">
            <div className="f1-cluster__input-row">
              <span>THR</span>
              <div className="f1-cluster__track">
                <div
                  className="f1-cluster__fill f1-cluster__fill--thr"
                  style={{ width: `${Math.round((telemetry?.throttle ?? 0) * 100)}%` }}
                />
              </div>
            </div>
            <div className="f1-cluster__input-row">
              <span>BRK</span>
              <div className="f1-cluster__track">
                <div
                  className="f1-cluster__fill f1-cluster__fill--brk"
                  style={{ width: `${Math.round((telemetry?.brake ?? 0) * 100)}%` }}
                />
              </div>
            </div>
            <div className="f1-cluster__input-row">
              <span>STR</span>
              <div className="f1-cluster__track">
                <div
                  className="f1-cluster__steer-dot"
                  style={{ left: `${50 - (telemetry?.steer ?? 0) * 45}%` }}
                />
              </div>
            </div>
          </div>
        )}

        <div className="f1-cluster__assists">
          <span
            className={`f1-cluster__tag ${absEnabled ? 'is-on' : ''} ${
              absIntervening ? 'is-intervening' : ''
            }`}
          >
            ABS
          </span>
          <span
            className={`f1-cluster__tag ${tcEnabled ? 'is-on' : ''} ${
              tcIntervening ? 'is-intervening' : ''
            }`}
          >
            TC
          </span>
          {!isCompact && <span className="f1-cluster__tag is-future">ERS —</span>}
          {!isCompact && <span className="f1-cluster__tag is-future">DRS —</span>}
        </div>
      </div>
    </div>
  );
}

export function PhysicsDebugDrawer({ fps }: { fps: number }) {
  const developerMode = useSettingsStore((s) => s.developerMode);
  const racingLineMode = useSettingsStore((s) => s.racingLineMode);
  const physicsDebugEnabled = useSessionStore((s) => s.physicsDebugEnabled);
  const telemetry = useSessionStore((s) => s.telemetry);
  const inspectionCamera = useSessionStore((s) => s.inspectionCamera);

  const racingLine = useMemo(() => buildRacingLine(buildTrackData(TRACK_CONFIG)), []);

  if (!developerMode || !physicsDebugEnabled || !telemetry) return null;

  // Find nearest racing line sample for live diagnostic readout
  const [px, , pz] = telemetry.position;
  let nearestSample = racingLine.samples[0];
  let bestDistSq = Infinity;
  for (const s of racingLine.samples) {
    const dx = px - s.position.x;
    const dz = pz - s.position.z;
    const dSq = dx * dx + dz * dz;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      nearestSample = s;
    }
  }
  const guidanceIdx = classifyRacingLineColor(telemetry.speedMs, nearestSample.targetSpeedMs, 0);
  const guidanceLabels = ['GREEN (ACCEL)', 'YELLOW (LIFT)', 'ORANGE (BRAKE)', 'RED (HARD BRAKE)'];

  return (
    <aside className="test-session__physics-drawer" aria-label="Physics Debug Panel">
      <div className="test-session__debug-header">
        <span>PHYSICS TELEMETRY ({fps} FPS)</span>
      </div>
      <div className="test-session__physics-grid">
        <div>Downforce: {Math.round(telemetry.downforceN)} N</div>
        <div>Drag: {Math.round(telemetry.dragN)} N</div>
        <div>Lat G: {telemetry.lateralG.toFixed(2)} g</div>
        <div>Long G: {telemetry.longitudinalG.toFixed(2)} g</div>
        <div>Surface: {telemetry.surface.toUpperCase()}</div>
        <div>
          Pitch/Roll: {(telemetry.pitchRad * 57.3).toFixed(1)}° /{' '}
          {(telemetry.rollRad * 57.3).toFixed(1)}°
        </div>
        {inspectionCamera === 'chase' && (
          <>
            <div>
              Chase Cfg/Horiz: {liveCameraDebug.configuredDistanceM.toFixed(2)}m /{' '}
              {liveCameraDebug.actualHorizontalDistanceM.toFixed(2)}m
            </div>
            <div>
              Chase 3D/H: {liveCameraDebug.actual3dDistanceM.toFixed(2)}m /{' '}
              {liveCameraDebug.cameraHeightM.toFixed(2)}m
            </div>
            <div>
              Chase FOV/Off: {liveCameraDebug.currentVerticalFovDeg.toFixed(1)}° / +
              {liveCameraDebug.speedOffsetM.toFixed(2)}m
            </div>
            <div>Chase Heading: {(liveCameraDebug.cameraHeadingRad * 57.3).toFixed(1)}°</div>
          </>
        )}
        <div>RL Mode: {racingLineMode.toUpperCase()} ({racingLine.samples.length} segs)</div>
        <div>RL Elev/Rec: 0.18m / {(nearestSample.targetSpeedMs * 3.6).toFixed(0)} km/h</div>
        <div>RL Guidance: {guidanceLabels[guidanceIdx]}</div>
      </div>
      <div className="test-session__wheel-table">
        {(['fl', 'fr', 'rl', 'rr'] as const).map((id) => {
          const w = telemetry.wheels[id];
          return (
            <div key={id} className="test-session__wheel-row">
              <span className="test-session__wheel-id">{id.toUpperCase()}</span>
              <span>{w.surface}</span>
              <span>{Math.round(w.normalLoadN)}N</span>
              <span>{(w.compressionMeters * 1000).toFixed(0)}mm</span>
              <span>{w.slipRatio.toFixed(2)}</span>
              <span>{(w.slipAngleRad * 57.3).toFixed(1)}°</span>
              <span>{w.locked ? 'LOCK' : w.spinning ? 'SPIN' : 'OK'}</span>
            </div>
          );
        })}
      </div>
    </aside>
  );
}

export function SyncDiagnosticsDrawer() {
  const developerMode = useSettingsStore((s) => s.developerMode);
  const syncDebugEnabled = useSessionStore((s) => s.syncDebugEnabled);
  const syncRenderMode = useSessionStore((s) => s.syncRenderMode);
  const setSyncRenderMode = useSessionStore((s) => s.setSyncRenderMode);
  useSessionStore((s) => s.telemetry);

  if (!developerMode || !syncDebugEnabled) return null;
  const d = liveSyncDiagnostics;

  return (
    <aside className="test-session__sync-drawer" aria-label="Sync Diagnostics Panel">
      <div className="test-session__debug-header">
        <span>SYNC DIAGNOSTICS</span>
        <button
          type="button"
          className="test-session__debug-reset"
          onClick={() =>
            setSyncRenderMode(syncRenderMode === 'interpolated' ? 'raw' : 'interpolated')
          }
        >
          Mode: {syncRenderMode.toUpperCase()}
        </button>
      </div>
      <div className="test-session__sync-rows">
        <div>Render Frame: {d.renderFrame} | Tick: {d.physicsTick}</div>
        <div>Substeps/Frame: {d.substepsThisFrame} | Fixed dt: {(d.fixedDt * 1000).toFixed(2)}ms</div>
        <div>Render dt: {(d.renderDelta * 1000).toFixed(2)}ms ({d.frameTimeMs.toFixed(1)}ms)</div>
        <div>Accum: {(d.accumulator * 1000).toFixed(2)}ms | Alpha: {d.alpha.toFixed(3)}</div>
        <div>Prev Phys: {fmtVec(d.prevPhysicsPos)}</div>
        <div>Curr Phys: {fmtVec(d.currPhysicsPos)}</div>
        <div>Interp Pose: {fmtVec(d.interpRenderPos)}</div>
        <div>Chassis World: {fmtVec(d.actualChassisPos)}</div>
        <div>Camera World: {fmtVec(d.cameraWorldPos)}</div>
        <div>Chase Dist: {d.actualChaseDist.toFixed(3)}m | Speed: {d.speedKmh.toFixed(1)} km/h</div>
        <div>
          Cockpit Err: {d.cockpitLocalPosErrMm.toFixed(4)}mm /{' '}
          {d.cockpitLocalRotErrDeg.toFixed(4)}°
        </div>
      </div>
    </aside>
  );
}
