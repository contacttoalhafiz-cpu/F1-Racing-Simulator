export type AIBehaviourState =
  | 'racing'
  | 'following'
  | 'overtaking'
  | 'defending'
  | 'avoiding'
  | 'recovering';

export interface AIDebugTelemetry {
  driverId: string;
  abbr: string;
  behaviour: AIBehaviourState;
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

