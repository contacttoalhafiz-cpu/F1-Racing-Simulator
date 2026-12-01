import { liveCameraDebug } from '@/game/engine/CameraRig';
import { liveSyncDiagnostics, useSessionStore } from '@/store/useSessionStore';
import { useSettingsStore } from '@/store/useSettingsStore';

const SHIFT_LEDS = [
  '#22c55e',
  '#22c55e',
  '#22c55e',
  '#22c55e',
  '#ef4444',
  '#ef4444',
  '#ef4444',
  '#ef4444',
  '#38bdf8',
  '#38bdf8',
  '#38bdf8',
];

function fmtVec(v: [number, number, number]): string {
  return `[${v[0].toFixed(2)}, ${v[1].toFixed(2)}, ${v[2].toFixed(2)}]`;
}

/**
 * Isolated 20 Hz telemetry HUD & debug drawers so high-frequency state updates
 * never trigger re-renders in TestSessionPage or GameCanvas.
 */
export function DrivingTelemetryCluster() {
  const telemetry = useSessionStore((s) => s.telemetry);
  const inspectionCamera = useSessionStore((s) => s.inspectionCamera);
  const hudVisible = useSettingsStore((s) => s.hudVisible);
  const hudScale = useSettingsStore((s) => s.hudScale);
  const transmissionMode = useSettingsStore((s) => s.transmissionMode);
  const absEnabled = useSettingsStore((s) => s.absEnabled);
  const tcEnabled = useSettingsStore((s) => s.tcEnabled);

  const isDrivingCamera = inspectionCamera === 'chase' || inspectionCamera === 'cockpit';
  if (!hudVisible || !isDrivingCamera) return null;

  const gearLabel =
    telemetry == null
      ? '1'
      : telemetry.gear === -1
        ? 'R'
        : telemetry.gear === 0
          ? 'N'
          : String(telemetry.gear);

  const rpm = telemetry?.rpm ?? 3800;
  const rpmBarPct = Math.max(0, Math.min(100, ((rpm - 3500) / (13000 - 3500)) * 100));
  const ledFrac = Math.max(0, Math.min(1, (rpm - 7200) / (12800 - 7200)));
  const litLeds = Math.round(ledFrac * SHIFT_LEDS.length);

  return (
    <div
      className={`test-session__telemetry ${
        inspectionCamera === 'cockpit' ? 'test-session__telemetry--compact' : ''
      }`}
      style={{ transform: `scale(${hudScale})`, transformOrigin: 'bottom right' }}
    >
      {inspectionCamera === 'chase' && (
        <>
          <div className="test-session__leds" aria-label="Shift indicator LEDs">
            {SHIFT_LEDS.map((color, idx) => (
              <span
                key={idx}
                className="test-session__led"
                style={{
                  backgroundColor: idx < litLeds ? color : 'rgba(255, 255, 255, 0.1)',
                }}
              />
            ))}
          </div>
          <div className="test-session__rpm-track" aria-label="Engine RPM bar">
            <div className="test-session__rpm-fill" style={{ width: `${rpmBarPct}%` }} />
          </div>
        </>
      )}

      <div className="test-session__telemetry-main">
        <div className="test-session__gear-box">
          <div className="test-session__gear">{gearLabel}</div>
          <div className="test-session__gear-mode">{transmissionMode.toUpperCase()}</div>
        </div>

        <div className="test-session__speed-block">
          <div className="test-session__speed">{Math.round(telemetry?.speedKmh ?? 0)}</div>
          <div className="test-session__unit">KM/H • {Math.round(rpm)} RPM</div>
        </div>

        {inspectionCamera === 'chase' && (
          <div className="test-session__pedals">
            <div className="test-session__pedal-row">
              <span>THR</span>
              <div className="test-session__bar-track">
                <div
                  className="test-session__bar-fill test-session__bar-fill--throttle"
                  style={{ width: `${Math.round((telemetry?.throttle ?? 0) * 100)}%` }}
                />
              </div>
            </div>
            <div className="test-session__pedal-row">
              <span>BRK</span>
              <div className="test-session__bar-track">
                <div
                  className="test-session__bar-fill test-session__bar-fill--brake"
                  style={{ width: `${Math.round((telemetry?.brake ?? 0) * 100)}%` }}
                />
              </div>
            </div>
            <div className="test-session__pedal-row">
              <span>STR</span>
              <div className="test-session__bar-track test-session__bar-track--steer">
                <div
                  className="test-session__steer-thumb"
                  style={{ left: `${50 - (telemetry?.steer ?? 0) * 45}%` }}
                />
              </div>
            </div>
          </div>
        )}

        <div className="test-session__assist-tags">
          <span className={`test-session__tag ${absEnabled ? 'is-active' : ''}`}>ABS</span>
          <span className={`test-session__tag ${tcEnabled ? 'is-active' : ''}`}>TC</span>
        </div>
      </div>
    </div>
  );
}

export function PhysicsDebugDrawer({ fps }: { fps: number }) {
  const physicsDebugEnabled = useSessionStore((s) => s.physicsDebugEnabled);
  const telemetry = useSessionStore((s) => s.telemetry);
  const inspectionCamera = useSessionStore((s) => s.inspectionCamera);

  if (!physicsDebugEnabled || !telemetry) return null;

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
  const syncDebugEnabled = useSessionStore((s) => s.syncDebugEnabled);
  const syncRenderMode = useSessionStore((s) => s.syncRenderMode);
  const setSyncRenderMode = useSessionStore((s) => s.setSyncRenderMode);
  useSessionStore((s) => s.telemetry); // Refresh at 20 Hz when open

  if (!syncDebugEnabled) return null;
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

