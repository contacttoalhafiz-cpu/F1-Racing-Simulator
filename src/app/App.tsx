import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { MainMenuPage } from '@/features/menu/MainMenuPage';
import { TestSessionPage } from '@/features/race/TestSessionPage';
import { SettingsPage } from '@/features/settings/SettingsPage';
import { ROUTES } from './routes';

/**
 * Root application router connecting the Main Menu, Test Session, and Settings screens.
 */
export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path={ROUTES.MENU} element={<MainMenuPage />} />
        <Route path={ROUTES.TEST_SESSION} element={<TestSessionPage />} />
        <Route path={ROUTES.SETTINGS} element={<SettingsPage />} />
        <Route path="*" element={<Navigate to={ROUTES.MENU} replace />} />
      </Routes>
    </BrowserRouter>
  );
}
