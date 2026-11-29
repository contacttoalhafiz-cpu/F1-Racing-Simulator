import { useMemo } from 'react';
import { FormulaCar } from '@/game/vehicle/FormulaCar';
import { PitLane } from './PitLane';
import { TrackBarriers } from './TrackBarriers';
import { buildTrackData } from './TrackBuilder';
import { TRACK_CONFIG } from './TrackConfig';
import { TrackEnvironment } from './TrackEnvironment';
import { TrackKerbs } from './TrackKerbs';
import { TrackSurface } from './TrackSurface';

/**
 * Complete 3D Grand Prix circuit assembly: environment, closed-loop asphalt,
 * corner kerbs, safety barriers, pit lane, and stationary AV-01 Formula car on pole.
 */
export function Track() {
  const trackData = useMemo(() => buildTrackData(TRACK_CONFIG), []);

  return (
    <group name="apex-valley-circuit">
      <TrackEnvironment />
      <TrackSurface trackData={trackData} />
      <TrackKerbs trackData={trackData} />
      <TrackBarriers trackData={trackData} />
      <PitLane trackData={trackData} />
      <FormulaCar
        position={trackData.carSpawn.position}
        rotationY={trackData.carSpawn.rotationY}
      />
    </group>
  );
}
