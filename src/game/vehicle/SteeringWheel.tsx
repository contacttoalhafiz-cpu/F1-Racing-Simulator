import { type RefObject, useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { VEHICLE_CONFIG } from './VehicleConfig';
import type { VehicleMaterialSet } from './VehicleMaterials';

interface SteeringWheelProps {
  materials: VehicleMaterialSet;
  steeringWheelRef?: RefObject<THREE.Group>;
}

function drawDashCanvas(
  ctx: CanvasRenderingContext2D,
  speedKmh: number,
  gear: number,
  rpm: number,
): void {
  ctx.fillStyle = '#090f1d';
  ctx.fillRect(0, 0, 512, 256);

  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 6;
  ctx.strokeRect(6, 6, 500, 244);

  // Top telemetry header bar
  ctx.fillStyle = '#111c33';
  ctx.fillRect(10, 10, 492, 46);

  ctx.fillStyle = '#38bdf8';
  ctx.font = 'bold 26px monospace';
  ctx.textAlign = 'left';
  ctx.fillText('AV-01', 24, 42);

  ctx.fillStyle = '#10b981';
  ctx.textAlign = 'right';
  ctx.fillText(`${Math.round(rpm)} RPM`, 488, 42);

  // Center Gear Indicator
  const gearLabel = gear === -1 ? 'R' : gear === 0 ? 'N' : String(gear);
  ctx.fillStyle = gear === -1 ? '#f59e0b' : '#f8fafc';
  ctx.font = 'bold 104px monospace';
  ctx.textAlign = 'center';
  ctx.fillText(gearLabel, 256, 156);

  // Speed & Lap readout
  ctx.fillStyle = '#cbd5e1';
  ctx.font = 'bold 34px monospace';
  ctx.fillText(`${String(Math.round(speedKmh)).padStart(3, '0')} KM/H`, 256, 214);

  ctx.fillStyle = '#f59e0b';
  ctx.font = 'bold 22px monospace';
  ctx.textAlign = 'left';
  ctx.fillText('SIM', 24, 214);

  ctx.fillStyle = '#64748b';
  ctx.textAlign = 'right';
  ctx.fillText('DRS', 488, 214);
}

const LED_COLORS = [
  '#22c55e',
  '#22c55e',
  '#22c55e',
  '#22c55e',
  '#ef4444',
  '#ef4444',
  '#ef4444',
  '#ef4444',
  '#3b82f6',
  '#3b82f6',
  '#3b82f6',
];

const ROTARY_COLORS = ['#ef4444', '#eab308', '#38bdf8'];

/**
 * Modern Formula steering wheel assembly with sculpted grips, live digital display,
 * RPM LED shift bar, rotary encoders, push buttons, paddle shifters, and centered rotation pivot.
 */
export function SteeringWheel({ materials, steeringWheelRef }: SteeringWheelProps) {
  const { dashCanvas, dashCtx, dashTexture } = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      drawDashCanvas(ctx, 0, 1, 3800);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return { dashCanvas: canvas, dashCtx: ctx, dashTexture: tex };
  }, []);

  const ledMaterials = useMemo(
    () =>
      LED_COLORS.map(
        (color) =>
          new THREE.MeshStandardMaterial({
            color,
            emissive: color,
            emissiveIntensity: 0.1,
          }),
      ),
    [],
  );

  const lastStateRef = useRef({ speed: -1, gear: -99, litCount: -1 });
  const { steeringWheelPivot, steeringWheelTiltRad } = VEHICLE_CONFIG.mounts;

  useEffect(() => {
    const pivot = steeringWheelRef?.current;
    if (pivot && dashCtx) {
      pivot.userData.updateTelemetry = (speedKmh: number, gear: number, rpm: number) => {
        const roundedSpeed = Math.round(speedKmh);
        const rpmFrac = Math.max(0, Math.min(1, (rpm - 6500) / (12800 - 6500)));
        const litCount = Math.round(rpmFrac * LED_COLORS.length);

        const prev = lastStateRef.current;
        if (prev.speed !== roundedSpeed || prev.gear !== gear || prev.litCount !== litCount) {
          prev.speed = roundedSpeed;
          prev.gear = gear;
          prev.litCount = litCount;

          drawDashCanvas(dashCtx, roundedSpeed, gear, rpm);
          dashTexture.needsUpdate = true;

          for (let i = 0; i < ledMaterials.length; i++) {
            ledMaterials[i].emissiveIntensity = i < litCount ? 1.1 : 0.08;
          }
        }
      };
    }

    return () => {
      if (pivot) {
        delete pivot.userData.updateTelemetry;
      }
    };
  }, [steeringWheelRef, dashCtx, dashTexture, dashCanvas, ledMaterials]);

  useEffect(() => {
    return () => {
      dashTexture.dispose();
      ledMaterials.forEach((m) => m.dispose());
    };
  }, [dashTexture, ledMaterials]);

  return (
    <group
      position={steeringWheelPivot}
      rotation={[steeringWheelTiltRad, 0, 0]}
      name="steering-wheel-mount"
    >
      {/* Steering column shaft extending forward to footwell bulkhead */}
      <mesh position={[0, 0, -0.11]} rotation={[Math.PI / 2, 0, 0]} material={materials.carbon}>
        <cylinderGeometry args={[0.02, 0.024, 0.22, 12]} />
      </mesh>

      {/* Independent rotatable steering wheel pivot */}
      <group ref={steeringWheelRef} name="steering-wheel-pivot">
        {/* Main carbon face plate */}
        <mesh material={materials.carbon}>
          <boxGeometry args={[0.25, 0.135, 0.022]} />
        </mesh>

        {/* Upper eyebrow shroud for RPM LEDs */}
        <mesh position={[0, 0.068, 0.004]} material={materials.carbonGloss}>
          <boxGeometry args={[0.17, 0.02, 0.026]} />
        </mesh>

        {/* Left & Right sculpted ergonomic grips */}
        {([-1, 1] as const).map((side) => (
          <group key={`grip-${side}`} position={[side * 0.13, 0, 0.004]}>
            <mesh material={materials.cockpitPadding}>
              <boxGeometry args={[0.034, 0.135, 0.034]} />
            </mesh>
            <mesh position={[-side * 0.012, 0.062, 0]} rotation={[0, 0, side * 0.35]} material={materials.cockpitPadding}>
              <boxGeometry args={[0.032, 0.03, 0.032]} />
            </mesh>
            <mesh position={[-side * 0.012, -0.062, 0]} rotation={[0, 0, -side * 0.35]} material={materials.cockpitPadding}>
              <boxGeometry args={[0.032, 0.03, 0.032]} />
            </mesh>
          </group>
        ))}

        {/* Live digital telemetry display */}
        <mesh position={[0, 0.014, 0.013]}>
          <planeGeometry args={[0.125, 0.064]} />
          <meshStandardMaterial map={dashTexture} roughness={0.22} />
        </mesh>

        {/* RPM indicator LED strip */}
        {ledMaterials.map((mat, idx) => (
          <mesh key={idx} position={[-0.05 + idx * 0.01, 0.068, 0.018]} material={mat}>
            <boxGeometry args={[0.007, 0.007, 0.005]} />
          </mesh>
        ))}

        {/* Three lower rotary dials */}
        {[-0.052, 0, 0.052].map((rx, idx) => (
          <mesh
            key={idx}
            position={[rx, -0.042, 0.015]}
            rotation={[Math.PI / 2, 0, 0]}
          >
            <cylinderGeometry args={[0.011, 0.011, 0.012, 12]} />
            <meshStandardMaterial color={ROTARY_COLORS[idx]} roughness={0.35} metalness={0.4} />
          </mesh>
        ))}

        {/* Left & Right thumb buttons */}
        <mesh position={[-0.088, 0.028, 0.014]} material={materials.ledAccent}>
          <cylinderGeometry args={[0.007, 0.007, 0.008, 10]} />
        </mesh>
        <mesh position={[0.088, 0.028, 0.014]} material={materials.steeringDisplay}>
          <cylinderGeometry args={[0.007, 0.007, 0.008, 10]} />
        </mesh>
        <mesh position={[-0.088, -0.005, 0.014]} material={materials.bodyWhite}>
          <cylinderGeometry args={[0.006, 0.006, 0.008, 10]} />
        </mesh>
        <mesh position={[0.088, -0.005, 0.014]} material={materials.bodyWhite}>
          <cylinderGeometry args={[0.006, 0.006, 0.008, 10]} />
        </mesh>

        {/* Rear carbon paddle shifters */}
        {([-1, 1] as const).map((side) => (
          <mesh
            key={`paddle-${side}`}
            position={[side * 0.085, 0.01, -0.022]}
            rotation={[0, side * 0.12, 0]}
            material={materials.carbonGloss}
          >
            <boxGeometry args={[0.055, 0.036, 0.006]} />
          </mesh>
        ))}
      </group>
    </group>
  );
}
