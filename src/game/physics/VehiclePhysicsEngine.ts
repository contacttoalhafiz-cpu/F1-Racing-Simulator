import * as THREE from 'three';
import type { BuiltTrackData } from '@/game/track/TrackBuilder';
import { buildRacingLine } from '@/game/track/RacingLineBuilder';
import { DrivingAssistController } from '@/game/assist/DrivingAssistController';
import {
  ASSIST_PRESET_MAP,
  type AssistTelemetry,
  type DrivingAssistSettings,
} from '@/game/assist/DrivingAssistConfig';
import { LapTimingManager } from '@/game/race/LapTimingManager';
import { VEHICLE_CONFIG } from '@/game/vehicle/VehicleConfig';
import { TrackCollision } from './TrackCollision';
import type {
  DriverInputs,
  PhysicsSurfaceType,
  TransmissionMode,
  VehiclePhysicsParams,
  VehicleTelemetryState,
  WheelPhysicsState,
} from './types';
import {
  AV01_PHYSICS_PARAMS,
  getAckermannWheelAngles,
  getEngineTorqueNm,
  getMaxSteerAngleRad,
} from './VehiclePhysicsConfig';

export type DirectionTransitionState =
  | 'FORWARD'
  | 'BRAKING_TO_REVERSE'
  | 'REVERSE'
  | 'BRAKING_TO_FORWARD'
  | 'STATIONARY';

const FIXED_DT = 1 / 120;
const MAX_SUBSTEPS = 8;
const GRAVITY = 9.81;
const AIR_DENSITY = 1.225;
const DIRECTION_SHIFT_THRESHOLD_KMH = 1.2;
const MAX_REVERSE_SPEED_MS = 10.0; // 36 km/h

type WheelId = 'fl' | 'fr' | 'rl' | 'rr';

const WHEEL_IDS: WheelId[] = ['fl', 'fr', 'rl', 'rr'];

/**
 * Fixed-timestep (120 Hz) Formula vehicle physics simulation.
 * Computes forces from engine torque, 8-speed sequential transmission + safe reverse,
 * Ackermann steering, load-sensitive combined-slip tyres, 4-wheel suspension,
 * aerodynamics, and circuit surface/barrier interactions.
 */
export class VehiclePhysicsEngine {
  private params: VehiclePhysicsParams;
  private trackData: BuiltTrackData;
  private collision: TrackCollision;
  private customSpawn: { position: [number, number, number]; rotationY: number } | null = null;

  // Dynamic rigid-body state
  private posX = 0;
  private posY = 0.16;
  private posZ = 0;
  private prevPosX = 0;
  private prevPosY = 0.16;
  private prevPosZ = 0;

  private yaw = 0;
  private prevYaw = 0;

  private velX = 0;
  private velZ = 0;
  private yawRate = 0;

  private pitchRad = 0;
  private rollRad = 0;
  private prevPitchRad = 0;
  private prevRollRad = 0;

  private longAccel = 0;
  private latAccel = 0;

  // Powertrain state
  private gear = 1; // -1 = R, 0 = N, 1..8
  private rpm = AV01_PHYSICS_PARAMS.idleRpm;
  private transmissionMode: TransmissionMode = 'auto';
  private absEnabled = true;
  private tcEnabled = true;
  private stabilityControl: 'off' | 'low' | 'medium' | 'high' = 'off';
  private shiftCooldown = 0;

  // Per-wheel state
  private wheels: Record<WheelId, WheelPhysicsState>;
  private lastInputs: DriverInputs = { throttle: 0, brake: 0, reverse: 0, steer: 0 };
  private lastEffectiveInputs: DriverInputs = { throttle: 0, brake: 0, reverse: 0, steer: 0 };
  private assistController: DrivingAssistController;
  private lapTiming: LapTimingManager;
  private lastAssistTelemetry?: AssistTelemetry;
  private accumulator = 0;
  private physicsTick = 0;
  private lastSubsteps = 0;
  private lastDownforceN = 0;
  private lastDragN = 0;
  private lastYawTorqueNm = 0;
  private currentSteerRad = 0;
  private lastYawAccelRadS2 = 0;
  private lastLongTransferN = 0;
  private lastFrontAxleLoadN = 0;
  private lastRearAxleLoadN = 0;
  private lastFrontGripUtil = 0;
  private lastRearGripUtil = 0;
  private lastFrontCombUtil = 0;
  private lastRearCombUtil = 0;
  private lastManualBrake = 0;
  private lastAutoBrake = 0;
  private slipstreamDragScale = 1.0;
  private gridHold = false;
  private directionState: DirectionTransitionState = 'STATIONARY';

  private prevQuat = new THREE.Quaternion();
  private currQuat = new THREE.Quaternion();
  private interpQuat = new THREE.Quaternion();
  private scratchEuler = new THREE.Euler(0, 0, 0, 'YXZ');

  constructor(
    trackData: BuiltTrackData,
    params: VehiclePhysicsParams = AV01_PHYSICS_PARAMS,
  ) {
    this.trackData = trackData;
    this.params = params;
    this.collision = new TrackCollision(trackData);
    const racingLine = buildRacingLine(trackData);
    this.assistController = new DrivingAssistController(racingLine);
    this.assistController.setSettings({
      preset: 'off',
      steering: ASSIST_PRESET_MAP.off.steering,
      braking: ASSIST_PRESET_MAP.off.braking,
      throttle: ASSIST_PRESET_MAP.off.throttle,
      correctionStrength: 1.0,
      manualOverride: true,
    });
    this.lapTiming = new LapTimingManager(trackData, 'av-01', 'off');
    this.wheels = this.createInitialWheels();
    this.resetToGrid();
  }

  private createInitialWheels(): Record<WheelId, WheelPhysicsState> {
    const makeWheel = (id: WheelId): WheelPhysicsState => ({
      id,
      surface: 'asphalt',
      inContact: true,
      compressionMeters: 0.02,
      normalLoadN: (this.params.massKg * GRAVITY) / 4,
      slipRatio: 0,
      slipAngleRad: 0,
      longitudinalForceN: 0,
      lateralForceN: 0,
      angularVelocityRadS: 0,
      rotationRad: 0,
      steerRad: 0,
      locked: false,
      spinning: false,
    });

    return {
      fl: makeWheel('fl'),
      fr: makeWheel('fr'),
      rl: makeWheel('rl'),
      rr: makeWheel('rr'),
    };
  }

  public setGridSpawn(position: [number, number, number], rotationY: number): void {
    this.customSpawn = { position: [...position], rotationY };
  }

  public getWorldState(): {
    posX: number;
    posY: number;
    posZ: number;
    velX: number;
    velZ: number;
    yaw: number;
  } {
    return {
      posX: this.posX,
      posY: this.posY,
      posZ: this.posZ,
      velX: this.velX,
      velZ: this.velZ,
      yaw: this.yaw,
    };
  }

  public applyCollisionImpulse(pushX: number, pushZ: number, dvx: number, dvz: number): void {
    this.posX += pushX;
    this.posZ += pushZ;
    this.velX += dvx;
    this.velZ += dvz;
  }

  public resetToGrid(): void {
    const { position, rotationY } = this.customSpawn ?? this.trackData.carSpawn;
    this.posX = position[0];
    this.posY = position[1];
    this.posZ = position[2];
    this.prevPosX = this.posX;
    this.prevPosY = this.posY;
    this.prevPosZ = this.posZ;
    this.yaw = rotationY;
    this.prevYaw = rotationY;
    this.velX = 0;
    this.velZ = 0;
    this.yawRate = 0;
    this.pitchRad = 0;
    this.rollRad = 0;
    this.prevPitchRad = 0;
    this.prevRollRad = 0;
    this.longAccel = 0;
    this.latAccel = 0;
    this.gear = 1;
    this.rpm = this.params.idleRpm;
    this.shiftCooldown = 0;
    this.accumulator = 0;
    this.physicsTick = 0;
    this.lastSubsteps = 0;
    this.lastYawTorqueNm = 0;
    this.currentSteerRad = 0;
    this.lastYawAccelRadS2 = 0;
    this.lastLongTransferN = 0;
    this.lastFrontAxleLoadN = 0;
    this.lastRearAxleLoadN = 0;
    this.lastFrontGripUtil = 0;
    this.lastRearGripUtil = 0;
    this.lastManualBrake = 0;
    this.lastAutoBrake = 0;
    this.slipstreamDragScale = 1.0;
    this.gridHold = false;
    this.lastEffectiveInputs = { throttle: 0, brake: 0, reverse: 0, steer: 0 };
    this.lastAssistTelemetry = undefined;
    this.assistController?.reset();
    this.lapTiming?.resetSession();
    this.wheels = this.createInitialWheels();
  }

  public setDrivingAssistSettings(settings: DrivingAssistSettings): void {
    this.assistController.setSettings(settings);
    this.stabilityControl = settings.stabilityControl ?? 'off';
    this.lapTiming.setContext('av-01', settings.preset);
  }

  public setSlipstreamDragScale(scale: number): void {
    this.slipstreamDragScale = THREE.MathUtils.clamp(scale, 0.84, 1.0);
  }

  public setGridHold(hold: boolean): void {
    this.gridHold = hold;
    if (hold) {
      this.velX = 0;
      this.velZ = 0;
      this.yawRate = 0;
    }
  }

  public getDirectionState(): DirectionTransitionState {
    return this.directionState;
  }

  public setAssistTrafficContext(
    ego: Parameters<DrivingAssistController['setTrafficContext']>[0],
    others: Parameters<DrivingAssistController['setTrafficContext']>[1],
    totalTrackLengthM: number,
  ): void {
    this.assistController.setTrafficContext(ego, others, totalTrackLengthM);
  }

  public setTransmissionMode(mode: TransmissionMode): void {
    this.transmissionMode = mode;
  }

  public setAssists(absEnabled: boolean, tcEnabled: boolean): void {
    this.absEnabled = absEnabled;
    this.tcEnabled = tcEnabled;
  }

  public upshift(): void {
    if (this.shiftCooldown > 0) return;
    const speedKmh = this.getSpeedMs() * 3.6;
    if (this.gear === -1 && speedKmh > DIRECTION_SHIFT_THRESHOLD_KMH) return;
    if (this.gear < 8) {
      this.gear += 1;
      this.shiftCooldown = 0.14;
    }
  }

  public downshift(): void {
    if (this.shiftCooldown > 0) return;
    const speedKmh = this.getSpeedMs() * 3.6;
    if (this.gear <= 0 && speedKmh > DIRECTION_SHIFT_THRESHOLD_KMH) return;
    if (this.gear === 1 && speedKmh > DIRECTION_SHIFT_THRESHOLD_KMH) {
      // Prevent shifting into N/R while moving forward at speed
      return;
    }
    if (this.gear > -1) {
      this.gear -= 1;
      this.shiftCooldown = 0.14;
    }
  }

  public getSpeedMs(): number {
    return Math.hypot(this.velX, this.velZ);
  }

  public getDebugSnapshot() {
    return {
      yaw: this.yaw,
      yawRate: this.yawRate,
      yawTorqueNm: this.lastYawTorqueNm,
      velX: this.velX,
      velZ: this.velZ,
      steerInput: this.lastInputs.steer,
      steerAngleRad: (this.wheels.fl.steerRad + this.wheels.fr.steerRad) * 0.5,
      wheels: this.wheels,
    };
  }

  public stepFrame(frameDt: number, inputs: DriverInputs): VehicleTelemetryState {
    const clampedDt = Math.min(0.05, Math.max(0, frameDt));
    const brake = THREE.MathUtils.clamp(Number.isFinite(inputs.brake) ? inputs.brake : 0, 0, 1);
    const hasBrake = brake > 0.05;
    const rawThrottle = THREE.MathUtils.clamp(
      Number.isFinite(inputs.throttle) ? inputs.throttle : 0,
      0,
      1,
    );
    const rawReverse = THREE.MathUtils.clamp(
      Number.isFinite(inputs.reverse) ? inputs.reverse : 0,
      0,
      1,
    );
    const conflictingDrive = rawThrottle > 0.05 && rawReverse > 0.05;
    const cleanInputs: DriverInputs = {
      throttle: hasBrake || conflictingDrive ? 0 : rawThrottle,
      brake,
      reverse: hasBrake || conflictingDrive ? 0 : rawReverse,
      steer: THREE.MathUtils.clamp(Number.isFinite(inputs.steer) ? inputs.steer : 0, -1, 1),
    };
    this.lastInputs = cleanInputs;
    this.accumulator += clampedDt;

    let substeps = 0;
    while (this.accumulator >= FIXED_DT && substeps < MAX_SUBSTEPS) {
      this.stepFixed(FIXED_DT, cleanInputs);
      this.accumulator -= FIXED_DT;
      this.physicsTick += 1;
      substeps += 1;
    }
    if (substeps >= MAX_SUBSTEPS) {
      this.accumulator = 0;
    }
    this.lastSubsteps = substeps;

    const alpha = this.accumulator / FIXED_DT;
    return this.buildTelemetry(alpha);
  }

  private stepFixed(dt: number, inputs: DriverInputs): void {
    this.prevPosX = this.posX;
    this.prevPosY = this.posY;
    this.prevPosZ = this.posZ;
    this.prevYaw = this.yaw;
    this.prevPitchRad = this.pitchRad;
    this.prevRollRad = this.rollRad;

    if (this.shiftCooldown > 0) {
      this.shiftCooldown = Math.max(0, this.shiftCooldown - dt);
    }

    const p = this.params;
    const sinY = Math.sin(this.yaw);
    const cosY = Math.cos(this.yaw);

    // Local axes in world XZ (-Z is forward, +X is right)
    const fwdX = -sinY;
    const fwdZ = -cosY;
    const rightX = cosY;
    const rightZ = -sinY;

    const vFwd = this.velX * fwdX + this.velZ * fwdZ;
    const vRight = this.velX * rightX + this.velZ * rightZ;
    const speedMs = Math.hypot(vFwd, vRight);
    const speedKmh = speedMs * 3.6;

    // Direction transition state machine (priority: gridHold > Spacebar brake > transition > drive > assist)
    const STOP_THRESHOLD_MS = 0.35; // ~1.26 km/h safe direction-change threshold
    const MOVING_THRESHOLD_MS = 0.45;
    let directionTransitionActive = false;

    if (this.gridHold) {
      this.directionState = 'STATIONARY';
    } else if (inputs.brake > 0.05) {
      // Explicit Spacebar service braking takes priority and never triggers reverse
      this.directionState =
        vFwd > MOVING_THRESHOLD_MS
          ? 'FORWARD'
          : vFwd < -MOVING_THRESHOLD_MS
            ? 'REVERSE'
            : 'STATIONARY';
    } else if (inputs.reverse > 0.05 && inputs.throttle <= 0.05) {
      if (vFwd > MOVING_THRESHOLD_MS || (this.gear > 0 && speedKmh > DIRECTION_SHIFT_THRESHOLD_KMH)) {
        this.directionState = 'BRAKING_TO_REVERSE';
        directionTransitionActive = true;
        inputs = {
          throttle: 0,
          brake: THREE.MathUtils.clamp(0.45 + 0.55 * inputs.reverse, 0, 1),
          reverse: 0,
          steer: inputs.steer,
        };
      } else {
        this.directionState = 'REVERSE';
      }
    } else if (inputs.throttle > 0.05 && inputs.reverse <= 0.05) {
      if (
        vFwd < -MOVING_THRESHOLD_MS ||
        (this.gear === -1 && speedKmh > DIRECTION_SHIFT_THRESHOLD_KMH)
      ) {
        this.directionState = 'BRAKING_TO_FORWARD';
        directionTransitionActive = true;
        inputs = {
          throttle: 0,
          brake: THREE.MathUtils.clamp(0.5 + 0.5 * inputs.throttle, 0, 1),
          reverse: 0,
          steer: inputs.steer,
        };
      } else {
        this.directionState = 'FORWARD';
      }
    } else {
      this.directionState =
        Math.abs(vFwd) <= STOP_THRESHOLD_MS
          ? 'STATIONARY'
          : vFwd > 0
            ? 'FORWARD'
            : 'REVERSE';
    }

    const playerBrakeInput = inputs.brake;
    const suppressAssist =
      directionTransitionActive || this.directionState === 'REVERSE' || this.gear < 0;
    const assisted = suppressAssist
      ? {
          inputs,
          telemetry: {
            preset: 'off' as const,
            steeringActive: false,
            brakingActive: false,
            throttleActive: false,
            crossTrackErrorM: 0,
            headingErrorRad: 0,
            targetSpeedKmh: 0,
            lookAheadDistanceM: 10,
            playerSteer: inputs.steer,
            assistSteer: 0,
            finalSteer: inputs.steer,
            autoBrake: 0,
            throttleLimit: 1,
          },
        }
      : this.assistController.process(
          dt,
          this.posX,
          this.posZ,
          this.yaw,
          speedMs,
          this.gear,
          inputs,
        );
    inputs = assisted.inputs;
    this.lastEffectiveInputs = assisted.inputs;
    this.lastAssistTelemetry = assisted.telemetry;
    this.lastManualBrake = playerBrakeInput;
    this.lastAutoBrake = assisted.telemetry.autoBrake;

    // Clean stationary hold when no controls are applied
    if (
      speedMs < 0.04 &&
      Math.abs(this.yawRate) < 0.01 &&
      inputs.throttle < 0.01 &&
      inputs.reverse < 0.01 &&
      inputs.brake < 0.01 &&
      Math.abs(inputs.steer) < 0.01
    ) {
      this.velX = 0;
      this.velZ = 0;
      this.yawRate = 0;
      this.longAccel = 0;
      this.latAccel = 0;
      this.lastYawTorqueNm = 0;
      for (const id of WHEEL_IDS) {
        this.wheels[id].angularVelocityRadS = 0;
        this.wheels[id].slipRatio = 0;
        this.wheels[id].slipAngleRad = 0;
        this.wheels[id].longitudinalForceN = 0;
        this.wheels[id].lateralForceN = 0;
        this.wheels[id].steerRad = 0;
      }
      this.rpm += (p.idleRpm - this.rpm) * Math.min(1, 10 * dt);
      return;
    }

    // Aerodynamics
    const downforceN = Math.max(0, 0.5 * AIR_DENSITY * p.downforceAreaClA * speedMs * speedMs);
    const dragN =
      Math.sign(vFwd) * 0.5 * AIR_DENSITY * p.dragAreaCdA * vFwd * vFwd * this.slipstreamDragScale;
    this.lastDownforceN = downforceN;
    this.lastDragN = Math.abs(dragN);

    // Safe direction & transmission state transitions
    const isNearStandstill = speedKmh <= DIRECTION_SHIFT_THRESHOLD_KMH;
    if (this.transmissionMode === 'auto') {
      if (this.gear === 0) this.gear = 1;

      // Forward -> Reverse only when nearly stationary
      if (inputs.reverse > 0.1 && isNearStandstill && this.gear >= 0 && this.shiftCooldown === 0) {
        this.gear = -1;
        this.shiftCooldown = 0.25;
      } else if (
        inputs.throttle > 0.1 &&
        isNearStandstill &&
        this.gear === -1 &&
        this.shiftCooldown === 0
      ) {
        this.gear = 1;
        this.shiftCooldown = 0.25;
      } else if (
        this.gear > 0 &&
        this.rpm >= p.shiftUpRpm &&
        this.gear < 8 &&
        this.shiftCooldown === 0 &&
        inputs.throttle > 0.25
      ) {
        this.gear += 1;
        this.shiftCooldown = 0.18;
      } else if (this.gear > 1 && this.rpm <= p.shiftDownRpm && this.shiftCooldown === 0) {
        this.gear -= 1;
        this.shiftCooldown = 0.18;
      }
    } else {
      // Manual mode: allow S/Down or W/Up direction transitions at standstill (from 1/N or R)
      if (inputs.reverse > 0.1 && isNearStandstill && this.gear >= 0 && this.gear <= 1 && this.shiftCooldown === 0) {
        this.gear = -1;
        this.shiftCooldown = 0.25;
      } else if (inputs.throttle > 0.1 && isNearStandstill && this.gear === -1 && this.shiftCooldown === 0) {
        this.gear = 1;
        this.shiftCooldown = 0.25;
      }
    }

    // Active pedal demand depends on engaged gear direction
    let activeThrottle = 0;
    if (this.gear === -1) {
      // Reverse gear: only S/reverse drives backward, capped at 36 km/h
      if (inputs.reverse > 0.05 && vFwd > -MAX_REVERSE_SPEED_MS) {
        const revLimiterFade = THREE.MathUtils.clamp(
          (MAX_REVERSE_SPEED_MS + vFwd) / 2.0,
          0,
          1,
        );
        activeThrottle = inputs.reverse * 0.65 * revLimiterFade;
      }
    } else if (this.gear > 0) {
      // Forward gears: only W/throttle drives forward
      activeThrottle = inputs.throttle;
    } else {
      // Neutral free revving
      activeThrottle = Math.max(inputs.throttle, inputs.reverse);
    }

    // Engine RPM & torque calculation
    const gearRatio = p.gearRatios[this.gear] ?? 0;
    const totalRatio = gearRatio * p.finalDriveRatio;
    const rearWheelOmega = (this.wheels.rl.angularVelocityRadS + this.wheels.rr.angularVelocityRadS) * 0.5;

    let throttleEff = activeThrottle;
    if (this.tcEnabled && speedMs > 2.0 && this.gear > 0) {
      const maxRearSlip = Math.max(this.wheels.rl.slipRatio, this.wheels.rr.slipRatio);
      if (maxRearSlip > 0.14) {
        const excess = Math.min(1, (maxRearSlip - 0.14) / 0.22);
        throttleEff *= 1 - excess * 0.55;
      }
    }

    if (this.gear === 0 || Math.abs(totalRatio) < 0.01) {
      const targetFreeRpm = p.idleRpm + throttleEff * (p.revLimiterRpm - p.idleRpm);
      this.rpm += (targetFreeRpm - this.rpm) * Math.min(1, 8 * dt);
    } else {
      const coupledRpm = (rearWheelOmega * totalRatio * 60) / (2 * Math.PI);
      const minLaunchRpm = p.idleRpm + throttleEff * 6800;
      const targetRpm = Math.max(minLaunchRpm, coupledRpm);
      this.rpm += (targetRpm - this.rpm) * Math.min(1, 20 * dt);
    }
    this.rpm = Math.max(p.idleRpm * 0.85, Math.min(p.revLimiterRpm + 200, this.rpm));

    let engineTorqueNm = 0;
    if (this.rpm < p.revLimiterRpm) {
      const rawTorque = getEngineTorqueNm(this.rpm) * 1.35;
      const engineBrake =
        Math.abs(vFwd) > 0.8 ? (1 - throttleEff) * (this.rpm / p.redlineRpm) * 110 : 0;
      engineTorqueNm = throttleEff * rawTorque - engineBrake;
    } else {
      engineTorqueNm = -90;
    }

    const driveAxleTorqueNm = this.gear === 0 ? 0 : engineTorqueNm * totalRatio * 0.92;

    // Pre-start grid hold: allow engine revving & gear selection while locking chassis stationary
    if (this.gridHold) {
      this.velX = 0;
      this.velZ = 0;
      this.yawRate = 0;
      this.longAccel = 0;
      this.latAccel = 0;
      for (const id of WHEEL_IDS) {
        this.wheels[id].angularVelocityRadS = 0;
        this.wheels[id].slipRatio = 0;
        this.wheels[id].slipAngleRad = 0;
      }
      return;
    }

    // Weight distribution + load transfer
    const staticTotalWeight = p.massKg * GRAVITY;
    const staticFrontLoad = staticTotalWeight * p.frontWeightBias + downforceN * p.frontAeroBalance;
    const staticRearLoad =
      staticTotalWeight * (1 - p.frontWeightBias) + downforceN * (1 - p.frontAeroBalance);

    const longTransfer = (p.massKg * this.longAccel * p.cgHeightMeters) / p.wheelbaseMeters;
    const frontAxleLoad = Math.max(300, staticFrontLoad - longTransfer);
    const rearAxleLoad = Math.max(300, staticRearLoad + longTransfer);
    this.lastLongTransferN = longTransfer;
    this.lastFrontAxleLoadN = frontAxleLoad;
    this.lastRearAxleLoadN = rearAxleLoad;

    const latTransferFront =
      (p.massKg * this.latAccel * p.cgHeightMeters * p.frontWeightBias) / p.frontTrackWidthMeters;
    const latTransferRear =
      (p.massKg * this.latAccel * p.cgHeightMeters * (1 - p.frontWeightBias)) /
      p.rearTrackWidthMeters;

    // Speed-dependent Ackermann steering angles with smooth rate limiting during deceleration
    const maxSteerAtSpeed = getMaxSteerAngleRad(speedKmh);
    const brakeSteerDamp =
      inputs.brake > 0.2 && speedMs > 10
        ? 1 - 0.28 * THREE.MathUtils.clamp((inputs.brake - 0.2) / 0.8, 0, 1)
        : 1.0;
    const targetSteerRad = inputs.steer * maxSteerAtSpeed * brakeSteerDamp;
    const returningToCenter =
      Math.abs(targetSteerRad) < Math.abs(this.currentSteerRad) &&
      (Math.sign(targetSteerRad) === Math.sign(this.currentSteerRad) || Math.abs(targetSteerRad) < 1e-4);
    const brakeRateTaper =
      !returningToCenter && inputs.brake > 0.15 && speedMs > 16
        ? 1 - 0.38 * inputs.brake
        : 1.0;
    const steerRateRadPerSec = (returningToCenter ? 15.0 : 1.65) * brakeRateTaper;
    const maxSteerStep = steerRateRadPerSec * dt;
    const steerDelta = targetSteerRad - this.currentSteerRad;
    this.currentSteerRad += THREE.MathUtils.clamp(steerDelta, -maxSteerStep, maxSteerStep);
    const centerSteer = this.currentSteerRad;
    const ackermann = getAckermannWheelAngles(
      centerSteer,
      p.wheelbaseMeters,
      p.frontTrackWidthMeters,
    );

    let sumFx = -dragN;
    let sumFz = 0;
    let sumYawTorque = 0;
    let avgGroundHeight = 0;
    let avgCompression = 0;
    let frontLatUtilSum = 0;
    let rearLatUtilSum = 0;
    let frontCombUtilSum = 0;
    let rearCombUtilSum = 0;

    for (const id of WHEEL_IDS) {
      const wCfg = VEHICLE_CONFIG.wheels[id];
      const wState = this.wheels[id];

      const lx = wCfg.position[0];
      const lz = wCfg.position[2];
      const wx = this.posX + lx * rightX - lz * fwdX;
      const wz = this.posZ + lx * rightZ - lz * fwdZ;

      const surf = this.collision.sampleWheelSurface(wx, wz);
      wState.surface = surf.surface;
      avgGroundHeight += surf.groundHeight * 0.25;

      const sideSign = wCfg.isLeft ? -1 : 1;
      const baseLoad = wCfg.isFront
        ? frontAxleLoad * 0.5 + sideSign * latTransferFront
        : rearAxleLoad * 0.5 + sideSign * latTransferRear;
      const normalLoadN = Math.max(200, baseLoad);
      wState.normalLoadN = normalLoadN;
      wState.inContact = normalLoadN > 50;

      const stiffness = wCfg.isFront ? p.springStiffnessFrontNPerM : p.springStiffnessRearNPerM;
      const targetComp = Math.min(p.suspensionTravelMeters, normalLoadN / stiffness);
      wState.compressionMeters += (targetComp - wState.compressionMeters) * Math.min(1, 22 * dt);
      avgCompression += wState.compressionMeters * 0.25;

      // Wheel velocity in vehicle-local frame: omega x r = (yawRate * lz, 0, -yawRate * lx)
      const vWheelFwd = vFwd + this.yawRate * lx;
      const vWheelRight = vRight + this.yawRate * lz;

      const wheelSteer = wCfg.isFront ? (wCfg.isLeft ? ackermann.left : ackermann.right) : 0;
      wState.steerRad = wheelSteer;

      const cosS = Math.cos(wheelSteer);
      const sinS = Math.sin(wheelSteer);
      const vLong = vWheelFwd * cosS - vWheelRight * sinS;
      const vLat = vWheelFwd * sinS + vWheelRight * cosS;

      // Longitudinal slip ratio
      const wheelSurfaceSpeed = wState.angularVelocityRadS * p.tyreRadiusMeters;
      const slipDenom = Math.max(2.0, Math.abs(vLong), Math.abs(wheelSurfaceSpeed));
      const slipRatio = THREE.MathUtils.clamp((wheelSurfaceSpeed - vLong) / slipDenom, -1, 1);
      wState.slipRatio = slipRatio;

      // Wheel drive & service brake torques
      const driveTorque = wCfg.isFront ? 0 : driveAxleTorqueNm * 0.5;
      const brakeBias = wCfg.isFront ? p.brakeBiasFront : 1 - p.brakeBiasFront;
      let brakeForceTarget = inputs.brake * p.maxBrakeForceN * brakeBias * 0.5;

      if (this.absEnabled && inputs.brake > 0.1 && speedMs > 3 && slipRatio < -0.11) {
        const excessSlip = Math.min(1, (-slipRatio - 0.11) / 0.1);
        const absScale = Math.max(0.05, 1 - excessSlip * 0.95);
        brakeForceTarget *= absScale;
      }

      const rollingForce =
        Math.sign(vLong) * p.rollingResistanceCoeff * surf.rollingResistanceMultiplier * normalLoadN;

      // Lateral slip angle & friction-ellipse combined tyre grip model
      const wheelSpeed = Math.hypot(vLong, vLat);
      const lowSpeedFade = Math.min(1, wheelSpeed / 1.5);
      const slipAngle = Math.atan2(vLat, Math.max(1.5, Math.abs(vLong)));
      wState.slipAngleRad = slipAngle;

      const loadSensitivity = Math.max(0.82, 1.1 - 0.000038 * normalLoadN);
      const axleGripBalance = wCfg.isFront ? 0.94 : 1.07;
      const muPeak = 1.88 * surf.frictionMultiplier * loadSensitivity * axleGripBalance;
      const maxGripN = normalLoadN * muPeak;

      const peakLongSlip = 0.13;
      const peakLatSlip = wCfg.isFront ? 0.145 : 0.136;
      const sx = slipRatio / peakLongSlip;
      const sy = Math.tan(THREE.MathUtils.clamp(slipAngle, -1.32, 1.32)) / peakLatSlip;
      const sComb = Math.hypot(sx, sy);
      const combinedFactor =
        sComb > 1e-5 ? Math.sin(1.38 * Math.atan(1.45 * sComb)) / sComb : 0;

      const fWheelLong = maxGripN * (sx * combinedFactor) - rollingForce;
      const fWheelLat = -maxGripN * lowSpeedFade * (sy * combinedFactor);

      const latUtil = maxGripN > 1 ? Math.abs(fWheelLat) / maxGripN : 0;
      const combUtil = maxGripN > 1 ? Math.hypot(fWheelLong, fWheelLat) / maxGripN : 0;
      if (wCfg.isFront) {
        frontLatUtilSum += latUtil * 0.5;
        frontCombUtilSum += combUtil * 0.5;
      } else {
        rearLatUtilSum += latUtil * 0.5;
        rearCombUtilSum += combUtil * 0.5;
      }

      wState.longitudinalForceN = fWheelLong;
      wState.lateralForceN = fWheelLat;
      wState.locked =
        inputs.brake > 0.25 &&
        Math.abs(wheelSurfaceSpeed) < Math.abs(vLong) * 0.35 &&
        speedMs > 3.5;
      wState.spinning = throttleEff > 0.35 && Math.abs(slipRatio) > 0.22;

      const brakeSign =
        Math.abs(wState.angularVelocityRadS) > 0.15 ? Math.sign(wState.angularVelocityRadS) : 0;
      const brakeTorque = brakeForceTarget * p.tyreRadiusMeters * brakeSign;
      const reactionTorque = fWheelLong * p.tyreRadiusMeters;
      const netWheelTorque = driveTorque - reactionTorque - brakeTorque;
      wState.angularVelocityRadS += (netWheelTorque / p.wheelInertiaKgM2) * dt;

      if (inputs.brake > 0.1 && Math.abs(vLong) < 0.4 && Math.abs(driveTorque) < 10) {
        wState.angularVelocityRadS *= 0.65;
      }
      wState.rotationRad -= wState.angularVelocityRadS * dt;

      const fCarFwd = fWheelLong * cosS + fWheelLat * sinS;
      const fCarRight = -fWheelLong * sinS + fWheelLat * cosS;

      sumFx += fCarFwd;
      sumFz += fCarRight;
      sumYawTorque += lx * fCarFwd + lz * fCarRight;
    }

    // Moderate chassis/aero yaw damping + optional Stability Control (ESC oversteer stabilization)
    let escYawTorque = 0;
    if (this.stabilityControl !== 'off' && speedMs > 5.0) {
      const sideslipRad = Math.atan2(vRight, Math.max(2.0, Math.abs(vFwd)));
      const expectedYawRate = (vFwd * Math.tan(centerSteer)) / p.wheelbaseMeters;
      const oversteerExcess =
        Math.abs(this.yawRate) > Math.abs(expectedYawRate)
          ? this.yawRate - expectedYawRate
          : 0;
      const thresholdDeg =
        this.stabilityControl === 'high' ? 2.5 : this.stabilityControl === 'medium' ? 4.5 : 8.0;
      const thresholdRad = (thresholdDeg * Math.PI) / 180;
      const gain =
        this.stabilityControl === 'high' ? 420 : this.stabilityControl === 'medium' ? 260 : 140;
      const excessSlip = Math.max(0, Math.abs(sideslipRad) - thresholdRad);
      if (excessSlip > 0 || Math.abs(oversteerExcess) > 0.12) {
        escYawTorque =
          -oversteerExcess * gain - Math.sign(this.yawRate) * excessSlip * gain * 1.6;
      }
    }
    const yawDampingTorque = -this.yawRate * (78 + speedMs * 2.4) + escYawTorque;
    const totalYawTorque = sumYawTorque + yawDampingTorque;
    this.lastYawTorqueNm = totalYawTorque;
    this.lastYawAccelRadS2 = totalYawTorque / p.yawInertiaKgM2;
    this.lastFrontGripUtil = frontLatUtilSum;
    this.lastRearGripUtil = rearLatUtilSum;
    this.lastFrontCombUtil = frontCombUtilSum;
    this.lastRearCombUtil = rearCombUtilSum;

    const aFwd = sumFx / p.massKg;
    const aRight = sumFz / p.massKg;
    this.longAccel = aFwd;
    this.latAccel = aRight;

    const aWorldX = aFwd * fwdX + aRight * rightX;
    const aWorldZ = aFwd * fwdZ + aRight * rightZ;

    this.velX += aWorldX * dt;
    this.velZ += aWorldZ * dt;

    if (speedMs < 0.65 && activeThrottle < 0.05 && inputs.brake > 0.1) {
      this.velX = 0;
      this.velZ = 0;
      this.yawRate = 0;
    }

    this.yawRate += (totalYawTorque / p.yawInertiaKgM2) * dt;
    if (speedMs < 1.0 && Math.abs(centerSteer) < 0.01) {
      this.yawRate *= 0.92;
    }

    this.posX += this.velX * dt;
    this.posZ += this.velZ * dt;
    this.yaw += this.yawRate * dt;

    // Barrier collision resolution
    const barrier = this.collision.resolveBarrierCollision(this.posX, this.posZ);
    if (barrier.collided) {
      this.posX += barrier.pushX;
      this.posZ += barrier.pushZ;
      const vn = this.velX * barrier.normalX + this.velZ * barrier.normalZ;
      if (vn < 0) {
        this.velX -= 1.2 * vn * barrier.normalX;
        this.velZ -= 1.2 * vn * barrier.normalZ;
        this.velX *= 0.82;
        this.velZ *= 0.82;
        this.yawRate *= 0.6;
      }
    }

    // Body ride height, pitch, and roll
    this.posY += (avgGroundHeight - (avgCompression - 0.02) * 0.45 - this.posY) * Math.min(1, 20 * dt);
    const targetPitch = THREE.MathUtils.clamp((this.longAccel / GRAVITY) * 0.016, -0.04, 0.04);
    const targetRoll = THREE.MathUtils.clamp((-this.latAccel / GRAVITY) * 0.022, -0.055, 0.055);
    this.pitchRad += (targetPitch - this.pitchRad) * Math.min(1, 14 * dt);
    this.rollRad += (targetRoll - this.rollRad) * Math.min(1, 14 * dt);

    this.lapTiming.step(
      dt,
      this.posX,
      this.posY,
      this.posZ,
      this.velX,
      this.velZ,
      WHEEL_IDS.map((id) => this.wheels[id]),
    );
  }

  private buildTelemetry(alpha: number): VehicleTelemetryState {
    const lerp = (a: number, b: number) => a + (b - a) * alpha;
    const speedMs = this.getSpeedMs();
    const surface: PhysicsSurfaceType = this.wheels.fl.surface;

    const interpPitch = lerp(this.prevPitchRad, this.pitchRad);
    const interpRoll = lerp(this.prevRollRad, this.rollRad);

    this.scratchEuler.set(this.prevPitchRad, this.prevYaw, this.prevRollRad, 'YXZ');
    this.prevQuat.setFromEuler(this.scratchEuler);
    this.scratchEuler.set(this.pitchRad, this.yaw, this.rollRad, 'YXZ');
    this.currQuat.setFromEuler(this.scratchEuler);
    this.interpQuat.copy(this.prevQuat).slerp(this.currQuat, alpha);

    return {
      position: [
        lerp(this.prevPosX, this.posX),
        lerp(this.prevPosY, this.posY),
        lerp(this.prevPosZ, this.posZ),
      ],
      rawPosition: [this.posX, this.posY, this.posZ],
      prevPosition: [this.prevPosX, this.prevPosY, this.prevPosZ],
      quaternion: [
        this.interpQuat.x,
        this.interpQuat.y,
        this.interpQuat.z,
        this.interpQuat.w,
      ],
      yaw: lerp(this.prevYaw, this.yaw),
      speedMs,
      speedKmh: speedMs * 3.6,
      rpm: this.rpm,
      gear: this.gear,
      throttle: this.lastEffectiveInputs.throttle,
      brake: this.lastEffectiveInputs.brake,
      steer: this.lastEffectiveInputs.steer,
      pitchRad: interpPitch,
      rollRad: interpRoll,
      downforceN: this.lastDownforceN,
      dragN: this.lastDragN,
      lateralG: this.latAccel / GRAVITY,
      longitudinalG: this.longAccel / GRAVITY,
      surface,
      transmissionMode: this.transmissionMode,
      absEnabled: this.absEnabled,
      tcEnabled: this.tcEnabled,
      physicsTick: this.physicsTick,
      substepsThisFrame: this.lastSubsteps,
      fixedDt: FIXED_DT,
      accumulator: this.accumulator,
      alpha,
      wheels: this.wheels,
      assist: this.lastAssistTelemetry,
      lapTiming: this.lapTiming.getTelemetry(),
      dynamics: {
        frontAxleLoadN: this.lastFrontAxleLoadN,
        rearAxleLoadN: this.lastRearAxleLoadN,
        longWeightTransferN: this.lastLongTransferN,
        frontLatGripUtil: this.lastFrontGripUtil,
        rearLatGripUtil: this.lastRearGripUtil,
        frontCombinedUtil: this.lastFrontCombUtil,
        rearCombinedUtil: this.lastRearCombUtil,
        frontSlipAngleDeg:
          ((this.wheels.fl.slipAngleRad + this.wheels.fr.slipAngleRad) * 0.5 * 180) / Math.PI,
        rearSlipAngleDeg:
          ((this.wheels.rl.slipAngleRad + this.wheels.rr.slipAngleRad) * 0.5 * 180) / Math.PI,
        brakeBiasFront: this.params.brakeBiasFront,
        yawRateRadS: this.yawRate,
        yawAccelRadS2: this.lastYawAccelRadS2,
        steerAngleDeg: (this.currentSteerRad * 180) / Math.PI,
        manualBrake: this.lastManualBrake,
        autoBrake: this.lastAutoBrake,
      },
    };
  }
}
