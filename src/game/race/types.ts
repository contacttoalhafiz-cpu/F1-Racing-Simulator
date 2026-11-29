/**
 * Race domain contracts for future session lifecycle and race weekend management.
 */
export type SessionType = 'test-bay' | 'practice' | 'qualifying' | 'race';

export interface RaceSessionDescriptor {
  type: SessionType;
  trackId: string;
  totalLaps: number | null;
}
