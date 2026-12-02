import type { TrackConfigData } from './types';

/**
 * Centralized real-world scale configuration for "Apex Valley Circuit".
 * Scale: 1 Three.js world unit = 1 metre.
 * Main straight runs along Z = +318 heading in the +X direction.
 */
export const TRACK_CONFIG: TrackConfigData = {
  metadata: {
    id: 'apex-valley-gp',
    name: 'Apex Valley Circuit',
    country: 'Fictional GP',
    lengthMeters: 4000, // Authoritative length is computed dynamically in TrackBuilder
    sectorCount: 3,
  },
  trackWidth: 12,
  mainStraightWidth: 15,
  samplingResolution: 720,
  kerbWidth: 1.0,
  kerbLengthStep: 2.4,
  barrierOffset: 9.5,
  barrierHeight: 1.2,
  startFinishT: 0.032,
  gridSlots: 20,
  controlPoints: [
    // Main straight (heading +X along Z = +318, ~920m long)
    [-378, 0, 318],
    [0, 0, 318],
    [390, 0, 318],

    // Turn 1-2-3: Fast S-Section 1 (East complex)
    [585, 0, 278],
    [672, 0, 130],
    [548, 0, -22],
    [655, 0, -195],
    [525, 0, -360],

    // Turn 4-5-6: Medium-speed S-Section 2 (North complex)
    [295, 0, -420],
    [70, 0, -336],
    [-154, 0, -420],

    // Turn 7: Tight Hairpin (West end)
    [-408, 0, -378],
    [-630, 0, -278],
    [-666, 0, -130],
    [-525, 0, -50],

    // Turn 8-9: Final medium-speed sweepers back to main straight
    [-384, 0, 62],
    [-548, 0, 188],
    [-508, 0, 298],
  ],
  kerbZones: [
    { id: 's1-entry', startT: 0.125, endT: 0.215, side: 'both' },
    { id: 's1-exit', startT: 0.235, endT: 0.345, side: 'both' },
    { id: 's2-esses', startT: 0.425, endT: 0.565, side: 'both' },
    { id: 'hairpin', startT: 0.635, endT: 0.775, side: 'both' },
    { id: 'final-sweep', startT: 0.835, endT: 0.94, side: 'both' },
  ],
  gravelTraps: [
    { id: 'gravel-t1', position: [725, 0.02, 170], size: [65, 130], rotationY: -0.35 },
    { id: 'gravel-t3', position: [608, 0.02, -418], size: [95, 65], rotationY: 0.4 },
    { id: 'gravel-hairpin', position: [-738, 0.02, -206], size: [75, 145], rotationY: 0.15 },
    { id: 'gravel-final', position: [-620, 0.02, 236], size: [70, 100], rotationY: -0.45 },
  ],
  brakingBoards: [
    { id: 'brake-t1', distanceBeforeCornerT: 0.11, side: -1, markers: ['150', '100', '50'] },
    { id: 'brake-hairpin', distanceBeforeCornerT: 0.62, side: 1, markers: ['150', '100', '50'] },
  ],
  grandstands: [
    { id: 'gs-main-1', position: [-100, 0, 378], rotationY: Math.PI, length: 165, rows: 10 },
    { id: 'gs-main-2', position: [142, 0, 378], rotationY: Math.PI, length: 140, rows: 10 },
    { id: 'gs-hairpin', position: [-772, 0, -200], rotationY: Math.PI / 2, length: 130, rows: 8 },
    { id: 'gs-east', position: [760, 0, 60], rotationY: -Math.PI / 2, length: 120, rows: 8 },
  ],
  adBoards: [
    { id: 'ad-1', position: [-165, 0, 344], rotationY: 0, width: 34, brand: 'APEX MOTORSPORT', accentColor: '#e10600' },
    { id: 'ad-2', position: [165, 0, 344], rotationY: 0, width: 34, brand: 'VELOCE TYRES', accentColor: '#f59e0b' },
    { id: 'ad-3', position: [0, 0, -465], rotationY: 0, width: 38, brand: 'KINETIC AERO', accentColor: '#38bdf8' },
    { id: 'ad-4', position: [-715, 0, -130], rotationY: Math.PI / 2, width: 34, brand: 'CHRONO TIMING', accentColor: '#10b981' },
  ],
  pitLane: {
    offsetFromMainStraight: 32,
    width: 8,
    entryX: -350,
    exitX: 350,
    mainStraightZ: 318,
    buildingZ: 254,
    controlPoints: [
      [-365, 0, 314],
      [-310, 0, 298],
      [-250, 0, 286],
      [-130, 0, 286],
      [0, 0, 286],
      [130, 0, 286],
      [250, 0, 286],
      [310, 0, 298],
      [365, 0, 314],
    ],
  },
};
