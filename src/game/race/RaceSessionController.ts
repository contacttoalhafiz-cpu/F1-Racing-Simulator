import type { RaceStandingEntry } from './RacePositionTracker';

export type RaceSessionPhase =
  | 'LOADING'
  | 'PRE_RACE_CINEMATIC'
  | 'GRID_PRESENTATION'
  | 'PLAYER_CAMERA_TRANSITION'
  | 'START_SEQUENCE'
  | 'LIGHTS_OUT'
  | 'RACING'
  | 'PAUSED'
  | 'FINISHED'
  | 'RESULTS';

export interface RaceClassificationEntry {
  position: number;
  id: string;
  abbr: string;
  name: string;
  teamName: string;
  teamColor: string;
  isPlayer: boolean;
  completedLaps: number;
  totalRaceTimeSec: number | null;
  gapToWinnerSec: number | null;
  fastestLapSec: number | null;
  finished: boolean;
}

export interface RaceSessionSnapshot {
  phase: RaceSessionPhase;
  phaseBeforePause: RaceSessionPhase | null;
  phaseElapsedSec: number;
  litCount: number; // 0..5 red lights
  lightsOut: boolean;
  lightsOutDelaySec: number;
  raceElapsedSec: number;
  targetLaps: number;
  checkeredFlag: boolean;
  results: RaceClassificationEntry[];
}

function createSeededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s += 0x6d2b79f5;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const liveRaceLights = {
  litCount: 0,
};

/**
 * Authoritative state machine for Quick Race:
 * cinematics -> 5-red-lights standing start -> racing -> checkered flag -> results.
 */
export class RaceSessionController {
  private phase: RaceSessionPhase = 'LOADING';
  private phaseBeforePause: RaceSessionPhase | null = null;
  private phaseElapsedSec = 0;
  private litCount = 0;
  private prevLitCount = 0;
  private lightsOut = false;
  private lightsOutDelaySec: number;
  private raceElapsedSec = 0;
  private targetLaps: number;
  private cinematicEnabled: boolean;
  private checkeredFlag = false;
  private finishDelaySec = 0;
  private aiReactionDelays = new Map<string, number>();
  private finishedMap = new Map<string, { timeSec: number; laps: number }>();
  private results: RaceClassificationEntry[] = [];
  private rng: () => number;

  public onLightLit?: (count: number) => void;
  public onLightsOut?: () => void;

  constructor(
    targetLaps = 5,
    cinematicEnabled = true,
    seed = 2026,
  ) {
    this.targetLaps = targetLaps;
    this.cinematicEnabled = cinematicEnabled;
    this.rng = createSeededRng(seed);
    this.lightsOutDelaySec = 0.4 + this.rng() * 2.3; // 0.4s .. 2.7s after 5th light
    this.reset(targetLaps, cinematicEnabled, seed);
  }

  public reset(targetLaps = this.targetLaps, cinematicEnabled = this.cinematicEnabled, seed = 2026): void {
    this.targetLaps = targetLaps;
    this.cinematicEnabled = cinematicEnabled;
    this.rng = createSeededRng(seed);
    this.lightsOutDelaySec = 0.4 + this.rng() * 2.3;
    this.phase = cinematicEnabled ? 'PRE_RACE_CINEMATIC' : 'PLAYER_CAMERA_TRANSITION';
    this.phaseBeforePause = null;
    this.phaseElapsedSec = 0;
    this.litCount = 0;
    this.prevLitCount = 0;
    this.lightsOut = false;
    this.raceElapsedSec = 0;
    this.checkeredFlag = false;
    this.finishDelaySec = 0;
    this.finishedMap.clear();
    this.results = [];
    liveRaceLights.litCount = 0;
  }

  public registerAiReactions(
    drivers: Array<{ id: string; reactionSpeed: number }>,
    difficulty: number,
  ): void {
    this.aiReactionDelays.clear();
    const diffFactor = 1 - Math.max(0, Math.min(110, difficulty)) / 150;
    for (const d of drivers) {
      const base = 0.14 + (1 - d.reactionSpeed) * 0.24 + diffFactor * 0.18;
      const jitter = this.rng() * 0.14;
      this.aiReactionDelays.set(d.id, base + jitter);
    }
  }

  public getAiReactionDelay(id: string): number {
    return this.aiReactionDelays.get(id) ?? 0.28;
  }

  public isPlayerGridHoldActive(): boolean {
    return !this.lightsOut;
  }

  public isAiGridHoldActive(id: string): boolean {
    if (!this.lightsOut) return true;
    return this.raceElapsedSec < this.getAiReactionDelay(id);
  }

  public skipCinematic(): void {
    if (
      this.phase === 'PRE_RACE_CINEMATIC' ||
      this.phase === 'GRID_PRESENTATION'
    ) {
      this.phase = 'PLAYER_CAMERA_TRANSITION';
      this.phaseElapsedSec = 0;
    }
  }

  public setPaused(paused: boolean): void {
    if (paused && this.phase !== 'PAUSED' && this.phase !== 'RESULTS') {
      this.phaseBeforePause = this.phase;
      this.phase = 'PAUSED';
    } else if (!paused && this.phase === 'PAUSED' && this.phaseBeforePause) {
      this.phase = this.phaseBeforePause;
      this.phaseBeforePause = null;
    }
  }

  public step(
    rawDt: number,
    standings: RaceStandingEntry[],
    metaMap: Map<string, { teamName: string }>,
  ): RaceSessionSnapshot {
    if (this.phase === 'PAUSED' || this.phase === 'RESULTS') {
      return this.getSnapshot();
    }

    // Clamp frame delta to prevent tab-switch/hitch spikes from inflating raceElapsedSec
    const dt = Math.min(Math.max(0, rawDt), 0.05);
    this.phaseElapsedSec += dt;

    switch (this.phase) {
      case 'LOADING':
        this.phase = this.cinematicEnabled
          ? 'PRE_RACE_CINEMATIC'
          : 'PLAYER_CAMERA_TRANSITION';
        this.phaseElapsedSec = 0;
        break;

      case 'PRE_RACE_CINEMATIC':
        if (this.phaseElapsedSec >= 4.0) {
          this.phase = 'GRID_PRESENTATION';
          this.phaseElapsedSec = 0;
        }
        break;

      case 'GRID_PRESENTATION':
        if (this.phaseElapsedSec >= 3.0) {
          this.phase = 'PLAYER_CAMERA_TRANSITION';
          this.phaseElapsedSec = 0;
        }
        break;

      case 'PLAYER_CAMERA_TRANSITION':
        if (this.phaseElapsedSec >= 1.1) {
          this.phase = 'START_SEQUENCE';
          this.phaseElapsedSec = 0;
          this.litCount = 0;
          this.prevLitCount = 0;
        }
        break;

      case 'START_SEQUENCE': {
        const nextLit = Math.min(5, Math.floor(this.phaseElapsedSec / 0.95) + 1);
        if (nextLit > this.prevLitCount) {
          this.litCount = nextLit;
          this.prevLitCount = nextLit;
          liveRaceLights.litCount = nextLit;
          this.onLightLit?.(nextLit);
        }
        if (this.phaseElapsedSec >= 5 * 0.95 + this.lightsOutDelaySec) {
          this.litCount = 0;
          liveRaceLights.litCount = 0;
          this.lightsOut = true;
          this.raceElapsedSec = 0;
          this.phase = 'LIGHTS_OUT';
          this.phaseElapsedSec = 0;
          this.onLightsOut?.();
        }
        break;
      }

      case 'LIGHTS_OUT':
        this.raceElapsedSec += dt;
        if (this.phaseElapsedSec >= 1.2) {
          this.phase = 'RACING';
          this.phaseElapsedSec = 0;
        }
        break;

      case 'RACING':
        this.raceElapsedSec += dt;
        this.checkRaceCompletion(standings, metaMap);
        break;

      case 'FINISHED':
        this.raceElapsedSec += dt;
        this.finishDelaySec += dt;
        this.checkRaceCompletion(standings, metaMap);
        if (this.finishDelaySec >= 2.6) {
          this.finalizeResults(standings, metaMap);
          this.phase = 'RESULTS';
          this.phaseElapsedSec = 0;
        }
        break;
    }

    return this.getSnapshot();
  }

  private checkRaceCompletion(
    standings: RaceStandingEntry[],
    metaMap: Map<string, { teamName: string }>,
  ): void {
    for (const s of standings) {
      if (s.completedLaps >= this.targetLaps && !this.finishedMap.has(s.id)) {
        this.finishedMap.set(s.id, {
          timeSec: this.raceElapsedSec,
          laps: s.completedLaps,
        });
        if (!this.checkeredFlag) {
          this.checkeredFlag = true;
          this.phase = 'FINISHED';
          this.finishDelaySec = 0;
        }
      }
    }
    if (this.checkeredFlag && this.finishedMap.has('player') && this.finishDelaySec > 1.8) {
      this.finalizeResults(standings, metaMap);
      this.phase = 'RESULTS';
    }
  }

  private finalizeResults(
    standings: RaceStandingEntry[],
    metaMap: Map<string, { teamName: string }>,
  ): void {
    const winnerTime =
      this.finishedMap.get(standings[0]?.id ?? '')?.timeSec ?? this.raceElapsedSec;

    this.results = standings.map((s) => {
      const fin = this.finishedMap.get(s.id);
      const totalTime = fin
        ? fin.timeSec
        : this.raceElapsedSec + s.gapToLeaderSec;
      return {
        position: s.position,
        id: s.id,
        abbr: s.abbr,
        name: s.name,
        teamName: s.isPlayer ? 'Apex Works Racing' : (metaMap.get(s.id)?.teamName ?? 'Privateer GP'),
        teamColor: s.teamColor,
        isPlayer: s.isPlayer,
        completedLaps: Math.min(this.targetLaps, s.completedLaps),
        totalRaceTimeSec: fin ? fin.timeSec : totalTime,
        gapToWinnerSec: s.position === 1 ? 0 : Math.max(0, totalTime - winnerTime),
        fastestLapSec: s.bestLapTimeSec,
        finished: Boolean(fin),
      };
    });
  }

  public getSnapshot(): RaceSessionSnapshot {
    return {
      phase: this.phase,
      phaseBeforePause: this.phaseBeforePause,
      phaseElapsedSec: this.phaseElapsedSec,
      litCount: this.litCount,
      lightsOut: this.lightsOut,
      lightsOutDelaySec: this.lightsOutDelaySec,
      raceElapsedSec: this.raceElapsedSec,
      targetLaps: this.targetLaps,
      checkeredFlag: this.checkeredFlag,
      results: this.results,
    };
  }
}

