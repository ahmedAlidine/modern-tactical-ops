import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BoxCollider2D, SolidBox3D, registerBoxOBB } from './campAssets';
import { WalkableSurfaceRecord } from './spatialGrid';

export interface LocalBoxSpec {
  cx: number;
  cy: number;
  cz: number;
  w: number;
  h: number;
  d: number;
  playerSolid: boolean;
  bulletSolid: boolean;
}

export interface LocalWalkableSpec {
  kind: 'floor' | 'roof' | 'stair';
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  yStart: number;
  yEnd: number;
  rampAxis?: 'x' | 'z';
}

export interface WallOpeningSpec {
  from: number;
  to: number;
  kind: 'door' | 'window';
  openTop?: number;
  sillH?: number;
}

export interface EnterableBuildingBlueprint {
  id: string;
  width: number;
  depth: number;
  floors: number;
  storyH: number;
  roofY: number;
  wallGeo: THREE.BufferGeometry;
  slabGeo: THREE.BufferGeometry;
  trimGeo: THREE.BufferGeometry;
  colliders: LocalBoxSpec[];
  walkables: LocalWalkableSpec[];
  doorWorldOffset: { x: number; z: number };
}

const DEFAULT_WALL_T = 0.34;
const DEFAULT_DOOR_H = 2.4;
const DEFAULT_WIN_SILL_H = 0.95;
const DEFAULT_WIN_TOP_H = 2.25; // 1.3m tall window opening

function prepBox(
  w: number,
  h: number,
  d: number,
  cx: number,
  cy: number,
  cz: number
): THREE.BufferGeometry {
  const raw = new THREE.BoxGeometry(w, h, d);
  const g = raw.index ? raw.toNonIndexed() : raw;
  g.translate(cx, cy, cz);
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  // Remove tangent/color attributes so mergeGeometries never fails
  for (const k of Object.keys(g.attributes)) {
    if (k !== 'position' && k !== 'normal' && k !== 'uv') {
      g.deleteAttribute(k);
    }
  }
  // Ensure consistent world-scaled box UVs (fallback for shaders that sample UVs)
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const nrm = g.getAttribute('normal') as THREE.BufferAttribute;
  const uv = g.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const nx = Math.abs(nrm.getX(i));
    const ny = Math.abs(nrm.getY(i));
    const nz = Math.abs(nrm.getZ(i));
    if (ny >= nx && ny >= nz) {
      uv.setXY(i, x * 0.25, z * 0.25);
    } else if (nx >= nz) {
      uv.setXY(i, z * 0.25, y * 0.25);
    } else {
      uv.setXY(i, x * 0.25, y * 0.25);
    }
  }
  if (raw !== g) raw.dispose();
  return g;
}

function safeMerge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  if (parts.length === 0) return new THREE.BoxGeometry(0.01, 0.01, 0.01);
  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  if (!merged) {
    throw new Error('Failed to merge enterable city building geometries.');
  }
  merged.computeBoundingSphere();
  return merged;
}

function pushBox(
  geoParts: THREE.BufferGeometry[],
  colliders: LocalBoxSpec[] | null,
  cx: number,
  cy: number,
  cz: number,
  w: number,
  h: number,
  d: number,
  playerSolid = true,
  bulletSolid = true
): void {
  if (w <= 0.02 || h <= 0.02 || d <= 0.02) return;
  geoParts.push(prepBox(w, h, d, cx, cy, cz));
  if (colliders && (playerSolid || bulletSolid)) {
    colliders.push({ cx, cy, cz, w, h, d, playerSolid, bulletSolid });
  }
}

/**
 * Generates solid masonry around real hollow doorways and windows along X or Z axis.
 * ZERO fake painted planes: players can see, walk (doors), and shoot straight through openings.
 */
function pushHollowWall(
  wallParts: THREE.BufferGeometry[],
  trimParts: THREE.BufferGeometry[],
  colliders: LocalBoxSpec[],
  axis: 'x' | 'z',
  fixedCoord: number,
  spanStart: number,
  spanEnd: number,
  yBase: number,
  height: number,
  thickness: number,
  openings: WallOpeningSpec[]
): void {
  const sorted = openings
    .filter((o) => o.to > spanStart + 0.05 && o.from < spanEnd - 0.05)
    .map((o) => ({
      ...o,
      from: Math.max(spanStart + 0.15, o.from),
      to: Math.min(spanEnd - 0.15, o.to),
    }))
    .filter((o) => o.to - o.from > 0.25)
    .sort((a, b) => a.from - b.from);

  const addSeg = (
    parts: THREE.BufferGeometry[],
    a0: number,
    a1: number,
    y0: number,
    y1: number,
    thick: number,
    fixedOff = 0,
    collide = true
  ) => {
    const len = a1 - a0;
    const h = y1 - y0;
    if (len <= 0.04 || h <= 0.04) return;
    const mid = (a0 + a1) * 0.5;
    const cy = (y0 + y1) * 0.5;
    const cx = axis === 'x' ? mid : fixedCoord + fixedOff;
    const cz = axis === 'x' ? fixedCoord + fixedOff : mid;
    const w = axis === 'x' ? len : thick;
    const d = axis === 'x' ? thick : len;
    pushBox(parts, collide ? colliders : null, cx, cy, cz, w, h, d, collide, collide);
  };

  let cursor = spanStart;
  for (const op of sorted) {
    if (op.from > cursor + 0.04) {
      addSeg(wallParts, cursor, op.from, yBase, yBase + height, thickness);
    }

    if (op.kind === 'door') {
      const openTop = Math.min(yBase + height, yBase + (op.openTop ?? DEFAULT_DOOR_H));
      if (openTop < yBase + height - 0.04) {
        addSeg(wallParts, op.from, op.to, openTop, yBase + height, thickness);
      }
      // Door lintel frame trim
      addSeg(trimParts, op.from - 0.08, op.to + 0.08, openTop - 0.06, openTop + 0.08, thickness + 0.1, 0, false);
    } else {
      const sillY = yBase + (op.sillH ?? DEFAULT_WIN_SILL_H);
      const topY = Math.min(yBase + height, yBase + (op.openTop ?? DEFAULT_WIN_TOP_H));
      // Masonry sill below window
      addSeg(wallParts, op.from, op.to, yBase, sillY, thickness);
      // Masonry header above window
      if (topY < yBase + height - 0.04) {
        addSeg(wallParts, op.from, op.to, topY, yBase + height, thickness);
      }
      // Recessed window sill & lintel trim (pure visual, zero obstruction)
      addSeg(trimParts, op.from - 0.08, op.to + 0.08, sillY - 0.09, sillY + 0.03, thickness + 0.14, 0, false);
      addSeg(trimParts, op.from - 0.08, op.to + 0.08, topY - 0.03, topY + 0.09, thickness + 0.12, 0, false);
      // Vertical side jamb trim
      addSeg(trimParts, op.from - 0.05, op.from + 0.05, sillY, topY, thickness + 0.06, 0, false);
      addSeg(trimParts, op.to - 0.05, op.to + 0.05, sillY, topY, thickness + 0.06, 0, false);
    }

    cursor = Math.max(cursor, op.to);
  }

  if (cursor < spanEnd - 0.04) {
    addSeg(wallParts, cursor, spanEnd, yBase, yBase + height, thickness);
  }
}

/**
 * Horizontal floor or roof slab with a real open stairwell cutout hole so players climb cleanly.
 * Top surface of the slab sits EXACTLY at `topY`.
 */
function pushSlabWithCutout(
  slabParts: THREE.BufferGeometry[],
  colliders: LocalBoxSpec[],
  walkables: LocalWalkableSpec[],
  kind: 'floor' | 'roof',
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
  topY: number,
  thickness: number,
  hole: { minX: number; maxX: number; minZ: number; maxZ: number } | null
): void {
  const cy = topY - thickness * 0.5;
  const addRect = (x0: number, x1: number, z0: number, z1: number) => {
    if (x1 - x0 < 0.12 || z1 - z0 < 0.12) return;
    pushBox(
      slabParts,
      colliders,
      (x0 + x1) * 0.5,
      cy,
      (z0 + z1) * 0.5,
      x1 - x0,
      thickness,
      z1 - z0,
      false,
      true
    );
    walkables.push({
      kind,
      minX: x0,
      maxX: x1,
      minZ: z0,
      maxZ: z1,
      yStart: topY,
      yEnd: topY,
    });
  };

  if (!hole) {
    addRect(minX, maxX, minZ, maxZ);
    return;
  }
  const hx0 = Math.max(minX, hole.minX);
  const hx1 = Math.min(maxX, hole.maxX);
  const hz0 = Math.max(minZ, hole.minZ);
  const hz1 = Math.min(maxZ, hole.maxZ);
  if (hx1 <= hx0 || hz1 <= hz0) {
    addRect(minX, maxX, minZ, maxZ);
    return;
  }

  // Left strip (full Z)
  addRect(minX, hx0, minZ, maxZ);
  // Right strip (full Z)
  addRect(hx1, maxX, minZ, maxZ);
  // Back strip (between hole X)
  addRect(hx0, hx1, minZ, hz0);
  // Front strip (between hole X)
  addRect(hx0, hx1, hz1, maxZ);
}

/**
 * Wide, smooth U-shaped interior concrete stairwell placed in the NW corner of a building.
 * Open mouth faces +Z (toward the main room / front entrance).
 * - Flight 1 (West side): ascends -Z from runMaxZ (yBase) to landMaxZ (halfY)
 * - Half-landing (North side of shaft): flat deck at halfY
 * - Flight 2 (East side): ascends +Z from landMaxZ (halfY) to runMaxZ (nextFloorY)
 */
function addUStairwell(
  wallParts: THREE.BufferGeometry[],
  slabParts: THREE.BufferGeometry[],
  trimParts: THREE.BufferGeometry[],
  colliders: LocalBoxSpec[],
  walkables: LocalWalkableSpec[],
  shaft: { minX: number; maxX: number; minZ: number; maxZ: number },
  groundTopY: number,
  floors: number,
  storyH: number,
  withRoofBulkhead: boolean
): void {
  const shaftW = shaft.maxX - shaft.minX;
  const shaftD = shaft.maxZ - shaft.minZ;
  const midX = (shaft.minX + shaft.maxX) * 0.5;
  const landingD = Math.min(1.45, shaftD * 0.28);
  const landMaxZ = shaft.minZ + landingD;
  const runMaxZ = shaft.maxZ;
  const runLen = Math.max(2.2, runMaxZ - landMaxZ);

  const westMinX = shaft.minX + 0.04;
  const westMaxX = midX - 0.07;
  const eastMinX = midX + 0.07;
  const eastMaxX = shaft.maxX - 0.04;
  const westW = westMaxX - westMinX;
  const eastW = eastMaxX - eastMinX;

  for (let f = 0; f < floors; f++) {
    const y0 = f === 0 ? groundTopY : f * storyH;
    const yTop = (f + 1) * storyH;
    const halfY = (y0 + yTop) * 0.5;
    const rise = halfY - y0;
    const stepsPerFlight = Math.max(7, Math.ceil(rise / 0.23));
    const stepH = rise / stepsPerFlight;
    const stepD = runLen / stepsPerFlight;

    // Central spine divider between the two flights
    pushBox(
      wallParts,
      colliders,
      midX,
      y0 + (yTop - y0) * 0.5,
      (landMaxZ + runMaxZ) * 0.5,
      0.14,
      yTop - y0,
      runLen,
      true,
      true
    );

    // East stairwell interior partition (open only at +Z entrance!)
    pushBox(
      wallParts,
      colliders,
      shaft.maxX + 0.09,
      y0 + (yTop - y0) * 0.5,
      (shaft.minZ + shaft.maxZ) * 0.5,
      0.18,
      yTop - y0,
      shaftD,
      true,
      true
    );

    // Concrete half-landing at north end of shaft
    pushBox(
      slabParts,
      colliders,
      midX,
      halfY - 0.11,
      (shaft.minZ + landMaxZ) * 0.5,
      shaftW,
      0.22,
      landingD,
      false,
      true
    );
    walkables.push({
      kind: 'floor',
      minX: shaft.minX,
      maxX: shaft.maxX,
      minZ: shaft.minZ,
      maxZ: landMaxZ,
      yStart: halfY,
      yEnd: halfY,
    });

    // Flight 1 (West side): ascends -Z from runMaxZ (y0) to landMaxZ (halfY)
    for (let s = 0; s < stepsPerFlight; s++) {
      const top = y0 + (s + 1) * stepH;
      const cz = runMaxZ - (s + 0.5) * stepD;
      pushBox(
        wallParts,
        colliders,
        (westMinX + westMaxX) * 0.5,
        y0 + (top - y0) * 0.5,
        cz,
        westW,
        top - y0,
        stepD + 0.02,
        false,
        true
      );
    }
    walkables.push({
      kind: 'stair',
      minX: westMinX - 0.08,
      maxX: westMaxX + 0.08,
      minZ: landMaxZ,
      maxZ: runMaxZ,
      yStart: halfY, // at minZ (landMaxZ)
      yEnd: y0, // at maxZ (runMaxZ)
      rampAxis: 'z',
    });

    // Flight 2 (East side): ascends +Z from landMaxZ (halfY) to runMaxZ (yTop)
    for (let s = 0; s < stepsPerFlight; s++) {
      const top = halfY + (s + 1) * stepH;
      const cz = landMaxZ + (s + 0.5) * stepD;
      const blockH = (s + 1) * stepH + 0.22;
      pushBox(
        wallParts,
        colliders,
        (eastMinX + eastMaxX) * 0.5,
        top - blockH * 0.5,
        cz,
        eastW,
        blockH,
        stepD + 0.02,
        false,
        true
      );
    }
    walkables.push({
      kind: 'stair',
      minX: eastMinX - 0.08,
      maxX: eastMaxX + 0.08,
      minZ: landMaxZ,
      maxZ: runMaxZ,
      yStart: halfY, // at minZ (landMaxZ)
      yEnd: yTop, // at maxZ (runMaxZ)
      rampAxis: 'z',
    });
  }

  // Rooftop stairwell bulkhead cover with wide open exit doorway onto the roof deck
  if (withRoofBulkhead) {
    const roofY = floors * storyH;
    const bhH = 2.65;
    const wt = 0.24;
    // West, East, and Back walls around the stairwell exit
    pushBox(wallParts, colliders, shaft.minX - wt * 0.5, roofY + bhH * 0.5, (shaft.minZ + shaft.maxZ) * 0.5, wt, bhH, shaftD + wt * 2, true, true);
    pushBox(wallParts, colliders, shaft.maxX + wt * 0.5, roofY + bhH * 0.5, (shaft.minZ + shaft.maxZ) * 0.5, wt, bhH, shaftD + wt * 2, true, true);
    pushBox(wallParts, colliders, midX, roofY + bhH * 0.5, shaft.minZ - wt * 0.5, shaftW + wt * 2, bhH, wt, true, true);
    // Low guard parapet blocking west stairwell drop-off, leaving EAST half wide open to walk onto roof!
    pushBox(wallParts, colliders, (westMinX + westMaxX) * 0.5, roofY + 0.52, shaft.maxZ, westW + 0.16, 1.04, 0.2, true, true);
    // Overhead lintel above the rooftop doorway
    pushBox(wallParts, colliders, (eastMinX + eastMaxX) * 0.5, roofY + bhH - 0.18, shaft.maxZ, eastW + 0.2, 0.36, wt, true, true);
    // Bulkhead roof cap + overhanging concrete trim cornice
    pushBox(slabParts, colliders, midX, roofY + bhH + 0.11, (shaft.minZ + shaft.maxZ) * 0.5, shaftW + 0.68, 0.22, shaftD + 0.68, false, true);
    pushBox(trimParts, null, midX, roofY + bhH + 0.23, (shaft.minZ + shaft.maxZ) * 0.5, shaftW + 0.86, 0.08, shaftD + 0.86, false, false);
  }
}

function addRoofParapet(
  wallParts: THREE.BufferGeometry[],
  trimParts: THREE.BufferGeometry[],
  colliders: LocalBoxSpec[],
  hw: number,
  hd: number,
  roofY: number,
  parapetH = 0.92,
  parapetT = 0.3
): void {
  const cy = roofY + parapetH * 0.5;
  pushBox(wallParts, colliders, 0, cy, -hd + parapetT * 0.5, hw * 2, parapetH, parapetT, true, true);
  pushBox(wallParts, colliders, 0, cy, hd - parapetT * 0.5, hw * 2, parapetH, parapetT, true, true);
  pushBox(wallParts, colliders, -hw + parapetT * 0.5, cy, 0, parapetT, parapetH, hd * 2 - parapetT * 2, true, true);
  pushBox(wallParts, colliders, hw - parapetT * 0.5, cy, 0, parapetT, parapetH, hd * 2 - parapetT * 2, true, true);

  // Subtle coping cap trim along top of parapet walls
  const capY = roofY + parapetH + 0.05;
  pushBox(trimParts, null, 0, capY, -hd + parapetT * 0.5, hw * 2 + 0.12, 0.1, parapetT + 0.1, false, false);
  pushBox(trimParts, null, 0, capY, hd - parapetT * 0.5, hw * 2 + 0.12, 0.1, parapetT + 0.1, false, false);
  pushBox(trimParts, null, -hw + parapetT * 0.5, capY, 0, parapetT + 0.1, 0.1, hd * 2 - parapetT * 2, false, false);
  pushBox(trimParts, null, hw - parapetT * 0.5, capY, 0, parapetT + 0.1, 0.1, hd * 2 - parapetT * 2, false, false);
}

/**
 * Builds an enterable residential desert house with:
 * - Real open front & back doorways
 * - Real hollow windows on ALL 4 facades on every floor
 * - Interior concrete U-shaped stairs to climb smoothly to the roof
 * - Walkable flat roof with tactical parapet & stairwell bulkhead
 */
export function buildResidentialHouseBlueprint(
  id: string,
  width: number,
  depth: number,
  floors: 1 | 2,
  storyH = 3.6
): EnterableBuildingBlueprint {
  const hw = width * 0.5;
  const hd = depth * 0.5;
  const wallT = DEFAULT_WALL_T;
  const groundTopY = 0.08;
  const roofY = floors * storyH;

  const wallParts: THREE.BufferGeometry[] = [];
  const slabParts: THREE.BufferGeometry[] = [];
  const trimParts: THREE.BufferGeometry[] = [];
  const colliders: LocalBoxSpec[] = [];
  const walkables: LocalWalkableSpec[] = [];

  // Stairwell shaft inside NW corner (leaves spacious main room + direct entry from front door!)
  const shaft = {
    minX: -hw + wallT + 0.05,
    maxX: -hw + wallT + 3.45,
    minZ: -hd + wallT + 0.05,
    maxZ: -hd + wallT + 5.15,
  };

  // Solid ground floor slab (anti-Z-fight at y = 0.08m)
  pushSlabWithCutout(slabParts, colliders, walkables, 'floor', -hw + 0.1, hw - 0.1, -hd + 0.1, hd - 0.1, groundTopY, groundTopY, null);

  for (let f = 0; f < floors; f++) {
    const y0 = f * storyH;
    const isGround = f === 0;

    // Front wall (+Z): wide door on ground floor + real hollow windows
    const frontOps: WallOpeningSpec[] = isGround
      ? [
          { from: -3.6, to: -2.0, kind: 'window' },
          { from: -0.2, to: 1.8, kind: 'door' }, // Main 2.0m x 2.4m entrance
          { from: 3.0, to: 4.6, kind: 'window' },
        ]
      : [
          { from: -4.2, to: -2.6, kind: 'window' },
          { from: -0.8, to: 0.8, kind: 'window' },
          { from: 2.6, to: 4.2, kind: 'window' },
        ];
    pushHollowWall(wallParts, trimParts, colliders, 'x', hd - wallT * 0.5, -hw, hw, y0, storyH, wallT, frontOps);

    // Back wall (-Z): keep stairwell shaft X span solid; place openings strictly east of stairs
    const backOps: WallOpeningSpec[] = isGround
      ? [
          { from: -1.2, to: 0.4, kind: 'window' },
          { from: 1.6, to: 3.4, kind: 'door' }, // Rear flanking doorway
        ]
      : [
          { from: -1.2, to: 0.4, kind: 'window' },
          { from: 1.4, to: 3.0, kind: 'window' },
          { from: 3.8, to: 5.2, kind: 'window' },
        ];
    pushHollowWall(wallParts, trimParts, colliders, 'x', -hd + wallT * 0.5, -hw, hw, y0, storyH, wallT, backOps);

    // West wall (-X): keep stairwell shaft Z span solid; only place window south of the stairs
    const westOps: WallOpeningSpec[] = [
      { from: 1.6, to: 3.2, kind: 'window' },
    ];
    pushHollowWall(wallParts, trimParts, colliders, 'z', -hw + wallT * 0.5, -hd + wallT, hd - wallT, y0, storyH, wallT, westOps);

    // East wall (+X): 2 hollow windows per floor
    const eastOps: WallOpeningSpec[] = [
      { from: -3.2, to: -1.6, kind: 'window' },
      { from: 1.6, to: 3.2, kind: 'window' },
    ];
    pushHollowWall(wallParts, trimParts, colliders, 'z', hw - wallT * 0.5, -hd + wallT, hd - wallT, y0, storyH, wallT, eastOps);

    // Upper intermediate floor slab with stairwell cutout hole
    if (f > 0) {
      pushSlabWithCutout(slabParts, colliders, walkables, 'floor', -hw + 0.08, hw - 0.08, -hd + 0.08, hd - 0.08, y0, 0.22, shaft);
      // Decorative exterior floor belt course trim
      pushBox(trimParts, null, 0, y0, hd + 0.04, width + 0.2, 0.18, 0.14, false, false);
      pushBox(trimParts, null, 0, y0, -hd - 0.04, width + 0.2, 0.18, 0.14, false, false);
      pushBox(trimParts, null, -hw - 0.04, y0, 0, 0.14, 0.18, depth + 0.2, false, false);
      pushBox(trimParts, null, hw + 0.04, y0, 0, 0.14, 0.18, depth + 0.2, false, false);
    }
  }

  // Flat walkable roof slab with stairwell cutout hole
  pushSlabWithCutout(slabParts, colliders, walkables, 'roof', -hw, hw, -hd, hd, roofY, 0.24, shaft);

  // Interior U-shaped concrete stairs all the way to the roof + rooftop bulkhead exit
  addUStairwell(wallParts, slabParts, trimParts, colliders, walkables, shaft, groundTopY, floors, storyH, true);

  // Tactical rooftop parapet cover wall
  addRoofParapet(wallParts, trimParts, colliders, hw, hd, roofY, 0.92, 0.3);

  return {
    id,
    width,
    depth,
    floors,
    storyH,
    roofY,
    wallGeo: safeMerge(wallParts),
    slabGeo: safeMerge(slabParts),
    trimGeo: safeMerge(trimParts),
    colliders,
    walkables,
    doorWorldOffset: { x: 0.8, z: hd },
  };
}

/**
 * Builds the Grand Civic Government Building as a fully enterable 2-story landmark:
 * - Grand front/rear doorways & side entrances
 * - Real hollow windows on all 4 facades on both floors
 * - Wide interior concrete staircase ascending to the walkable roof terrace surrounding the dome
 */
export function buildEnterableCivicBlueprint(
  width = 56,
  depth = 30,
  floors = 2,
  storyH = 4.0
): EnterableBuildingBlueprint {
  const hw = width * 0.5;
  const hd = depth * 0.5;
  const wallT = 0.42;
  const groundTopY = 0.1;
  const roofY = floors * storyH;

  const wallParts: THREE.BufferGeometry[] = [];
  const slabParts: THREE.BufferGeometry[] = [];
  const trimParts: THREE.BufferGeometry[] = [];
  const colliders: LocalBoxSpec[] = [];
  const walkables: LocalWalkableSpec[] = [];

  const shaft = {
    minX: -hw + 2.2,
    maxX: -hw + 6.4,
    minZ: -hd + 1.8,
    maxZ: -hd + 8.0,
  };

  pushSlabWithCutout(slabParts, colliders, walkables, 'floor', -hw + 0.12, hw - 0.12, -hd + 0.12, hd - 0.12, groundTopY, groundTopY, null);

  for (let f = 0; f < floors; f++) {
    const y0 = f * storyH;
    const isGround = f === 0;
    const frontLongWinCols = [-22, -16, -10, 10, 16, 22];
    const backLongWinCols = [-16, -10, 10, 16, 22]; // keep NW stairwell shaft [-25.8..-21.6] solid on rear wall
    const buildLongOps = (cols: number[]): WallOpeningSpec[] => [
      ...cols.map((cx) => ({ from: cx - 1.1, to: cx + 1.1, kind: 'window' as const, sillH: 1.0, openTop: 2.55 })),
      isGround
        ? { from: -2.2, to: 2.2, kind: 'door', openTop: 3.1 }
        : { from: -1.4, to: 1.4, kind: 'window', sillH: 1.0, openTop: 2.55 },
      { from: -6.2, to: -4.0, kind: 'window', sillH: 1.0, openTop: 2.55 },
      { from: 4.0, to: 6.2, kind: 'window', sillH: 1.0, openTop: 2.55 },
    ];
    pushHollowWall(wallParts, trimParts, colliders, 'x', hd - wallT * 0.5, -hw, hw, y0, storyH, wallT, buildLongOps(frontLongWinCols));
    pushHollowWall(wallParts, trimParts, colliders, 'x', -hd + wallT * 0.5, -hw, hw, y0, storyH, wallT, buildLongOps(backLongWinCols));

    // West wall (-X): keep NW stairwell shaft Z span [-13.2..-7.0] solid; place windows south of the stairs
    const westSideOps: WallOpeningSpec[] = [
      isGround
        ? { from: -1.6, to: 1.6, kind: 'door', openTop: 2.8 }
        : { from: -1.2, to: 1.2, kind: 'window', sillH: 1.0, openTop: 2.55 },
      { from: 3.4, to: 5.4, kind: 'window', sillH: 1.0, openTop: 2.55 },
      { from: 7.5, to: 9.5, kind: 'window', sillH: 1.0, openTop: 2.55 },
    ];
    const eastSideOps: WallOpeningSpec[] = [
      { from: -9.5, to: -7.5, kind: 'window', sillH: 1.0, openTop: 2.55 },
      isGround
        ? { from: -1.6, to: 1.6, kind: 'door', openTop: 2.8 }
        : { from: -1.2, to: 1.2, kind: 'window', sillH: 1.0, openTop: 2.55 },
      { from: 7.5, to: 9.5, kind: 'window', sillH: 1.0, openTop: 2.55 },
    ];
    pushHollowWall(wallParts, trimParts, colliders, 'z', -hw + wallT * 0.5, -hd + wallT, hd - wallT, y0, storyH, wallT, westSideOps);
    pushHollowWall(wallParts, trimParts, colliders, 'z', hw - wallT * 0.5, -hd + wallT, hd - wallT, y0, storyH, wallT, eastSideOps);

    if (f > 0) {
      pushSlabWithCutout(slabParts, colliders, walkables, 'floor', -hw + 0.1, hw - 0.1, -hd + 0.1, hd - 0.1, y0, 0.26, shaft);
      pushBox(trimParts, null, 0, y0, hd + 0.08, width + 0.3, 0.24, 0.2, false, false);
      pushBox(trimParts, null, 0, y0, -hd - 0.08, width + 0.3, 0.24, 0.2, false, false);
      pushBox(trimParts, null, -hw - 0.08, y0, 0, 0.2, 0.24, depth + 0.3, false, false);
      pushBox(trimParts, null, hw + 0.08, y0, 0, 0.2, 0.24, depth + 0.3, false, false);
    }
  }

  pushSlabWithCutout(slabParts, colliders, walkables, 'roof', -hw, hw, -hd, hd, roofY, 0.28, shaft);
  addUStairwell(wallParts, slabParts, trimParts, colliders, walkables, shaft, groundTopY, floors, storyH, true);
  addRoofParapet(wallParts, trimParts, colliders, hw, hd, roofY, 1.05, 0.38);

  return {
    id: 'grand_civic',
    width,
    depth,
    floors,
    storyH,
    roofY,
    wallGeo: safeMerge(wallParts),
    slabGeo: safeMerge(slabParts),
    trimGeo: safeMerge(trimParts),
    colliders,
    walkables,
    doorWorldOffset: { x: 0, z: hd },
  };
}

/**
 * Registers every collider and rotated walkable surface (floor, stair ramp, roof)
 * of a placed blueprint in exact world coordinates matching Three.js rotation.y convention.
 */
export function registerEnterableBlueprintInstance(
  bp: EnterableBuildingBlueprint,
  worldCx: number,
  worldCz: number,
  worldRotY: number,
  boxColliders: BoxCollider2D[],
  bulletBoxes: SolidBox3D[],
  walkables: WalkableSurfaceRecord[]
): void {
  const cosR = Math.cos(worldRotY);
  const sinR = Math.sin(worldRotY);
  const absCos = Math.abs(cosR);
  const absSin = Math.abs(sinR);

  for (let i = 0; i < bp.colliders.length; i++) {
    const c = bp.colliders[i];
    const wx = worldCx + c.cx * cosR + c.cz * sinR;
    const wz = worldCz - c.cx * sinR + c.cz * cosR;
    registerBoxOBB(
      boxColliders,
      bulletBoxes,
      wx,
      c.cy,
      wz,
      c.w,
      c.h,
      c.d,
      worldRotY,
      false,
      c.playerSolid
    );
  }

  for (let i = 0; i < bp.walkables.length; i++) {
    const w = bp.walkables[i];
    const lcx = (w.minX + w.maxX) * 0.5;
    const lcz = (w.minZ + w.maxZ) * 0.5;
    const halfW = (w.maxX - w.minX) * 0.5;
    const halfD = (w.maxZ - w.minZ) * 0.5;
    const wx = worldCx + lcx * cosR + lcz * sinR;
    const wz = worldCz - lcx * sinR + lcz * cosR;
    const extX = absCos * halfW + absSin * halfD;
    const extZ = absSin * halfW + absCos * halfD;
    walkables.push({
      kind: w.kind,
      minX: wx - extX,
      maxX: wx + extX,
      minZ: wz - extZ,
      maxZ: wz + extZ,
      cx: wx,
      cz: wz,
      halfW,
      halfD,
      rotY: worldRotY,
      yStart: w.yStart,
      yEnd: w.yEnd,
      rampAxis: w.rampAxis,
    });
  }
}
