import * as THREE from 'three';

export interface VehicleMaterialSet {
  bodyRed: THREE.MeshStandardMaterial;
  bodyWhite: THREE.MeshStandardMaterial;
  carbon: THREE.MeshStandardMaterial;
  carbonGloss: THREE.MeshStandardMaterial;
  haloSatin: THREE.MeshStandardMaterial;
  rubber: THREE.MeshStandardMaterial;
  tyreStripe: THREE.MeshStandardMaterial;
  rimMetal: THREE.MeshStandardMaterial;
  hubNut: THREE.MeshStandardMaterial;
  suspension: THREE.MeshStandardMaterial;
  cockpitPadding: THREE.MeshStandardMaterial;
  mirrorGlass: THREE.MeshStandardMaterial;
  mirrorLeft: THREE.MeshBasicMaterial;
  mirrorRight: THREE.MeshBasicMaterial;
  steeringDisplay: THREE.MeshStandardMaterial;
  ledAccent: THREE.MeshStandardMaterial;
  brakeLight: THREE.MeshStandardMaterial;
}

export interface VehicleLiveryColors {
  primaryColor: string;
  accentColor: string;
}

/**
 * Creates a reusable set of physically based materials for the AV-01 Formula.
 */
export function createVehicleMaterials(livery?: VehicleLiveryColors): VehicleMaterialSet {
  const primary = livery?.primaryColor ?? '#d4120e';
  const accent = livery?.accentColor ?? '#f1f5f9';
  return {
    bodyRed: new THREE.MeshStandardMaterial({
      color: primary,
      roughness: 0.22,
      metalness: 0.18,
    }),
    bodyWhite: new THREE.MeshStandardMaterial({
      color: accent,
      roughness: 0.28,
      metalness: 0.1,
    }),
    carbon: new THREE.MeshStandardMaterial({
      color: '#181b22',
      roughness: 0.52,
      metalness: 0.24,
    }),
    carbonGloss: new THREE.MeshStandardMaterial({
      color: '#12151c',
      roughness: 0.34,
      metalness: 0.32,
    }),
    haloSatin: new THREE.MeshStandardMaterial({
      color: '#181b22',
      roughness: 0.5,
      metalness: 0.22,
    }),
    rubber: new THREE.MeshStandardMaterial({
      color: '#181a1f',
      roughness: 0.88,
      metalness: 0.04,
    }),
    tyreStripe: new THREE.MeshStandardMaterial({
      color: '#e11d48',
      roughness: 0.55,
      metalness: 0.08,
    }),
    rimMetal: new THREE.MeshStandardMaterial({
      color: '#8e99a8',
      roughness: 0.3,
      metalness: 0.85,
    }),
    hubNut: new THREE.MeshStandardMaterial({
      color: '#d4120e',
      roughness: 0.28,
      metalness: 0.65,
    }),
    suspension: new THREE.MeshStandardMaterial({
      color: '#20242e',
      roughness: 0.42,
      metalness: 0.48,
    }),
    cockpitPadding: new THREE.MeshStandardMaterial({
      color: '#13151b',
      roughness: 0.92,
      metalness: 0.03,
    }),
    mirrorGlass: new THREE.MeshStandardMaterial({
      color: '#cbd5e1',
      roughness: 0.06,
      metalness: 0.96,
    }),
    mirrorLeft: new THREE.MeshBasicMaterial({
      color: '#94a3b8',
    }),
    mirrorRight: new THREE.MeshBasicMaterial({
      color: '#94a3b8',
    }),
    steeringDisplay: new THREE.MeshStandardMaterial({
      color: '#0f172a',
      emissive: '#0ea5e9',
      emissiveIntensity: 0.38,
      roughness: 0.25,
      metalness: 0.3,
    }),
    ledAccent: new THREE.MeshStandardMaterial({
      color: '#ef4444',
      emissive: '#ef4444',
      emissiveIntensity: 0.7,
      roughness: 0.3,
    }),
    brakeLight: new THREE.MeshStandardMaterial({
      color: '#7f1d1d',
      emissive: '#ff1a1a',
      emissiveIntensity: 0.06,
      roughness: 0.22,
      metalness: 0.15,
      toneMapped: false,
    }),
  };
}

export interface BrakeLightState {
  active: boolean;
  intensity: number;
}

/**
 * Drives a vehicle's rear braking indicator material from actual applied service
 * brake pressure with hysteresis and smooth decay to avoid flickering.
 */
export function updateBrakeLightMaterial(
  material: THREE.MeshStandardMaterial | undefined,
  brakePressure01: number,
  dt: number,
  enabled: boolean,
  state: BrakeLightState,
): void {
  if (!material) return;
  if (!enabled) {
    state.active = false;
    state.intensity = 0.04;
    material.emissiveIntensity = 0.04;
    material.color.set('#3f1515');
    return;
  }

  // Hysteresis prevents flicker at tiny brake thresholds
  if (state.active) {
    if (brakePressure01 < 0.03) state.active = false;
  } else if (brakePressure01 > 0.08) {
    state.active = true;
  }

  const targetIntensity = state.active
    ? 1.4 + Math.min(1, Math.max(0, brakePressure01)) * 2.4
    : 0.06;
  const rate = state.active ? 22 : 10;
  const alpha = Math.min(1, rate * Math.max(0.001, dt));
  state.intensity += (targetIntensity - state.intensity) * alpha;
  material.emissiveIntensity = state.intensity;
  material.color.set(state.active ? '#ef4444' : '#6b1c1c');
}

export function disposeVehicleMaterials(materials: VehicleMaterialSet): void {
  Object.values(materials).forEach((mat) => mat.dispose());
}
