import * as THREE from 'three';
import type { BuiltTrackData } from '@/game/track/TrackBuilder';

export interface RaceCompetitorInput {
  id: string;
  abbr: string;
  name: string;
  number: number;
  teamColor: string;
  isPlayer: boolean;
  posX: number;
  posZ: number;
  speedMs: number;
  completedLaps: number;
  lapNumber: number;
  currentLapTimeSec: number;
  bestLapTimeSec: number | null;
}

export interface RaceStandingEntry {
  position: number;
  id: string;
  abbr: string;
  name: string;
  number: number;
  teamColor: string;
  isPlayer: boolean;
  lapNumber: number;
  completedLaps: number;
  trackDistanceM: number;
  totalProgressM: number;
  gapToLeaderSec: number;
  intervalSec: number;
  bestLapTimeSec: number | null;
}

/**
 * Shared race progress & standings tracker accounting for completed laps,
 * track progress, lapped vehicles, and time gaps.
 */
export class RacePositionTracker {
  private readonly trackData: BuiltTrackData;
  private readonly tempVec = new THREE.Vector3();

  constructor(trackData: BuiltTrackData) {
    this.trackData = trackData;
  }

  public computeStandings(competitors: RaceCompetitorInput[]): RaceStandingEntry[] {
    const totalLength = this.trackData.totalLength;
    const entries: RaceStandingEntry[] = competitors.map((c) => {
      this.tempVec.set(c.posX, 0, c.posZ);
      const nearest = this.trackData.getNearestCentrelinePoint(this.tempVec);
      // Handle standing-start grid slots slightly behind distance 0 (e.g. > 0.85 * totalLength on lap 0)
      let dist = nearest.distance;
      if (c.lapNumber === 0 && dist > totalLength * 0.75) {
        dist -= totalLength;
      }
      const totalProgressM = c.completedLaps * totalLength + dist;
      return {
        position: 1,
        id: c.id,
        abbr: c.abbr,
        name: c.name,
        number: c.number,
        teamColor: c.teamColor,
        isPlayer: c.isPlayer,
        lapNumber: c.lapNumber,
        completedLaps: c.completedLaps,
        trackDistanceM: nearest.distance,
        totalProgressM,
        gapToLeaderSec: 0,
        intervalSec: 0,
        bestLapTimeSec: c.bestLapTimeSec,
      };
    });

    entries.sort((a, b) => b.totalProgressM - a.totalProgressM);
    const leaderProgress = entries[0]?.totalProgressM ?? 0;

    for (let i = 0; i < entries.length; i++) {
      const e = entries[i];
      e.position = i + 1;
      const gapDist = Math.max(0, leaderProgress - e.totalProgressM);
      e.gapToLeaderSec = gapDist / 48.0; // Estimated time gap at ~173 km/h avg circuit speed
      if (i > 0) {
        const prevDist = Math.max(0, entries[i - 1].totalProgressM - e.totalProgressM);
        e.intervalSec = prevDist / 48.0;
      }
    }

    return entries;
  }
}

