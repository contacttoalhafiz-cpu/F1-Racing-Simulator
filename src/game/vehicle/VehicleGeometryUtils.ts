import * as THREE from 'three';

export interface LoftSection {
  /** Longitudinal Z position in vehicle-local space (-Z = forward, +Z = rear). */
  z: number;
  /** Center Y height of the cross-section. */
  centerY: number;
  /** Half-width in X (left/right symmetry around centerX). */
  halfWidth: number;
  /** Upper half-height above centerY. */
  topHeight: number;
  /** Lower half-height below centerY. */
  bottomHeight: number;
  /** Optional lateral X center offset (for asymmetric/sidepod parts). */
  centerX?: number;
  /** Superellipse exponent: 2 = ellipse, >2 = squircle/boxier, <2 = diamond. */
  power?: number;
  /** Optional flat-bottom factor (0 = full curve, 1 = flat floor). */
  flatBottom?: number;
}

/**
 * Generates a smooth, watertight lofted BufferGeometry along the Z axis
 * from ordered cross-section stations, with optional front/rear end caps
 * and smooth vertex normals.
 */
export function createLoftedBodyGeometry(
  sections: LoftSection[],
  radialSegments = 24,
  capStart = true,
  capEnd = true,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const ringStride = radialSegments + 1;
  const numSections = sections.length;

  for (let s = 0; s < numSections; s++) {
    const sec = sections[s];
    const cx = sec.centerX ?? 0;
    const pow = sec.power ?? 2.2;
    const flatBottom = sec.flatBottom ?? 0.35;
    const v = numSections > 1 ? s / (numSections - 1) : 0;

    for (let r = 0; r <= radialSegments; r++) {
      const u = r / radialSegments;
      const theta = u * Math.PI * 2;
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);

      // Superellipse shaping
      const signX = Math.sign(cosT);
      const signY = Math.sign(sinT);
      const nx = signX * Math.pow(Math.abs(cosT), 2 / pow);
      let ny = signY * Math.pow(Math.abs(sinT), 2 / pow);

      // Flatten bottom slightly for aerodynamic floor/undercut
      if (ny < 0 && flatBottom > 0) {
        ny = ny * (1 - flatBottom * 0.35) - flatBottom * 0.15 * (1 - Math.abs(nx));
        ny = Math.max(-1, ny);
      }

      const x = cx + nx * sec.halfWidth;
      const y = sec.centerY + (ny >= 0 ? ny * sec.topHeight : ny * sec.bottomHeight);
      positions.push(x, y, sec.z);
      uvs.push(u, v);
    }
  }

  for (let s = 0; s < numSections - 1; s++) {
    const rowA = s * ringStride;
    const rowB = (s + 1) * ringStride;
    for (let r = 0; r < radialSegments; r++) {
      const a = rowA + r;
      const b = rowA + r + 1;
      const c = rowB + r;
      const d = rowB + r + 1;

      indices.push(a, b, d);
      indices.push(a, d, c);
    }
  }

  if (capStart && numSections > 0) {
    const first = sections[0];
    const centerIdx = positions.length / 3;
    positions.push(first.centerX ?? 0, first.centerY, first.z);
    uvs.push(0.5, 0);
    for (let r = 0; r < radialSegments; r++) {
      indices.push(centerIdx, r + 1, r);
    }
  }

  if (capEnd && numSections > 0) {
    const last = sections[numSections - 1];
    const lastRow = (numSections - 1) * ringStride;
    const centerIdx = positions.length / 3;
    positions.push(last.centerX ?? 0, last.centerY, last.z);
    uvs.push(0.5, 1);
    for (let r = 0; r < radialSegments; r++) {
      indices.push(centerIdx, lastRow + r, lastRow + r + 1);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * Generates an extruded cambered airfoil wing element spanning along X,
 * with chord along Z and thickness along Y.
 * Centered laterally at x = 0, leading edge at z = -chord/2, trailing edge at z = +chord/2.
 */
export function createAirfoilWingGeometry(
  span: number,
  chord: number,
  thickness: number,
  camber = 0.015,
  sweepZ = 0,
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const steps = 16;
  const halfC = chord / 2;

  // Build airfoil in XY where shape.x = Z (chord), shape.y = Y (thickness)
  // Upper surface from leading edge (-halfC) to trailing edge (+halfC)
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const z = -halfC + t * chord;
    // NACA-style thickness distribution
    const yt =
      5 *
      thickness *
      (0.2969 * Math.sqrt(t) - 0.126 * t - 0.3516 * t * t + 0.2843 * t * t * t - 0.1015 * t * t * t * t);
    const yc = camber * Math.sin(Math.PI * t);
    if (i === 0) shape.moveTo(z, yc + yt);
    else shape.lineTo(z, yc + yt);
  }
  // Lower surface from trailing edge back to leading edge
  for (let i = steps; i >= 0; i--) {
    const t = i / steps;
    const z = -halfC + t * chord;
    const yt =
      5 *
      thickness *
      (0.2969 * Math.sqrt(t) - 0.126 * t - 0.3516 * t * t + 0.2843 * t * t * t - 0.1015 * t * t * t * t);
    const yc = camber * Math.sin(Math.PI * t);
    shape.lineTo(z, yc - yt);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: span,
    bevelEnabled: false,
    steps: sweepZ !== 0 ? 12 : 1,
    curveSegments: 12,
  });

  // ExtrudeGeometry extrudes along +Z, with shape in XY.
  // Rotate so shape.x -> +Z (chord) and extrude depth -> X (span):
  // rotateY(-PI/2) maps (x, y, z) -> (-z, y, x).
  geo.rotateY(-Math.PI / 2);
  geo.translate(span / 2, 0, 0);

  if (sweepZ !== 0) {
    const pos = geo.attributes.position;
    const halfSpan = span / 2;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const frac = Math.abs(x) / halfSpan;
      pos.setZ(i, pos.getZ(i) + sweepZ * frac * frac);
    }
    pos.needsUpdate = true;
  }

  geo.computeVertexNormals();
  return geo;
}

