import * as THREE from 'three';
import { ProceduralTextureSet } from './textures';
import { applySquadTerrainShader, preloadSquadWorldTextures } from './worldTextures';

export const CITY_HALF_EXTENT = 1260; // Playable span covering External Airfield + 250m Camp + 800×700m City + Rebel Camp
export const CAMP_HALF_SIZE = 125;
export const GATE_CENTER_X = -75; // East Main Gate of the 250m x 250m camp
export const GATE_HALF_WIDTH = 14;

// ---------------------------------------------------------------------------
// 1. Unified Regular Army Military Base (450m × 320m, X: -525..-75, Z: -160..+160)
//    Exact replica of tactical schematic (image_e4381605_7e16860e.jpg):
//    - Single fortified perimeter wall with 4 corner watchtowers (W1–W4)
//    - West Runway 01/19 (272m × 30m) + 3 curved taxiway connectors
//    - North Row: ATC Tower + 2 Arched Hangars (35m×22m, open South) + Comms/Radar
//    - Central 2×3 Rounded Apron: 4× F-16 | 2× UH-60 | 2× V-22 | 4× MQ-9 | 4× Abrams
//    - East Side: Warehouse + Mobile Shahed Launcher + Main Gate + 4× HMMWV
//    - South Row: 3× Barracks Tents + Support Ops + Fuel Depot + Ammo Bunker
// ---------------------------------------------------------------------------
export const CAMP_PERIMETER_MIN_X = -525;
export const CAMP_PERIMETER_MAX_X = -75;
export const CAMP_PERIMETER_MIN_Z = -160;
export const CAMP_PERIMETER_MAX_Z = 160;
export const CAMP_CENTER_X = -300;
export const CAMP_CENTER_Z = 0;
export const CAMP_SE_CHAMFER_START_Z = 160;
export const CAMP_SE_CHAMFER_END_X = -75;

export const RUNWAY_CENTER_X = -470;
export const RUNWAY_CENTER_Z = 0;
export const RUNWAY_HALF_WIDTH = 15; // 30m wide: X = -485 to -455
export const RUNWAY_HALF_LENGTH = 136; // 272m long: Z = -136 to +136 (inside 320m walls)
export const RUNWAY_SHOULDER_WIDTH = 3; // 3m asphalt shoulders each side

export const TAXIWAY_WIDTH = 16;
export const TAXIWAY_CENTER_X = -434; // Curved turnoff apron spine right inside west bay
export const TAXIWAY_HALF_WIDTH = TAXIWAY_WIDTH * 0.5;
export const TAXIWAY_HALF_LENGTH = 104;
export const TAXIWAY_CONNECTOR_WIDTH = 18;
export const TAXIWAY_CONNECTOR_Z = [-96, 0, 96] as const;

// Two large arched hangars (35m wide × 22m deep, opening South +Z onto the apron)
export const HANGAR_FRONT_X = -296; // Hangar 01 center X (legacy name retained for compatibility)
export const HANGAR_DEPTH_X = 22; // 22m deep (Z)
export const HANGAR_WIDTH_Z = 35; // 35m wide (X)
export const HANGAR_PEAK_HEIGHT_Y = 9.5;
export const HANGAR_GAP_Z = 65;
export const HANGAR_COUNT = 2;
export const HANGAR_ROW_LENGTH_Z = 135;
export const HANGAR_CENTER_X_LIST = [-296, -196] as const;
export const HANGAR_FRONT_Z = -117; // Open mouth faces South (+Z); back wall at Z = -139
export const HANGAR_F16_CENTER_Z_LIST = [-66, -34, 34, 66] as const; // NW (2×) + SW (2×) F-16 slots
export const HANGAR_REAPER_CENTER_Z_LIST = [20, 42, 64, 86] as const; // SC bay 4× MQ-9 Reaper slots
export const HANGAR_CENTER_Z_LIST = [...HANGAR_F16_CENTER_Z_LIST] as const;

export const YELLOW_GUIDE_LINE_WIDTH = 0.3;

export const WINGED_DRONE_LENGTH_M = 11.0;
export const WINGED_DRONE_WINGSPAN_M = 20.1;
export const WINGED_DRONE_HEIGHT_M = 3.8;

// Unified bounds matching the single reinforced perimeter wall (no separate outer airfield fence)
export const EXTERNAL_AIRFIELD_FENCE_BOUNDS = {
  minX: CAMP_PERIMETER_MIN_X,
  maxX: CAMP_PERIMETER_MAX_X,
  minZ: CAMP_PERIMETER_MIN_Z,
  maxZ: CAMP_PERIMETER_MAX_Z,
} as const;

export const AIRFIELD_APRON_BOUNDS = {
  minX: -418,
  maxX: -158,
  minZ: -98,
  maxZ: 100,
} as const;

export const CAMP_NS_ROAD_X = -152;
export const CAMP_NS_ROAD_WIDTH = 12;
export const CAMP_GATE_ROAD_Z = 0;
export const CAMP_GATE_ROAD_WIDTH = 16;
export const CAMP_SPUR_NORTH_Z = -104;
export const CAMP_SPUR_MID_Z = 0;
export const CAMP_SPUR_WIDTH = 12;

export const BLACKHAWK_HELIPAD_DIAMETER = 26;
export const BLACKHAWK_HELIPAD_CENTERS = [
  { x: -296, z: -70 },
  { x: -296, z: -32 },
] as const;

export const OSPREY_HELIPAD_DIAMETER = 30;
export const OSPREY_HELIPAD_CENTERS = [
  { x: -206, z: -70 },
  { x: -206, z: -30 },
] as const;

// ATC Tower & Ops complex (NW row next to Runway 01)
export const CONTROL_STATION_BOUNDS = {
  cx: -384,
  cz: -128,
  w: 44,
  d: 32,
} as const;

// NE Comms/Radar + East Warehouse + Shahed Mobile Launcher zone
export const DRONE_LAUNCH_PAD_BOUNDS = {
  cx: -120,
  cz: -20,
  w: 22,
  d: 16,
} as const;

// SE Central Apron Bay: 4× M1 Abrams MBT facing East
export const TANK_YARD_BOUNDS = {
  cx: -206,
  cz: 53,
  w: 76,
  d: 82,
} as const;

// East-South Motor Pool: 4× HMMWV lined vertically south of Main Gate road
export const HUMVEE_YARD_BOUNDS = {
  cx: -124,
  cz: 49,
  w: 32,
  d: 64,
} as const;

// Base Support Landmarks (exact schematic positions)
export const ATC_TOWER_POS = { x: -392, z: -130 } as const;
export const EAST_WAREHOUSE_BOUNDS = { cx: -126, cz: -62, w: 22, d: 34 } as const;
export const NE_COMMS_POS = { x: -114, z: -126 } as const;
export const BARRACKS_TENT_CENTERS = [
  { x: -376, z: 134, w: 34, d: 18 },
  { x: -316, z: 134, w: 34, d: 18 },
  { x: -256, z: 134, w: 34, d: 18 },
] as const;
export const SOUTH_OPS_SHACK_BOUNDS = { cx: -192, cz: 134, w: 18, d: 16 } as const;
export const FUEL_DEPOT_BOUNDS = { cx: -134, cz: 136, w: 44, d: 18 } as const;
export const AMMO_BUNKER_POS = { x: -94, z: 144 } as const;

// Curved Desert Highway ("طريق المدينة الكبيرة") + Palm-Lined Roundabout
export const ROUNDABOUT_CENTER = { x: 74, z: 14 } as const;
export const ROUNDABOUT_INNER_RADIUS = 9.5;
export const ROUNDABOUT_OUTER_RADIUS = 20.5;
export const CURVED_HIGHWAY_WIDTH = 13.0;

/** Smooth S-curve connecting camp East Gate (-75, 0) to Roundabout west rim (55, 14). */
export function getCurvedDesertRoadZ(x: number): number {
  const startX = CAMP_PERIMETER_MAX_X;
  const endX = ROUNDABOUT_CENTER.x - (ROUNDABOUT_OUTER_RADIUS - 1.5);
  const t = Math.max(0, Math.min(1, (x - startX) / Math.max(1, endX - startX)));
  const s = t * t * (3 - 2 * t);
  const arch = Math.sin(t * Math.PI) * 28.0; // Sweeps gracefully south like the master blueprint
  return s * ROUNDABOUT_CENTER.z + arch;
}

export function isOnCurvedDesertRoad(x: number, z: number, extraHalfW = 0): boolean {
  if (x >= CAMP_PERIMETER_MAX_X - 4 && x <= ROUNDABOUT_CENTER.x - 12) {
    const rz = getCurvedDesertRoadZ(x);
    if (Math.abs(z - rz) <= CURVED_HIGHWAY_WIDTH * 0.5 + extraHalfW) return true;
  }
  const rd = Math.hypot(x - ROUNDABOUT_CENTER.x, z - ROUNDABOUT_CENTER.z);
  if (rd <= ROUNDABOUT_OUTER_RADIUS + extraHalfW) return true;
  // Connector from Roundabout east rim straight into Grand City West Entrance
  if (x >= ROUNDABOUT_CENTER.x + 12 && x <= 145) {
    const t = Math.min(1, (x - (ROUNDABOUT_CENTER.x + 12)) / 52);
    const cz = ROUNDABOUT_CENTER.z * (1 - t);
    if (Math.abs(z - cz) <= 10.5 + extraHalfW) return true;
  }
  return false;
}

// Unified bounds covering the 450m × 320m Regular Army Base
export const CENTRAL_AIRFIELD_BOUNDS = {
  minX: -535,
  maxX: -66,
  minZ: -170,
  maxZ: 170,
} as const;

export const WORLD_HALF_EXTENT = 1900;
export const WORLD_BOUNDARY = 1280;
// Ground out-of-bounds warning envelope covering Regular Army Base (-525..-75), Grand City (100..900), and Rebel Camp (1040..1220)
export const PLAYABLE_OOB_MIN_X = -555;
export const PLAYABLE_OOB_MAX_X = 1245;
export const PLAYABLE_OOB_MAX_Z = 450;

// ---------------------------------------------------------------------------
// 4. Grand City (800m × 700m, X: 100..900, Z: -350..+350) & Rebel Camp ("معسكر المتمردين")
// ---------------------------------------------------------------------------
export const EAST_CITY_EXTENSION_BOUNDS = {
  minX: 860,
  maxX: 900,
  minZ: -350,
  maxZ: 350,
} as const;

export const EAST_RING_BRIDGE_X = 880;
export const EAST_RING_BRIDGE_HALF_WIDTH = 7.0;
export const EAST_RING_BRIDGE_HALF_LENGTH = 23;
export const EAST_RING_BRIDGE_PEAK_Y = 0;

export const REBEL_CAMP_BOUNDS = {
  minX: 1040,
  maxX: 1220,
  minZ: -85,
  maxZ: 85,
  cx: 1130,
  cz: 0,
} as const;

// Legacy unused base bounds pushed outside playable zone so foliage/city never falsely exclude blocks
export const SOUTHERN_BASE_BOUNDS = {
  minX: -1800,
  maxX: -1790,
  minZ: 1790,
  maxZ: 1800,
} as const;

export const NORTHERN_BASE_BOUNDS = {
  minX: -1800,
  maxX: -1790,
  minZ: -1800,
  maxZ: -1790,
} as const;

// ---------------------------------------------------------------------------
// 3. The Big City ("المدينة الكبيرة") — Master Blueprint 800m × 700m (X: 100..900, Z: -350..+350)
// ---------------------------------------------------------------------------
export const CITY_CENTER_X = 500;
// River disabled in the new master blueprint (Grand East-West Palm Boulevard runs along Z = 0)
export const RIVER_START_X = 99999;
export const RIVER_END_X = -99999;

export const RIVER_WATER_HALF_WIDTH = 16; // 32m clear water channel (Z = -16m to +16m)
export const RIVER_BANK_WIDTH = 6; // 6m mud slope each side (|Z| = 16m to 22m)
export const RIVER_HALF_WIDTH = RIVER_WATER_HALF_WIDTH + RIVER_BANK_WIDTH; // 22m
export const RIVER_BED_DEPTH = 4.0;
export const RIVER_BANK_TOE_Y = -RIVER_BANK_WIDTH * Math.tan(Math.PI / 6);
export const RIVER_WATER_SURFACE_Y = -0.38;
export const RIVER_CORNICHE_WIDTH = 14;
export const CITY_BLOCK_START_Z = RIVER_HALF_WIDTH + RIVER_CORNICHE_WIDTH; // 36m

export const BRIDGE_CENTER_X = CITY_CENTER_X; // 280
export const BRIDGE_CENTER_Z = 0;
export const BRIDGE_HALF_WIDTH = 8; // 16m wide
export const BRIDGE_HALF_LENGTH = 23; // 46m long
export const BRIDGE_PEAK_Y = 2.2; // Smooth arch peak

export interface BridgeSpanSpec {
  xCenter: number;
  zCenter: number;
  halfWidth: number;
  halfLength: number;
  rampLength: number;
  deckY: number;
  bridgeType?: 'vehicle' | 'pedestrian_steel';
}

export const BRIDGE_X_CENTERS: readonly number[] = [BRIDGE_CENTER_X, EAST_RING_BRIDGE_X];
export const CITY_BRIDGES: readonly BridgeSpanSpec[] = [
  {
    xCenter: BRIDGE_CENTER_X,
    zCenter: BRIDGE_CENTER_Z,
    halfWidth: BRIDGE_HALF_WIDTH,
    halfLength: BRIDGE_HALF_LENGTH,
    rampLength: BRIDGE_HALF_LENGTH,
    deckY: BRIDGE_PEAK_Y,
    bridgeType: 'vehicle',
  },
  {
    xCenter: EAST_RING_BRIDGE_X,
    zCenter: BRIDGE_CENTER_Z,
    halfWidth: EAST_RING_BRIDGE_HALF_WIDTH,
    halfLength: EAST_RING_BRIDGE_HALF_LENGTH,
    rampLength: EAST_RING_BRIDGE_HALF_LENGTH,
    deckY: EAST_RING_BRIDGE_PEAK_Y,
    bridgeType: 'vehicle',
  },
];

// Full 8×10 Urban Grid Matrix centered at CITY_CENTER_X = +280 (ALL 80 plots restored!)
export const CITY_GRID_ROWS = 8;
export const CITY_GRID_COLS = 10;
export const COMPOUND_SIZE = 24;
export const COMPOUND_HALF = COMPOUND_SIZE * 0.5;
export const ALLEY_WIDTH = 7;
export const CITY_GRID_STEP = COMPOUND_SIZE + ALLEY_WIDTH; // 31m

export const GRID_ROW_CENTERS_Z = [
  -141, -110, -79, -48,
  48, 79, 110, 141,
] as const;

export const LOCAL_COL_OFFSETS_X = [
  -145.5, -114.5, -83.5, -52.5, -21.5,
  21.5, 52.5, 83.5, 114.5, 145.5,
] as const;

export const GRID_COL_CENTERS_X = LOCAL_COL_OFFSETS_X.map((ox) => CITY_CENTER_X + ox);

export const CITY_GRID_HALF_SPAN_X = 400; // 800m wide (world X: 100..900)
export const CITY_GRID_HALF_SPAN_Z = 350; // 700m long (world Z: -350..+350)

export const GRID_CELL_CENTERS = GRID_COL_CENTERS_X;
export const GRID_ALLEY_CENTERS_X = [-130, -99, -68, -37, 37, 68, 99, 130].map(
  (ox) => CITY_CENTER_X + ox
);
export const GRID_ALLEY_CENTERS_Z = [-125.5, -94.5, -63.5, 63.5, 94.5, 125.5] as const;
export const GRID_ALLEY_CENTERS = GRID_ALLEY_CENTERS_Z;

export const MAIN_ROAD_WIDTH = 16;
export const MAIN_ROAD_HALF_WIDTH = MAIN_ROAD_WIDTH * 0.5; // 8m
export const MAIN_ROAD_SHOULDER_WIDTH = 2.5;

export const MAIN_NS_AVENUES_X = [CITY_CENTER_X] as const;
export const MAIN_EW_AVENUES_Z = [-94.5, -63.5, -29.5, 29.5, 63.5, 94.5] as const;
export const SIDE_ALLEY_X = GRID_ALLEY_CENTERS_X;
export const SIDE_ALLEY_Z = GRID_ALLEY_CENTERS_Z;

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export function getRiverCenterZ(_x: number): number {
  return 0;
}

export function getMainSCurveRoadX(_z: number): number {
  return CITY_CENTER_X;
}

export function getMainSCurveSlopeDXDZ(_z: number): number {
  return 0;
}

export function isOnMainSCurveRoad(x: number, z: number, extraHalfWidth = 0): boolean {
  if (z < -350 || z > 350) return false;
  return Math.abs(x - CITY_CENTER_X) <= MAIN_ROAD_HALF_WIDTH + extraHalfWidth;
}

export function isInsideCityGridZone(x: number, z: number, pad = 0): boolean {
  return (
    Math.abs(x - CITY_CENTER_X) <= CITY_GRID_HALF_SPAN_X + pad &&
    Math.abs(z) <= CITY_GRID_HALF_SPAN_Z + pad
  );
}

export function isOnCrossAvenue(x: number, z: number, pad = 0): boolean {
  if (Math.abs(x - CITY_CENTER_X) > CITY_GRID_HALF_SPAN_X + 20) return false;
  if (Math.abs(Math.abs(z) - 29.5) <= 5.5 + pad) return true;
  if (Math.abs(Math.abs(z) - 63.5) <= 3.5 + pad) return true;
  if (Math.abs(Math.abs(z) - 94.5) <= 3.5 + pad) return true;
  return false;
}

export function isInCompoundAlley(x: number, z: number): boolean {
  if (!isInsideCityGridZone(x, z, ALLEY_WIDTH)) return false;
  if (Math.abs(z) < CITY_BLOCK_START_Z) return false;
  for (let i = 0; i < GRID_ALLEY_CENTERS_X.length; i++) {
    if (Math.abs(x - GRID_ALLEY_CENTERS_X[i]) <= ALLEY_WIDTH * 0.5) return true;
  }
  for (let i = 0; i < GRID_ALLEY_CENTERS_Z.length; i++) {
    if (Math.abs(z - GRID_ALLEY_CENTERS_Z[i]) <= ALLEY_WIDTH * 0.5) return true;
  }
  return false;
}

export function isInsideSouthernBase(_x: number, _z: number, _pad = 0): boolean {
  return false;
}

export function isInsideNorthernBase(_x: number, _z: number, _pad = 0): boolean {
  return false;
}

export function isInsideCampPerimeter(x: number, z: number, pad = 0): boolean {
  return (
    x >= CAMP_PERIMETER_MIN_X - pad &&
    x <= CAMP_PERIMETER_MAX_X + pad &&
    z >= CAMP_PERIMETER_MIN_Z - pad &&
    z <= CAMP_PERIMETER_MAX_Z + pad
  );
}

export function isInsideRebelCamp(x: number, z: number, pad = 0): boolean {
  return (
    x >= REBEL_CAMP_BOUNDS.minX - pad &&
    x <= REBEL_CAMP_BOUNDS.maxX + pad &&
    z >= REBEL_CAMP_BOUNDS.minZ - pad &&
    z <= REBEL_CAMP_BOUNDS.maxZ + pad
  );
}

export function isInsideCentralAirfield(x: number, z: number, pad = 0): boolean {
  return isInsideCampPerimeter(x, z, pad);
}

export function isOnCentralAirfieldPavement(x: number, z: number): boolean {
  // 1. Curved Desert Highway + Roundabout
  if (isOnCurvedDesertRoad(x, z, 0.5)) return true;

  // 2. Unified 450m × 320m Regular Army Base pavement (runway, connectors, central apron, motor pool, gate road)
  if (isInsideCampPerimeter(x, z, 0)) {
    // West Runway 01/19 + shoulders
    if (
      Math.abs(x - RUNWAY_CENTER_X) <= RUNWAY_HALF_WIDTH + RUNWAY_SHOULDER_WIDTH + 0.5 &&
      Math.abs(z - RUNWAY_CENTER_Z) <= RUNWAY_HALF_LENGTH + 1
    ) {
      return true;
    }
    // 3 Taxiway connectors from runway east edge to central apron
    if (x >= RUNWAY_CENTER_X + RUNWAY_HALF_WIDTH - 1 && x <= AIRFIELD_APRON_BOUNDS.minX + 4) {
      for (const cz of TAXIWAY_CONNECTOR_Z) {
        if (Math.abs(z - cz) <= TAXIWAY_CONNECTOR_WIDTH * 0.5 + 3) return true;
      }
    }
    // Central 2×3 rounded Aviation & Vehicle Apron
    if (
      x >= AIRFIELD_APRON_BOUNDS.minX - 1 &&
      x <= AIRFIELD_APRON_BOUNDS.maxX + 1 &&
      z >= AIRFIELD_APRON_BOUNDS.minZ - 1 &&
      z <= AIRFIELD_APRON_BOUNDS.maxZ + 1
    ) {
      return true;
    }
    // East Main Gate Boulevard & North-South Support Road
    if (x >= AIRFIELD_APRON_BOUNDS.maxX - 4 && Math.abs(z) <= CAMP_GATE_ROAD_WIDTH * 0.5 + 1.5) return true;
    if (Math.abs(x - CAMP_NS_ROAD_X) <= CAMP_NS_ROAD_WIDTH * 0.5 + 1) return true;
    // Humvee Motor Pool & Drone pad
    if (
      Math.abs(x - HUMVEE_YARD_BOUNDS.cx) <= HUMVEE_YARD_BOUNDS.w * 0.5 &&
      Math.abs(z - HUMVEE_YARD_BOUNDS.cz) <= HUMVEE_YARD_BOUNDS.d * 0.5
    ) {
      return true;
    }
    // Hangar concrete aprons (2 south-facing hangars)
    if (z >= -140 && z <= -94 && x >= -322 && x <= -170) return true;
    // ATC concrete pad
    if (
      Math.abs(x - CONTROL_STATION_BOUNDS.cx) <= CONTROL_STATION_BOUNDS.w * 0.5 &&
      Math.abs(z - CONTROL_STATION_BOUNDS.cz) <= CONTROL_STATION_BOUNDS.d * 0.5
    ) {
      return true;
    }
  }
  return false;
}

/**
 * New 800m×700m master blueprint replaces the river with a flat Grand E-W Boulevard,
 * so no elevated bridge deck is needed.
 */
export function sampleBridgeDeckY(_x: number, _z: number): number | null {
  return null;
}

export function isOnAsphaltSurface(x: number, z: number): boolean {
  if (isOnCentralAirfieldPavement(x, z)) return true;
  if (sampleBridgeDeckY(x, z) !== null) return true;
  if (isOnMainSCurveRoad(x, z, 0)) return true;
  if (Math.abs(x - EAST_RING_BRIDGE_X) <= EAST_RING_BRIDGE_HALF_WIDTH && Math.abs(z) <= 150) return true;
  return isOnCrossAvenue(x, z, 0);
}

export function isCityAsphaltRoad(x: number, z: number): boolean {
  if (isOnCentralAirfieldPavement(x, z)) return true;
  if (sampleBridgeDeckY(x, z) !== null) return true;
  if (isOnMainSCurveRoad(x, z, 0)) return true;
  if (isOnCrossAvenue(x, z, 0)) return true;
  return isInCompoundAlley(x, z);
}

export function isCitySidewalk(x: number, z: number): boolean {
  if (isInsideCentralAirfield(x, z, 4)) return false;
  if (x >= RIVER_START_X && x <= RIVER_END_X && Math.abs(z) <= RIVER_HALF_WIDTH) return false;
  if (isOnMainSCurveRoad(x, z, 0)) return false;
  return isOnMainSCurveRoad(x, z, MAIN_ROAD_SHOULDER_WIDTH);
}

export function isRoadSurface(x: number, z: number): boolean {
  return isOnCentralAirfieldPavement(x, z) || isCityAsphaltRoad(x, z);
}

export function groundHeightAt(x: number, z: number): number {
  const absZ = Math.abs(z);

  // 0. Keep External Airfield, 250m×250m Camp, Curved Road & Roundabout strictly flat (y = 0)
  if (isInsideCentralAirfield(x, z, 16) || isOnCurvedDesertRoad(x, z, 10)) {
    return 0;
  }

  // 1. River disabled per the 800m×700m Grand City blueprint

  // 2. Keep the entire Big City, radial outer highway exits, west/east corridors, and Rebel Camp strictly flat (y = 0)
  if (
    isInsideCityGridZone(x, z, 65) ||
    (x >= 60 && x <= 1060 && absZ <= 165) ||
    isInsideRebelCamp(x, z, 36)
  ) {
    return 0;
  }
  const roadDist = z >= -385 && z <= 385 ? Math.abs(x - CITY_CENTER_X) : Infinity;
  if (roadDist <= MAIN_ROAD_HALF_WIDTH + MAIN_ROAD_SHOULDER_WIDTH + 6) {
    return 0;
  }

  // 3. Rolling desert dunes (#D8C39E) framing the valley between Camp and Big City & outer horizon
  const cityPadDist = Math.max(
    0,
    Math.hypot(
      Math.max(0, Math.abs(x - CITY_CENTER_X) - (CITY_GRID_HALF_SPAN_X + 60)),
      Math.max(0, absZ - (CITY_GRID_HALF_SPAN_Z + 60))
    )
  );
  const cityFade = smoothstep(0, 80, cityPadDist);
  const riverFade =
    x >= RIVER_START_X && x <= RIVER_END_X + 10
      ? smoothstep(RIVER_HALF_WIDTH + 10, RIVER_HALF_WIDTH + 45, absZ)
      : 1;
  const roadFade =
    roadDist < Infinity
      ? smoothstep(MAIN_ROAD_HALF_WIDTH + MAIN_ROAD_SHOULDER_WIDTH + 6, 36, roadDist)
      : 1;

  const airfieldDist = Math.max(
    0,
    Math.hypot(
      Math.max(0, Math.max(EXTERNAL_AIRFIELD_FENCE_BOUNDS.minX - 16 - x, x - (EXTERNAL_AIRFIELD_FENCE_BOUNDS.maxX + 16))),
      Math.max(0, Math.max(EXTERNAL_AIRFIELD_FENCE_BOUNDS.minZ - 16 - z, z - (EXTERNAL_AIRFIELD_FENCE_BOUNDS.maxZ + 16)))
    )
  );
  const campDist = Math.max(
    0,
    Math.hypot(
      Math.max(0, Math.max(CAMP_PERIMETER_MIN_X - 16 - x, x - (CAMP_PERIMETER_MAX_X + 16))),
      Math.max(0, Math.max(CAMP_PERIMETER_MIN_Z - 16 - z, z - (CAMP_PERIMETER_MAX_Z + 16)))
    )
  );
  const rebelDist = Math.max(
    0,
    Math.hypot(
      Math.max(0, Math.max(REBEL_CAMP_BOUNDS.minX - 24 - x, x - (REBEL_CAMP_BOUNDS.maxX + 24))),
      Math.max(0, Math.max(REBEL_CAMP_BOUNDS.minZ - 24 - z, z - (REBEL_CAMP_BOUNDS.maxZ + 24)))
    )
  );
  const eastCityDist = Math.max(
    0,
    Math.hypot(
      Math.max(0, Math.max(EAST_CITY_EXTENSION_BOUNDS.minX - 10 - x, x - (EAST_CITY_EXTENSION_BOUNDS.maxX + 18))),
      Math.max(0, Math.max(-172 - z, z - 172))
    )
  );
  const curveRoadDist =
    x >= CAMP_PERIMETER_MAX_X - 4 && x <= ROUNDABOUT_CENTER.x + 22
      ? Math.max(0, Math.abs(z - getCurvedDesertRoadZ(Math.min(x, ROUNDABOUT_CENTER.x - 19))) - 18)
      : 999;

  const flatFade =
    smoothstep(0, 44, airfieldDist) *
    smoothstep(0, 40, campDist) *
    smoothstep(0, 56, rebelDist) *
    smoothstep(0, 28, curveRoadDist);

  const duneWave =
    Math.sin(x * 0.016 + Math.cos(z * 0.013) * 1.45) * 2.1 +
    Math.cos(z * 0.02 - x * 0.008) * 1.35 +
    Math.sin((x + z) * 0.008) * 1.75;
  const outerRolling =
    smoothstep(1150, 1650, Math.hypot(x - 350, z)) *
    (Math.sin(x * 0.009) * Math.cos(z * 0.01) * 4.5 + 1.8);

  return Math.max(
    0,
    (duneWave * 0.92 + 1.65 + outerRolling) * cityFade * riverFade * roadFade * flatFade
  );
}

export function driveableHeightAt(x: number, z: number): number {
  const gy = groundHeightAt(x, z);
  const by = sampleBridgeDeckY(x, z);
  return by !== null ? Math.max(gy, by) : gy;
}

export interface WaterQueryResult {
  inWater: boolean;
  depth: number;
  surfaceY: number;
  waterY: number;
  onShore: boolean;
  inMudRim: boolean;
}

export function queryWaterAt(
  x: number,
  z: number,
  objectY?: number
): WaterQueryResult {
  if (x < RIVER_START_X + 2 || x > RIVER_END_X - 2 || isInsideCentralAirfield(x, z, 2)) {
    return {
      inWater: false,
      depth: 0,
      surfaceY: RIVER_WATER_SURFACE_Y,
      waterY: RIVER_WATER_SURFACE_Y,
      onShore: false,
      inMudRim: false,
    };
  }
  const bridgeY = sampleBridgeDeckY(x, z);
  if (bridgeY !== null && (objectY === undefined || objectY >= bridgeY - 0.85)) {
    return {
      inWater: false,
      depth: 0,
      surfaceY: RIVER_WATER_SURFACE_Y,
      waterY: RIVER_WATER_SURFACE_Y,
      onShore: false,
      inMudRim: false,
    };
  }

  const absZ = Math.abs(z);
  const bedY = groundHeightAt(x, z);
  const depth = Math.max(0, RIVER_WATER_SURFACE_Y - bedY);
  const inWater = absZ < RIVER_HALF_WIDTH && depth > 0.03;
  const inMudRim = absZ >= RIVER_WATER_HALF_WIDTH - 0.5 && absZ <= RIVER_HALF_WIDTH + 1.2;
  const onShore = inWater && absZ >= RIVER_WATER_HALF_WIDTH;

  return {
    inWater,
    depth,
    surfaceY: RIVER_WATER_SURFACE_Y,
    waterY: RIVER_WATER_SURFACE_Y,
    onShore,
    inMudRim,
  };
}

function buildNonUniformAxisCoords(
  minCoord: number,
  maxCoord: number,
  innerSamples: number[]
): number[] {
  const sorted = [...new Set(innerSamples)].sort((a, b) => a - b);
  const coords: number[] = [];
  for (let c = minCoord; c < sorted[0] - 28; c += 36) coords.push(c);
  for (let i = 0; i < sorted.length; i++) coords.push(sorted[i]);
  for (let c = sorted[sorted.length - 1] + 36; c < maxCoord; c += 36) coords.push(c);
  coords.push(maxCoord);
  return coords;
}

export function createTerrainMesh(textures: ProceduralTextureSet): THREE.Mesh {
  const zInner: number[] = [];
  for (let z = -380; z <= 380; z += 30) zInner.push(z);

  const xInner: number[] = [];
  for (let x = -520; x <= -340; x += 28) xInner.push(x);
  for (let x = -325; x <= -75; x += 32) xInner.push(x);
  for (let x = -60; x <= 90; x += 25) xInner.push(x);
  for (let x = 100; x <= 900; x += 36) xInner.push(x);
  for (let x = 940; x <= 1260; x += 36) xInner.push(x);

  const xs = buildNonUniformAxisCoords(-WORLD_HALF_EXTENT, WORLD_HALF_EXTENT, xInner);
  const zs = buildNonUniformAxisCoords(-WORLD_HALF_EXTENT, WORLD_HALF_EXTENT, zInner);

  const nx = xs.length;
  const nz = zs.length;
  const vertCount = nx * nz;
  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const colors = new Float32Array(vertCount * 3);

  const cDesertSand = new THREE.Color('#FFFFFF');
  const cDesertDuneShadow = new THREE.Color('#F3E7D7');
  const cDirtAlley = new THREE.Color('#EDEFE6');
  const cRoadShoulder = new THREE.Color('#A7B0C4');
  const cAsphalt = new THREE.Color('#707A8F');
  const cMudBank = new THREE.Color('#949391');
  const cRiverBed = new THREE.Color('#565759');
  const cBaseGravel = new THREE.Color('#C4CCD8');
  const cDirtRoad = new THREE.Color('#C8A06D');
  const cTmp = new THREE.Color();

  const span = WORLD_HALF_EXTENT * 2;
  for (let iz = 0; iz < nz; iz++) {
    const z = zs[iz];
    const absZ = Math.abs(z);
    const vCoord = (z + WORLD_HALF_EXTENT) / span;

    for (let ix = 0; ix < nx; ix++) {
      const x = xs[ix];
      const uCoord = (x + WORLD_HALF_EXTENT) / span;
      const idx = iz * nx + ix;
      const y = groundHeightAt(x, z);

      positions[idx * 3] = x;
      positions[idx * 3 + 1] = y;
      positions[idx * 3 + 2] = z;

      uvs[idx * 2] = uCoord;
      uvs[idx * 2 + 1] = vCoord;

      const nPatch = Math.sin(x * 0.055) * Math.cos(z * 0.05) * 0.5 + 0.5;
      const roadDist = z >= -352 && z <= 352 ? Math.abs(x - CITY_CENTER_X) : Infinity;

      if (isInsideCentralAirfield(x, z, 2)) {
        cTmp.copy(cBaseGravel).lerp(cDesertSand, 0.42);
      } else if (isOnCurvedDesertRoad(x, z, 2.5)) {
        cTmp.copy(cDirtRoad);
      } else if (x >= RIVER_START_X && x <= RIVER_END_X && absZ < RIVER_WATER_HALF_WIDTH) {
        cTmp.copy(cRiverBed).lerp(cMudBank, smoothstep(13.5, 16, absZ));
      } else if (x >= RIVER_START_X && x <= RIVER_END_X && absZ <= RIVER_HALF_WIDTH + 0.35) {
        cTmp.copy(cMudBank);
      } else if (roadDist <= MAIN_ROAD_HALF_WIDTH) {
        cTmp.copy(cAsphalt);
      } else if (roadDist <= MAIN_ROAD_HALF_WIDTH + MAIN_ROAD_SHOULDER_WIDTH + 1.0) {
        const tShoulder = smoothstep(
          MAIN_ROAD_HALF_WIDTH,
          MAIN_ROAD_HALF_WIDTH + MAIN_ROAD_SHOULDER_WIDTH + 1.0,
          roadDist
        );
        const outerGround =
          isInsideCityGridZone(x, z, 12) || (x >= RIVER_START_X && x <= RIVER_END_X && absZ <= CITY_BLOCK_START_Z)
            ? cDirtAlley
            : cDesertSand;
        cTmp.copy(cRoadShoulder).lerp(outerGround, tShoulder);
      } else if (
        isInsideCityGridZone(x, z, 8) ||
        (x >= RIVER_START_X && x <= RIVER_END_X && absZ <= CITY_BLOCK_START_Z + 4) ||
        isInsideRebelCamp(x, z, 4)
      ) {
        cTmp.copy(cDirtAlley);
      } else {
        cTmp.copy(cDesertSand).lerp(cDesertDuneShadow, nPatch * 0.28);
      }

      colors[idx * 3] = cTmp.r;
      colors[idx * 3 + 1] = cTmp.g;
      colors[idx * 3 + 2] = cTmp.b;
    }
  }

  const indices: number[] = [];
  for (let iz = 0; iz < nz - 1; iz++) {
    for (let ix = 0; ix < nx - 1; ix++) {
      const a = iz * nx + ix;
      const b = iz * nx + (ix + 1);
      const c = (iz + 1) * nx + ix;
      const d = (iz + 1) * nx + (ix + 1);
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();

  const material = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.groundAlbedo,
    bumpMap: textures.groundBump,
    bumpScale: 0.08,
    roughness: 0.94,
    metalness: 0.02,
    vertexColors: true,
  });

  preloadSquadWorldTextures();
  applySquadTerrainShader(material, {
    roadCenterX: CITY_CENTER_X,
    roadHalfWidth: 0,
    roadHalfLength: 0,
    groundFreq: 0.095,
    asphaltFreq: 0.145,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = false;
  mesh.castShadow = false;
  return mesh;
}
