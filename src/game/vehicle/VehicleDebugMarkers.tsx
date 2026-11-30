import { useMemo } from 'react';
import { Line } from '@react-three/drei';
import type { CockpitDebugOverrides } from './types';
import { VEHICLE_CONFIG } from './VehicleConfig';
import { getLocalCockpitMount } from './VehicleMounts';

interface VehicleDebugMarkersProps {
  overrides: CockpitDebugOverrides | null;
}

/**
 * Development-only 3D coordinate & mount point visualization overlay.
 * Displays vehicle origin, forward axis (-Z), driver eye position, camera ray,
 * steering wheel pivot, front/rear axles, and halo mounting points.
 */
export function VehicleDebugMarkers({ overrides }: VehicleDebugMarkersProps) {
  const { eyePos, camDirEnd } = useMemo(() => {
    const { position, target } = getLocalCockpitMount(overrides);
    const dir = target.clone().sub(position).normalize();
    return {
      eyePos: [position.x, position.y, position.z] as [number, number, number],
      camDirEnd: [
        position.x + dir.x * 3.0,
        position.y + dir.y * 3.0,
        position.z + dir.z * 3.0,
      ] as [number, number, number],
    };
  }, [overrides]);

  const sw = VEHICLE_CONFIG.mounts.steeringWheelPivot;
  const frontZ = VEHICLE_CONFIG.wheels.fl.position[2];
  const rearZ = VEHICLE_CONFIG.wheels.rl.position[2];

  const haloMounts: Array<[number, number, number]> = [
    [0, 0.51, -0.56],
    [-0.25, 0.67, 0.34],
    [0.25, 0.67, 0.34],
  ];

  return (
    <group name="vehicle-debug-markers">
      {/* Vehicle Origin (0,0,0) */}
      <mesh position={[0, 0.02, 0]}>
        <sphereGeometry args={[0.045, 12, 12]} />
        <meshBasicMaterial color="#facc15" />
      </mesh>

      {/* Vehicle Forward Axis (-Z) */}
      <Line
        points={[
          [0, 0.04, 0],
          [0, 0.04, -3.4],
        ]}
        color="#22c55e"
        lineWidth={2}
      />
      <mesh position={[0, 0.04, -3.45]} rotation={[-Math.PI / 2, 0, 0]}>
        <coneGeometry args={[0.055, 0.16, 10]} />
        <meshBasicMaterial color="#22c55e" />
      </mesh>

      {/* Driver Eye Position & Camera Direction Ray */}
      <mesh position={eyePos}>
        <sphereGeometry args={[0.032, 12, 12]} />
        <meshBasicMaterial color="#06b6d4" />
      </mesh>
      <Line points={[eyePos, camDirEnd]} color="#06b6d4" lineWidth={2} />

      {/* Steering Wheel Pivot */}
      <mesh position={sw}>
        <sphereGeometry args={[0.028, 12, 12]} />
        <meshBasicMaterial color="#ec4899" />
      </mesh>

      {/* Front Axle */}
      <Line
        points={[
          [-0.95, 0.36, frontZ],
          [0.95, 0.36, frontZ],
        ]}
        color="#f97316"
        lineWidth={2}
      />

      {/* Rear Axle */}
      <Line
        points={[
          [-0.95, 0.36, rearZ],
          [0.95, 0.36, rearZ],
        ]}
        color="#f97316"
        lineWidth={2}
      />

      {/* Halo Mounting Points */}
      {haloMounts.map((pt, idx) => (
        <mesh key={idx} position={pt}>
          <sphereGeometry args={[0.028, 10, 10]} />
          <meshBasicMaterial color="#84cc16" />
        </mesh>
      ))}
    </group>
  );
}
