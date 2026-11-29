import { useNavigate } from 'react-router-dom';
import { Flag, Gauge, Play, RotateCcw, Settings, Trophy } from 'lucide-react';
import { Button } from '@/components/Button';
import { Panel } from '@/components/Panel';
import { GAME_CONFIG, QUALITY_PRESETS } from '@/data/gameConfig';
import { MAIN_MENU_ITEMS, type MainMenuItem } from '@/data/menuItems';
import { useSettingsStore } from '@/store/useSettingsStore';
import './MainMenuPage.css';

function getMenuIcon(id: MainMenuItem['id']) {
  switch (id) {
    case 'new-career':
      return <Trophy size={18} />;
    case 'continue-career':
      return <RotateCcw size={18} />;
    case 'quick-test':
      return <Play size={18} />;
    case 'settings':
      return <Settings size={18} />;
  }
}

/**
 * Motorsport-inspired main menu screen.
 */
export function MainMenuPage() {
  const navigate = useNavigate();
  const graphicsQuality = useSettingsStore((state) => state.graphicsQuality);
  const cameraPreset = useSettingsStore((state) => state.cameraPreset);

  return (
    <main className="main-menu">
      <div className="main-menu__backdrop" aria-hidden="true" />

      <div className="main-menu__shell">
        <header className="main-menu__hero">
          <div className="main-menu__eyebrow">
            <Flag size={14} />
            <span>{GAME_CONFIG.milestone}</span>
          </div>
          <h1 className="main-menu__title">{GAME_CONFIG.title}</h1>
          <p className="main-menu__subtitle">{GAME_CONFIG.subtitle}</p>
        </header>

        <div className="main-menu__grid">
          <Panel
            title="Session Select"
            subtitle="Choose a mode to launch or configure simulator parameters"
            className="main-menu__nav-panel"
          >
            <nav className="main-menu__actions" aria-label="Main Menu">
              {MAIN_MENU_ITEMS.map((item) => (
                <div key={item.id} className="main-menu__action-row">
                  <Button
                    variant={item.variant}
                    size="lg"
                    fullWidth
                    disabled={item.disabled}
                    icon={getMenuIcon(item.id)}
                    badge={item.badge}
                    onClick={() => {
                      if (item.route) {
                        navigate(item.route);
                      }
                    }}
                  >
                    {item.label}
                  </Button>
                  <p className="main-menu__action-desc">{item.description}</p>
                </div>
              ))}
            </nav>
          </Panel>

          <Panel
            title="System Telemetry"
            subtitle="Active simulator configuration"
            className="main-menu__status-panel"
          >
            <div className="main-menu__telemetry-list">
              <div className="main-menu__telemetry-item">
                <span className="main-menu__telemetry-label">Build</span>
                <span className="main-menu__telemetry-value">{GAME_CONFIG.version}</span>
              </div>
              <div className="main-menu__telemetry-item">
                <span className="main-menu__telemetry-label">Graphics Preset</span>
                <span className="main-menu__telemetry-value">
                  {QUALITY_PRESETS[graphicsQuality].label}
                </span>
              </div>
              <div className="main-menu__telemetry-item">
                <span className="main-menu__telemetry-label">Camera Mount</span>
                <span className="main-menu__telemetry-value">{cameraPreset.toUpperCase()}</span>
              </div>
              <div className="main-menu__telemetry-item">
                <span className="main-menu__telemetry-label">3D Engine</span>
                <span className="main-menu__telemetry-value main-menu__telemetry-value--ok">
                  <Gauge size={14} /> R3F / WebGL Ready
                </span>
              </div>
            </div>
          </Panel>
        </div>
      </div>
    </main>
  );
}
