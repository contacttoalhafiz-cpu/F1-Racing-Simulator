import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { MainMenuPage } from '@/features/menu/MainMenuPage';
import { QuickRacePage } from '@/features/race/QuickRacePage';
import { QuickRaceSetupPage } from '@/features/race/QuickRaceSetupPage';
import { TestSessionPage } from '@/features/race/TestSessionPage';
import { SettingsPage } from '@/features/settings/SettingsPage';
import { ROUTES } from './routes';

/**
 * Root application router connecting Main Menu, Quick Race, Free Practice, and Settings.
 */
export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path={ROUTES.MENU} element={<MainMenuPage />} />
        <Route path={ROUTES.QUICK_RACE_SETUP} element={<QuickRaceSetupPage />} />
        <Route path={ROUTES.QUICK_RACE_SESSION} element={<QuickRacePage />} />
        <Route path={ROUTES.TEST_SESSION} element={<TestSessionPage />} />
        <Route path={ROUTES.SETTINGS} element={<SettingsPage />} />
        <Route path="*" element={<Navigate to={ROUTES.MENU} replace />} />
      </Routes>
    </BrowserRouter>
  );
}
