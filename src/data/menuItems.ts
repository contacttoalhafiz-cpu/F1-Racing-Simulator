import { ROUTES } from '@/app/routes';

export interface MainMenuItem {
  id: 'new-career' | 'continue-career' | 'quick-test' | 'settings';
  label: string;
  description: string;
  route?: string;
  disabled: boolean;
  badge?: string;
  variant: 'primary' | 'secondary' | 'ghost';
}

export const MAIN_MENU_ITEMS: MainMenuItem[] = [
  {
    id: 'new-career',
    label: 'New Career',
    description: 'Create a driver profile and enter your rookie Formula season.',
    disabled: true,
    badge: 'Milestone 2',
    variant: 'secondary',
  },
  {
    id: 'continue-career',
    label: 'Continue Career',
    description: 'Resume your active championship campaign.',
    disabled: true,
    badge: 'No Save',
    variant: 'secondary',
  },
  {
    id: 'quick-test',
    label: 'Quick Test',
    description: 'Launch the 3D test bay to inspect the engine, lighting, and chassis.',
    route: ROUTES.TEST_SESSION,
    disabled: false,
    badge: 'Available',
    variant: 'primary',
  },
  {
    id: 'settings',
    label: 'Settings',
    description: 'Configure graphics quality, shadows, camera preset, and cockpit FOV.',
    route: ROUTES.SETTINGS,
    disabled: false,
    variant: 'ghost',
  },
];
