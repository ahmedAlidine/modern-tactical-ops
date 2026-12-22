import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { SolidBox3D } from './campAssets';
import {
  ECOSYSTEM_DETAIL_CATALOG,
  ECOSYSTEM_PALETTE,
  type BuildingAnchor,
  type EcosystemDetailSpec,
  type PlacementRecord,
  generateEcosystemPlacements,
} from './tacticalEcosystemMath';

export interface TacticalEcosystemStats {
  detailTypeCount: number;
  drawCalls: number;
  instancedMeshCount: number;
  totalInstances: number;
  totalTriangles: number;
  maxPropTriangles: number;
  powerLineSpans: number;
  dustParticleCount: number;
}

export interface TacticalEcosystemHandle {
  group: THREE.Group;
  stats: TacticalEcosystemStats;
  update: (delta: number, elapsed: number) => void;
  dispose: () => void;
}

export interface CreateTacticalEcosystemOptions {
  heightAt: (x: number, z: number) => number;
  isRoadOrRunway: (x: number, z: number) => boolean;
  roadZAt: (x: number) => number;
  bulletBoxes?: readonly SolidBox3D[];
  buildings?: readonly BuildingAnchor[];
  seed?: number;
}

const UP = new THREE.Vector3(0, 1, 0);
const _mat4 = new THREE.Matrix4();
const _vec3 = new THREE.Vector3();
const _scale = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _normalQuat = new THREE.Quaternion();
const _yawQuat = new THREE.Quaternion();
const _tiltQuat = new THREE.Quaternion();
const _normal = new THREE.Vector3();
const _color = new THREE.Color();
const _euler = new THREE.Euler();

/**
 * Tiny 64×64 procedural grain CanvasTexture for subtle surface grit without heavy assets.
 * Returns null in headless Node unit tests where `document` is undefined.
 */
function createMicroGrainTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#EAEAEA';
  ctx.fillRect(0, 0, 64, 64);
  for (let y = 0; y < 64; y++) {
    for (let x = 0; x < 64; x++) {
      const h = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
      const f = h - Math.floor(h);
      const v = Math.floor(210 + f * 42);
      ctx.fillStyle = `rgb(${v},${v - 2},${v - 5})`;
      ctx.fillRect(x, y, 1, 1);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 1);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Normalizes a BufferGeometry into non-indexed position + normal + uv + vertex color form
 * so every procedural prop merges cleanly without attribute mismatches.
 */
function colorizePart(
  raw: THREE.BufferGeometry,
  hex: string,
  tx = 0,
  ty = 0,
  tz = 0,
  rx = 0,
  ry = 0,
  rz = 0,
  sx = 1,
  sy = 1,
  sz = 1
): THREE.BufferGeometry {
  const g = raw.index ? raw.toNonIndexed() : raw.clone();
  raw.dispose();
  if (!g.attributes.normal) g.computeVertexNormals();
  // Ensure consistent uv attribute for safe merging
  const count = g.attributes.position.count;
  if (!g.attributes.uv) {
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  _euler.set(rx, ry, rz);
  _quat.setFromEuler(_euler);
  _vec3.set(tx, ty, tz);
  _scale.set(sx, sy, sz);
  _mat4.compose(_vec3, _quat, _scale);
  g.applyMatrix4(_mat4);

  _color.set(hex);
  const colors = new Float32Array(count * 3);
  const posAttr = g.attributes.position;
  for (let i = 0; i < count; i++) {
    // Subtle vertical ambient shading baked into vertex colors (darkens base slightly)
    const py = posAttr.getY(i);
    const ao = Math.min(1.06, Math.max(0.76, 0.84 + py * 0.08));
    colors[i * 3] = Math.min(1, _color.r * ao);
    colors[i * 3 + 1] = Math.min(1, _color.g * ao);
    colors[i * 3 + 2] = Math.min(1, _color.b * ao);
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return g;
}

function buildComposite(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  if (parts.length === 1) return parts[0];
  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  if (!merged) {
    throw new Error('Failed to merge procedural prop geometry parts');
  }
  return merged;
}

function countGeoTriangles(g: THREE.BufferGeometry): number {
  if (g.index) return Math.floor(g.index.count / 3);
  return Math.floor((g.attributes.position?.count ?? 0) / 3);
}

/**
 * Builds compact low-poly vertex-colored geometry for ANY of the 100 detail IDs.
 * Every prop uses neutral white/tinted colors when `useNeutralTint` is true (for `setColorAt`)
 * or exact palette hex codes when baked into a zone-merged static `InstancedMesh`.
 */
function buildDetailGeometry(spec: EcosystemDetailSpec, useNeutralTint: boolean): THREE.BufferGeometry {
  const c1 = useNeutralTint ? '#FFFFFF' : spec.primaryColor;
  const c2 = useNeutralTint ? '#CFCFCF' : spec.secondaryColor;
  const p = ECOSYSTEM_PALETTE;
  const d1 = useNeutralTint ? '#E8E8E8' : c1;
  const d2 = useNeutralTint ? '#B8B8B8' : c2;

  switch (spec.id) {
    // --- Zone A: Military Fortifications ---
    case 1: // T-Wall
      return buildComposite([
        colorizePart(new THREE.BoxGeometry(2.1, 0.45, 1.35), d2, 0, 0.225, 0),
        colorizePart(new THREE.BoxGeometry(2.1, 2.75, 0.42), d1, 0, 1.825, 0),
        colorizePart(new THREE.BoxGeometry(2.1, 0.24, 0.54), d2, 0, 3.12, 0),
      ]);
    case 2: // Jersey Barrier
      return buildComposite([
        colorizePart(new THREE.BoxGeometry(2.6, 0.32, 0.72), d2, 0, 0.16, 0),
        colorizePart(new THREE.BoxGeometry(2.6, 0.76, 0.36), d1, 0, 0.7, 0),
      ]);
    case 3: // Semicircular Sandbag Nest
      return buildComposite([
        colorizePart(new THREE.BoxGeometry(1.1, 0.75, 0.52), d1, -1.0, 0.375, 0.38, 0, -0.55, 0),
        colorizePart(new THREE.BoxGeometry(1.2, 0.78, 0.52), d2, 0, 0.39, 0.85),
        colorizePart(new THREE.BoxGeometry(1.1, 0.75, 0.52), d1, 1.0, 0.375, 0.38, 0, 0.55, 0),
        colorizePart(new THREE.BoxGeometry(0.95, 0.32, 0.42), d2, -0.6, 0.92, 0.65, 0, -0.35, 0),
        colorizePart(new THREE.BoxGeometry(0.95, 0.32, 0.42), d1, 0.6, 0.92, 0.65, 0, 0.35, 0),
      ]);
    case 4: // Concertina Barbed Wire Coil (3 * 36 = 108 tris)
      return buildComposite([
        colorizePart(new THREE.TorusGeometry(0.46, 0.055, 3, 6), d1, -0.85, 0.48, 0, 0, 0.25, 0),
        colorizePart(new THREE.TorusGeometry(0.46, 0.055, 3, 6), d2, 0, 0.48, 0, 0, -0.25, 0),
        colorizePart(new THREE.TorusGeometry(0.46, 0.055, 3, 6), d1, 0.85, 0.48, 0, 0, 0.25, 0),
      ]);
    case 5: // Czech Hedgehog
      return buildComposite([
        colorizePart(new THREE.BoxGeometry(1.9, 0.16, 0.16), d1, 0, 0.68, 0, 0.65, 0.4, 0.7),
        colorizePart(new THREE.BoxGeometry(1.9, 0.16, 0.16), d2, 0, 0.68, 0, -0.65, 0.4, -0.7),
        colorizePart(new THREE.BoxGeometry(1.9, 0.16, 0.16), d1, 0, 0.68, 0, 0.2, -1.0, 0.65),
      ]);
    case 6: // Dirt Trench
      return buildComposite([
        colorizePart(new THREE.BoxGeometry(4.8, 0.12, 1.5), c1, 0, 0.04, 0),
        colorizePart(new THREE.BoxGeometry(4.8, 0.42, 0.7), c2, 0, 0.2, -0.95),
        colorizePart(new THREE.BoxGeometry(4.8, 0.36, 0.65), c2, 0, 0.18, 0.92),
      ]);
    case 7: // Mortar Crater
      return buildComposite([
        colorizePart(new THREE.CylinderGeometry(1.45, 0.65, 0.18, 8), c2, 0, 0.06, 0),
        colorizePart(new THREE.CylinderGeometry(0.85, 0.5, 0.14, 7), c1, 0, 0.11, 0),
      ]);
    case 8: // FOB Command Tent
      return buildComposite([
        colorizePart(new THREE.BoxGeometry(5.6, 2.1, 3.8), c2, 0, 1.05, 0),
        colorizePart(new THREE.CylinderGeometry(0.2, 2.9, 1.35, 4), c1, 0, 2.75, 0, 0, Math.PI * 0.25, 0, 1.35, 1, 0.95),
      ]);
    case 9: // Overhead Camo Net
      return buildComposite([
        colorizePart(new THREE.BoxGeometry(4.6, 0.12, 3.6), c1, 0, 2.95, 0, 0.05, 0, -0.03),
        colorizePart(new THREE.BoxGeometry(0.12, 2.95, 0.12), c2, -2.1, 1.47, -1.6),
        colorizePart(new THREE.BoxGeometry(0.12, 2.95, 0.12), c2, 2.1, 1.47, -1.6),
        colorizePart(new THREE.BoxGeometry(0.12, 2.95, 0.12), c2, -2.1, 1.47, 1.6),
        colorizePart(new THREE.BoxGeometry(0.12, 2.95, 0.12), c2, 2.1, 1.47, 1.6),
      ]);
    case 10: // Stacked Ammo Crates
      return buildComposite([
        colorizePart(new THREE.BoxGeometry(0.95, 0.45, 0.55), d1, -0.25, 0.225, 0),
        colorizePart(new THREE.BoxGeometry(0.95, 0.45, 0.55), d2, 0.48, 0.225, 0.24, 0, 0.22, 0),
        colorizePart(new THREE.BoxGeometry(0.86, 0.4, 0.48), d1, 0.05, 0.65, 0.05, 0, -0.15, 0),
      ]);
    case 11: // Wooden Pallet
      return buildComposite([
        colorizePart(new THREE.BoxGeometry(1.2, 0.09, 1.0), c1, 0, 0.14, 0),
        colorizePart(new THREE.BoxGeometry(0.16, 0.11, 1.0), c2, -0.48, 0.055, 0),
        colorizePart(new THREE.BoxGeometry(0.16, 0.11, 1.0), c2, 0.48, 0.055, 0),
        colorizePart(new THREE.BoxGeometry(0.16, 0.11, 1.0), c2, 0, 0.055, 0),
      ]);
    case 12: // Field Generator
      return buildComposite([
        colorizePart(new THREE.BoxGeometry(1.55, 1.05, 0.92), c1, 0, 0.58, 0),
        colorizePart(new THREE.BoxGeometry(1.62, 0.14, 0.98), c2, 0, 0.07, 0),
        colorizePart(new THREE.CylinderGeometry(0.08, 0.08, 0.55, 5), c2, 0.52, 1.32, 0.2),
      ]);
    case 13: // Tripod Floodlight
      return buildComposite([
        colorizePart(new THREE.CylinderGeometry(0.05, 0.07, 2.3, 5), c1, 0, 1.15, 0),
        colorizePart(new THREE.BoxGeometry(0.68, 0.26, 0.2), c2, 0, 2.32, 0.05, 0.2, 0, 0),
        colorizePart(new THREE.BoxGeometry(0.06, 0.85, 0.06), c1, -0.22, 0.38, 0, 0, 0, -0.48),
        colorizePart(new THREE.BoxGeometry(0.06, 0.85, 0.06), c1, 0.22, 0.38, 0, 0, 0, 0.48),
      ]);
    case 14: // Fuel Drum
      return buildComposite([
        colorizePart(new THREE.CylinderGeometry(0.32, 0.32, 0.96, 8), d1, 0, 0.48, 0),
        colorizePart(new THREE.CylinderGeometry(0.34, 0.34, 0.07, 8), d2, 0, 0.32, 0),
      ]);
    case 15: // Shipping Container
      return buildComposite([
        colorizePart(new THREE.BoxGeometry(6.1, 2.55, 2.45), d1, 0, 1.275, 0),
        colorizePart(new THREE.BoxGeometry(6.16, 0.16, 2.5), d2, 0, 2.5, 0),
      ]);
    case 16: // Guard Watchtower
      return buildComposite([
        colorizePart(new THREE.BoxGeometry(0.24, 4.4, 0.24), c2, -1.15, 2.2, -1.15),
        colorizePart(new THREE.BoxGeometry(0.24, 4.4, 0.24), c2, 1.15, 2.2, -1.15),
        colorizePart(new THREE.BoxGeometry(0.24, 4.4, 0.24), c2, -1.15, 2.2, 1.15),
        colorizePart(new THREE.BoxGeometry(0.24, 4.4, 0.24), c2, 1.15, 2.2, 1.15),
        colorizePart(new THREE.BoxGeometry(2.85, 0.22, 2.85), c2, 0, 4.45, 0),
        colorizePart(new THREE.BoxGeometry(2.75, 1.05, 0.35), c1, 0, 5.05, -1.2),
        colorizePart(new THREE.BoxGeometry(2.75, 1.05, 0.35), c1, 0, 5.05, 1.2),
        colorizePart(new THREE.BoxGeometry(0.35, 1.05, 2.1), c1, -1.2, 5.05, 0),
        colorizePart(new THREE.BoxGeometry(0.35, 1.05, 2.1), c1, 1.2, 5.05, 0),
        colorizePart(new THREE.BoxGeometry(3.2, 0.18, 3.2), c2, 0, 6.75, 0),
      ]);
    case 17: // Checkpoint Boom Gate
      return buildComposite([
        colorizePart(new THREE.BoxGeometry(0.45, 1.25, 0.45), c2, 0, 0.625, 0),
        colorizePart(new THREE.BoxGeometry(4.2, 0.14, 0.14), c1, 2.0, 1.05, 0, 0, 0, 0.08),
      ]);
    case 18: // Minefield Warning Sign
      return buildComposite([
        colorizePart(new THREE.BoxGeometry(0.08, 1.2, 0.08), p.gunmetalSteel, 0, 0.6, 0),
        colorizePart(new THREE.BoxGeometry(0.68, 0.46, 0.06), c1, 0, 1.12, 0.02),
      ]);
    case 19: // Tactical Radio Antenna
      return buildComposite([
        colorizePart(new THREE.CylinderGeometry(0.04, 0.12, 6.5, 5), c1, 0, 3.25, 0),
        colorizePart(new THREE.BoxGeometry(0.95, 0.6, 0.5), c2, 0, 0.3, 0),
        colorizePart(new THREE.BoxGeometry(1.4, 0.06, 0.06), c1, 0, 5.6, 0),
      ]);
    case 20: // Tripod Heavy Machine Gun
      return buildComposite([
        colorizePart(new THREE.BoxGeometry(1.45, 0.18, 0.2), c1, 0, 1.08, 0.2),
        colorizePart(new THREE.BoxGeometry(0.32, 0.24, 0.28), c2, -0.18, 0.96, 0.05),
        colorizePart(new THREE.CylinderGeometry(0.04, 0.06, 1.05, 4), c1, 0, 0.52, 0, 0.25, 0, 0),
        colorizePart(new THREE.CylinderGeometry(0.04, 0.05, 1.08, 4), c1, -0.35, 0.48, -0.22, -0.2, 0, -0.38),
        colorizePart(new THREE.CylinderGeometry(0.04, 0.05, 1.08, 4), c1, 0.35, 0.48, -0.22, -0.2, 0, 0.38),
      ]);

    // --- Zone B: Streets & Infrastructure ---
    case 21: // Tilted Wooden Utility Pole
      return buildComposite([
        colorizePart(new THREE.CylinderGeometry(0.14, 0.19, 7.6, 6), d1, 0, 3.8, 0),
        colorizePart(new THREE.BoxGeometry(2.1, 0.14, 0.16), d2, 0, 7.15, 0),
      ]);
    case 22: // Sagging Power Lines (rendered in LineSegments, stub for catalog completeness)
      return colorizePart(new THREE.BoxGeometry(0.1, 0.1, 0.1), c1, 0, 0.05, 0);
    case 23: // Pole Transformer Box
      return buildComposite([
        colorizePart(new THREE.CylinderGeometry(0.28, 0.28, 0.85, 6), c1, 0, 0.425, 0),
        colorizePart(new THREE.BoxGeometry(0.32, 0.18, 0.26), c2, 0.18, 0.72, 0),
      ]);
    case 24: // Broken Street Lamp
      return buildComposite([
        colorizePart(new THREE.CylinderGeometry(0.08, 0.14, 5.4, 6), d1, 0, 2.7, 0),
        colorizePart(new THREE.BoxGeometry(1.35, 0.12, 0.14), d1, 0.58, 5.25, 0, 0, 0, -0.18),
        colorizePart(new THREE.BoxGeometry(0.42, 0.16, 0.26), d2, 1.15, 5.1, 0),
      ]);
    case 25: // Manhole Cover
      return colorizePart(new THREE.CylinderGeometry(0.48, 0.5, 0.05, 8), c1, 0, 0.025, 0);
    case 26: // Cracked Sidewalk Slab
      return buildComposite([
        colorizePart(new THREE.BoxGeometry(3.2, 0.14, 1.25), c1, 0, 0.07, 0),
        colorizePart(new THREE.BoxGeometry(0.85, 0.16, 0.48), c2, 0.9, 0.08, 0.35, 0, 0.18, 0.04),
      ]);
    case 27: // Worn Speed Bump
      return colorizePart(new THREE.BoxGeometry(5.6, 0.14, 0.75), c1, 0, 0.05, 0);
    case 28: // Bullet-Riddled Road Sign
      return buildComposite([
        colorizePart(new THREE.CylinderGeometry(0.04, 0.045, 2.35, 5), c2, 0, 1.175, 0),
        colorizePart(new THREE.BoxGeometry(0.72, 0.72, 0.05), c1, 0, 2.22, 0, 0, 0, 0.78),
      ]);
    case 29: // Overturned Dumpster
      return buildComposite([
        colorizePart(new THREE.BoxGeometry(1.9, 1.18, 1.28), c1, 0, 0.68, 0, 0.32, 0, 1.15),
        colorizePart(new THREE.BoxGeometry(1.96, 0.12, 1.32), c2, 0.42, 0.35, 0.25, 0.45, 0, 0.3),
      ]);
    case 30: // Black Trash Bags
      return buildComposite([
        colorizePart(new THREE.DodecahedronGeometry(0.38, 0), c1, -0.28, 0.32, 0),
        colorizePart(new THREE.DodecahedronGeometry(0.32, 0), c2, 0.28, 0.26, 0.22),
        colorizePart(new THREE.DodecahedronGeometry(0.28, 0), c1, 0.05, 0.24, -0.32),
      ]);
    case 31: // Stacked Tires
      return buildComposite([
        colorizePart(new THREE.TorusGeometry(0.34, 0.13, 4, 7), d1, 0, 0.14, 0, Math.PI * 0.5, 0, 0),
        colorizePart(new THREE.TorusGeometry(0.34, 0.13, 4, 7), d2, 0.06, 0.38, -0.04, Math.PI * 0.5, 0.1, 0),
      ]);
    case 32: // Burnt Car Hull (24 + 4*20 = 104 tris)
      return buildComposite([
        colorizePart(new THREE.BoxGeometry(1.92, 0.72, 4.15), d1, 0, 0.6, 0),
        colorizePart(new THREE.BoxGeometry(1.68, 0.58, 1.95), d2, 0, 1.22, -0.15),
        colorizePart(new THREE.CylinderGeometry(0.34, 0.34, 0.25, 5), d1, -0.88, 0.34, 1.25, 0, 0, Math.PI * 0.5),
        colorizePart(new THREE.CylinderGeometry(0.34, 0.34, 0.25, 5), d1, 0.88, 0.34, 1.25, 0, 0, Math.PI * 0.5),
        colorizePart(new THREE.CylinderGeometry(0.34, 0.34, 0.25, 5), d1, -0.88, 0.34, -1.25, 0, 0, Math.PI * 0.5),
        colorizePart(new THREE.CylinderGeometry(0.34, 0.34, 0.25, 5), d1, 0.88, 0.34, -1.25, 0, 0, Math.PI * 0.5),
      ]);
    case 33: // Stalled Truck Roadblock
      return buildComposite([
        colorizePart(new THREE.BoxGeometry(2.35, 1.15, 6.2), c2, 0, 0.92, 0),
        colorizePart(new THREE.BoxGeometry(2.25, 1.25, 2.05), c1, 0, 2.02, 1.85),
        colorizePart(new THREE.BoxGeometry(2.3, 1.35, 3.65), c1, 0, 2.08, -1.1),
      ]);
    case 34: // Abandoned Bicycle
      return buildComposite([
        colorizePart(new THREE.TorusGeometry(0.32, 0.04, 4, 6), c2, -0.52, 0.16, 0, Math.PI * 0.45, 0, 0),
        colorizePart(new THREE.TorusGeometry(0.32, 0.04, 4, 6), c2, 0.52, 0.16, 0, Math.PI * 0.45, 0, 0),
        colorizePart(new THREE.BoxGeometry(1.05, 0.06, 0.06), c1, 0, 0.26, 0.04, 0, 0, 0.08),
      ]);
    case 35: // Wheelbarrow
      return buildComposite([
        colorizePart(new THREE.BoxGeometry(0.68, 0.36, 0.92), c1, 0, 0.48, 0),
        colorizePart(new THREE.CylinderGeometry(0.18, 0.18, 0.12, 6), p.burntCarBlack, 0, 0.18, 0.55, 0, 0, Math.PI * 0.5),
        colorizePart(new THREE.BoxGeometry(0.06, 0.06, 1.5), c2, -0.26, 0.44, -0.22, -0.1, 0, 0),
        colorizePart(new THREE.BoxGeometry(0.06, 0.06, 1.5), c2, 0.26, 0.44, -0.22, -0.1, 0, 0),
      ]);
    case 36: // Exposed Water Pipe
      return buildComposite([
        colorizePart(new THREE.CylinderGeometry(0.16, 0.16, 3.6, 6), c1, 0, 0.2, 0, 0, 0, Math.PI * 0.5),
        colorizePart(new THREE.BoxGeometry(0.28, 0.28, 0.45), c2, -1.2, 0.14, 0),
        colorizePart(new THREE.BoxGeometry(0.28, 0.28, 0.45), c2, 1.2, 0.14, 0),
      ]);
    case 37: // Irrigation Culvert
      return buildComposite([
        colorizePart(new THREE.BoxGeometry(2.8, 0.95, 0.32), c1, 0, 0.475, -0.7),
        colorizePart(new THREE.BoxGeometry(2.8, 0.95, 0.32), c1, 0, 0.475, 0.7),
        colorizePart(new THREE.BoxGeometry(2.9, 0.2, 1.72), c2, 0, 0.95, 0),
      ]);
    case 38: // Crumbled Mud Wall
      return buildComposite([
        colorizePart(new THREE.BoxGeometry(2.6, 1.15, 0.48), c1, -0.75, 0.575, 0),
        colorizePart(new THREE.BoxGeometry(1.55, 0.65, 0.46), c2, 1.1, 0.325, 0.08, 0, 0.08, -0.06),
      ]);
    case 39: // Crooked Iron Gate
      return buildComposite([
        colorizePart(new THREE.BoxGeometry(0.16, 1.85, 0.16), c2, -1.0, 0.925, 0),
        colorizePart(new THREE.BoxGeometry(1.8, 1.55, 0.08), c1, 0, 0.85, 0.12, 0, 0.35, -0.08),
      ]);
    case 40: // Shop Awning
      return buildComposite([
        colorizePart(new THREE.BoxGeometry(3.2, 0.1, 1.35), c1, 0, 2.55, 0.65, 0.32, 0, 0),
        colorizePart(new THREE.BoxGeometry(0.08, 2.5, 0.08), c2, -1.5, 1.25, 0),
        colorizePart(new THREE.BoxGeometry(0.08, 2.5, 0.08), c2, 1.5, 1.25, 0),
      ]);

    // --- Zone C: Building Exteriors & Rooftops ---
    case 41: // Rooftop Water Tank
      return buildComposite([
        colorizePart(new THREE.CylinderGeometry(0.58, 0.62, 1.25, 8), d1, 0, 0.82, 0),
        colorizePart(new THREE.BoxGeometry(0.95, 0.25, 0.95), d2, 0, 0.125, 0),
      ]);
    case 42: // Satellite Dish
      return buildComposite([
        colorizePart(new THREE.CylinderGeometry(0.45, 0.08, 0.22, 7), d1, 0, 0.68, 0.1, -0.82, 0, 0),
        colorizePart(new THREE.CylinderGeometry(0.05, 0.06, 0.65, 5), d2, 0, 0.325, 0),
      ]);
    case 43: // Wall-Mounted AC Unit
      return buildComposite([
        colorizePart(new THREE.BoxGeometry(0.9, 0.56, 0.44), d1, 0, 0.28, 0.22),
        colorizePart(new THREE.CylinderGeometry(0.18, 0.18, 0.08, 6), d2, -0.18, 0.28, 0.44, Math.PI * 0.5, 0, 0),
      ]);
    case 44: // Exterior Iron Ladder
      return buildComposite([
        colorizePart(new THREE.BoxGeometry(0.06, 4.4, 0.06), c1, -0.24, 2.2, 0.12),
        colorizePart(new THREE.BoxGeometry(0.06, 4.4, 0.06), c1, 0.24, 2.2, 0.12),
        colorizePart(new THREE.BoxGeometry(0.52, 0.05, 0.05), c2, 0, 0.8, 0.12),
        colorizePart(new THREE.BoxGeometry(0.52, 0.05, 0.05), c2, 0, 1.8, 0.12),
        colorizePart(new THREE.BoxGeometry(0.52, 0.05, 0.05), c2, 0, 2.8, 0.12),
        colorizePart(new THREE.BoxGeometry(0.52, 0.05, 0.05), c2, 0, 3.8, 0.12),
      ]);
    case 45: // Rooftop Vent / Chimney
      return buildComposite([
        colorizePart(new THREE.BoxGeometry(0.65, 0.95, 0.65), c1, 0, 0.475, 0),
        colorizePart(new THREE.BoxGeometry(0.82, 0.12, 0.82), c2, 0, 1.0, 0),
      ]);
    case 46: // Rooftop Clothesline
      return buildComposite([
        colorizePart(new THREE.BoxGeometry(0.08, 1.7, 0.08), p.gunmetalSteel, -1.6, 0.85, 0),
        colorizePart(new THREE.BoxGeometry(0.08, 1.7, 0.08), p.gunmetalSteel, 1.6, 0.85, 0),
        colorizePart(new THREE.BoxGeometry(0.65, 0.58, 0.04), c1, -0.55, 1.25, 0),
        colorizePart(new THREE.BoxGeometry(0.62, 0.52, 0.04), c2, 0.55, 1.28, 0),
      ]);
    case 47: // Corrugated Zinc Roof Patch
      return colorizePart(new THREE.BoxGeometry(2.6, 0.08, 1.8), c1, 0, 0.06, 0, 0.04, 0, -0.02);
    case 48: // Shattered Window Frame
      return buildComposite([
        colorizePart(new THREE.BoxGeometry(1.1, 1.25, 0.12), c1, 0, 0, 0.04),
        colorizePart(new THREE.BoxGeometry(1.24, 0.12, 0.2), c2, 0, -0.64, 0.08),
      ]);
    case 49: // Window Security Bars
      return buildComposite([
        colorizePart(new THREE.BoxGeometry(0.05, 1.22, 0.05), c1, -0.32, 0, 0.12),
        colorizePart(new THREE.BoxGeometry(0.05, 1.22, 0.05), c1, 0, 0, 0.12),
        colorizePart(new THREE.BoxGeometry(0.05, 1.22, 0.05), c1, 0.32, 0, 0.12),
        colorizePart(new THREE.BoxGeometry(0.95, 0.05, 0.05), c2, 0, 0.3, 0.12),
        colorizePart(new THREE.BoxGeometry(0.95, 0.05, 0.05), c2, 0, -0.3, 0.12),
      ]);
    case 50: // Punctured Wooden Door
      return buildComposite([
        colorizePart(new THREE.BoxGeometry(1.05, 2.15, 0.12), c1, 0, 1.075, 0.06),
        colorizePart(new THREE.BoxGeometry(0.32, 0.45, 0.14), c2, 0.12, 1.15, 0.06),
      ]);
    case 51: // Damaged Concrete Balcony
      return buildComposite([
        colorizePart(new THREE.BoxGeometry(3.2, 0.22, 1.25), c1, 0, 0, 0.625),
        colorizePart(new THREE.BoxGeometry(2.2, 0.85, 0.16), c2, -0.45, 0.48, 1.18),
      ]);
    case 52: // Soot / Burn Decal
      return colorizePart(new THREE.BoxGeometry(1.25, 0.95, 0.04), c1, 0, 0, 0.04);
    case 53: // Bullet Impact Cluster
      return buildComposite([
        colorizePart(new THREE.BoxGeometry(0.18, 0.18, 0.05), c1, -0.18, 0.15, 0.04),
        colorizePart(new THREE.BoxGeometry(0.14, 0.14, 0.05), c2, 0.14, -0.05, 0.04),
        colorizePart(new THREE.BoxGeometry(0.12, 0.12, 0.05), c1, 0.02, 0.32, 0.04),
      ]);
    case 54: // Faded Wall Graffiti
      return colorizePart(new THREE.BoxGeometry(2.1, 0.85, 0.04), c1, 0, 0, 0.05);
    case 55: // Rooftop Parapet Segment
      return colorizePart(new THREE.BoxGeometry(2.8, 0.72, 0.28), c1, 0, 0.36, 0);
    case 56: // Mosque Minaret & Dome Landmark (<= 96 tris)
      return buildComposite([
        colorizePart(new THREE.BoxGeometry(9.5, 5.2, 9.5), c1, 0, 2.6, 0),
        colorizePart(new THREE.SphereGeometry(3.4, 7, 4, 0, Math.PI * 2, 0, Math.PI * 0.5), c2, 0, 5.15, 0),
        colorizePart(new THREE.BoxGeometry(1.9, 13.5, 1.9), c1, -4.6, 6.75, -4.6),
        colorizePart(new THREE.ConeGeometry(1.15, 3.2, 5), c2, -4.6, 15.1, -4.6),
      ]);
    case 57: // Corrugated Shop Shutter
      return colorizePart(new THREE.BoxGeometry(2.8, 2.35, 0.12), c1, 0, 1.175, 0.06);
    case 58: // Broken Shop Sign
      return colorizePart(new THREE.BoxGeometry(2.2, 0.58, 0.12), c1, 0, 0, 0.12, 0, 0, -0.14);
    case 59: // Exterior Rain Gutter
      return colorizePart(new THREE.BoxGeometry(3.4, 0.14, 0.18), c1, 0, 0, 0.1);
    case 60: // Cinderblock Pile
      return buildComposite([
        colorizePart(new THREE.BoxGeometry(0.45, 0.22, 0.24), d1, -0.25, 0.11, 0),
        colorizePart(new THREE.BoxGeometry(0.45, 0.22, 0.24), d2, 0.26, 0.11, 0.08, 0, 0.4, 0),
        colorizePart(new THREE.BoxGeometry(0.45, 0.22, 0.24), d1, 0, 0.33, -0.04, 0, -0.2, 0),
      ]);

    // --- Zone D: Building Interiors ---
    case 61: // Dusty Oriental Rug
      return buildComposite([
        colorizePart(new THREE.BoxGeometry(2.8, 0.04, 1.85), c1, 0, 0.02, 0),
        colorizePart(new THREE.BoxGeometry(2.2, 0.05, 1.28), c2, 0, 0.025, 0),
      ]);
    case 62: // Floor Cushion / Mattress
      return colorizePart(new THREE.BoxGeometry(0.95, 0.2, 1.65), c1, 0, 0.1, 0);
    case 63: // Overturned Wooden Table
      return buildComposite([
        colorizePart(new THREE.BoxGeometry(1.5, 0.09, 0.85), c1, 0, 0.42, 0, 0.48, 0, 0.65),
        colorizePart(new THREE.BoxGeometry(0.09, 0.72, 0.09), c2, -0.5, 0.22, 0.22, 0, 0, 0.7),
      ]);
    case 64: // Broken Plastic Chair
      return buildComposite([
        colorizePart(new THREE.BoxGeometry(0.48, 0.06, 0.48), c1, 0, 0.44, 0),
        colorizePart(new THREE.BoxGeometry(0.48, 0.46, 0.06), c2, 0, 0.68, -0.22),
        colorizePart(new THREE.BoxGeometry(0.07, 0.44, 0.07), c1, -0.18, 0.22, 0.18),
        colorizePart(new THREE.BoxGeometry(0.07, 0.44, 0.07), c1, 0.18, 0.22, -0.18),
      ]);
    case 65: // Open Wardrobe
      return buildComposite([
        colorizePart(new THREE.BoxGeometry(1.3, 1.95, 0.56), c1, 0, 0.975, 0),
        colorizePart(new THREE.BoxGeometry(0.58, 1.82, 0.08), c2, -0.68, 0.95, 0.45, 0, -0.65, 0),
      ]);
    case 66: // Torn Window Curtain
      return colorizePart(new THREE.BoxGeometry(0.85, 1.45, 0.08), c1, 0, 1.1, 0, 0.1, 0, 0.08);
    case 67: // Wall Shelf
      return buildComposite([
        colorizePart(new THREE.BoxGeometry(1.2, 0.08, 0.34), c1, 0, 1.35, 0),
        colorizePart(new THREE.BoxGeometry(0.24, 0.32, 0.22), c2, -0.28, 1.54, 0),
      ]);
    case 68: // Smashed CRT TV
      return buildComposite([
        colorizePart(new THREE.BoxGeometry(0.66, 0.54, 0.52), c1, 0, 0.27, 0),
        colorizePart(new THREE.BoxGeometry(0.48, 0.36, 0.06), c2, 0, 0.28, 0.26),
      ]);
    case 69: // Hanging Ceiling Fan
      return buildComposite([
        colorizePart(new THREE.CylinderGeometry(0.04, 0.04, 0.5, 5), c2, 0, 0.25, 0),
        colorizePart(new THREE.BoxGeometry(1.4, 0.04, 0.18), c1, 0, 0, 0),
        colorizePart(new THREE.BoxGeometry(0.18, 0.04, 1.4), c1, 0, 0, 0),
      ]);
    case 70: // Dangling Light Bulb
      return buildComposite([
        colorizePart(new THREE.CylinderGeometry(0.02, 0.02, 0.65, 4), c1, 0, 0.325, 0),
        colorizePart(new THREE.SphereGeometry(0.09, 5, 4), c2, 0, 0, 0),
      ]);
    case 71: // Boarded-Up Window
      return buildComposite([
        colorizePart(new THREE.BoxGeometry(1.15, 0.14, 0.07), c1, 0, 1.55, 0, 0, 0, 0.12),
        colorizePart(new THREE.BoxGeometry(1.15, 0.14, 0.07), c2, 0, 1.25, 0, 0, 0, -0.14),
      ]);
    case 72: // Interior Sandbag Firing Port
      return buildComposite([
        colorizePart(new THREE.BoxGeometry(1.15, 0.42, 0.48), c1, 0, 0.21, 0),
        colorizePart(new THREE.BoxGeometry(1.05, 0.36, 0.44), c2, 0, 0.6, 0),
      ]);
    case 73: // Abandoned Medkit
      return buildComposite([
        colorizePart(new THREE.BoxGeometry(0.42, 0.26, 0.28), c1, 0, 0.13, 0),
        colorizePart(new THREE.BoxGeometry(0.18, 0.06, 0.06), c2, 0, 0.27, 0),
      ]);
    case 74: // Wall Tactical Map
      return colorizePart(new THREE.BoxGeometry(1.4, 0.92, 0.04), c1, 0, 0, 0);
    case 75: // Wall Dampness / Crack Patch
      return colorizePart(new THREE.BoxGeometry(1.1, 0.78, 0.04), c1, 0, 0, 0);
    case 76: // Floor Rubble / Glass Shards
      return buildComposite([
        colorizePart(new THREE.DodecahedronGeometry(0.24, 0), c1, -0.35, 0.12, 0.1),
        colorizePart(new THREE.DodecahedronGeometry(0.18, 0), c2, 0.28, 0.09, -0.2),
        colorizePart(new THREE.BoxGeometry(0.32, 0.08, 0.24), c1, 0, 0.04, 0.25, 0, 0.6, 0),
      ]);
    case 77: // Plastic Bucket / Jerrycan
      return buildComposite([
        colorizePart(new THREE.BoxGeometry(0.32, 0.48, 0.19), d1, 0, 0.24, 0),
        colorizePart(new THREE.BoxGeometry(0.18, 0.08, 0.08), d2, 0, 0.51, 0),
      ]);
    case 78: // Old Gas Cylinder
      return buildComposite([
        colorizePart(new THREE.CylinderGeometry(0.18, 0.18, 0.78, 7), c1, 0, 0.39, 0),
        colorizePart(new THREE.CylinderGeometry(0.08, 0.08, 0.16, 6), c2, 0, 0.86, 0),
      ]);
    case 79: // Narrow Concrete Staircase
      return buildComposite([
        colorizePart(new THREE.BoxGeometry(1.25, 0.32, 0.55), c1, 0, 0.16, 0.9),
        colorizePart(new THREE.BoxGeometry(1.25, 0.64, 0.55), c2, 0, 0.32, 0.35),
        colorizePart(new THREE.BoxGeometry(1.25, 0.96, 0.55), c1, 0, 0.48, -0.2),
        colorizePart(new THREE.BoxGeometry(1.25, 1.28, 0.55), c2, 0, 0.64, -0.75),
      ]);
    case 80: // Blast Breach Hole Decal
      return colorizePart(new THREE.CylinderGeometry(0.78, 0.95, 0.06, 7), c1, 0, 0.03, 0);

    // --- Zone E: Nature & Terrain ---
    case 81: // Date Palm Tree (trunk + 5 arched frond blades, low-poly)
      return buildComposite([
        colorizePart(new THREE.CylinderGeometry(0.19, 0.32, 6.2, 5), d2, 0, 3.1, 0, 0.05, 0, 0),
        colorizePart(new THREE.BoxGeometry(0.55, 0.08, 3.1), d1, 0, 6.15, 1.25, 0.45, 0, 0),
        colorizePart(new THREE.BoxGeometry(0.55, 0.08, 3.1), d1, 1.15, 6.15, 0.4, 0.45, 1.25, 0),
        colorizePart(new THREE.BoxGeometry(0.55, 0.08, 3.1), d1, 0.72, 6.15, -1.02, 0.45, 2.5, 0),
        colorizePart(new THREE.BoxGeometry(0.55, 0.08, 3.1), d1, -0.72, 6.15, -1.02, 0.45, -2.5, 0),
        colorizePart(new THREE.BoxGeometry(0.55, 0.08, 3.1), d1, -1.15, 6.15, 0.4, 0.45, -1.25, 0),
      ]);
    case 82: // Olive Tree
      return buildComposite([
        colorizePart(new THREE.CylinderGeometry(0.18, 0.28, 2.35, 5), d2, 0, 1.175, 0),
        colorizePart(new THREE.DodecahedronGeometry(1.55, 0), d1, 0, 2.95, 0, 0, 0, 0, 1.15, 0.75, 1.05),
        colorizePart(new THREE.DodecahedronGeometry(1.05, 0), d1, 0.85, 2.65, 0.42, 0, 0, 0, 1, 0.72, 1),
      ]);
    case 83: // Dry Thorny Desert Shrub
      return buildComposite([
        colorizePart(new THREE.DodecahedronGeometry(0.65, 0), d1, 0, 0.42, 0, 0, 0, 0, 1.2, 0.72, 1.15),
        colorizePart(new THREE.DodecahedronGeometry(0.45, 0), d2, 0.42, 0.3, 0.25),
      ]);
    case 84: // Yellow Dry Grass Tuft (crossed low-poly blades)
      return buildComposite([
        colorizePart(new THREE.ConeGeometry(0.28, 0.65, 3), d1, -0.14, 0.32, 0, 0.12, 0, -0.16),
        colorizePart(new THREE.ConeGeometry(0.24, 0.56, 3), d2, 0.16, 0.28, 0.08, -0.1, 0.8, 0.18),
      ]);
    case 85: // Irregular Boulder
      return colorizePart(new THREE.DodecahedronGeometry(1.15, 0), d1, 0, 0.58, 0, 0.2, 0.4, 0, 1.25, 0.68, 1.05);
    case 86: // Slope Gravel Cluster
      return buildComposite([
        colorizePart(new THREE.DodecahedronGeometry(0.28, 0), d1, -0.35, 0.12, 0.12),
        colorizePart(new THREE.DodecahedronGeometry(0.22, 0), d2, 0.32, 0.1, -0.18),
      ]);
    case 87: // Dry Irrigation Ditch
      return buildComposite([
        colorizePart(new THREE.BoxGeometry(6.5, 0.08, 1.35), c1, 0, 0.04, 0),
        colorizePart(new THREE.BoxGeometry(6.5, 0.22, 0.45), c2, 0, 0.1, -0.82),
        colorizePart(new THREE.BoxGeometry(6.5, 0.22, 0.45), c2, 0, 0.1, 0.82),
      ]);
    case 88: // Palm-Frond Farm Fence
      return buildComposite([
        colorizePart(new THREE.BoxGeometry(3.8, 1.15, 0.12), c1, 0, 0.62, 0),
        colorizePart(new THREE.BoxGeometry(0.14, 1.4, 0.14), c2, -1.75, 0.7, 0),
        colorizePart(new THREE.BoxGeometry(0.14, 1.4, 0.14), c2, 1.75, 0.7, 0),
      ]);
    case 89: // Earthen Berm Mound
      return colorizePart(new THREE.CylinderGeometry(1.6, 3.8, 1.45, 6), c1, 0, 0.65, 0, 0, 0, 0, 1.4, 1, 0.72);
    case 90: // Tank Tread Marks
      return buildComposite([
        colorizePart(new THREE.BoxGeometry(0.65, 0.03, 5.2), c1, -0.95, 0.02, 0),
        colorizePart(new THREE.BoxGeometry(0.65, 0.03, 5.2), c1, 0.95, 0.02, 0),
      ]);
    case 91: // Winding Dirt Road Patch
      return colorizePart(new THREE.BoxGeometry(6.5, 0.04, 3.4), c1, 0, 0.02, 0);
    case 92: // Eroded Asphalt Patch
      return colorizePart(new THREE.BoxGeometry(4.8, 0.045, 2.8), c1, 0, 0.022, 0);
    case 93: // Burnt Tree Stump
      return buildComposite([
        colorizePart(new THREE.CylinderGeometry(0.28, 0.42, 0.95, 6), c1, 0, 0.475, 0),
        colorizePart(new THREE.BoxGeometry(0.55, 0.14, 0.18), c2, 0.25, 0.18, 0, 0, 0.5, -0.3),
      ]);
    case 94: // Dry Reeds Cluster
      return buildComposite([
        colorizePart(new THREE.CylinderGeometry(0.03, 0.05, 1.65, 4), d1, -0.18, 0.825, 0, 0.08, 0, -0.1),
        colorizePart(new THREE.CylinderGeometry(0.03, 0.05, 1.45, 4), d2, 0.18, 0.725, 0.12, -0.06, 0, 0.1),
        colorizePart(new THREE.CylinderGeometry(0.03, 0.05, 1.25, 4), d1, 0, 0.625, -0.16, 0.05, 0, 0.04),
      ]);
    case 95: // Cracked Mud Flat
      return colorizePart(new THREE.CylinderGeometry(2.6, 2.8, 0.05, 6), c1, 0, 0.025, 0);
    case 96: // Wind Dust Particle (rendered as THREE.Points)
      return colorizePart(new THREE.BoxGeometry(0.1, 0.1, 0.1), c1, 0, 0, 0);
    case 97: // Multi-Tone Ground Patch
      return colorizePart(new THREE.CylinderGeometry(3.2, 3.5, 0.04, 6), c1, 0, 0.02, 0);
    case 98: // Small Rock Alcove
      return buildComposite([
        colorizePart(new THREE.BoxGeometry(3.6, 2.4, 2.2), c1, 0, 1.15, -1.2),
        colorizePart(new THREE.BoxGeometry(1.4, 1.9, 2.4), c2, -1.8, 0.9, 0.2),
        colorizePart(new THREE.BoxGeometry(1.4, 1.7, 2.4), c2, 1.8, 0.8, 0.2),
        colorizePart(new THREE.BoxGeometry(4.2, 0.45, 3.2), c1, 0, 2.35, -0.2),
      ]);
    case 99: // Stone Water Well
      return buildComposite([
        colorizePart(new THREE.CylinderGeometry(1.15, 1.25, 1.05, 8), c1, 0, 0.525, 0),
        colorizePart(new THREE.BoxGeometry(0.14, 1.8, 0.14), c2, -0.95, 1.5, 0),
        colorizePart(new THREE.BoxGeometry(0.14, 1.8, 0.14), c2, 0.95, 1.5, 0),
        colorizePart(new THREE.BoxGeometry(2.2, 0.14, 0.95), c2, 0, 2.45, 0),
      ]);
    case 100: // Mud-Brick Livestock Pen
      return buildComposite([
        colorizePart(new THREE.BoxGeometry(7.2, 1.15, 0.35), c1, 0, 0.575, -3.4),
        colorizePart(new THREE.BoxGeometry(7.2, 1.15, 0.35), c1, 0, 0.575, 3.4),
        colorizePart(new THREE.BoxGeometry(0.35, 1.15, 6.45), c2, -3.42, 0.575, 0),
        colorizePart(new THREE.BoxGeometry(0.35, 1.15, 4.4), c2, 3.42, 0.575, -1.0),
      ]);
    default:
      return colorizePart(new THREE.BoxGeometry(0.5, 0.5, 0.5), d1, 0, 0.25, 0);
  }
}

/**
 * Extracts grounded static building rooftops/walls directly from campEnv.bulletBoxes
 * so Zone C & D props align accurately with real world structures (including tilted Grand City blocks).
 */
export function extractBuildingAnchors(bulletBoxes: readonly SolidBox3D[]): BuildingAnchor[] {
  const anchors: BuildingAnchor[] = [];
  const tmpFwd = new THREE.Vector3();
  const tmpQuat = new THREE.Quaternion();
  for (let i = 0; i < bulletBoxes.length; i++) {
    const b = bulletBoxes[i];
    const minY = b.center.y - b.halfExtents.y;
    const h = b.halfExtents.y * 2;
    const w = b.halfExtents.x * 2;
    const d = b.halfExtents.z * 2;
    if (minY > 0.65 || h < 2.8 || h > 28) continue;
    if (Math.min(w, d) < 3.2 || Math.max(w, d) > 46) continue;
    // Skip thin perimeter fence segments
    if (Math.min(w, d) < 3.8 && Math.max(w, d) > 18) continue;
    tmpQuat.copy(b.invQuat).invert();
    tmpFwd.set(0, 0, 1).applyQuaternion(tmpQuat);
    const yaw = Math.atan2(tmpFwd.x, tmpFwd.z);
    anchors.push({
      cx: b.center.x,
      cz: b.center.z,
      halfW: b.halfExtents.x,
      halfD: b.halfExtents.z,
      topY: b.center.y + b.halfExtents.y,
      yaw,
    });
  }
  return anchors;
}

function composePlacementMatrix(p: PlacementRecord, alignToSlope: boolean): THREE.Matrix4 {
  if (alignToSlope) {
    _normal.set(p.nx, p.ny, p.nz).normalize();
    _normalQuat.setFromUnitVectors(UP, _normal);
    _yawQuat.setFromAxisAngle(UP, p.yaw);
    _quat.multiplyQuaternions(_normalQuat, _yawQuat);
  } else {
    _quat.setFromAxisAngle(UP, p.yaw);
  }
  if (p.tiltZ !== 0) {
    _tiltQuat.setFromAxisAngle(new THREE.Vector3(0, 0, 1), p.tiltZ);
    _quat.multiply(_tiltQuat);
  }
  _vec3.set(p.x, p.y, p.z);
  _scale.setScalar(p.scale);
  _mat4.compose(_vec3, _quat, _scale);
  return _mat4;
}

/**
 * Creates the full 100-detail Squad-like tactical environment ecosystem:
 * - 24 hero `THREE.InstancedMesh` batches (`frustumCulled = true`, `matrixAutoUpdate = false`)
 * - 5 zone-merged `THREE.InstancedMesh` batches (`count = 1`) for low-count unique details
 * - 1 `THREE.LineSegments` for sagging catenary overhead power lines
 * - 1 `THREE.Points` for animated low-lying desert wind dust
 * Total = 31 draw calls (strictly under 35!).
 */
export function createTacticalEcosystem(options: CreateTacticalEcosystemOptions): TacticalEcosystemHandle {
  const group = new THREE.Group();
  group.name = 'tactical_ecosystem_100_details';

  const buildings =
    options.buildings ?? (options.bulletBoxes ? extractBuildingAnchors(options.bulletBoxes) : []);

  const layout = generateEcosystemPlacements({
    heightAt: options.heightAt,
    isRoadOrRunway: options.isRoadOrRunway,
    roadZAt: options.roadZAt,
    buildings,
    seed: options.seed,
  });

  const disposables: {
    geos: THREE.BufferGeometry[];
    mats: THREE.Material[];
    texs: THREE.Texture[];
  } = { geos: [], mats: [], texs: [] };

  const microGrainTex = createMicroGrainTexture();
  if (microGrainTex) disposables.texs.push(microGrainTex);

  const sharedMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.9,
    metalness: 0.1,
    ...(microGrainTex ? { map: microGrainTex } : {}),
  });
  disposables.mats.push(sharedMat);

  let instancedMeshCount = 0;
  let drawCalls = 0;
  let totalTriangles = 0;
  let maxPropTriangles = 0;

  // Group static zone batches so we emit only 5 draw calls for all remaining unique props
  const zoneStaticBuckets: Record<string, THREE.BufferGeometry[]> = {
    zone_a_static: [],
    zone_b_static: [],
    zone_c_static: [],
    zone_d_static: [],
    zone_e_static: [],
  };

  for (const spec of ECOSYSTEM_DETAIL_CATALOG) {
    if (spec.batchKey === 'lines_power' || spec.batchKey === 'points_dust') continue;

    const placements = layout.byDetailId.get(spec.id) ?? [];
    if (placements.length === 0) continue;

    const isHeroInstanced = spec.batchKey.startsWith('inst_');
    const protoGeo = buildDetailGeometry(spec, isHeroInstanced);
    const tris = countGeoTriangles(protoGeo);
    if (tris > maxPropTriangles) maxPropTriangles = tris;

    if (isHeroInstanced) {
      disposables.geos.push(protoGeo);
      const mesh = new THREE.InstancedMesh(protoGeo, sharedMat, placements.length);
      mesh.name = `eco_${spec.key}`;
      mesh.frustumCulled = true;
      mesh.matrixAutoUpdate = false;
      mesh.castShadow = false;
      mesh.receiveShadow = false;

      const alignToSlope = spec.zone === 'E' || spec.placementKind === 'nature';
      for (let i = 0; i < placements.length; i++) {
        const p = placements[i];
        mesh.setMatrixAt(i, composePlacementMatrix(p, alignToSlope));
        _color.set(p.colorHex);
        mesh.setColorAt(i, _color);
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.updateMatrix();
      mesh.computeBoundingSphere();

      group.add(mesh);
      instancedMeshCount += 1;
      drawCalls += 1;
      totalTriangles += tris * placements.length;
    } else {
      const bucket = zoneStaticBuckets[spec.batchKey];
      if (bucket) {
        const alignToSlope = spec.zone === 'E' || spec.placementKind === 'ground_decal';
        for (let i = 0; i < placements.length; i++) {
          const p = placements[i];
          const instGeo = protoGeo.clone();
          instGeo.applyMatrix4(composePlacementMatrix(p, alignToSlope));
          bucket.push(instGeo);
          totalTriangles += tris;
        }
      }
      protoGeo.dispose();
    }
  }

  // Finalize the 5 zone-merged static InstancedMeshes (count = 1 each, zero individual Mesh props)
  for (const [zoneKey, parts] of Object.entries(zoneStaticBuckets)) {
    if (parts.length === 0) continue;
    const merged = mergeGeometries(parts, false);
    for (const pt of parts) pt.dispose();
    if (!merged) continue;
    disposables.geos.push(merged);

    const mesh = new THREE.InstancedMesh(merged, sharedMat, 1);
    mesh.name = `eco_${zoneKey}`;
    mesh.frustumCulled = true;
    mesh.matrixAutoUpdate = false;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    _mat4.identity();
    mesh.setMatrixAt(0, _mat4);
    mesh.instanceMatrix.needsUpdate = true;
    mesh.updateMatrix();
    mesh.computeBoundingSphere();

    group.add(mesh);
    instancedMeshCount += 1;
    drawCalls += 1;
  }

  // Zone B #22: Sagging overhead power lines (1 single THREE.LineSegments draw call)
  if (layout.powerLines.length > 0) {
    const segsPerSpan = 6;
    const verts = new Float32Array(layout.powerLines.length * segsPerSpan * 2 * 3);
    let ptr = 0;
    for (let i = 0; i < layout.powerLines.length; i++) {
      const sp = layout.powerLines[i];
      for (let s = 0; s < segsPerSpan; s++) {
        const t0 = s / segsPerSpan;
        const t1 = (s + 1) / segsPerSpan;
        const sag0 = 4 * t0 * (1 - t0) * sp.sag;
        const sag1 = 4 * t1 * (1 - t1) * sp.sag;
        verts[ptr++] = sp.x1 + (sp.x2 - sp.x1) * t0;
        verts[ptr++] = sp.y1 + (sp.y2 - sp.y1) * t0 - sag0;
        verts[ptr++] = sp.z1 + (sp.z2 - sp.z1) * t0;
        verts[ptr++] = sp.x1 + (sp.x2 - sp.x1) * t1;
        verts[ptr++] = sp.y1 + (sp.y2 - sp.y1) * t1 - sag1;
        verts[ptr++] = sp.z1 + (sp.z2 - sp.z1) * t1;
      }
    }
    const lineGeo = new THREE.BufferGeometry();
    lineGeo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
    lineGeo.computeBoundingSphere();
    const lineMat = new THREE.LineBasicMaterial({ color: ECOSYSTEM_PALETTE.burntCarBlack });
    disposables.geos.push(lineGeo);
    disposables.mats.push(lineMat);

    const lines = new THREE.LineSegments(lineGeo, lineMat);
    lines.name = 'eco_power_lines';
    lines.frustumCulled = true;
    lines.matrixAutoUpdate = false;
    lines.updateMatrix();
    group.add(lines);
    drawCalls += 1;
  }

  // Zone E #96: Low-lying wind dust particles (1 single THREE.Points draw call)
  const dustPlacements = layout.byDetailId.get(96) ?? [];
  let dustPosAttr: THREE.BufferAttribute | null = null;
  const dustBaseX = new Float32Array(dustPlacements.length);
  const dustBaseY = new Float32Array(dustPlacements.length);
  const dustBaseZ = new Float32Array(dustPlacements.length);
  const dustSpeed = new Float32Array(dustPlacements.length);

  if (dustPlacements.length > 0) {
    const dustPositions = new Float32Array(dustPlacements.length * 3);
    for (let i = 0; i < dustPlacements.length; i++) {
      const p = dustPlacements[i];
      dustBaseX[i] = p.x;
      dustBaseY[i] = p.y;
      dustBaseZ[i] = p.z;
      dustSpeed[i] = 1.6 + (i % 5) * 0.55;
      dustPositions[i * 3] = p.x;
      dustPositions[i * 3 + 1] = p.y;
      dustPositions[i * 3 + 2] = p.z;
    }
    const dustGeo = new THREE.BufferGeometry();
    dustPosAttr = new THREE.BufferAttribute(dustPositions, 3);
    dustGeo.setAttribute('position', dustPosAttr);
    dustGeo.computeBoundingSphere();
    const dustMat = new THREE.PointsMaterial({
      color: ECOSYSTEM_PALETTE.tanSand,
      size: 0.72,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    });
    disposables.geos.push(dustGeo);
    disposables.mats.push(dustMat);

    const points = new THREE.Points(dustGeo, dustMat);
    points.name = 'eco_wind_dust';
    points.frustumCulled = true;
    points.matrixAutoUpdate = false;
    points.updateMatrix();
    group.add(points);
    drawCalls += 1;
  }

  let dustAccum = 0;
  const update = (delta: number, elapsed: number) => {
    if (!dustPosAttr) return;
    // Update wind dust at ~20Hz for ultra-low mobile CPU cost (zero GC allocations)
    dustAccum += delta;
    if (dustAccum < 0.05) return;
    dustAccum = 0;
    const arr = dustPosAttr.array as Float32Array;
    const count = dustBaseX.length;
    for (let i = 0; i < count; i++) {
      const drift = ((elapsed * dustSpeed[i] + i * 3.1) % 36) - 18;
      arr[i * 3] = dustBaseX[i] + drift;
      arr[i * 3 + 1] = dustBaseY[i] + Math.sin(elapsed * 0.7 + i * 1.1) * 0.28;
      arr[i * 3 + 2] = dustBaseZ[i] + Math.cos(elapsed * 0.45 + i * 0.9) * 1.2;
    }
    dustPosAttr.needsUpdate = true;
  };

  const dispose = () => {
    for (const g of disposables.geos) g.dispose();
    for (const m of disposables.mats) m.dispose();
    for (const t of disposables.texs) t.dispose();
  };

  return {
    group,
    stats: {
      detailTypeCount: ECOSYSTEM_DETAIL_CATALOG.length,
      drawCalls,
      instancedMeshCount,
      totalInstances: layout.totalInstances,
      totalTriangles,
      maxPropTriangles,
      powerLineSpans: layout.powerLines.length,
      dustParticleCount: dustPlacements.length,
    },
    update,
    dispose,
  };
}
