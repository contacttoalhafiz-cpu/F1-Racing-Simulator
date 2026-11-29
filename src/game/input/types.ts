/**
 * Input domain contracts for future steering, throttle, brake, and camera bindings.
 */
export interface DriverInputState {
  throttle: number;
  brake: number;
  steering: number;
}

export interface InputBindings {
  steerLeft: string;
  steerRight: string;
  throttle: string;
  brake: string;
  cycleCamera: string;
}
