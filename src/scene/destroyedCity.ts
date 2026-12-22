import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BoxCollider2D, CircleCollider2D, SolidBox3D, registerBoxOBB } from './campAssets';
import {
  ALLEY_WIDTH,
  BRIDGE_CENTER_X,
  BRIDGE_CENTER_Z,
  BRIDGE_HALF_LENGTH,
  BRIDGE_HALF_WIDTH,
  BRIDGE_PEAK_Y,
  CENTRAL_AIRFIELD_BOUNDS,
  CITY_CENTER_X,
  COMPOUND_HALF,
  COMPOUND_SIZE,
  GRID_ALLEY_CENTERS_Z,
  GRID_COL_CENTERS_X,
  GRID_ROW_CENTERS_Z,
  MAIN_ROAD_HALF_WIDTH,
  MAIN_ROAD_SHOULDER_WIDTH,
  RIVER_END_X,
  RIVER_HALF_WIDTH,
  RIVER_START_X,
  RIVER_WATER_HALF_WIDTH,
  RIVER_WATER_SURFACE_Y,
  WORLD_HALF_EXTENT,
  driveableHeightAt,
  groundHeightAt,
  isInsideCentralAirfield,
  isInsideNorthernBase,
  isInsideSouthernBase,
  sampleBridgeDeckY,
} from './terrain';
import { ProceduralTextureSet } from './textures';
import { WalkableSurfaceRecord } from './spatialGrid';
import { applySquadSurfaceShader } from './worldTextures';
import { generateSquadFoliageLayout } from './squadFoliageLayout';
import { createHostedFoliageSystem } from './hostedFoliage';

export interface CitySectorTarget {
  name: string;
  x: number;
  z: number;
}

export interface DestroyedCityBuild {
  root: THREE.Group;
  boxColliders: BoxCollider2D[];
  circleColliders: CircleCollider2D[];
  bulletBoxes: SolidBox3D[];
  cameraBoxes: SolidBox3D[];
  walkables: WalkableSurfaceRecord[];
  shootableTargets: THREE.Object3D[];
  sectorTargets: CitySectorTarget[];
  update: (
    elapsed: number,
    windStrength: number,
    delta?: number,
    cameraX?: number,
    cameraZ?: number
  ) => void;
  dispose: () => void;
}

function createSeededRandom(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function applyArchitecturalWorldUVs(g: THREE.BufferGeometry, scale = 0.34): void {
  const pos = g.getAttribute('position');
  const norm = g.getAttribute('normal');
  if (!pos || !norm) return;
  const uvs = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const nx = Math.abs(norm.getX(i));
    const ny = Math.abs(norm.getY(i));
    if (ny > 0.55) {
      uvs[i * 2] = x * scale;
      uvs[i * 2 + 1] = z * scale;
    } else if (nx > 0.55) {
      uvs[i * 2] = z * scale;
      uvs[i * 2 + 1] = y * scale;
    } else {
      uvs[i * 2] = x * scale;
      uvs[i * 2 + 1] = y * scale;
    }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
}

function applyGroundContactAO(
  g: THREE.BufferGeometry,
  _aoHeight = 1.35
): void {
  const pos = g.getAttribute('position');
  if (!pos) return;
  const colors = new Float32Array(pos.count * 3);
  colors.fill(1);
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
}

function prepGeo(
  srcGeo: THREE.BufferGeometry,
  tx = 0,
  ty = 0,
  tz = 0,
  rx = 0,
  ry = 0,
  rz = 0,
  worldBoxUV = false,
  withGroundAO = false
): THREE.BufferGeometry {
  const g = srcGeo.index ? srcGeo.toNonIndexed() : srcGeo.clone();
  if (rx !== 0) g.rotateX(rx);
  if (ry !== 0) g.rotateY(ry);
  if (rz !== 0) g.rotateZ(rz);
  if (tx !== 0 || ty !== 0 || tz !== 0) g.translate(tx, ty, tz);
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  const pos = g.getAttribute('position');
  if (worldBoxUV) {
    applyArchitecturalWorldUVs(g);
  } else if (!g.getAttribute('uv') && pos) {
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(pos.count * 2), 2));
  }
  for (const k of Object.keys(g.attributes)) {
    if (k !== 'position' && k !== 'normal' && k !== 'uv') {
      g.deleteAttribute(k);
    }
  }
  if (withGroundAO) {
    applyGroundContactAO(g);
  } else if (pos) {
    const whiteColors = new Float32Array(pos.count * 3);
    whiteColors.fill(1.0);
    g.setAttribute('color', new THREE.BufferAttribute(whiteColors, 3));
  }
  srcGeo.dispose();
  return g;
}

// Matte dusty beige desert buildings (#B8A68B), shadow/trim details (#8C7D67), and concrete T-walls (#9C968B)
const CONCRETE_WALL_PALETTE = [
  new THREE.Color('#B8A68B'), // Primary matte desert beige
  new THREE.Color('#B09E84'), // Slightly weathered desert beige
  new THREE.Color('#C0AF95'), // Sunlit matte beige plaster
  new THREE.Color('#A9987F'), // Dusty muted tan stucco
  new THREE.Color('#9C968B'), // Faded cement gray
  new THREE.Color('#B5A48B'), // Warm sandy beige stucco
  new THREE.Color('#A3937B'), // Aged beige wall plaster
  new THREE.Color('#989186'), // Weathered cement block
  new THREE.Color('#BAA98E'), // Dry limestone beige
  new THREE.Color('#8C7D67'), // Shaded edge / deep beige tone
] as const;

const PERIMETER_WALL_PALETTE = [
  new THREE.Color('#9C968B'), // Faded cement gray concrete
  new THREE.Color('#B8A68B'), // Matte desert beige wall
  new THREE.Color('#958F84'), // Weathered T-wall cement
  new THREE.Color('#AD9B81'), // Dusty muted beige sandstone
  new THREE.Color('#A39D92'), // Pale faded concrete
  new THREE.Color('#9E8D76'), // Earthy desert clay plaster
  new THREE.Color('#8C7D67'), // Dark shaded edge detail
  new THREE.Color('#B4A38A'), // Matte sun-bleached courtyard wall
] as const;

const TRIM_WALL_PALETTE = [
  new THREE.Color('#8C7D67'), // Primary shadow / edge detail trim
  new THREE.Color('#9C968B'), // Faded cement parapet cap
  new THREE.Color('#847660'), // Deep shaded cornice ledge
  new THREE.Color('#938A7B'), // Dusty concrete trim
] as const;

const RUBBLE_PALETTE = [
  new THREE.Color('#9C968B'), // Crushed faded cement
  new THREE.Color('#8C7D67'), // Dusty dark beige debris
  new THREE.Color('#786D5C'), // Deep earthy shadow rubble
  new THREE.Color('#A8987F'), // Broken beige plaster chunks
] as const;

function hashCompoundIndex(x: number, z: number, salt: number): number {
  const n = Math.sin(x * 12.9898 + z * 78.233 + salt * 37.719) * 43758.5453;
  return Math.abs(Math.floor((n - Math.floor(n)) * 100000));
}

interface LocalBoxSpec {
  cx: number;
  cy: number;
  cz: number;
  w: number;
  h: number;
  d: number;
  playerSolid?: boolean;
  bulletSolid?: boolean;
}

interface LocalWalkableSpec {
  kind: 'floor' | 'roof' | 'stair';
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  yStart: number;
  yEnd: number;
  rampAxis?: 'x' | 'z';
}

interface WallOpeningSpec {
  from: number;
  to: number;
  kind: 'door' | 'window';
  openTop?: number;
  sillH?: number;
}

interface CompoundBlueprint {
  perimeterShell: THREE.BufferGeometry;
  houseShell: THREE.BufferGeometry;
  trimShell: THREE.BufferGeometry;
  rubbleShell?: THREE.BufferGeometry;
  colliders: LocalBoxSpec[];
  walkables: LocalWalkableSpec[];
}

const WINDOW_SILL_H = 0.95;
const WINDOW_H = 1.3; // Exact 1.6m x 1.3m window opening
const WINDOW_TOP_H = WINDOW_SILL_H + WINDOW_H;
const DOOR_H = 2.4; // Exact 1.8m x 2.4m doorway opening

/**
 * Generates solid wall masonry around REAL HOLLOW door (1.8x2.4m) and window (1.6x1.3m) cutouts.
 * Zero void panes or mullions obstruct vision or bullet sightlines.
 */
function pushHollowWallAlongAxis(
  parts: THREE.BufferGeometry[],
  colliders: LocalBoxSpec[],
  axis: 'x' | 'z',
  fixedCoord: number,
  spanStart: number,
  spanEnd: number,
  yBase: number,
  wallHeight: number,
  thickness: number,
  openings: WallOpeningSpec[],
  trimParts: THREE.BufferGeometry[],
  outwardSign: 1 | -1
) {
  const sorted = [...openings].sort((a, b) => a.from - b.from);
  const addBox = (
    alongCenter: number,
    alongLen: number,
    yBottom: number,
    h: number
  ) => {
    if (alongLen <= 0.04 || h <= 0.04) return;
    const cx = axis === 'x' ? alongCenter : fixedCoord;
    const cz = axis === 'x' ? fixedCoord : alongCenter;
    const w = axis === 'x' ? alongLen : thickness;
    const d = axis === 'x' ? thickness : alongLen;
    const cy = yBottom + h * 0.5;
    parts.push(prepGeo(new THREE.BoxGeometry(w, h, d), cx, cy, cz, 0, 0, 0, true, true));
    colliders.push({
      cx,
      cy,
      cz,
      w,
      h,
      d,
      playerSolid: true,
      bulletSolid: true,
    });
  };
  const addTrimBox = (
    alongCenter: number,
    alongLen: number,
    yBottom: number,
    h: number,
    protrudeDepth: number,
    outwardShift = 0
  ) => {
    if (alongLen <= 0.03 || h <= 0.03) return;
    const cx =
      axis === 'x'
        ? alongCenter
        : fixedCoord + outwardSign * outwardShift;
    const cz =
      axis === 'x'
        ? fixedCoord + outwardSign * outwardShift
        : alongCenter;
    const w = axis === 'x' ? alongLen : protrudeDepth;
    const d = axis === 'x' ? protrudeDepth : alongLen;
    const cy = yBottom + h * 0.5;
    trimParts.push(prepGeo(new THREE.BoxGeometry(w, h, d), cx, cy, cz, 0, 0, 0, true, true));
  };

  let cursor = spanStart;
  for (let i = 0; i < sorted.length; i++) {
    const op = sorted[i];
    const opStart = Math.max(spanStart, op.from);
    const opEnd = Math.min(spanEnd, op.to);
    if (opEnd <= opStart) continue;

    if (opStart > cursor + 0.04) {
      addBox((cursor + opStart) * 0.5, opStart - cursor, yBase, wallHeight);
    }

    const opCenter = (opStart + opEnd) * 0.5;
    const opWidth = opEnd - opStart;
    if (op.kind === 'door') {
      const openH = Math.min(wallHeight - 0.16, op.openTop ?? DOOR_H);
      addBox(opCenter, opWidth, yBase + openH, wallHeight - openH);
      addTrimBox(opCenter, opWidth + 0.24, yBase + openH, 0.14, thickness + 0.12);
    } else {
      const sillH = Math.max(0.45, Math.min(wallHeight - 0.9, op.sillH ?? WINDOW_SILL_H));
      const openTop = Math.min(wallHeight - 0.2, op.openTop ?? Math.max(sillH + 0.8, WINDOW_TOP_H));
      addBox(opCenter, opWidth, yBase, sillH);
      addBox(opCenter, opWidth, yBase + openTop, wallHeight - openTop);
      // Concrete sill ledge & top lintel trim (window hole itself stays 100% hollow!)
      addTrimBox(opCenter, opWidth + 0.2, yBase + sillH - 0.08, 0.1, thickness + 0.14, 0.04);
      addTrimBox(opCenter, opWidth + 0.22, yBase + openTop, 0.12, thickness + 0.12, 0.02);
    }
    cursor = opEnd;
  }

  if (spanEnd > cursor + 0.04) {
    addBox((cursor + spanEnd) * 0.5, spanEnd - cursor, yBase, wallHeight);
  }
}

/**
 * Adds a floor or roof concrete slab WITH an interior stairwell shaft cutout hole
 * so players can walk seamlessly up the internal concrete stairs between all floors and the roof.
 */
function pushSlabWithStairCutout(
  parts: THREE.BufferGeometry[],
  colliders: LocalBoxSpec[],
  walkables: LocalWalkableSpec[],
  kind: 'floor' | 'roof',
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
  yBottom: number,
  thickness: number,
  holeMinX: number,
  holeMaxX: number,
  holeMinZ: number,
  holeMaxZ: number
) {
  const topY = yBottom + thickness;
  const cy = yBottom + thickness * 0.5;
  const addRect = (x0: number, x1: number, z0: number, z1: number) => {
    const w = x1 - x0;
    const d = z1 - z0;
    if (w <= 0.08 || d <= 0.08) return;
    const cx = (x0 + x1) * 0.5;
    const cz = (z0 + z1) * 0.5;
    parts.push(prepGeo(new THREE.BoxGeometry(w, thickness, d), cx, cy, cz, 0, 0, 0, true, false));
    colliders.push({
      cx,
      cy,
      cz,
      w,
      h: thickness,
      d,
      playerSolid: false,
      bulletSolid: true,
    });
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

  const hx0 = Math.max(minX, holeMinX);
  const hx1 = Math.min(maxX, holeMaxX);
  const hz0 = Math.max(minZ, holeMinZ);
  const hz1 = Math.min(maxZ, holeMaxZ);

  if (hx1 <= hx0 + 0.05 || hz1 <= hz0 + 0.05) {
    addRect(minX, maxX, minZ, maxZ);
    return;
  }

  // Split slab into up to 4 non-overlapping rectangles leaving the stairwell cutout completely open
  addRect(minX, hx0, minZ, maxZ); // West of shaft
  addRect(hx1, maxX, minZ, maxZ); // East of shaft
  addRect(hx0, hx1, minZ, hz0); // North of shaft
  addRect(hx0, hx1, hz1, maxZ); // South of shaft
}

/**
 * Builds an interior concrete U-shaped staircase inside the building's stairwell shaft,
 * connecting ground floor through all upper storeys and emerging on the roof.
 * Half-landing at +1.75m, step height 0.25m (<= PLAYER_STEP_OFFSET_M 0.34m).
 */
function addInteriorConcreteStairwell(
  houseParts: THREE.BufferGeometry[],
  trimParts: THREE.BufferGeometry[],
  colliders: LocalBoxSpec[],
  walkables: LocalWalkableSpec[],
  shaftMinX: number,
  shaftMaxX: number,
  shaftMinZ: number,
  shaftMaxZ: number,
  floorCount: number,
  storyHeight = 3.5,
  addRoofHatchBulkhead = true
) {
  const shaftW = shaftMaxX - shaftMinX;
  const shaftD = shaftMaxZ - shaftMinZ;
  const midX = (shaftMinX + shaftMaxX) * 0.5;
  const flightW = shaftW * 0.48;
  const landingD = 1.15;
  const runStartZ = shaftMinZ + 0.15;
  const runEndZ = shaftMaxZ - landingD;
  const runLen = Math.max(1.8, runEndZ - runStartZ);

  const westFlightMinX = shaftMinX + 0.06;
  const westFlightMaxX = midX - 0.06;
  const eastFlightMinX = midX + 0.06;
  const eastFlightMaxX = shaftMaxX - 0.06;

  // Enclose outer stairwell shaft walls on ground & upper floors with open entry at shaftMinZ
  for (let f = 0; f < floorCount; f++) {
    const yBase = f * storyHeight;
    // West shaft divider wall (solid inside building)
    const wallT = 0.2;
    const addDivider = (cx: number, cz: number, w: number, d: number, h: number, y0: number) => {
      houseParts.push(prepGeo(new THREE.BoxGeometry(w, h, d), cx, y0 + h * 0.5, cz, 0, 0, 0, true, true));
      colliders.push({
        cx,
        cy: y0 + h * 0.5,
        cz,
        w,
        h,
        d,
        playerSolid: true,
        bulletSolid: true,
      });
    };
    // Stairwell central spine guardrail/wall divider
    addDivider(midX, (runStartZ + runEndZ) * 0.5, 0.14, runLen, storyHeight - 0.2, yBase);

    // Concrete half-landing at yBase + storyHeight * 0.5
    const halfY = yBase + storyHeight * 0.5;
    const landCz = (runEndZ + shaftMaxZ) * 0.5;
    houseParts.push(
      prepGeo(
        new THREE.BoxGeometry(shaftW, 0.24, landingD),
        midX,
        halfY - 0.12,
        landCz,
        0,
        0,
        0,
        true,
        false
      )
    );
    colliders.push({
      cx: midX,
      cy: halfY - 0.12,
      cz: landCz,
      w: shaftW,
      h: 0.24,
      d: landingD,
      playerSolid: false,
      bulletSolid: true,
    });
    walkables.push({
      kind: 'floor',
      minX: shaftMinX,
      maxX: shaftMaxX,
      minZ: runEndZ,
      maxZ: shaftMaxZ,
      yStart: halfY,
      yEnd: halfY,
    });

    // Flight 1 (West side): ascends +Z from runStartZ (yBase) to runEndZ (halfY)
    const stepsPerFlight = 7;
    const stepH = (storyHeight * 0.5) / stepsPerFlight;
    const stepD = runLen / stepsPerFlight;
    for (let s = 0; s < stepsPerFlight; s++) {
      const topY = yBase + (s + 1) * stepH;
      const cz = runStartZ + (s + 0.5) * stepD;
      houseParts.push(
        prepGeo(
          new THREE.BoxGeometry(flightW, topY - yBase, stepD + 0.02),
          (westFlightMinX + westFlightMaxX) * 0.5,
          yBase + (topY - yBase) * 0.5,
          cz,
          0,
          0,
          0,
          true,
          false
        )
      );
      colliders.push({
        cx: (westFlightMinX + westFlightMaxX) * 0.5,
        cy: yBase + (topY - yBase) * 0.5,
        cz,
        w: flightW,
        h: topY - yBase,
        d: stepD,
        playerSolid: false,
        bulletSolid: true,
      });
    }
    walkables.push({
      kind: 'stair',
      minX: westFlightMinX - 0.1,
      maxX: westFlightMaxX + 0.1,
      minZ: runStartZ,
      maxZ: runEndZ,
      yStart: yBase,
      yEnd: halfY,
      rampAxis: 'z',
    });

    // Flight 2 (East side): ascends -Z from runEndZ (halfY) to runStartZ (yBase + storyHeight)
    const nextFloorY = yBase + storyHeight;
    for (let s = 0; s < stepsPerFlight; s++) {
      const topY = halfY + (s + 1) * stepH;
      const cz = runEndZ - (s + 0.5) * stepD;
      houseParts.push(
        prepGeo(
          new THREE.BoxGeometry(flightW, stepH * (s + 1) + 0.2, stepD + 0.02),
          (eastFlightMinX + eastFlightMaxX) * 0.5,
          topY - (stepH * (s + 1) + 0.2) * 0.5,
          cz,
          0,
          0,
          0,
          true,
          false
        )
      );
      colliders.push({
        cx: (eastFlightMinX + eastFlightMaxX) * 0.5,
        cy: topY - (stepH * (s + 1) + 0.2) * 0.5,
        cz,
        w: flightW,
        h: stepH * (s + 1) + 0.2,
        d: stepD,
        playerSolid: false,
        bulletSolid: true,
      });
    }
    walkables.push({
      kind: 'stair',
      minX: eastFlightMinX - 0.1,
      maxX: eastFlightMaxX + 0.1,
      minZ: runStartZ,
      maxZ: runEndZ,
      yStart: nextFloorY,
      yEnd: halfY,
      rampAxis: 'z',
    });

    // Stairwell perimeter wall along back (shaftMaxZ) and sides
    addDivider(midX, shaftMaxZ + wallT * 0.5, shaftW + wallT * 2, wallT, storyHeight, yBase);
    addDivider(shaftMinX - wallT * 0.5, (shaftMinZ + shaftMaxZ) * 0.5, wallT, shaftD, storyHeight, yBase);
    addDivider(shaftMaxX + wallT * 0.5, (shaftMinZ + shaftMaxZ) * 0.5, wallT, shaftD, storyHeight, yBase);
  }

  // Rooftop stairwell bulkhead cover + open 1.8m doorway facing the roof deck
  if (addRoofHatchBulkhead) {
    const roofY = floorCount * storyHeight + 0.22;
    const bhH = 2.65;
    const wt = 0.22;
    // Left, Right, Back walls of rooftop stairwell bulkhead
    const addRoofWall = (cx: number, cz: number, w: number, d: number, h: number) => {
      houseParts.push(prepGeo(new THREE.BoxGeometry(w, h, d), cx, roofY + h * 0.5, cz, 0, 0, 0, true, true));
      colliders.push({
        cx,
        cy: roofY + h * 0.5,
        cz,
        w,
        h,
        d,
        playerSolid: true,
        bulletSolid: true,
      });
    };
    addRoofWall(shaftMinX - wt * 0.5, (shaftMinZ + shaftMaxZ) * 0.5, wt, shaftD + 0.4, bhH);
    addRoofWall(shaftMaxX + wt * 0.5, (shaftMinZ + shaftMaxZ) * 0.5, wt, shaftD + 0.4, bhH);
    addRoofWall(midX, shaftMaxZ + wt * 0.5, shaftW + wt * 2, wt, bhH);
    // Front doorway header leaving East half open to walk out onto roof!
    addRoofWall(westFlightMinX + flightW * 0.5, shaftMinZ, flightW, wt, bhH);
    addRoofWall(midX, (shaftMinZ + shaftMaxZ) * 0.5, shaftW + 0.65, shaftD + 0.65, 0.22);
    trimParts.push(
      prepGeo(
        new THREE.BoxGeometry(shaftW + 0.8, 0.14, shaftD + 0.8),
        midX,
        roofY + bhH + 0.1,
        (shaftMinZ + shaftMaxZ) * 0.5,
        0,
        0,
        0,
        true,
        false
      )
    );
    // Low guard parapet around west opening on roof
    addRoofWall(westFlightMinX + flightW * 0.5, shaftMinZ, flightW, 0.16, 0.95);
    void trimParts;
  }
}

/**
 * Helper to add a rectangular parapet around a roof perimeter
 */
function pushRoofParapet(
  parts: THREE.BufferGeometry[],
  colliders: LocalBoxSpec[],
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
  roofTopY: number,
  parapetH = 0.88,
  wt = 0.22
) {
  const cx = (minX + maxX) * 0.5;
  const cz = (minZ + maxZ) * 0.5;
  const w = maxX - minX;
  const d = maxZ - minZ;
  const segs: Array<[number, number, number, number]> = [
    [cx, minZ + wt * 0.5, w, wt],
    [cx, maxZ - wt * 0.5, w, wt],
    [minX + wt * 0.5, cz, wt, d - wt * 2],
    [maxX - wt * 0.5, cz, wt, d - wt * 2],
  ];
  for (let i = 0; i < segs.length; i++) {
    const [sx, sz, sw, sd] = segs[i];
    parts.push(prepGeo(new THREE.BoxGeometry(sw, parapetH, sd), sx, roofTopY + parapetH * 0.5, sz, 0, 0, 0, true, false));
    colliders.push({
      cx: sx,
      cy: roofTopY + parapetH * 0.5,
      cz: sz,
      w: sw,
      h: parapetH,
      d: sd,
      playerSolid: true,
      bulletSolid: true,
    });
  }
}

// ===========================================================================
// BLUEPRINT 0: 2-Story L-Shape House inside 24x24m Walled Compound
// ===========================================================================
function createLShape2StoryBlueprint(): CompoundBlueprint {
  const perimParts: THREE.BufferGeometry[] = [];
  const houseParts: THREE.BufferGeometry[] = [];
  const trimParts: THREE.BufferGeometry[] = [];
  const colliders: LocalBoxSpec[] = [];
  const walkables: LocalWalkableSpec[] = [];

  // 24x24m outer compound yard wall (open 3.8m vehicle/infantry entrance on -Z front)
  const pH = 2.3;
  const pT = 0.38;
  pushHollowWallAlongAxis(perimParts, colliders, 'x', -11.5, -11.5, 11.5, 0, pH, pT, [{ from: -1.9, to: 1.9, kind: 'door', openTop: pH }], trimParts, -1);
  pushHollowWallAlongAxis(perimParts, colliders, 'x', 11.5, -11.5, 11.5, 0, pH, pT, [{ from: 5.5, to: 7.4, kind: 'door', openTop: pH }], trimParts, 1);
  pushHollowWallAlongAxis(perimParts, colliders, 'z', -11.5, -11.5, 11.5, 0, pH, pT, [], trimParts, -1);
  pushHollowWallAlongAxis(perimParts, colliders, 'z', 11.5, -11.5, 11.5, 0, pH, pT, [], trimParts, 1);

  // Main wing: X in [-7.5, +7.5] (15m), Z in [-5.5, +4.5] (10m)
  // L-wing projection: X in [-7.5, -0.5] (7m), Z in [+4.5, +9.0] (4.5m)
  const wallT = 0.32;
  const storyH = 3.5;
  const floors = 2;
  // Interior stairwell shaft inside X in [2.6, 6.4], Z in [0.4, 4.1]
  const shMinX = 2.6;
  const shMaxX = 6.4;
  const shMinZ = 0.4;
  const shMaxZ = 4.1;

  for (let f = 0; f < floors; f++) {
    const y0 = f * storyH;
    const frontOps: WallOpeningSpec[] =
      f === 0
        ? [
            { from: -5.2, to: -3.6, kind: 'window' },
            { from: -0.9, to: 0.9, kind: 'door' },
            { from: 3.4, to: 5.0, kind: 'window' },
          ]
        : [
            { from: -5.2, to: -3.6, kind: 'window' },
            { from: -0.8, to: 0.8, kind: 'window' },
            { from: 3.4, to: 5.0, kind: 'window' },
          ];
    pushHollowWallAlongAxis(houseParts, colliders, 'x', -5.5, -7.5, 7.5, y0, storyH, wallT, frontOps, trimParts, -1);
    pushHollowWallAlongAxis(
      houseParts,
      colliders,
      'x',
      4.5,
      -0.5,
      7.5,
      y0,
      storyH,
      wallT,
      f === 0 ? [{ from: 0.6, to: 2.4, kind: 'door' }] : [{ from: 0.6, to: 2.2, kind: 'window' }],
      trimParts,
      1
    );
    pushHollowWallAlongAxis(
      houseParts,
      colliders,
      'x',
      9.0,
      -7.5,
      -0.5,
      y0,
      storyH,
      wallT,
      [{ from: -4.8, to: -3.2, kind: 'window' }],
      trimParts,
      1
    );
    pushHollowWallAlongAxis(
      houseParts,
      colliders,
      'z',
      -7.5,
      -5.5,
      9.0,
      y0,
      storyH,
      wallT,
      [
        { from: -2.2, to: -0.6, kind: 'window' },
        { from: 5.8, to: 7.4, kind: 'window' },
      ],
      trimParts,
      -1
    );
    pushHollowWallAlongAxis(
      houseParts,
      colliders,
      'z',
      7.5,
      -5.5,
      4.5,
      y0,
      storyH,
      wallT,
      [{ from: -3.0, to: -1.4, kind: 'window' }],
      trimParts,
      1
    );
    pushHollowWallAlongAxis(
      houseParts,
      colliders,
      'z',
      -0.5,
      4.5,
      9.0,
      y0,
      storyH,
      wallT,
      f === 0 ? [{ from: 5.6, to: 7.4, kind: 'door' }] : [{ from: 5.8, to: 7.4, kind: 'window' }],
      trimParts,
      1
    );
  }

  // 2nd Floor Slab & Roof Slab with interior stairwell cutout
  pushSlabWithStairCutout(houseParts, colliders, walkables, 'floor', -7.5, 7.5, -5.5, 4.5, storyH, 0.22, shMinX, shMaxX, shMinZ, shMaxZ);
  pushSlabWithStairCutout(houseParts, colliders, walkables, 'floor', -7.5, -0.5, 4.5, 9.0, storyH, 0.22, 99, 99, 99, 99);

  const roofY = floors * storyH;
  pushSlabWithStairCutout(houseParts, colliders, walkables, 'roof', -7.5, 7.5, -5.5, 4.5, roofY, 0.24, shMinX, shMaxX, shMinZ, shMaxZ);
  pushSlabWithStairCutout(houseParts, colliders, walkables, 'roof', -7.5, -0.5, 4.5, 9.0, roofY, 0.24, 99, 99, 99, 99);
  pushRoofParapet(houseParts, colliders, -7.5, 7.5, -5.5, 4.5, roofY + 0.24);
  pushRoofParapet(houseParts, colliders, -7.5, -0.5, 4.5, 9.0, roofY + 0.24);

  addInteriorConcreteStairwell(houseParts, trimParts, colliders, walkables, shMinX, shMaxX, shMinZ, shMaxZ, floors, storyH, true);

  return {
    perimeterShell: mergeGeometries(perimParts, false),
    houseShell: mergeGeometries(houseParts, false),
    trimShell: mergeGeometries(trimParts, false),
    colliders,
    walkables,
  };
}

// ===========================================================================
// BLUEPRINT 1: 3-Story Multi-Floor Building (10.9m tall + Interior Stairwell)
// ===========================================================================
function create3StoryBuildingBlueprint(): CompoundBlueprint {
  const perimParts: THREE.BufferGeometry[] = [];
  const houseParts: THREE.BufferGeometry[] = [];
  const trimParts: THREE.BufferGeometry[] = [];
  const colliders: LocalBoxSpec[] = [];
  const walkables: LocalWalkableSpec[] = [];

  // Low courtyard apron curb
  pushHollowWallAlongAxis(perimParts, colliders, 'x', -11.2, -11.2, 11.2, 0, 1.35, 0.32, [{ from: -3.0, to: 3.0, kind: 'door', openTop: 1.35 }], trimParts, -1);
  pushHollowWallAlongAxis(perimParts, colliders, 'x', 11.2, -11.2, 11.2, 0, 1.35, 0.32, [{ from: -2.2, to: 2.2, kind: 'door', openTop: 1.35 }], trimParts, 1);

  const hw = 8.2; // 16.4m wide
  const hd = 7.2; // 14.4m deep
  const wallT = 0.34;
  const storyH = 3.5;
  const floors = 3;
  const shMinX = 3.4;
  const shMaxX = 7.4;
  const shMinZ = 2.6;
  const shMaxZ = 6.5;

  for (let f = 0; f < floors; f++) {
    const y0 = f * storyH;
    const nsOps: WallOpeningSpec[] =
      f === 0
        ? [
            { from: -6.2, to: -4.6, kind: 'window' },
            { from: -0.9, to: 0.9, kind: 'door' },
            { from: 4.2, to: 5.8, kind: 'window' },
          ]
        : [
            { from: -6.2, to: -4.6, kind: 'window' },
            { from: -0.8, to: 0.8, kind: 'window' },
            { from: 4.2, to: 5.8, kind: 'window' },
          ];
    const ewOps: WallOpeningSpec[] = [
      { from: -4.6, to: -3.0, kind: 'window' },
      { from: 0.2, to: 1.8, kind: 'window' },
    ];
    pushHollowWallAlongAxis(houseParts, colliders, 'x', -hd, -hw, hw, y0, storyH, wallT, nsOps, trimParts, -1);
    pushHollowWallAlongAxis(houseParts, colliders, 'x', hd, -hw, hw, y0, storyH, wallT, f === 0 ? [{ from: -0.9, to: 0.9, kind: 'door' }, { from: -5.4, to: -3.8, kind: 'window' }] : nsOps, trimParts, 1);
    pushHollowWallAlongAxis(houseParts, colliders, 'z', -hw, -hd, hd, y0, storyH, wallT, ewOps, trimParts, -1);
    pushHollowWallAlongAxis(houseParts, colliders, 'z', hw, -hd, hd, y0, storyH, wallT, ewOps, trimParts, 1);

    if (f > 0) {
      pushSlabWithStairCutout(houseParts, colliders, walkables, 'floor', -hw, hw, -hd, hd, y0, 0.22, shMinX, shMaxX, shMinZ, shMaxZ);
      // Decorative concrete belt course
      trimParts.push(prepGeo(new THREE.BoxGeometry(hw * 2 + 0.36, 0.18, hd * 2 + 0.36), 0, y0 + 0.09, 0, 0, 0, 0, true, false));
    }
  }

  const roofY = floors * storyH;
  pushSlabWithStairCutout(houseParts, colliders, walkables, 'roof', -hw, hw, -hd, hd, roofY, 0.24, shMinX, shMaxX, shMinZ, shMaxZ);
  pushRoofParapet(houseParts, colliders, -hw, hw, -hd, hd, roofY + 0.24, 0.95);
  addInteriorConcreteStairwell(houseParts, trimParts, colliders, walkables, shMinX, shMaxX, shMinZ, shMaxZ, floors, storyH, true);

  return {
    perimeterShell: mergeGeometries(perimParts, false),
    houseShell: mergeGeometries(houseParts, false),
    trimShell: mergeGeometries(trimParts, false),
    colliders,
    walkables,
  };
}

// ===========================================================================
// BLUEPRINT 2: Courtyard House (دار بفناء وسطي - Hollow Central Atrium)
// ===========================================================================
function createCourtyardHouseBlueprint(): CompoundBlueprint {
  const perimParts: THREE.BufferGeometry[] = [];
  const houseParts: THREE.BufferGeometry[] = [];
  const trimParts: THREE.BufferGeometry[] = [];
  const colliders: LocalBoxSpec[] = [];
  const walkables: LocalWalkableSpec[] = [];

  const outerH = 10.2;
  const innerH = 3.4; // Central open desert courtyard 6.8m x 6.8m
  const wallT = 0.32;
  const storyH = 3.5;
  const floors = 2;

  // Stairwell tucked inside NE corner wing: X in [5.4, 9.2], Z in [-8.8, -5.0]
  const shMinX = 5.4;
  const shMaxX = 9.2;
  const shMinZ = -8.8;
  const shMaxZ = -5.0;

  // Subtle low compound corner bollards
  for (const sx of [-11.3, 11.3]) {
    for (const sz of [-11.3, 11.3]) {
      perimParts.push(prepGeo(new THREE.BoxGeometry(0.6, 1.1, 0.6), sx, 0.55, sz, 0, 0, 0, true, true));
    }
  }

  for (let f = 0; f < floors; f++) {
    const y0 = f * storyH;
    // Outer ring walls (20.4m x 20.4m)
    const frontOps: WallOpeningSpec[] =
      f === 0
        ? [
            { from: -7.2, to: -5.6, kind: 'window' },
            { from: -0.9, to: 0.9, kind: 'door' },
            { from: 5.4, to: 7.0, kind: 'window' },
          ]
        : [
            { from: -7.2, to: -5.6, kind: 'window' },
            { from: -0.8, to: 0.8, kind: 'window' },
            { from: 5.4, to: 7.0, kind: 'window' },
          ];
    const sideOps: WallOpeningSpec[] = [
      { from: -6.8, to: -5.2, kind: 'window' },
      { from: -0.8, to: 0.8, kind: 'window' },
      { from: 5.2, to: 6.8, kind: 'window' },
    ];
    pushHollowWallAlongAxis(houseParts, colliders, 'x', -outerH, -outerH, outerH, y0, storyH, wallT, frontOps, trimParts, -1);
    pushHollowWallAlongAxis(houseParts, colliders, 'x', outerH, -outerH, outerH, y0, storyH, wallT, f === 0 ? [{ from: -0.9, to: 0.9, kind: 'door' }, { from: -6.4, to: -4.8, kind: 'window' }] : sideOps, trimParts, 1);
    pushHollowWallAlongAxis(houseParts, colliders, 'z', -outerH, -outerH, outerH, y0, storyH, wallT, sideOps, trimParts, -1);
    pushHollowWallAlongAxis(houseParts, colliders, 'z', outerH, -outerH, outerH, y0, storyH, wallT, sideOps, trimParts, 1);

    // Inner courtyard atrium walls facing central open yard (6.8m x 6.8m)
    const innerOps: WallOpeningSpec[] =
      f === 0
        ? [
            { from: -0.9, to: 0.9, kind: 'door' },
          ]
        : [
            { from: -2.4, to: -0.8, kind: 'window' },
            { from: 0.8, to: 2.4, kind: 'window' },
          ];
    pushHollowWallAlongAxis(houseParts, colliders, 'x', -innerH, -innerH, innerH, y0, storyH, wallT, innerOps, trimParts, 1);
    pushHollowWallAlongAxis(houseParts, colliders, 'x', innerH, -innerH, innerH, y0, storyH, wallT, innerOps, trimParts, -1);
    pushHollowWallAlongAxis(houseParts, colliders, 'z', -innerH, -innerH, innerH, y0, storyH, wallT, innerOps, trimParts, 1);
    pushHollowWallAlongAxis(houseParts, colliders, 'z', innerH, -innerH, innerH, y0, storyH, wallT, innerOps, trimParts, -1);
  }

  // Ring-shaped 2nd floor slab & roof slab leaving central courtyard + stairwell open!
  const addRingSlabs = (kind: 'floor' | 'roof', yBottom: number, thick: number) => {
    // North wing (Z in [-10.2, -3.4], contains stairwell!)
    pushSlabWithStairCutout(houseParts, colliders, walkables, kind, -outerH, outerH, -outerH, -innerH, yBottom, thick, shMinX, shMaxX, shMinZ, shMaxZ);
    // South wing (Z in [3.4, 10.2])
    pushSlabWithStairCutout(houseParts, colliders, walkables, kind, -outerH, outerH, innerH, outerH, yBottom, thick, 99, 99, 99, 99);
    // West wing (X in [-10.2, -3.4], Z in [-3.4, 3.4])
    pushSlabWithStairCutout(houseParts, colliders, walkables, kind, -outerH, -innerH, -innerH, innerH, yBottom, thick, 99, 99, 99, 99);
    // East wing (X in [3.4, 10.2], Z in [-3.4, 3.4])
    pushSlabWithStairCutout(houseParts, colliders, walkables, kind, innerH, outerH, -innerH, innerH, yBottom, thick, 99, 99, 99, 99);
  };

  addRingSlabs('floor', storyH, 0.22);
  const roofY = floors * storyH;
  addRingSlabs('roof', roofY, 0.24);
  pushRoofParapet(houseParts, colliders, -outerH, outerH, -outerH, outerH, roofY + 0.24, 0.85);
  pushRoofParapet(houseParts, colliders, -innerH, innerH, -innerH, innerH, roofY + 0.24, 0.85);

  addInteriorConcreteStairwell(houseParts, trimParts, colliders, walkables, shMinX, shMaxX, shMinZ, shMaxZ, floors, storyH, true);

  return {
    perimeterShell: mergeGeometries(perimParts, false),
    houseShell: mergeGeometries(houseParts, false),
    trimShell: mergeGeometries(trimParts, false),
    colliders,
    walkables,
  };
}

// ===========================================================================
// BLUEPRINT 3: Damaged Shelled Building (22-degree Tilted Roof + #7D776E Rubble)
// ===========================================================================
function createDamaged22DegBuildingBlueprint(): CompoundBlueprint {
  const perimParts: THREE.BufferGeometry[] = [];
  const houseParts: THREE.BufferGeometry[] = [];
  const trimParts: THREE.BufferGeometry[] = [];
  const rubbleParts: THREE.BufferGeometry[] = [];
  const colliders: LocalBoxSpec[] = [];
  const walkables: LocalWalkableSpec[] = [];

  // Breached compound outer wall
  pushHollowWallAlongAxis(perimParts, colliders, 'x', -11.4, -11.4, 11.4, 0, 2.0, 0.36, [{ from: -3.2, to: 2.8, kind: 'door', openTop: 2.0 }], trimParts, -1);
  pushHollowWallAlongAxis(perimParts, colliders, 'z', -11.4, -11.4, 11.4, 0, 1.85, 0.36, [{ from: 1.5, to: 6.0, kind: 'door', openTop: 1.85 }], trimParts, -1);

  const hw = 8.0;
  const hd = 6.6;
  const wallT = 0.32;
  const storyH = 3.5;
  const floors = 2;

  // Intact West half holds the interior concrete stairwell shaft: X in [-7.2, -3.4], Z in [1.2, 5.4]
  const shMinX = -7.2;
  const shMaxX = -3.4;
  const shMinZ = 1.2;
  const shMaxZ = 5.4;

  // Ground floor walls
  pushHollowWallAlongAxis(
    houseParts,
    colliders,
    'x',
    -hd,
    -hw,
    hw,
    0,
    storyH,
    wallT,
    [
      { from: -5.4, to: -3.8, kind: 'window' },
      { from: -0.9, to: 0.9, kind: 'door' },
      { from: 3.6, to: 6.2, kind: 'door', openTop: 2.8 },
    ],
    trimParts,
    -1
  );
  pushHollowWallAlongAxis(houseParts, colliders, 'x', hd, -hw, 4.2, 0, storyH, wallT, [{ from: -1.4, to: 0.4, kind: 'door' }], trimParts, 1);
  pushHollowWallAlongAxis(houseParts, colliders, 'z', -hw, -hd, hd, 0, storyH, wallT, [{ from: -3.6, to: -2.0, kind: 'window' }], trimParts, -1);
  pushHollowWallAlongAxis(houseParts, colliders, 'z', hw, -hd, 2.5, 0, storyH, wallT, [{ from: -3.8, to: -2.2, kind: 'window' }], trimParts, 1);

  // Upper floor (East corner blown open, West/Center intact)
  pushHollowWallAlongAxis(houseParts, colliders, 'x', -hd, -hw, 2.2, storyH, storyH, wallT, [{ from: -5.4, to: -3.8, kind: 'window' }, { from: -1.2, to: 0.4, kind: 'window' }], trimParts, -1);
  pushHollowWallAlongAxis(houseParts, colliders, 'x', hd, -hw, 1.5, storyH, storyH, wallT, [{ from: -1.6, to: 0.0, kind: 'window' }], trimParts, 1);
  pushHollowWallAlongAxis(houseParts, colliders, 'z', -hw, -hd, hd, storyH, storyH, wallT, [{ from: -3.6, to: -2.0, kind: 'window' }], trimParts, -1);

  // 2nd Floor Slab (intact up to X = +3.5) + Intact Roof half (X = -8..+1.5)
  pushSlabWithStairCutout(houseParts, colliders, walkables, 'floor', -hw, 3.8, -hd, hd, storyH, 0.22, shMinX, shMaxX, shMinZ, shMaxZ);
  const roofY = floors * storyH;
  pushSlabWithStairCutout(houseParts, colliders, walkables, 'roof', -hw, 1.6, -hd, hd, roofY, 0.24, shMinX, shMaxX, shMinZ, shMaxZ);
  pushRoofParapet(houseParts, colliders, -hw, 1.6, -hd, hd, roofY + 0.24, 0.88);

  // Collapsed concrete roof slab tilted at EXACT 22 degrees ((22 * Math.PI) / 180)
  const TILT_22_RAD = (22 * Math.PI) / 180;
  houseParts.push(
    prepGeo(
      new THREE.BoxGeometry(6.8, 0.28, 11.4),
      4.4,
      5.55,
      -0.6,
      0,
      0,
      -TILT_22_RAD,
      true,
      false
    )
  );
  colliders.push({
    cx: 4.4,
    cy: 5.55,
    cz: -0.6,
    w: 6.4,
    h: 2.1,
    d: 11.2,
    playerSolid: false,
    bulletSolid: true,
  });

  // Concrete rubble piles (#7D776E) around the breached SE corner
  const rubbleSpots: Array<[number, number, number, number, number, number]> = [
    [5.6, 0.55, 4.8, 4.4, 1.15, 3.8],
    [7.2, 0.42, 2.2, 2.6, 0.85, 2.8],
    [3.4, 0.38, 6.8, 3.2, 0.78, 2.4],
    [6.4, 0.65, -4.6, 2.8, 1.0, 2.2],
    [4.6, 0.28, 1.6, 2.2, 0.58, 2.2],
  ];
  for (let i = 0; i < rubbleSpots.length; i++) {
    const [rx, ry, rz, rw, rh, rd] = rubbleSpots[i];
    rubbleParts.push(
      prepGeo(
        new THREE.BoxGeometry(rw, rh, rd),
        rx,
        ry,
        rz,
        (i % 2 === 0 ? 0.14 : -0.11),
        i * 0.45,
        (i % 3 === 0 ? 0.18 : -0.12),
        true,
        true
      )
    );
    colliders.push({
      cx: rx,
      cy: ry,
      cz: rz,
      w: rw * 0.88,
      h: rh,
      d: rd * 0.88,
      playerSolid: true,
      bulletSolid: true,
    });
  }

  addInteriorConcreteStairwell(houseParts, trimParts, colliders, walkables, shMinX, shMaxX, shMinZ, shMaxZ, floors, storyH, true);

  return {
    perimeterShell: mergeGeometries(perimParts, false),
    houseShell: mergeGeometries(houseParts, false),
    trimShell: mergeGeometries(trimParts, false),
    rubbleShell: mergeGeometries(rubbleParts, false),
    colliders,
    walkables,
  };
}

// ===========================================================================
// BLUEPRINT 4: 5-Story Open High-Rise Tower (17.5m tall overlooking River/Bridge)
// ===========================================================================
function createHighRise5StoryBlueprint(): CompoundBlueprint {
  const perimParts: THREE.BufferGeometry[] = [];
  const houseParts: THREE.BufferGeometry[] = [];
  const trimParts: THREE.BufferGeometry[] = [];
  const colliders: LocalBoxSpec[] = [];
  const walkables: LocalWalkableSpec[] = [];

  // Entrance plaza bollards & low planters
  for (const sx of [-9.5, -4.5, 4.5, 9.5]) {
    perimParts.push(prepGeo(new THREE.BoxGeometry(0.9, 0.75, 0.9), sx, 0.375, -10.8, 0, 0, 0, true, true));
    perimParts.push(prepGeo(new THREE.BoxGeometry(0.9, 0.75, 0.9), sx, 0.375, 10.8, 0, 0, 0, true, true));
  }

  const hw = 9.0; // 18m wide
  const hd = 8.4; // 16.8m deep
  const wallT = 0.34;
  const storyH = 3.5;
  const floors = 5; // 5 * 3.5 = 17.5m (+ parapet = 18.45m)
  const shMinX = 3.8;
  const shMaxX = 8.0;
  const shMinZ = 3.2;
  const shMaxZ = 7.4;

  for (let f = 0; f < floors; f++) {
    const y0 = f * storyH;
    const nsOps: WallOpeningSpec[] =
      f === 0
        ? [
            { from: -6.8, to: -5.0, kind: 'door' },
            { from: -2.6, to: -1.0, kind: 'window' },
            { from: 1.0, to: 2.6, kind: 'window' },
            { from: 5.0, to: 6.8, kind: 'door' },
          ]
        : [
            { from: -7.0, to: -5.4, kind: 'window' },
            { from: -3.2, to: -1.6, kind: 'window' },
            { from: 0.6, to: 2.2, kind: 'window' },
            { from: 4.6, to: 6.2, kind: 'window' },
          ];
    const ewOps: WallOpeningSpec[] = [
      { from: -6.2, to: -4.6, kind: 'window' },
      { from: -2.2, to: -0.6, kind: 'window' },
      { from: 1.8, to: 3.4, kind: 'window' },
    ];
    pushHollowWallAlongAxis(houseParts, colliders, 'x', -hd, -hw, hw, y0, storyH, wallT, nsOps, trimParts, -1);
    pushHollowWallAlongAxis(houseParts, colliders, 'x', hd, -hw, hw, y0, storyH, wallT, nsOps, trimParts, 1);
    pushHollowWallAlongAxis(houseParts, colliders, 'z', -hw, -hd, hd, y0, storyH, wallT, ewOps, trimParts, -1);
    pushHollowWallAlongAxis(houseParts, colliders, 'z', hw, -hd, hd, y0, storyH, wallT, ewOps, trimParts, 1);

    if (f > 0) {
      pushSlabWithStairCutout(houseParts, colliders, walkables, 'floor', -hw, hw, -hd, hd, y0, 0.22, shMinX, shMaxX, shMinZ, shMaxZ);
      trimParts.push(prepGeo(new THREE.BoxGeometry(hw * 2 + 0.34, 0.16, hd * 2 + 0.34), 0, y0 + 0.08, 0, 0, 0, 0, true, false));
    }
  }

  const roofY = floors * storyH;
  pushSlabWithStairCutout(houseParts, colliders, walkables, 'roof', -hw, hw, -hd, hd, roofY, 0.24, shMinX, shMaxX, shMinZ, shMaxZ);
  pushRoofParapet(houseParts, colliders, -hw, hw, -hd, hd, roofY + 0.24, 0.95);
  addInteriorConcreteStairwell(houseParts, trimParts, colliders, walkables, shMinX, shMaxX, shMinZ, shMaxZ, floors, storyH, true);

  return {
    perimeterShell: mergeGeometries(perimParts, false),
    houseShell: mergeGeometries(houseParts, false),
    trimShell: mergeGeometries(trimParts, false),
    colliders,
    walkables,
  };
}

// ===========================================================================
// WORLD REGISTRATION FOR ROTATED BLUEPRINTS
// ===========================================================================
function registerRotatedCompoundColliders(
  bp: CompoundBlueprint,
  cx: number,
  cz: number,
  rotY: number,
  boxColliders: BoxCollider2D[],
  bulletBoxes: SolidBox3D[],
  walkables: WalkableSurfaceRecord[]
) {
  const cosR = Math.cos(rotY);
  const sinR = Math.sin(rotY);

  for (let i = 0; i < bp.colliders.length; i++) {
    const c = bp.colliders[i];
    const wx = cx + c.cx * cosR + c.cz * sinR;
    const wz = cz - c.cx * sinR + c.cz * cosR;
    const dummyBulletList: SolidBox3D[] = [];
    registerBoxOBB(
      boxColliders,
      (c.bulletSolid ?? true) ? bulletBoxes : dummyBulletList,
      wx,
      c.cy,
      wz,
      c.w,
      c.h,
      c.d,
      rotY,
      false,
      c.playerSolid ?? true
    );
  }

  for (let i = 0; i < bp.walkables.length; i++) {
    const w = bp.walkables[i];
    const x1 = cx + w.minX * cosR + w.minZ * sinR;
    const z1 = cz - w.minX * sinR + w.minZ * cosR;
    const x2 = cx + w.maxX * cosR + w.maxZ * sinR;
    const z2 = cz - w.maxX * sinR + w.maxZ * cosR;

    let rampAxis = w.rampAxis;
    let yStart = w.yStart;
    let yEnd = w.yEnd;

    if (w.rampAxis === 'x') {
      if (Math.abs(cosR) >= Math.abs(sinR)) {
        rampAxis = 'x';
        if (cosR < 0) {
          yStart = w.yEnd;
          yEnd = w.yStart;
        }
      } else {
        rampAxis = 'z';
        if (-sinR < 0) {
          yStart = w.yEnd;
          yEnd = w.yStart;
        }
      }
    } else if (w.rampAxis === 'z') {
      if (Math.abs(cosR) >= Math.abs(sinR)) {
        rampAxis = 'z';
        if (cosR < 0) {
          yStart = w.yEnd;
          yEnd = w.yStart;
        }
      } else {
        rampAxis = 'x';
        if (sinR < 0) {
          yStart = w.yEnd;
          yEnd = w.yStart;
        }
      }
    }

    walkables.push({
      kind: w.kind,
      minX: Math.min(x1, x2),
      maxX: Math.max(x1, x2),
      minZ: Math.min(z1, z2),
      maxZ: Math.max(z1, z2),
      yStart,
      yEnd,
      rampAxis,
    });
  }
}

// ===========================================================================
// MAIN SCENE BUILDER
// ===========================================================================
export function buildDestroyedCity(textures: ProceduralTextureSet): DestroyedCityBuild {
  const rand = createSeededRandom(20260824);
  const root = new THREE.Group();
  const boxColliders: BoxCollider2D[] = [];
  const circleColliders: CircleCollider2D[] = [];
  const bulletBoxes: SolidBox3D[] = [];
  const cameraBoxes: SolidBox3D[] = [];
  const walkables: WalkableSurfaceRecord[] = [];
  const shootableTargets: THREE.Object3D[] = [];
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    mats.push(m);
    return m;
  };

  // --- Shared Desert Dusty Concrete PBR Materials (#C7BCA8, roughness: 0.88, metalness: 0.05, bumpScale: 0.05) ---
  const houseWallMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.cinderAlbedo,
      bumpMap: textures.cinderBump,
      bumpScale: 0.05,
      roughness: 0.88,
      metalness: 0.05,
      vertexColors: true,
    })
  );
  applySquadSurfaceShader(houseWallMat, 'wall', {
    tint: 0xffffff,
    freq: 0.24,
    baseDustHeight: 2.1,
    cacheTag: 'wall-tri-v1',
  });

  const perimeterWallMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.concreteAlbedo,
      bumpMap: textures.concreteBump,
      bumpScale: 0.05,
      roughness: 0.88,
      metalness: 0.05,
      vertexColors: true,
    })
  );
  applySquadSurfaceShader(perimeterWallMat, 'wall', {
    tint: 0xf7f3eb,
    freq: 0.22,
    baseDustHeight: 1.9,
    cacheTag: 'wall-tri-v1',
  });

  const trimMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#9E917B',
      map: textures.concreteAlbedo,
      bumpMap: textures.concreteBump,
      bumpScale: 0.05,
      roughness: 0.88,
      metalness: 0.05,
      vertexColors: true,
    })
  );
  applySquadSurfaceShader(trimMat, 'wall', {
    tint: 0xebe4d8,
    freq: 0.28,
    baseDustHeight: 0.9,
    cacheTag: 'wall-tri-v1',
  });

  const rubbleMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#7D776E',
      map: textures.concreteAlbedo,
      bumpMap: textures.concreteBump,
      bumpScale: 0.15,
      roughness: 0.95,
      metalness: 0.02,
      vertexColors: true,
    })
  );
  applySquadSurfaceShader(rubbleMat, 'wall', {
    tint: 0xd8d2c8,
    freq: 0.34,
    baseDustHeight: 0.7,
    cacheTag: 'wall-tri-v1',
  });

  const bridgeAsphaltMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#54504A',
      map: textures.concreteAlbedo,
      bumpMap: textures.concreteBump,
      bumpScale: 0.06,
      roughness: 0.92,
      metalness: 0.04,
    })
  );
  applySquadSurfaceShader(bridgeAsphaltMat, 'asphalt', {
    tint: 0x9e988e,
    freq: 0.16,
    cacheTag: 'asphalt-pln-v1',
  });

  const crossAsphaltMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#5C5852',
      map: textures.concreteAlbedo,
      bumpMap: textures.concreteBump,
      bumpScale: 0.04,
      roughness: 0.94,
      metalness: 0.03,
    })
  );
  applySquadSurfaceShader(crossAsphaltMat, 'asphalt', {
    tint: 0xa69f94,
    freq: 0.15,
    cacheTag: 'asphalt-pln-v1',
  });

  const yellowLineMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#C29B48',
      roughness: 0.86,
      metalness: 0.02,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
  );

  const bridgePierMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#9E988E',
      map: textures.concreteAlbedo,
      bumpMap: textures.concreteBump,
      bumpScale: 0.15,
      roughness: 0.9,
      metalness: 0.05,
    })
  );
  applySquadSurfaceShader(bridgePierMat, 'wall', {
    tint: 0xb8b0a4,
    freq: 0.2,
    baseDustHeight: 2.6,
    cacheTag: 'wall-tri-v1',
  });

  const bridgeBarrierMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#6E6961',
      map: textures.concreteAlbedo,
      bumpMap: textures.concreteBump,
      bumpScale: 0.15,
      roughness: 0.91,
      metalness: 0.06,
    })
  );
  applySquadSurfaceShader(bridgeBarrierMat, 'wall', {
    tint: 0x9e968c,
    freq: 0.28,
    baseDustHeight: 0.9,
    cacheTag: 'wall-tri-v1',
  });

  const streetLampMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#4f555c',
      map: textures.steelAlbedo,
      roughness: 0.65,
      metalness: 0.62,
    })
  );

  const barrelPropMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.steelAlbedo,
      bumpMap: textures.steelBump,
      bumpScale: 0.04,
      roughness: 0.55,
      metalness: 0.45,
    })
  );

  const sandbagPropMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#9c8f78',
      map: textures.sandbagAlbedo,
      bumpMap: textures.sandbagBump,
      bumpScale: 0.05,
      roughness: 0.94,
    })
  );

  // =========================================================================
  // 1. ANIMATED RIVER WATER SURFACE (#2B4C59 center -> #4A6B6E banks)
  // =========================================================================
  const waterUniforms = {
    uWaterTime: { value: 0 },
  };
  // Split river water cleanly West & East of the flat 1000m central airfield corridor
  const buildWaterSegment = (minX: number, maxX: number, segsX: number) => {
    const spanX = maxX - minX;
    if (spanX <= 1) return;
    const wGeo = trackGeo(new THREE.PlaneGeometry(spanX, 42.4, segsX, 20));
    wGeo.rotateX(-Math.PI / 2);
    const wPos = wGeo.attributes.position as THREE.BufferAttribute;
    const wColors = new Float32Array(wPos.count * 3);
    const cWaterDeep = new THREE.Color('#2B4C59');
    const cWaterBank = new THREE.Color('#4A6B6E');
    const cWaterTmp = new THREE.Color();
    for (let i = 0; i < wPos.count; i++) {
      const absZ = Math.abs(wPos.getZ(i));
      const bankT = smoothstep(RIVER_WATER_HALF_WIDTH - 3.5, RIVER_WATER_HALF_WIDTH + 3.5, absZ);
      cWaterTmp.copy(cWaterDeep).lerp(cWaterBank, bankT);
      wColors[i * 3] = cWaterTmp.r;
      wColors[i * 3 + 1] = cWaterTmp.g;
      wColors[i * 3 + 2] = cWaterTmp.b;
    }
    wGeo.setAttribute('color', new THREE.BufferAttribute(wColors, 3));
    return wGeo;
  };

  const waterMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.16,
      metalness: 0.14,
      transparent: true,
      opacity: 0.88,
      vertexColors: true,
    })
  );
  waterMat.onBeforeCompile = (shader) => {
    shader.uniforms.uWaterTime = waterUniforms.uWaterTime;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uWaterTime;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float waveA = sin(position.x * 0.28 + uWaterTime * 1.9 + position.z * 0.42) * 0.055;
        float waveB = cos(position.x * 0.52 - uWaterTime * 1.4 - position.z * 0.65) * 0.032;
        transformed.y += waveA + waveB;`
      );
  };
  const waterEndX = RIVER_END_X + 4;
  const eastWaterGeo = buildWaterSegment(RIVER_START_X, waterEndX, 52);
  if (eastWaterGeo) {
    const eastWaterMesh = new THREE.Mesh(eastWaterGeo, waterMat);
    eastWaterMesh.position.set(
      (RIVER_START_X + waterEndX) * 0.5,
      RIVER_WATER_SURFACE_Y,
      0
    );
    eastWaterMesh.receiveShadow = false;
    eastWaterMesh.castShadow = false;
    root.add(eastWaterMesh);
  }

  // =========================================================================
  // 2. MAIN CONCRETE ARCH BRIDGE AT (X = CITY_CENTER_X = +280, Z = 0)
  // =========================================================================
  if (true) {
    const bridgeSegs = 46;
    const deckParts: THREE.BufferGeometry[] = [];
    const soffitParts: THREE.BufferGeometry[] = [];
    const barrierParts: THREE.BufferGeometry[] = [];
    const lineParts: THREE.BufferGeometry[] = [];

    for (let i = 0; i < bridgeSegs; i++) {
      const z0 = -BRIDGE_HALF_LENGTH + (i / bridgeSegs) * (BRIDGE_HALF_LENGTH * 2);
      const z1 = -BRIDGE_HALF_LENGTH + ((i + 1) / bridgeSegs) * (BRIDGE_HALF_LENGTH * 2);
      const zMid = (z0 + z1) * 0.5;
      const segLen = z1 - z0 + 0.04;
      const y0 = sampleBridgeDeckY(BRIDGE_CENTER_X, z0) ?? 0;
      const y1 = sampleBridgeDeckY(BRIDGE_CENTER_X, z1) ?? 0;
      const yMid = (y0 + y1) * 0.5;
      const slopeAngle = Math.atan2(y1 - y0, z1 - z0);

      // Asphalt surface slab (#54504A)
      deckParts.push(
        prepGeo(
          new THREE.BoxGeometry(BRIDGE_HALF_WIDTH * 2 - 0.7, 0.24, segLen),
          BRIDGE_CENTER_X,
          yMid - 0.12,
          zMid,
          -slopeAngle,
          0,
          0,
          true,
          false
        )
      );

      // Structural concrete arch underside (#9E988E)
      soffitParts.push(
        prepGeo(
          new THREE.BoxGeometry(BRIDGE_HALF_WIDTH * 2, 0.78, segLen + 0.02),
          BRIDGE_CENTER_X,
          yMid - 0.56,
          zMid,
          -slopeAngle,
          0,
          0,
          true,
          false
        )
      );

      // Side Concrete Barriers (height 1.2m, #6E6961) along X = ±7.68m
      for (const side of [-1, 1]) {
        const bx = BRIDGE_CENTER_X + side * (BRIDGE_HALF_WIDTH - 0.32);
        barrierParts.push(
          prepGeo(
            new THREE.BoxGeometry(0.56, 1.2, segLen + 0.03),
            bx,
            yMid + 0.6,
            zMid,
            -slopeAngle,
            0,
            0,
            true,
            false
          )
        );
        // Side solid yellow stripe
        lineParts.push(
          prepGeo(
            new THREE.BoxGeometry(0.18, 0.03, segLen),
            BRIDGE_CENTER_X + side * (BRIDGE_HALF_WIDTH - 1.15),
            yMid + 0.022,
            zMid,
            -slopeAngle,
            0,
            0
          )
        );
      }

      // Dashed yellow centerline markings (#C29B48)
      if (i % 2 === 0) {
        lineParts.push(
          prepGeo(
            new THREE.BoxGeometry(0.22, 0.03, segLen * 0.78),
            BRIDGE_CENTER_X,
            yMid + 0.022,
            zMid,
            -slopeAngle,
            0,
            0
          )
        );
      }

      // Register WalkableSurfaceRecord slice for smooth footsteps & vehicle ramp
      walkables.push({
        kind: 'bridge',
        minX: BRIDGE_CENTER_X - BRIDGE_HALF_WIDTH,
        maxX: BRIDGE_CENTER_X + BRIDGE_HALF_WIDTH,
        minZ: z0,
        maxZ: z1,
        yStart: y0,
        yEnd: y1,
        rampAxis: 'z',
      });
    }

    const deckMesh = new THREE.Mesh(trackGeo(mergeGeometries(deckParts, false)), bridgeAsphaltMat);
    deckMesh.receiveShadow = false;
    deckMesh.castShadow = false;
    root.add(deckMesh);
    shootableTargets.push(deckMesh);

    const soffitMesh = new THREE.Mesh(trackGeo(mergeGeometries(soffitParts, false)), bridgePierMat);
    soffitMesh.receiveShadow = false;
    soffitMesh.castShadow = false;
    root.add(soffitMesh);
    shootableTargets.push(soffitMesh);

    const barrierMesh = new THREE.Mesh(trackGeo(mergeGeometries(barrierParts, false)), bridgeBarrierMat);
    barrierMesh.receiveShadow = false;
    barrierMesh.castShadow = false;
    root.add(barrierMesh);
    shootableTargets.push(barrierMesh);

    const bridgeLinesMesh = new THREE.Mesh(trackGeo(mergeGeometries(lineParts, false)), yellowLineMat);
    bridgeLinesMesh.receiveShadow = false;
    root.add(bridgeLinesMesh);

    // Bridge barrier OBB colliders (along Z = -23..+23 at BRIDGE_CENTER_X ± 7.68)
    for (let zSeg = -21; zSeg <= 21; zSeg += 4) {
      const by = sampleBridgeDeckY(BRIDGE_CENTER_X, zSeg) ?? 0;
      for (const side of [-1, 1]) {
        registerBoxOBB(
          boxColliders,
          bulletBoxes,
          BRIDGE_CENTER_X + side * (BRIDGE_HALF_WIDTH - 0.32),
          by + 0.6,
          zSeg,
          0.6,
          1.25,
          4.1,
          0,
          false,
          true
        );
      }
    }

    // 4 Massive Concrete Bridge Piers in the water (#9E988E)
    const pierParts: THREE.BufferGeometry[] = [];
    const pierCoords: Array<[number, number]> = [
      [BRIDGE_CENTER_X - 5.2, -10.5],
      [BRIDGE_CENTER_X + 5.2, -10.5],
      [BRIDGE_CENTER_X - 5.2, 10.5],
      [BRIDGE_CENTER_X + 5.2, 10.5],
    ];
    for (let p = 0; p < pierCoords.length; p++) {
      const [px, pz] = pierCoords[p];
      const topY = (sampleBridgeDeckY(px, pz) ?? 1.2) - 0.6;
      const baseY = -4.6;
      const h = topY - baseY;
      const cy = baseY + h * 0.5;
      pierParts.push(prepGeo(new THREE.BoxGeometry(2.6, h, 3.2), px, cy, pz, 0, 0, 0, true, false));
      pierParts.push(prepGeo(new THREE.CylinderGeometry(1.1, 1.35, h, 6), px - 1.5, cy, pz, 0, 0, 0, true, false));
      pierParts.push(prepGeo(new THREE.CylinderGeometry(1.1, 1.35, h, 6), px + 1.5, cy, pz, 0, 0, 0, true, false));
      pierParts.push(prepGeo(new THREE.BoxGeometry(5.8, 0.9, 3.8), px, baseY + 0.45, pz, 0, 0, 0, true, false));

      registerBoxOBB(boxColliders, bulletBoxes, px, cy, pz, 5.4, h, 3.2, 0, false, true);
    }
    const piersMesh = new THREE.Mesh(trackGeo(mergeGeometries(pierParts, false)), bridgePierMat);
    piersMesh.castShadow = false;
    piersMesh.receiveShadow = false;
    root.add(piersMesh);
    shootableTargets.push(piersMesh);

    // Tactical concrete cover Jersey barriers on the bridge shoulders
    const jerseyParts: THREE.BufferGeometry[] = [];
    const bridgeCoverSpots: Array<[number, number, number]> = [
      [BRIDGE_CENTER_X - 5.2, -13.0, 0.14],
      [BRIDGE_CENTER_X + 5.2, -7.5, -0.1],
      [BRIDGE_CENTER_X - 5.2, 8.0, 0.1],
      [BRIDGE_CENTER_X + 5.2, 13.5, -0.14],
    ];
    for (let i = 0; i < bridgeCoverSpots.length; i++) {
      const [jx, jz, jYaw] = bridgeCoverSpots[i];
      const jy = sampleBridgeDeckY(jx, jz) ?? 0.5;
      jerseyParts.push(prepGeo(new THREE.BoxGeometry(2.6, 1.05, 0.65), jx, jy + 0.52, jz, 0, jYaw, 0, true, false));
      registerBoxOBB(boxColliders, bulletBoxes, jx, jy + 0.52, jz, 2.6, 1.05, 0.65, jYaw, false);
    }
    const jerseyMesh = new THREE.Mesh(trackGeo(mergeGeometries(jerseyParts, false)), bridgeBarrierMat);
    jerseyMesh.castShadow = false;
    jerseyMesh.receiveShadow = false;
    root.add(jerseyMesh);
    shootableTargets.push(jerseyMesh);

    // Bridge Lighting Poles perched along bridge concrete barriers
    const bLampParts: THREE.BufferGeometry[] = [];
    for (const lz of [-18, -6, 6, 18]) {
      const side = lz < 0 ? -1 : 1;
      const lx = BRIDGE_CENTER_X + side * (BRIDGE_HALF_WIDTH - 0.35);
      const ly = (sampleBridgeDeckY(lx, lz) ?? 0.8) + 1.15;
      bLampParts.push(prepGeo(new THREE.CylinderGeometry(0.06, 0.08, 4.4, 7), lx, ly + 2.2, lz));
      bLampParts.push(
        prepGeo(
          new THREE.BoxGeometry(0.9, 0.12, 0.22),
          lx - side * 0.4,
          ly + 4.35,
          lz
        )
      );
    }
    const bridgeLampsMesh = new THREE.Mesh(trackGeo(mergeGeometries(bLampParts, false)), streetLampMat);
    bridgeLampsMesh.castShadow = false;
    root.add(bridgeLampsMesh);
  }

  // =========================================================================
  // 3. STRAIGHT HIGHWAY ROAD MARKINGS & EAST-WEST CROSS STREETS + CORNICHE
  // =========================================================================
  {
    const roadAsphaltParts: THREE.BufferGeometry[] = [];
    const roadLineParts: THREE.BufferGeometry[] = [];

    // Riverside Corniche avenues (11m wide at Z = ±29.5) + EW cross-streets (7m wide at Z = ±63.5, ±94.5)
    const ewStrips: Array<{ z: number; width: number }> = [
      { z: -94.5, width: 7 },
      { z: -63.5, width: 7 },
      { z: -29.5, width: 11 },
      { z: 29.5, width: 11 },
      { z: 63.5, width: 7 },
      { z: 94.5, width: 7 },
    ];
    for (let i = 0; i < ewStrips.length; i++) {
      const st = ewStrips[i];
      const cityMinX = CITY_CENTER_X - 170;
      const cityMaxX = CITY_CENTER_X + 173;
      roadAsphaltParts.push(
        prepGeo(
          new THREE.PlaneGeometry(cityMaxX - cityMinX, st.width),
          (cityMinX + cityMaxX) * 0.5,
          0.02,
          st.z,
          -Math.PI / 2,
          0,
          0
        )
      );
      for (let x = cityMinX + 8; x <= cityMaxX - 8; x += 12) {
        if (Math.abs(x - CITY_CENTER_X) < 10) continue;
        roadLineParts.push(prepGeo(new THREE.PlaneGeometry(4.5, 0.16), x, 0.03, st.z, -Math.PI / 2, 0, 0));
      }
    }

    const crossRoadMesh = new THREE.Mesh(trackGeo(mergeGeometries(roadAsphaltParts, false)), crossAsphaltMat);
    crossRoadMesh.receiveShadow = false;
    root.add(crossRoadMesh);

    const roadLineMesh = new THREE.Mesh(trackGeo(mergeGeometries(roadLineParts, false)), yellowLineMat);
    roadLineMesh.receiveShadow = false;
    root.add(roadLineMesh);
  }

  // =========================================================================
  // 4. EXPANDED 8x10 CITY COMPOUNDS (INSTANCED ACROSS 5 BLUEPRINTS)
  // =========================================================================
  const blueprints: CompoundBlueprint[] = [
    createLShape2StoryBlueprint(),      // 0: 2-Story L-Shape
    create3StoryBuildingBlueprint(),    // 1: 3-Story Building
    createCourtyardHouseBlueprint(),    // 2: Courtyard House
    createDamaged22DegBuildingBlueprint(), // 3: Damaged 22-deg Roof + #7D776E Rubble
    createHighRise5StoryBlueprint(),    // 4: 5-Story Open High-Rise (17.5m)
  ];
  for (let i = 0; i < blueprints.length; i++) {
    const bp = blueprints[i];
    trackGeo(bp.perimeterShell);
    trackGeo(bp.houseShell);
    trackGeo(bp.trimShell);
    if (bp.rubbleShell) trackGeo(bp.rubbleShell);
  }

  const placementsByType: Array<Array<{ x: number; z: number; rotY: number }>> = [[], [], [], [], []];
  const allPlacedCompounds: Array<{ x: number; z: number; rotY: number }> = [];
  const placedCompoundBoxes: Array<{ cx: number; cz: number; half: number }> = [];

  // Prime riverfront & Water Tower high-rise blocks (5 storeys, 17.5m) overlooking the bridge & river
  const highRiseKeys = new Set<string>([
    `${CITY_CENTER_X + 21.5},-48`,
    `${CITY_CENTER_X + 52.5},-48`,
    `${CITY_CENTER_X + 83.5},-48`,
    `${CITY_CENTER_X + 21.5},-79`,
    `${CITY_CENTER_X + 52.5},-110`,
    `${CITY_CENTER_X - 52.5},-48`,
    `${CITY_CENTER_X + 21.5},48`,
    `${CITY_CENTER_X - 83.5},48`,
  ]);
  // Two damaged buildings flanking the Main Street with rooftop fires
  const damagedHeroKeys = new Set<string>([
    `${CITY_CENTER_X - 21.5},48`,
    `${CITY_CENTER_X - 21.5},-48`,
  ]);
  // Landmark plots skipped from standard grid so Mosque & Water Tower have clean plazas
  const mosqueExcludedKey = `${CITY_CENTER_X - 52.5},79`;
  const waterTowerExcludedKey = `${CITY_CENTER_X + 52.5},-79`;

  const rotChoices = [0, Math.PI * 0.5, Math.PI, -Math.PI * 0.5];

  for (let r = 0; r < GRID_ROW_CENTERS_Z.length; r++) {
    const cz = GRID_ROW_CENTERS_Z[r];
    for (let c = 0; c < GRID_COL_CENTERS_X.length; c++) {
      const cx = GRID_COL_CENTERS_X[c];
      const key = `${cx},${cz}`;
      if (key === mosqueExcludedKey || key === waterTowerExcludedKey) continue;
      if (
        cx + COMPOUND_HALF >= CENTRAL_AIRFIELD_BOUNDS.minX - 2 &&
        cx - COMPOUND_HALF <= CENTRAL_AIRFIELD_BOUNDS.maxX + 2
      ) {
        continue;
      }

      let typeIdx: number;
      let rotY: number;
      if (damagedHeroKeys.has(key)) {
        typeIdx = 3;
        rotY = 0;
      } else if (highRiseKeys.has(key)) {
        typeIdx = 4;
        rotY = cz > 0 ? 0 : Math.PI;
      } else {
        const hash = Math.abs(r * 13 + c * 7);
        typeIdx = hash % 4;
        if (Math.abs(cx - CITY_CENTER_X) < 25) {
          rotY = cx < CITY_CENTER_X ? Math.PI * 0.5 : -Math.PI * 0.5;
        } else {
          rotY = rotChoices[(hash + Math.floor(rand() * 4)) % 4];
        }
      }

      placementsByType[typeIdx].push({ x: cx, z: cz, rotY });
      allPlacedCompounds.push({ x: cx, z: cz, rotY });
      placedCompoundBoxes.push({ cx, cz, half: COMPOUND_HALF });
    }
  }

  const _dummy = new THREE.Object3D();
  for (let typeIdx = 0; typeIdx < blueprints.length; typeIdx++) {
    const list = placementsByType[typeIdx];
    if (list.length === 0) continue;
    const bp = blueprints[typeIdx];

    const perimInst = new THREE.InstancedMesh(bp.perimeterShell, perimeterWallMat, list.length);
    const houseInst = new THREE.InstancedMesh(bp.houseShell, houseWallMat, list.length);
    const trimInst = new THREE.InstancedMesh(bp.trimShell, trimMat, list.length);
    const rubbleInst = bp.rubbleShell
      ? new THREE.InstancedMesh(bp.rubbleShell, rubbleMat, list.length)
      : null;

    perimInst.castShadow = false;
    perimInst.receiveShadow = false;
    houseInst.castShadow = false;
    houseInst.receiveShadow = false;
    trimInst.castShadow = false;
    trimInst.receiveShadow = false;
    if (rubbleInst) {
      rubbleInst.castShadow = false;
      rubbleInst.receiveShadow = false;
    }

    for (let i = 0; i < list.length; i++) {
      const p = list[i];
      _dummy.position.set(p.x, 0, p.z);
      _dummy.rotation.set(0, p.rotY, 0);
      _dummy.scale.setScalar(1);
      _dummy.updateMatrix();

      perimInst.setMatrixAt(i, _dummy.matrix);
      houseInst.setMatrixAt(i, _dummy.matrix);
      trimInst.setMatrixAt(i, _dummy.matrix);
      if (rubbleInst) rubbleInst.setMatrixAt(i, _dummy.matrix);

      const houseColorIdx = hashCompoundIndex(p.x, p.z, typeIdx * 3 + 1) % CONCRETE_WALL_PALETTE.length;
      const perimColorIdx = hashCompoundIndex(p.x, p.z, typeIdx * 5 + 17) % PERIMETER_WALL_PALETTE.length;
      const trimColorIdx = hashCompoundIndex(p.x, p.z, typeIdx * 7 + 31) % TRIM_WALL_PALETTE.length;
      const rubbleColorIdx = hashCompoundIndex(p.x, p.z, typeIdx * 11 + 43) % RUBBLE_PALETTE.length;

      perimInst.setColorAt(i, PERIMETER_WALL_PALETTE[perimColorIdx]);
      houseInst.setColorAt(i, CONCRETE_WALL_PALETTE[houseColorIdx]);
      trimInst.setColorAt(i, TRIM_WALL_PALETTE[trimColorIdx]);
      if (rubbleInst) rubbleInst.setColorAt(i, RUBBLE_PALETTE[rubbleColorIdx]);

      registerRotatedCompoundColliders(bp, p.x, p.z, p.rotY, boxColliders, bulletBoxes, walkables);
    }

    perimInst.instanceMatrix.needsUpdate = true;
    houseInst.instanceMatrix.needsUpdate = true;
    trimInst.instanceMatrix.needsUpdate = true;
    if (perimInst.instanceColor) perimInst.instanceColor.needsUpdate = true;
    if (houseInst.instanceColor) houseInst.instanceColor.needsUpdate = true;
    if (trimInst.instanceColor) trimInst.instanceColor.needsUpdate = true;
    if (rubbleInst) {
      rubbleInst.instanceMatrix.needsUpdate = true;
      if (rubbleInst.instanceColor) rubbleInst.instanceColor.needsUpdate = true;
    }

    perimInst.computeBoundingSphere();
    houseInst.computeBoundingSphere();
    trimInst.computeBoundingSphere();
    rubbleInst?.computeBoundingSphere();

    root.add(perimInst, houseInst, trimInst);
    shootableTargets.push(perimInst, houseInst);
    if (rubbleInst) {
      root.add(rubbleInst);
      shootableTargets.push(rubbleInst);
    }
  }

  // =========================================================================
  // 5. LANDMARK 1: GRAND CONCRETE MOSQUE inside the restored Big City
  //    Central Dome + 28m Towering Minaret with Interior Climbable Staircase
  // =========================================================================
  {
    const mx = CITY_CENTER_X - 52.5;
    const mz = 79;
    const mosqueLocalHouse: THREE.BufferGeometry[] = [];
    const mosqueLocalTrim: THREE.BufferGeometry[] = [];
    const mosqueColliders: LocalBoxSpec[] = [];
    const mosqueWalkables: LocalWalkableSpec[] = [];

    const mw = 9.0; // 18m wide (X: -54..-36)
    const md = 9.5; // 19m deep (Z: +75.5..+94.5)
    const hallH = 7.2;
    const wt = 0.42;

    // Monumental hollow arched doors & clerestory windows on all 4 facades
    pushHollowWallAlongAxis(
      mosqueLocalHouse,
      mosqueColliders,
      'x',
      -md,
      -mw,
      mw,
      0,
      hallH,
      wt,
      [
        { from: -6.2, to: -4.6, kind: 'window', sillH: 1.0, openTop: 2.3 },
        { from: -1.4, to: 1.4, kind: 'door', openTop: 3.6 },
        { from: 4.6, to: 6.2, kind: 'window', sillH: 1.0, openTop: 2.3 },
      ],
      mosqueLocalTrim,
      -1
    );
    pushHollowWallAlongAxis(
      mosqueLocalHouse,
      mosqueColliders,
      'x',
      md,
      -mw,
      mw,
      0,
      hallH,
      wt,
      [
        { from: -6.2, to: -4.6, kind: 'window', sillH: 1.0, openTop: 2.3 },
        { from: 4.6, to: 6.2, kind: 'window', sillH: 1.0, openTop: 2.3 },
      ],
      mosqueLocalTrim,
      1
    );
    pushHollowWallAlongAxis(
      mosqueLocalHouse,
      mosqueColliders,
      'z',
      -mw,
      -md,
      md,
      0,
      hallH,
      wt,
      [
        { from: -5.4, to: -3.8, kind: 'window', sillH: 1.0, openTop: 2.3 },
        { from: -0.9, to: 0.9, kind: 'door', openTop: 2.8 },
        { from: 3.8, to: 5.4, kind: 'window', sillH: 1.0, openTop: 2.3 },
      ],
      mosqueLocalTrim,
      -1
    );
    pushHollowWallAlongAxis(
      mosqueLocalHouse,
      mosqueColliders,
      'z',
      mw,
      -md,
      md,
      0,
      hallH,
      wt,
      [
        { from: -5.4, to: -3.8, kind: 'window', sillH: 1.0, openTop: 2.3 },
        { from: 3.8, to: 5.4, kind: 'window', sillH: 1.0, openTop: 2.3 },
      ],
      mosqueLocalTrim,
      1
    );

    // 4 Interior Prayer Hall Structural Columns
    for (const cxCol of [-4.0, 4.0]) {
      for (const czCol of [-4.0, 4.0]) {
        mosqueLocalHouse.push(prepGeo(new THREE.CylinderGeometry(0.45, 0.5, hallH, 8), cxCol, hallH * 0.5, czCol, 0, 0, 0, true, true));
        mosqueColliders.push({
          cx: cxCol,
          cy: hallH * 0.5,
          cz: czCol,
          w: 0.95,
          h: hallH,
          d: 0.95,
          playerSolid: true,
          bulletSolid: true,
        });
      }
    }

    // Prayer Hall Roof Slab + Parapet + Octagonal Drum + Monumental Concrete Dome
    pushSlabWithStairCutout(mosqueLocalHouse, mosqueColliders, mosqueWalkables, 'roof', -mw, mw, -md, md, hallH, 0.34, 99, 99, 99, 99);
    pushRoofParapet(mosqueLocalHouse, mosqueColliders, -mw, mw, -md, md, hallH + 0.34, 1.05);
    mosqueLocalHouse.push(prepGeo(new THREE.CylinderGeometry(5.6, 5.8, 2.2, 8), 0, hallH + 1.4, 0, 0, 0, 0, true, false));
    mosqueLocalTrim.push(prepGeo(new THREE.SphereGeometry(5.2, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.55), 0, hallH + 2.3, 0, 0, 0, 0, true, false));
    // Crescent Finial Spire on Dome
    mosqueLocalTrim.push(prepGeo(new THREE.CylinderGeometry(0.08, 0.12, 2.2, 8), 0, hallH + 8.3, 0));
    mosqueColliders.push({ cx: 0, cy: hallH + 3.8, cz: 0, w: 10.6, h: 6.0, d: 10.6, playerSolid: true, bulletSolid: true });

    // --- 28m Towering Concrete Minaret at NE corner of Mosque (local X = +7.0, Z = -7.2) ---
    // Interior hollow shaft with climbable switchback concrete staircase up to y = 21.6m balcony!
    const mCenterX = 7.0;
    const mCenterZ = -7.2;
    const mHalf = 2.05; // 4.1m x 4.1m outer shaft (clear interior 3.4m x 3.4m)
    const mWallT = 0.34;
    const balconyY = 21.0;

    // Ground entrance into Minaret on -Z front & West interior access from prayer hall
    pushHollowWallAlongAxis(
      mosqueLocalHouse,
      mosqueColliders,
      'x',
      mCenterZ - mHalf,
      mCenterX - mHalf,
      mCenterX + mHalf,
      0,
      balconyY,
      mWallT,
      [
        { from: mCenterX - 0.9, to: mCenterX + 0.9, kind: 'door', openTop: 2.5 },
        { from: mCenterX - 0.5, to: mCenterX + 0.5, kind: 'window', sillH: 7.5, openTop: 9.2 },
        { from: mCenterX - 0.5, to: mCenterX + 0.5, kind: 'window', sillH: 14.5, openTop: 16.2 },
      ],
      mosqueLocalTrim,
      -1
    );
    pushHollowWallAlongAxis(
      mosqueLocalHouse,
      mosqueColliders,
      'x',
      mCenterZ + mHalf,
      mCenterX - mHalf,
      mCenterX + mHalf,
      0,
      balconyY,
      mWallT,
      [
        { from: mCenterX - 0.5, to: mCenterX + 0.5, kind: 'window', sillH: 10.5, openTop: 12.2 },
      ],
      mosqueLocalTrim,
      1
    );
    pushHollowWallAlongAxis(
      mosqueLocalHouse,
      mosqueColliders,
      'z',
      mCenterX - mHalf,
      mCenterZ - mHalf,
      mCenterZ + mHalf,
      0,
      balconyY,
      mWallT,
      [
        { from: mCenterZ - 0.9, to: mCenterZ + 0.9, kind: 'door', openTop: 2.5 },
      ],
      mosqueLocalTrim,
      -1
    );
    pushHollowWallAlongAxis(
      mosqueLocalHouse,
      mosqueColliders,
      'z',
      mCenterX + mHalf,
      mCenterZ - mHalf,
      mCenterZ + mHalf,
      0,
      balconyY,
      mWallT,
      [
        { from: mCenterZ - 0.5, to: mCenterZ + 0.5, kind: 'window', sillH: 4.5, openTop: 6.2 },
        { from: mCenterZ - 0.5, to: mCenterZ + 0.5, kind: 'window', sillH: 12.5, openTop: 14.2 },
      ],
      mosqueLocalTrim,
      1
    );

    // Interior concrete staircase inside the Minaret shaft (6 stacked tiers reaching y = 21.0m!)
    addInteriorConcreteStairwell(
      mosqueLocalHouse,
      mosqueLocalTrim,
      mosqueColliders,
      mosqueWalkables,
      mCenterX - 1.55,
      mCenterX + 1.55,
      mCenterZ - 1.55,
      mCenterZ + 1.55,
      6,
      3.5,
      false
    );

    // Minaret Balcony Gallery Platform at y = 21.0m + 1.1m parapet
    pushSlabWithStairCutout(
      mosqueLocalHouse,
      mosqueColliders,
      mosqueWalkables,
      'roof',
      mCenterX - 3.1,
      mCenterX + 3.1,
      mCenterZ - 3.1,
      mCenterZ + 3.1,
      balconyY,
      0.26,
      mCenterX - 1.55,
      mCenterX + 1.55,
      mCenterZ - 1.55,
      mCenterZ + 1.55
    );
    pushRoofParapet(mosqueLocalHouse, mosqueColliders, mCenterX - 3.1, mCenterX + 3.1, mCenterZ - 3.1, mCenterZ + 3.1, balconyY + 0.26, 1.1, 0.22);

    // Upper Lantern Drum + Conical Spire reaching exact 28m height!
    for (const ang of [0, Math.PI * 0.5, Math.PI, Math.PI * 1.5]) {
      const px = mCenterX + Math.cos(ang + Math.PI * 0.25) * 1.55;
      const pz = mCenterZ + Math.sin(ang + Math.PI * 0.25) * 1.55;
      mosqueLocalHouse.push(prepGeo(new THREE.CylinderGeometry(0.24, 0.28, 3.6, 8), px, balconyY + 2.0, pz, 0, 0, 0, true, false));
    }
    mosqueLocalTrim.push(prepGeo(new THREE.CylinderGeometry(1.75, 1.9, 0.6, 8), mCenterX, balconyY + 4.1, mCenterZ, 0, 0, 0, true, false));
    mosqueLocalTrim.push(prepGeo(new THREE.ConeGeometry(1.6, 2.8, 8), mCenterX, balconyY + 5.8, mCenterZ, 0, 0, 0, true, false));
    mosqueLocalTrim.push(prepGeo(new THREE.CylinderGeometry(0.06, 0.1, 1.4, 6), mCenterX, 27.3, mCenterZ)); // Peak 28.0m!

    const mosqueHouseGeo = trackGeo(mergeGeometries(mosqueLocalHouse, false));
    const mosqueTrimGeo = trackGeo(mergeGeometries(mosqueLocalTrim, false));
    const mHouseMesh = new THREE.Mesh(mosqueHouseGeo, perimeterWallMat);
    mHouseMesh.position.set(mx, 0, mz);
    mHouseMesh.castShadow = false;
    mHouseMesh.receiveShadow = false;
    const mTrimMesh = new THREE.Mesh(mosqueTrimGeo, trimMat);
    mTrimMesh.position.set(mx, 0, mz);
    mTrimMesh.castShadow = false;
    mTrimMesh.receiveShadow = false;
    root.add(mHouseMesh, mTrimMesh);
    shootableTargets.push(mHouseMesh, mTrimMesh);

    registerRotatedCompoundColliders(
      {
        perimeterShell: mosqueHouseGeo,
        houseShell: mosqueHouseGeo,
        trimShell: mosqueTrimGeo,
        colliders: mosqueColliders,
        walkables: mosqueWalkables,
      },
      mx,
      mz,
      0,
      boxColliders,
      bulletBoxes,
      walkables
    );
  }

  // =========================================================================
  // 6. LANDMARK 2: 24m CONCRETE WATER TOWER inside the restored Big City
  // =========================================================================
  {
    const wx = CITY_CENTER_X + 52.5;
    const wz = -79;
    const wtParts: THREE.BufferGeometry[] = [];
    const wtTrim: THREE.BufferGeometry[] = [];
    const wtColliders: LocalBoxSpec[] = [];
    const wtWalkables: LocalWalkableSpec[] = [];

    // Footing pad
    wtParts.push(prepGeo(new THREE.BoxGeometry(11.6, 0.45, 11.6), 0, 0.22, 0, 0, 0, 0, true, false));
    wtWalkables.push({ kind: 'floor', minX: -5.8, maxX: 5.8, minZ: -5.8, maxZ: 5.8, yStart: 0.45, yEnd: 0.45 });

    // 4 Heavy Concrete Support Columns up to y = 17.5m
    const legH = 17.5;
    for (const sx of [-3.6, 3.6]) {
      for (const sz of [-3.6, 3.6]) {
        wtParts.push(prepGeo(new THREE.BoxGeometry(1.15, legH, 1.15), sx, legH * 0.5, sz, 0, 0, 0, true, true));
        wtColliders.push({ cx: sx, cy: legH * 0.5, cz: sz, w: 1.15, h: legH, d: 1.15, playerSolid: true, bulletSolid: true });
      }
    }
    // Structural Concrete Tie Beams at y = 5.8m, 11.6m, 17.2m
    for (const by of [5.8, 11.6, 17.2]) {
      for (const sz of [-3.6, 3.6]) {
        wtParts.push(prepGeo(new THREE.BoxGeometry(8.2, 0.65, 0.65), 0, by, sz, 0, 0, 0, true, false));
      }
      for (const sx of [-3.6, 3.6]) {
        wtParts.push(prepGeo(new THREE.BoxGeometry(0.65, 0.65, 8.2), sx, by, 0, 0, 0, 0, true, false));
      }
    }

    // Central Concrete Maintenance Shaft + Interior Staircase climbing to y = 17.5m Tank Catwalk
    addInteriorConcreteStairwell(wtParts, wtTrim, wtColliders, wtWalkables, -1.65, 1.65, -1.65, 1.65, 5, 3.5, false);

    // Service Catwalk Deck at y = 17.5m
    pushSlabWithStairCutout(wtParts, wtColliders, wtWalkables, 'roof', -5.4, 5.4, -5.4, 5.4, 17.5, 0.32, -1.65, 1.65, -1.65, 1.65);
    pushRoofParapet(wtParts, wtColliders, -5.4, 5.4, -5.4, 5.4, 17.82, 1.0, 0.18);

    // Massive Cylindrical Concrete Water Reservoir Tank (y = 17.8..23.2m) + Top Roof Cap (y = 24m)
    wtParts.push(prepGeo(new THREE.CylinderGeometry(4.65, 4.4, 5.4, 18), 0, 20.5, 0, 0, 0, 0, true, false));
    wtTrim.push(prepGeo(new THREE.ConeGeometry(4.85, 0.9, 18), 0, 23.55, 0, 0, 0, 0, true, false)); // Reaches exact 24.0m!
    wtColliders.push({ cx: 0, cy: 20.6, cz: 0, w: 9.2, h: 5.8, d: 9.2, playerSolid: true, bulletSolid: true });

    const wtMainGeo = trackGeo(mergeGeometries(wtParts, false));
    const wtTrimGeo = trackGeo(mergeGeometries(wtTrim, false));
    const wtMesh = new THREE.Mesh(wtMainGeo, bridgePierMat);
    wtMesh.position.set(wx, 0, wz);
    wtMesh.castShadow = false;
    wtMesh.receiveShadow = false;
    const wtCapMesh = new THREE.Mesh(wtTrimGeo, trimMat);
    wtCapMesh.position.set(wx, 0, wz);
    wtCapMesh.castShadow = false;
    wtCapMesh.receiveShadow = false;
    root.add(wtMesh, wtCapMesh);
    shootableTargets.push(wtMesh, wtCapMesh);

    registerRotatedCompoundColliders(
      {
        perimeterShell: wtMainGeo,
        houseShell: wtMainGeo,
        trimShell: wtTrimGeo,
        colliders: wtColliders,
        walkables: wtWalkables,
      },
      wx,
      wz,
      0,
      boxColliders,
      bulletBoxes,
      walkables
    );
  }

  // =========================================================================
  // 7. SANDBAGS, STREET UTILITY POLES, BARRELS & STRATEGIC BURNED WRECKS
  // =========================================================================
  const sandbagParts: THREE.BufferGeometry[] = [];
  for (let row = 0; row < 3; row++) {
    const cols = row === 2 ? 3 : 4;
    const yBag = 0.14 + row * 0.25;
    for (let col = 0; col < cols; col++) {
      const xOff = (col - (cols - 1) * 0.5) * 0.74;
      sandbagParts.push(
        prepGeo(
          new THREE.BoxGeometry(0.7, 0.26, 0.48),
          xOff,
          yBag,
          row % 2 === 1 ? 0.03 : -0.02,
          0,
          col % 2 === 0 ? 0.03 : -0.03,
          0,
          true
        )
      );
    }
  }
  const sandbagGeo = trackGeo(mergeGeometries(sandbagParts, false));
  for (let i = 0; i < sandbagParts.length; i++) sandbagParts[i].dispose();

  const sandbagPlacements: Array<{ x: number; z: number; rotY: number }> = [
    { x: CITY_CENTER_X - 8.6, z: 344.5, rotY: 0.15 },
    { x: CITY_CENTER_X + 8.6, z: 344.5, rotY: -0.15 },
    { x: CITY_CENTER_X - 8.6, z: -344.5, rotY: -0.15 },
    { x: CITY_CENTER_X + 8.6, z: -344.5, rotY: 0.15 },
    { x: CITY_CENTER_X - 6.0, z: 24.0, rotY: 0.35 },
    { x: CITY_CENTER_X + 6.0, z: -24.0, rotY: -0.35 },
  ].filter((sp) => !isInsideCentralAirfield(sp.x, sp.z, 2));
  const sandbagInst = new THREE.InstancedMesh(sandbagGeo, sandbagPropMat, sandbagPlacements.length);
  sandbagInst.castShadow = false;
  sandbagInst.receiveShadow = false;
  for (let i = 0; i < sandbagPlacements.length; i++) {
    const sp = sandbagPlacements[i];
    const gy = driveableHeightAt(sp.x, sp.z);
    _dummy.position.set(sp.x, gy, sp.z);
    _dummy.rotation.set(0, sp.rotY, 0);
    _dummy.scale.setScalar(1);
    _dummy.updateMatrix();
    sandbagInst.setMatrixAt(i, _dummy.matrix);
    registerBoxOBB(boxColliders, bulletBoxes, sp.x, gy + 0.42, sp.z, 2.9, 0.85, 0.56, sp.rotY, false);
  }
  sandbagInst.instanceMatrix.needsUpdate = true;
  sandbagInst.computeBoundingSphere();
  root.add(sandbagInst);
  shootableTargets.push(sandbagInst);

  // Utility Poles along straight Main Road shoulders inside Big City
  const lampGeo = trackGeo(
    mergeGeometries(
      [
        prepGeo(new THREE.CylinderGeometry(0.10, 0.15, 0.45, 7), 0, 0.22, 0),
        prepGeo(new THREE.CylinderGeometry(0.06, 0.09, 5.6, 7), 0, 3.0, 0),
        prepGeo(new THREE.CylinderGeometry(0.04, 0.05, 1.35, 6), 0.52, 5.82, 0, 0, 0, -1.12),
        prepGeo(new THREE.BoxGeometry(0.42, 0.14, 0.22), 1.15, 6.02, 0, 0, 0, -0.18),
      ],
      false
    )
  );
  const lampPositions: Array<{ x: number; z: number; yaw: number; tiltX: number; tiltZ: number }> = [];
  for (let lz = -260; lz <= 260; lz += 32) {
    if (Math.abs(lz) <= BRIDGE_HALF_LENGTH + 8) continue;
    if (isInsideSouthernBase(CITY_CENTER_X, lz, 6) || isInsideNorthernBase(CITY_CENTER_X, lz, 6)) continue;
    const side = Math.round(lz / 32) % 2 === 0 ? 1 : -1;
    const lx = CITY_CENTER_X + side * (MAIN_ROAD_HALF_WIDTH + 1.1);
    if (isInsideCentralAirfield(lx, lz, 2)) continue;
    let blocked = false;
    for (let a = 0; a < GRID_ALLEY_CENTERS_Z.length; a++) {
      if (Math.abs(lz - GRID_ALLEY_CENTERS_Z[a]) < 6) blocked = true;
    }
    if (blocked) continue;
    lampPositions.push({
      x: lx,
      z: lz,
      yaw: side > 0 ? Math.PI : 0,
      tiltX: (rand() - 0.5) * 0.1,
      tiltZ: (rand() - 0.5) * 0.08,
    });
  }
  const lampInst = new THREE.InstancedMesh(lampGeo, streetLampMat, lampPositions.length);
  lampInst.castShadow = false;
  lampInst.receiveShadow = false;
  for (let i = 0; i < lampPositions.length; i++) {
    const lp = lampPositions[i];
    const gy = groundHeightAt(lp.x, lp.z);
    _dummy.position.set(lp.x, gy - 0.04, lp.z);
    _dummy.rotation.set(lp.tiltX, lp.yaw, lp.tiltZ);
    _dummy.scale.setScalar(1);
    _dummy.updateMatrix();
    lampInst.setMatrixAt(i, _dummy.matrix);
    circleColliders.push({ cx: lp.x, cz: lp.z, radius: 0.22 });
  }
  lampInst.instanceMatrix.needsUpdate = true;
  lampInst.computeBoundingSphere();
  root.add(lampInst);

  // Military Fuel Barrels (#4A543E matte military olive & #7A352E dark red, metalness 0.45, roughness 0.55)
  const barrelGeo = trackGeo(
    mergeGeometries(
      [
        prepGeo(new THREE.CylinderGeometry(0.32, 0.32, 0.96, 12), 0, 0.48, 0),
        prepGeo(new THREE.CylinderGeometry(0.345, 0.345, 0.06, 12), 0, 0.94, 0),
        prepGeo(new THREE.CylinderGeometry(0.345, 0.345, 0.05, 12), 0, 0.34, 0),
      ],
      false
    )
  );
  const barrelSpots: Array<{ x: number; z: number; yaw: number; colorIdx: number }> = [];
  for (let i = 0; i < allPlacedCompounds.length && barrelSpots.length < 64; i++) {
    const comp = allPlacedCompounds[i];
    const cosR = Math.cos(comp.rotY);
    const sinR = Math.sin(comp.rotY);
    const bx = comp.x + 8.8 * cosR - 8.8 * sinR;
    const bz = comp.z - 8.8 * sinR - 8.8 * cosR;
    barrelSpots.push({ x: bx, z: bz, yaw: rand() * Math.PI * 2, colorIdx: i % 2 });
  }
  // Tactical barrels around Capture Points inside the restored Big City
  const checkpointBarrels: Array<[number, number, number]> = [
    [CITY_CENTER_X - 54.5, 67.8, 0],
    [CITY_CENTER_X - 55.2, 68.5, 1],
    [CITY_CENTER_X - 36.5, 58.2, 0],
    [CITY_CENTER_X - 35.8, 59.0, 1],
    [CITY_CENTER_X - 6.6, -24.5, 0],
    [CITY_CENTER_X - 6.8, -23.6, 1],
    [CITY_CENTER_X + 6.6, 24.5, 1],
    [CITY_CENTER_X + 6.8, 23.6, 0],
    [CITY_CENTER_X + 54.5, -67.8, 1],
    [CITY_CENTER_X + 55.2, -68.5, 0],
    [CITY_CENTER_X + 36.5, -58.2, 0],
    [CITY_CENTER_X + 35.8, -59.0, 1],
    [CITY_CENTER_X - 9.4, 96.2, 0],
    [CITY_CENTER_X + 9.4, -96.2, 1],
    [CITY_CENTER_X - 9.4, -142.0, 0],
    [CITY_CENTER_X + 9.4, 142.0, 1],
  ];
  for (let i = 0; i < checkpointBarrels.length; i++) {
    const [bx, bz, cIdx] = checkpointBarrels[i];
    if (isInsideCentralAirfield(bx, bz, 2)) continue;
    barrelSpots.push({ x: bx, z: bz, yaw: rand() * Math.PI * 2, colorIdx: cIdx });
  }
  const barrelInst = new THREE.InstancedMesh(barrelGeo, barrelPropMat, barrelSpots.length);
  barrelInst.castShadow = false;
  barrelInst.receiveShadow = false;
  const cBarrelPalette = [
    new THREE.Color('#4A543E'),
    new THREE.Color('#7A352E'),
  ] as const;
  for (let i = 0; i < barrelSpots.length; i++) {
    const b = barrelSpots[i];
    const gy = driveableHeightAt(b.x, b.z);
    _dummy.position.set(b.x, gy, b.z);
    _dummy.rotation.set(0, b.yaw, 0);
    _dummy.scale.setScalar(1);
    _dummy.updateMatrix();
    barrelInst.setMatrixAt(i, _dummy.matrix);
    barrelInst.setColorAt(i, cBarrelPalette[b.colorIdx % cBarrelPalette.length]);
    circleColliders.push({ cx: b.x, cz: b.z, radius: 0.36 });
    registerBoxOBB(boxColliders, bulletBoxes, b.x, gy + 0.48, b.z, 0.68, 0.96, 0.68, 0, false, false);
  }
  barrelInst.instanceMatrix.needsUpdate = true;
  if (barrelInst.instanceColor) barrelInst.instanceColor.needsUpdate = true;
  barrelInst.computeBoundingSphere();
  root.add(barrelInst);
  shootableTargets.push(barrelInst);

  // Military Concrete Jersey Barriers (#B5AB99) along roads & Capture Points A, B, C (single InstancedMesh)
  const jerseyShape = new THREE.Shape();
  jerseyShape.moveTo(-0.32, 0);
  jerseyShape.lineTo(0.32, 0);
  jerseyShape.lineTo(0.28, 0.14);
  jerseyShape.lineTo(0.14, 0.42);
  jerseyShape.lineTo(0.10, 0.96);
  jerseyShape.lineTo(-0.10, 0.96);
  jerseyShape.lineTo(-0.14, 0.42);
  jerseyShape.lineTo(-0.28, 0.14);
  jerseyShape.closePath();
  const jerseyRawGeo = new THREE.ExtrudeGeometry(jerseyShape, {
    depth: 2.6,
    bevelEnabled: true,
    bevelThickness: 0.02,
    bevelSize: 0.02,
    bevelSegments: 1,
  });
  jerseyRawGeo.rotateY(Math.PI / 2);
  jerseyRawGeo.translate(-1.3, 0, 0);
  const jerseyPropGeo = trackGeo(prepGeo(jerseyRawGeo, 0, 0, 0, 0, 0, 0, true, true));
  const jerseyPropMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#B5AB99',
      map: textures.concreteAlbedo,
      bumpMap: textures.concreteBump,
      bumpScale: 0.05,
      roughness: 0.88,
      metalness: 0.05,
      vertexColors: true,
    })
  );
  const jerseyPlacements: Array<{ x: number; z: number; rotY: number }> = [
    // Capture Point A (-45, 63.5) defensive perimeter
    { x: -51.5, z: 66.5, rotY: 0.38 },
    { x: -51.5, z: 60.5, rotY: -0.38 },
    { x: -38.5, z: 66.5, rotY: -0.38 },
    { x: -38.5, z: 60.5, rotY: 0.38 },
    // Capture Point B (0, 0) bridge approaches
    { x: -5.4, z: 27.5, rotY: 0.22 },
    { x: 5.4, z: 27.5, rotY: -0.22 },
    { x: -5.4, z: -27.5, rotY: -0.22 },
    { x: 5.4, z: -27.5, rotY: 0.22 },
    // Capture Point C (45, -63.5) defensive perimeter
    { x: 38.5, z: -60.5, rotY: 0.38 },
    { x: 38.5, z: -66.5, rotY: -0.38 },
    { x: 51.5, z: -60.5, rotY: -0.38 },
    { x: 51.5, z: -66.5, rotY: 0.38 },
    // Main Highway tactical chicanes & roadside shoulders
    { x: -6.8, z: 82.0, rotY: 0.14 },
    { x: 6.8, z: 118.0, rotY: -0.14 },
    { x: -6.8, z: -118.0, rotY: -0.14 },
    { x: 6.8, z: -82.0, rotY: 0.14 },
    { x: -9.5, z: 185.0, rotY: Math.PI / 2 },
    { x: 9.5, z: 185.0, rotY: Math.PI / 2 },
    { x: -9.5, z: -185.0, rotY: Math.PI / 2 },
    { x: 9.5, z: -185.0, rotY: Math.PI / 2 },
    { x: -9.5, z: 265.0, rotY: Math.PI / 2 },
    { x: 9.5, z: 265.0, rotY: Math.PI / 2 },
    { x: -9.5, z: -265.0, rotY: Math.PI / 2 },
    { x: 9.5, z: -265.0, rotY: Math.PI / 2 },
  ].filter((jp) => !isInsideCentralAirfield(jp.x, jp.z, 2));
  const propJerseyInst = new THREE.InstancedMesh(jerseyPropGeo, jerseyPropMat, jerseyPlacements.length);
  propJerseyInst.castShadow = false;
  propJerseyInst.receiveShadow = false;
  for (let i = 0; i < jerseyPlacements.length; i++) {
    const jp = jerseyPlacements[i];
    const gy = driveableHeightAt(jp.x, jp.z);
    _dummy.position.set(jp.x, gy, jp.z);
    _dummy.rotation.set(0, jp.rotY, 0);
    _dummy.scale.setScalar(1);
    _dummy.updateMatrix();
    propJerseyInst.setMatrixAt(i, _dummy.matrix);
    registerBoxOBB(boxColliders, bulletBoxes, jp.x, gy + 0.48, jp.z, 2.65, 0.98, 0.68, jp.rotY, false);
  }
  propJerseyInst.instanceMatrix.needsUpdate = true;
  propJerseyInst.computeBoundingSphere();
  root.add(propJerseyInst);
  shootableTargets.push(propJerseyInst);

  // Low Dry Desert Shrubs (#7D7356) scattered mathematically along sandy road shoulders & Capture Points (zero extra draw calls)
  const shrubParts: THREE.BufferGeometry[] = [];
  for (let b = 0; b < 9; b++) {
    const ang = (b / 9) * Math.PI * 2 + (b % 2) * 0.25;
    const tilt = 0.42 + (b % 3) * 0.18;
    const h = 0.44 + (b % 3) * 0.12;
    const cone = new THREE.ConeGeometry(0.14 + (b % 2) * 0.05, h, 5);
    cone.translate(0, h * 0.48, 0);
    cone.rotateZ(tilt);
    cone.rotateY(ang);
    shrubParts.push(prepGeo(cone, Math.cos(ang) * 0.08, 0, Math.sin(ang) * 0.08));
  }
  const shrubGeo = trackGeo(mergeGeometries(shrubParts, false));
  for (let i = 0; i < shrubParts.length; i++) shrubParts[i].dispose();
  const shrubMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#7D7356',
      roughness: 0.93,
      metalness: 0.02,
      vertexColors: true,
    })
  );
  const shrubCoords: Array<{ x: number; z: number; scale: number; yaw: number }> = [];
  // Along sandy outer road shoulders (North & South of city grid)
  for (let sz = -325; sz <= 325; sz += 18) {
    if (Math.abs(sz) < 168) continue;
    for (const side of [-1, 1]) {
      const jitterX = (rand() - 0.5) * 4.5;
      const sx = side * (11.5 + rand() * 5.5) + jitterX;
      shrubCoords.push({ x: sx, z: sz + (rand() - 0.5) * 4, scale: 0.85 + rand() * 0.35, yaw: rand() * Math.PI * 2 });
    }
  }
  // Along riverside desert edges & around Capture Points A, B, C plazas
  const shrubAnchors: Array<[number, number, number]> = [
    [-45, 63.5, 11],
    [0, 0, 8],
    [45, -63.5, 11],
  ];
  for (let a = 0; a < shrubAnchors.length; a++) {
    const [ax, az, count] = shrubAnchors[a];
    for (let k = 0; k < count; k++) {
      const theta = (k / count) * Math.PI * 2 + a * 0.4;
      const dist = 13.5 + (k % 3) * 3.2;
      const sx = ax + Math.cos(theta) * dist;
      const sz = az + Math.sin(theta) * dist;
      if (Math.abs(sz) < RIVER_HALF_WIDTH + 2.5 && Math.abs(sx) < 18) continue;
      if (isInsideCentralAirfield(sx, sz, 2)) continue;
      shrubCoords.push({ x: sx, z: sz, scale: 0.82 + rand() * 0.36, yaw: rand() * Math.PI * 2 });
    }
  }
  const filteredShrubCoords = shrubCoords.filter((sc) => !isInsideCentralAirfield(sc.x, sc.z, 2));
  shrubCoords.length = 0;
  shrubCoords.push(...filteredShrubCoords);
  const shrubInst = new THREE.InstancedMesh(shrubGeo, shrubMat, shrubCoords.length);
  shrubInst.castShadow = false;
  shrubInst.receiveShadow = false;
  const shrubTints = [
    new THREE.Color('#7D7356'),
    new THREE.Color('#72684D'),
    new THREE.Color('#8A7F60'),
  ] as const;
  for (let i = 0; i < shrubCoords.length; i++) {
    const sc = shrubCoords[i];
    const gy = groundHeightAt(sc.x, sc.z);
    _dummy.position.set(sc.x, gy - 0.03, sc.z);
    _dummy.rotation.set(0, sc.yaw, 0);
    _dummy.scale.setScalar(sc.scale);
    _dummy.updateMatrix();
    shrubInst.setMatrixAt(i, _dummy.matrix);
    shrubInst.setColorAt(i, shrubTints[i % shrubTints.length]);
  }
  shrubInst.instanceMatrix.needsUpdate = true;
  if (shrubInst.instanceColor) shrubInst.instanceColor.needsUpdate = true;
  shrubInst.computeBoundingSphere();
  root.add(shrubInst);

  // =========================================================================
  // 8. SQUAD-STYLE LIVING CITY DETAILS (Zero physics clutter, batched InstancedMesh)
  //    - Rooftop Water Tanks (blue/white/tan/rust on steel stands)
  //    - Rooftop AC Units with dark fan grilles
  //    - Tilted Satellite Dishes on roof edges
  //    - Wind-Blown Sand Drifts against compound walls
  //    - Sagging Overhead Power Lines along main avenue
  //    - Drifting Low-Altitude Desert Dust Motes around camera
  // =========================================================================
  const roofSurfaces = walkables.filter(
    (w) =>
      w.kind === 'roof' &&
      w.yStart >= 3.2 &&
      w.maxX - w.minX >= 3.2 &&
      w.maxZ - w.minZ >= 3.2 &&
      Math.abs((w.minX + w.maxX) * 0.5) < 260 &&
      Math.abs((w.minZ + w.maxZ) * 0.5) < 330
  );

  const waterTankSpots: Array<{ x: number; y: number; z: number; yaw: number; scale: number; cIdx: number }> = [];
  const acUnitSpots: Array<{ x: number; y: number; z: number; yaw: number }> = [];
  const satDishSpots: Array<{ x: number; y: number; z: number; yaw: number }> = [];

  for (let i = 0; i < roofSurfaces.length; i++) {
    const r = roofSurfaces[i];
    const rw = r.maxX - r.minX;
    const rd = r.maxZ - r.minZ;
    const cx = (r.minX + r.maxX) * 0.5;
    const cz = (r.minZ + r.maxZ) * 0.5;
    const ry = r.yStart;

    if (waterTankSpots.length < 90 && rand() < 0.68) {
      const tx = cx + (rand() - 0.5) * Math.max(0.4, rw - 2.6);
      const tz = cz + (rand() - 0.5) * Math.max(0.4, rd - 2.6);
      waterTankSpots.push({
        x: tx,
        y: ry,
        z: tz,
        yaw: rand() * Math.PI * 2,
        scale: 0.88 + rand() * 0.28,
        cIdx: i % 4,
      });
    }
    if (acUnitSpots.length < 110 && rand() < 0.78) {
      const edgeSide = i % 2 === 0 ? 1 : -1;
      const ax = r.minX + 0.9 + rand() * Math.max(0.5, rw - 1.8);
      const az = edgeSide > 0 ? r.maxZ - 0.9 : r.minZ + 0.9;
      acUnitSpots.push({ x: ax, y: ry, z: az, yaw: edgeSide > 0 ? 0 : Math.PI });
    }
    if (satDishSpots.length < 85 && rand() < 0.62) {
      const sx = i % 2 === 0 ? r.maxX - 0.85 : r.minX + 0.85;
      const sz = r.minZ + 0.9 + rand() * Math.max(0.4, rd - 1.8);
      satDishSpots.push({ x: sx, y: ry, z: sz, yaw: -0.35 + (rand() - 0.5) * 0.45 });
    }
  }

  // Rooftop Water Tanks
  if (waterTankSpots.length > 0) {
    const tankGeo = trackGeo(
      mergeGeometries(
        [
          prepGeo(new THREE.BoxGeometry(0.08, 0.55, 0.08), -0.36, 0.275, -0.36),
          prepGeo(new THREE.BoxGeometry(0.08, 0.55, 0.08), 0.36, 0.275, -0.36),
          prepGeo(new THREE.BoxGeometry(0.08, 0.55, 0.08), -0.36, 0.275, 0.36),
          prepGeo(new THREE.BoxGeometry(0.08, 0.55, 0.08), 0.36, 0.275, 0.36),
          prepGeo(new THREE.BoxGeometry(0.86, 0.07, 0.86), 0, 0.56, 0),
          prepGeo(new THREE.CylinderGeometry(0.52, 0.54, 1.05, 10), 0, 1.12, 0),
          prepGeo(new THREE.CylinderGeometry(0.16, 0.16, 0.12, 8), 0.14, 1.7, 0),
        ],
        false
      )
    );
    const tankMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.78,
        metalness: 0.14,
      })
    );
    const tankColors = [
      new THREE.Color('#3F6E89'), // Classic Iraqi rooftop blue plastic tank
      new THREE.Color('#D4CFC4'), // Sun-bleached white poly tank
      new THREE.Color('#B5A58B'), // Dusty desert tan tank
      new THREE.Color('#8A6D57'), // Weathered rusted metal tank
    ] as const;
    const tankInst = new THREE.InstancedMesh(tankGeo, tankMat, waterTankSpots.length);
    tankInst.castShadow = false;
    tankInst.receiveShadow = false;
    for (let i = 0; i < waterTankSpots.length; i++) {
      const t = waterTankSpots[i];
      _dummy.position.set(t.x, t.y, t.z);
      _dummy.rotation.set(0, t.yaw, 0);
      _dummy.scale.setScalar(t.scale);
      _dummy.updateMatrix();
      tankInst.setMatrixAt(i, _dummy.matrix);
      tankInst.setColorAt(i, tankColors[t.cIdx]);
    }
    tankInst.instanceMatrix.needsUpdate = true;
    if (tankInst.instanceColor) tankInst.instanceColor.needsUpdate = true;
    tankInst.computeBoundingSphere();
    root.add(tankInst);
  }

  // Rooftop AC Units
  if (acUnitSpots.length > 0) {
    const acGeo = trackGeo(
      mergeGeometries(
        [
          prepGeo(new THREE.BoxGeometry(0.92, 0.68, 0.42), 0, 0.34, 0),
          prepGeo(new THREE.CylinderGeometry(0.22, 0.22, 0.05, 10), -0.14, 0.34, 0.21, Math.PI / 2, 0, 0),
        ],
        false
      )
    );
    const acMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: '#BEB9AE',
        roughness: 0.72,
        metalness: 0.28,
      })
    );
    const acInst = new THREE.InstancedMesh(acGeo, acMat, acUnitSpots.length);
    acInst.castShadow = false;
    acInst.receiveShadow = false;
    for (let i = 0; i < acUnitSpots.length; i++) {
      const a = acUnitSpots[i];
      _dummy.position.set(a.x, a.y, a.z);
      _dummy.rotation.set(0, a.yaw, 0);
      _dummy.scale.setScalar(1);
      _dummy.updateMatrix();
      acInst.setMatrixAt(i, _dummy.matrix);
    }
    acInst.instanceMatrix.needsUpdate = true;
    acInst.computeBoundingSphere();
    root.add(acInst);
  }

  // Rooftop Satellite Dishes
  if (satDishSpots.length > 0) {
    const dishGeo = trackGeo(
      mergeGeometries(
        [
          prepGeo(new THREE.CylinderGeometry(0.035, 0.045, 0.65, 6), 0, 0.325, 0),
          prepGeo(new THREE.CylinderGeometry(0.42, 0.08, 0.16, 10), 0, 0.72, 0.08, Math.PI * 0.32, 0, 0),
          prepGeo(new THREE.CylinderGeometry(0.02, 0.02, 0.44, 5), 0, 0.82, 0.26, Math.PI * 0.18, 0, 0),
        ],
        false
      )
    );
    const dishMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: '#C7C3BA',
        roughness: 0.68,
        metalness: 0.22,
      })
    );
    const dishInst = new THREE.InstancedMesh(dishGeo, dishMat, satDishSpots.length);
    dishInst.castShadow = false;
    dishInst.receiveShadow = false;
    for (let i = 0; i < satDishSpots.length; i++) {
      const d = satDishSpots[i];
      _dummy.position.set(d.x, d.y, d.z);
      _dummy.rotation.set(0, d.yaw, 0);
      _dummy.scale.setScalar(1);
      _dummy.updateMatrix();
      dishInst.setMatrixAt(i, _dummy.matrix);
    }
    dishInst.instanceMatrix.needsUpdate = true;
    dishInst.computeBoundingSphere();
    root.add(dishInst);
  }

  // Wind-Blown Sand Drifts nestled against compound perimeter walls
  const driftSpots: Array<{ x: number; z: number; sx: number; sy: number; sz: number; yaw: number }> = [];
  for (let i = 0; i < allPlacedCompounds.length && driftSpots.length < 130; i++) {
    const c = allPlacedCompounds[i];
    const sideAng = (i % 4) * (Math.PI * 0.5) + c.rotY;
    const dist = COMPOUND_HALF + 0.35;
    const dx = c.x + Math.cos(sideAng) * dist + (rand() - 0.5) * 4.5;
    const dz = c.z + Math.sin(sideAng) * dist + (rand() - 0.5) * 4.5;
    if (Math.abs(dz) < RIVER_HALF_WIDTH + 3) continue;
    driftSpots.push({
      x: dx,
      z: dz,
      sx: 2.2 + rand() * 2.4,
      sy: 0.22 + rand() * 0.22,
      sz: 1.0 + rand() * 0.9,
      yaw: sideAng + Math.PI * 0.5 + (rand() - 0.5) * 0.35,
    });
  }
  if (driftSpots.length > 0) {
    const driftGeo = trackGeo(new THREE.SphereGeometry(1, 8, 5, 0, Math.PI * 2, 0, Math.PI * 0.5));
    const driftMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: '#C8B38E',
        roughness: 0.96,
        metalness: 0.01,
      })
    );
    const driftInst = new THREE.InstancedMesh(driftGeo, driftMat, driftSpots.length);
    driftInst.castShadow = false;
    driftInst.receiveShadow = false;
    for (let i = 0; i < driftSpots.length; i++) {
      const dr = driftSpots[i];
      const gy = groundHeightAt(dr.x, dr.z);
      _dummy.position.set(dr.x, gy - 0.04, dr.z);
      _dummy.rotation.set(0, dr.yaw, 0);
      _dummy.scale.set(dr.sx, dr.sy, dr.sz);
      _dummy.updateMatrix();
      driftInst.setMatrixAt(i, _dummy.matrix);
    }
    driftInst.instanceMatrix.needsUpdate = true;
    driftInst.computeBoundingSphere();
    root.add(driftInst);
  }

  // Overhead Sagging Electrical Power Lines along main avenue streetlamp poles
  const wireVerts: number[] = [];
  const connectWirePair = (
    ax: number,
    az: number,
    bx: number,
    bz: number,
    yBase: number,
    sag: number
  ) => {
    const segs = 6;
    for (let s = 0; s < segs; s++) {
      const t0 = s / segs;
      const t1 = (s + 1) / segs;
      const sag0 = 4 * sag * t0 * (1 - t0);
      const sag1 = 4 * sag * t1 * (1 - t1);
      wireVerts.push(
        ax + (bx - ax) * t0,
        yBase - sag0,
        az + (bz - az) * t0,
        ax + (bx - ax) * t1,
        yBase - sag1,
        az + (bz - az) * t1
      );
    }
  };
  const eastLamps = lampPositions.filter((l) => l.x > 0).sort((a, b) => a.z - b.z);
  const westLamps = lampPositions.filter((l) => l.x < 0).sort((a, b) => a.z - b.z);
  for (const lane of [eastLamps, westLamps]) {
    for (let i = 0; i < lane.length - 1; i++) {
      const a = lane[i];
      const b = lane[i + 1];
      if (Math.abs(a.z - b.z) > 76) continue;
      if (a.z * b.z < 0) continue; // skip across river bridge gap
      const yA = groundHeightAt(a.x, a.z) + 5.65;
      connectWirePair(a.x, a.z, b.x, b.z, yA, 1.05);
      connectWirePair(a.x, a.z, b.x, b.z, yA - 0.35, 1.25);
    }
  }
  if (wireVerts.length > 0) {
    const wireGeo = trackGeo(new THREE.BufferGeometry());
    wireGeo.setAttribute('position', new THREE.Float32BufferAttribute(wireVerts, 3));
    const wireMat = trackMat(
      new THREE.LineBasicMaterial({
        color: 0x262626,
        transparent: true,
        opacity: 0.72,
      })
    );
    const wires = new THREE.LineSegments(wireGeo, wireMat);
    wires.frustumCulled = false;
    root.add(wires);
  }

  // Drifting Low-Altitude Desert Dust Motes (wraps seamlessly around active camera, zero per-frame allocations)
  const DUST_COUNT = 220;
  const DUST_SPAN_XZ = 76;
  const DUST_HEIGHT = 11.5;
  const dustPositions = new Float32Array(DUST_COUNT * 3);
  const dustSpeeds = new Float32Array(DUST_COUNT);
  for (let i = 0; i < DUST_COUNT; i++) {
    dustPositions[i * 3] = (rand() - 0.5) * DUST_SPAN_XZ;
    dustPositions[i * 3 + 1] = 0.4 + rand() * DUST_HEIGHT;
    dustPositions[i * 3 + 2] = (rand() - 0.5) * DUST_SPAN_XZ;
    dustSpeeds[i] = 1.6 + rand() * 2.8;
  }
  const dustGeo = trackGeo(new THREE.BufferGeometry());
  const dustPosAttr = new THREE.BufferAttribute(dustPositions, 3);
  dustGeo.setAttribute('position', dustPosAttr);

  let dustTex: THREE.CanvasTexture | null = null;
  if (typeof document !== 'undefined') {
    const dc = document.createElement('canvas');
    dc.width = 32;
    dc.height = 32;
    const dctx = dc.getContext('2d');
    if (dctx) {
      const grad = dctx.createRadialGradient(16, 16, 1, 16, 16, 15);
      grad.addColorStop(0, 'rgba(232, 210, 174, 0.55)');
      grad.addColorStop(0.5, 'rgba(218, 192, 150, 0.25)');
      grad.addColorStop(1, 'rgba(218, 192, 150, 0.0)');
      dctx.fillStyle = grad;
      dctx.fillRect(0, 0, 32, 32);
    }
    dustTex = new THREE.CanvasTexture(dc);
    dustTex.colorSpace = THREE.SRGBColorSpace;
  }
  const dustMat = trackMat(
    new THREE.PointsMaterial({
      color: 0xe6d2b0,
      map: dustTex,
      size: 1.05,
      transparent: true,
      opacity: 0.13,
      depthWrite: false,
      sizeAttenuation: true,
    })
  );
  const dustPoints = new THREE.Points(dustGeo, dustMat);
  dustPoints.frustumCulled = false;
  root.add(dustPoints);
  let lastDustElapsed = 0;

  // =========================================================================
  // 9. SQUAD-STYLE HOSTED PALMS & DESERT/URBAN TREES
  //    Loads real palm_tree_realistic.glb + tree_low_poly_lowpoly.glb from hosting
  //    (3 InstancedMesh draw calls total, zero shadows cast, GPU wind sway).
  //    Lightweight procedural palms act as an instant fallback and hide once
  //    the hosted palm GLB finishes loading.
  // =========================================================================
  const foliageLayout = generateSquadFoliageLayout();
  for (let i = 0; i < foliageLayout.placements.length; i++) {
    const fp = foliageLayout.placements[i];
    circleColliders.push({ cx: fp.x, cz: fp.z, radius: fp.trunkRadius });
  }

  const palmSpots = foliageLayout.palms;
  const proceduralPalmsGroup = new THREE.Group();
  proceduralPalmsGroup.name = 'FallbackProceduralPalms';
  root.add(proceduralPalmsGroup);

  const hostedFoliage = createHostedFoliageSystem(foliageLayout, {
    onPalmsLoaded: () => {
      proceduralPalmsGroup.visible = false;
    },
  });
  root.add(hostedFoliage.root);

  const palmWindUniforms = {
    uPalmTime: { value: 0 },
    uPalmWind: { value: 0.45 },
  };

  if (palmSpots.length > 0) {
    // Segmented slightly curved ringed palm trunk (fallback while GLB streams)
    const trunkParts: THREE.BufferGeometry[] = [];
    const trunkSegs = 6;
    const totalH = 8.4;
    for (let s = 0; s < trunkSegs; s++) {
      const t0 = s / trunkSegs;
      const segH = totalH / trunkSegs + 0.14;
      const rBot = 0.34 - t0 * 0.11;
      const rTop = 0.32 - (t0 + 1 / trunkSegs) * 0.11;
      const curveX = Math.sin(t0 * Math.PI * 0.65) * 0.48;
      trunkParts.push(
        prepGeo(new THREE.CylinderGeometry(rTop, rBot, segH, 7), curveX, t0 * totalH + segH * 0.45, 0, 0, 0, -0.06 * (1 - t0))
      );
    }
    const trunkGeo = trackGeo(mergeGeometries(trunkParts, false));
    for (let i = 0; i < trunkParts.length; i++) trunkParts[i].dispose();

    const trunkMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: '#6E5D4B',
        roughness: 0.94,
        metalness: 0.02,
      })
    );
    const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, palmSpots.length);
    trunkInst.castShadow = false;
    trunkInst.receiveShadow = false;

    const frondParts: THREE.BufferGeometry[] = [];
    const tipX = Math.sin(Math.PI * 0.65) * 0.48;
    const crownY = totalH - 0.1;
    const frondConfigs = [
      { count: 7, pitch: 0.42, len: 3.1, width: 0.72, yOff: 0.15 },
      { count: 7, pitch: 0.88, len: 3.4, width: 0.82, yOff: -0.05 },
      { count: 5, pitch: 1.28, len: 2.5, width: 0.64, yOff: -0.3 },
    ];
    for (const cfg of frondConfigs) {
      for (let f = 0; f < cfg.count; f++) {
        const yaw = (f / cfg.count) * Math.PI * 2 + cfg.pitch * 0.7;
        const seg1 = new THREE.BoxGeometry(cfg.width, 0.06, cfg.len * 0.55);
        seg1.translate(0, 0, cfg.len * 0.27);
        seg1.rotateX(cfg.pitch - 0.35);
        seg1.rotateY(yaw);
        frondParts.push(prepGeo(seg1, tipX, crownY + cfg.yOff, 0));

        const seg2 = new THREE.BoxGeometry(cfg.width * 0.72, 0.05, cfg.len * 0.55);
        seg2.translate(0, -0.25, cfg.len * 0.72);
        seg2.rotateX(cfg.pitch + 0.32);
        seg2.rotateY(yaw);
        frondParts.push(prepGeo(seg2, tipX, crownY + cfg.yOff + 0.12, 0));
      }
    }
    const frondGeo = trackGeo(mergeGeometries(frondParts, false));
    for (let i = 0; i < frondParts.length; i++) frondParts[i].dispose();

    const frondMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: '#ffffff',
        roughness: 0.86,
        metalness: 0.02,
      })
    );
    frondMat.customProgramCacheKey = () => 'palm-frond-sway-v1';
    frondMat.onBeforeCompile = (shader) => {
      shader.uniforms.uPalmTime = palmWindUniforms.uPalmTime;
      shader.uniforms.uPalmWind = palmWindUniforms.uPalmWind;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>\nuniform float uPalmTime;\nuniform float uPalmWind;`
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
float palmSwayFactor = clamp((position.y - 6.8) * 0.45, 0.0, 1.0);
float palmPhase = uPalmTime * 1.45 + position.x * 0.35 + position.z * 0.35;
#ifdef USE_INSTANCING
  palmPhase += instanceMatrix[3][0] * 0.17 + instanceMatrix[3][2] * 0.13;
#endif
transformed.x += sin(palmPhase) * 0.18 * uPalmWind * palmSwayFactor;
transformed.z += cos(palmPhase * 0.83) * 0.11 * uPalmWind * palmSwayFactor;`
        );
    };
    const frondInst = new THREE.InstancedMesh(frondGeo, frondMat, palmSpots.length);
    frondInst.castShadow = false;
    frondInst.receiveShadow = false;
    const frondColors = [
      new THREE.Color('#5C6344'),
      new THREE.Color('#656C4C'),
      new THREE.Color('#51583C'),
      new THREE.Color('#5A6143'),
    ] as const;

    for (let i = 0; i < palmSpots.length; i++) {
      const p = palmSpots[i];
      _dummy.position.set(p.x, p.y - 0.18, p.z);
      _dummy.rotation.set(p.leanX, p.yaw, p.leanZ);
      _dummy.scale.setScalar(p.heightM / 8.8);
      _dummy.updateMatrix();
      trunkInst.setMatrixAt(i, _dummy.matrix);
      frondInst.setMatrixAt(i, _dummy.matrix);
      frondInst.setColorAt(i, frondColors[p.tintIndex % frondColors.length]);
    }
    trunkInst.instanceMatrix.needsUpdate = true;
    frondInst.instanceMatrix.needsUpdate = true;
    if (frondInst.instanceColor) frondInst.instanceColor.needsUpdate = true;
    trunkInst.computeBoundingSphere();
    frondInst.computeBoundingSphere();
    proceduralPalmsGroup.add(trunkInst, frondInst);
  }

  // =========================================================================
  // 10. DISTANT BATTLEFIELD SMOKE PLUMES (Atmospheric Squad horizon landmarks)
  // =========================================================================
  const plumeAnchors: ReadonlyArray<{ x: number; z: number; hScale: number; radius: number }> = [
    { x: CITY_CENTER_X - 138, z: -175, hScale: 1.15, radius: 1.0 },
    { x: CITY_CENTER_X + 148, z: -138, hScale: 1.0, radius: 0.9 },
    { x: CITY_CENTER_X - 152, z: 138, hScale: 1.25, radius: 1.1 },
    { x: CITY_CENTER_X + 138, z: 172, hScale: 0.95, radius: 0.85 },
    { x: CITY_CENTER_X + 128, z: -215, hScale: 1.1, radius: 0.95 },
  ];
  const PUFFS_PER_PLUME = 16;
  const TOTAL_PLUME_PUFFS = plumeAnchors.length * PUFFS_PER_PLUME;
  const plumePositions = new Float32Array(TOTAL_PLUME_PUFFS * 3);
  const plumePhases = new Float32Array(TOTAL_PLUME_PUFFS);
  for (let i = 0; i < TOTAL_PLUME_PUFFS; i++) {
    plumePhases[i] = (i % PUFFS_PER_PLUME) / PUFFS_PER_PLUME;
  }
  const plumeGeo = trackGeo(new THREE.BufferGeometry());
  const plumePosAttr = new THREE.BufferAttribute(plumePositions, 3);
  plumeGeo.setAttribute('position', plumePosAttr);

  let plumeTex: THREE.CanvasTexture | null = null;
  if (typeof document !== 'undefined') {
    const sc = document.createElement('canvas');
    sc.width = 64;
    sc.height = 64;
    const sctx = sc.getContext('2d');
    if (sctx) {
      const grad = sctx.createRadialGradient(32, 32, 4, 32, 32, 31);
      grad.addColorStop(0, 'rgba(163, 155, 142, 0.72)');
      grad.addColorStop(0.45, 'rgba(163, 155, 142, 0.42)');
      grad.addColorStop(0.78, 'rgba(163, 155, 142, 0.16)');
      grad.addColorStop(1, 'rgba(163, 155, 142, 0.0)');
      sctx.fillStyle = grad;
      sctx.fillRect(0, 0, 64, 64);
    }
    plumeTex = new THREE.CanvasTexture(sc);
    plumeTex.colorSpace = THREE.SRGBColorSpace;
  }
  const plumeMat = trackMat(
    new THREE.PointsMaterial({
      color: 0xa39b8e,
      map: plumeTex,
      size: 22,
      transparent: true,
      opacity: 0.44,
      depthWrite: false,
      sizeAttenuation: true,
    })
  );
  const plumePoints = new THREE.Points(plumeGeo, plumeMat);
  plumePoints.frustumCulled = false;
  root.add(plumePoints);

  // =========================================================================
  // 11. ALLEY STREET COVER & DEBRIS (Wooden crates, burnt tires, cinderblock piles)
  // =========================================================================
  const crateSpots: Array<{ x: number; z: number; yaw: number; scale: number }> = [];
  const tireSpots: Array<{ x: number; z: number; yaw: number }> = [];
  const blockSpots: Array<{ x: number; z: number; yaw: number; scale: number }> = [];

  for (let i = 0; i < allPlacedCompounds.length; i++) {
    const c = allPlacedCompounds[i];
    const sideAng = (i % 4) * (Math.PI * 0.5) + c.rotY;
    const baseDist = COMPOUND_HALF + 1.35;
    const sx = c.x + Math.cos(sideAng) * baseDist + (rand() - 0.5) * 3.8;
    const sz = c.z + Math.sin(sideAng) * baseDist + (rand() - 0.5) * 3.8;
    if (Math.abs(sx) < MAIN_ROAD_HALF_WIDTH + 2.8) continue;
    if (Math.abs(sz) < RIVER_HALF_WIDTH + 4.5) continue;
    if (isInsideCentralAirfield(sx, sz, 2)) continue;

    if (i % 3 === 0 && crateSpots.length < 75) {
      crateSpots.push({ x: sx, z: sz, yaw: c.rotY + (rand() - 0.5) * 0.3, scale: 0.9 + rand() * 0.25 });
    } else if (i % 3 === 1 && tireSpots.length < 70) {
      tireSpots.push({ x: sx, z: sz, yaw: rand() * Math.PI * 2 });
    } else if (blockSpots.length < 80) {
      blockSpots.push({ x: sx, z: sz, yaw: rand() * Math.PI * 2, scale: 0.85 + rand() * 0.35 });
    }
  }

  if (crateSpots.length > 0) {
    const crateGeo = trackGeo(
      mergeGeometries(
        [
          prepGeo(new THREE.BoxGeometry(1.15, 0.92, 0.95), 0, 0.46, 0),
          prepGeo(new THREE.BoxGeometry(0.76, 0.64, 0.72), 0.14, 1.24, -0.08, 0, 0.38, 0),
        ],
        false
      )
    );
    const crateMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: '#8D7352',
        roughness: 0.91,
        metalness: 0.04,
      })
    );
    const crateInst = new THREE.InstancedMesh(crateGeo, crateMat, crateSpots.length);
    crateInst.castShadow = false;
    crateInst.receiveShadow = false;
    for (let i = 0; i < crateSpots.length; i++) {
      const cr = crateSpots[i];
      const gy = groundHeightAt(cr.x, cr.z);
      _dummy.position.set(cr.x, gy - 0.02, cr.z);
      _dummy.rotation.set(0, cr.yaw, 0);
      _dummy.scale.setScalar(cr.scale);
      _dummy.updateMatrix();
      crateInst.setMatrixAt(i, _dummy.matrix);
      registerBoxOBB(
        boxColliders,
        bulletBoxes,
        cr.x,
        gy + 0.55 * cr.scale,
        cr.z,
        1.15 * cr.scale,
        1.1 * cr.scale,
        0.95 * cr.scale,
        cr.yaw,
        false
      );
    }
    crateInst.instanceMatrix.needsUpdate = true;
    crateInst.computeBoundingSphere();
    root.add(crateInst);
    shootableTargets.push(crateInst);
  }

  if (tireSpots.length > 0) {
    const tireGeo = trackGeo(
      mergeGeometries(
        [
          prepGeo(new THREE.TorusGeometry(0.36, 0.14, 6, 12), 0, 0.14, 0, Math.PI / 2, 0, 0),
          prepGeo(new THREE.TorusGeometry(0.36, 0.14, 6, 12), 0.06, 0.4, -0.04, Math.PI / 2 + 0.05, 0, 0.04),
          prepGeo(new THREE.TorusGeometry(0.36, 0.14, 6, 12), -0.35, 0.36, 0.25, 0.25, 0.4, 0.1),
        ],
        false
      )
    );
    const tireMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: '#2A2927',
        roughness: 0.94,
        metalness: 0.04,
      })
    );
    const tireInst = new THREE.InstancedMesh(tireGeo, tireMat, tireSpots.length);
    tireInst.castShadow = false;
    tireInst.receiveShadow = false;
    for (let i = 0; i < tireSpots.length; i++) {
      const tr = tireSpots[i];
      const gy = groundHeightAt(tr.x, tr.z);
      _dummy.position.set(tr.x, gy - 0.02, tr.z);
      _dummy.rotation.set(0, tr.yaw, 0);
      _dummy.scale.setScalar(1);
      _dummy.updateMatrix();
      tireInst.setMatrixAt(i, _dummy.matrix);
    }
    tireInst.instanceMatrix.needsUpdate = true;
    tireInst.computeBoundingSphere();
    root.add(tireInst);
  }

  if (blockSpots.length > 0) {
    const blockGeo = trackGeo(
      mergeGeometries(
        [
          prepGeo(new THREE.BoxGeometry(0.42, 0.22, 0.24), -0.18, 0.11, 0, 0, 0.22, 0),
          prepGeo(new THREE.BoxGeometry(0.42, 0.22, 0.24), 0.26, 0.11, 0.12, 0, -0.45, 0),
          prepGeo(new THREE.BoxGeometry(0.42, 0.22, 0.24), 0.04, 0.33, 0.04, 0.14, 0.6, 0.08),
          prepGeo(new THREE.BoxGeometry(0.32, 0.18, 0.28), -0.32, 0.09, 0.28, 0.2, 0.85, 0.18),
        ],
        false
      )
    );
    const blockMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: '#9A9387',
        roughness: 0.95,
        metalness: 0.02,
      })
    );
    const blockInst = new THREE.InstancedMesh(blockGeo, blockMat, blockSpots.length);
    blockInst.castShadow = false;
    blockInst.receiveShadow = false;
    for (let i = 0; i < blockSpots.length; i++) {
      const bl = blockSpots[i];
      const gy = groundHeightAt(bl.x, bl.z);
      _dummy.position.set(bl.x, gy - 0.02, bl.z);
      _dummy.rotation.set(0, bl.yaw, 0);
      _dummy.scale.setScalar(bl.scale);
      _dummy.updateMatrix();
      blockInst.setMatrixAt(i, _dummy.matrix);
    }
    blockInst.instanceMatrix.needsUpdate = true;
    blockInst.computeBoundingSphere();
    root.add(blockInst);
  }

  cameraBoxes.push(...bulletBoxes);

  const sectorTargets: CitySectorTarget[] = [
    { name: 'الجسر الرئيسي (مركز المدينة)', x: 0, z: 0 },
    { name: 'الجامع الكبير (الضفة الشمالية)', x: -45, z: 85 },
    { name: 'برج المياه (الضفة الجنوبية)', x: 45, z: -85 },
    { name: 'القطاع الشمالي الغربي', x: -68, z: 63.5 },
    { name: 'القطاع الجنوبي الشرقي', x: 68, z: -63.5 },
  ];

  const update = (
    elapsed: number,
    windStrength: number,
    delta?: number,
    cameraX?: number,
    cameraZ?: number
  ) => {
    waterUniforms.uWaterTime.value = elapsed;
    palmWindUniforms.uPalmTime.value = elapsed;
    palmWindUniforms.uPalmWind.value = 0.55 + Math.max(0, windStrength) * 0.75;
    hostedFoliage.update(elapsed, windStrength);

    // Advance drifting desert dust motes around the camera without allocations
    const dt =
      delta !== undefined
        ? Math.min(0.1, Math.max(0, delta))
        : Math.min(0.1, Math.max(0, elapsed - lastDustElapsed));
    lastDustElapsed = elapsed;
    const windMul = 0.65 + Math.max(0, windStrength) * 0.85;
    const camX = cameraX ?? 0;
    const camZ = cameraZ ?? 0;
    const halfSpan = DUST_SPAN_XZ * 0.5;
    for (let i = 0; i < DUST_COUNT; i++) {
      const idx = i * 3;
      let px = dustPositions[idx] + dustSpeeds[i] * windMul * dt;
      let py = dustPositions[idx + 1] + Math.sin(elapsed * 0.9 + i * 1.7) * 0.14 * dt;
      let pz = dustPositions[idx + 2] + dustSpeeds[i] * 0.35 * windMul * dt;

      // Wrap seamlessly into the active camera box
      while (px - camX > halfSpan) px -= DUST_SPAN_XZ;
      while (px - camX < -halfSpan) px += DUST_SPAN_XZ;
      while (pz - camZ > halfSpan) pz -= DUST_SPAN_XZ;
      while (pz - camZ < -halfSpan) pz += DUST_SPAN_XZ;
      if (py < 0.35) py = DUST_HEIGHT;
      else if (py > DUST_HEIGHT) py = 0.4;

      dustPositions[idx] = px;
      dustPositions[idx + 1] = py;
      dustPositions[idx + 2] = pz;
    }
    dustPosAttr.needsUpdate = true;

    // Animate distant battlefield smoke plumes rising & drifting gently downwind
    for (let p = 0; p < plumeAnchors.length; p++) {
      const anc = plumeAnchors[p];
      for (let k = 0; k < PUFFS_PER_PLUME; k++) {
        const gi = p * PUFFS_PER_PLUME + k;
        const lifeT = (plumePhases[gi] + elapsed * 0.055) % 1;
        const riseY = 2.5 + lifeT * 46 * anc.hScale;
        const drift = lifeT * lifeT * 22 * windMul;
        const sway = Math.sin(elapsed * 0.6 + gi * 1.3) * (1.2 + lifeT * 4.5) * anc.radius;
        plumePositions[gi * 3] = anc.x + drift + sway;
        plumePositions[gi * 3 + 1] = riseY;
        plumePositions[gi * 3 + 2] = anc.z + drift * 0.38 + Math.cos(elapsed * 0.5 + gi) * 2.2;
      }
    }
    plumePosAttr.needsUpdate = true;
  };

  const dispose = () => {
    hostedFoliage.dispose();
    geos.forEach((g) => g.dispose());
    mats.forEach((m) => m.dispose());
    if (dustTex) dustTex.dispose();
    if (plumeTex) plumeTex.dispose();
  };

  void ALLEY_WIDTH;
  void COMPOUND_HALF;
  void COMPOUND_SIZE;
  void MAIN_ROAD_SHOULDER_WIDTH;
  void RIVER_HALF_WIDTH;
  void BRIDGE_PEAK_Y;
  void placedCompoundBoxes;

  return {
    root,
    boxColliders,
    circleColliders,
    bulletBoxes,
    cameraBoxes,
    walkables,
    shootableTargets,
    sectorTargets,
    update,
    dispose,
  };
}
