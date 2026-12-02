import { liveCameraDebug } from '@/game/engine/CameraRig';
import { buildRacingLine, classifyRacingLineColor } from '@/game/track/RacingLineBuilder';
import { buildTrackData } from '@/game/track/TrackBuilder';
import { TRACK_CONFIG } from '@/game/track/TrackConfig';
import { liveSyncDiagnostics, useSessionStore } from '@/store/useSessionStore';
import { useSettingsStore } from '@/store/useSettingsStore';
import { useQuickRaceStore } from '@/store/useQuickRaceStore';
import { useMemo, useState } from 'react';

const SHIFT_LEDS = [
  '#22c55e', '#22c55e', '#22c55e', '#22c55e', '#22c55e',
  '#ef4444', '#ef4444', '#ef4444', '#ef4444', '#ef4444',
  '#a855f7', '#a855f7', '#a855f7', '#a855f7', '#a855f7',
];

function fmtVec(v: [number, number, number]): string {
  return `[${v[0].toFixed(2)}, ${v[1].toFixed(2)}, ${v[2].toFixed(2)}]`;
}

function fmtLapTime(sec: number | null | undefined): string {
  if (sec == null || !Number.isFinite(sec) || sec <= 0) {
    return '—:—.———';
  }
  const mins = Math.floor(sec / 60);
  const rem = sec - mins * 60;
  const whole = Math.floor(rem);
  const ms = Math.round((rem - whole) * 1000);
  const wholeStr = String(whole).padStart(2, '0');
  const msStr = String(ms === 1000 ? 999 : ms).padStart(3, '0');
  return `${mins}:${wholeStr}.${msStr}`;
}

function fmtDelta(sec: number | null | undefined): string {
  if (sec == null || !Number.isFinite(sec)) {
    return '—.———';
  }
  const sign = sec >= 0 ? '+' : '-';
  return `${sign}${Math.abs(sec).toFixed(3)}`;
}

function fmtSectorTime(sec: number | null | undefined): string {
  if (sec == null || !Number.isFinite(sec) || sec <= 0) {
    return '—';
  }
  return sec.toFixed(2);
}

/**
 * Top-right EA F1-inspired timing panel with live lap/sector timing,
 * delta against personal best, and track-limits invalidation.
 */
export function TimingPanel() {
  const telemetry = useSessionStore((s) => s.telemetry);
  const hudVisible = useSettingsStore((s) => s.hudVisible);
  const timingPanelVisible = useSettingsStore((s) => s.timingPanelVisible);
  const hudScale = useSettingsStore((s) => s.hudScale);
  const hudOpacity = useSettingsStore((s) => s.hudOpacity);
  const developerMode = useSettingsStore((s) => s.developerMode);

  if (!hudVisible || !timingPanelVisible || developerMode) return null;

  const timing = telemetry?.lapTiming;
  const lapLabel =
    timing == null || timing.lapNumber === 0 ? 'OUT LAP' : `LAP ${timing.lapNumber}`;
  const currentTimeStr =
    timing && timing.lapNumber >= 1
      ? fmtLapTime(timing.currentLapTimeSec)
      : '—:—.———';
  const prevTimeStr = fmtLapTime(timing?.previousLapTimeSec);
  const bestTimeStr = fmtLapTime(timing?.bestLapTimeSec);
  const deltaStr = fmtDelta(timing?.liveDeltaSec);
  const deltaClass =
    timing?.liveDeltaSec == null
      ? ''
      : timing.liveDeltaSec <= 0
        ? 'f1-timing__subval--faster'
        : 'f1-timing__subval--slower';

  return (
    <aside
      className="f1-timing"
      style={{
        opacity: hudOpacity,
        transform: `scale(${hudScale})`,
        transformOrigin: 'top right',
      }}
      aria-label="Timing Information"
    >
      <div className="f1-timing__badge-row">
        <span>{lapLabel}</span>
        {timing?.currentLapInvalid && (
          <span className="f1-timing__invalid">INVALID LAP</span>
        )}
      </div>
      <div className="f1-timing__row f1-timing__row--primary">
        <span className="f1-timing__label">CURRENT</span>
        <span className="f1-timing__value">{currentTimeStr}</span>
      </div>
      <div className="f1-timing__subgrid">
        <div>
          <span className="f1-timing__sublabel">PREV</span>
          <span className="f1-timing__subval">{prevTimeStr}</span>
        </div>
        <div>
          <span className="f1-timing__sublabel">BEST</span>
          <span className="f1-timing__subval">{bestTimeStr}</span>
        </div>
        <div>
          <span className="f1-timing__sublabel">DELTA</span>
          <span className={`f1-timing__subval ${deltaClass}`}>{deltaStr}</span>
        </div>
      </div>
      <div className="f1-timing__sectors" aria-label="Sector indicators">
        {([0, 1, 2] as const).map((idx) => {
          const sec = timing?.sectors[idx];
          const isActive = timing != null && timing.lapNumber >= 1 && timing.currentSector === idx + 1;
          const colorCls =
            sec && sec.color !== 'none' ? `f1-timing__sector--${sec.color}` : '';
          return (
            <span
              key={idx}
              className={`f1-timing__sector ${colorCls} ${isActive ? 'is-active' : ''}`}
            >
              S{idx + 1} {fmtSectorTime(sec?.timeSec)}
            </span>
          );
        })}
      </div>
    </aside>
  );
}

/**
 * Bottom-right EA Sports F1-inspired digital racing instrument cluster.
 * Subscribes to 20 Hz telemetry independently of GameCanvas.
 */
export function DrivingTelemetryCluster() {
  const telemetry = useSessionStore((s) => s.telemetry);
  const inspectionCamera = useSessionStore((s) => s.inspectionCamera);
  const hudVisible = useSettingsStore((s) => s.hudVisible);
  const speedometerVisible = useSettingsStore((s) => s.speedometerVisible);
  const hudScale = useSettingsStore((s) => s.hudScale);
  const hudOpacity = useSettingsStore((s) => s.hudOpacity);
  const transmissionMode = useSettingsStore((s) => s.transmissionMode);
  const absEnabled = useSettingsStore((s) => s.absEnabled);
  const tcEnabled = useSettingsStore((s) => s.tcEnabled);
  const assistHudIndicators = useSettingsStore((s) => s.assistHudIndicators);
  const assistPreset = useSettingsStore((s) => s.assistPreset);
  const steeringAssist = useSettingsStore((s) => s.steeringAssist);
  const brakingAssist = useSettingsStore((s) => s.brakingAssist);
  const throttleAssist = useSettingsStore((s) => s.throttleAssist);

  const isDrivingCamera = inspectionCamera === 'chase' || inspectionCamera === 'cockpit';
  if (!hudVisible || !speedometerVisible || !isDrivingCamera) return null;

  const gearLabel =
    telemetry == null
      ? '1'
      : telemetry.gear === -1
        ? 'R'
        : telemetry.gear === 0
          ? 'N'
          : String(telemetry.gear);

  const rpm = telemetry?.rpm ?? 3800;
  const speedKmh = Math.round(telemetry?.speedKmh ?? 0);
  const rpmPct = Math.max(0, Math.min(100, ((rpm - 3500) / (13000 - 3500)) * 100));
  const ledFrac = Math.max(0, Math.min(1, (rpm - 7200) / (12800 - 7200)));
  const litLeds = Math.round(ledFrac * SHIFT_LEDS.length);
  const revLimiterActive = rpm >= 12750;

  const absIntervening =
    absEnabled &&
    telemetry != null &&
    (telemetry.wheels.fl.locked ||
      telemetry.wheels.fr.locked ||
      telemetry.wheels.rl.locked ||
      telemetry.wheels.rr.locked);

  const tcIntervening =
    tcEnabled &&
    telemetry != null &&
    (telemetry.wheels.rl.spinning || telemetry.wheels.rr.spinning);

  const isCompact = inspectionCamera === 'cockpit';

  return (
    <div
      className={`f1-cluster ${isCompact ? 'f1-cluster--compact' : ''} ${
        revLimiterActive ? 'f1-cluster--limiter' : ''
      }`}
      style={{
        opacity: hudOpacity,
        transform: `scale(${hudScale})`,
        transformOrigin: 'bottom right',
      }}
      aria-label="Vehicle Telemetry Cluster"
    >
      {!isCompact && (
        <>
          <div className="f1-cluster__leds" aria-label="Shift indicator LEDs">
            {SHIFT_LEDS.map((color, idx) => (
              <span
                key={idx}
                className="f1-cluster__led"
                style={{
                  backgroundColor: idx < litLeds ? color : 'rgba(255, 255, 255, 0.08)',
                }}
              />
            ))}
          </div>
          <div className="f1-cluster__rpm-bar" aria-label="Engine RPM bar">
            <div className="f1-cluster__rpm-fill" style={{ width: `${rpmPct}%` }} />
          </div>
        </>
      )}

      <div className="f1-cluster__body">
        <div className="f1-cluster__gear-col">
          <div
            className={`f1-cluster__gear ${
              gearLabel === 'R' ? 'is-reverse' : gearLabel === 'N' ? 'is-neutral' : ''
            }`}
          >
            {gearLabel}
          </div>
          <div className="f1-cluster__mode">{transmissionMode.toUpperCase()}</div>
        </div>

        <div className="f1-cluster__speed-col">
          <div className="f1-cluster__speed">{speedKmh}</div>
          <div className="f1-cluster__meta">
            <span>KM/H</span>
            <span>{Math.round(rpm)} RPM</span>
          </div>
        </div>

        {!isCompact && (
          <div className="f1-cluster__inputs">
            <div className="f1-cluster__input-row">
              <span>THR</span>
              <div className="f1-cluster__track">
                <div
                  className="f1-cluster__fill f1-cluster__fill--thr"
                  style={{ width: `${Math.round((telemetry?.throttle ?? 0) * 100)}%` }}
                />
              </div>
            </div>
            <div className="f1-cluster__input-row">
              <span>BRK</span>
              <div className="f1-cluster__track">
                <div
                  className="f1-cluster__fill f1-cluster__fill--brk"
                  style={{ width: `${Math.round((telemetry?.brake ?? 0) * 100)}%` }}
                />
              </div>
            </div>
            <div className="f1-cluster__input-row">
              <span>STR</span>
              <div className="f1-cluster__track">
                <div
                  className="f1-cluster__steer-dot"
                  style={{ left: `${50 - (telemetry?.steer ?? 0) * 45}%` }}
                />
              </div>
            </div>
          </div>
        )}

        <div className="f1-cluster__assists">
          <span
            className={`f1-cluster__tag ${absEnabled ? 'is-on' : ''} ${
              absIntervening ? 'is-intervening' : ''
            }`}
          >
            ABS
          </span>
          <span
            className={`f1-cluster__tag ${tcEnabled ? 'is-on' : ''} ${
              tcIntervening ? 'is-intervening' : ''
            }`}
          >
            TC
          </span>
          {assistHudIndicators && (
            <>
              <span
                className={`f1-cluster__tag ${steeringAssist !== 'off' ? 'is-on' : ''} ${
                  telemetry?.assist?.steeringActive ? 'is-intervening' : ''
                }`}
                title={`Steering Assist: ${steeringAssist.toUpperCase()}`}
              >
                STR
              </span>
              <span
                className={`f1-cluster__tag ${brakingAssist !== 'off' ? 'is-on' : ''} ${
                  telemetry?.assist?.brakingActive ? 'is-intervening' : ''
                }`}
                title={`Braking Assist: ${brakingAssist.toUpperCase()}`}
              >
                BRK
              </span>
              <span
                className={`f1-cluster__tag ${throttleAssist !== 'off' ? 'is-on' : ''} ${
                  telemetry?.assist?.throttleActive ? 'is-intervening' : ''
                }`}
                title={`Throttle Assist: ${throttleAssist.toUpperCase()}`}
              >
                THR
              </span>
            </>
          )}
          {!isCompact && assistHudIndicators && (
            <span className="f1-cluster__tag is-on">
              {assistPreset.toUpperCase()}
              {telemetry?.assist ? ` · ${Math.round(telemetry.assist.targetSpeedKmh)}` : ''}
            </span>
          )}
          {!isCompact && !assistHudIndicators && (
            <span className="f1-cluster__tag is-future">ERS —</span>
          )}
          {!isCompact && !assistHudIndicators && (
            <span className="f1-cluster__tag is-future">DRS —</span>
          )}
        </div>
      </div>
    </div>
  );
}

export function LeaderboardPanel() {
  const standings = useSessionStore((s) => s.standings);
  const raceSnapshot = useSessionStore((s) => s.raceSnapshot);
  const qrLaps = useQuickRaceStore((s) => s.laps);
  const hudVisible = useSettingsStore((s) => s.hudVisible);
  const leaderboardVisible = useSettingsStore((s) => s.leaderboardVisible);
  const leaderboardMode = useSettingsStore((s) => s.leaderboardMode);
  const leaderboardGapMode = useSettingsStore((s) => s.leaderboardGapMode);
  const setLeaderboardGapMode = useSettingsStore((s) => s.setLeaderboardGapMode);
  const hudScale = useSettingsStore((s) => s.hudScale);
  const hudOpacity = useSettingsStore((s) => s.hudOpacity);
  const [expanded, setExpanded] = useState(leaderboardMode === 'full');

  if (!hudVisible || !leaderboardVisible || standings.length <= 1) {
    return null;
  }

  const isFull = expanded || leaderboardMode === 'full';
  const playerIdx = standings.findIndex((s) => s.isPlayer);
  const leaderLap = standings[0]?.lapNumber ?? 1;
  const totalLaps = raceSnapshot ? qrLaps : null;
  const raceStarted = (raceSnapshot?.raceElapsedSec ?? 0) > 0.15;

  let visibleEntries = standings;
  if (!isFull && standings.length > 7) {
    const start = Math.max(0, Math.min(standings.length - 6, Math.max(0, playerIdx - 3)));
    const slice = standings.slice(start, start + 6);
    visibleEntries = start > 0 ? [standings[0], ...slice] : slice;
  }

  return (
    <aside
      className="f1-leaderboard"
      style={{
        opacity: hudOpacity,
        transform: `scale(${hudScale})`,
        transformOrigin: 'top left',
      }}
      aria-label="Race Standings"
    >
      <div className="f1-leaderboard__header">
        <span>
          POSITIONS · LAP {Math.max(1, leaderLap)}
          {totalLaps ? `/${totalLaps}` : ''}
        </span>
        <div className="f1-leaderboard__actions">
          <button
            type="button"
            className="f1-leaderboard__toggle"
            onClick={() =>
              setLeaderboardGapMode(leaderboardGapMode === 'leader' ? 'interval' : 'leader')
            }
            title="Toggle Gap to Leader / Interval"
          >
            {leaderboardGapMode === 'leader' ? 'GAP' : 'INT'}
          </button>
          {standings.length > 7 && (
            <button
              type="button"
              className="f1-leaderboard__toggle"
              onClick={() => setExpanded((e) => !e)}
            >
              {isFull ? 'COMPACT' : `ALL (${standings.length})`}
            </button>
          )}
        </div>
      </div>
      <div className="f1-leaderboard__rows">
        {visibleEntries.map((entry) => {
          const isFinished = totalLaps !== null && entry.completedLaps >= totalLaps;
          let gapText = '—';
          if (entry.position === 1) {
            gapText = isFinished ? 'WIN' : 'LEADER';
          } else if (isFinished) {
            gapText = 'FIN';
          } else if (raceStarted) {
            const val =
              leaderboardGapMode === 'leader' ? entry.gapToLeaderSec : entry.intervalSec;
            gapText = Number.isFinite(val) && val >= 0 ? `+${val.toFixed(1)}s` : '—';
          }
          return (
            <div
              key={entry.id}
              className={`f1-leaderboard__row ${entry.isPlayer ? 'is-player' : ''}`}
            >
              <span className="f1-leaderboard__pos">{entry.position}</span>
              <span
                className="f1-leaderboard__bar"
                style={{ backgroundColor: entry.teamColor }}
              />
              <span className="f1-leaderboard__abbr">{entry.abbr}</span>
              <span className="f1-leaderboard__gap">{gapText}</span>
            </div>
          );
        })}
      </div>
    </aside>
  );
}

export function AIDebugDrawer() {
  const developerMode = useSettingsStore((s) => s.developerMode);
  const aiDebugEnabled = useSettingsStore((s) => s.aiDebugEnabled);
  const aiDebugList = useSessionStore((s) => s.aiDebugList);

  if (!developerMode || !aiDebugEnabled || aiDebugList.length === 0) return null;

  return (
    <aside className="test-session__physics-drawer" aria-label="AI Debug Panel">
      <div className="test-session__debug-header">
        <span>AI TELEMETRY ({aiDebugList.length} CARS)</span>
      </div>
      <div className="test-session__wheel-table">
        {aiDebugList.slice(0, 6).map((d) => (
          <div key={d.driverId} className="test-session__wheel-row">
            <span>{d.abbr}</span>
            <span>
              {d.raceStartState}
              {d.gridHold ? ' [HOLD]' : ''}
            </span>
            <span>
              G{d.gear} {d.signedLongVelMs.toFixed(1)}m/s ({Math.round(d.actualSpeedKmh)}kmh)
            </span>
            <span>
              T:{(d.throttleInput * 100).toFixed(0)}% B:{(d.brakeInput * 100).toFixed(0)}% R:
              {d.reverseInput.toFixed(1)}
            </span>
            <span>
              Hdg:{(d.headingErrorRad * 57.3).toFixed(0)}° CTE:{d.racingLineDeviationM.toFixed(1)}m
              P:{Math.round(d.trackProgressM)}m
            </span>
          </div>
        ))}
      </div>
    </aside>
  );
}

export function PhysicsDebugDrawer({ fps }: { fps: number }) {
  const developerMode = useSettingsStore((s) => s.developerMode);
  const racingLineMode = useSettingsStore((s) => s.racingLineMode);
  const physicsDebugEnabled = useSessionStore((s) => s.physicsDebugEnabled);
  const telemetry = useSessionStore((s) => s.telemetry);
  const inspectionCamera = useSessionStore((s) => s.inspectionCamera);

  const racingLine = useMemo(() => buildRacingLine(buildTrackData(TRACK_CONFIG)), []);

  if (!developerMode || !physicsDebugEnabled || !telemetry) return null;

  // Find nearest racing line sample for live diagnostic readout
  const [px, , pz] = telemetry.position;
  let nearestSample = racingLine.samples[0];
  let bestDistSq = Infinity;
  for (const s of racingLine.samples) {
    const dx = px - s.position.x;
    const dz = pz - s.position.z;
    const dSq = dx * dx + dz * dz;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      nearestSample = s;
    }
  }
  const guidanceIdx = classifyRacingLineColor(telemetry.speedMs, nearestSample.targetSpeedMs, 0);
  const guidanceLabels = ['GREEN (ACCEL)', 'YELLOW (LIFT)', 'ORANGE (BRAKE)', 'RED (HARD BRAKE)'];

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
        <div>RL Mode: {racingLineMode.toUpperCase()} ({racingLine.samples.length} segs)</div>
        <div>RL Elev/Rec: 0.18m / {(nearestSample.targetSpeedMs * 3.6).toFixed(0)} km/h</div>
        <div>RL Guidance: {guidanceLabels[guidanceIdx]}</div>
        {telemetry.assist && (
          <>
            <div>
              Assist: {telemetry.assist.preset.toUpperCase()} (
              {telemetry.assist.steeringActive ||
              telemetry.assist.brakingActive ||
              telemetry.assist.throttleActive
                ? 'ACTIVE'
                : 'IDLE'}
              )
            </div>
            <div>
              Assist CTE / HE: {telemetry.assist.crossTrackErrorM.toFixed(2)}m /{' '}
              {(telemetry.assist.headingErrorRad * 57.3).toFixed(1)}°
            </div>
            <div>
              Assist Tgt / LA: {telemetry.assist.targetSpeedKmh.toFixed(0)} km/h /{' '}
              {telemetry.assist.lookAheadDistanceM.toFixed(1)}m
            </div>
            <div>
              Assist Steer P/A/F: {telemetry.assist.playerSteer.toFixed(2)} /{' '}
              {telemetry.assist.assistSteer.toFixed(2)} /{' '}
              {telemetry.assist.finalSteer.toFixed(2)}
            </div>
            <div>
              Assist Brk / ThrLim: {(telemetry.assist.autoBrake * 100).toFixed(0)}% /{' '}
              {(telemetry.assist.throttleLimit * 100).toFixed(0)}%
            </div>
          </>
        )}
        {telemetry.dynamics && (
          <>
            <div>
              Axle Load F/R: {Math.round(telemetry.dynamics.frontAxleLoadN)}N /{' '}
              {Math.round(telemetry.dynamics.rearAxleLoadN)}N (Δ
              {Math.round(telemetry.dynamics.longWeightTransferN)}N)
            </div>
            <div>
              Lat Util F/R: {(telemetry.dynamics.frontLatGripUtil * 100).toFixed(0)}% /{' '}
              {(telemetry.dynamics.rearLatGripUtil * 100).toFixed(0)}%
            </div>
            <div>
              Comb Util F/R: {(telemetry.dynamics.frontCombinedUtil * 100).toFixed(0)}% /{' '}
              {(telemetry.dynamics.rearCombinedUtil * 100).toFixed(0)}%
            </div>
            <div>
              Slip F/R: {telemetry.dynamics.frontSlipAngleDeg.toFixed(1)}° /{' '}
              {telemetry.dynamics.rearSlipAngleDeg.toFixed(1)}°
            </div>
            <div>
              Yaw / YawAcc: {telemetry.dynamics.yawRateRadS.toFixed(2)} rad/s /{' '}
              {telemetry.dynamics.yawAccelRadS2.toFixed(2)} rad/s²
            </div>
            <div>
              Steer / Bias: {telemetry.dynamics.steerAngleDeg.toFixed(1)}° /{' '}
              {(telemetry.dynamics.brakeBiasFront * 100).toFixed(0)}% F
            </div>
            <div>
              Brake Man/Auto: {(telemetry.dynamics.manualBrake * 100).toFixed(0)}% /{' '}
              {(telemetry.dynamics.autoBrake * 100).toFixed(0)}%
            </div>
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
  const developerMode = useSettingsStore((s) => s.developerMode);
  const syncDebugEnabled = useSessionStore((s) => s.syncDebugEnabled);
  const syncRenderMode = useSessionStore((s) => s.syncRenderMode);
  const setSyncRenderMode = useSessionStore((s) => s.setSyncRenderMode);
  useSessionStore((s) => s.telemetry);

  if (!developerMode || !syncDebugEnabled) return null;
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
