export type SectorColor = 'purple' | 'green' | 'yellow' | 'none';

export interface SectorSplitState {
  sector: 1 | 2 | 3;
  timeSec: number | null;
  bestTimeSec: number | null;
  color: SectorColor;
}

export interface LapTimingTelemetry {
  simTimeSec: number;
  lapNumber: number;
  currentLapTimeSec: number;
  previousLapTimeSec: number | null;
  bestLapTimeSec: number | null;
  liveDeltaSec: number | null;
  currentSector: 1 | 2 | 3;
  sectors: [SectorSplitState, SectorSplitState, SectorSplitState];
  currentLapInvalid: boolean;
  lastLapInvalid: boolean;
  offTrackWarning: boolean;
  completedLaps: number;
}
