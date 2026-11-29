import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Activity, ArrowLeft, Camera, Layers, Settings } from 'lucide-react';
import { ROUTES } from '@/app/routes';
import { Button } from '@/components/Button';
import { type InspectionCameraMode, QUALITY_PRESETS } from '@/data/gameConfig';
import { GameCanvas } from '@/game/engine/GameCanvas';
import { buildTrackData } from '@/game/track/TrackBuilder';
import { TRACK_CONFIG } from '@/game/track/TrackConfig';
import { useSessionStore } from '@/store/useSessionStore';
import { useSettingsStore } from '@/store/useSettingsStore';
import './TestSessionPage.css';

const CAMERA_MODES: Array<{ id: InspectionCameraMode; label: string }> = [
  { id: 'overview', label: 'Overview' },
  { id: 'main-straight', label: 'Main Straight' },
  { id: 'hairpin', label: 'Hairpin' },
  { id: 'pit-lane', label: 'Pit Lane' },
  { id: 'cockpit', label: 'Cockpit' },
  { id: 'car-inspection', label: 'Car Inspect' },
];

/**
 * Quick Test session screen hosting the 3D GameCanvas, inspection camera switcher,
 * optional throttled FPS counter, and minimal telemetry HUD.
 */
export function TestSessionPage() {
  const navigate = useNavigate();
  const engineStatus = useSessionStore((state) => state.engineStatus);
  const errorMessage = useSessionStore((state) => state.errorMessage);
  const inspectionCamera = useSessionStore((state) => state.inspectionCamera);
  const setInspectionCamera = useSessionStore((state) => state.setInspectionCamera);
  const showFps = useSessionStore((state) => state.showFps);
  const setShowFps = useSessionStore((state) => state.setShowFps);

  const graphicsQuality = useSettingsStore((state) => state.graphicsQuality);
  const shadowsEnabled = useSettingsStore((state) => state.shadowsEnabled);
  const cockpitFov = useSettingsStore((state) => state.cockpitFov);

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
              QUICK TEST // {TRACK_CONFIG.metadata.name.toUpperCase()} ({(trackLengthMeters / 1000).toFixed(2)} KM)
            </div>
            <div className="test-session__status">
              {errorMessage
                ? errorMessage
                : `ENGINE: ${engineStatus.toUpperCase()}${showFps ? ` | ${fps} FPS` : ''}`}
            </div>
          </div>
        </div>

        <div className="test-session__controls">
          {CAMERA_MODES.map((mode) => (
            <Button
              key={mode.id}
              variant={inspectionCamera === mode.id ? 'primary' : 'secondary'}
              size="md"
              icon={mode.id === 'overview' ? <Camera size={15} /> : undefined}
              onClick={() => setInspectionCamera(mode.id)}
            >
              {mode.label}
            </Button>
          ))}
          <Button
            variant={showFps ? 'primary' : 'ghost'}
            size="md"
            icon={<Activity size={15} />}
            onClick={() => setShowFps(!showFps)}
          >
            FPS
          </Button>
          <Button
            variant="ghost"
            size="md"
            icon={<Settings size={15} />}
            onClick={() => navigate(ROUTES.SETTINGS)}
          >
            Settings
          </Button>
          <Button
            variant="primary"
            size="md"
            icon={<ArrowLeft size={15} />}
            onClick={() => navigate(ROUTES.MENU)}
          >
            Return to Menu
          </Button>
        </div>
      </header>

      <footer className="test-session__hud-bottom">
        <div className="test-session__readout">
          <Layers size={14} />
          <span>QUALITY: {QUALITY_PRESETS[graphicsQuality].label.toUpperCase()}</span>
          <span className="test-session__divider">|</span>
          <span>SHADOWS: {shadowsEnabled ? 'ON' : 'OFF'}</span>
          <span className="test-session__divider">|</span>
          <span>FOV: {cockpitFov}°</span>
        </div>
        <div className="test-session__notice">
          STATIC CIRCUIT &amp; CHASSIS INSPECTION — DRIVING PHYSICS SCHEDULED FOR LATER MILESTONES
        </div>
      </footer>
    </div>
  );
}
