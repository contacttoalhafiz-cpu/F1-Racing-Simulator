import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, RotateCcw } from 'lucide-react';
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
  type LeaderboardGapMode,
  type LeaderboardMode,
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

export type SettingsContext = 'menu' | 'quick-race' | 'free-practice' | 'quick-race-setup';

type SettingsTabId =
  | 'gameplay'
  | 'assists'
  | 'controls'
  | 'camera'
  | 'graphics'
  | 'audio'
  | 'hud'
  | 'advanced';

const SETTINGS_TABS: Array<{ id: SettingsTabId; label: string }> = [
  { id: 'gameplay', label: 'Gameplay' },
  { id: 'assists', label: 'Driving Assists' },
  { id: 'controls', label: 'Controls' },
  { id: 'camera', label: 'Camera' },
  { id: 'graphics', label: 'Graphics' },
  { id: 'audio', label: 'Audio' },
  { id: 'hud', label: 'HUD & Minimap' },
  { id: 'advanced', label: 'Advanced' },
];

const QUALITY_OPTIONS: GraphicsQuality[] = ['low', 'medium', 'high'];
const CAMERA_OPTIONS: Array<{ value: CameraPreset; label: string }> = [
  { value: 'overview', label: 'Circuit Overview' },
  { value: 'cockpit', label: 'Cockpit' },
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

export interface SettingsPanelProps {
  context?: SettingsContext;
  onClose?: () => void;
}

/**
 * Reusable, category-organized motorsport settings interface.
 * Renders either as a standalone route or as a live modal over a paused race/practice session.
 */
export function SettingsPanel({ context = 'menu', onClose }: SettingsPanelProps) {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState<SettingsTabId>('gameplay');

  const s = useSettingsStore();
  const audio = useAudioStore();

  const isActiveRace = context === 'quick-race';

  const handleReturn = () => {
    if (onClose) {
      onClose();
      return;
    }
    if (context === 'quick-race-setup') {
      navigate(ROUTES.QUICK_RACE_SETUP);
    } else {
      navigate(ROUTES.MENU);
    }
  };

  const returnLabel =
    context === 'quick-race'
      ? 'Return to Race'
      : context === 'free-practice'
        ? 'Return to Practice'
        : context === 'quick-race-setup'
          ? 'Back to Race Setup'
          : 'Back to Menu';

  return (
    <div className="settings-page__shell">
      <header className="settings-page__header">
        <div>
          <p className="settings-page__eyebrow">SIMULATOR CONFIGURATION</p>
          <h1 className="settings-page__title">Settings</h1>
        </div>
        <div className="settings-page__header-actions">
          <Button variant="primary" icon={<ArrowLeft size={16} />} onClick={handleReturn}>
            {returnLabel}
          </Button>
        </div>
      </header>

      <nav className="settings-tabs" aria-label="Settings Categories">
        {SETTINGS_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            className={`settings-tab ${activeTab === tab.id ? 'is-active' : ''}`}
            onClick={() => setActiveTab(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </nav>

      <div className="settings-page__grid">
        {activeTab === 'gameplay' && (
          <Panel
            title="Gameplay & Race Rules"
            subtitle="Transmission, electronic aids, braking indicators, and AI competition"
          >
            <div className="settings-list">
              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <Button variant="ghost" size="md" onClick={s.resetAiDefaults}>
                  Reset AI
                </Button>
              </div>
              {isActiveRace && (
                <div className="settings-notice">
                  Active Race in progress: opponent count and starting grid slot are locked until
                  you restart the race. Audio, assists, HUD, and camera changes apply immediately.
                </div>
              )}

              <div className="settings-row">
                <div>
                  <div className="settings-row__label">Transmission</div>
                  <div className="settings-row__desc">
                    Automatic shifting or manual sequential paddles (Q / E)
                  </div>
                </div>
                <div className="settings-segmented">
                  {(['auto', 'manual'] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      className={`settings-seg-btn ${s.transmissionMode === mode ? 'is-active' : ''}`}
                      onClick={() => s.setTransmissionMode(mode)}
                    >
                      {mode}
                    </button>
                  ))}
                </div>
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-row__label">Anti-Lock Braking (ABS)</div>
                  <div className="settings-row__desc">
                    Prevents front wheel lockup under heavy threshold braking
                  </div>
                </div>
                <button
                  type="button"
                  className={`settings-toggle ${s.absEnabled ? 'is-on' : ''}`}
                  onClick={() => s.setAbsEnabled(!s.absEnabled)}
                >
                  {s.absEnabled ? 'Enabled' : 'Disabled'}
                </button>
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-row__label">Traction Control (TC)</div>
                  <div className="settings-row__desc">
                    Modulates rear wheelspin during low-gear corner exit acceleration
                  </div>
                </div>
                <button
                  type="button"
                  className={`settings-toggle ${s.tcEnabled ? 'is-on' : ''}`}
                  onClick={() => s.setTcEnabled(!s.tcEnabled)}
                >
                  {s.tcEnabled ? 'Enabled' : 'Disabled'}
                </button>
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-row__label">Rear Braking Indicators</div>
                  <div className="settings-row__desc">
                    Illuminates rear diffuser and wing warning lights when cars brake
                  </div>
                </div>
                <button
                  type="button"
                  className={`settings-toggle ${s.rearBrakingIndicatorsEnabled ? 'is-on' : ''}`}
                  onClick={() =>
                    s.setRearBrakingIndicatorsEnabled(!s.rearBrakingIndicatorsEnabled)
                  }
                >
                  {s.rearBrakingIndicatorsEnabled ? 'Enabled' : 'Disabled'}
                </button>
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-row__label">AI Opponents (Practice)</div>
                  <div className="settings-row__desc">
                    Enable competitive AI grid in Free Practice sessions
                  </div>
                </div>
                <button
                  type="button"
                  disabled={isActiveRace}
                  className={`settings-toggle ${s.aiEnabled ? 'is-on' : ''}`}
                  onClick={() => s.setAiEnabled(!s.aiEnabled)}
                >
                  {s.aiEnabled ? 'Enabled' : 'Disabled'}
                </button>
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-row__label">Opponent Count</div>
                  <div className="settings-row__desc">
                    {isActiveRace
                      ? 'Restart required to change grid size'
                      : 'Full 20-car grid supported'}
                  </div>
                </div>
                <div className="settings-segmented">
                  {([0, 5, 10, 15, 19] as OpponentCountOption[]).map((count) => (
                    <button
                      key={count}
                      type="button"
                      disabled={isActiveRace}
                      className={`settings-seg-btn ${s.aiOpponentCount === count ? 'is-active' : ''}`}
                      onClick={() => s.setAiOpponentCount(count)}
                    >
                      {count}
                    </button>
                  ))}
                </div>
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-row__label">AI Difficulty ({s.aiDifficulty})</div>
                  <div className="settings-row__desc">
                    Tier: {getDifficultyCategory(s.aiDifficulty)} (0 Beginner – 110 Legend)
                  </div>
                </div>
                <div className="settings-slider-group">
                  <input
                    type="range"
                    min={0}
                    max={110}
                    step={5}
                    value={s.aiDifficulty}
                    onChange={(e) => s.setAiDifficulty(Number(e.target.value))}
                  />
                  <span className="settings-slider-value">{s.aiDifficulty}</span>
                </div>
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-row__label">AI Mistakes</div>
                  <div className="settings-row__desc">
                    Realistic occasional lockups and wide apexes under pressure
                  </div>
                </div>
                <button
                  type="button"
                  className={`settings-toggle ${s.aiMistakesEnabled ? 'is-on' : ''}`}
                  onClick={() => s.setAiMistakesEnabled(!s.aiMistakesEnabled)}
                >
                  {s.aiMistakesEnabled ? 'Enabled' : 'Disabled'}
                </button>
              </div>
            </div>
          </Panel>
        )}

        {activeTab === 'assists' && (
          <Panel
            title="Driving Assists"
            subtitle="Traffic-aware racing line guidance, braking, throttle, and stability control"
          >
            <div className="settings-list">
              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <Button variant="ghost" size="md" onClick={s.resetAssistDefaults}>
                  Reset Assists
                </Button>
              </div>
              <div className="settings-row">
                <div>
                  <div className="settings-row__label">Assist Preset</div>
                  <div className="settings-row__desc">
                    High &amp; Full presets automatically take overtaking lines around traffic
                  </div>
                </div>
                <div className="settings-segmented">
                  {ASSIST_LEVEL_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      className={`settings-seg-btn ${s.assistPreset === opt.value ? 'is-active' : ''}`}
                      onClick={() => s.setAssistPreset(opt.value)}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-row__label">Steering Assist</div>
                  <div className="settings-row__desc">
                    Gentle racing-line tracking (Low/Med yield to deliberate manual steering)
                  </div>
                </div>
                <div className="settings-segmented">
                  {ASSIST_LEVEL_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      className={`settings-seg-btn ${s.steeringAssist === opt.value ? 'is-active' : ''}`}
                      onClick={() => s.setSteeringAssist(opt.value)}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-row__label">Braking Assist</div>
                  <div className="settings-row__desc">
                    Automatic braking support before corners and slower traffic
                  </div>
                </div>
                <div className="settings-segmented">
                  {ASSIST_LEVEL_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      className={`settings-seg-btn ${s.brakingAssist === opt.value ? 'is-active' : ''}`}
                      onClick={() => s.setBrakingAssist(opt.value)}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-row__label">Throttle Assist</div>
                  <div className="settings-row__desc">
                    Modulates power delivery through corners and traffic
                  </div>
                </div>
                <div className="settings-segmented">
                  {ASSIST_LEVEL_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      className={`settings-seg-btn ${s.throttleAssist === opt.value ? 'is-active' : ''}`}
                      onClick={() => s.setThrottleAssist(opt.value)}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-row__label">Stability Control</div>
                  <div className="settings-row__desc">
                    Yaw-damping protection against snap oversteer and trail-braking slides
                  </div>
                </div>
                <div className="settings-segmented">
                  {STABILITY_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      className={`settings-seg-btn ${s.stabilityControl === opt.value ? 'is-active' : ''}`}
                      onClick={() => s.setStabilityControl(opt.value)}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-row__label">Assist Strength</div>
                  <div className="settings-row__desc">Overall authority of steering/braking aids</div>
                </div>
                <div className="settings-slider-group">
                  <input
                    type="range"
                    min={0.2}
                    max={1}
                    step={0.05}
                    value={s.assistStrength}
                    onChange={(e) => s.setAssistStrength(Number(e.target.value))}
                  />
                  <span className="settings-slider-value">
                    {Math.round(s.assistStrength * 100)}%
                  </span>
                </div>
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-row__label">Manual Override</div>
                  <div className="settings-row__desc">
                    Player steering and braking inputs always take immediate priority
                  </div>
                </div>
                <button
                  type="button"
                  className={`settings-toggle ${s.assistManualOverride ? 'is-on' : ''}`}
                  onClick={() => s.setAssistManualOverride(!s.assistManualOverride)}
                >
                  {s.assistManualOverride ? 'Enabled' : 'Disabled'}
                </button>
              </div>
            </div>
          </Panel>
        )}

        {activeTab === 'controls' && (
          <Panel
            title="Controls & Direction Handling"
            subtitle="Steering sensitivity and automatic forward/reverse transition bindings"
          >
            <div className="settings-list">
              <div className="settings-row">
                <div>
                  <div className="settings-row__label">Steering Sensitivity</div>
                  <div className="settings-row__desc">
                    Adjusts keyboard/gamepad steering ramp rate
                  </div>
                </div>
                <div className="settings-slider-group">
                  <input
                    type="range"
                    min={0.4}
                    max={1.8}
                    step={0.1}
                    value={s.steeringSensitivity}
                    onChange={(e) => s.setSteeringSensitivity(Number(e.target.value))}
                  />
                  <span className="settings-slider-value">
                    {s.steeringSensitivity.toFixed(1)}x
                  </span>
                </div>
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-row__label">W / ArrowUp</div>
                  <div className="settings-row__desc">
                    Forward acceleration (brakes smoothly to 1st gear if reversing)
                  </div>
                </div>
                <span className="settings-slider-value">Forward</span>
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-row__label">S / ArrowDown</div>
                  <div className="settings-row__desc">
                    Reverse acceleration (progressively brakes forward motion before engaging R)
                  </div>
                </div>
                <span className="settings-slider-value">Reverse</span>
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-row__label">Spacebar</div>
                  <div className="settings-row__desc">
                    Service brakes (highest priority; never engages reverse automatically)
                  </div>
                </div>
                <span className="settings-slider-value">Brake</span>
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-row__label">A / D or Left / Right · Q / E · C · R</div>
                  <div className="settings-row__desc">
                    Steer · Manual Downshift / Upshift · Cycle Camera · Reset Car
                  </div>
                </div>
                <span className="settings-slider-value">Standard</span>
              </div>
            </div>
          </Panel>
        )}

        {activeTab === 'camera' && (
          <Panel title="Camera & View" subtitle="Default driving view, field of view, and motion">
            <div className="settings-list">
              <div className="settings-row">
                <div>
                  <div className="settings-row__label">Default Practice Camera</div>
                  <div className="settings-row__desc">Initial viewpoint when entering Free Practice</div>
                </div>
                <div className="settings-segmented">
                  {CAMERA_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      className={`settings-seg-btn ${s.cameraPreset === opt.value ? 'is-active' : ''}`}
                      onClick={() => s.setCameraPreset(opt.value)}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-row__label">Cockpit Field of View</div>
                  <div className="settings-row__desc">Recommended 62°–72°</div>
                </div>
                <div className="settings-slider-group">
                  <input
                    type="range"
                    min={GAME_CONFIG.minFov}
                    max={GAME_CONFIG.maxFov}
                    step={1}
                    value={s.cockpitFov}
                    onChange={(e) => s.setCockpitFov(Number(e.target.value))}
                  />
                  <span className="settings-slider-value">{s.cockpitFov}°</span>
                </div>
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-row__label">Chase Field of View</div>
                  <div className="settings-row__desc">Recommended 54°–64°</div>
                </div>
                <div className="settings-slider-group">
                  <input
                    type="range"
                    min={GAME_CONFIG.minFov}
                    max={GAME_CONFIG.maxFov}
                    step={1}
                    value={s.chaseFov}
                    onChange={(e) => s.setChaseFov(Number(e.target.value))}
                  />
                  <span className="settings-slider-value">{s.chaseFov}°</span>
                </div>
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-row__label">Fixed Chase Distance</div>
                  <div className="settings-row__desc">Keep constant distance behind the rear wing</div>
                </div>
                <button
                  type="button"
                  className={`settings-toggle ${s.chaseFixedDistance ? 'is-on' : ''}`}
                  onClick={() => s.setChaseFixedDistance(!s.chaseFixedDistance)}
                >
                  {s.chaseFixedDistance ? 'Fixed' : 'Dynamic'}
                </button>
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-row__label">Cockpit Head Movement</div>
                  <div className="settings-row__desc">Subtle G-force helmet inertia in cockpit view</div>
                </div>
                <button
                  type="button"
                  className={`settings-toggle ${s.cockpitHeadMovement ? 'is-on' : ''}`}
                  onClick={() => s.setCockpitHeadMovement(!s.cockpitHeadMovement)}
                >
                  {s.cockpitHeadMovement ? 'Enabled' : 'Disabled'}
                </button>
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-row__label">Camera Vibration</div>
                  <div className="settings-row__desc">Kerb and high-speed chassis vibration</div>
                </div>
                <div className="settings-slider-group">
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={s.cameraVibration}
                    onChange={(e) => s.setCameraVibration(Number(e.target.value))}
                  />
                  <span className="settings-slider-value">
                    {Math.round(s.cameraVibration * 100)}%
                  </span>
                </div>
              </div>
            </div>
          </Panel>
        )}

        {activeTab === 'graphics' && (
          <Panel title="Graphics & Mirrors" subtitle="Rendering quality, shadows, and mirror detail">
            <div className="settings-list">
              <div className="settings-row">
                <div>
                  <div className="settings-row__label">Rendering Preset</div>
                  <div className="settings-row__desc">
                    Pixel ratio &amp; antialiasing ({QUALITY_PRESETS[s.graphicsQuality].label})
                  </div>
                </div>
                <div className="settings-segmented">
                  {QUALITY_OPTIONS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      className={`settings-seg-btn ${s.graphicsQuality === q ? 'is-active' : ''}`}
                      onClick={() => s.setGraphicsQuality(q)}
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-row__label">Dynamic Shadows</div>
                  <div className="settings-row__desc">Real-time chassis and trackside shadows</div>
                </div>
                <button
                  type="button"
                  className={`settings-toggle ${s.shadowsEnabled ? 'is-on' : ''}`}
                  onClick={() => s.setShadowsEnabled(!s.shadowsEnabled)}
                >
                  {s.shadowsEnabled ? 'Enabled' : 'Disabled'}
                </button>
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-row__label">Cockpit Rear-View Mirrors</div>
                  <div className="settings-row__desc">Live reflection update quality</div>
                </div>
                <div className="settings-segmented">
                  {(['off', 'low', 'medium', 'high'] as MirrorQuality[]).map((q) => (
                    <button
                      key={q}
                      type="button"
                      className={`settings-seg-btn ${s.mirrorQuality === q ? 'is-active' : ''}`}
                      onClick={() => s.setMirrorQuality(q)}
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </Panel>
        )}

        {activeTab === 'audio' && (
          <Panel
            title="Audio Mix"
            subtitle="V6 turbo-hybrid engine, spatial opponents, tyres, wind, and race cues"
          >
            <div className="settings-list">
              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <Button variant="ghost" size="md" onClick={audio.resetAudioDefaults}>
                  Reset Audio
                </Button>
              </div>
              <div className="settings-row">
                <div>
                  <div className="settings-row__label">Master Mute</div>
                  <div className="settings-row__desc">Mute or unmute all simulator audio</div>
                </div>
                <button
                  type="button"
                  className={`settings-toggle ${!audio.muted ? 'is-on' : ''}`}
                  onClick={() => {
                    audio.setMuted(!audio.muted);
                    audioManager.startSession();
                  }}
                >
                  {audio.muted ? 'Muted' : 'Active'}
                </button>
              </div>

              {[
                { label: 'Master Volume', val: audio.masterVolume, set: audio.setMasterVolume },
                { label: 'Player Engine', val: audio.engineVolume, set: audio.setEngineVolume },
                {
                  label: 'Opponent Engines',
                  val: audio.opponentEngineVolume,
                  set: audio.setOpponentEngineVolume,
                },
                {
                  label: 'Transmission',
                  val: audio.transmissionVolume,
                  set: audio.setTransmissionVolume,
                },
                { label: 'Tyres & Scrub', val: audio.tyresVolume, set: audio.setTyresVolume },
                { label: 'Aerodynamic Wind', val: audio.windVolume, set: audio.setWindVolume },
                { label: 'Surface & Kerbs', val: audio.environmentVolume, set: audio.setEnvironmentVolume },
                { label: 'Effects & Lights', val: audio.effectsVolume, set: audio.setEffectsVolume },
              ].map((item) => (
                <div key={item.label} className="settings-row">
                  <div className="settings-row__label">{item.label}</div>
                  <div className="settings-slider-group">
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={item.val}
                      onChange={(e) => item.set(Number(e.target.value))}
                    />
                    <span className="settings-slider-value">{Math.round(item.val * 100)}%</span>
                  </div>
                </div>
              ))}

              <div className="settings-row">
                <div>
                  <div className="settings-row__label">Spatial 3D Audio</div>
                  <div className="settings-row__desc">Directional panning for nearby opponent cars</div>
                </div>
                <button
                  type="button"
                  className={`settings-toggle ${audio.spatialAudioEnabled ? 'is-on' : ''}`}
                  onClick={() => audio.setSpatialAudioEnabled(!audio.spatialAudioEnabled)}
                >
                  {audio.spatialAudioEnabled ? 'Enabled' : 'Disabled'}
                </button>
              </div>
            </div>
          </Panel>
        )}

        {activeTab === 'hud' && (
          <Panel
            title="HUD, Live Standings & Minimap"
            subtitle="Timing tower, racing line overlay, and circuit minimap preferences"
          >
            <div className="settings-list">
              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <Button variant="ghost" size="md" onClick={s.resetHudDefaults}>
                  Reset HUD
                </Button>
              </div>
              <div className="settings-row">
                <div>
                  <div className="settings-row__label">Show Driving HUD</div>
                  <div className="settings-row__desc">Display telemetry, standings, timing, and minimap</div>
                </div>
                <button
                  type="button"
                  className={`settings-toggle ${s.hudVisible ? 'is-on' : ''}`}
                  onClick={() => s.setHudVisible(!s.hudVisible)}
                >
                  {s.hudVisible ? 'Visible' : 'Hidden'}
                </button>
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-row__label">Live Standings Tower</div>
                  <div className="settings-row__desc">Upper-left race order and gaps during Quick Race</div>
                </div>
                <button
                  type="button"
                  className={`settings-toggle ${s.leaderboardVisible ? 'is-on' : ''}`}
                  onClick={() => s.setLeaderboardVisible(!s.leaderboardVisible)}
                >
                  {s.leaderboardVisible ? 'Visible' : 'Hidden'}
                </button>
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-row__label">Standings Display Mode</div>
                  <div className="settings-row__desc">Compact window around player or full grid</div>
                </div>
                <div className="settings-segmented">
                  {(['compact', 'full'] as LeaderboardMode[]).map((m) => (
                    <button
                      key={m}
                      type="button"
                      className={`settings-seg-btn ${s.leaderboardMode === m ? 'is-active' : ''}`}
                      onClick={() => s.setLeaderboardMode(m)}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-row__label">Standings Gap Mode</div>
                  <div className="settings-row__desc">Gap to race leader or interval to car ahead</div>
                </div>
                <div className="settings-segmented">
                  {(['leader', 'interval'] as LeaderboardGapMode[]).map((m) => (
                    <button
                      key={m}
                      type="button"
                      className={`settings-seg-btn ${s.leaderboardGapMode === m ? 'is-active' : ''}`}
                      onClick={() => s.setLeaderboardGapMode(m)}
                    >
                      {m === 'leader' ? 'Leader' : 'Interval'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-row__label">Dynamic Racing Line</div>
                  <div className="settings-row__desc">
                    Shown during active driving only (hidden during pre-race cinematics)
                  </div>
                </div>
                <div className="settings-segmented">
                  {RACING_LINE_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      className={`settings-seg-btn ${s.racingLineMode === opt.value ? 'is-active' : ''}`}
                      onClick={() => s.setRacingLineMode(opt.value)}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-row__label">Racing Line Opacity</div>
                  <div className="settings-row__desc">Transparency of track braking guidance</div>
                </div>
                <div className="settings-slider-group">
                  <input
                    type="range"
                    min={0.35}
                    max={1}
                    step={0.05}
                    value={s.racingLineOpacity}
                    onChange={(e) => s.setRacingLineOpacity(Number(e.target.value))}
                  />
                  <span className="settings-slider-value">
                    {Math.round(s.racingLineOpacity * 100)}%
                  </span>
                </div>
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-row__label">HUD Scale &amp; Opacity</div>
                  <div className="settings-row__desc">Scale ({Math.round(s.hudScale * 100)}%)</div>
                </div>
                <div className="settings-slider-group">
                  <input
                    type="range"
                    min={0.75}
                    max={1.2}
                    step={0.05}
                    value={s.hudScale}
                    onChange={(e) => s.setHudScale(Number(e.target.value))}
                  />
                  <input
                    type="range"
                    min={0.4}
                    max={1}
                    step={0.05}
                    value={s.hudOpacity}
                    onChange={(e) => s.setHudOpacity(Number(e.target.value))}
                  />
                </div>
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-row__label">Minimap Mode &amp; Orientation</div>
                  <div className="settings-row__desc">Dynamic heading-up or full circuit</div>
                </div>
                <div className="settings-segmented">
                  {MINIMAP_MODE_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      className={`settings-seg-btn ${s.minimapMode === opt.value ? 'is-active' : ''}`}
                      onClick={() => s.setMinimapMode(opt.value)}
                    >
                      {opt.label}
                    </button>
                  ))}
                  {MINIMAP_ORIENTATION_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      className={`settings-seg-btn ${s.minimapOrientation === opt.value ? 'is-active' : ''}`}
                      onClick={() => s.setMinimapOrientation(opt.value)}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </Panel>
        )}

        {activeTab === 'advanced' && (
          <Panel
            title="Advanced & Developer Diagnostics"
            subtitle="Engineering telemetry overlays and full configuration reset"
          >
            <div className="settings-list">
              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <Button variant="ghost" size="md" icon={<RotateCcw size={14} />} onClick={s.resetDefaults}>
                  Reset All
                </Button>
              </div>
              <div className="settings-row">
                <div>
                  <div className="settings-row__label">Developer Mode (F2)</div>
                  <div className="settings-row__desc">
                    Enables inspection cameras, mount markers, and physics telemetry drawers
                  </div>
                </div>
                <button
                  type="button"
                  className={`settings-toggle ${s.developerMode ? 'is-on' : ''}`}
                  onClick={() => s.setDeveloperMode(!s.developerMode)}
                >
                  {s.developerMode ? 'Enabled' : 'Disabled'}
                </button>
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-row__label">AI Launch &amp; Racecraft Telemetry</div>
                  <div className="settings-row__desc">
                    Displays live AI gear, velocity, heading error, and state machine when Developer Mode is active
                  </div>
                </div>
                <button
                  type="button"
                  className={`settings-toggle ${s.aiDebugEnabled ? 'is-on' : ''}`}
                  onClick={() => s.setAiDebugEnabled(!s.aiDebugEnabled)}
                >
                  {s.aiDebugEnabled ? 'Enabled' : 'Disabled'}
                </button>
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-row__label">Ground Reference Grid</div>
                  <div className="settings-row__desc">
                    Renders spatial reference grid lines in Free Practice
                  </div>
                </div>
                <button
                  type="button"
                  className={`settings-toggle ${s.showGrid ? 'is-on' : ''}`}
                  onClick={() => s.setShowGrid(!s.showGrid)}
                >
                  {s.showGrid ? 'Visible' : 'Hidden'}
                </button>
              </div>
            </div>
          </Panel>
        )}
      </div>
    </div>
  );
}

/**
 * Standalone Settings route used from Main Menu or Quick Race Setup.
 */
export function SettingsPage() {
  const location = useLocation();
  const state = location.state as { from?: SettingsContext } | null;
  const context: SettingsContext = state?.from ?? 'menu';

  return (
    <main className="settings-page">
      <SettingsPanel context={context} />
    </main>
  );
}
