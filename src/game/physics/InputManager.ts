import type { DriverInputs } from './types';

export interface InputCallbacks {
  onUpshift?: () => void;
  onDownshift?: () => void;
  onReset?: () => void;
  onCameraCycle?: () => void;
  onPauseToggle?: () => void;
}

/**
 * Keyboard + Gamepad input controller with progressive steering,
 * speed-sensitive steering limits, smoothing, and focus-loss safety.
 */
export class InputManager {
  private keys = new Set<string>();
  private callbacks: InputCallbacks;
  private steeringSensitivity: number;

  private smoothedThrottle = 0;
  private smoothedBrake = 0;
  private smoothedSteer = 0;

  private prevGamepadButtons: boolean[] = [];

  constructor(callbacks: InputCallbacks = {}, steeringSensitivity = 1.0) {
    this.callbacks = callbacks;
    this.steeringSensitivity = steeringSensitivity;
  }

  public setCallbacks(callbacks: InputCallbacks): void {
    this.callbacks = callbacks;
  }

  public setSteeringSensitivity(sensitivity: number): void {
    this.steeringSensitivity = Math.max(0.4, Math.min(2.0, sensitivity));
  }

  public attach(): () => void {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return;
      }
      const code = e.code;
      if (!e.repeat) {
        if (code === 'KeyE') this.callbacks.onUpshift?.();
        else if (code === 'KeyQ') this.callbacks.onDownshift?.();
        else if (code === 'KeyR') this.callbacks.onReset?.();
        else if (code === 'KeyC') this.callbacks.onCameraCycle?.();
        else if (code === 'Escape') this.callbacks.onPauseToggle?.();
      }
      this.keys.add(code);
    };

    const onKeyUp = (e: KeyboardEvent) => {
      this.keys.delete(e.code);
    };

    const clearAll = () => {
      this.keys.clear();
      this.smoothedThrottle = 0;
      this.smoothedBrake = 0;
      this.smoothedSteer = 0;
    };

    const onVisibility = () => {
      if (document.hidden) clearAll();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', clearAll);
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', clearAll);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }

  public sample(dt: number, speedMs: number): DriverInputs {
    let targetThrottle = this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0;
    let targetBrake = this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0;
    const left = this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0;
    const right = this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0;
    let targetSteer = left - right; // +1 = steer left (+Y yaw), -1 = steer right (-Y yaw)

    // Gamepad polling (standard mapping)
    const gamepads = typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : [];
    const gp = gamepads?.[0];
    if (gp) {
      const axisSteer = Math.abs(gp.axes[0] ?? 0) > 0.08 ? -(gp.axes[0] ?? 0) : 0;
      const rt = gp.buttons[7]?.value ?? 0;
      const lt = gp.buttons[6]?.value ?? 0;
      if (Math.abs(axisSteer) > Math.abs(targetSteer)) targetSteer = axisSteer;
      if (rt > targetThrottle) targetThrottle = rt;
      if (lt > targetBrake) targetBrake = lt;

      const rb = Boolean(gp.buttons[5]?.pressed);
      const lb = Boolean(gp.buttons[4]?.pressed);
      if (rb && !this.prevGamepadButtons[5]) this.callbacks.onUpshift?.();
      if (lb && !this.prevGamepadButtons[4]) this.callbacks.onDownshift?.();
      this.prevGamepadButtons[5] = rb;
      this.prevGamepadButtons[4] = lb;
    }

    // Speed-sensitive steering limit (reduces max lock smoothly at high speed)
    const speedFactor = Math.max(0.28, 1 - Math.min(1, speedMs / 85) * 0.68);
    targetSteer *= speedFactor * Math.min(1.25, this.steeringSensitivity);
    targetSteer = Math.max(-1, Math.min(1, targetSteer));

    // Progressive smoothing rates
    const pedalRate = 12 * dt;
    const steerRate = (targetSteer === 0 ? 11 : 6.5 * this.steeringSensitivity) * dt;

    this.smoothedThrottle += (targetThrottle - this.smoothedThrottle) * Math.min(1, pedalRate);
    this.smoothedBrake += (targetBrake - this.smoothedBrake) * Math.min(1, pedalRate);
    this.smoothedSteer += (targetSteer - this.smoothedSteer) * Math.min(1, steerRate);

    if (Math.abs(this.smoothedThrottle) < 0.005) this.smoothedThrottle = 0;
    if (Math.abs(this.smoothedBrake) < 0.005) this.smoothedBrake = 0;
    if (Math.abs(this.smoothedSteer) < 0.003) this.smoothedSteer = 0;

    return {
      throttle: this.smoothedThrottle,
      brake: this.smoothedBrake,
      steer: this.smoothedSteer,
    };
  }
}

