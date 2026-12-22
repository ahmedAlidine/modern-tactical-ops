import { CapturePointId, SpawnPointId, TeamId } from '../types/controls';

// Exact 1:1 mirror of the West-to-East Master Blueprint (image_cd0b472a_bf2294cb.jpg):
// Left (-X): External Airfield & 250m×250m Regular Forces Camp
// Center: Curved Highway, Palm Roundabout, & Tilted Grand City ("المدينة الكبيرة")
// Right (+X): East Y-Split Highway & Fortified Rebel Camp ("معسكر المتمردين")
export const TACTICAL_WORLD_MIN_X = -580;
export const TACTICAL_WORLD_MAX_X = 1280;
export const TACTICAL_WORLD_WIDTH = TACTICAL_WORLD_MAX_X - TACTICAL_WORLD_MIN_X; // 1860m
export const TACTICAL_WORLD_MIN_Z = -580;
export const TACTICAL_WORLD_MAX_Z = 580;
export const TACTICAL_WORLD_HEIGHT = TACTICAL_WORLD_MAX_Z - TACTICAL_WORLD_MIN_Z; // 1160m

export const TACTICAL_WORLD_HALF_EXTENT = 580;
export const TACTICAL_WORLD_SPAN = TACTICAL_WORLD_WIDTH;

export function toTacticalSvgX(worldX: number): number {
  return worldX - TACTICAL_WORLD_MIN_X;
}

export function toTacticalSvgZ(worldZ: number): number {
  return worldZ - TACTICAL_WORLD_MIN_Z;
}

// Left (-X, West): Unified 450m × 320m Regular Army Base (image_e4381605_7e16860e.jpg)
export const TACTICAL_AIRFIELD = {
  fenceMinX: -525,
  fenceMaxX: -75,
  fenceMinZ: -160,
  fenceMaxZ: 160,
  runwayCenterX: -470,
  runwayHalfWidth: 15,
  runwayHalfLength: 136,
  connectorZ: [-96, 0, 96] as const,
  apronMinX: -418,
  apronMaxX: -158,
  apronMinZ: -98,
  apronMaxZ: 100,
  hangars: [
    { cx: -296, cz: -128, w: 35, d: 22 },
    { cx: -196, cz: -128, w: 35, d: 22 },
  ] as const,
} as const;

export const TACTICAL_REGULAR_CAMP = {
  minX: -525,
  maxX: -75,
  minZ: -160,
  maxZ: 160,
  nsRoadX: -152,
  nsRoadWidth: 12,
  ewRoadZ: 0,
  ewRoadWidth: 16,
  atcComplex: { cx: -384, cz: -128, w: 44, d: 32 },
  eastWarehouse: { cx: -126, cz: -62, w: 22, d: 34 },
  humveePool: { cx: -124, cz: 49, w: 32, d: 64 },
  blackhawkPads: [
    { x: -296, z: -70, r: 13 },
    { x: -296, z: -32, r: 13 },
  ],
  ospreyPads: [
    { x: -206, z: -70, r: 15 },
    { x: -206, z: -30, r: 15 },
  ],
  apronBays: [
    { cx: -380, cz: -52, w: 66, d: 78 },
    { cx: -296, cz: -52, w: 72, d: 78 },
    { cx: -206, cz: -52, w: 80, d: 78 },
    { cx: -380, cz: 53, w: 66, d: 82 },
    { cx: -296, cz: 53, w: 72, d: 82 },
    { cx: -206, cz: 53, w: 80, d: 82 },
  ],
  barracksTents: [
    { cx: -376, cz: 134, w: 34, d: 18 },
    { cx: -316, cz: 134, w: 34, d: 18 },
    { cx: -256, cz: 134, w: 34, d: 18 },
  ],
  southOps: { cx: -192, cz: 134, w: 18, d: 16 },
  fuelDepot: { cx: -134, cz: 136, w: 44, d: 18 },
  ammoBunker: { cx: -94, cz: 144, w: 16, d: 11 },
} as const;

// Curved Desert Highway ("طريق المدينة الكبيرة") & Entry Roundabout
export const TACTICAL_ROUNDABOUT = {
  x: 74,
  z: 14,
  innerRadius: 9.5,
  outerRadius: 20.5,
  highwayWidth: 13.0,
} as const;

export function getTacticalCurvedRoadZ(x: number): number {
  const startX = TACTICAL_REGULAR_CAMP.maxX;
  const endX = TACTICAL_ROUNDABOUT.x - (TACTICAL_ROUNDABOUT.outerRadius - 1.5);
  const t = Math.max(0, Math.min(1, (x - startX) / Math.max(1, endX - startX)));
  const s = t * t * (3 - 2 * t);
  const arch = Math.sin(t * Math.PI) * 28.0;
  return s * TACTICAL_ROUNDABOUT.z + arch;
}

// Center: Tilted Grand City ("المدينة الكبيرة") matching grandCity.ts
export const TACTICAL_GRAND_CITY = {
  centerX: 500,
  centerZ: 0,
  tiltRad: 0.44,
  tiltSvgDeg: -(0.44 * 180) / Math.PI, // SVG rotate() has opposite sign to Three.js rotation.y
  avU: [-285, -185, -88, 0, 96, 192, 285] as const,
  avV: [-265, -172, -80, 14, 108, 200, 272] as const,
  parks: [
    { u: -40, v: -126, w: 80, d: 78, fountain: true },
    { u: 48, v: 154, w: 80, d: 78, fountain: true },
    { u: 144, v: -126, w: 78, d: 78, fountain: false },
    { u: -136, v: 154, w: 76, d: 78, fountain: false },
  ],
  civicLandmark: { u: 48, v: -126, w: 58, d: 44 },
  waterTower: { u: 290, v: -215, r: 6.5 },
  warehouses: [
    { u: 245, v: -125, w: 48, d: 24 },
    { u: 245, v: -36, w: 52, d: 26 },
    { u: 245, v: 64, w: 48, d: 26 },
    { u: 245, v: 154, w: 48, d: 24 },
  ],
  centralPlazaRadius: 30,
  // Outer sweeping diagonal highways (city-relative coordinates around 500, 0)
  outerHighways: [
    [[-285, -240], [-360, -340], [-450, -470]],
    [[145, 225], [220, 345], [295, 470]],
    [[110, -140], [260, -240], [420, -355], [560, -455]],
    [[260, 0], [360, 0], [460, 0]],
  ] as ReadonlyArray<ReadonlyArray<[number, number]>>,
  dirtLoops: [
    [[-348, 12], [-290, 125], [-265, 235], [-295, 370]],
    [[-160, 290], [40, 315], [265, 265], [405, 160], [500, 95]],
    [[375, -255], [435, -135], [480, -35]],
  ] as ReadonlyArray<ReadonlyArray<[number, number]>>,
} as const;

// Right (+X, East): Fortified Rebel Camp ("معسكر المتمردين")
export const TACTICAL_REBEL_CAMP = {
  minX: 1040,
  maxX: 1220,
  minZ: -85,
  maxZ: 85,
  cx: 1130,
  cz: 0,
  chamfer: 14,
  warehouse: { cx: 1178, cz: 0, w: 26, d: 36 },
  compounds: [
    { cx: 1078, cz: -50, w: 14, d: 10 },
    { cx: 1112, cz: -55, w: 12, d: 12 },
    { cx: 1146, cz: -53, w: 14, d: 10 },
    { cx: 1182, cz: -52, w: 15, d: 11 },
    { cx: 1066, cz: -24, w: 9, d: 8 },
    { cx: 1066, cz: 24, w: 9, d: 8 },
    { cx: 1080, cz: 52, w: 14, d: 11 },
    { cx: 1105, cz: 46, w: 10, d: 9 },
    { cx: 1156, cz: 46, w: 12, d: 9 },
    { cx: 1186, cz: 52, w: 14, d: 11 },
  ],
} as const;

export interface TacticalMapNode {
  id: SpawnPointId;
  code: string;
  labelAr: string;
  shortLabelAr: string;
  kind: 'blue_base' | 'red_base' | 'capture';
  captureId?: CapturePointId;
  x: number;
  z: number;
  yaw: number;
}

// Obstacle-free West-to-East tactical nodes matching the 3D scene 1:1
export const TACTICAL_MAP_NODES: Record<SpawnPointId, TacticalMapNode> = {
  blue_base: {
    id: 'blue_base',
    code: 'HQ',
    labelAr: 'معسكر القوات النظامية (غرب)',
    shortLabelAr: 'معسكر النظام',
    kind: 'blue_base',
    x: -165,
    z: 0,
    yaw: -Math.PI / 2,
  },
  red_base: {
    id: 'red_base',
    code: 'OP',
    labelAr: 'معسكر المتمردين (شرق)',
    shortLabelAr: 'معسكر المتمردين',
    kind: 'red_base',
    x: 1100,
    z: 0,
    yaw: Math.PI / 2,
  },
  A: {
    id: 'A',
    code: 'A',
    labelAr: 'النقطة A (بوابة المدينة والدوار)',
    shortLabelAr: 'النقطة A',
    kind: 'capture',
    captureId: 'A',
    x: 118,
    z: 8,
    yaw: -Math.PI / 2,
  },
  B: {
    id: 'B',
    code: 'B',
    labelAr: 'النقطة B (الساحة المركزية)',
    shortLabelAr: 'النقطة B',
    kind: 'capture',
    captureId: 'B',
    x: 500,
    z: 0,
    yaw: -Math.PI / 2,
  },
  C: {
    id: 'C',
    code: 'C',
    labelAr: 'النقطة C (الحي الشرقي)',
    shortLabelAr: 'النقطة C',
    kind: 'capture',
    captureId: 'C',
    x: 836,
    z: 0,
    yaw: Math.PI / 2,
  },
};

export const CAPTURE_POINT_IDS: readonly CapturePointId[] = ['A', 'B', 'C'];

export function getTacticalNodeLabel(
  nodeId: SpawnPointId,
  myTeam: TeamId
): { labelAr: string; shortLabelAr: string } {
  if (nodeId === 'blue_base') {
    return myTeam === 'blue'
      ? { labelAr: 'معسكر القوات النظامية (فريقك)', shortLabelAr: 'معسكر النظام' }
      : { labelAr: 'معسكر القوات النظامية (الخصم)', shortLabelAr: 'معسكر النظام' };
  }
  if (nodeId === 'red_base') {
    return myTeam === 'red'
      ? { labelAr: 'معسكر المتمردين (فريقك)', shortLabelAr: 'معسكر المتمردين' }
      : { labelAr: 'معسكر المتمردين (الخصم)', shortLabelAr: 'معسكر المتمردين' };
  }
  const node = TACTICAL_MAP_NODES[nodeId];
  return {
    labelAr: node.labelAr,
    shortLabelAr: node.shortLabelAr,
  };
}

export function worldToMapPercent(
  x: number,
  z: number
): { u: number; v: number } {
  const clampedX = Math.max(TACTICAL_WORLD_MIN_X, Math.min(TACTICAL_WORLD_MAX_X, x));
  const clampedZ = Math.max(TACTICAL_WORLD_MIN_Z, Math.min(TACTICAL_WORLD_MAX_Z, z));
  return {
    u: ((clampedX - TACTICAL_WORLD_MIN_X) / TACTICAL_WORLD_WIDTH) * 100,
    v: ((clampedZ - TACTICAL_WORLD_MIN_Z) / TACTICAL_WORLD_HEIGHT) * 100,
  };
}

export function mapPercentToWorld(u: number, v: number): { x: number; z: number } {
  const cu = Math.max(0, Math.min(100, u));
  const cv = Math.max(0, Math.min(100, v));
  return {
    x: (cu / 100) * TACTICAL_WORLD_WIDTH + TACTICAL_WORLD_MIN_X,
    z: (cv / 100) * TACTICAL_WORLD_HEIGHT + TACTICAL_WORLD_MIN_Z,
  };
}

export function worldYawToMapDeg(yawRad: number): number {
  if (!Number.isFinite(yawRad)) return 0;
  return (-yawRad * 180) / Math.PI || 0;
}

export function getSpawnCoordinatesWithJitter(
  spawnId: SpawnPointId,
  rng: () => number = Math.random
): { x: number; z: number; yaw: number } {
  const node = TACTICAL_MAP_NODES[spawnId] ?? TACTICAL_MAP_NODES.blue_base;
  const angle = rng() * Math.PI * 2;
  const dist = spawnId === 'B' ? rng() * 4.5 : 1.0 + rng() * 2.5;
  const x = Math.max(
    TACTICAL_WORLD_MIN_X + 15,
    Math.min(TACTICAL_WORLD_MAX_X - 15, node.x + Math.cos(angle) * dist)
  );
  const z = Math.max(
    TACTICAL_WORLD_MIN_Z + 15,
    Math.min(TACTICAL_WORLD_MAX_Z - 15, node.z + Math.sin(angle) * dist)
  );
  return { x, z, yaw: node.yaw };
}
