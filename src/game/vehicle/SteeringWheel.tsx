import { type RefObject, useMemo } from 'react';
import * as THREE from 'three';
import { VEHICLE_CONFIG } from './VehicleConfig';
import type { VehicleMaterialSet } from './VehicleMaterials';

interface SteeringWheelProps {
  materials: VehicleMaterialSet;
  steeringWheelRef?: RefObject<THREE.Group>;
}

function createDashTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#0b1120';
    ctx.fillRect(0, 0, 256, 128);
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, 248, 120);

    ctx.fillStyle = '#38bdf8';
    ctx.font = 'bold 20px monospace';
    ctx.fillText('AV-01', 16, 30);

    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 54px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('N', 128, 76);

    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 18px monospace';
    ctx.fillText('000 KM/H', 128, 110);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const LED_COLORS = ['#22c55e', '#22c55e', '#22c55e', '#ef4444', '#ef4444', '#3b82f6', '#3b82f6'];

/**
 * Formula steering wheel assembly with ergonomic grips, digital display plate,
 * rotary dials, buttons, RPM LED strip, and centered rotation pivot.
 */
export function SteeringWheel({ materials, steeringWheelRef }: SteeringWheelProps) {
  const dashTexture = useMemo(() => createDashTexture(), []);
  const { steeringWheelPivot, steeringWheelTiltRad } = VEHICLE_CONFIG.mounts;

  return (
    <group
      position={steeringWheelPivot}
      rotation={[steeringWheelTiltRad, 0, 0]}
      name="steering-wheel-mount"
    >
      {/* Steering column shaft */}
      <mesh position={[0, 0, -0.1]} rotation={[Math.PI / 2, 0, 0]} material={materials.carbon}>
        <cylinderGeometry args={[0.022, 0.022, 0.2, 12]} />
      </mesh>

      {/* Rotatable steering wheel pivot */}
      <group ref={steeringWheelRef} name="steering-wheel-pivot">
        {/* Main carbon face plate */}
        <mesh material={materials.carbonGloss}>
          <boxGeometry args={[0.25, 0.14, 0.024]} />
        </mesh>

        {/* Left & Right ergonomic grips */}
        <mesh position={[-0.132, 0, 0.005]} material={materials.cockpitPadding}>
          <boxGeometry args={[0.036, 0.135, 0.036]} />
        </mesh>
        <mesh position={[0.132, 0, 0.005]} material={materials.cockpitPadding}>
          <boxGeometry args={[0.036, 0.135, 0.036]} />
        </mesh>

        {/* Static digital telemetry display */}
        <mesh position={[0, 0.015, 0.014]}>
          <planeGeometry args={[0.11, 0.056]} />
          <meshStandardMaterial map={dashTexture} roughness={0.25} />
        </mesh>

        {/* RPM indicator LED strip */}
        {LED_COLORS.map((color, idx) => (
          <mesh key={idx} position={[-0.045 + idx * 0.015, 0.055, 0.014]}>
            <boxGeometry args={[0.009, 0.008, 0.005]} />
            <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.6} />
          </mesh>
        ))}

        {/* Rotary dials & simplified buttons */}
        {[-0.055, 0, 0.055].map((rx, idx) => (
          <mesh
            key={idx}
            position={[rx, -0.04, 0.016]}
            rotation={[Math.PI / 2, 0, 0]}
            material={materials.hubNut}
          >
            <cylinderGeometry args={[0.011, 0.011, 0.012, 10]} />
          </mesh>
        ))}
        <mesh position={[-0.085, 0.025, 0.015]} material={materials.ledAccent}>
          <cylinderGeometry args={[0.007, 0.007, 0.008, 8]} />
        </mesh>
        <mesh position={[0.085, 0.025, 0.015]} material={materials.steeringDisplay}>
          <cylinderGeometry args={[0.007, 0.007, 0.008, 8]} />
        </mesh>
      </group>
    </group>
  );
}
