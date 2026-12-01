import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Play, RotateCcw } from 'lucide-react';
import { ROUTES } from '@/app/routes';
import { Button } from '@/components/Button';
import { Panel } from '@/components/Panel';
import {
  type CameraPreset,
  GAME_CONFIG,
  type GraphicsQuality,
  QUALITY_PRESETS,
} from '@/data/gameConfig';
import { useSettingsStore } from '@/store/useSettingsStore';
import './SettingsPage.css';

const QUALITY_OPTIONS: GraphicsQuality[] = ['low', 'medium', 'high'];
const CAMERA_OPTIONS: Array<{ value: CameraPreset; label: string }> = [
  { value: 'overview', label: 'Test Bay Overview' },
  { value: 'cockpit', label: 'Cockpit Mount' },
];

/**
 * Simulator settings screen. Every control directly updates the 3D engine
 * and persists automatically to localStorage via Zustand.
 */
export function SettingsPage() {
  const navigate = useNavigate();
  const {
    graphicsQuality,
    shadowsEnabled,
    cockpitFov,
    chaseFov,
    chaseFixedDistance,
    cockpitHeadMovement,
    hudVisible,
    hudScale,
    showGrid,
    cameraPreset,
    setGraphicsQuality,
    setShadowsEnabled,
    setCockpitFov,
    setChaseFov,
    setChaseFixedDistance,
    setCockpitHeadMovement,
    setHudVisible,
    setHudScale,
    setShowGrid,
    setCameraPreset,
    resetDefaults,
  } = useSettingsStore();

  return (
    <main className="settings-page">
      <div className="settings-page__shell">
        <header className="settings-page__header">
          <div>
            <p className="settings-page__eyebrow">SIMULATOR CONFIGURATION</p>
            <h1 className="settings-page__title">Settings</h1>
          </div>
          <div className="settings-page__header-actions">
            <Button
              variant="secondary"
              icon={<Play size={16} />}
              onClick={() => navigate(ROUTES.TEST_SESSION)}
            >
              Launch Quick Test
            </Button>
            <Button
              variant="primary"
              icon={<ArrowLeft size={16} />}
              onClick={() => navigate(ROUTES.MENU)}
            >
              Back to Menu
            </Button>
          </div>
        </header>

        <div className="settings-page__grid">
          <Panel
            title="Rendering & Graphics"
            subtitle="Directly controls WebGL pixel ratio, antialiasing, and shadow maps"
          >
            <div className="settings-list">
              <div className="settings-row">
                <div>
                  <div className="settings-row__label">Graphics Quality</div>
                  <div className="settings-row__hint">
                    Adjusts DPR ({QUALITY_PRESETS[graphicsQuality].dpr[1]}x) and shadow resolution
                  </div>
                </div>
                <div className="settings-segmented">
                  {QUALITY_OPTIONS.map((option) => (
                    <button
                      key={option}
                      type="button"
                      className={`settings-segmented__btn ${
                        graphicsQuality === option ? 'is-active' : ''
                      }`}
                      onClick={() => setGraphicsQuality(option)}
                    >
                      {QUALITY_PRESETS[option].label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-row__label">Dynamic Shadows</div>
                  <div className="settings-row__hint">
                    Toggle real-time directional shadow casting in the 3D test bay
                  </div>
                </div>
                <label className="settings-toggle">
                  <input
                    type="checkbox"
                    checked={shadowsEnabled}
                    onChange={(e) => setShadowsEnabled(e.target.checked)}
                  />
                  <span>{shadowsEnabled ? 'Enabled' : 'Disabled'}</span>
                </label>
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-row__label">Reference Floor Grid</div>
                  <div className="settings-row__hint">
                    Show or hide the 3D calibration grid in the test bay
                  </div>
                </div>
                <label className="settings-toggle">
                  <input
                    type="checkbox"
                    checked={showGrid}
                    onChange={(e) => setShowGrid(e.target.checked)}
                  />
                  <span>{showGrid ? 'Visible' : 'Hidden'}</span>
                </label>
              </div>
            </div>
          </Panel>

          <Panel
            title="Camera & Optics"
            subtitle="Controls active camera mount and perspective field of view"
          >
            <div className="settings-list">
              <div className="settings-row">
                <div>
                  <div className="settings-row__label">Default Camera Mount</div>
                  <div className="settings-row__hint">
                    Switch between 3/4 test-bay overview and driver cockpit mount
                  </div>
                </div>
                <div className="settings-segmented">
                  {CAMERA_OPTIONS.map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      className={`settings-segmented__btn ${
                        cameraPreset === option.value ? 'is-active' : ''
                      }`}
                      onClick={() => setCameraPreset(option.value)}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-row__label">
                    Cockpit Vertical FOV ({cockpitFov}°)
                  </div>
                  <div className="settings-row__hint">
                    Default: {GAME_CONFIG.defaultFov}° (Range: {GAME_CONFIG.minFov}° – {GAME_CONFIG.maxFov}°)
                  </div>
                </div>
                <input
                  type="range"
                  className="settings-slider"
                  min={GAME_CONFIG.minFov}
                  max={GAME_CONFIG.maxFov}
                  step={1}
                  value={cockpitFov}
                  onChange={(e) => setCockpitFov(Number(e.target.value))}
                />
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-row__label">
                    Chase Vertical FOV ({chaseFov}°)
                  </div>
                  <div className="settings-row__hint">
                    Default: {GAME_CONFIG.defaultChaseFov}° (Range: {GAME_CONFIG.minFov}° – {GAME_CONFIG.maxFov}°)
                  </div>
                </div>
                <input
                  type="range"
                  className="settings-slider"
                  min={GAME_CONFIG.minFov}
                  max={GAME_CONFIG.maxFov}
                  step={1}
                  value={chaseFov}
                  onChange={(e) => setChaseFov(Number(e.target.value))}
                />
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-row__label">Fixed-Distance Chase Camera</div>
                  <div className="settings-row__hint">
                    Lock chase camera at {4.8}m with zero speed-based offset or dynamic FOV
                  </div>
                </div>
                <label className="settings-toggle">
                  <input
                    type="checkbox"
                    checked={chaseFixedDistance}
                    onChange={(e) => setChaseFixedDistance(e.target.checked)}
                  />
                  <span>{chaseFixedDistance ? 'Fixed' : 'Dynamic'}</span>
                </label>
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-row__label">Cockpit Head Movement</div>
                  <div className="settings-row__hint">
                    Optional G-force head sway (disabled by default for fixed eye mount)
                  </div>
                </div>
                <label className="settings-toggle">
                  <input
                    type="checkbox"
                    checked={cockpitHeadMovement}
                    onChange={(e) => setCockpitHeadMovement(e.target.checked)}
                  />
                  <span>{cockpitHeadMovement ? 'Enabled' : 'Fixed'}</span>
                </label>
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-row__label">Driving HUD</div>
                  <div className="settings-row__hint">
                    Toggle driving telemetry overlay and scale ({Math.round(hudScale * 100)}%)
                  </div>
                </div>
                <div className="settings-segmented">
                  <button
                    type="button"
                    className={`settings-segmented__btn ${hudVisible ? 'is-active' : ''}`}
                    onClick={() => setHudVisible(!hudVisible)}
                  >
                    {hudVisible ? 'Visible' : 'Hidden'}
                  </button>
                  <button
                    type="button"
                    className="settings-segmented__btn"
                    onClick={() => setHudScale(hudScale >= 1.15 ? 0.85 : Number((hudScale + 0.15).toFixed(2)))}
                  >
                    {Math.round(hudScale * 100)}%
                  </button>
                </div>
              </div>
            </div>

            <div className="settings-page__footer">
              <Button
                variant="ghost"
                icon={<RotateCcw size={16} />}
                onClick={resetDefaults}
              >
                Reset to Defaults
              </Button>
            </div>
          </Panel>
        </div>
      </div>
    </main>
  );
}
