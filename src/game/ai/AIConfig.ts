export type AIDifficultyCategory =
  | 'Beginner'
  | 'Easy'
  | 'Medium'
  | 'Hard'
  | 'Expert'
  | 'Ultimate';

export type AIPersonalityType =
  | 'aggressive'
  | 'balanced'
  | 'cautious'
  | 'defensive'
  | 'consistent'
  | 'opportunistic';

export interface AIDifficultyScaling {
  difficulty: number;
  category: AIDifficultyCategory;
  speedFactor: number;
  brakingPrecision: number;
  reactionTimeSec: number;
  lineAccuracy: number;
  consistency: number;
  overtakingDesire: number;
  defensiveAwareness: number;
  mistakeRate: number;
  recoverySpeed: number;
}

export interface AIDriverProfile {
  id: string;
  abbr: string;
  name: string;
  number: number;
  teamName: string;
  primaryColor: string;
  accentColor: string;
  personality: AIPersonalityType;
  skill: number; // 0.85 .. 1.04
  aggression: number; // 0 .. 1
  consistency: number; // 0 .. 1
  racecraft: number; // 0 .. 1
  defensiveAbility: number; // 0 .. 1
  overtakingAbility: number; // 0 .. 1
  brakingConfidence: number; // 0 .. 1
  reactionSpeed: number; // 0 .. 1
  riskTolerance: number; // 0 .. 1
}

export function getDifficultyCategory(difficulty: number): AIDifficultyCategory {
  if (difficulty <= 29) return 'Beginner';
  if (difficulty <= 49) return 'Easy';
  if (difficulty <= 69) return 'Medium';
  if (difficulty <= 89) return 'Hard';
  if (difficulty <= 100) return 'Expert';
  return 'Ultimate';
}

export function resolveDifficultyScaling(difficulty: number): AIDifficultyScaling {
  const d = Math.max(0, Math.min(110, difficulty));
  const norm = d / 110;
  return {
    difficulty: d,
    category: getDifficultyCategory(d),
    // Scales from 0.72 (Beginner) up to 1.02 (Ultimate) within physical tyre limits
    speedFactor: 0.72 + norm * 0.3,
    brakingPrecision: 0.48 + norm * 0.52,
    reactionTimeSec: 0.36 - norm * 0.28,
    lineAccuracy: 0.52 + norm * 0.48,
    consistency: 0.55 + norm * 0.44,
    overtakingDesire: 0.25 + norm * 0.7,
    defensiveAwareness: 0.2 + norm * 0.75,
    mistakeRate: Math.max(0.02, 0.34 - norm * 0.31),
    recoverySpeed: 0.55 + norm * 0.45,
  };
}

export const AI_DRIVER_ROSTER: AIDriverProfile[] = [
  {
    id: 'ai-01',
    abbr: 'VER',
    name: 'Lukas Vance',
    number: 3,
    teamName: 'Apex Red Racing',
    primaryColor: '#1e3a8a',
    accentColor: '#ef4444',
    personality: 'aggressive',
    skill: 1.02,
    aggression: 0.88,
    consistency: 0.94,
    racecraft: 0.95,
    defensiveAbility: 0.9,
    overtakingAbility: 0.95,
    brakingConfidence: 0.96,
    reactionSpeed: 0.94,
    riskTolerance: 0.82,
  },
  {
    id: 'ai-02',
    abbr: 'NOR',
    name: 'Callum Mercer',
    number: 4,
    teamName: 'Papaya Works GP',
    primaryColor: '#ea580c',
    accentColor: '#0f172a',
    personality: 'consistent',
    skill: 1.01,
    aggression: 0.72,
    consistency: 0.95,
    racecraft: 0.92,
    defensiveAbility: 0.84,
    overtakingAbility: 0.88,
    brakingConfidence: 0.93,
    reactionSpeed: 0.92,
    riskTolerance: 0.65,
  },
  {
    id: 'ai-03',
    abbr: 'LEC',
    name: 'Matteo Bellini',
    number: 16,
    teamName: 'Scuderia Corsa',
    primaryColor: '#dc2626',
    accentColor: '#facc15',
    personality: 'opportunistic',
    skill: 1.0,
    aggression: 0.8,
    consistency: 0.88,
    racecraft: 0.91,
    defensiveAbility: 0.86,
    overtakingAbility: 0.9,
    brakingConfidence: 0.92,
    reactionSpeed: 0.9,
    riskTolerance: 0.76,
  },
  {
    id: 'ai-04',
    abbr: 'HAM',
    name: 'Julian Sterling',
    number: 44,
    teamName: 'Scuderia Corsa',
    primaryColor: '#dc2626',
    accentColor: '#ffffff',
    personality: 'consistent',
    skill: 0.99,
    aggression: 0.74,
    consistency: 0.96,
    racecraft: 0.96,
    defensiveAbility: 0.92,
    overtakingAbility: 0.92,
    brakingConfidence: 0.94,
    reactionSpeed: 0.91,
    riskTolerance: 0.62,
  },
  {
    id: 'ai-05',
    abbr: 'PIA',
    name: 'Ethan Brooks',
    number: 81,
    teamName: 'Papaya Works GP',
    primaryColor: '#ea580c',
    accentColor: '#38bdf8',
    personality: 'balanced',
    skill: 0.98,
    aggression: 0.68,
    consistency: 0.92,
    racecraft: 0.89,
    defensiveAbility: 0.85,
    overtakingAbility: 0.86,
    brakingConfidence: 0.9,
    reactionSpeed: 0.89,
    riskTolerance: 0.58,
  },
  {
    id: 'ai-06',
    abbr: 'RUS',
    name: 'Oliver Grant',
    number: 63,
    teamName: 'Silver Arrow F1',
    primaryColor: '#64748b',
    accentColor: '#14b8a6',
    personality: 'defensive',
    skill: 0.97,
    aggression: 0.65,
    consistency: 0.91,
    racecraft: 0.88,
    defensiveAbility: 0.91,
    overtakingAbility: 0.82,
    brakingConfidence: 0.89,
    reactionSpeed: 0.88,
    riskTolerance: 0.55,
  },
  {
    id: 'ai-07',
    abbr: 'ANT',
    name: 'Marco Rossi',
    number: 12,
    teamName: 'Silver Arrow F1',
    primaryColor: '#64748b',
    accentColor: '#22d3ee',
    personality: 'opportunistic',
    skill: 0.95,
    aggression: 0.78,
    consistency: 0.84,
    racecraft: 0.85,
    defensiveAbility: 0.78,
    overtakingAbility: 0.86,
    brakingConfidence: 0.88,
    reactionSpeed: 0.9,
    riskTolerance: 0.74,
  },
  {
    id: 'ai-08',
    abbr: 'ALO',
    name: 'Carlos Navarro',
    number: 14,
    teamName: 'Emerald Aston GP',
    primaryColor: '#065f46',
    accentColor: '#a3e635',
    personality: 'defensive',
    skill: 0.96,
    aggression: 0.76,
    consistency: 0.93,
    racecraft: 0.96,
    defensiveAbility: 0.97,
    overtakingAbility: 0.87,
    brakingConfidence: 0.91,
    reactionSpeed: 0.89,
    riskTolerance: 0.64,
  },
  {
    id: 'ai-09',
    abbr: 'SAI',
    name: 'Diego Alvarez',
    number: 55,
    teamName: 'Grove Blue Williams',
    primaryColor: '#1d4ed8',
    accentColor: '#f59e0b',
    personality: 'consistent',
    skill: 0.95,
    aggression: 0.66,
    consistency: 0.91,
    racecraft: 0.88,
    defensiveAbility: 0.84,
    overtakingAbility: 0.83,
    brakingConfidence: 0.88,
    reactionSpeed: 0.86,
    riskTolerance: 0.54,
  },
  {
    id: 'ai-10',
    abbr: 'ALB',
    name: 'Liam Carter',
    number: 23,
    teamName: 'Grove Blue Williams',
    primaryColor: '#1d4ed8',
    accentColor: '#38bdf8',
    personality: 'balanced',
    skill: 0.93,
    aggression: 0.62,
    consistency: 0.88,
    racecraft: 0.84,
    defensiveAbility: 0.82,
    overtakingAbility: 0.8,
    brakingConfidence: 0.86,
    reactionSpeed: 0.84,
    riskTolerance: 0.52,
  },
  {
    id: 'ai-11',
    abbr: 'GAS',
    name: 'Pierre Laurent',
    number: 10,
    teamName: 'Azur Alpine Racing',
    primaryColor: '#0284c7',
    accentColor: '#ec4899',
    personality: 'aggressive',
    skill: 0.92,
    aggression: 0.76,
    consistency: 0.85,
    racecraft: 0.83,
    defensiveAbility: 0.8,
    overtakingAbility: 0.84,
    brakingConfidence: 0.85,
    reactionSpeed: 0.85,
    riskTolerance: 0.68,
  },
  {
    id: 'ai-12',
    abbr: 'TSU',
    name: 'Kenji Sato',
    number: 22,
    teamName: 'Toro Blanco GP',
    primaryColor: '#f8fafc',
    accentColor: '#2563eb',
    personality: 'aggressive',
    skill: 0.92,
    aggression: 0.82,
    consistency: 0.82,
    racecraft: 0.82,
    defensiveAbility: 0.78,
    overtakingAbility: 0.85,
    brakingConfidence: 0.87,
    reactionSpeed: 0.87,
    riskTolerance: 0.75,
  },
  {
    id: 'ai-13',
    abbr: 'HAD',
    name: 'Noah Lindqvist',
    number: 6,
    teamName: 'Apex Red Racing',
    primaryColor: '#1e3a8a',
    accentColor: '#f97316',
    personality: 'opportunistic',
    skill: 0.91,
    aggression: 0.74,
    consistency: 0.83,
    racecraft: 0.81,
    defensiveAbility: 0.76,
    overtakingAbility: 0.82,
    brakingConfidence: 0.85,
    reactionSpeed: 0.86,
    riskTolerance: 0.7,
  },
  {
    id: 'ai-14',
    abbr: 'STR',
    name: 'Blake Bennett',
    number: 18,
    teamName: 'Emerald Aston GP',
    primaryColor: '#065f46',
    accentColor: '#facc15',
    personality: 'cautious',
    skill: 0.89,
    aggression: 0.52,
    consistency: 0.82,
    racecraft: 0.77,
    defensiveAbility: 0.79,
    overtakingAbility: 0.72,
    brakingConfidence: 0.81,
    reactionSpeed: 0.8,
    riskTolerance: 0.42,
  },
  {
    id: 'ai-15',
    abbr: 'OCO',
    name: 'Henri Moreau',
    number: 31,
    teamName: 'Haas Crimson F1',
    primaryColor: '#334155',
    accentColor: '#ef4444',
    personality: 'defensive',
    skill: 0.91,
    aggression: 0.7,
    consistency: 0.86,
    racecraft: 0.83,
    defensiveAbility: 0.88,
    overtakingAbility: 0.78,
    brakingConfidence: 0.84,
    reactionSpeed: 0.83,
    riskTolerance: 0.56,
  },
  {
    id: 'ai-16',
    abbr: 'BEA',
    name: 'Toby Hayes',
    number: 87,
    teamName: 'Haas Crimson F1',
    primaryColor: '#334155',
    accentColor: '#f8fafc',
    personality: 'opportunistic',
    skill: 0.9,
    aggression: 0.73,
    consistency: 0.81,
    racecraft: 0.8,
    defensiveAbility: 0.75,
    overtakingAbility: 0.81,
    brakingConfidence: 0.83,
    reactionSpeed: 0.85,
    riskTolerance: 0.66,
  },
  {
    id: 'ai-17',
    abbr: 'HUL',
    name: 'Stefan Weber',
    number: 27,
    teamName: 'Kick Neon Racing',
    primaryColor: '#18181b',
    accentColor: '#22c55e',
    personality: 'consistent',
    skill: 0.91,
    aggression: 0.58,
    consistency: 0.9,
    racecraft: 0.85,
    defensiveAbility: 0.84,
    overtakingAbility: 0.79,
    brakingConfidence: 0.86,
    reactionSpeed: 0.83,
    riskTolerance: 0.48,
  },
  {
    id: 'ai-18',
    abbr: 'BOR',
    name: 'Gabriel Silva',
    number: 5,
    teamName: 'Kick Neon Racing',
    primaryColor: '#18181b',
    accentColor: '#84cc16',
    personality: 'cautious',
    skill: 0.88,
    aggression: 0.55,
    consistency: 0.82,
    racecraft: 0.78,
    defensiveAbility: 0.76,
    overtakingAbility: 0.75,
    brakingConfidence: 0.81,
    reactionSpeed: 0.82,
    riskTolerance: 0.46,
  },
  {
    id: 'ai-19',
    abbr: 'LAW',
    name: 'Kieran Reid',
    number: 30,
    teamName: 'Toro Blanco GP',
    primaryColor: '#f8fafc',
    accentColor: '#ef4444',
    personality: 'balanced',
    skill: 0.9,
    aggression: 0.69,
    consistency: 0.84,
    racecraft: 0.82,
    defensiveAbility: 0.8,
    overtakingAbility: 0.8,
    brakingConfidence: 0.84,
    reactionSpeed: 0.84,
    riskTolerance: 0.6,
  },
];

