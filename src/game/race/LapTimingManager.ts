import * as THREE from 'three';
import type { WheelPhysicsState } from '@/game/physics/types';
import type { BuiltTrackData } from '@/game/track/TrackBuilder';
import type {
  LapTimingTelemetry,
  SectorColor,
  SectorSplitState,
} from './types';

const MIN_VALID_LAP_TIME_SEC = 10.0;
const PROGRESS_BIN_COUNT = 64;
const PB_STORAGE_PREFIX = 'f1-sim-pb-v1';

interface StoredPersonalBest {
  bestLapTimeSec: number;
  bestSectorTimesSec: [number, number, number];
  bestProgressBinsSec: number[];
}

export class LapTimingManager {
  private readonly trackData: BuiltTrackData;
  private readonly tempVec = new THREE.Vector3();

  private vehicleId = 'av-01';
  private assistPreset = 'medium';

  private simTimeSec = 0;
  private lapNumber = 0; // 0 = pre-start / out-lap from grid, 1+ = timed laps
  private completedLaps = 0;
  private currentLapTimeSec = 0;
  private previousLapTimeSec: number | null = null;
  private bestLapTimeSec: number | null = null;
  private liveDeltaSec: number | null = null;

  private currentSector: 1 | 2 | 3 = 1;
  private sectorStartLapTimeSec = 0;
  private currentSectorTimesSec: [number | null, number | null, number | null] = [
    null,
    null,
    null,
  ];
  private currentSectorColors: [SectorColor, SectorColor, SectorColor] = [
    'none',
    'none',
    'none',
  ];
  private bestSectorTimesSec: [number | null, number | null, number | null] = [
    null,
    null,
    null,
  ];
  private overallBestSectorTimesSec: [number | null, number | null, number | null] = [
    null,
    null,
    null,
  ];

  private currentLapInvalid = false;
  private lastLapInvalid = false;
  private offTrackWarning = false;

  private prevDistance = 0;
  private hasPrevDistance = false;
  private maxLapDistanceCovered = 0;

  private currentProgressBinsSec: Array<number | null> = new Array(PROGRESS_BIN_COUNT).fill(null);
  private bestProgressBinsSec: number[] | null = null;

  constructor(trackData: BuiltTrackData, vehicleId = 'av-01', assistPreset = 'medium') {
    this.trackData = trackData;
    this.vehicleId = vehicleId;
    this.assistPreset = assistPreset;
    this.loadPersonalBest();
    this.resetSession();
  }

  public setContext(vehicleId: string, assistPreset: string): void {
    if (this.vehicleId === vehicleId && this.assistPreset === assistPreset) {
      return;
    }
    this.vehicleId = vehicleId;
    this.assistPreset = assistPreset;
    this.bestLapTimeSec = null;
    this.bestSectorTimesSec = [null, null, null];
    this.bestProgressBinsSec = null;
    this.loadPersonalBest();
  }

  public resetSession(): void {
    this.simTimeSec = 0;
    this.lapNumber = 0;
    this.completedLaps = 0;
    this.currentLapTimeSec = 0;
    this.previousLapTimeSec = null;
    this.liveDeltaSec = null;
    this.currentSector = 1;
    this.sectorStartLapTimeSec = 0;
    this.currentSectorTimesSec = [null, null, null];
    this.currentSectorColors = ['none', 'none', 'none'];
    this.currentLapInvalid = false;
    this.lastLapInvalid = false;
    this.offTrackWarning = false;
    this.hasPrevDistance = false;
    this.maxLapDistanceCovered = 0;
    this.currentProgressBinsSec = new Array(PROGRESS_BIN_COUNT).fill(null);
  }

  public step(
    dt: number,
    worldX: number,
    worldY: number,
    worldZ: number,
    velX: number,
    velZ: number,
    wheels: WheelPhysicsState[],
  ): void {
    this.simTimeSec += dt;
    if (this.lapNumber >= 1) {
      this.currentLapTimeSec += dt;
    }

    this.tempVec.set(worldX, worldY, worldZ);
    const nearest = this.trackData.getNearestCentrelinePoint(this.tempVec);
    const currDistance = nearest.distance;
    const totalLength = this.trackData.totalLength;

    if (!this.hasPrevDistance) {
      this.prevDistance = currDistance;
      this.hasPrevDistance = true;
      return;
    }

    // Track limits check: all 4 wheels off asphalt & kerb -> invalid lap
    const allWheelsOffTrack =
      wheels.length > 0 &&
      wheels.every((w) => w.surface === 'grass' || w.surface === 'gravel');
    this.offTrackWarning = allWheelsOffTrack;
    if (this.lapNumber >= 1 && allWheelsOffTrack) {
      this.currentLapInvalid = true;
    }

    // Forward velocity check along start/finish direction
    const sfDir = this.trackData.startFinishLine.direction;
    const forwardDot = velX * sfDir.x + velZ * sfDir.z;
    const movingForwardAcrossLine = forwardDot > 0.5;

    // Detect forward wrap-around across start/finish line (distance 0 / totalLength)
    const wrappedForward =
      this.prevDistance > totalLength * 0.85 && currDistance < totalLength * 0.15;

    if (this.lapNumber === 0) {
      if (wrappedForward && movingForwardAcrossLine) {
        // Standing start behind start/finish line -> begin Lap 1 at crossing
        this.startNewLap(currDistance);
      } else if (
        movingForwardAcrossLine &&
        currDistance > 0 &&
        currDistance < totalLength * 0.5 &&
        this.simTimeSec > 0.05
      ) {
        // Standing start ahead of distance 0 -> begin Lap 1 on forward launch
        this.startNewLap(currDistance);
      }
    } else if (
      wrappedForward &&
      movingForwardAcrossLine &&
      this.currentLapTimeSec >= MIN_VALID_LAP_TIME_SEC &&
      this.maxLapDistanceCovered >= totalLength * 0.65
    ) {
      // Complete timed lap
      this.completeCurrentLap(currDistance);
    }

    if (this.lapNumber >= 1) {
      // Update max forward distance covered in this lap (ignore wrap zone near 0)
      if (currDistance < totalLength * 0.92 && currDistance > this.maxLapDistanceCovered) {
        this.maxLapDistanceCovered = currDistance;
      }

      // Record progress bin for live delta
      const binIndex = Math.min(
        PROGRESS_BIN_COUNT - 1,
        Math.max(0, Math.floor((currDistance / totalLength) * PROGRESS_BIN_COUNT)),
      );
      if (this.currentProgressBinsSec[binIndex] === null) {
        this.currentProgressBinsSec[binIndex] = this.currentLapTimeSec;
      }

      // Compute live delta against personal best progress bins
      if (this.bestProgressBinsSec !== null) {
        const refTime = this.interpolateBestTime(currDistance / totalLength);
        this.liveDeltaSec = refTime !== null ? this.currentLapTimeSec - refTime : null;
      } else {
        this.liveDeltaSec = null;
      }

      // Sector split detection (S1 -> S2, S2 -> S3)
      const s1End = this.trackData.sectors[0]?.endDistance ?? totalLength / 3;
      const s2End = this.trackData.sectors[1]?.endDistance ?? (totalLength * 2) / 3;

      if (
        this.currentSector === 1 &&
        this.prevDistance <= s1End &&
        currDistance > s1End &&
        currDistance < totalLength * 0.8
      ) {
        this.recordSectorSplit(0);
        this.currentSector = 2;
      } else if (
        this.currentSector === 2 &&
        this.prevDistance <= s2End &&
        currDistance > s2End &&
        currDistance < totalLength * 0.9
      ) {
        this.recordSectorSplit(1);
        this.currentSector = 3;
      }
    }

    this.prevDistance = currDistance;
  }

  public getTelemetry(): LapTimingTelemetry {
    const sectors: [SectorSplitState, SectorSplitState, SectorSplitState] = [
      {
        sector: 1,
        timeSec: this.currentSectorTimesSec[0],
        bestTimeSec: this.bestSectorTimesSec[0],
        color: this.currentSectorColors[0],
      },
      {
        sector: 2,
        timeSec: this.currentSectorTimesSec[1],
        bestTimeSec: this.bestSectorTimesSec[1],
        color: this.currentSectorColors[1],
      },
      {
        sector: 3,
        timeSec: this.currentSectorTimesSec[2],
        bestTimeSec: this.bestSectorTimesSec[2],
        color: this.currentSectorColors[2],
      },
    ];

    return {
      simTimeSec: this.simTimeSec,
      lapNumber: this.lapNumber,
      currentLapTimeSec: this.currentLapTimeSec,
      previousLapTimeSec: this.previousLapTimeSec,
      bestLapTimeSec: this.bestLapTimeSec,
      liveDeltaSec: this.liveDeltaSec,
      currentSector: this.currentSector,
      sectors,
      currentLapInvalid: this.currentLapInvalid,
      lastLapInvalid: this.lastLapInvalid,
      offTrackWarning: this.offTrackWarning,
      completedLaps: this.completedLaps,
    };
  }

  private startNewLap(currDistance: number): void {
    this.lapNumber = 1;
    this.currentLapTimeSec = 0;
    this.currentSector = 1;
    this.sectorStartLapTimeSec = 0;
    this.currentSectorTimesSec = [null, null, null];
    this.currentSectorColors = ['none', 'none', 'none'];
    this.currentLapInvalid = false;
    this.maxLapDistanceCovered = currDistance;
    this.currentProgressBinsSec = new Array(PROGRESS_BIN_COUNT).fill(null);
    this.currentProgressBinsSec[0] = 0;
  }

  private recordSectorSplit(sectorIndex: 0 | 1 | 2): void {
    const splitTime = this.currentLapTimeSec - this.sectorStartLapTimeSec;
    this.sectorStartLapTimeSec = this.currentLapTimeSec;
    this.currentSectorTimesSec[sectorIndex] = splitTime;

    const prevBest = this.bestSectorTimesSec[sectorIndex];
    const prevOverall = this.overallBestSectorTimesSec[sectorIndex];

    let color: SectorColor = 'yellow';
    if (!this.currentLapInvalid) {
      if (prevOverall === null || splitTime <= prevOverall) {
        color = 'purple';
        this.overallBestSectorTimesSec[sectorIndex] = splitTime;
      } else if (prevBest === null || splitTime <= prevBest) {
        color = 'green';
      }
      if (prevBest === null || splitTime < prevBest) {
        this.bestSectorTimesSec[sectorIndex] = splitTime;
      }
    }

    this.currentSectorColors[sectorIndex] = color;
  }

  private completeCurrentLap(currDistance: number): void {
    this.recordSectorSplit(2);

    const finishedLapTime = this.currentLapTimeSec;
    this.previousLapTimeSec = finishedLapTime;
    this.lastLapInvalid = this.currentLapInvalid;
    this.completedLaps += 1;

    if (!this.currentLapInvalid) {
      if (this.bestLapTimeSec === null || finishedLapTime < this.bestLapTimeSec) {
        this.bestLapTimeSec = finishedLapTime;
        this.bestProgressBinsSec = this.finalizeProgressBins(
          this.currentProgressBinsSec,
          finishedLapTime,
        );
        this.savePersonalBest();
      }
    }

    this.lapNumber += 1;
    this.currentLapTimeSec = 0;
    this.currentSector = 1;
    this.sectorStartLapTimeSec = 0;
    this.currentSectorTimesSec = [null, null, null];
    this.currentSectorColors = ['none', 'none', 'none'];
    this.currentLapInvalid = false;
    this.maxLapDistanceCovered = currDistance;
    this.currentProgressBinsSec = new Array(PROGRESS_BIN_COUNT).fill(null);
    this.currentProgressBinsSec[0] = 0;
  }

  private finalizeProgressBins(
    bins: Array<number | null>,
    totalLapTime: number,
  ): number[] {
    const result = new Array<number>(PROGRESS_BIN_COUNT);
    let lastKnown = 0;
    for (let i = 0; i < PROGRESS_BIN_COUNT; i += 1) {
      const val = bins[i];
      if (val !== null) {
        lastKnown = val;
        result[i] = val;
      } else {
        result[i] = lastKnown;
      }
    }
    // Ensure monotonic non-decreasing up to totalLapTime
    for (let i = 1; i < PROGRESS_BIN_COUNT; i += 1) {
      if (result[i] < result[i - 1]) {
        result[i] = result[i - 1];
      }
    }
    result[PROGRESS_BIN_COUNT - 1] = Math.min(totalLapTime, result[PROGRESS_BIN_COUNT - 1]);
    return result;
  }

  private interpolateBestTime(progressRatio: number): number | null {
    if (!this.bestProgressBinsSec || this.bestProgressBinsSec.length === 0) {
      return null;
    }
    const clamped = Math.max(0, Math.min(0.9999, progressRatio));
    const scaled = clamped * (PROGRESS_BIN_COUNT - 1);
    const idx0 = Math.floor(scaled);
    const idx1 = Math.min(PROGRESS_BIN_COUNT - 1, idx0 + 1);
    const frac = scaled - idx0;
    return (
      this.bestProgressBinsSec[idx0] * (1 - frac) +
      this.bestProgressBinsSec[idx1] * frac
    );
  }

  private getStorageKey(): string {
    return `${PB_STORAGE_PREFIX}:${this.vehicleId}:${this.assistPreset}`;
  }

  private loadPersonalBest(): void {
    try {
      if (typeof window === 'undefined' || !window.localStorage) {
        return;
      }
      const raw = window.localStorage.getItem(this.getStorageKey());
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<StoredPersonalBest>;
      if (typeof parsed.bestLapTimeSec === 'number' && parsed.bestLapTimeSec > 0) {
        this.bestLapTimeSec = parsed.bestLapTimeSec;
      }
      if (
        Array.isArray(parsed.bestSectorTimesSec) &&
        parsed.bestSectorTimesSec.length === 3
      ) {
        this.bestSectorTimesSec = [
          parsed.bestSectorTimesSec[0] ?? null,
          parsed.bestSectorTimesSec[1] ?? null,
          parsed.bestSectorTimesSec[2] ?? null,
        ];
      }
      if (
        Array.isArray(parsed.bestProgressBinsSec) &&
        parsed.bestProgressBinsSec.length === PROGRESS_BIN_COUNT
      ) {
        this.bestProgressBinsSec = parsed.bestProgressBinsSec;
      }
    } catch {
      // Ignore storage errors in restricted environments
    }
  }

  private savePersonalBest(): void {
    try {
      if (
        typeof window === 'undefined' ||
        !window.localStorage ||
        this.bestLapTimeSec === null ||
        this.bestProgressBinsSec === null
      ) {
        return;
      }
      const payload: StoredPersonalBest = {
        bestLapTimeSec: this.bestLapTimeSec,
        bestSectorTimesSec: [
          this.bestSectorTimesSec[0] ?? 0,
          this.bestSectorTimesSec[1] ?? 0,
          this.bestSectorTimesSec[2] ?? 0,
        ],
        bestProgressBinsSec: this.bestProgressBinsSec,
      };
      window.localStorage.setItem(this.getStorageKey(), JSON.stringify(payload));
    } catch {
      // Ignore storage errors
    }
  }
}
