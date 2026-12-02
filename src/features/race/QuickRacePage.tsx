import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Flag, Pause, Play, RotateCcw, Settings, SkipForward } from 'lucide-react';
import { ROUTES } from '@/app/routes';
import { Button } from '@/components/Button';
import { SettingsPanel } from '@/features/settings/SettingsPage';
import { audioManager } from '@/game/audio/AudioManager';
import { GameCanvas } from '@/game/engine/GameCanvas';
import { buildTrackData } from '@/game/track/TrackBuilder';
import { TRACK_CONFIG } from '@/game/track/TrackConfig';
import { useAudioStore } from '@/store/useAudioStore';
import { useQuickRaceStore } from '@/store/useQuickRaceStore';
import { useSessionStore } from '@/store/useSessionStore';
import { useSettingsStore } from '@/store/useSettingsStore';
import { CircuitMinimap } from './CircuitMinimap';
import {
  AIDebugDrawer,
  DrivingTelemetryCluster,
  LeaderboardPanel,
  TimingPanel,
} from './DrivingHud';
import './TestSessionPage.css';
import './QuickRacePage.css';

function fmtRaceTime(sec: number | null | undefined): string {
  if (sec == null || !Number.isFinite(sec) || sec <= 0) return '—:—.———';
  const mins = Math.floor(sec / 60);
  const rem = sec - mins * 60;
  const whole = Math.floor(rem);
  const ms = Math.round((rem - whole) * 1000);
  return `${mins}:${String(whole).padStart(2, '0')}.${String(ms === 1000 ? 999 : ms).padStart(3, '0')}`;
}

export function QuickRacePage() {
  const navigate = useNavigate();
  const trackData = useMemo(() => buildTrackData(TRACK_CONFIG), []);
  const qr = useQuickRaceStore();
  const audioSettings = useAudioStore();
  const hudVisible = useSettingsStore((s) => s.hudVisible);
  const hudScale = useSettingsStore((s) => s.hudScale);
  const hudOpacity = useSettingsStore((s) => s.hudOpacity);

  const raceSnapshot = useSessionStore((s) => s.raceSnapshot);
  const standings = useSessionStore((s) => s.standings);
  const isPaused = useSessionStore((s) => s.isPaused);
  const setIsPaused = useSessionStore((s) => s.setIsPaused);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [exitConfirmOpen, setExitConfirmOpen] = useState(false);
  const triggerSkipCinematic = useSessionStore((s) => s.triggerSkipCinematic);
  const triggerVehicleReset = useSessionStore((s) => s.triggerVehicleReset);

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
  }, [audioSettings]);

  useEffect(() => {
    audioManager.setPaused(isPaused);
  }, [isPaused]);

  useEffect(() => {
    useSessionStore.getState().setInspectionCamera(qr.startingCamera);
  }, [qr.startingCamera]);

  useEffect(() => {
    audioManager.startSession();
    const unlock = () => audioManager.startSession();
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
      audioManager.stopSession();
    };
  }, []);

  const phase = raceSnapshot?.phase ?? 'LOADING';
  const inCinematic =
    phase === 'PRE_RACE_CINEMATIC' || phase === 'GRID_PRESENTATION';
  const showLightsOverlay = phase === 'START_SEQUENCE' || phase === 'LIGHTS_OUT';

  useEffect(() => {
    if (!inCinematic) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        triggerSkipCinematic();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [inCinematic, triggerSkipCinematic]);

  const playerIdx = standings.findIndex((s) => s.isPlayer);
  const playerEntry = playerIdx >= 0 ? standings[playerIdx] : null;
  const aheadEntry = playerIdx > 0 ? standings[playerIdx - 1] : null;
  const behindEntry =
    playerIdx >= 0 && playerIdx < standings.length - 1 ? standings[playerIdx + 1] : null;

  const playerPosLabel = playerEntry ? `P${playerEntry.position}/${standings.length}` : `P${qr.playerGridPosition}`;
  const currentLap = Math.min(qr.laps, Math.max(1, playerEntry?.lapNumber ?? 1));
  const gapAheadStr = aheadEntry ? `-${playerEntry!.intervalSec.toFixed(1)}s` : '—';
  const gapBehindStr = behindEntry ? `+${behindEntry.intervalSec.toFixed(1)}s` : '—';

  return (
    <div className="test-session quick-race-page">
      <div className="test-session__viewport">
        <GameCanvas sessionMode="quick-race" />
      </div>

      {/* Pre-Race Cinematic Broadcast Overlay */}
      {inCinematic && (
        <div className="qr-cinematic-overlay">
          <div className="qr-cinematic-card">
            <div className="qr-cinematic-eyebrow">
              <Flag size={14} />
              <span>
                {phase === 'PRE_RACE_CINEMATIC' ? 'CIRCUIT OVERVIEW' : 'STARTING GRID'}
              </span>
            </div>
            <h2 className="qr-cinematic-title">{TRACK_CONFIG.metadata.name}</h2>
            <div className="qr-cinematic-meta">
              <span>3.98 KM</span>
              <span>•</span>
              <span>{qr.laps} LAPS</span>
              <span>•</span>
              <span>{qr.opponentCount + 1} DRIVERS</span>
              <span>•</span>
              <span>START P{qr.playerGridPosition}</span>
            </div>
          </div>

          <Button
            variant="secondary"
            size="md"
            icon={<SkipForward size={15} />}
            onClick={() => triggerSkipCinematic()}
          >
            Skip Intro (Enter / Space)
          </Button>
        </div>
      )}

      {/* Five Red Lights Starting Overlay */}
      {showLightsOverlay && raceSnapshot && (
        <div
          className={`qr-lights-overlay ${raceSnapshot.lightsOut ? 'is-lights-out' : ''}`}
          aria-label="Starting Lights"
        >
          <div className="qr-lights-gantry">
            {[0, 1, 2, 3, 4].map((idx) => {
              const lit = idx < raceSnapshot.litCount;
              return (
                <div key={idx} className={`qr-light-pod ${lit ? 'is-lit' : ''}`}>
                  <span className="qr-light-bulb" />
                  <span className="qr-light-bulb" />
                </div>
              );
            })}
          </div>
          <div className="qr-lights-caption">
            {raceSnapshot.lightsOut ? 'LIGHTS OUT AND AWAY WE GO!' : 'HOLD POSITION — REVS READY'}
          </div>
        </div>
      )}

      {/* Checkered Flag Banner */}
      {phase === 'FINISHED' && (
        <div className="qr-checkered-banner">CHECKERED FLAG</div>
      )}

      {/* Race Gameplay HUD */}
      {!inCinematic && phase !== 'RESULTS' && (
        <>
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
                  <span className="f1-session__type">QUICK RACE</span>
                  <span className="f1-session__divider">•</span>
                  <span className="f1-session__circuit">
                    {TRACK_CONFIG.metadata.name.toUpperCase()}
                  </span>
                </div>
                <div className="f1-session__meta">
                  <span>POS {playerPosLabel}</span>
                  <span className="f1-session__divider">|</span>
                  <span>
                    LAP {currentLap} / {qr.laps}
                  </span>
                  <span className="f1-session__divider">|</span>
                  <span>RACE {fmtRaceTime(raceSnapshot?.raceElapsedSec)}</span>
                  <span className="f1-session__divider">|</span>
                  <span>AHD {gapAheadStr}</span>
                  <span className="f1-session__divider">|</span>
                  <span>BHD {gapBehindStr}</span>
                </div>
              </div>
            )}

            <div className="test-session__hud-right">
              <div className="qr-quick-actions">
                <Button
                  variant="secondary"
                  size="md"
                  icon={isPaused ? <Play size={14} /> : <Pause size={14} />}
                  onClick={() => setIsPaused(!isPaused)}
                >
                  {isPaused ? 'Resume' : 'Pause'}
                </Button>
              </div>
              <TimingPanel />
            </div>
          </header>

          <LeaderboardPanel />
          <AIDebugDrawer />

          <footer className="test-session__hud-bottom">
            <CircuitMinimap trackData={trackData} />
            <DrivingTelemetryCluster />
          </footer>
        </>
      )}

      {/* Pause Modal */}
      {isPaused && phase !== 'RESULTS' && (
        <div className="qr-modal-backdrop">
          <div className="qr-modal">
            <h2 className="qr-modal__title">Race Paused</h2>
            <div className="qr-modal__actions">
              <Button variant="primary" icon={<Play size={16} />} onClick={() => setIsPaused(false)}>
                Resume Race
              </Button>
              <Button
                variant="secondary"
                icon={<RotateCcw size={16} />}
                onClick={() => {
                  setIsPaused(false);
                  triggerVehicleReset();
                }}
              >
                Restart Race
              </Button>
              <Button
                variant="secondary"
                icon={<Settings size={16} />}
                onClick={() => setSettingsOpen(true)}
              >
                Settings
              </Button>
              <Button
                variant="ghost"
                icon={<ArrowLeft size={16} />}
                onClick={() => setExitConfirmOpen(true)}
              >
                Return to Main Menu
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* In-Race Settings Modal (preserves active race state while paused) */}
      {settingsOpen && (
        <div className="settings-overlay-backdrop" role="dialog" aria-label="Race Settings">
          <SettingsPanel
            context="quick-race"
            onClose={() => {
              setSettingsOpen(false);
              setIsPaused(true);
            }}
          />
        </div>
      )}

      {/* Abandon Race Confirmation */}
      {exitConfirmOpen && (
        <div className="qr-modal-backdrop" role="dialog" aria-label="Exit Confirmation">
          <div className="qr-modal">
            <h2 className="qr-modal__title">Abandon Current Race?</h2>
            <p style={{ color: '#94a3b8', fontSize: '0.9rem', marginBottom: '18px' }}>
              Your current race progress and standings will be lost if you return to the main menu.
            </p>
            <div className="qr-modal__actions">
              <Button variant="primary" onClick={() => setExitConfirmOpen(false)}>
                Continue Race
              </Button>
              <Button
                variant="secondary"
                icon={<ArrowLeft size={16} />}
                onClick={() => {
                  setExitConfirmOpen(false);
                  setIsPaused(false);
                  navigate(ROUTES.MENU);
                }}
              >
                Exit to Main Menu
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Race Results Screen */}
      {phase === 'RESULTS' && raceSnapshot && (
        <div className="qr-modal-backdrop">
          <div className="qr-results-modal">
            <div className="qr-results-header">
              <div>
                <div className="qr-results-eyebrow">OFFICIAL RACE CLASSIFICATION</div>
                <h2 className="qr-results-title">
                  {TRACK_CONFIG.metadata.name} · {qr.laps} Laps
                </h2>
              </div>
              <div className="qr-results-actions">
                <Button
                  variant="primary"
                  icon={<RotateCcw size={15} />}
                  onClick={() => triggerVehicleReset()}
                >
                  Restart Race
                </Button>
                <Button
                  variant="secondary"
                  onClick={() => navigate(ROUTES.QUICK_RACE_SETUP)}
                >
                  Change Setup
                </Button>
                <Button
                  variant="ghost"
                  icon={<ArrowLeft size={15} />}
                  onClick={() => navigate(ROUTES.MENU)}
                >
                  Main Menu
                </Button>
              </div>
            </div>

            <div className="qr-results-table">
              <div className="qr-results-row qr-results-row--head">
                <span>POS</span>
                <span>DRIVER</span>
                <span>TEAM</span>
                <span>LAPS</span>
                <span>TIME / GAP</span>
                <span>FASTEST LAP</span>
              </div>
              {raceSnapshot.results.map((r) => (
                <div
                  key={r.id}
                  className={`qr-results-row ${r.isPlayer ? 'is-player' : ''}`}
                >
                  <span>P{r.position}</span>
                  <span>
                    <span
                      className="qr-results-dot"
                      style={{ backgroundColor: r.teamColor }}
                    />
                    {r.name} ({r.abbr})
                  </span>
                  <span>{r.teamName}</span>
                  <span>{r.completedLaps}</span>
                  <span>
                    {r.position === 1
                      ? fmtRaceTime(r.totalRaceTimeSec)
                      : `+${(r.gapToWinnerSec ?? 0).toFixed(2)}s`}
                  </span>
                  <span>{fmtRaceTime(r.fastestLapSec)}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

