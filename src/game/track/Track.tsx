import { memo, useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import type { InspectionCameraMode } from '@/data/gameConfig';
import {
  type ChaseRuntimeState,
  updateDrivenCamera,
} from '@/game/engine/CameraRig';
import { InputManager } from '@/game/physics/InputManager';
import { VehiclePhysicsEngine } from '@/game/physics/VehiclePhysicsEngine';
import { AIManager } from '@/game/ai/AIManager';
import { FormulaCar } from '@/game/vehicle/FormulaCar';
import {
  type BrakeLightState,
  updateBrakeLightMaterial,
} from '@/game/vehicle/VehicleMaterials';
import type { VehicleRigRefs } from '@/game/vehicle/types';
import {
  liveSyncDiagnostics,
  liveVehiclePose,
  useSessionStore,
} from '@/store/useSessionStore';
import { useSettingsStore } from '@/store/useSettingsStore';
import { useQuickRaceStore } from '@/store/useQuickRaceStore';
import { audioManager } from '@/game/audio/AudioManager';
import { RaceSessionController } from '@/game/race/RaceSessionController';
import { PitLane } from './PitLane';
import { RacingLine3D } from './RacingLine3D';
import { StartLightsGantry } from './StartLightsGantry';
import { TrackBarriers } from './TrackBarriers';
import { buildTrackData } from './TrackBuilder';
import { TRACK_CONFIG } from './TrackConfig';
import { TrackEnvironment } from './TrackEnvironment';
import { TrackKerbs } from './TrackKerbs';
import { TrackSurface } from './TrackSurface';

const CAMERA_CYCLE_ORDER: InspectionCameraMode[] = [
  'cockpit',
  'chase',
  'car-inspection',
  'main-straight',
  'hairpin',
  'pit-lane',
  'overview',
];

/**
 * Complete 3D Grand Prix circuit assembly & single authoritative simulation-to-render
 * coordinator. Executes in strict order every frame:
 *   1. Read input -> 2. Fixed-timestep physics -> 3. Authoritative render pose ->
 *   4. Apply vehicle transforms -> 5. updateMatrixWorld -> 6. Update camera ->
 *   7. Auxiliary displays & diagnostics -> 8. Throttled HUD telemetry.
 */
export interface TrackProps {
  sessionMode?: 'free-practice' | 'quick-race';
}

export const Track = memo(function Track({ sessionMode = 'free-practice' }: TrackProps) {
  const trackData = useMemo(() => buildTrackData(TRACK_CONFIG), []);
  const carRef = useRef<VehicleRigRefs>(null);

  const isPaused = useSessionStore((s) => s.isPaused);
  const resetSignal = useSessionStore((s) => s.resetSignal);
  const skipCinematicSignal = useSessionStore((s) => s.skipCinematicSignal);
  const setTelemetry = useSessionStore((s) => s.setTelemetry);
  const setRaceState = useSessionStore((s) => s.setRaceState);
  const setRaceSnapshot = useSessionStore((s) => s.setRaceSnapshot);
  const setIsPaused = useSessionStore((s) => s.setIsPaused);
  const setInspectionCamera = useSessionStore((s) => s.setInspectionCamera);

  const transmissionMode = useSettingsStore((s) => s.transmissionMode);
  const absEnabled = useSettingsStore((s) => s.absEnabled);
  const tcEnabled = useSettingsStore((s) => s.tcEnabled);
  const steeringSensitivity = useSettingsStore((s) => s.steeringSensitivity);
  const assistPreset = useSettingsStore((s) => s.assistPreset);
  const steeringAssist = useSettingsStore((s) => s.steeringAssist);
  const brakingAssist = useSettingsStore((s) => s.brakingAssist);
  const throttleAssist = useSettingsStore((s) => s.throttleAssist);
  const stabilityControl = useSettingsStore((s) => s.stabilityControl);
  const assistStrength = useSettingsStore((s) => s.assistStrength);
  const assistManualOverride = useSettingsStore((s) => s.assistManualOverride);
  const aiEnabled = useSettingsStore((s) => s.aiEnabled);
  const aiOpponentCount = useSettingsStore((s) => s.aiOpponentCount);
  const aiDifficulty = useSettingsStore((s) => s.aiDifficulty);
  const playerGridPosition = useSettingsStore((s) => s.playerGridPosition);
  const aiMistakesEnabled = useSettingsStore((s) => s.aiMistakesEnabled);
  const mirrorQuality = useSettingsStore((s) => s.mirrorQuality);

  const physics = useMemo(() => new VehiclePhysicsEngine(trackData), [trackData]);
  const aiManager = useMemo(
    () =>
      new AIManager(trackData, {
        enabled: useSettingsStore.getState().aiEnabled,
        opponentCount: useSettingsStore.getState().aiOpponentCount,
        difficulty: useSettingsStore.getState().aiDifficulty,
        playerGridSlot: useSettingsStore.getState().playerGridPosition,
        mistakesEnabled: useSettingsStore.getState().aiMistakesEnabled,
      }),
    [trackData],
  );
  const qrConfig = useQuickRaceStore();
  const raceController = useMemo(() => {
    if (sessionMode !== 'quick-race') return null;
    const ctrl = new RaceSessionController(
      useQuickRaceStore.getState().laps,
      useQuickRaceStore.getState().cinematicIntroEnabled,
    );
    ctrl.onLightLit = () => audioManager.playStartLightCue();
    ctrl.onLightsOut = () => audioManager.playLightsOutCue();
    return ctrl;
  }, [sessionMode]);
  const aiMetaMap = useMemo(() => {
    const map = new Map<string, { teamName: string }>();
    for (const opp of aiManager.getOpponents()) {
      map.set(opp.driver.profile.id, { teamName: opp.driver.profile.teamName });
    }
    return map;
  }, [aiManager]);
  const cineTargetPosRef = useRef(new THREE.Vector3());
  const cineLookRef = useRef(new THREE.Vector3());
  const aiCarRefs = useRef<Array<VehicleRigRefs | null>>([]);
  const playerBrakeStateRef = useRef<BrakeLightState>({ active: false, intensity: 0.06 });
  const aiBrakeStatesRef = useRef<BrakeLightState[]>([]);
  const inputManager = useMemo(() => new InputManager(), []);
  const hudTimerRef = useRef(0);
  const renderFrameRef = useRef(0);
  const camForwardRef = useRef(new THREE.Vector3());
  const camUpRef = useRef(new THREE.Vector3());
  const mirrorPosRef = useRef(new THREE.Vector3());
  const mirrorQuatRef = useRef(new THREE.Quaternion());
  const mirrorCamLeft = useMemo(() => new THREE.PerspectiveCamera(42, 2.3, 0.25, 220), []);
  const mirrorCamRight = useMemo(() => new THREE.PerspectiveCamera(42, 2.3, 0.25, 220), []);

  const mirrorTargets = useMemo(() => {
    if (mirrorQuality === 'off') return null;
    const [w, h] =
      mirrorQuality === 'high' ? [384, 168] : mirrorQuality === 'medium' ? [256, 112] : [144, 64];
    const left = new THREE.WebGLRenderTarget(w, h, { depthBuffer: true });
    const right = new THREE.WebGLRenderTarget(w, h, { depthBuffer: true });
    left.texture.wrapS = THREE.RepeatWrapping;
    left.texture.repeat.x = -1;
    left.texture.offset.x = 1;
    right.texture.wrapS = THREE.RepeatWrapping;
    right.texture.repeat.x = -1;
    right.texture.offset.x = 1;
    return { left, right };
  }, [mirrorQuality]);

  useEffect(() => {
    return () => {
      mirrorTargets?.left.dispose();
      mirrorTargets?.right.dispose();
    };
  }, [mirrorTargets]);
  const chaseStateRef = useRef<ChaseRuntimeState>({
    initialized: false,
    yaw: trackData.carSpawn.rotationY,
    speedOffset: 0,
  });

  useEffect(() => {
    physics.setTransmissionMode(transmissionMode);
  }, [physics, transmissionMode]);

  useEffect(() => {
    physics.setAssists(absEnabled, tcEnabled);
  }, [physics, absEnabled, tcEnabled]);

  useEffect(() => {
    physics.setDrivingAssistSettings({
      preset: assistPreset,
      steering: steeringAssist,
      braking: brakingAssist,
      throttle: throttleAssist,
      stabilityControl,
      correctionStrength: assistStrength,
      manualOverride: assistManualOverride,
    });
  }, [
    physics,
    assistPreset,
    steeringAssist,
    brakingAssist,
    throttleAssist,
    stabilityControl,
    assistStrength,
    assistManualOverride,
  ]);

  useEffect(() => {
    inputManager.setSteeringSensitivity(steeringSensitivity);
  }, [inputManager, steeringSensitivity]);

  useEffect(() => {
    const rebuilt = aiManager.updateSettings({
      enabled: aiEnabled,
      opponentCount: aiOpponentCount,
      difficulty: aiDifficulty,
      playerGridSlot: playerGridPosition,
      mistakesEnabled: aiMistakesEnabled,
    });
    if (rebuilt) {
      const pSpawn = aiManager.getPlayerSpawn();
      physics.setGridSpawn(pSpawn.position, pSpawn.rotationY);
      physics.resetToGrid();
      inputManager.reset();
      chaseStateRef.current.initialized = false;
      setRaceState([], [], []);
    }
  }, [
    aiManager,
    physics,
    inputManager,
    setRaceState,
    aiEnabled,
    aiOpponentCount,
    aiDifficulty,
    playerGridPosition,
    aiMistakesEnabled,
  ]);

  useEffect(() => {
    if (!raceController) return;
    raceController.registerAiReactions(
      aiManager.getOpponents().map((o) => ({
        id: o.driver.profile.id,
        reactionSpeed: o.driver.profile.reactionSpeed,
      })),
      aiDifficulty,
    );
    setInspectionCamera(qrConfig.startingCamera);
    setRaceSnapshot(raceController.getSnapshot());
  }, [raceController, aiManager, aiDifficulty, qrConfig.startingCamera, setInspectionCamera, setRaceSnapshot]);

  useEffect(() => {
    if (skipCinematicSignal > 0 && raceController) {
      raceController.skipCinematic();
      setRaceSnapshot(raceController.getSnapshot());
    }
  }, [skipCinematicSignal, raceController, setRaceSnapshot]);

  useEffect(() => {
    if (raceController) {
      raceController.setPaused(isPaused);
    }
  }, [isPaused, raceController]);

  useEffect(() => {
    if (resetSignal > 0) {
      const pSpawn = aiManager.getPlayerSpawn();
      physics.setGridSpawn(pSpawn.position, pSpawn.rotationY);
      physics.resetToGrid();
      aiManager.resetAll();
      inputManager.reset();
      chaseStateRef.current.initialized = false;
      if (raceController) {
        raceController.reset(qrConfig.laps, qrConfig.cinematicIntroEnabled);
        raceController.registerAiReactions(
          aiManager.getOpponents().map((o) => ({
            id: o.driver.profile.id,
            reactionSpeed: o.driver.profile.reactionSpeed,
          })),
          aiDifficulty,
        );
        setRaceSnapshot(raceController.getSnapshot());
      }
    }
  }, [physics, aiManager, inputManager, resetSignal, raceController, qrConfig.laps, qrConfig.cinematicIntroEnabled, aiDifficulty, setRaceSnapshot]);

  useEffect(() => {
    inputManager.setCallbacks({
      onUpshift: () => physics.upshift(),
      onDownshift: () => physics.downshift(),
      onReset: () => {
        const pSpawn = aiManager.getPlayerSpawn();
        physics.setGridSpawn(pSpawn.position, pSpawn.rotationY);
        physics.resetToGrid();
        aiManager.resetAll();
        inputManager.reset();
        chaseStateRef.current.initialized = false;
      },
      onCameraCycle: () => {
        const current = useSessionStore.getState().inspectionCamera;
        const idx = CAMERA_CYCLE_ORDER.indexOf(current);
        const next = CAMERA_CYCLE_ORDER[(idx + 1) % CAMERA_CYCLE_ORDER.length];
        chaseStateRef.current.initialized = false;
        setInspectionCamera(next);
      },
      onPauseToggle: () => {
        setIsPaused(!useSessionStore.getState().isPaused);
      },
      onDeveloperToggle: () => {
        const current = useSettingsStore.getState().developerMode;
        useSettingsStore.getState().setDeveloperMode(!current);
      },
    });
    return inputManager.attach();
  }, [inputManager, physics, setInspectionCamera, setIsPaused]);

  useEffect(() => {
    const { position, rotationY } = trackData.carSpawn;
    liveVehiclePose.position = [...position];
    liveVehiclePose.yaw = rotationY;
    liveVehiclePose.pitchRad = 0;
    liveVehiclePose.rollRad = 0;
    liveVehiclePose.speedMs = 0;
    liveVehiclePose.longitudinalG = 0;
    liveVehiclePose.lateralG = 0;
  }, [trackData]);

  useFrame(({ gl, scene, camera }, delta) => {
    const sessionState = useSessionStore.getState();
    const settingsState = useSettingsStore.getState();

    if (isPaused) {
      updateDrivenCamera(
        camera,
        carRef.current,
        liveVehiclePose,
        sessionState.inspectionCamera,
        0,
        chaseStateRef.current,
        settingsState.cockpitFov,
        settingsState.chaseFov,
        settingsState.chaseFixedDistance,
      );
      return;
    }

    renderFrameRef.current += 1;

    // 1. Read input
    const inputs = inputManager.sample(delta, physics.getSpeedMs() * 3.6);

    // 2. Advance fixed-timestep physics (with Quick Race grid-hold enforcement before lights out)
    if (raceController) {
      physics.setGridHold(raceController.isPlayerGridHoldActive());
      for (const opp of aiManager.getOpponents()) {
        opp.driver.physics.setGridHold(raceController.isAiGridHoldActive(opp.driver.profile.id));
      }
    } else {
      physics.setGridHold(false);
    }
    const state = physics.stepFrame(delta, inputs);
    aiManager.step(delta, physics, state, raceController);
    const raceSnap = raceController
      ? raceController.step(delta, aiManager.getStandings(), aiMetaMap)
      : null;

    // 3. Calculate single authoritative render pose (interpolated vs raw diagnostic mode)
    const useRaw = sessionState.syncRenderMode === 'raw';
    const renderPos = useRaw ? state.rawPosition : state.position;

    liveVehiclePose.position[0] = renderPos[0];
    liveVehiclePose.position[1] = renderPos[1];
    liveVehiclePose.position[2] = renderPos[2];
    liveVehiclePose.quaternion[0] = state.quaternion[0];
    liveVehiclePose.quaternion[1] = state.quaternion[1];
    liveVehiclePose.quaternion[2] = state.quaternion[2];
    liveVehiclePose.quaternion[3] = state.quaternion[3];
    liveVehiclePose.yaw = state.yaw;
    liveVehiclePose.pitchRad = state.pitchRad;
    liveVehiclePose.rollRad = state.rollRad;
    liveVehiclePose.speedMs = state.speedMs;
    liveVehiclePose.longitudinalG = state.longitudinalG;
    liveVehiclePose.lateralG = state.lateralG;

    // 4. Apply visual vehicle transforms & 5. Update world matrices
    const rig = carRef.current;
    if (rig) {
      if (rig.chassisRoot) {
        rig.chassisRoot.position.set(renderPos[0], renderPos[1], renderPos[2]);
        if (useRaw) {
          rig.chassisRoot.rotation.set(state.pitchRad, state.yaw, state.rollRad, 'YXZ');
        } else {
          rig.chassisRoot.quaternion.set(
            state.quaternion[0],
            state.quaternion[1],
            state.quaternion[2],
            state.quaternion[3],
          );
        }
        rig.chassisRoot.updateMatrixWorld(true);
      }
      if (rig.frontLeftSteer) {
        rig.frontLeftSteer.rotation.y = state.wheels.fl.steerRad;
      }
      if (rig.frontRightSteer) {
        rig.frontRightSteer.rotation.y = state.wheels.fr.steerRad;
      }
      (['fl', 'fr', 'rl', 'rr'] as const).forEach((id) => {
        const spinGroup = rig.wheelSpin[id];
        if (spinGroup) {
          spinGroup.rotation.x = state.wheels[id].rotationRad;
          spinGroup.position.y = state.wheels[id].compressionMeters - 0.02;
        }
      });
      if (rig.steeringWheel) {
        rig.steeringWheel.rotation.z = state.steer * 1.35;
        const updateDisplay = rig.steeringWheel.userData.updateTelemetry as
          | ((speedKmh: number, gear: number, rpm: number) => void)
          | undefined;
        updateDisplay?.(state.speedKmh, state.gear, state.rpm);
      }
      updateBrakeLightMaterial(
        rig.brakeLightMaterial,
        state.brake,
        delta,
        settingsState.rearBrakingIndicatorsEnabled,
        playerBrakeStateRef.current,
      );
    }

    // 4b. Apply visual transforms to AI opponent cars
    const opps = aiManager.getOpponents();
    for (let i = 0; i < opps.length; i++) {
      const opp = opps[i];
      const aiRig = aiCarRefs.current[i];
      if (!aiRig) continue;
      const aiState = opp.telemetry;
      if (aiRig.chassisRoot) {
        aiRig.chassisRoot.position.set(
          aiState.position[0],
          aiState.position[1],
          aiState.position[2],
        );
        aiRig.chassisRoot.quaternion.set(
          aiState.quaternion[0],
          aiState.quaternion[1],
          aiState.quaternion[2],
          aiState.quaternion[3],
        );
        aiRig.chassisRoot.updateMatrixWorld(true);
      }
      if (aiRig.frontLeftSteer) aiRig.frontLeftSteer.rotation.y = aiState.wheels.fl.steerRad;
      if (aiRig.frontRightSteer) aiRig.frontRightSteer.rotation.y = aiState.wheels.fr.steerRad;
      (['fl', 'fr', 'rl', 'rr'] as const).forEach((id) => {
        const spinGroup = aiRig.wheelSpin[id];
        if (spinGroup) {
          spinGroup.rotation.x = aiState.wheels[id].rotationRad;
          spinGroup.position.y = aiState.wheels[id].compressionMeters - 0.02;
        }
      });
      if (!aiBrakeStatesRef.current[i]) {
        aiBrakeStatesRef.current[i] = { active: false, intensity: 0.06 };
      }
      updateBrakeLightMaterial(
        aiRig.brakeLightMaterial,
        aiState.brake,
        delta,
        settingsState.rearBrakingIndicatorsEnabled,
        aiBrakeStatesRef.current[i],
      );
    }

    // 6. Synchronously update camera (or Quick Race pre-start cinematic camera)
    const inCinematic =
      raceSnap !== null &&
      (raceSnap.phase === 'PRE_RACE_CINEMATIC' ||
        raceSnap.phase === 'GRID_PRESENTATION' ||
        raceSnap.phase === 'PLAYER_CAMERA_TRANSITION');

    if (inCinematic && raceSnap) {
      camera.up.set(0, 1, 0);
      if (camera instanceof THREE.PerspectiveCamera && (camera.near !== 0.25 || camera.far !== 3500)) {
        camera.near = 0.25;
        camera.far = 3500;
        camera.updateProjectionMatrix();
      }
      const sf = trackData.startFinishLine;
      if (raceSnap.phase === 'PRE_RACE_CINEMATIC') {
        const t = raceSnap.phaseElapsedSec / 4.0;
        const flyDist = (0.04 + t * 0.35) * trackData.totalLength;
        const p = trackData.getPositionAtDistance(flyDist);
        const dir = trackData.getDirectionAtDistance(flyDist);
        camera.position.set(p.x - dir.x * 55 + 24, 34 - t * 8, p.z - dir.z * 55 + 24);
        cineLookRef.current.set(p.x + dir.x * 35, 1.5, p.z + dir.z * 35);
        camera.lookAt(cineLookRef.current);
      } else if (raceSnap.phase === 'GRID_PRESENTATION') {
        const t = raceSnap.phaseElapsedSec / 3.0;
        const pSlot = aiManager.getPlayerSpawn().position;
        camera.position.set(
          sf.position.x - sf.direction.x * (14 + t * 28) + 9,
          3.8 + t * 2.2,
          sf.position.z - sf.direction.z * (14 + t * 28) + 12,
        );
        cineLookRef.current.set(pSlot[0], 0.9, pSlot[2]);
        camera.lookAt(cineLookRef.current);
      } else {
        // PLAYER_CAMERA_TRANSITION smoothly settles behind player car
        const alpha = Math.min(1, raceSnap.phaseElapsedSec / 1.1);
        const fwdX = -Math.sin(liveVehiclePose.yaw);
        const fwdZ = -Math.cos(liveVehiclePose.yaw);
        cineTargetPosRef.current.set(
          liveVehiclePose.position[0] - fwdX * 5.35,
          liveVehiclePose.position[1] + 2.24,
          liveVehiclePose.position[2] - fwdZ * 5.35,
        );
        camera.position.lerp(cineTargetPosRef.current, Math.min(1, alpha * 0.25 + 0.08));
        cineLookRef.current.set(
          liveVehiclePose.position[0] + fwdX * 14,
          liveVehiclePose.position[1] + 0.9,
          liveVehiclePose.position[2] + fwdZ * 14,
        );
        camera.lookAt(cineLookRef.current);
        chaseStateRef.current.initialized = false;
      }
    } else {
      gl.setScissorTest(false);
      gl.setRenderTarget(null);
      updateDrivenCamera(
        camera,
        rig,
        liveVehiclePose,
        sessionState.inspectionCamera,
        delta,
        chaseStateRef.current,
        settingsState.cockpitFov,
        settingsState.chaseFov,
        settingsState.chaseFixedDistance,
      );
    }

    // 6b. Update telemetry-driven racing audio without allocating per-frame objects
    camera.getWorldDirection(camForwardRef.current);
    camUpRef.current.set(0, 1, 0).applyQuaternion(camera.quaternion);
    audioManager.updateFromTelemetry(
      state,
      sessionState.inspectionCamera,
      camera.position,
      camForwardRef.current,
      camUpRef.current,
      delta,
    );
    if (opps.length > 0) {
      const pw = physics.getWorldState();
      audioManager.updateOpponents(
        opps.map((o) => {
          const ow = o.driver.physics.getWorldState();
          return {
            posX: ow.posX,
            posY: ow.posY,
            posZ: ow.posZ,
            velX: ow.velX,
            velZ: ow.velZ,
            rpm: o.telemetry.rpm,
            throttle: o.telemetry.throttle,
            brake: o.telemetry.brake,
            speedMs: o.telemetry.speedMs,
          };
        }),
        camera.position,
        { x: pw.velX, y: 0, z: pw.velZ },
      );
    }

    // 6c. Functional cockpit side mirrors (only in cockpit camera when enabled)
    if (
      rig?.mirrorLeftMaterial &&
      rig?.mirrorRightMaterial &&
      rig.mirrorCameraLeft &&
      rig.mirrorCameraRight
    ) {
      const mirrorsActive =
        sessionState.inspectionCamera === 'cockpit' && mirrorTargets !== null;
      if (mirrorsActive && mirrorTargets) {
        const cadence =
          settingsState.mirrorQuality === 'high'
            ? 1
            : settingsState.mirrorQuality === 'medium'
              ? 2
              : 3;
        if (renderFrameRef.current % cadence === 0) {
          rig.mirrorLeftMaterial.visible = false;
          rig.mirrorRightMaterial.visible = false;

          rig.mirrorCameraLeft.getWorldPosition(mirrorPosRef.current);
          rig.mirrorCameraLeft.getWorldQuaternion(mirrorQuatRef.current);
          mirrorCamLeft.position.copy(mirrorPosRef.current);
          mirrorCamLeft.quaternion.copy(mirrorQuatRef.current);
          mirrorCamLeft.updateMatrixWorld();

          rig.mirrorCameraRight.getWorldPosition(mirrorPosRef.current);
          rig.mirrorCameraRight.getWorldQuaternion(mirrorQuatRef.current);
          mirrorCamRight.position.copy(mirrorPosRef.current);
          mirrorCamRight.quaternion.copy(mirrorQuatRef.current);
          mirrorCamRight.updateMatrixWorld();

          const prevTarget = gl.getRenderTarget();
          gl.setRenderTarget(mirrorTargets.left);
          gl.clear();
          gl.render(scene, mirrorCamLeft);
          gl.setRenderTarget(mirrorTargets.right);
          gl.clear();
          gl.render(scene, mirrorCamRight);
          gl.setRenderTarget(prevTarget);

          rig.mirrorLeftMaterial.visible = true;
          rig.mirrorRightMaterial.visible = true;
          if (rig.mirrorLeftMaterial.map !== mirrorTargets.left.texture) {
            rig.mirrorLeftMaterial.map = mirrorTargets.left.texture;
            rig.mirrorLeftMaterial.color.set('#ffffff');
            rig.mirrorLeftMaterial.needsUpdate = true;
          }
          if (rig.mirrorRightMaterial.map !== mirrorTargets.right.texture) {
            rig.mirrorRightMaterial.map = mirrorTargets.right.texture;
            rig.mirrorRightMaterial.color.set('#ffffff');
            rig.mirrorRightMaterial.needsUpdate = true;
          }
        }
      } else if (rig.mirrorLeftMaterial.map !== null) {
        rig.mirrorLeftMaterial.map = null;
        rig.mirrorLeftMaterial.color.set('#94a3b8');
        rig.mirrorLeftMaterial.needsUpdate = true;
        rig.mirrorRightMaterial.map = null;
        rig.mirrorRightMaterial.color.set('#94a3b8');
        rig.mirrorRightMaterial.needsUpdate = true;
      }
    }

    // 7. Update runtime synchronization diagnostics
    liveSyncDiagnostics.renderFrame = renderFrameRef.current;
    liveSyncDiagnostics.physicsTick = state.physicsTick;
    liveSyncDiagnostics.substepsThisFrame = state.substepsThisFrame;
    liveSyncDiagnostics.fixedDt = state.fixedDt;
    liveSyncDiagnostics.renderDelta = delta;
    liveSyncDiagnostics.accumulator = state.accumulator;
    liveSyncDiagnostics.alpha = state.alpha;
    liveSyncDiagnostics.prevPhysicsPos = state.prevPosition;
    liveSyncDiagnostics.currPhysicsPos = state.rawPosition;
    liveSyncDiagnostics.interpRenderPos = state.position;
    if (rig?.chassisRoot) {
      liveSyncDiagnostics.actualChassisPos = [
        rig.chassisRoot.position.x,
        rig.chassisRoot.position.y,
        rig.chassisRoot.position.z,
      ];
    }
    liveSyncDiagnostics.cameraWorldPos = [
      camera.position.x,
      camera.position.y,
      camera.position.z,
    ];
    liveSyncDiagnostics.speedKmh = state.speedKmh;
    liveSyncDiagnostics.frameTimeMs = delta * 1000;

    // 8. Throttled HUD telemetry updates (~20 Hz, isolated from GameCanvas)
    hudTimerRef.current += delta;
    if (hudTimerRef.current >= 0.05) {
      hudTimerRef.current = 0;
      setTelemetry(state);
      if (raceSnap) {
        setRaceSnapshot(raceSnap);
      }
      if (opps.length > 0) {
        setRaceState(
          aiManager.getStandings(),
          aiManager.getMinimapDots(),
          settingsState.aiDebugEnabled ? opps.map((o) => o.debug) : [],
        );
      }
    }
  });

  const playerSpawn = aiManager.getPlayerSpawn();
  const aiOpponents = aiManager.getOpponents();

  return (
    <group name="apex-valley-circuit">
      <TrackEnvironment />
      <TrackSurface trackData={trackData} />
      <RacingLine3D trackData={trackData} />
      <TrackKerbs trackData={trackData} />
      <TrackBarriers trackData={trackData} />
      <PitLane trackData={trackData} />
      {sessionMode === 'quick-race' && <StartLightsGantry trackData={trackData} />}
      <FormulaCar
        ref={carRef}
        initialPosition={playerSpawn.position}
        initialRotationY={playerSpawn.rotationY}
      />
      {aiOpponents.map((opp, idx) => {
        const slot =
          trackData.startingGrid[opp.gridSlot - 1] ?? trackData.carSpawn;
        return (
          <FormulaCar
            key={opp.driver.profile.id}
            ref={(el) => {
              aiCarRefs.current[idx] = el;
            }}
            initialPosition={slot.position}
            initialRotationY={slot.rotationY}
            livery={{
              primaryColor: opp.driver.profile.primaryColor,
              accentColor: opp.driver.profile.accentColor,
            }}
          />
        );
      })}
    </group>
  );
});
