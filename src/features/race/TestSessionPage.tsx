import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Activity, ArrowLeft, Bug, Camera, Layers, RotateCcw, Settings } from 'lucide-react';
import { ROUTES } from '@/app/routes';
import { Button } from '@/components/Button';
import { GAME_CONFIG, type InspectionCameraMode, QUALITY_PRESETS } from '@/data/gameConfig';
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
  { id: 'car-inspection', label: 'Car Inspect' },
];

/**
 * Quick Test session screen hosting the 3D GameCanvas, compact single-row
 * inspection camera toolbar, optional FPS counter, and dev-only cockpit debug drawer.
 */
export function TestSessionPage() {
  const navigate = useNavigate();
  const engineStatus = useSessionStore((state) => state.engineStatus);
  const errorMessage = useSessionStore((state) => state.errorMessage);
  const inspectionCamera = useSessionStore((state) => state.inspectionCamera);
  const setInspectionCamera = useSessionStore((state) => state.setInspectionCamera);
  const showFps = useSessionStore((state) => state.showFps);
  const setShowFps = useSessionStore((state) => state.setShowFps);
  const debugOverlayEnabled = useSessionStore((state) => state.debugOverlayEnabled);
  const setDebugOverlayEnabled = useSessionStore((state) => state.setDebugOverlayEnabled);
  const cockpitDebugOverrides = useSessionStore((state) => state.cockpitDebugOverrides);
  const setCockpitDebugOverrides = useSessionStore((state) => state.setCockpitDebugOverrides);

  const graphicsQuality = useSettingsStore((state) => state.graphicsQuality);
  const shadowsEnabled = useSettingsStore((state) => state.shadowsEnabled);
  const cockpitFov = useSettingsStore((state) => state.cockpitFov);
  const setCockpitFov = useSettingsStore((state) => state.setCockpitFov);

  const [fps, setFps] = useState<number>(0);
  const trackLengthMeters = useMemo(() => Math.round(buildTrackData(TRACK_CONFIG).totalLength), []);

  useEffect(() => {
    if (!showFps) return;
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
  }, [showFps]);

  const activeOverrides = cockpitDebugOverrides ?? {
    eyeHeightOffset: 0,
    eyeLongitudinalOffset: 0,
    pitchDeg: VEHICLE_CONFIG.mounts.cockpitCameraPitchDeg,
  };

  return (
    <div className="test-session">
      <div className="test-session__viewport">
        <GameCanvas />
      </div>

      <header className="test-session__hud-top">
        <div className="test-session__badge">
          <span
            className={`test-session__dot test-session__dot--${engineStatus}`}
            aria-hidden="true"
          />
          <div>
            <div className="test-session__title">
              {TRACK_CONFIG.metadata.name.toUpperCase()} ({(trackLengthMeters / 1000).toFixed(2)} KM)
            </div>
            <div className="test-session__status">
              {errorMessage
                ? errorMessage
                : `ENGINE: ${engineStatus.toUpperCase()}${showFps ? ` | ${fps} FPS` : ''}`}
            </div>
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
            variant={debugOverlayEnabled ? 'primary' : 'secondary'}
            size="md"
            icon={<Bug size={14} />}
            onClick={() => setDebugOverlayEnabled(!debugOverlayEnabled)}
          >
            Debug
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
            Return to Menu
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
            <span>Vertical FOV: {cockpitFov}°</span>
            <input
              type="range"
              min={GAME_CONFIG.minFov}
              max={GAME_CONFIG.maxFov}
              step={1}
              value={cockpitFov}
              onChange={(e) => setCockpitFov(Number(e.target.value))}
            />
          </label>

          <div className="test-session__debug-legend">
            <div>Origin: Yellow | Forward (-Z): Green</div>
            <div>Eye/Ray: Cyan | SW Pivot: Magenta</div>
            <div>Axles: Orange | Halo Mounts: Lime</div>
          </div>
        </aside>
      )}

      <footer className="test-session__hud-bottom">
        <div className="test-session__readout">
          <Layers size={14} />
          <span>QUALITY: {QUALITY_PRESETS[graphicsQuality].label.toUpperCase()}</span>
          <span className="test-session__divider">|</span>
          <span>SHADOWS: {shadowsEnabled ? 'ON' : 'OFF'}</span>
          <span className="test-session__divider">|</span>
          <span>VFOV: {cockpitFov}°</span>
        </div>
        <div className="test-session__notice">
          STATIC CIRCUIT &amp; CHASSIS INSPECTION — DRIVING PHYSICS SCHEDULED FOR LATER MILESTONES
        </div>
      </footer>
    </div>
  );
}
