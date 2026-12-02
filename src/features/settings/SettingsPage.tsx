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
import {
  type MinimapMode,
  type MinimapOrientation,
  type MirrorQuality,
  type OpponentCountOption,
  type RacingLineMode,
  useSettingsStore,
} from '@/store/useSettingsStore';
import { getDifficultyCategory } from '@/game/ai/AIConfig';
import { useAudioStore } from '@/store/useAudioStore';
import { audioManager } from '@/game/audio/AudioManager';
import type { AssistLevel, StabilityControlLevel } from '@/game/assist/DrivingAssistConfig';
import './SettingsPage.css';

const QUALITY_OPTIONS: GraphicsQuality[] = ['low', 'medium', 'high'];
const CAMERA_OPTIONS: Array<{ value: CameraPreset; label: string }> = [
  { value: 'overview', label: 'Test Bay Overview' },
  { value: 'cockpit', label: 'Cockpit Mount' },
];

const RACING_LINE_OPTIONS: Array<{ value: RacingLineMode; label: string }> = [
  { value: 'full', label: 'Full' },
  { value: 'corners', label: 'Corners Only' },
  { value: 'off', label: 'Off' },
];

const MINIMAP_MODE_OPTIONS: Array<{ value: MinimapMode; label: string }> = [
  { value: 'dynamic', label: 'Dynamic' },
  { value: 'full', label: 'Full Circuit' },
  { value: 'off', label: 'Off' },
];

const MINIMAP_ORIENTATION_OPTIONS: Array<{ value: MinimapOrientation; label: string }> = [
  { value: 'heading-up', label: 'Heading Up' },
  { value: 'fixed', label: 'Fixed' },
];

const ASSIST_LEVEL_OPTIONS: Array<{ value: AssistLevel; label: string }> = [
  { value: 'off', label: 'Off' },
  { value: 'low', label: 'Low' },
  { value: 'medium', label: 'Med' },
  { value: 'high', label: 'High' },
  { value: 'full', label: 'Full' },
];

const STABILITY_OPTIONS: Array<{ value: StabilityControlLevel; label: string }> = [
  { value: 'off', label: 'Off' },
  { value: 'low', label: 'Low' },
  { value: 'medium', label: 'Med' },
  { value: 'high', label: 'High' },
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
    hudOpacity,
    speedometerVisible,
    timingPanelVisible,
    minimapMode,
    minimapOrientation,
    minimapAutoZoom,
    minimapZoom,
    minimapSize,
    minimapOpacity,
    minimapShowBackground,
    minimapShowSectors,
    racingLineMode,
    racingLineOpacity,
    developerMode,
    showGrid,
    cameraPreset,
    absEnabled,
    tcEnabled,
    assistPreset,
    steeringAssist,
    brakingAssist,
    throttleAssist,
    stabilityControl,
    assistStrength,
    assistManualOverride,
    assistHudIndicators,
    aiEnabled,
    aiOpponentCount,
    aiDifficulty,
    playerGridPosition,
    aiMistakesEnabled,
    leaderboardVisible,
    mirrorQuality,
    aiDebugEnabled,
    setGraphicsQuality,
    setShadowsEnabled,
    setCockpitFov,
    setChaseFov,
    setChaseFixedDistance,
    setCockpitHeadMovement,
    setHudVisible,
    setHudScale,
    setHudOpacity,
    setSpeedometerVisible,
    setTimingPanelVisible,
    setMinimapMode,
    setMinimapOrientation,
    setMinimapAutoZoom,
    setMinimapZoom,
    setMinimapSize,
    setMinimapOpacity,
    setMinimapShowBackground,
    setMinimapShowSectors,
    setRacingLineMode,
    setRacingLineOpacity,
    setDeveloperMode,
    setShowGrid,
    setCameraPreset,
    setAbsEnabled,
    setTcEnabled,
    setAssistPreset,
    setSteeringAssist,
    setBrakingAssist,
    setThrottleAssist,
    setStabilityControl,
    setAssistStrength,
    setAssistManualOverride,
    setAssistHudIndicators,
    setAiEnabled,
    setAiOpponentCount,
    setAiDifficulty,
    setPlayerGridPosition,
    setAiMistakesEnabled,
    setLeaderboardVisible,
    setMirrorQuality,
    setAiDebugEnabled,
    resetAiDefaults,
    resetAssistDefaults,
    resetMinimapDefaults,
    resetHudDefaults,
    resetDefaults,
  } = useSettingsStore();

  const audio = useAudioStore();

  const applyAudioNow = (patch: Partial<typeof audio>) => {
    audioManager.applySettings({
      masterVolume: patch.masterVolume ?? audio.masterVolume,
      engineVolume: patch.engineVolume ?? audio.engineVolume,
      opponentEngineVolume: patch.opponentEngineVolume ?? audio.opponentEngineVolume,
      transmissionVolume: patch.transmissionVolume ?? audio.transmissionVolume,
      tyresVolume: patch.tyresVolume ?? audio.tyresVolume,
      windVolume: patch.windVolume ?? audio.windVolume,
      environmentVolume: patch.environmentVolume ?? audio.environmentVolume,
      effectsVolume: patch.effectsVolume ?? audio.effectsVolume,
      uiVolume: patch.uiVolume ?? audio.uiVolume,
      spatialAudioEnabled: patch.spatialAudioEnabled ?? audio.spatialAudioEnabled,
      muted: patch.muted ?? audio.muted,
    });
  };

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
                Reset All Defaults
              </Button>
            </div>
          </Panel>

          <Panel
            title="HUD & Driving Assists"
            subtitle="Customize racing telemetry, live circuit minimap, and dynamic 3D racing line"
          >
            <div className="settings-list">
              <div className="settings-row">
                <div>
                  <div className="settings-row__label">Master HUD Visibility</div>
                  <div className="settings-row__hint">Show or hide all racing HUD panels</div>
                </div>
                <label className="settings-toggle">
                  <input
                    type="checkbox"
                    checked={hudVisible}
                    onChange={(e) => setHudVisible(e.target.checked)}
                  />
                  <span>{hudVisible ? 'Visible' : 'Hidden'}</span>
                </label>
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-row__label">HUD Scale ({Math.round(hudScale * 100)}%)</div>
                  <div className="settings-row__hint">Scale telemetry, timing, and session panels</div>
                </div>
                <input
                  type="range"
                  className="settings-slider"
                  min={0.75}
                  max={1.25}
                  step={0.05}
                  value={hudScale}
                  onChange={(e) => setHudScale(Number(e.target.value))}
                />
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-row__label">HUD Opacity ({Math.round(hudOpacity * 100)}%)</div>
                  <div className="settings-row__hint">Adjust panel transparency</div>
                </div>
                <input
                  type="range"
                  className="settings-slider"
                  min={0.4}
                  max={1.0}
                  step={0.05}
                  value={hudOpacity}
                  onChange={(e) => setHudOpacity(Number(e.target.value))}
                />
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-row__label">Speedometer &amp; Timing Panels</div>
                  <div className="settings-row__hint">Toggle bottom-right cluster and top-right timing</div>
                </div>
                <div className="settings-segmented">
                  <button
                    type="button"
                    className={`settings-segmented__btn ${speedometerVisible ? 'is-active' : ''}`}
                    onClick={() => setSpeedometerVisible(!speedometerVisible)}
                  >
                    Speed {speedometerVisible ? 'On' : 'Off'}
                  </button>
                  <button
                    type="button"
                    className={`settings-segmented__btn ${timingPanelVisible ? 'is-active' : ''}`}
                    onClick={() => setTimingPanelVisible(!timingPanelVisible)}
                  >
                    Timing {timingPanelVisible ? 'On' : 'Off'}
                  </button>
                </div>
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-row__label">Minimap Mode</div>
                  <div className="settings-row__hint">Dynamic (heading-up) or Full Circuit overview</div>
                </div>
                <div className="settings-segmented">
                  {MINIMAP_MODE_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      className={`settings-segmented__btn ${
                        minimapMode === opt.value ? 'is-active' : ''
                      }`}
                      onClick={() => setMinimapMode(opt.value)}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-row__label">Minimap Orientation &amp; Zoom</div>
                  <div className="settings-row__hint">
                    Auto-zoom ({minimapAutoZoom ? 'On' : 'Off'}) • Manual {minimapZoom.toFixed(1)}x
                  </div>
                </div>
                <div className="settings-segmented">
                  {MINIMAP_ORIENTATION_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      className={`settings-segmented__btn ${
                        minimapOrientation === opt.value ? 'is-active' : ''
                      }`}
                      onClick={() => setMinimapOrientation(opt.value)}
                    >
                      {opt.label}
                    </button>
                  ))}
                  <button
                    type="button"
                    className={`settings-segmented__btn ${minimapAutoZoom ? 'is-active' : ''}`}
                    onClick={() => setMinimapAutoZoom(!minimapAutoZoom)}
                  >
                    Auto Zoom
                  </button>
                  {!minimapAutoZoom && (
                    <input
                      type="range"
                      className="settings-slider"
                      min={0.6}
                      max={2.0}
                      step={0.1}
                      value={minimapZoom}
                      onChange={(e) => setMinimapZoom(Number(e.target.value))}
                    />
                  )}
                </div>
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-row__label">
                    Minimap Size ({minimapSize}px) &amp; Opacity ({Math.round(minimapOpacity * 100)}%)
                  </div>
                  <div className="settings-row__hint">Adjust dimensions and transparency</div>
                </div>
                <div className="settings-segmented">
                  <input
                    type="range"
                    className="settings-slider"
                    min={140}
                    max={280}
                    step={10}
                    value={minimapSize}
                    onChange={(e) => setMinimapSize(Number(e.target.value))}
                  />
                  <input
                    type="range"
                    className="settings-slider"
                    min={0.35}
                    max={1.0}
                    step={0.05}
                    value={minimapOpacity}
                    onChange={(e) => setMinimapOpacity(Number(e.target.value))}
                  />
                </div>
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-row__label">Minimap Background &amp; Sectors</div>
                  <div className="settings-row__hint">Toggle translucent backdrop and sector dots</div>
                </div>
                <div className="settings-segmented">
                  <button
                    type="button"
                    className={`settings-segmented__btn ${minimapShowBackground ? 'is-active' : ''}`}
                    onClick={() => setMinimapShowBackground(!minimapShowBackground)}
                  >
                    Backdrop {minimapShowBackground ? 'On' : 'Off'}
                  </button>
                  <button
                    type="button"
                    className={`settings-segmented__btn ${minimapShowSectors ? 'is-active' : ''}`}
                    onClick={() => setMinimapShowSectors(!minimapShowSectors)}
                  >
                    Sectors {minimapShowSectors ? 'On' : 'Off'}
                  </button>
                </div>
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-row__label">Dynamic Racing Line</div>
                  <div className="settings-row__hint">Visual braking &amp; apex assist (F1-style colour guidance)</div>
                </div>
                <div className="settings-segmented">
                  {RACING_LINE_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      className={`settings-segmented__btn ${
                        racingLineMode === opt.value ? 'is-active' : ''
                      }`}
                      onClick={() => setRacingLineMode(opt.value)}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-row__label">
                    Racing Line Opacity ({Math.round(racingLineOpacity * 100)}%)
                  </div>
                  <div className="settings-row__hint">Adjust 3D racing line visibility</div>
                </div>
                <input
                  type="range"
                  className="settings-slider"
                  min={0.2}
                  max={1.0}
                  step={0.05}
                  value={racingLineOpacity}
                  onChange={(e) => setRacingLineOpacity(Number(e.target.value))}
                />
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-row__label">Developer Toolbar (F2)</div>
                  <div className="settings-row__hint">Show inspection cameras and sync/physics debuggers</div>
                </div>
                <label className="settings-toggle">
                  <input
                    type="checkbox"
                    checked={developerMode}
                    onChange={(e) => setDeveloperMode(e.target.checked)}
                  />
                  <span>{developerMode ? 'Enabled' : 'Hidden'}</span>
                </label>
              </div>
            </div>

            <div className="settings-page__footer">
              <Button
                variant="ghost"
                icon={<RotateCcw size={16} />}
                onClick={resetMinimapDefaults}
              >
                Reset Minimap Defaults
              </Button>
              <Button
                variant="ghost"
                icon={<RotateCcw size={16} />}
                onClick={resetHudDefaults}
              >
                Reset HUD Defaults
              </Button>
            </div>
          </Panel>

          <Panel
            title="Driving Assists"
            subtitle="Configure racing-line steering, braking and throttle assistance"
          >
            <div className="settings-list">
              <div className="settings-row">
                <div>
                  <div className="settings-row__label">
                    Assist Preset {assistPreset === 'custom' ? '(Custom)' : ''}
                  </div>
                  <div className="settings-row__hint">
                    Quickly configure Steering, Braking &amp; Throttle assists
                  </div>
                </div>
                <div className="settings-segmented">
                  {ASSIST_LEVEL_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      className={`settings-segmented__btn ${
                        assistPreset === opt.value ? 'is-active' : ''
                      }`}
                      onClick={() => setAssistPreset(opt.value)}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-row__label">Steering Assist</div>
                  <div className="settings-row__hint">
                    Smoothly guides the car along the optimal racing line
                  </div>
                </div>
                <div className="settings-segmented">
                  {ASSIST_LEVEL_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      className={`settings-segmented__btn ${
                        steeringAssist === opt.value ? 'is-active' : ''
                      }`}
                      onClick={() => setSteeringAssist(opt.value)}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-row__label">Braking Assist</div>
                  <div className="settings-row__hint">
                    Applies progressive braking into upcoming corner zones
                  </div>
                </div>
                <div className="settings-segmented">
                  {ASSIST_LEVEL_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      className={`settings-segmented__btn ${
                        brakingAssist === opt.value ? 'is-active' : ''
                      }`}
                      onClick={() => setBrakingAssist(opt.value)}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-row__label">Throttle Assist</div>
                  <div className="settings-row__hint">
                    Modulates acceleration out of corners (Full auto-drives on straights)
                  </div>
                </div>
                <div className="settings-segmented">
                  {ASSIST_LEVEL_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      className={`settings-segmented__btn ${
                        throttleAssist === opt.value ? 'is-active' : ''
                      }`}
                      onClick={() => setThrottleAssist(opt.value)}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-row__label">Stability Control</div>
                  <div className="settings-row__hint">
                    Prevents excessive rear oversteer during rapid steering inputs
                  </div>
                </div>
                <div className="settings-segmented">
                  {STABILITY_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      className={`settings-segmented__btn ${
                        stabilityControl === opt.value ? 'is-active' : ''
                      }`}
                      onClick={() => setStabilityControl(opt.value)}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-row__label">
                    Correction Strength ({Math.round(assistStrength * 100)}%)
                  </div>
                  <div className="settings-row__hint">
                    Scale overall assist intervention intensity
                  </div>
                </div>
                <input
                  type="range"
                  className="settings-slider"
                  min={0}
                  max={1}
                  step={0.05}
                  value={assistStrength}
                  onChange={(e) => setAssistStrength(Number(e.target.value))}
                />
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-row__label">Manual Override Priority</div>
                  <div className="settings-row__hint">
                    Player steering, braking &amp; reverse always take priority
                  </div>
                </div>
                <label className="settings-toggle">
                  <input
                    type="checkbox"
                    checked={assistManualOverride}
                    onChange={(e) => setAssistManualOverride(e.target.checked)}
                  />
                  <span>{assistManualOverride ? 'Enabled' : 'Disabled'}</span>
                </label>
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-row__label">Assist HUD Indicators</div>
                  <div className="settings-row__hint">
                    Show live STR / BRK / THR indicators on the driving HUD
                  </div>
                </div>
                <label className="settings-toggle">
                  <input
                    type="checkbox"
                    checked={assistHudIndicators}
                    onChange={(e) => setAssistHudIndicators(e.target.checked)}
                  />
                  <span>{assistHudIndicators ? 'Visible' : 'Hidden'}</span>
                </label>
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-row__label">ABS &amp; Traction Control</div>
                  <div className="settings-row__hint">
                    Electronic wheel-lock and wheelspin prevention
                  </div>
                </div>
                <div className="settings-segmented">
                  <button
                    type="button"
                    className={`settings-segmented__btn ${absEnabled ? 'is-active' : ''}`}
                    onClick={() => setAbsEnabled(!absEnabled)}
                  >
                    ABS {absEnabled ? 'On' : 'Off'}
                  </button>
                  <button
                    type="button"
                    className={`settings-segmented__btn ${tcEnabled ? 'is-active' : ''}`}
                    onClick={() => setTcEnabled(!tcEnabled)}
                  >
                    TC {tcEnabled ? 'On' : 'Off'}
                  </button>
                </div>
              </div>
            </div>

            <div className="settings-page__footer">
              <Button
                variant="ghost"
                icon={<RotateCcw size={16} />}
                onClick={resetAssistDefaults}
              >
                Reset Driving Assists
              </Button>
            </div>
          </Panel>

          <Panel
            title="Audio"
            subtitle="Configure Formula 1 power unit, transmission, tyre, wind and spatial buses"
          >
            <div className="settings-list">
              <div className="settings-row">
                <div>
                  <div className="settings-row__label">Mute All Audio</div>
                  <div className="settings-row__hint">Silence all racing and UI sound output</div>
                </div>
                <label className="settings-toggle">
                  <input
                    type="checkbox"
                    checked={audio.muted}
                    onChange={(e) => {
                      audio.setMuted(e.target.checked);
                      applyAudioNow({ muted: e.target.checked });
                    }}
                  />
                  <span>{audio.muted ? 'Muted' : 'Active'}</span>
                </label>
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-row__label">Spatial 3D Audio</div>
                  <div className="settings-row__hint">
                    Enable HRTF 3D positioning for vehicle and external cameras
                  </div>
                </div>
                <label className="settings-toggle">
                  <input
                    type="checkbox"
                    checked={audio.spatialAudioEnabled}
                    onChange={(e) => {
                      audio.setSpatialAudioEnabled(e.target.checked);
                      applyAudioNow({ spatialAudioEnabled: e.target.checked });
                    }}
                  />
                  <span>{audio.spatialAudioEnabled ? 'Enabled' : 'Stereo'}</span>
                </label>
              </div>

              {(
                [
                  ['Master Volume', audio.masterVolume, audio.setMasterVolume, 'masterVolume'],
                  ['Engine Volume', audio.engineVolume, audio.setEngineVolume, 'engineVolume'],
                  [
                    'Opponent Engine Volume',
                    audio.opponentEngineVolume,
                    audio.setOpponentEngineVolume,
                    'opponentEngineVolume',
                  ],
                  [
                    'Transmission Volume',
                    audio.transmissionVolume,
                    audio.setTransmissionVolume,
                    'transmissionVolume',
                  ],
                  ['Tyre Volume', audio.tyresVolume, audio.setTyresVolume, 'tyresVolume'],
                  ['Wind Volume', audio.windVolume, audio.setWindVolume, 'windVolume'],
                  [
                    'Environment Volume',
                    audio.environmentVolume,
                    audio.setEnvironmentVolume,
                    'environmentVolume',
                  ],
                  ['Effects Volume', audio.effectsVolume, audio.setEffectsVolume, 'effectsVolume'],
                  ['UI Volume', audio.uiVolume, audio.setUiVolume, 'uiVolume'],
                ] as const
              ).map(([label, val, setter, key]) => (
                <div key={key} className="settings-row">
                  <div>
                    <div className="settings-row__label">
                      {label} ({Math.round(val * 100)}%)
                    </div>
                  </div>
                  <input
                    type="range"
                    className="settings-slider"
                    min={0}
                    max={1}
                    step={0.05}
                    value={val}
                    onChange={(e) => {
                      const next = Number(e.target.value);
                      setter(next);
                      applyAudioNow({ [key]: next });
                    }}
                  />
                </div>
              ))}
            </div>

            <div className="settings-page__footer">
              <Button
                variant="ghost"
                icon={<RotateCcw size={16} />}
                onClick={() => {
                  audio.resetAudioDefaults();
                  audioManager.playUiClick();
                }}
              >
                Reset Audio Defaults
              </Button>
            </div>
          </Panel>

          <Panel
            title="AI Opponents &amp; Race"
            subtitle="Configure AI grid size, difficulty, cockpit mirrors and race leaderboard"
          >
            <div className="settings-list">
              <div className="settings-row">
                <div>
                  <div className="settings-row__label">Enable AI Opponents</div>
                  <div className="settings-row__hint">
                    Race against competitive AI drivers or run a solo test session
                  </div>
                </div>
                <label className="settings-toggle">
                  <input
                    type="checkbox"
                    checked={aiEnabled}
                    onChange={(e) => setAiEnabled(e.target.checked)}
                  />
                  <span>{aiEnabled ? 'Enabled' : 'Solo'}</span>
                </label>
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-row__label">Opponent Count</div>
                  <div className="settings-row__hint">Select number of AI cars on the grid</div>
                </div>
                <div className="settings-segmented">
                  {([0, 5, 10, 15, 19] as OpponentCountOption[]).map((count) => (
                    <button
                      key={count}
                      type="button"
                      className={`settings-segmented__btn ${
                        aiOpponentCount === count ? 'is-active' : ''
                      }`}
                      onClick={() => setAiOpponentCount(count)}
                    >
                      {count}
                    </button>
                  ))}
                </div>
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-row__label">
                    AI Difficulty ({aiDifficulty} · {getDifficultyCategory(aiDifficulty)})
                  </div>
                  <div className="settings-row__hint">
                    Scales AI braking precision, racecraft, pace and consistency (0–110)
                  </div>
                </div>
                <input
                  type="range"
                  className="settings-slider"
                  min={0}
                  max={110}
                  step={1}
                  value={aiDifficulty}
                  onChange={(e) => setAiDifficulty(Number(e.target.value))}
                />
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-row__label">
                    Player Starting Grid (P{playerGridPosition})
                  </div>
                  <div className="settings-row__hint">
                    Choose your starting slot on the 20-car staggered grid
                  </div>
                </div>
                <input
                  type="range"
                  className="settings-slider"
                  min={1}
                  max={20}
                  step={1}
                  value={playerGridPosition}
                  onChange={(e) => setPlayerGridPosition(Number(e.target.value))}
                />
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-row__label">AI Mistakes</div>
                  <div className="settings-row__hint">
                    Allow occasional believable braking and apex imperfections
                  </div>
                </div>
                <label className="settings-toggle">
                  <input
                    type="checkbox"
                    checked={aiMistakesEnabled}
                    onChange={(e) => setAiMistakesEnabled(e.target.checked)}
                  />
                  <span>{aiMistakesEnabled ? 'Enabled' : 'Disabled'}</span>
                </label>
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-row__label">Race Leaderboard</div>
                  <div className="settings-row__hint">
                    Show EA F1-inspired position tower on the upper-left HUD
                  </div>
                </div>
                <label className="settings-toggle">
                  <input
                    type="checkbox"
                    checked={leaderboardVisible}
                    onChange={(e) => setLeaderboardVisible(e.target.checked)}
                  />
                  <span>{leaderboardVisible ? 'Visible' : 'Hidden'}</span>
                </label>
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-row__label">Cockpit Side Mirrors</div>
                  <div className="settings-row__hint">
                    Real-time rearward mirror rendering in cockpit camera
                  </div>
                </div>
                <div className="settings-segmented">
                  {(['off', 'low', 'medium', 'high'] as MirrorQuality[]).map((q) => (
                    <button
                      key={q}
                      type="button"
                      className={`settings-segmented__btn ${mirrorQuality === q ? 'is-active' : ''}`}
                      onClick={() => setMirrorQuality(q)}
                    >
                      {q.toUpperCase()}
                    </button>
                  ))}
                </div>
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-row__label">AI Debug Telemetry (F2)</div>
                  <div className="settings-row__hint">
                    Display AI behaviour, target speeds and overtaking states in Developer Mode
                  </div>
                </div>
                <label className="settings-toggle">
                  <input
                    type="checkbox"
                    checked={aiDebugEnabled}
                    onChange={(e) => setAiDebugEnabled(e.target.checked)}
                  />
                  <span>{aiDebugEnabled ? 'Enabled' : 'Disabled'}</span>
                </label>
              </div>
            </div>

            <div className="settings-page__footer">
              <Button
                variant="ghost"
                icon={<RotateCcw size={16} />}
                onClick={resetAiDefaults}
              >
                Reset AI Defaults
              </Button>
            </div>
          </Panel>
        </div>
      </div>
    </main>
  );
}
