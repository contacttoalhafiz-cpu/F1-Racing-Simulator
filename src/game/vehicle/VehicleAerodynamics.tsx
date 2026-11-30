import { type RefObject, useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { VEHICLE_CONFIG } from './VehicleConfig';
import { createAirfoilWingGeometry } from './VehicleGeometryUtils';
import type { VehicleMaterialSet } from './VehicleMaterials';

interface VehicleAerodynamicsProps {
  materials: VehicleMaterialSet;
  shadowsEnabled: boolean;
  rearWingFlapRef?: RefObject<THREE.Group>;
}

/**
 * Independent aerodynamic assemblies: swept multi-element airfoil front wing,
 * carbon underbody floor with rear diffuser, and airfoil rear wing with separable DRS flap.
 * Coordinate convention: +X = Right, +Y = Up, -Z = Forward.
 */
export function VehicleAerodynamics({
  materials,
  shadowsEnabled,
  rearWingFlapRef,
}: VehicleAerodynamicsProps) {
  const flapPivot = VEHICLE_CONFIG.mounts.rearWingFlapPivot;

  const {
    frontMainGeo,
    frontMidFlapGeo,
    frontTopFlapGeo,
    frontEndplateGeo,
    underfloorGeo,
    rearMainGeo,
    rearBeamGeo,
    rearUpperFlapGeo,
    rearEndplateGeo,
  } = useMemo(() => {
    const fMain = createAirfoilWingGeometry(1.94, 0.3, 0.036, 0.014, 0.09);
    const fMid = createAirfoilWingGeometry(1.88, 0.18, 0.026, 0.018, 0.08);
    const fTop = createAirfoilWingGeometry(1.8, 0.12, 0.02, 0.015, 0.06);

    // Sculpted front wing endplate in XY (x = Z chord, y = Y height), rotated to +Z
    const fEpShape = new THREE.Shape();
    fEpShape.moveTo(-0.26, 0.0);
    fEpShape.lineTo(0.24, 0.0);
    fEpShape.lineTo(0.26, 0.21);
    fEpShape.quadraticCurveTo(0.1, 0.25, -0.18, 0.13);
    fEpShape.quadraticCurveTo(-0.26, 0.08, -0.26, 0.0);
    fEpShape.closePath();
    const fEp = new THREE.ExtrudeGeometry(fEpShape, {
      depth: 0.028,
      bevelEnabled: true,
      bevelThickness: 0.005,
      bevelSize: 0.004,
      bevelSegments: 2,
    });
    fEp.rotateY(-Math.PI / 2);
    fEp.translate(0.014, 0, 0);
    fEp.computeVertexNormals();

    // Sculpted carbon underfloor following nose, cockpit, sidepods, and coke-bottle rear
    // Shape in XY where x = lateral X, y = longitudinal Z; rotateX(PI/2) maps (x, y, z) -> (x, -z, y)
    const floorShape = new THREE.Shape();
    floorShape.moveTo(-0.20, -1.05);
    floorShape.lineTo(0.20, -1.05);
    floorShape.quadraticCurveTo(0.28, -0.72, 0.31, -0.44);
    floorShape.quadraticCurveTo(0.60, -0.34, 0.68, -0.18);
    floorShape.quadraticCurveTo(0.73, 0.15, 0.69, 0.78);
    floorShape.quadraticCurveTo(0.62, 1.15, 0.50, 1.38);
    floorShape.quadraticCurveTo(0.42, 1.62, 0.42, 1.94);
    floorShape.lineTo(-0.42, 1.94);
    floorShape.quadraticCurveTo(-0.42, 1.62, -0.50, 1.38);
    floorShape.quadraticCurveTo(-0.62, 1.15, -0.69, 0.78);
    floorShape.quadraticCurveTo(-0.73, 0.15, -0.68, -0.18);
    floorShape.quadraticCurveTo(-0.60, -0.34, -0.31, -0.44);
    floorShape.quadraticCurveTo(-0.28, -0.72, -0.20, -1.05);
    floorShape.closePath();

    const floorGeo = new THREE.ExtrudeGeometry(floorShape, {
      depth: 0.026,
      bevelEnabled: true,
      bevelThickness: 0.004,
      bevelSize: 0.006,
      bevelSegments: 2,
      curveSegments: 16,
    });
    floorGeo.rotateX(Math.PI / 2);
    floorGeo.translate(0, 0.111, 0);
    floorGeo.computeVertexNormals();

    const rMain = createAirfoilWingGeometry(1.1, 0.28, 0.036, 0.022, 0);
    const rBeam = createAirfoilWingGeometry(0.92, 0.18, 0.024, 0.014, 0);
    const rFlap = createAirfoilWingGeometry(1.06, 0.16, 0.024, 0.018, 0);

    // Sculpted rear wing endplate
    const rEpShape = new THREE.Shape();
    rEpShape.moveTo(-0.24, -0.28);
    rEpShape.lineTo(0.18, -0.28);
    rEpShape.quadraticCurveTo(0.24, 0.05, 0.24, 0.29);
    rEpShape.lineTo(-0.14, 0.29);
    rEpShape.quadraticCurveTo(-0.22, 0.12, -0.24, -0.28);
    rEpShape.closePath();
    const rEp = new THREE.ExtrudeGeometry(rEpShape, {
      depth: 0.026,
      bevelEnabled: true,
      bevelThickness: 0.004,
      bevelSize: 0.004,
      bevelSegments: 2,
    });
    rEp.rotateY(-Math.PI / 2);
    rEp.translate(0.013, 0, 0);
    rEp.computeVertexNormals();

    return {
      frontMainGeo: fMain,
      frontMidFlapGeo: fMid,
      frontTopFlapGeo: fTop,
      frontEndplateGeo: fEp,
      underfloorGeo: floorGeo,
      rearMainGeo: rMain,
      rearBeamGeo: rBeam,
      rearUpperFlapGeo: rFlap,
      rearEndplateGeo: rEp,
    };
  }, []);

  useEffect(() => {
    return () => {
      frontMainGeo.dispose();
      frontMidFlapGeo.dispose();
      frontTopFlapGeo.dispose();
      frontEndplateGeo.dispose();
      underfloorGeo.dispose();
      rearMainGeo.dispose();
      rearBeamGeo.dispose();
      rearUpperFlapGeo.dispose();
      rearEndplateGeo.dispose();
    };
  }, [
    frontMainGeo,
    frontMidFlapGeo,
    frontTopFlapGeo,
    frontEndplateGeo,
    underfloorGeo,
    rearMainGeo,
    rearBeamGeo,
    rearUpperFlapGeo,
    rearEndplateGeo,
  ]);

  return (
    <group name="vehicle-aerodynamics">
      {/* === FRONT WING ASSEMBLY (overall width: 2.00m) === */}
      <group position={[0, 0.1, -2.56]} name="front-wing">
        {/* Main lower airfoil plane */}
        <mesh geometry={frontMainGeo} material={materials.carbon} castShadow={shadowsEnabled} />
        {/* Secondary cascade flap */}
        <mesh
          geometry={frontMidFlapGeo}
          position={[0, 0.036, 0.11]}
          rotation={[0.16, 0, 0]}
          material={materials.bodyRed}
          castShadow={shadowsEnabled}
        />
        {/* Upper trim flap */}
        <mesh
          geometry={frontTopFlapGeo}
          position={[0, 0.072, 0.2]}
          rotation={[0.26, 0, 0]}
          material={materials.bodyWhite}
          castShadow={shadowsEnabled}
        />
        {/* Sculpted endplates */}
        <mesh
          geometry={frontEndplateGeo}
          position={[-0.985, -0.01, 0.08]}
          material={materials.bodyRed}
          castShadow={shadowsEnabled}
        />
        <mesh
          geometry={frontEndplateGeo}
          position={[0.985, -0.01, 0.08]}
          material={materials.bodyRed}
          castShadow={shadowsEnabled}
        />
        {/* Twin nose mounting pylons connecting cleanly to nose underside */}
        <mesh position={[-0.08, 0.065, 0.02]} material={materials.carbonGloss}>
          <boxGeometry args={[0.024, 0.13, 0.22]} />
        </mesh>
        <mesh position={[0.08, 0.065, 0.02]} material={materials.carbonGloss}>
          <boxGeometry args={[0.024, 0.13, 0.22]} />
        </mesh>
      </group>

      {/* === UNDERBODY FLOOR & REAR DIFFUSER === */}
      <group name="underbody-floor">
        {/* Shaped matte carbon floor following chassis & sidepods (8.5cm ground clearance) */}
        <mesh
          geometry={underfloorGeo}
          material={materials.carbon}
          castShadow={shadowsEnabled}
          receiveShadow={shadowsEnabled}
        />
        {/* Subtle floor edge wing strakes along sidepod perimeter */}
        <mesh position={[-0.71, 0.115, 0.34]} rotation={[0, -0.02, 0]} material={materials.carbonGloss}>
          <boxGeometry args={[0.022, 0.032, 0.96]} />
        </mesh>
        <mesh position={[0.71, 0.115, 0.34]} rotation={[0, 0.02, 0]} material={materials.carbonGloss}>
          <boxGeometry args={[0.022, 0.032, 0.96]} />
        </mesh>
        {/* Compact angled rear diffuser & vertical strakes between rear tyres */}
        <mesh
          position={[0, 0.155, 2.14]}
          rotation={[-0.24, 0, 0]}
          material={materials.carbon}
          castShadow={shadowsEnabled}
        >
          <boxGeometry args={[0.84, 0.026, 0.48]} />
        </mesh>
        {[-0.28, -0.095, 0.095, 0.28].map((x, idx) => (
          <mesh key={idx} position={[x, 0.145, 2.18]} material={materials.carbon}>
            <boxGeometry args={[0.018, 0.11, 0.38]} />
          </mesh>
        ))}
      </group>

      {/* === REAR WING ASSEMBLY === */}
      <group name="rear-wing">
        {/* Central swan-neck support pylon */}
        <mesh position={[0, 0.62, 2.26]} material={materials.carbonGloss} castShadow={shadowsEnabled}>
          <boxGeometry args={[0.042, 0.62, 0.2]} />
        </mesh>
        {/* Lower beam wing */}
        <mesh
          geometry={rearBeamGeo}
          position={[0, 0.43, 2.34]}
          rotation={[0.08, 0, 0]}
          material={materials.carbon}
          castShadow={shadowsEnabled}
        />
        {/* Main rear wing airfoil plane */}
        <mesh
          geometry={rearMainGeo}
          position={[0, 0.87, 2.34]}
          rotation={[0.12, 0, 0]}
          material={materials.carbon}
          castShadow={shadowsEnabled}
        />
        {/* Left & Right sculpted endplates */}
        <mesh
          geometry={rearEndplateGeo}
          position={[-0.56, 0.71, 2.35]}
          material={materials.bodyRed}
          castShadow={shadowsEnabled}
        />
        <mesh
          geometry={rearEndplateGeo}
          position={[0.56, 0.71, 2.35]}
          material={materials.bodyRed}
          castShadow={shadowsEnabled}
        />

        {/* Separable upper flap for future DRS / active aero */}
        <group ref={rearWingFlapRef} position={flapPivot} name="rear-wing-flap">
          <mesh
            geometry={rearUpperFlapGeo}
            position={[0, 0.02, 0.06]}
            rotation={[0.3, 0, 0]}
            material={materials.bodyWhite}
            castShadow={shadowsEnabled}
          />
        </group>
      </group>
    </group>
  );
}
