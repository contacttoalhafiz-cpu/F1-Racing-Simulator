import type { DriverInputs } from './types';

export interface InputCallbacks {
  onUpshift?: () => void;
  onDownshift?: () => void;
  onReset?: () => void;
  onCameraCycle?: () => void;
  onPauseToggle?: () => void;
  onDeveloperToggle?: () => void;
}

const GAMEPAD_DEADZONE = 0.15;

function applyDeadzone(raw: number, deadzone = GAMEPAD_DEADZONE): number {
  const abs = Math.abs(raw);
  if (abs <= deadzone) return 0;
  return Math.sign(raw) * ((abs - deadzone) / (1 - deadzone));
}

/**
 * Keyboard + Gamepad input controller:
 * - W / ArrowUp: Forward acceleration
 * - S / ArrowDown: Reverse request
 * - Space: Service brake
 * - A / ArrowLeft, D / ArrowRight: Progressive steering
 * - Q / E: Downshift / Upshift
 * - R: Reset, C: Camera cycle, Escape: Pause/Resume
 */
export class InputManager {
  private keys = new Set<string>();
  private callbacks: InputCallbacks;
  private steeringSensitivity: number;

  private smoothedThrottle = 0;
  private smoothedBrake = 0;
  private smoothedReverse = 0;
  private keyboardSteer = 0;
  private outputSteer = 0;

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

  public getSteeringSensitivity(): number {
    return this.steeringSensitivity;
  }

  public attach(): () => void {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return;
      }
      const code = e.code;
      if (
        code === 'Space' ||
        code === 'ArrowUp' ||
        code === 'ArrowDown' ||
        code === 'ArrowLeft' ||
        code === 'ArrowRight'
      ) {
        e.preventDefault();
      }
      if (!e.repeat) {
        if (code === 'KeyE') this.callbacks.onUpshift?.();
        else if (code === 'KeyQ') this.callbacks.onDownshift?.();
        else if (code === 'KeyR') this.callbacks.onReset?.();
        else if (code === 'KeyC') this.callbacks.onCameraCycle?.();
        else if (code === 'Escape') this.callbacks.onPauseToggle?.();
        else if (code === 'F2') {
          e.preventDefault();
          this.callbacks.onDeveloperToggle?.();
        }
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
      this.smoothedReverse = 0;
      this.keyboardSteer = 0;
      this.outputSteer = 0;
    };

    const onVisibility = () => {
      if (document.hidden) clearAll();
    };

    window.addEventListener('keydown', onKeyDown, { passive: false });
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

  public reset(): void {
    this.smoothedThrottle = 0;
    this.smoothedBrake = 0;
    this.smoothedReverse = 0;
    this.keyboardSteer = 0;
    this.outputSteer = 0;
  }

  public sample(dt: number, speedKmh = 0): DriverInputs {
    const clampedDt = Math.min(0.05, Math.max(0, dt));

    let targetThrottle = this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0;
    let targetReverse = this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0;
    let targetBrake = this.keys.has('Space') ? 1 : 0;

    const left = this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0;
    const right = this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0;
    const kbTarget = left - right;

    // Speed-sensitive keyboard steering buildup (progressive, anti-tap-accumulation, fast neutral return)
    const speedFactor = Math.min(1, Math.max(0, speedKmh) / 240);
    const speedBuildScale = 1 - speedFactor * 0.55;
    if (kbTarget !== 0) {
      const buildRate = 2.75 * speedBuildScale * this.steeringSensitivity * clampedDt;
      if (Math.sign(kbTarget) !== Math.sign(this.keyboardSteer) && this.keyboardSteer !== 0) {
        this.keyboardSteer += Math.sign(kbTarget) * buildRate * 2.1;
      } else {
        this.keyboardSteer += kbTarget * buildRate;
      }
      this.keyboardSteer = Math.max(-1, Math.min(1, this.keyboardSteer));
    } else {
      const returnStep = 9.5 * clampedDt;
      if (Math.abs(this.keyboardSteer) <= returnStep) {
        this.keyboardSteer = 0;
      } else {
        this.keyboardSteer -= Math.sign(this.keyboardSteer) * returnStep;
      }
    }

    // Separate analog gamepad handling (RT = throttle, LT = brake, Y/Triangle = reverse)
    let gamepadSteer = 0;
    const gamepads =
      typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : [];
    const gp = gamepads?.[0];
    if (gp) {
      gamepadSteer = -applyDeadzone(gp.axes[0] ?? 0);
      const rt = applyDeadzone(gp.buttons[7]?.value ?? 0, 0.05);
      const lt = applyDeadzone(gp.buttons[6]?.value ?? 0, 0.05);
      const revBtn = gp.buttons[3]?.pressed ? 1 : 0;
      if (rt > targetThrottle) targetThrottle = rt;
      if (lt > targetBrake) targetBrake = lt;
      if (revBtn > targetReverse) targetReverse = revBtn;

      const rb = Boolean(gp.buttons[5]?.pressed);
      const lb = Boolean(gp.buttons[4]?.pressed);
      if (rb && !this.prevGamepadButtons[5]) this.callbacks.onUpshift?.();
      if (lb && !this.prevGamepadButtons[4]) this.callbacks.onDownshift?.();
      this.prevGamepadButtons[5] = rb;
      this.prevGamepadButtons[4] = lb;
    }

    // Brake always takes priority over throttle/reverse
    if (targetBrake > 0.05) {
      targetThrottle = 0;
      targetReverse = 0;
    }

    const rawSteer =
      Math.abs(gamepadSteer) > Math.abs(this.keyboardSteer) ? gamepadSteer : this.keyboardSteer;

    const pedalRate = Math.min(1, 14 * clampedDt);
    const steerSmooth = Math.min(1, 20 * clampedDt);

    this.smoothedThrottle += (targetThrottle - this.smoothedThrottle) * pedalRate;
    this.smoothedBrake += (targetBrake - this.smoothedBrake) * pedalRate;
    this.smoothedReverse += (targetReverse - this.smoothedReverse) * pedalRate;
    this.outputSteer += (rawSteer - this.outputSteer) * steerSmooth;

    if (targetThrottle === 0 && this.smoothedThrottle < 0.004) this.smoothedThrottle = 0;
    if (targetBrake === 0 && this.smoothedBrake < 0.004) this.smoothedBrake = 0;
    if (targetReverse === 0 && this.smoothedReverse < 0.004) this.smoothedReverse = 0;
    if (rawSteer === 0 && Math.abs(this.outputSteer) < 0.003) this.outputSteer = 0;

    return {
      throttle: this.smoothedThrottle,
      brake: this.smoothedBrake,
      reverse: this.smoothedReverse,
      steer: Math.max(-1, Math.min(1, this.outputSteer)),
    };
  }
}
