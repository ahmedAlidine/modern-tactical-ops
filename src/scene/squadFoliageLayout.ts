import {
  BRIDGE_HALF_LENGTH,
  CAMP_PERIMETER_MAX_X,
  CAMP_PERIMETER_MAX_Z,
  CAMP_PERIMETER_MIN_X,
  CAMP_PERIMETER_MIN_Z,
  CITY_CENTER_X,
  CITY_GRID_HALF_SPAN_X,
  CITY_GRID_HALF_SPAN_Z,
  COMPOUND_HALF,
  EAST_RING_BRIDGE_X,
  GRID_COL_CENTERS_X,
  GRID_ROW_CENTERS_Z,
  MAIN_ROAD_HALF_WIDTH,
  RIVER_END_X,
  RIVER_HALF_WIDTH,
  RIVER_START_X,
  ROUNDABOUT_CENTER,
  ROUNDABOUT_INNER_RADIUS,
  ROUNDABOUT_OUTER_RADIUS,
  groundHeightAt,
  isInsideCentralAirfield,
  isInsideRebelCamp,
  isOnCurvedDesertRoad,
} from './terrain';

export type FoliageSpecies = 'palm' | 'tree1' | 'tree2' | 'realisticTree';

export type FoliageZone =
  | 'riverfront'
  | 'mosque_plaza'
  | 'water_tower_park'
  | 'highway_boulevard'
  | 'city_edge'
  | 'river_oasis'
  | 'desert_cluster'
  | 'base_shelterbelt';

export interface FoliagePlacement {
  species: FoliageSpecies;
  zone: FoliageZone;
  x: number;
  y: number;
  z: number;
  heightM: number;
  yaw: number;
  leanX: number;
  leanZ: number;
  trunkRadius: number;
  tintIndex: number;
}

export interface SquadFoliageLayout {
  placements: FoliagePlacement[];
  palms: FoliagePlacement[];
  tree1: FoliagePlacement[];
  tree2: FoliagePlacement[];
  realisticTrees: FoliagePlacement[];
}

export const MOSQUE_PLOT_CENTER = { x: CITY_CENTER_X - 52.5, z: 79 } as const;
export const WATER_TOWER_PLOT_CENTER = { x: CITY_CENTER_X + 52.5, z: -79 } as const;

export const CAPTURE_FLAG_CLEAR_ZONES: ReadonlyArray<{
  x: number;
  z: number;
  radius: number;
}> = [
  { x: CITY_CENTER_X - 45, z: 63.5, radius: 7.5 },
  { x: CITY_CENTER_X, z: 0, radius: 14.0 },
  { x: CITY_CENTER_X + 45, z: -63.5, radius: 7.5 },
];

const EXCLUDED_MOSQUE_KEY = `${CITY_CENTER_X - 52.5},79`;
const EXCLUDED_WATER_TOWER_KEY = `${CITY_CENTER_X + 52.5},-79`;

function createSeededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function isFoliageSpotClear(
  x: number,
  z: number,
  opts?: { allowCornicheLip?: boolean; allowLandmarkGarden?: boolean; allowRoundaboutIsland?: boolean }
): boolean {
  const absZ = Math.abs(z);

  if (x < -580 || x > 1280 || absZ > 540) return false;

  // Allow lush palm plantings strictly inside the green Roundabout center island
  const rd = Math.hypot(x - ROUNDABOUT_CENTER.x, z - ROUNDABOUT_CENTER.z);
  if (opts?.allowRoundaboutIsland && rd <= ROUNDABOUT_INNER_RADIUS - 1.2) {
    return true;
  }

  // Keep the entire external airfield, 250m×250m camp, Rebel Camp, and curved desert highway clear
  if (isInsideCentralAirfield(x, z, 10)) return false;
  if (isInsideRebelCamp(x, z, 12)) return false;
  if (isOnCurvedDesertRoad(x, z, 2.5)) return false;
  if (rd <= ROUNDABOUT_OUTER_RADIUS + 2.5) return false;

  // Keep the entire 800m×700m Grand City footprint clear (the city manages its own internal palms & park trees!)
  if (x >= CITY_CENTER_X - 404 && x <= CITY_CENTER_X + 404 && absZ <= 354) return false;

  // East City Ring Highway & bridge corridor along X = EAST_RING_BRIDGE_X (492)
  if (Math.abs(x - EAST_RING_BRIDGE_X) <= 10.5 && absZ <= 155) return false;

  // Keep East City extension buildings clear (while allowing green parks at z=±142 and x=522,z=±46)
  if (x >= 447 && x <= 478 && absZ >= 36 && absZ <= 129) return false;
  if (x >= 507 && x <= 538 && absZ >= 68 && absZ <= 120) return false;

  // River clearance strictly between RIVER_START_X and RIVER_END_X
  if (x >= RIVER_START_X - 2 && x <= RIVER_END_X + 2) {
    const riverPad = opts?.allowCornicheLip ? 0.45 : 2.6;
    if (absZ < RIVER_HALF_WIDTH + riverPad) return false;
  }

  // Bridge approaches in Big City & East City
  if (Math.abs(x - CITY_CENTER_X) < 18 && absZ < BRIDGE_HALF_LENGTH + 16) return false;
  if (Math.abs(x - EAST_RING_BRIDGE_X) < 14 && absZ < BRIDGE_HALF_LENGTH + 14) return false;

  // Big City main N-S highway along X = CITY_CENTER_X
  if (absZ <= 355 && Math.abs(x - CITY_CENTER_X) <= MAIN_ROAD_HALF_WIDTH + 3.4) return false;

  // Big City E-W cross avenues
  if (Math.abs(x - CITY_CENTER_X) <= CITY_GRID_HALF_SPAN_X + 20) {
    if (Math.abs(absZ - 29.5) <= 6.0) return false;
    if (Math.abs(absZ - 63.5) <= 4.3) return false;
    if (Math.abs(absZ - 94.5) <= 4.3) return false;
  }

  // Capture point sightlines
  for (let i = 0; i < CAPTURE_FLAG_CLEAR_ZONES.length; i++) {
    const cz = CAPTURE_FLAG_CLEAR_ZONES[i];
    if (Math.hypot(x - cz.x, z - cz.z) < cz.radius) return false;
  }

  // Mosque & Water Tower clearances
  const mosqueDist = Math.hypot(x - MOSQUE_PLOT_CENTER.x, z - MOSQUE_PLOT_CENTER.z);
  if (mosqueDist < (opts?.allowLandmarkGarden ? 11.4 : 15.0)) return false;

  const wtDist = Math.hypot(x - WATER_TOWER_PLOT_CENTER.x, z - WATER_TOWER_PLOT_CENTER.z);
  if (wtDist < (opts?.allowLandmarkGarden ? 6.8 : 9.0)) return false;

  // All 78 restored Big City compounds
  const compoundPad = COMPOUND_HALF + 2.0;
  for (let r = 0; r < GRID_ROW_CENTERS_Z.length; r++) {
    const cz = GRID_ROW_CENTERS_Z[r];
    if (Math.abs(z - cz) > compoundPad) continue;
    for (let c = 0; c < GRID_COL_CENTERS_X.length; c++) {
      const cx = GRID_COL_CENTERS_X[c];
      const key = `${cx},${cz}`;
      if (key === EXCLUDED_MOSQUE_KEY || key === EXCLUDED_WATER_TOWER_KEY) continue;
      if (Math.abs(x - cx) <= compoundPad) return false;
    }
  }

  return true;
}

export function generateSquadFoliageLayout(seed = 20260419): SquadFoliageLayout {
  const rand = createSeededRandom(seed);
  const placements: FoliagePlacement[] = [];

  const minSpacingOk = (x: number, z: number, minDist: number): boolean => {
    const minSq = minDist * minDist;
    for (let i = 0; i < placements.length; i++) {
      const p = placements[i];
      const dx = p.x - x;
      const dz = p.z - z;
      if (dx * dx + dz * dz < minSq) return false;
    }
    return true;
  };

  const tryPlace = (
    species: FoliageSpecies,
    zone: FoliageZone,
    x: number,
    z: number,
    heightM: number,
    minDist: number,
    opts?: { allowCornicheLip?: boolean; allowLandmarkGarden?: boolean; allowRoundaboutIsland?: boolean; leanMax?: number }
  ): boolean => {
    if (!isFoliageSpotClear(x, z, opts)) return false;
    if (!minSpacingOk(x, z, minDist)) return false;
    const gy = opts?.allowRoundaboutIsland ? 0.25 : groundHeightAt(x, z);
    if (gy < -0.15) return false;
    const leanMax = opts?.leanMax ?? (species === 'palm' ? 0.085 : 0.045);
    const trunkRadius =
      species === 'palm' ? Math.max(0.28, heightM * 0.024) : Math.max(0.32, heightM * 0.042);
    placements.push({
      species,
      zone,
      x: Math.round(x * 100) / 100,
      y: gy,
      z: Math.round(z * 100) / 100,
      heightM: Math.round(heightM * 100) / 100,
      yaw: rand() * Math.PI * 2,
      leanX: (rand() - 0.5) * 2 * leanMax,
      leanZ: (rand() - 0.5) * 2 * leanMax,
      trunkRadius,
      tintIndex: Math.floor(rand() * 4),
    });
    return true;
  };

  const pickTreeSpecies = (): 'tree1' | 'tree2' | 'realisticTree' => {
    const r = rand();
    if (r < 0.42) return 'realisticTree';
    if (r < 0.72) return 'tree1';
    return 'tree2';
  };

  // 1. Riverfront Palm Line through the Big City & East City Extension (X: 130..526)
  for (let px = CITY_CENTER_X - 150; px <= RIVER_END_X - 6; px += 22) {
    if (Math.abs(px - CITY_CENTER_X) < 20) continue;
    if (Math.abs(px - EAST_RING_BRIDGE_X) < 16) continue;
    for (const side of [-1, 1]) {
      if (rand() < 0.16) continue;
      const x = px + (rand() - 0.5) * 5.0;
      const z = side * (RIVER_HALF_WIDTH + 0.85 + rand() * 0.35);
      tryPlace('palm', 'riverfront', x, z, 11.4 + rand() * 4.2, 8.5, {
        allowCornicheLip: true,
        leanMax: 0.1,
      });
    }
  }

  // 2. Roundabout Oasis Island + Flanking Palms (exact match to blueprint green circle!)
  tryPlace('palm', 'river_oasis', ROUNDABOUT_CENTER.x, ROUNDABOUT_CENTER.z, 14.5, 3.0, {
    allowRoundaboutIsland: true,
    leanMax: 0.04,
  });
  for (let i = 0; i < 4; i++) {
    const ang = (i / 4) * Math.PI * 2 + 0.4;
    tryPlace(
      i % 2 === 0 ? 'palm' : 'tree1',
      'river_oasis',
      ROUNDABOUT_CENTER.x + Math.cos(ang) * 5.2,
      ROUNDABOUT_CENTER.z + Math.sin(ang) * 5.2,
      i % 2 === 0 ? 11.2 : 6.4,
      3.5,
      { allowRoundaboutIsland: true, leanMax: 0.05 }
    );
  }

  // 3. Great Mosque Courtyard Palms & Shade Trees inside Big City
  const mosqueGarden: ReadonlyArray<[number, number, FoliageSpecies, number]> = [
    [MOSQUE_PLOT_CENTER.x - 12.5, 70.0, 'palm', 14.0],
    [MOSQUE_PLOT_CENTER.x - 12.5, 79.0, 'palm', 12.2],
    [MOSQUE_PLOT_CENTER.x - 12.5, 88.0, 'tree1', 8.4],
    [MOSQUE_PLOT_CENTER.x + 12.5, 70.0, 'palm', 13.0],
    [MOSQUE_PLOT_CENTER.x + 12.5, 88.0, 'tree2', 7.4],
  ];
  for (const [x, z, sp, h] of mosqueGarden) {
    tryPlace(sp, 'mosque_plaza', x, z, h, 4.2, {
      allowLandmarkGarden: true,
      leanMax: sp === 'palm' ? 0.065 : 0.03,
    });
  }

  // 4. Water Tower Park inside Big City
  const waterTowerGarden: ReadonlyArray<[number, number, FoliageSpecies, number]> = [
    [WATER_TOWER_PLOT_CENTER.x - 10.5, -70.0, 'palm', 13.6],
    [WATER_TOWER_PLOT_CENTER.x - 10.5, -88.0, 'palm', 12.2],
    [WATER_TOWER_PLOT_CENTER.x, -69.5, 'tree1', 8.2],
    [WATER_TOWER_PLOT_CENTER.x + 10.5, -70.0, 'palm', 12.8],
    [WATER_TOWER_PLOT_CENTER.x + 10.5, -88.0, 'tree2', 7.5],
  ];
  for (const [x, z, sp, h] of waterTowerGarden) {
    tryPlace(sp, 'water_tower_park', x, z, h, 4.2, {
      allowLandmarkGarden: true,
      leanMax: sp === 'palm' ? 0.065 : 0.03,
    });
  }

  // 5. Big City Main Highway Boulevard (North & South approaches)
  for (const sideZ of [-1, 1]) {
    for (let zAbs = 166; zAbs <= 336; zAbs += 22) {
      for (const sideX of [-1, 1]) {
        if (rand() < 0.12) continue;
        const x = CITY_CENTER_X + sideX * (13.6 + rand() * 5.0);
        const z = sideZ * (zAbs + (rand() - 0.5) * 5.0);
        const isPalm = rand() < 0.7;
        tryPlace(
          isPalm ? 'palm' : pickTreeSpecies(),
          'highway_boulevard',
          x,
          z,
          isPalm ? 11.4 + rand() * 4.6 : 7.0 + rand() * 2.8,
          7.6
        );
      }
    }
  }

  // 6. Big City Outskirt Groves (West/East/North/South edges framing the restored city)
  for (const sideX of [-1, 1]) {
    for (let z = -152; z <= 152; z += 22) {
      if (Math.abs(z) < 38) continue;
      if (rand() < 0.15) continue;
      const x = CITY_CENTER_X + sideX * (166 + rand() * 24);
      const zJit = z + (rand() - 0.5) * 9;
      const isPalm = rand() < 0.52;
      tryPlace(
        isPalm ? 'palm' : pickTreeSpecies(),
        'city_edge',
        x,
        zJit,
        isPalm ? 10.8 + rand() * 4.6 : 6.6 + rand() * 3.4,
        7.8
      );
    }
  }
  for (const sideZ of [-1, 1]) {
    for (let ox = -150; ox <= 150; ox += 26) {
      if (Math.abs(ox) < 22) continue;
      if (rand() < 0.18) continue;
      const px = CITY_CENTER_X + ox + (rand() - 0.5) * 7;
      const pz = sideZ * (158 + rand() * 14);
      const isPalm = rand() < 0.48;
      tryPlace(
        isPalm ? 'palm' : pickTreeSpecies(),
        'city_edge',
        px,
        pz,
        isPalm ? 11.0 + rand() * 3.8 : 6.8 + rand() * 2.8,
        7.8
      );
    }
  }

  // 7. Dense Rural Shelterbelts surrounding Regular Army Base (-525..-75, -160..+160)
  const shelterSpots: ReadonlyArray<{ x: number; z: number; count: number; sx: number; sz: number }> = [
    // North of Regular Army Base
    { x: -460, z: CAMP_PERIMETER_MIN_Z - 32, count: 14, sx: 65, sz: 18 },
    { x: -300, z: CAMP_PERIMETER_MIN_Z - 32, count: 14, sx: 70, sz: 18 },
    { x: -140, z: CAMP_PERIMETER_MIN_Z - 32, count: 14, sx: 65, sz: 18 },
    // South of Regular Army Base
    { x: -460, z: CAMP_PERIMETER_MAX_Z + 32, count: 14, sx: 65, sz: 18 },
    { x: -300, z: CAMP_PERIMETER_MAX_Z + 32, count: 14, sx: 70, sz: 18 },
    { x: -140, z: CAMP_PERIMETER_MAX_Z + 32, count: 14, sx: 65, sz: 18 },
    // West flank behind Runway
    { x: CAMP_PERIMETER_MIN_X - 30, z: -90, count: 10, sx: 16, sz: 58 },
    { x: CAMP_PERIMETER_MIN_X - 30, z: 90, count: 10, sx: 16, sz: 58 },
    // East approach flanking the main gate highway
    { x: -20, z: -55, count: 12, sx: 45, sz: 30 },
    { x: -20, z: 55, count: 12, sx: 45, sz: 30 },
  ];
  for (const s of shelterSpots) {
    for (let i = 0; i < s.count; i++) {
      const x = s.x + (rand() - 0.5) * 2 * s.sx;
      const z = s.z + (rand() - 0.5) * 2 * s.sz;
      const isPalm = rand() < 0.34;
      tryPlace(
        isPalm ? 'palm' : pickTreeSpecies(),
        'base_shelterbelt',
        x,
        z,
        isPalm ? 11.4 + rand() * 3.8 : 7.6 + rand() * 3.2,
        7.5
      );
    }
  }

  // 8. East City Green Park Pockets (matching blueprint green strips east of Big City)
  const eastParkTrees: ReadonlyArray<[number, number, FoliageSpecies, number]> = [
    [454, -142, 'palm', 12.6],
    [464, -145, 'realisticTree', 8.8],
    [473, -140, 'palm', 11.8],
    [454, 142, 'palm', 12.2],
    [464, 145, 'tree2', 7.8],
    [473, 140, 'palm', 11.6],
    [515, -46, 'palm', 12.0],
    [526, -48, 'realisticTree', 8.4],
    [515, 46, 'palm', 12.4],
    [526, 48, 'tree2', 7.9],
  ];
  for (const [x, z, sp, h] of eastParkTrees) {
    tryPlace(sp, 'city_edge', x, z, h, 5.0, { leanMax: sp === 'palm' ? 0.08 : 0.04 });
  }

  // 9. Dense Rural Groves framing the valley between Army Base & City + ALL around Rebel Camp!
  const desertClusters: ReadonlyArray<[number, number, number, number]> = [
    // Valley between Regular Army Base and Grand City
    [15, -95, 11, 28],
    [15, 95, 11, 28],
    [-40, -210, 12, 32],
    [-40, 210, 12, 32],
    [35, -245, 12, 34],
    [35, 245, 12, 34],
    [-190, -245, 10, 32],
    [-190, 245, 10, 32],
    // Dense rural ring surrounding Rebel Camp (East side)
    [940, -135, 12, 26],
    [940, 135, 12, 26],
    [945, -215, 12, 30],
    [945, 215, 12, 30],
    [1045, -185, 14, 34],
    [1155, -185, 14, 34],
    [1045, 185, 14, 34],
    [1155, 185, 14, 34],
    [1255, -80, 12, 28],
    [1255, 80, 12, 28],
    [1260, 0, 8, 22],
    // Lush northern & southern rural outskirts of Grand City
    [220, -400, 12, 35],
    [390, -405, 14, 38],
    [560, -405, 14, 38],
    [730, -400, 12, 35],
    [220, 400, 12, 35],
    [390, 405, 14, 38],
    [560, 405, 14, 38],
    [730, 400, 12, 35],
  ];
  for (const [cx, cz, count, spread] of desertClusters) {
    for (let i = 0; i < count; i++) {
      const ang = rand() * Math.PI * 2;
      const dist = Math.sqrt(rand()) * spread;
      const isPalm = rand() < 0.28;
      tryPlace(
        isPalm ? 'palm' : pickTreeSpecies(),
        'desert_cluster',
        cx + Math.cos(ang) * dist,
        cz + Math.sin(ang) * dist,
        isPalm ? 10.6 + rand() * 4.2 : 6.8 + rand() * 3.8,
        7.0
      );
    }
  }

  const palms = placements.filter((p) => p.species === 'palm');
  const tree1 = placements.filter((p) => p.species === 'tree1');
  const tree2 = placements.filter((p) => p.species === 'tree2');
  const realisticTrees = placements.filter((p) => p.species === 'realisticTree');
  return { placements, palms, tree1, tree2, realisticTrees };
}

export { CITY_GRID_HALF_SPAN_Z };
