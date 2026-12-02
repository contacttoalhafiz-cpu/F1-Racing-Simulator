import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Flag, Play, RotateCcw } from 'lucide-react';
import { ROUTES } from '@/app/routes';
import { Button } from '@/components/Button';
import { Panel } from '@/components/Panel';
import { getDifficultyCategory } from '@/game/ai/AIConfig';
import type { AssistPreset, StabilityControlLevel } from '@/game/assist/DrivingAssistConfig';
import { audioManager } from '@/game/audio/AudioManager';
import { TRACK_CONFIG } from '@/game/track/TrackConfig';
import {
  type QuickRaceLaps,
  type QuickRaceOpponents,
  useQuickRaceStore,
} from '@/store/useQuickRaceStore';
import { useSettingsStore } from '@/store/useSettingsStore';
import '../settings/SettingsPage.css';
import './QuickRaceSetupPage.css';

const LAP_OPTIONS: QuickRaceLaps[] = [3, 5, 10, 20];
const OPPONENT_OPTIONS: QuickRaceOpponents[] = [5, 10, 15, 19];
const ASSIST_OPTIONS: AssistPreset[] = ['off', 'low', 'medium', 'high', 'full'];
const SC_OPTIONS: StabilityControlLevel[] = ['off', 'low', 'medium', 'high'];

export function QuickRaceSetupPage() {
  const navigate = useNavigate();
  const qr = useQuickRaceStore();
  const settings = useSettingsStore();

  const handleStartRace = () => {
    audioManager.playUiClick();
    // Sync Quick Race selections to active session stores before launching /race
    settings.setAiEnabled(true);
    settings.setAiOpponentCount(qr.opponentCount);
    settings.setAiDifficulty(qr.difficulty);
    settings.setPlayerGridPosition(qr.playerGridPosition);
    settings.setAiMistakesEnabled(qr.aiMistakesEnabled);
    if (qr.assistPreset !== 'custom') {
      settings.setAssistPreset(qr.assistPreset);
    }
    settings.setStabilityControl(qr.stabilityControl);
    settings.setTransmissionMode(qr.transmissionMode);
    navigate(ROUTES.QUICK_RACE_SESSION);
  };

  return (
    <main className="settings-page quick-race-setup">
      <div className="settings-page__shell">
        <header className="settings-page__header">
          <div>
            <p className="settings-page__eyebrow">GRAND PRIX RACE WEEKEND</p>
            <h1 className="settings-page__title">Quick Race Setup</h1>
          </div>
          <div className="settings-page__header-actions">
            <Button
              variant="ghost"
              icon={<ArrowLeft size={16} />}
              onClick={() => {
                audioManager.playUiClick();
                navigate(ROUTES.MENU);
              }}
            >
              Main Menu
            </Button>
            <Button
              variant="primary"
              icon={<Play size={16} />}
              onClick={handleStartRace}
            >
              Start Quick Race
            </Button>
          </div>
        </header>

        <div className="settings-page__grid">
          <Panel
            title="Circuit &amp; Race Format"
            subtitle="Configure track, race distance, grid size and starting slot"
          >
            <div className="quick-race-circuit-card">
              <div className="quick-race-circuit-card__badge">
                <Flag size={14} />
                <span>DRY DAYTIME · 3.98 KM</span>
              </div>
              <div className="quick-race-circuit-card__name">
                {TRACK_CONFIG.metadata.name}
              </div>
              <div className="quick-race-circuit-card__meta">
                10 Corners · FIA Grade-1 Asphalt · 20-Car Staggered Grid
              </div>
            </div>

            <div className="settings-list">
              <div className="settings-row">
                <div>
                  <div className="settings-row__label">Race Distance</div>
                  <div className="settings-row__hint">Number of laps to checkered flag</div>
                </div>
                <div className="settings-segmented">
                  {LAP_OPTIONS.map((laps) => (
                    <button
                      key={laps}
                      type="button"
                      className={`settings-segmented__btn ${qr.laps === laps ? 'is-active' : ''}`}
                      onClick={() => qr.setLaps(laps)}
                    >
                      {laps} Laps
                    </button>
                  ))}
                </div>
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-row__label">AI Opponents</div>
                  <div className="settings-row__hint">Total cars on grid: {qr.opponentCount + 1}</div>
                </div>
                <div className="settings-segmented">
                  {OPPONENT_OPTIONS.map((cnt) => (
                    <button
                      key={cnt}
                      type="button"
                      className={`settings-segmented__btn ${
                        qr.opponentCount === cnt ? 'is-active' : ''
                      }`}
                      onClick={() => qr.setOpponentCount(cnt)}
                    >
                      {cnt}
                    </button>
                  ))}
                </div>
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-row__label">
                    AI Difficulty ({qr.difficulty} · {getDifficultyCategory(qr.difficulty)})
                  </div>
                  <div className="settings-row__hint">0–110 pace, braking &amp; racecraft scale</div>
                </div>
                <input
                  type="range"
                  className="settings-slider"
                  min={0}
                  max={110}
                  step={1}
                  value={qr.difficulty}
                  onChange={(e) => qr.setDifficulty(Number(e.target.value))}
                />
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-row__label">
                    Starting Grid (P{qr.playerGridPosition} of {qr.opponentCount + 1})
                  </div>
                  <div className="settings-row__hint">Clamped to participating cars</div>
                </div>
                <input
                  type="range"
                  className="settings-slider"
                  min={1}
                  max={qr.opponentCount + 1}
                  step={1}
                  value={qr.playerGridPosition}
                  onChange={(e) => qr.setPlayerGridPosition(Number(e.target.value))}
                />
              </div>
            </div>
          </Panel>

          <Panel
            title="Assists &amp; Race Presentation"
            subtitle="Configure driving assistance, transmission and pre-race broadcast intro"
          >
            <div className="settings-list">
              <div className="settings-row">
                <div>
                  <div className="settings-row__label">Driving Assists</div>
                  <div className="settings-row__hint">Traffic-aware steering, braking &amp; throttle</div>
                </div>
                <div className="settings-segmented">
                  {ASSIST_OPTIONS.map((p) => (
                    <button
                      key={p}
                      type="button"
                      className={`settings-segmented__btn ${
                        qr.assistPreset === p ? 'is-active' : ''
                      }`}
                      onClick={() => qr.setAssistPreset(p)}
                    >
                      {p.toUpperCase()}
                    </button>
                  ))}
                </div>
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-row__label">Stability Control</div>
                  <div className="settings-row__hint">Yaw stabilization under aggressive steering</div>
                </div>
                <div className="settings-segmented">
                  {SC_OPTIONS.map((sc) => (
                    <button
                      key={sc}
                      type="button"
                      className={`settings-segmented__btn ${
                        qr.stabilityControl === sc ? 'is-active' : ''
                      }`}
                      onClick={() => qr.setStabilityControl(sc)}
                    >
                      {sc.toUpperCase()}
                    </button>
                  ))}
                </div>
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-row__label">Transmission</div>
                  <div className="settings-row__hint">Automatic or manual Q/E shifting</div>
                </div>
                <div className="settings-segmented">
                  {(['auto', 'manual'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      className={`settings-segmented__btn ${
                        qr.transmissionMode === m ? 'is-active' : ''
                      }`}
                      onClick={() => qr.setTransmissionMode(m)}
                    >
                      {m.toUpperCase()}
                    </button>
                  ))}
                </div>
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-row__label">AI Mistakes</div>
                  <div className="settings-row__hint">Natural braking &amp; apex imperfections</div>
                </div>
                <label className="settings-toggle">
                  <input
                    type="checkbox"
                    checked={qr.aiMistakesEnabled}
                    onChange={(e) => qr.setAiMistakesEnabled(e.target.checked)}
                  />
                  <span>{qr.aiMistakesEnabled ? 'Enabled' : 'Disabled'}</span>
                </label>
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-row__label">Cinematic Intro</div>
                  <div className="settings-row__hint">Aerial circuit flyover &amp; grid presentation</div>
                </div>
                <label className="settings-toggle">
                  <input
                    type="checkbox"
                    checked={qr.cinematicIntroEnabled}
                    onChange={(e) => qr.setCinematicIntroEnabled(e.target.checked)}
                  />
                  <span>{qr.cinematicIntroEnabled ? 'Enabled' : 'Skip'}</span>
                </label>
              </div>

              <div className="settings-row">
                <div>
                  <div className="settings-row__label">Starting Camera</div>
                  <div className="settings-row__hint">Camera view at lights out</div>
                </div>
                <div className="settings-segmented">
                  {(['chase', 'cockpit'] as const).map((cam) => (
                    <button
                      key={cam}
                      type="button"
                      className={`settings-segmented__btn ${
                        qr.startingCamera === cam ? 'is-active' : ''
                      }`}
                      onClick={() => qr.setStartingCamera(cam)}
                    >
                      {cam.toUpperCase()}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="settings-page__footer">
              <Button
                variant="ghost"
                icon={<RotateCcw size={16} />}
                onClick={() => {
                  audioManager.playUiClick();
                  qr.resetQuickRaceDefaults();
                }}
              >
                Reset Race Defaults
              </Button>
            </div>
          </Panel>
        </div>
      </div>
    </main>
  );
}

