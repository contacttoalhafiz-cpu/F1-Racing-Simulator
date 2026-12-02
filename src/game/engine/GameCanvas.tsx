import { Component, memo, type ReactNode, useEffect, useRef } from 'react';
import { Canvas } from '@react-three/fiber';
import { GAME_CONFIG, QUALITY_PRESETS } from '@/data/gameConfig';
import { useSessionStore } from '@/store/useSessionStore';
import { useSettingsStore } from '@/store/useSettingsStore';
import { Track } from '@/game/track/Track';
import { CameraRig } from './CameraRig';
import { SceneLighting } from './SceneLighting';
import './GameCanvas.css';

interface ErrorBoundaryProps {
  onError: (message: string) => void;
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

class CanvasErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, message: error.message || 'WebGL initialization failed.' };
  }

  componentDidCatch(error: Error) {
    this.props.onError(error.message || 'WebGL initialization failed.');
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="game-canvas__fallback">
          <h3>3D Renderer Unavailable</h3>
          <p>{this.state.message}</p>
        </div>
      );
    }
    return this.props.children;
  }
}

export interface GameCanvasProps {
  sessionMode?: 'free-practice' | 'quick-race';
  children?: ReactNode;
}

/**
 * Reusable React Three Fiber canvas wrapper with responsive resizing,
 * configurable DPR/quality, WebGL context loss handling, and clean unmount.
 */
export const GameCanvas = memo(function GameCanvas({
  sessionMode = 'free-practice',
  children,
}: GameCanvasProps) {
  const graphicsQuality = useSettingsStore((state) => state.graphicsQuality);
  const shadowsEnabled = useSettingsStore((state) => state.shadowsEnabled);
  const cockpitFov = useSettingsStore((state) => state.cockpitFov);
  const setEngineStatus = useSessionStore((state) => state.setEngineStatus);
  const resetSession = useSessionStore((state) => state.resetSession);

  const preset = QUALITY_PRESETS[graphicsQuality];
  const cleanupListenersRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    setEngineStatus('initializing');
    return () => {
      cleanupListenersRef.current?.();
      cleanupListenersRef.current = null;
      resetSession();
    };
  }, [setEngineStatus, resetSession]);

  return (
    <div className="game-canvas">
      <CanvasErrorBoundary onError={(msg) => setEngineStatus('error', msg)}>
        <Canvas
          key={`${graphicsQuality}-${shadowsEnabled}`}
          shadows={shadowsEnabled}
          dpr={preset.dpr}
          camera={{
            fov: cockpitFov,
            near: GAME_CONFIG.cameraNear,
            far: GAME_CONFIG.cameraFar,
            position: GAME_CONFIG.cameraMounts.overview.position,
          }}
          gl={{
            antialias: preset.antialias,
            powerPreference: 'high-performance',
          }}
          onCreated={({ gl }) => {
            const canvas = gl.domElement;

            const handleContextLost = (event: Event) => {
              event.preventDefault();
              setEngineStatus('error', 'WebGL context was lost.');
            };

            const handleContextRestored = () => {
              setEngineStatus('ready');
            };

            canvas.addEventListener('webglcontextlost', handleContextLost);
            canvas.addEventListener('webglcontextrestored', handleContextRestored);

            cleanupListenersRef.current?.();
            cleanupListenersRef.current = () => {
              canvas.removeEventListener('webglcontextlost', handleContextLost);
              canvas.removeEventListener('webglcontextrestored', handleContextRestored);
            };

            setEngineStatus('ready');
          }}
        >
          <SceneLighting />
          <Track sessionMode={sessionMode} />
          <CameraRig sessionMode={sessionMode} />
          {children}
        </Canvas>
      </CanvasErrorBoundary>
    </div>
  );
});
