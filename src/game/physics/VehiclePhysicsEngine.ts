import * as THREE from 'three';
import type { BuiltTrackData } from '@/game/track/TrackBuilder';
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
  getEngineTorqueNm,
  getMaxSteerAngleRad,
} from './VehiclePhysicsConfig';

const FIXED_DT = 1 / 120;
const MAX_SUBSTEPS = 8;
const GRAVITY = 9.81;
const AIR_DENSITY = 1.225;

type WheelId = 'fl' | 'fr' | 'rl' | 'rr';

const WHEEL_IDS: WheelId[] = ['fl', 'fr', 'rl', 'rr'];

/**
 * Fixed-timestep (120 Hz) Formula vehicle physics simulation.
 * Computes forces from engine torque, 8-speed sequential transmission,
 * load-sensitive combined-slip tyres, 4-wheel suspension, aerodynamics,
 * and circuit surface/barrier interactions.
 */
export class VehiclePhysicsEngine {
  private params: VehiclePhysicsParams;
  private trackData: BuiltTrackData;
  private collision: TrackCollision;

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
  private shiftCooldown = 0;
  private standstillBrakeTimer = 0;

  // Per-wheel state
  private wheels: Record<WheelId, WheelPhysicsState>;
  private lastInputs: DriverInputs = { throttle: 0, brake: 0, steer: 0 };
  private accumulator = 0;
  private lastDownforceN = 0;
  private lastDragN = 0;
  private lastYawTorqueNm = 0;

  constructor(
    trackData: BuiltTrackData,
    params: VehiclePhysicsParams = AV01_PHYSICS_PARAMS,
  ) {
    this.trackData = trackData;
    this.params = params;
    this.collision = new TrackCollision(trackData);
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

  public resetToGrid(): void {
    const { position, rotationY } = this.trackData.carSpawn;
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
    this.standstillBrakeTimer = 0;
    this.accumulator = 0;
    this.lastYawTorqueNm = 0;
    this.wheels = this.createInitialWheels();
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
    if (this.gear < 8) {
      this.gear += 1;
      this.shiftCooldown = 0.14;
    }
  }

  public downshift(): void {
    if (this.shiftCooldown > 0) return;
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
      steerAngleRad: this.wheels.fl.steerRad,
      wheels: this.wheels,
    };
  }

  public stepFrame(frameDt: number, inputs: DriverInputs): VehicleTelemetryState {
    const clampedDt = Math.min(0.05, Math.max(0, frameDt));
    const cleanInputs: DriverInputs = {
      throttle: THREE.MathUtils.clamp(Number.isFinite(inputs.throttle) ? inputs.throttle : 0, 0, 1),
      brake: THREE.MathUtils.clamp(Number.isFinite(inputs.brake) ? inputs.brake : 0, 0, 1),
      steer: THREE.MathUtils.clamp(Number.isFinite(inputs.steer) ? inputs.steer : 0, -1, 1),
    };
    this.lastInputs = cleanInputs;
    this.accumulator += clampedDt;

    let substeps = 0;
    while (this.accumulator >= FIXED_DT && substeps < MAX_SUBSTEPS) {
      this.stepFixed(FIXED_DT, cleanInputs);
      this.accumulator -= FIXED_DT;
      substeps += 1;
    }
    if (substeps >= MAX_SUBSTEPS) {
      this.accumulator = 0;
    }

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

    // Vehicle-local velocities
    const vFwd = this.velX * fwdX + this.velZ * fwdZ;
    const vRight = this.velX * rightX + this.velZ * rightZ;
    const speedMs = Math.hypot(vFwd, vRight);
    const speedKmh = speedMs * 3.6;

    // Clean stationary hold when no controls are applied
    if (
      speedMs < 0.04 &&
      Math.abs(this.yawRate) < 0.01 &&
      inputs.throttle < 0.01 &&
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

    // Aerodynamics (speed-squared downforce and drag)
    const downforceN = Math.max(0, 0.5 * AIR_DENSITY * p.downforceAreaClA * speedMs * speedMs);
    const dragN = Math.sign(vFwd) * 0.5 * AIR_DENSITY * p.dragAreaCdA * vFwd * vFwd;
    this.lastDownforceN = downforceN;
    this.lastDragN = Math.abs(dragN);

    // Automatic transmission shifting
    if (speedMs < 0.35 && inputs.brake > 0.7 && inputs.throttle < 0.05) {
      this.standstillBrakeTimer += dt;
    } else {
      this.standstillBrakeTimer = 0;
    }

    if (this.transmissionMode === 'auto') {
      if (this.gear === 0) this.gear = 1;
      if (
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
      } else if (this.gear === 1 && this.standstillBrakeTimer > 0.65 && this.shiftCooldown === 0) {
        this.gear = -1;
        this.shiftCooldown = 0.4;
      } else if (this.gear === -1 && vFwd > -0.5 && inputs.throttle > 0.4) {
        this.gear = 1;
      }
    }

    // Engine RPM & torque calculation
    const gearRatio = p.gearRatios[this.gear] ?? 0;
    const totalRatio = gearRatio * p.finalDriveRatio;
    const rearWheelOmega = (this.wheels.rl.angularVelocityRadS + this.wheels.rr.angularVelocityRadS) * 0.5;

    let throttleEff = inputs.throttle;
    if (this.tcEnabled && speedMs > 2.0) {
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

    // Weight distribution + longitudinal/lateral load transfer
    const staticTotalWeight = p.massKg * GRAVITY;
    const staticFrontLoad = staticTotalWeight * p.frontWeightBias + downforceN * p.frontAeroBalance;
    const staticRearLoad =
      staticTotalWeight * (1 - p.frontWeightBias) + downforceN * (1 - p.frontAeroBalance);

    const longTransfer = (p.massKg * this.longAccel * p.cgHeightMeters) / p.wheelbaseMeters;
    const frontAxleLoad = Math.max(300, staticFrontLoad - longTransfer);
    const rearAxleLoad = Math.max(300, staticRearLoad + longTransfer);

    const latTransferFront =
      (p.massKg * this.latAccel * p.cgHeightMeters * p.frontWeightBias) / p.frontTrackWidthMeters;
    const latTransferRear =
      (p.massKg * this.latAccel * p.cgHeightMeters * (1 - p.frontWeightBias)) /
      p.rearTrackWidthMeters;

    // Speed-dependent steering angle limit
    const maxSteerAtSpeed = getMaxSteerAngleRad(speedKmh);
    const steerAngle = inputs.steer * maxSteerAtSpeed;

    let sumFx = -dragN;
    let sumFz = 0;
    let sumYawTorque = 0;
    let avgGroundHeight = 0;
    let avgCompression = 0;

    for (const id of WHEEL_IDS) {
      const wCfg = VEHICLE_CONFIG.wheels[id];
      const wState = this.wheels[id];

      // Transform wheel mount to world XZ
      const lx = wCfg.position[0];
      const lz = wCfg.position[2]; // negative = front, positive = rear
      const wx = this.posX + lx * rightX - lz * fwdX;
      const wz = this.posZ + lx * rightZ - lz * fwdZ;

      const surf = this.collision.sampleWheelSurface(wx, wz);
      wState.surface = surf.surface;
      avgGroundHeight += surf.groundHeight * 0.25;

      // Normal load per wheel
      const sideSign = wCfg.isLeft ? -1 : 1;
      const baseLoad = wCfg.isFront
        ? frontAxleLoad * 0.5 + sideSign * latTransferFront
        : rearAxleLoad * 0.5 + sideSign * latTransferRear;
      const normalLoadN = Math.max(200, baseLoad);
      wState.normalLoadN = normalLoadN;
      wState.inContact = normalLoadN > 50;

      // Suspension compression
      const stiffness = wCfg.isFront ? p.springStiffnessFrontNPerM : p.springStiffnessRearNPerM;
      const targetComp = Math.min(p.suspensionTravelMeters, normalLoadN / stiffness);
      wState.compressionMeters += (targetComp - wState.compressionMeters) * Math.min(1, 22 * dt);
      avgCompression += wState.compressionMeters * 0.25;

      // Wheel velocity in vehicle-local frame:
      // omega x r = (0, yawRate, 0) x (lx, 0, lz) = (yawRate * lz, 0, -yawRate * lx)
      // Forward (-Z) component = vFwd + yawRate * lx
      // Right (+X) component   = vRight + yawRate * lz
      const vWheelFwd = vFwd + this.yawRate * lx;
      const vWheelRight = vRight + this.yawRate * lz;

      const wheelSteer = wCfg.isFront ? steerAngle : 0;
      wState.steerRad = wheelSteer;

      // Project wheel velocity into wheel-aligned frame (rotated by wheelSteer around +Y)
      const cosS = Math.cos(wheelSteer);
      const sinS = Math.sin(wheelSteer);
      const vLong = vWheelFwd * cosS - vWheelRight * sinS;
      const vLat = vWheelFwd * sinS + vWheelRight * cosS;

      // Regularized longitudinal slip ratio
      const wheelSurfaceSpeed = wState.angularVelocityRadS * p.tyreRadiusMeters;
      const slipDenom = Math.max(2.0, Math.abs(vLong), Math.abs(wheelSurfaceSpeed));
      const slipRatio = THREE.MathUtils.clamp((wheelSurfaceSpeed - vLong) / slipDenom, -1, 1);
      wState.slipRatio = slipRatio;

      // Wheel drive & brake torques with progressive ABS slip modulation
      const driveTorque = wCfg.isFront ? 0 : driveAxleTorqueNm * 0.5;
      const brakeBias = wCfg.isFront ? p.brakeBiasFront : 1 - p.brakeBiasFront;
      let brakeForceTarget = inputs.brake * p.maxBrakeForceN * brakeBias * 0.5;

      if (this.absEnabled && inputs.brake > 0.1 && speedMs > 3 && slipRatio < -0.06) {
        const absScale = Math.max(0.05, 1 - ((-slipRatio - 0.06) / 0.12) * 0.95);
        brakeForceTarget *= absScale;
      }

      const rollingForce =
        Math.sign(vLong) * p.rollingResistanceCoeff * surf.rollingResistanceMultiplier * normalLoadN;

      // Regularized lateral slip angle with smooth low-speed fade-in
      const wheelSpeed = Math.hypot(vLong, vLat);
      const lowSpeedFade = Math.min(1, wheelSpeed / 1.8);
      const slipAngle = Math.atan2(vLat, Math.max(1.8, Math.abs(vLong)));
      wState.slipAngleRad = slipAngle;

      // Load-sensitive grip with mild rear-bias stability (prevents snap oversteer)
      const loadSensitivity = Math.max(0.8, 1.08 - 0.00004 * normalLoadN);
      const axleGripBalance = wCfg.isFront ? 0.96 : 1.06;
      const muPeak = 1.82 * surf.frictionMultiplier * loadSensitivity * axleGripBalance;
      const maxGripN = normalLoadN * muPeak;

      // Smooth tyre force curves
      const rawFx = maxGripN * Math.sin(1.38 * Math.atan(10.0 * slipRatio));
      const rawFy = -maxGripN * lowSpeedFade * Math.sin(1.34 * Math.atan(8.2 * slipAngle));

      // Combined-slip friction ellipse clamping
      const combinedMag = Math.hypot(rawFx, rawFy);
      const scale = combinedMag > maxGripN && combinedMag > 1e-6 ? maxGripN / combinedMag : 1;
      const fWheelLong = rawFx * scale - rollingForce;
      const fWheelLat = rawFy * scale;

      wState.longitudinalForceN = fWheelLong;
      wState.lateralForceN = fWheelLat;
      wState.locked =
        inputs.brake > 0.25 &&
        Math.abs(wheelSurfaceSpeed) < Math.abs(vLong) * 0.35 &&
        speedMs > 3.5;
      wState.spinning = throttleEff > 0.35 && slipRatio > 0.22;

      // Update wheel angular velocity
      const brakeSign =
        Math.abs(wState.angularVelocityRadS) > 0.5 ? Math.sign(wState.angularVelocityRadS) : 0;
      const brakeTorque = brakeForceTarget * p.tyreRadiusMeters * brakeSign;
      const reactionTorque = fWheelLong * p.tyreRadiusMeters;
      const netWheelTorque = driveTorque - reactionTorque - brakeTorque;
      wState.angularVelocityRadS += (netWheelTorque / p.wheelInertiaKgM2) * dt;

      if (inputs.brake > 0.1 && Math.abs(vLong) < 0.4 && Math.abs(driveTorque) < 10) {
        wState.angularVelocityRadS *= 0.65;
      }
      wState.rotationRad -= wState.angularVelocityRadS * dt;

      // Rotate wheel forces back to vehicle-local frame
      const fCarFwd = fWheelLong * cosS + fWheelLat * sinS;
      const fCarRight = -fWheelLong * sinS + fWheelLat * cosS;

      sumFx += fCarFwd;
      sumFz += fCarRight;

      // Yaw torque around CG (+Y): tau_y = lz * fCarRight + lx * fCarFwd
      sumYawTorque += lx * fCarFwd + lz * fCarRight;
    }

    // Subtle aerodynamic/chassis yaw damping for high-speed stability
    const yawDampingTorque = -this.yawRate * (120 + speedMs * 4.5);
    const totalYawTorque = sumYawTorque + yawDampingTorque;
    this.lastYawTorqueNm = totalYawTorque;

    // Integrate vehicle-local accelerations to world velocity
    const aFwd = sumFx / p.massKg;
    const aRight = sumFz / p.massKg;
    this.longAccel = aFwd;
    this.latAccel = aRight;

    const aWorldX = aFwd * fwdX + aRight * rightX;
    const aWorldZ = aFwd * fwdZ + aRight * rightZ;

    this.velX += aWorldX * dt;
    this.velZ += aWorldZ * dt;

    if (speedMs < 0.35 && inputs.throttle < 0.05 && inputs.brake > 0.1) {
      this.velX = 0;
      this.velZ = 0;
      this.yawRate = 0;
    }

    this.yawRate += (totalYawTorque / p.yawInertiaKgM2) * dt;
    if (speedMs < 1.0 && Math.abs(steerAngle) < 0.01) {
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
  }

  private buildTelemetry(alpha: number): VehicleTelemetryState {
    const lerp = (a: number, b: number) => a + (b - a) * alpha;
    const speedMs = this.getSpeedMs();
    const surface: PhysicsSurfaceType = this.wheels.fl.surface;

    return {
      position: [
        lerp(this.prevPosX, this.posX),
        lerp(this.prevPosY, this.posY),
        lerp(this.prevPosZ, this.posZ),
      ],
      yaw: lerp(this.prevYaw, this.yaw),
      speedMs,
      speedKmh: speedMs * 3.6,
      rpm: this.rpm,
      gear: this.gear,
      throttle: this.lastInputs.throttle,
      brake: this.lastInputs.brake,
      steer: this.lastInputs.steer,
      pitchRad: lerp(this.prevPitchRad, this.pitchRad),
      rollRad: lerp(this.prevRollRad, this.rollRad),
      downforceN: this.lastDownforceN,
      dragN: this.lastDragN,
      lateralG: this.latAccel / GRAVITY,
      longitudinalG: this.longAccel / GRAVITY,
      surface,
      transmissionMode: this.transmissionMode,
      absEnabled: this.absEnabled,
      tcEnabled: this.tcEnabled,
      wheels: this.wheels,
    };
  }
}
