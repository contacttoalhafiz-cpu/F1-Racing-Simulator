export type AIBehaviourState =
  | 'racing'
  | 'following'
  | 'overtaking'
  | 'defending'
  | 'avoiding'
  | 'recovering';

export type AIRaceStartState =
  | 'GRID_HOLD'
  | 'WAITING_FOR_REACTION'
  | 'LAUNCH'
  | 'GRID_LANE_FOLLOW'
  | 'START_TRAFFIC'
  | 'NORMAL_RACING'
  | 'RECOVERY';

export interface AIDebugTelemetry {
  driverId: string;
  abbr: string;
  behaviour: AIBehaviourState;
  raceStartState: AIRaceStartState;
  gridHold: boolean;
  gear: number;
  signedLongVelMs: number;
  reverseInput: number;
  headingErrorRad: number;
  trackProgressM: number;
  targetSpeedKmh: number;
  actualSpeedKmh: number;
  steerInput: number;
  throttleInput: number;
  brakeInput: number;
  racingLineDeviationM: number;
  targetLateralOffsetM: number;
  nearbyVehicleId: string | null;
  nearbyDistanceM: number | null;
  overtakingState: 'none' | 'evaluating' | 'passing-left' | 'passing-right' | 'aborting';
  defensiveState: 'none' | 'covering-inside' | 'holding-line';
  collisionRisk: number;
  recoveryActive: boolean;
  targetWorldPoint: [number, number, number];
}

