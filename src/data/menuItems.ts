import { ROUTES } from '@/app/routes';

export interface MainMenuItem {
  id:
    | 'quick-race'
    | 'free-practice'
    | 'time-trial'
    | 'new-career'
    | 'continue-career'
    | 'settings';
  label: string;
  description: string;
  route?: string;
  disabled: boolean;
  badge?: string;
  variant: 'primary' | 'secondary' | 'ghost';
}

export const MAIN_MENU_ITEMS: MainMenuItem[] = [
  {
    id: 'quick-race',
    label: 'Quick Race',
    description: 'Configure grid, AI difficulty and race a full standing-start Grand Prix.',
    route: ROUTES.QUICK_RACE_SETUP,
    disabled: false,
    badge: 'Race',
    variant: 'primary',
  },
  {
    id: 'free-practice',
    label: 'Free Practice',
    description: 'Open circuit track session for setup testing, lap timing and solo driving.',
    route: ROUTES.TEST_SESSION,
    disabled: false,
    variant: 'secondary',
  },
  {
    id: 'time-trial',
    label: 'Time Trial',
    description: 'Hotlap leaderboard challenge with ghost telemetry.',
    disabled: true,
    badge: 'Coming Soon',
    variant: 'ghost',
  },
  {
    id: 'new-career',
    label: 'New Career',
    description: 'Create a driver profile and enter your rookie Formula season.',
    disabled: true,
    badge: 'Coming Soon',
    variant: 'ghost',
  },
  {
    id: 'continue-career',
    label: 'Continue Career',
    description: 'Resume your active championship campaign.',
    disabled: true,
    badge: 'Coming Soon',
    variant: 'ghost',
  },
  {
    id: 'settings',
    label: 'Settings',
    description: 'Graphics, audio buses, driving assists, mirrors and controls.',
    route: ROUTES.SETTINGS,
    disabled: false,
    variant: 'ghost',
  },
];
