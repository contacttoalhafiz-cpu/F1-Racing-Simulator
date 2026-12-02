import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Activity,
  ArrowLeft,
  Bug,
  Camera,
  Gauge,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Settings,
  Terminal,
} from 'lucide-react';
import { ROUTES } from '@/app/routes';
import { Button } from '@/components/Button';
import { SettingsPanel } from '@/features/settings/SettingsPage';
import { GAME_CONFIG, type InspectionCameraMode } from '@/data/gameConfig';
import { GameCanvas } from '@/game/engine/GameCanvas';
import { buildTrackData } from '@/game/track/TrackBuilder';
import { TRACK_CONFIG } from '@/game/track/TrackConfig';
import { VEHICLE_CONFIG } from '@/game/vehicle/VehicleConfig';
import { useSessionStore } from '@/store/useSessionStore';
import { useSettingsStore } from '@/store/useSettingsStore';
import { useAudioStore } from '@/store/useAudioStore';
import { audioManager } from '@/game/audio/AudioManager';
import { CircuitMinimap } from './CircuitMinimap';
import {
  AIDebugDrawer,
  DrivingTelemetryCluster,
  LeaderboardPanel,
  PhysicsDebugDrawer,
  SyncDiagnosticsDrawer,
  TimingPanel,
} from './DrivingHud';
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

/**
 * Quick Test session screen with clean Normal Gameplay HUD (EA F1-inspired
 * telemetry, timing, and live minimap) and collapsible Developer Mode (F2).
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
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [wasPausedBeforeSettings, setWasPausedBeforeSettings] = useState(false);
  const debugOverlayEnabled = useSessionStore((state) => state.debugOverlayEnabled);
  const setDebugOverlayEnabled = useSessionStore((state) => state.setDebugOverlayEnabled);
  const physicsDebugEnabled = useSessionStore((state) => state.physicsDebugEnabled);
  const setPhysicsDebugEnabled = useSessionStore((state) => state.setPhysicsDebugEnabled);
  const syncDebugEnabled = useSessionStore((state) => state.syncDebugEnabled);
  const setSyncDebugEnabled = useSessionStore((state) => state.setSyncDebugEnabled);
  const cockpitDebugOverrides = useSessionStore((state) => state.cockpitDebugOverrides);
  const setCockpitDebugOverrides = useSessionStore((state) => state.setCockpitDebugOverrides);
  const triggerVehicleReset = useSessionStore((state) => state.triggerVehicleReset);

  const developerMode = useSettingsStore((state) => state.developerMode);
  const setDeveloperMode = useSettingsStore((state) => state.setDeveloperMode);
  const hudVisible = useSettingsStore((state) => state.hudVisible);
  const hudScale = useSettingsStore((state) => state.hudScale);
  const hudOpacity = useSettingsStore((state) => state.hudOpacity);
  const cockpitFov = useSettingsStore((state) => state.cockpitFov);
  const setCockpitFov = useSettingsStore((state) => state.setCockpitFov);

  const [fps, setFps] = useState<number>(0);
  const trackData = useMemo(() => buildTrackData(TRACK_CONFIG), []);
  const trackLengthKm = (trackData.totalLength / 1000).toFixed(2);
  const audioSettings = useAudioStore();

  useEffect(() => {
    audioManager.applySettings({
      masterVolume: audioSettings.masterVolume,
      engineVolume: audioSettings.engineVolume,
      opponentEngineVolume: audioSettings.opponentEngineVolume,
      transmissionVolume: audioSettings.transmissionVolume,
      tyresVolume: audioSettings.tyresVolume,
      windVolume: audioSettings.windVolume,
      environmentVolume: audioSettings.environmentVolume,
      effectsVolume: audioSettings.effectsVolume,
      uiVolume: audioSettings.uiVolume,
      spatialAudioEnabled: audioSettings.spatialAudioEnabled,
      muted: audioSettings.muted,
    });
  }, [
    audioSettings.masterVolume,
    audioSettings.engineVolume,
    audioSettings.opponentEngineVolume,
    audioSettings.transmissionVolume,
    audioSettings.tyresVolume,
    audioSettings.windVolume,
    audioSettings.environmentVolume,
    audioSettings.effectsVolume,
    audioSettings.uiVolume,
    audioSettings.spatialAudioEnabled,
    audioSettings.muted,
  ]);

  useEffect(() => {
    audioManager.setPaused(isPaused);
  }, [isPaused]);

  useEffect(() => {
    // Attempt start immediately; if browser autoplay blocks, resume on first user gesture
    audioManager.startSession();
    const unlock = () => {
      audioManager.startSession();
    };
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
      audioManager.stopSession();
    };
  }, []);

  useEffect(() => {
    if (!showFps && !physicsDebugEnabled && !syncDebugEnabled) return;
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
  }, [showFps, physicsDebugEnabled, syncDebugEnabled]);

  const activeOverrides = cockpitDebugOverrides ?? {
    eyeHeightOffset: 0,
    eyeLongitudinalOffset: 0,
    pitchDeg: VEHICLE_CONFIG.mounts.cockpitCameraPitchDeg,
  };

  // Prevent button clicks from holding keyboard focus and stealing Space/Enter
  const preventFocus = (e: React.MouseEvent) => e.preventDefault();

  return (
    <div className="test-session">
      <div className="test-session__viewport">
        <GameCanvas />
      </div>

      <header className="test-session__hud-top">
        {hudVisible && (
          <div
            className="f1-session"
            style={{
              opacity: hudOpacity,
              transform: `scale(${hudScale})`,
              transformOrigin: 'top left',
            }}
          >
            <div className="f1-session__head">
              <span
                className={`test-session__dot test-session__dot--${engineStatus}`}
                aria-hidden="true"
              />
              <span className="f1-session__type">FREE PRACTICE</span>
              <span className="f1-session__divider">•</span>
              <span className="f1-session__circuit">
                {TRACK_CONFIG.metadata.name.toUpperCase()} ({trackLengthKm} KM)
              </span>
            </div>
            <div className="f1-session__meta">
              <span>LAP 1</span>
              <span className="f1-session__divider">|</span>
              <span>POS —</span>
              <span className="f1-session__divider">|</span>
              <span>
                {errorMessage
                  ? errorMessage
                  : isPaused
                    ? 'PAUSED'
                    : engineStatus === 'ready'
                      ? 'LIVE'
                      : engineStatus.toUpperCase()}
              </span>
              {developerMode && showFps && (
                <>
                  <span className="f1-session__divider">|</span>
                  <span>{fps} FPS</span>
                </>
              )}
            </div>
          </div>
        )}

        <div className="test-session__top-right-wrap">
          {!developerMode ? (
            <div className="f1-quick-actions">
              <button
                type="button"
                className="f1-quick-btn"
                onMouseDown={preventFocus}
                onClick={() => setIsPaused(!isPaused)}
                title="Pause / Resume (Esc)"
              >
                {isPaused ? <Play size={13} /> : <Pause size={13} />}
                <span>{isPaused ? 'Resume' : 'Pause'}</span>
              </button>
              <button
                type="button"
                className="f1-quick-btn"
                onMouseDown={preventFocus}
                onClick={() => setDeveloperMode(true)}
                title="Open Developer Toolbar (F2)"
              >
                <Terminal size={13} />
                <span>Dev (F2)</span>
              </button>
            </div>
          ) : (
            <nav className="test-session__controls" aria-label="Developer controls">
              {CAMERA_MODES.map((mode) => (
                <Button
                  key={mode.id}
                  className="test-session__tool-btn"
                  variant={inspectionCamera === mode.id ? 'primary' : 'secondary'}
                  size="md"
                  icon={mode.id === 'overview' ? <Camera size={14} /> : undefined}
                  onMouseDown={preventFocus}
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
                onMouseDown={preventFocus}
                onClick={() => setShowFps(!showFps)}
              >
                FPS
              </Button>
              <Button
                className="test-session__tool-btn"
                variant={physicsDebugEnabled ? 'primary' : 'secondary'}
                size="md"
                icon={<Gauge size={14} />}
                onMouseDown={preventFocus}
                onClick={() => setPhysicsDebugEnabled(!physicsDebugEnabled)}
              >
                Telemetry
              </Button>
              <Button
                className="test-session__tool-btn"
                variant={syncDebugEnabled ? 'primary' : 'secondary'}
                size="md"
                icon={<RefreshCw size={14} />}
                onMouseDown={preventFocus}
                onClick={() => setSyncDebugEnabled(!syncDebugEnabled)}
              >
                Sync
              </Button>
              <Button
                className="test-session__tool-btn"
                variant={debugOverlayEnabled ? 'primary' : 'secondary'}
                size="md"
                icon={<Bug size={14} />}
                onMouseDown={preventFocus}
                onClick={() => setDebugOverlayEnabled(!debugOverlayEnabled)}
              >
                Mounts
              </Button>
              <Button
                className="test-session__tool-btn"
                variant={isPaused ? 'primary' : 'secondary'}
                size="md"
                icon={isPaused ? <Play size={14} /> : <Pause size={14} />}
                onMouseDown={preventFocus}
                onClick={() => setIsPaused(!isPaused)}
              >
                {isPaused ? 'Resume' : 'Pause'}
              </Button>
              <Button
                className="test-session__tool-btn"
                variant="secondary"
                size="md"
                icon={<Settings size={14} />}
                onMouseDown={preventFocus}
                onClick={() => {
                  setWasPausedBeforeSettings(isPaused);
                  setIsPaused(true);
                  setSettingsOpen(true);
                }}
              >
                Settings
              </Button>
              <Button
                className="test-session__tool-btn"
                variant="secondary"
                size="md"
                icon={<Terminal size={14} />}
                onMouseDown={preventFocus}
                onClick={() => setDeveloperMode(false)}
              >
                Hide (F2)
              </Button>
              <Button
                className="test-session__tool-btn"
                variant="primary"
                size="md"
                icon={<ArrowLeft size={14} />}
                onMouseDown={preventFocus}
                onClick={() => navigate(ROUTES.MENU)}
              >
                Menu
              </Button>
            </nav>
          )}
          <TimingPanel />
        </div>
      </header>

      <LeaderboardPanel />
      <AIDebugDrawer />

      {settingsOpen && (
        <div className="settings-overlay-backdrop" role="dialog" aria-label="Practice Settings">
          <SettingsPanel
            context="free-practice"
            onClose={() => {
              setSettingsOpen(false);
              setIsPaused(wasPausedBeforeSettings);
            }}
          />
        </div>
      )}

      {developerMode && debugOverlayEnabled && (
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

      <PhysicsDebugDrawer fps={fps} />
      <SyncDiagnosticsDrawer />

      {isPaused && (
        <div className="test-session__pause-overlay" role="dialog" aria-label="Simulation Paused">
          <div className="test-session__pause-card">
            <h2>SESSION PAUSED</h2>
            <p>
              W/Up: Throttle • Space: Brake • S/Down: Reverse • A/D: Steer • Q/E: Shift • R: Reset •
              C: Camera • F2: Dev
            </p>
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
                HUD &amp; Driving Settings
              </Button>
              <Button variant="secondary" size="md" onClick={() => navigate(ROUTES.MENU)}>
                Return to Menu
              </Button>
            </div>
          </div>
        </div>
      )}

      <footer className="test-session__hud-bottom">
        <CircuitMinimap trackData={trackData} />
        <DrivingTelemetryCluster />
      </footer>
    </div>
  );
}
