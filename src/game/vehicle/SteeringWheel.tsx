import { type RefObject, useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { VEHICLE_CONFIG } from './VehicleConfig';
import type { VehicleMaterialSet } from './VehicleMaterials';

interface SteeringWheelProps {
  materials: VehicleMaterialSet;
  steeringWheelRef?: RefObject<THREE.Group>;
}

function createDashTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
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
    ctx.fillText('ERS 100%', 488, 42);

    // Center Gear Indicator
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 104px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('N', 256, 156);

    // Speed & Lap readout
    ctx.fillStyle = '#cbd5e1';
    ctx.font = 'bold 34px monospace';
    ctx.fillText('000 KM/H', 256, 214);

    ctx.fillStyle = '#f59e0b';
    ctx.font = 'bold 22px monospace';
    ctx.textAlign = 'left';
    ctx.fillText('LAP 01', 24, 214);

    ctx.fillStyle = '#64748b';
    ctx.textAlign = 'right';
    ctx.fillText('DRS', 488, 214);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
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
 * Modern Formula steering wheel assembly with sculpted grips, readable digital display,
 * RPM LED shift bar, rotary encoders, push buttons, paddle shifters, and centered rotation pivot.
 */
export function SteeringWheel({ materials, steeringWheelRef }: SteeringWheelProps) {
  const dashTexture = useMemo(() => createDashTexture(), []);
  const { steeringWheelPivot, steeringWheelTiltRad } = VEHICLE_CONFIG.mounts;

  useEffect(() => {
    return () => {
      dashTexture.dispose();
    };
  }, [dashTexture]);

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
            {/* Upper & lower grip horns */}
            <mesh position={[-side * 0.012, 0.062, 0]} rotation={[0, 0, side * 0.35]} material={materials.cockpitPadding}>
              <boxGeometry args={[0.032, 0.03, 0.032]} />
            </mesh>
            <mesh position={[-side * 0.012, -0.062, 0]} rotation={[0, 0, -side * 0.35]} material={materials.cockpitPadding}>
              <boxGeometry args={[0.032, 0.03, 0.032]} />
            </mesh>
          </group>
        ))}

        {/* High-contrast static digital telemetry display */}
        <mesh position={[0, 0.014, 0.013]}>
          <planeGeometry args={[0.125, 0.064]} />
          <meshStandardMaterial map={dashTexture} roughness={0.22} />
        </mesh>

        {/* RPM indicator LED strip */}
        {LED_COLORS.map((color, idx) => (
          <mesh key={idx} position={[-0.05 + idx * 0.01, 0.068, 0.018]}>
            <boxGeometry args={[0.007, 0.007, 0.005]} />
            <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.75} />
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
