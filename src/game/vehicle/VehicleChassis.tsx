import { useMemo } from 'react';
import * as THREE from 'three';
import { VEHICLE_CONFIG } from './VehicleConfig';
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
    ctx.fillStyle = '#dc1410';
    ctx.fillRect(0, 0, 256, 128);
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 84px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(racingNumber, 128, 66);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Sculpted AV-01 Formula chassis: tapered nose cone, monocoque tub,
 * contoured sidepods with cooling intakes, airbox, and shark-fin engine cover.
 */
export function VehicleChassis({ materials, shadowsEnabled }: VehicleChassisProps) {
  const {
    noseGeometry,
    sidepodGeometry,
    engineCoverGeometry,
    sharkFinGeometry,
    numberTexture,
  } = useMemo(() => {
    // 1. Nose & forward monocoque side-profile extruded along X then centered
    const noseShape = new THREE.Shape();
    noseShape.moveTo(-2.68, 0.19);
    noseShape.quadraticCurveTo(-2.1, 0.28, -1.25, 0.44);
    noseShape.lineTo(-0.48, 0.56);
    noseShape.lineTo(-0.48, 0.14);
    noseShape.lineTo(-2.55, 0.14);
    noseShape.closePath();

    const noseGeo = new THREE.ExtrudeGeometry(noseShape, {
      depth: 0.42,
      bevelEnabled: true,
      bevelThickness: 0.04,
      bevelSize: 0.035,
      bevelSegments: 3,
      curveSegments: 16,
    });
    noseGeo.rotateY(Math.PI / 2);
    noseGeo.translate(-0.21, 0, 0);

    // 2. Sculpted sidepod side-profile (undercut + coke-bottle taper)
    const podShape = new THREE.Shape();
    podShape.moveTo(-0.08, 0.15);
    podShape.lineTo(-0.08, 0.52);
    podShape.quadraticCurveTo(0.45, 0.52, 1.1, 0.4);
    podShape.quadraticCurveTo(1.55, 0.3, 1.82, 0.22);
    podShape.lineTo(1.82, 0.12);
    podShape.lineTo(0.18, 0.12);
    podShape.quadraticCurveTo(0.02, 0.12, -0.08, 0.15);
    podShape.closePath();

    const podGeo = new THREE.ExtrudeGeometry(podShape, {
      depth: 0.36,
      bevelEnabled: true,
      bevelThickness: 0.04,
      bevelSize: 0.04,
      bevelSegments: 3,
      curveSegments: 14,
    });
    podGeo.rotateY(Math.PI / 2);
    podGeo.translate(-0.18, 0, 0);

    // 3. Engine cover & airbox spine behind cockpit
    const coverShape = new THREE.Shape();
    coverShape.moveTo(0.42, 0.54);
    coverShape.lineTo(0.48, 0.96);
    coverShape.quadraticCurveTo(0.85, 0.96, 1.35, 0.72);
    coverShape.quadraticCurveTo(1.85, 0.48, 2.25, 0.32);
    coverShape.lineTo(2.25, 0.16);
    coverShape.lineTo(0.42, 0.16);
    coverShape.closePath();

    const coverGeo = new THREE.ExtrudeGeometry(coverShape, {
      depth: 0.32,
      bevelEnabled: true,
      bevelThickness: 0.035,
      bevelSize: 0.03,
      bevelSegments: 3,
      curveSegments: 14,
    });
    coverGeo.rotateY(Math.PI / 2);
    coverGeo.translate(-0.16, 0, 0);

    // 4. Dorsal shark fin
    const finShape = new THREE.Shape();
    finShape.moveTo(0.75, 0.88);
    finShape.lineTo(1.95, 0.74);
    finShape.lineTo(2.05, 0.44);
    finShape.lineTo(0.75, 0.55);
    finShape.closePath();

    const finGeo = new THREE.ExtrudeGeometry(finShape, {
      depth: 0.03,
      bevelEnabled: false,
    });
    finGeo.rotateY(Math.PI / 2);
    finGeo.translate(-0.015, 0, 0);

    return {
      noseGeometry: noseGeo,
      sidepodGeometry: podGeo,
      engineCoverGeometry: coverGeo,
      sharkFinGeometry: finGeo,
      numberTexture: createNumberPlateTexture(VEHICLE_CONFIG.racingNumber),
    };
  }, []);

  return (
    <group name="vehicle-chassis">
      {/* Tapered nose & forward monocoque */}
      <mesh
        geometry={noseGeometry}
        material={materials.bodyRed}
        castShadow={shadowsEnabled}
        receiveShadow={shadowsEnabled}
      />

      {/* Nose livery white accent stripe & racing number */}
      <mesh position={[0, 0.41, -1.55]} rotation={[-0.17, 0, 0]} material={materials.bodyWhite}>
        <boxGeometry args={[0.1, 0.015, 1.25]} />
      </mesh>
      <mesh position={[0, 0.33, -2.12]} rotation={[-Math.PI / 2 + 0.18, 0, 0]}>
        <planeGeometry args={[0.24, 0.14]} />
        <meshStandardMaterial map={numberTexture} roughness={0.28} />
      </mesh>

      {/* Left & Right sculpted sidepods */}
      <mesh
        position={[-0.46, 0, 0]}
        geometry={sidepodGeometry}
        material={materials.bodyRed}
        castShadow={shadowsEnabled}
        receiveShadow={shadowsEnabled}
      />
      <mesh
        position={[0.46, 0, 0]}
        geometry={sidepodGeometry}
        material={materials.bodyRed}
        castShadow={shadowsEnabled}
        receiveShadow={shadowsEnabled}
      />

      {/* Sidepod white shoulder accent trim */}
      <mesh position={[-0.48, 0.53, 0.32]} rotation={[0.08, 0, 0]} material={materials.bodyWhite}>
        <boxGeometry args={[0.16, 0.015, 0.95]} />
      </mesh>
      <mesh position={[0.48, 0.53, 0.32]} rotation={[0.08, 0, 0]} material={materials.bodyWhite}>
        <boxGeometry args={[0.16, 0.015, 0.95]} />
      </mesh>

      {/* Sidepod cooling intake apertures */}
      <mesh position={[-0.46, 0.36, -0.09]} material={materials.carbonGloss}>
        <boxGeometry args={[0.32, 0.24, 0.06]} />
      </mesh>
      <mesh position={[0.46, 0.36, -0.09]} material={materials.carbonGloss}>
        <boxGeometry args={[0.32, 0.24, 0.06]} />
      </mesh>

      {/* Engine cover & airbox */}
      <mesh
        geometry={engineCoverGeometry}
        material={materials.bodyRed}
        castShadow={shadowsEnabled}
        receiveShadow={shadowsEnabled}
      />

      {/* Overhead airbox intake scoop */}
      <mesh position={[0, 0.88, 0.44]} material={materials.carbonGloss}>
        <boxGeometry args={[0.22, 0.14, 0.1]} />
      </mesh>

      {/* Carbon shark-fin spine */}
      <mesh
        geometry={sharkFinGeometry}
        material={materials.carbon}
        castShadow={shadowsEnabled}
      />

      {/* Rear rain light housing */}
      <mesh position={[0, 0.26, 2.48]} material={materials.ledAccent}>
        <boxGeometry args={[0.06, 0.09, 0.05]} />
      </mesh>
    </group>
  );
}
