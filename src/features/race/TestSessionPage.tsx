import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Activity,
  ArrowLeft,
  Bug,
  Camera,
  Gauge,
  Layers,
  Pause,
  Play,
  RotateCcw,
  Settings,
} from 'lucide-react';
import { ROUTES } from '@/app/routes';
import { Button } from '@/components/Button';
import { GAME_CONFIG, type InspectionCameraMode, QUALITY_PRESETS } from '@/data/gameConfig';
import { liveCameraDebug } from '@/game/engine/CameraRig';
import { GameCanvas } from '@/game/engine/GameCanvas';
import { buildTrackData } from '@/game/track/TrackBuilder';
import { TRACK_CONFIG } from '@/game/track/TrackConfig';
import { VEHICLE_CONFIG } from '@/game/vehicle/VehicleConfig';
import { useSessionStore } from '@/store/useSessionStore';
import { useSettingsStore } from '@/store/useSettingsStore';
import './TestSessionPage.css';

const CAMERA_MODES: Array<{ id: InspectionCameraMode; label: string }> = [
  { id: 'overview', label: 'Overview' },
  { id: 'main-straight', label: 'Straight' },
  { id: 'hairpin', label: 'Hairpin' },
  { id: 'pit-lane', label: 'Pit Lane' },
  { id: 'cockpit', label: 'Cockpit' },
  { id: 'chase', label: 'Chase' },
  { id: 'car-inspection', label: 'Inspect' },
];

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

/**
 * Quick Test session screen hosting the 3D GameCanvas, compact single-row
 * inspection camera toolbar, broadcast-style camera-aware driving HUD,
 * pause overlay, and optional cockpit mount / physics debug drawers.
 */
export function TestSessionPage() {
  const navigate = useNavigate();
  const engineStatus = useSessionStore((state) => state.engineStatus);
  const errorMessage = useSessionStore((state) => state.errorMessage);
  const inspectionCamera = useSessionStore((state) => state.inspectionCamera);
  const setInspectionCamera = useSessionStore((state) => state.setInspectionCamera);
  const showFps = useSessionStore((state) => state.showFps);
  const setShowFps = useSessionStore((state) => state.setShowFps);
  const isPaused = useSessionStore((state) => state.isPaused);
  const setIsPaused = useSessionStore((state) => state.setIsPaused);
  const debugOverlayEnabled = useSessionStore((state) => state.debugOverlayEnabled);
  const setDebugOverlayEnabled = useSessionStore((state) => state.setDebugOverlayEnabled);
  const physicsDebugEnabled = useSessionStore((state) => state.physicsDebugEnabled);
  const setPhysicsDebugEnabled = useSessionStore((state) => state.setPhysicsDebugEnabled);
  const cockpitDebugOverrides = useSessionStore((state) => state.cockpitDebugOverrides);
  const setCockpitDebugOverrides = useSessionStore((state) => state.setCockpitDebugOverrides);
  const telemetry = useSessionStore((state) => state.telemetry);
  const triggerVehicleReset = useSessionStore((state) => state.triggerVehicleReset);

  const graphicsQuality = useSettingsStore((state) => state.graphicsQuality);
  const cockpitFov = useSettingsStore((state) => state.cockpitFov);
  const setCockpitFov = useSettingsStore((state) => state.setCockpitFov);
  const chaseFov = useSettingsStore((state) => state.chaseFov);
  const hudVisible = useSettingsStore((state) => state.hudVisible);
  const hudScale = useSettingsStore((state) => state.hudScale);
  const transmissionMode = useSettingsStore((state) => state.transmissionMode);
  const setTransmissionMode = useSettingsStore((state) => state.setTransmissionMode);
  const absEnabled = useSettingsStore((state) => state.absEnabled);
  const setAbsEnabled = useSettingsStore((state) => state.setAbsEnabled);
  const tcEnabled = useSettingsStore((state) => state.tcEnabled);
  const setTcEnabled = useSettingsStore((state) => state.setTcEnabled);

  const [fps, setFps] = useState<number>(0);
  const trackLengthMeters = useMemo(() => Math.round(buildTrackData(TRACK_CONFIG).totalLength), []);

  useEffect(() => {
    if (!showFps && !physicsDebugEnabled) return;
    let frameCount = 0;
    let lastReport = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      frameCount += 1;
      const elapsed = now - lastReport;
      if (elapsed >= 500) {
        setFps(Math.round((frameCount * 1000) / elapsed));
        frameCount = 0;
        lastReport = now;
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [showFps, physicsDebugEnabled]);

  const activeOverrides = cockpitDebugOverrides ?? {
    eyeHeightOffset: 0,
    eyeLongitudinalOffset: 0,
    pitchDeg: VEHICLE_CONFIG.mounts.cockpitCameraPitchDeg,
  };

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

  const activeFov =
    inspectionCamera === 'cockpit'
      ? cockpitFov
      : inspectionCamera === 'chase'
        ? chaseFov
        : inspectionCamera === 'car-inspection'
          ? GAME_CONFIG.carInspectionFov
          : GAME_CONFIG.trackInspectionFov;

  const isDrivingCamera = inspectionCamera === 'chase' || inspectionCamera === 'cockpit';

  return (
    <div className="test-session">
      <div className="test-session__viewport">
        <GameCanvas />
      </div>

      <header className="test-session__hud-top">
        <div className="test-session__session-panel">
          <div className="test-session__session-head">
            <span
              className={`test-session__dot test-session__dot--${engineStatus}`}
              aria-hidden="true"
            />
            <span className="test-session__title">
              {TRACK_CONFIG.metadata.name.toUpperCase()} • {(trackLengthMeters / 1000).toFixed(2)} KM
            </span>
          </div>
          <div className="test-session__session-meta">
            <span>SESSION: TEST DRIVE</span>
            <span className="test-session__divider">|</span>
            <span>{errorMessage ? errorMessage : `SIM: ${isPaused ? 'PAUSED' : engineStatus.toUpperCase()}`}</span>
            {showFps && (
              <>
                <span className="test-session__divider">|</span>
                <span>{fps} FPS</span>
              </>
            )}
            <span className="test-session__divider">|</span>
            <span>LAP —:—.———</span>
          </div>
        </div>

        <nav className="test-session__controls" aria-label="Inspection controls">
          {CAMERA_MODES.map((mode) => (
            <Button
              key={mode.id}
              className="test-session__tool-btn"
              variant={inspectionCamera === mode.id ? 'primary' : 'secondary'}
              size="md"
              icon={mode.id === 'overview' ? <Camera size={14} /> : undefined}
              onClick={() => setInspectionCamera(mode.id)}
            >
              {mode.label}
            </Button>
          ))}
          <Button
            className="test-session__tool-btn"
            variant={showFps ? 'primary' : 'secondary'}
            size="md"
            icon={<Activity size={14} />}
            onClick={() => setShowFps(!showFps)}
          >
            FPS
          </Button>
          <Button
            className="test-session__tool-btn"
            variant={physicsDebugEnabled ? 'primary' : 'secondary'}
            size="md"
            icon={<Gauge size={14} />}
            onClick={() => setPhysicsDebugEnabled(!physicsDebugEnabled)}
          >
            Telemetry
          </Button>
          <Button
            className="test-session__tool-btn"
            variant={debugOverlayEnabled ? 'primary' : 'secondary'}
            size="md"
            icon={<Bug size={14} />}
            onClick={() => setDebugOverlayEnabled(!debugOverlayEnabled)}
          >
            Mounts
          </Button>
          <Button
            className="test-session__tool-btn"
            variant={isPaused ? 'primary' : 'secondary'}
            size="md"
            icon={isPaused ? <Play size={14} /> : <Pause size={14} />}
            onClick={() => setIsPaused(!isPaused)}
          >
            {isPaused ? 'Resume' : 'Pause'}
          </Button>
          <Button
            className="test-session__tool-btn"
            variant="secondary"
            size="md"
            icon={<Settings size={14} />}
            onClick={() => navigate(ROUTES.SETTINGS)}
          >
            Settings
          </Button>
          <Button
            className="test-session__tool-btn"
            variant="primary"
            size="md"
            icon={<ArrowLeft size={14} />}
            onClick={() => navigate(ROUTES.MENU)}
          >
            Menu
          </Button>
        </nav>
      </header>

      {debugOverlayEnabled && (
        <aside className="test-session__debug-drawer" aria-label="Cockpit Debug Inspector">
          <div className="test-session__debug-header">
            <span>COCKPIT &amp; MOUNT DEBUG</span>
            <button
              type="button"
              className="test-session__debug-reset"
              onClick={() => {
                setCockpitDebugOverrides(null);
                setCockpitFov(GAME_CONFIG.defaultFov);
              }}
              title="Reset camera calibration"
            >
              <RotateCcw size={13} /> Reset
            </button>
          </div>

          <label className="test-session__debug-field">
            <span>Eye Height Offset: {activeOverrides.eyeHeightOffset.toFixed(2)}m</span>
            <input
              type="range"
              min={-0.12}
              max={0.15}
              step={0.01}
              value={activeOverrides.eyeHeightOffset}
              onChange={(e) =>
                setCockpitDebugOverrides({
                  ...activeOverrides,
                  eyeHeightOffset: Number(e.target.value),
                })
              }
            />
          </label>

          <label className="test-session__debug-field">
            <span>Eye Longitudinal (Z): {activeOverrides.eyeLongitudinalOffset.toFixed(2)}m</span>
            <input
              type="range"
              min={-0.15}
              max={0.15}
              step={0.01}
              value={activeOverrides.eyeLongitudinalOffset}
              onChange={(e) =>
                setCockpitDebugOverrides({
                  ...activeOverrides,
                  eyeLongitudinalOffset: Number(e.target.value),
                })
              }
            />
          </label>

          <label className="test-session__debug-field">
            <span>Camera Pitch: {activeOverrides.pitchDeg.toFixed(1)}°</span>
            <input
              type="range"
              min={-12}
              max={6}
              step={0.5}
              value={activeOverrides.pitchDeg}
              onChange={(e) =>
                setCockpitDebugOverrides({
                  ...activeOverrides,
                  pitchDeg: Number(e.target.value),
                })
              }
            />
          </label>

          <label className="test-session__debug-field">
            <span>Cockpit Vertical FOV: {cockpitFov}°</span>
            <input
              type="range"
              min={GAME_CONFIG.minFov}
              max={GAME_CONFIG.maxFov}
              step={1}
              value={cockpitFov}
              onChange={(e) => setCockpitFov(Number(e.target.value))}
            />
          </label>
        </aside>
      )}

      {physicsDebugEnabled && telemetry && (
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
                <div>Chase Cfg/Horiz: {liveCameraDebug.configuredDistanceM.toFixed(2)}m / {liveCameraDebug.actualHorizontalDistanceM.toFixed(2)}m</div>
                <div>Chase 3D/H: {liveCameraDebug.actual3dDistanceM.toFixed(2)}m / {liveCameraDebug.cameraHeightM.toFixed(2)}m</div>
                <div>Chase FOV/Off: {liveCameraDebug.currentVerticalFovDeg.toFixed(1)}° / +{liveCameraDebug.speedOffsetM.toFixed(2)}m</div>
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
      )}

      {isPaused && (
        <div className="test-session__pause-overlay" role="dialog" aria-label="Simulation Paused">
          <div className="test-session__pause-card">
            <h2>SIMULATION PAUSED</h2>
            <p>W/Up: Throttle • Space: Brake • S/Down: Reverse • A/D: Steer • Q/E: Shift • R: Reset • C: Camera</p>
            <div className="test-session__pause-actions">
              <Button variant="primary" size="md" onClick={() => setIsPaused(false)}>
                Resume Driving
              </Button>
              <Button
                variant="secondary"
                size="md"
                onClick={() => {
                  triggerVehicleReset();
                  setIsPaused(false);
                }}
              >
                Reset Car to Grid (R)
              </Button>
              <Button variant="secondary" size="md" onClick={() => navigate(ROUTES.SETTINGS)}>
                Settings
              </Button>
              <Button variant="secondary" size="md" onClick={() => navigate(ROUTES.MENU)}>
                Return to Menu
              </Button>
            </div>
          </div>
        </div>
      )}

      <footer className="test-session__hud-bottom">
        <div className="test-session__readout">
          <Layers size={14} />
          <span>{QUALITY_PRESETS[graphicsQuality].label.toUpperCase()}</span>
          <span className="test-session__divider">|</span>
          <span>VFOV {activeFov}°</span>
          <span className="test-session__divider">|</span>
          <button
            type="button"
            className="test-session__assist-btn"
            onClick={() => setTransmissionMode(transmissionMode === 'auto' ? 'manual' : 'auto')}
          >
            {transmissionMode.toUpperCase()}
          </button>
          <button
            type="button"
            className={`test-session__assist-btn ${absEnabled ? 'is-on' : ''}`}
            onClick={() => setAbsEnabled(!absEnabled)}
          >
            ABS
          </button>
          <button
            type="button"
            className={`test-session__assist-btn ${tcEnabled ? 'is-on' : ''}`}
            onClick={() => setTcEnabled(!tcEnabled)}
          >
            TC
          </button>
          <button
            type="button"
            className="test-session__assist-btn"
            onClick={triggerVehicleReset}
            title="Reset vehicle to starting grid (R)"
          >
            RESET
          </button>
        </div>

        {/* Camera-aware Professional Broadcast Telemetry Cluster */}
        {hudVisible && isDrivingCamera && (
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
                  <div
                    className="test-session__rpm-fill"
                    style={{ width: `${rpmBarPct}%` }}
                  />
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
                <div className="test-session__unit">
                  KM/H • {Math.round(rpm)} RPM
                </div>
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
        )}
      </footer>
    </div>
  );
}
