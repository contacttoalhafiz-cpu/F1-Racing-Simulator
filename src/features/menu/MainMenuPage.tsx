import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Clock,
  Flag,
  Play,
  RotateCcw,
  Settings,
  Terminal,
  Trophy,
  Zap,
} from 'lucide-react';
import { ROUTES } from '@/app/routes';
import { Button } from '@/components/Button';
import { GAME_CONFIG, QUALITY_PRESETS } from '@/data/gameConfig';
import { MAIN_MENU_ITEMS, type MainMenuItem } from '@/data/menuItems';
import { audioManager } from '@/game/audio/AudioManager';
import { useAudioStore } from '@/store/useAudioStore';
import { useSettingsStore } from '@/store/useSettingsStore';
import './MainMenuPage.css';

function getMenuIcon(id: MainMenuItem['id']) {
  switch (id) {
    case 'quick-race':
      return <Zap size={18} />;
    case 'free-practice':
      return <Play size={18} />;
    case 'time-trial':
      return <Clock size={18} />;
    case 'new-career':
      return <Trophy size={18} />;
    case 'continue-career':
      return <RotateCcw size={18} />;
    case 'settings':
      return <Settings size={18} />;
  }
}

/**
 * Modern motorsport-inspired Main Menu with full-screen cinematic artwork,
 * UI audio feedback, and a discreet developer info drawer.
 */
export function MainMenuPage() {
  const navigate = useNavigate();
  const graphicsQuality = useSettingsStore((state) => state.graphicsQuality);
  const cameraPreset = useSettingsStore((state) => state.cameraPreset);
  const audioStore = useAudioStore();
  const [devOpen, setDevOpen] = useState(false);

  const playMenuClick = () => {
    audioManager.applySettings({
      masterVolume: audioStore.masterVolume,
      engineVolume: audioStore.engineVolume,
      opponentEngineVolume: audioStore.opponentEngineVolume,
      transmissionVolume: audioStore.transmissionVolume,
      tyresVolume: audioStore.tyresVolume,
      windVolume: audioStore.windVolume,
      environmentVolume: audioStore.environmentVolume,
      effectsVolume: audioStore.effectsVolume,
      uiVolume: audioStore.uiVolume,
      spatialAudioEnabled: audioStore.spatialAudioEnabled,
      muted: audioStore.muted,
    });
    audioManager.playUiClick();
  };

  return (
    <main className="main-menu">
      <div className="main-menu__backdrop" aria-hidden="true" />
      <div className="main-menu__vignette" aria-hidden="true" />

      <div className="main-menu__shell">
        <header className="main-menu__hero">
          <div className="main-menu__eyebrow">
            <Flag size={13} />
            <span>{GAME_CONFIG.milestone}</span>
          </div>
          <h1 className="main-menu__title">{GAME_CONFIG.title}</h1>
          <p className="main-menu__subtitle">{GAME_CONFIG.subtitle}</p>
        </header>

        <nav className="main-menu__nav" aria-label="Main Menu">
          {MAIN_MENU_ITEMS.map((item) => (
            <div key={item.id} className="main-menu__item-wrap">
              <Button
                variant={item.variant}
                size="lg"
                fullWidth
                disabled={item.disabled}
                icon={getMenuIcon(item.id)}
                badge={item.badge}
                onClick={() => {
                  playMenuClick();
                  if (item.route) {
                    navigate(item.route);
                  }
                }}
              >
                {item.label}
              </Button>
              <span className="main-menu__item-desc">{item.description}</span>
            </div>
          ))}
        </nav>

        <footer className="main-menu__footer">
          <button
            type="button"
            className="main-menu__dev-trigger"
            onClick={() => {
              playMenuClick();
              setDevOpen((v) => !v);
            }}
          >
            <Terminal size={13} />
            <span>Build {GAME_CONFIG.version}</span>
          </button>

          {devOpen && (
            <div className="main-menu__dev-panel">
              <div>Build: {GAME_CONFIG.version}</div>
              <div>Graphics: {QUALITY_PRESETS[graphicsQuality].label}</div>
              <div>Camera: {cameraPreset.toUpperCase()}</div>
              <button
                type="button"
                className="main-menu__dev-link"
                onClick={() => {
                  playMenuClick();
                  navigate(ROUTES.TEST_SESSION);
                }}
              >
                Open Developer Test Session
              </button>
            </div>
          )}
        </footer>
      </div>
    </main>
  );
}
