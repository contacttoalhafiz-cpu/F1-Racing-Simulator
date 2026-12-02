import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { VEHICLE_CONFIG } from './VehicleConfig';
import { createLoftedBodyGeometry } from './VehicleGeometryUtils';
import type { VehicleMaterialSet } from './VehicleMaterials';

interface VehicleChassisProps {
  materials: VehicleMaterialSet;
  shadowsEnabled: boolean;
}

function createNumberPlateTexture(racingNumber: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#d4120e';
    ctx.fillRect(0, 0, 256, 128);
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 6;
    ctx.strokeRect(8, 8, 240, 112);
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 78px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(racingNumber, 128, 66);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Sculpted AV-01 Formula chassis using smooth cross-section lofted BufferGeometry.
 * Coordinate convention: +X = Right, +Y = Up, -Z = Forward (racing direction).
 */
export function VehicleChassis({ materials, shadowsEnabled }: VehicleChassisProps) {
  const {
    noseGeometry,
    leftCoamingGeometry,
    rightCoamingGeometry,
    leftSidepodGeometry,
    rightSidepodGeometry,
    engineCoverGeometry,
    sharkFinGeometry,
    numberTexture,
  } = useMemo(() => {
    // 1. Tapered nose cone & forward monocoque (-Z forward: z = -2.72 to -0.50)
    const noseGeo = createLoftedBodyGeometry(
      [
        { z: -2.72, centerY: 0.20, halfWidth: 0.075, topHeight: 0.045, bottomHeight: 0.045, power: 2.2, flatBottom: 0.4 },
        { z: -2.45, centerY: 0.23, halfWidth: 0.115, topHeight: 0.075, bottomHeight: 0.07, power: 2.2, flatBottom: 0.45 },
        { z: -1.80, centerY: 0.29, halfWidth: 0.165, topHeight: 0.145, bottomHeight: 0.135, power: 2.3, flatBottom: 0.55 },
        { z: -1.15, centerY: 0.315, halfWidth: 0.235, topHeight: 0.195, bottomHeight: 0.185, power: 2.4, flatBottom: 0.65 },
        { z: -0.50, centerY: 0.325, halfWidth: 0.305, topHeight: 0.215, bottomHeight: 0.195, power: 2.5, flatBottom: 0.7 },
      ],
      28,
    );

    // 2. Left & Right monocoque cockpit coaming walls (z = -0.54 to +0.40)
    // Leaves the center (x = -0.22..+0.22) completely open for the cockpit cavity.
    const buildCoaming = (side: -1 | 1) =>
      createLoftedBodyGeometry(
        [
          { z: -0.54, centerX: side * 0.25, centerY: 0.33, halfWidth: 0.055, topHeight: 0.20, bottomHeight: 0.19, power: 2.2, flatBottom: 0.6 },
          { z: -0.15, centerX: side * 0.265, centerY: 0.35, halfWidth: 0.06, topHeight: 0.21, bottomHeight: 0.20, power: 2.2, flatBottom: 0.6 },
          { z: 0.22, centerX: side * 0.265, centerY: 0.38, halfWidth: 0.065, topHeight: 0.24, bottomHeight: 0.22, power: 2.2, flatBottom: 0.6 },
          { z: 0.42, centerX: side * 0.24, centerY: 0.42, halfWidth: 0.075, topHeight: 0.27, bottomHeight: 0.25, power: 2.2, flatBottom: 0.6 },
        ],
        18,
      );

    // 3. Sculpted sidepods with lower undercut & coke-bottle rear taper (z = -0.22 to +1.78)
    const buildSidepod = (side: -1 | 1) =>
      createLoftedBodyGeometry(
        [
          { z: -0.22, centerX: side * 0.46, centerY: 0.38, halfWidth: 0.21, topHeight: 0.15, bottomHeight: 0.16, power: 2.5, flatBottom: 0.25 },
          { z: 0.05, centerX: side * 0.47, centerY: 0.36, halfWidth: 0.225, topHeight: 0.175, bottomHeight: 0.21, power: 2.4, flatBottom: 0.45 },
          { z: 0.55, centerX: side * 0.45, centerY: 0.33, halfWidth: 0.215, topHeight: 0.175, bottomHeight: 0.21, power: 2.2, flatBottom: 0.6 },
          { z: 1.15, centerX: side * 0.37, centerY: 0.28, halfWidth: 0.17, topHeight: 0.15, bottomHeight: 0.16, power: 2.1, flatBottom: 0.6 },
          { z: 1.78, centerX: side * 0.23, centerY: 0.22, halfWidth: 0.105, topHeight: 0.105, bottomHeight: 0.10, power: 2.0, flatBottom: 0.6 },
        ],
        24,
      );

    // 4. Engine cover & airbox spine strictly BEHIND the driver (z = +0.35 to +2.28)
    const coverGeo = createLoftedBodyGeometry(
      [
        { z: 0.35, centerY: 0.58, halfWidth: 0.235, topHeight: 0.36, bottomHeight: 0.42, power: 2.2, flatBottom: 0.6 },
        { z: 0.65, centerY: 0.54, halfWidth: 0.22, topHeight: 0.37, bottomHeight: 0.38, power: 2.1, flatBottom: 0.6 },
        { z: 1.15, centerY: 0.44, halfWidth: 0.19, topHeight: 0.31, bottomHeight: 0.28, power: 2.0, flatBottom: 0.6 },
        { z: 1.70, centerY: 0.33, halfWidth: 0.14, topHeight: 0.20, bottomHeight: 0.18, power: 2.0, flatBottom: 0.6 },
        { z: 2.28, centerY: 0.24, halfWidth: 0.085, topHeight: 0.10, bottomHeight: 0.09, power: 2.0, flatBottom: 0.5 },
      ],
      26,
    );

    // 5. Dorsal shark fin along +Z behind airbox (z = +0.72 to +2.08)
    // rotateY(-PI/2) maps shape.x -> +Z, so positive shape.x places it at the rear.
    const finShape = new THREE.Shape();
    finShape.moveTo(0.72, 0.88);
    finShape.lineTo(1.98, 0.72);
    finShape.lineTo(2.08, 0.38);
    finShape.lineTo(0.72, 0.52);
    finShape.closePath();

    const finGeo = new THREE.ExtrudeGeometry(finShape, {
      depth: 0.024,
      bevelEnabled: false,
    });
    finGeo.rotateY(-Math.PI / 2);
    finGeo.translate(0.012, 0, 0);
    finGeo.computeVertexNormals();

    return {
      noseGeometry: noseGeo,
      leftCoamingGeometry: buildCoaming(-1),
      rightCoamingGeometry: buildCoaming(1),
      leftSidepodGeometry: buildSidepod(-1),
      rightSidepodGeometry: buildSidepod(1),
      engineCoverGeometry: coverGeo,
      sharkFinGeometry: finGeo,
      numberTexture: createNumberPlateTexture(VEHICLE_CONFIG.racingNumber),
    };
  }, []);

  useEffect(() => {
    return () => {
      noseGeometry.dispose();
      leftCoamingGeometry.dispose();
      rightCoamingGeometry.dispose();
      leftSidepodGeometry.dispose();
      rightSidepodGeometry.dispose();
      engineCoverGeometry.dispose();
      sharkFinGeometry.dispose();
      numberTexture.dispose();
    };
  }, [
    noseGeometry,
    leftCoamingGeometry,
    rightCoamingGeometry,
    leftSidepodGeometry,
    rightSidepodGeometry,
    engineCoverGeometry,
    sharkFinGeometry,
    numberTexture,
  ]);

  return (
    <group name="vehicle-chassis">
      {/* Tapered nose & forward monocoque */}
      <mesh
        geometry={noseGeometry}
        material={materials.bodyRed}
        castShadow={shadowsEnabled}
        receiveShadow={shadowsEnabled}
      />

      {/* Left & Right monocoque cockpit coaming */}
      <mesh
        geometry={leftCoamingGeometry}
        material={materials.bodyRed}
        castShadow={shadowsEnabled}
        receiveShadow={shadowsEnabled}
      />
      <mesh
        geometry={rightCoamingGeometry}
        material={materials.bodyRed}
        castShadow={shadowsEnabled}
        receiveShadow={shadowsEnabled}
      />

      {/* Nose livery white accent stripe & racing number */}
      <mesh position={[0, 0.43, -1.52]} rotation={[-0.145, 0, 0]} material={materials.bodyWhite}>
        <boxGeometry args={[0.075, 0.01, 1.18]} />
      </mesh>
      <mesh position={[0, 0.305, -2.14]} rotation={[-Math.PI / 2 + 0.145, 0, 0]}>
        <planeGeometry args={[0.21, 0.12]} />
        <meshStandardMaterial map={numberTexture} roughness={0.24} />
      </mesh>

      {/* Left & Right sculpted sidepods */}
      <mesh
        geometry={leftSidepodGeometry}
        material={materials.bodyRed}
        castShadow={shadowsEnabled}
        receiveShadow={shadowsEnabled}
      />
      <mesh
        geometry={rightSidepodGeometry}
        material={materials.bodyRed}
        castShadow={shadowsEnabled}
        receiveShadow={shadowsEnabled}
      />

      {/* Sidepod white shoulder accent trim */}
      <mesh position={[-0.46, 0.515, 0.38]} rotation={[0.06, -0.08, 0]} material={materials.bodyWhite}>
        <boxGeometry args={[0.11, 0.012, 0.92]} />
      </mesh>
      <mesh position={[0.46, 0.515, 0.38]} rotation={[0.06, 0.08, 0]} material={materials.bodyWhite}>
        <boxGeometry args={[0.11, 0.012, 0.92]} />
      </mesh>

      {/* Sidepod cooling intake apertures (facing forward -Z) */}
      <mesh position={[-0.46, 0.385, -0.225]} material={materials.carbonGloss}>
        <boxGeometry args={[0.31, 0.19, 0.04]} />
      </mesh>
      <mesh position={[0.46, 0.385, -0.225]} material={materials.carbonGloss}>
        <boxGeometry args={[0.31, 0.19, 0.04]} />
      </mesh>

      {/* Engine cover & airbox (strictly behind cockpit) */}
      <mesh
        geometry={engineCoverGeometry}
        material={materials.bodyRed}
        castShadow={shadowsEnabled}
        receiveShadow={shadowsEnabled}
      />

      {/* Overhead airbox intake scoop (facing forward -Z) */}
      <mesh position={[0, 0.85, 0.345]} material={materials.carbonGloss}>
        <boxGeometry args={[0.19, 0.14, 0.06]} />
      </mesh>

      {/* Carbon shark-fin spine */}
      <mesh
        geometry={sharkFinGeometry}
        material={materials.carbon}
        castShadow={shadowsEnabled}
      />

      {/* Rear rain/warning light housing & braking indicator */}
      <mesh position={[0, 0.25, 2.38]} material={materials.brakeLight}>
        <boxGeometry args={[0.068, 0.095, 0.05]} />
      </mesh>
      {/* Subtle rear wing endplate braking indicator strips */}
      <mesh position={[-0.49, 0.56, 2.37]} material={materials.brakeLight}>
        <boxGeometry args={[0.022, 0.14, 0.025]} />
      </mesh>
      <mesh position={[0.49, 0.56, 2.37]} material={materials.brakeLight}>
        <boxGeometry args={[0.022, 0.14, 0.025]} />
      </mesh>
    </group>
  );
}
