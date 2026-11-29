import * as THREE from 'three';

export interface VehicleMaterialSet {
  bodyRed: THREE.MeshStandardMaterial;
  bodyWhite: THREE.MeshStandardMaterial;
  carbon: THREE.MeshStandardMaterial;
  carbonGloss: THREE.MeshStandardMaterial;
  rubber: THREE.MeshStandardMaterial;
  tyreStripe: THREE.MeshStandardMaterial;
  rimMetal: THREE.MeshStandardMaterial;
  hubNut: THREE.MeshStandardMaterial;
  suspension: THREE.MeshStandardMaterial;
  cockpitPadding: THREE.MeshStandardMaterial;
  mirrorGlass: THREE.MeshStandardMaterial;
  steeringDisplay: THREE.MeshStandardMaterial;
  ledAccent: THREE.MeshStandardMaterial;
}

/**
 * Creates a reusable set of physically based materials for the AV-01 Formula.
 */
export function createVehicleMaterials(): VehicleMaterialSet {
  return {
    bodyRed: new THREE.MeshStandardMaterial({
      color: '#dc1410',
      roughness: 0.24,
      metalness: 0.16,
    }),
    bodyWhite: new THREE.MeshStandardMaterial({
      color: '#f1f5f9',
      roughness: 0.3,
      metalness: 0.1,
    }),
    carbon: new THREE.MeshStandardMaterial({
      color: '#191c24',
      roughness: 0.46,
      metalness: 0.3,
    }),
    carbonGloss: new THREE.MeshStandardMaterial({
      color: '#12151c',
      roughness: 0.28,
      metalness: 0.4,
    }),
    rubber: new THREE.MeshStandardMaterial({
      color: '#181a20',
      roughness: 0.84,
      metalness: 0.05,
    }),
    tyreStripe: new THREE.MeshStandardMaterial({
      color: '#ef4444',
      roughness: 0.5,
      metalness: 0.1,
    }),
    rimMetal: new THREE.MeshStandardMaterial({
      color: '#94a3b8',
      roughness: 0.28,
      metalness: 0.85,
    }),
    hubNut: new THREE.MeshStandardMaterial({
      color: '#dc1410',
      roughness: 0.3,
      metalness: 0.65,
    }),
    suspension: new THREE.MeshStandardMaterial({
      color: '#222631',
      roughness: 0.38,
      metalness: 0.55,
    }),
    cockpitPadding: new THREE.MeshStandardMaterial({
      color: '#12141a',
      roughness: 0.9,
      metalness: 0.04,
    }),
    mirrorGlass: new THREE.MeshStandardMaterial({
      color: '#cbd5e1',
      roughness: 0.08,
      metalness: 0.95,
    }),
    steeringDisplay: new THREE.MeshStandardMaterial({
      color: '#0f172a',
      emissive: '#0ea5e9',
      emissiveIntensity: 0.35,
      roughness: 0.25,
      metalness: 0.3,
    }),
    ledAccent: new THREE.MeshStandardMaterial({
      color: '#ef4444',
      emissive: '#ef4444',
      emissiveIntensity: 0.7,
      roughness: 0.3,
    }),
  };
}

export function disposeVehicleMaterials(materials: VehicleMaterialSet): void {
  Object.values(materials).forEach((mat) => mat.dispose());
}
