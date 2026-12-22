import {
  CaptureOwner,
  CapturePointId,
  CapturePointsMap,
  CapturePointState,
  FirebaseSimpleAnimState,
  GroundVehicleKind,
  HitZone,
  MultiplayerRoomSummary,
  MultiplayerScoreboardEntry,
  SoldierAnimState,
  SoldierClassId,
  SoldierStance,
  SpatialSoundType,
  SpawnPointId,
  SyncedPlayerState,
  TeamId,
  UniformColorId,
  WeaponId,
} from '../types/controls';

export const ROOM_MAX_PLAYERS = 20;
export const TEAM_MAX_PLAYERS = 10;
export const PLAYER_NAME_MAX_LENGTH = 10;
export const MATCH_DURATION_SEC = 600; // 10 minutes
export const CAPTURE_RADIUS_M = 14;
export const CAPTURE_DURATION_SEC = 10; // 10 seconds to capture
export const NEW_ROUND_COUNTDOWN_SEC = 10;
export const EMPTY_ROOM_DELETE_DELAY_MS = 0;
export const KILL_FEED_DURATION_MS = 3000;
export const PLAYER_STALE_TIMEOUT_MS = 25000;
export const VEHICLE_RESPAWN_MS = 10000;
export const SOLDIER_RESPAWN_MS = 3200;
export const PROXIMITY_BLAST_RADIUS = 15;
export const SOLDIER_INSTANT_KILL_BLAST_RADIUS = 4;
export const SOLDIER_MAX_HP = 100;
export const BAZOOKA_RELOAD_DURATION_SEC = 3.2;
export const GUNSHOT_ECHO_DELAY_MS = 140;
export const GUNSHOT_ECHO_VOLUME = 0.45;
export const GUNSHOT_MAX_HEAR_DISTANCE_M = 70;
export const DRONE_FLIGHT_AUDIO_MAX_DIST_M = 75;
export const TEAM_WIN_SCORE = 500;
export const TEAM_KILL_POINTS = 5;
export const TEAM_HOLD_POINTS_PER_SEC = 2;
export const MATCH_WIN_COINS = 150;
export const MATCH_LOSS_COINS = 50;

export function shouldIgnoreIncomingHit(
  hitCreatedAtMs: number | undefined,
  localHp: number,
  lastRespawnServerMs: number
): boolean {
  if (localHp <= 0) return true;
  if (
    typeof hitCreatedAtMs === 'number' &&
    Number.isFinite(hitCreatedAtMs) &&
    lastRespawnServerMs > 0 &&
    hitCreatedAtMs <= lastRespawnServerMs
  ) {
    return true;
  }
  return false;
}

export interface CampSpawnPoint {
  x: number;
  z: number;
}

// 14 open, obstacle-free tactical spawn points inside the unified 450m×320m Regular Army Base (X: -525..-75, Z: -160..+160)
export const CAMP_SPAWN_POINTS: readonly CampSpawnPoint[] = [
  { x: -95, z: 0 },    // East Main Gate Inside Boulevard
  { x: -120, z: 0 },   // Gate Boulevard Mid
  { x: -152, z: 0 },   // Main Support Crossroads
  { x: -175, z: 0 },   // Central Apron East Lane
  { x: -215, z: 0 },   // Central Apron SE/NE Lane
  { x: -252, z: 0 },   // Central Apron Mid-East Taxi Lane
  { x: -296, z: 0 },   // Central Apron Mid Taxi Lane
  { x: -342, z: 0 },   // Central Apron Mid-West Taxi Lane
  { x: -382, z: 0 },   // Central Apron West Bay Lane
  { x: -425, z: 0 },   // Runway Center Turnoff
  { x: -152, z: -72 }, // N-S Support Road North
  { x: -152, z: -32 }, // N-S Support Road North-Inner
  { x: -152, z: 34 },  // N-S Support Road South-Inner
  { x: -152, z: 76 },  // N-S Support Road South
];

export function pickRandomCampSpawn(
  avoidPositions: ReadonlyArray<{ x: number; z: number }> = [],
  rng: () => number = Math.random
): CampSpawnPoint {
  if (CAMP_SPAWN_POINTS.length === 0) return { x: -165, z: 0 };
  if (avoidPositions.length === 0) {
    const idx = Math.floor(Math.max(0, Math.min(0.999999, rng())) * CAMP_SPAWN_POINTS.length);
    return CAMP_SPAWN_POINTS[idx];
  }

  // Score each spawn by its nearest enemy/death position, then randomly pick among the safest candidates
  const scored = CAMP_SPAWN_POINTS.map((pt) => {
    let minDistSq = Infinity;
    for (const avoid of avoidPositions) {
      if (!Number.isFinite(avoid.x) || !Number.isFinite(avoid.z)) continue;
      const dx = pt.x - avoid.x;
      const dz = pt.z - avoid.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < minDistSq) minDistSq = dSq;
    }
    return { pt, minDistSq };
  });

  scored.sort((a, b) => b.minDistSq - a.minDistSq);
  const poolSize = Math.min(6, scored.length);
  const idx = Math.floor(Math.max(0, Math.min(0.999999, rng())) * poolSize);
  return scored[idx].pt;
}

export function computeSpatialGunshotGain(
  distanceMeters: number,
  maxDistanceMeters = GUNSHOT_MAX_HEAR_DISTANCE_M
): number {
  if (!Number.isFinite(distanceMeters) || maxDistanceMeters <= 0) return 0;
  if (distanceMeters <= 0) return 1;
  if (distanceMeters >= maxDistanceMeters) return 0;
  return Math.max(0, 1 - distanceMeters / maxDistanceMeters);
}

/**
 * Inverse-square proximity attenuation for FPV drone rotor buzz (0..75m).
 * Produces a sharp volume ramp as the drone closes in toward the player.
 */
export function computeDroneSpatialGain(
  distanceMeters: number,
  maxDistanceMeters = DRONE_FLIGHT_AUDIO_MAX_DIST_M
): number {
  if (!Number.isFinite(distanceMeters) || maxDistanceMeters <= 0 || distanceMeters >= maxDistanceMeters) {
    return 0;
  }
  const refDist = 6;
  const d = Math.max(refDist, Math.max(0, distanceMeters));
  const invSq = (refDist * refDist) / (d * d);
  const fadeStart = maxDistanceMeters * 0.8;
  const edgeFade =
    distanceMeters > fadeStart
      ? Math.max(0, (maxDistanceMeters - distanceMeters) / Math.max(1, maxDistanceMeters - fadeStart))
      : 1;
  return Math.max(0, Math.min(1, invSq * edgeFade));
}

export interface SoldierClassPreset {
  id: SoldierClassId;
  labelAr: string;
  subLabel: string;
  weaponLabel: string;
  damage: number;
  isSniperZoom: boolean;
  isExplosive: boolean;
}

export interface MultiplayerWeaponCatalogItem {
  id: WeaponId;
  classId: SoldierClassId;
  labelAr: string;
  subLabel: string;
  weaponLabel: string;
  damagePct: number;
  rangePct: number;
  fireRatePct: number;
  isSniperZoom: boolean;
  isExplosive: boolean;
}

export const MULTIPLAYER_WEAPON_CATALOG: readonly MultiplayerWeaponCatalogItem[] = [
  {
    id: 'thompson',
    classId: 'thompson',
    labelAr: 'اقتحام خفيف',
    subLabel: 'MP5 SD',
    weaponLabel: 'MP5 SD التكتيكي',
    damagePct: 54,
    rangePct: 52,
    fireRatePct: 90,
    isSniperZoom: false,
    isExplosive: false,
  },
  {
    id: 'm1garand',
    classId: 'thompson',
    labelAr: 'بندقية هجوم',
    subLabel: 'M4A1',
    weaponLabel: 'M4A1 التكتيكية',
    damagePct: 72,
    rangePct: 74,
    fireRatePct: 78,
    isSniperZoom: false,
    isExplosive: false,
  },
  {
    id: 'kar98k',
    classId: 'kar98k',
    labelAr: 'قناص 8x',
    subLabel: 'Barrett M82',
    weaponLabel: 'Barrett M82 .50 BMG',
    damagePct: 96,
    rangePct: 98,
    fireRatePct: 26,
    isSniperZoom: true,
    isExplosive: false,
  },
  {
    id: 'bazooka',
    classId: 'bazooka',
    labelAr: 'مضاد دروع',
    subLabel: 'RPG-7',
    weaponLabel: 'RPG-7',
    damagePct: 100,
    rangePct: 78,
    fireRatePct: 22,
    isSniperZoom: false,
    isExplosive: true,
  },
  {
    id: 'mg42',
    classId: 'mg42',
    labelAr: 'إسناد ثقيل',
    subLabel: 'M249 SAW',
    weaponLabel: 'M249 SAW الثقيل',
    damagePct: 62,
    rangePct: 70,
    fireRatePct: 94,
    isSniperZoom: false,
    isExplosive: false,
  },
  {
    id: 'jokr',
    classId: 'bazooka',
    labelAr: 'قاذف موجه',
    subLabel: 'FGM-148 Javelin',
    weaponLabel: 'JOKR / FGM-148 Javelin',
    damagePct: 100,
    rangePct: 100,
    fireRatePct: 18,
    isSniperZoom: true,
    isExplosive: true,
  },
];

export const SOLDIER_CLASSES: SoldierClassPreset[] = [
  {
    id: 'thompson',
    labelAr: 'اقتحام خفيف',
    subLabel: 'MP5 SD',
    weaponLabel: 'MP5 SD التكتيكي',
    damage: 22,
    isSniperZoom: false,
    isExplosive: false,
  },
  {
    id: 'kar98k',
    labelAr: 'قناص 8x',
    subLabel: 'Barrett M82',
    weaponLabel: 'Barrett M82 .50 BMG',
    damage: 90,
    isSniperZoom: true,
    isExplosive: false,
  },
  {
    id: 'bazooka',
    labelAr: 'مضاد دروع',
    subLabel: 'RPG-7',
    weaponLabel: 'RPG-7',
    damage: 120,
    isSniperZoom: false,
    isExplosive: true,
  },
  {
    id: 'mg42',
    labelAr: 'إسناد ثقيل',
    subLabel: 'M249 SAW',
    weaponLabel: 'M249 SAW الثقيل',
    damage: 18,
    isSniperZoom: false,
    isExplosive: false,
  },
];

export interface UniformColorPreset {
  id: UniformColorId;
  labelAr: string;
  labelEn: string;
  swatchHex: string;
  suitHex: string;
  helmetHex: string;
  armorHex: string;
  pouchHex: string;
  backpackHex: string;
  isCamoPattern?: boolean;
  camoColors?: readonly [string, string, string];
}

export const UNIFORM_COLORS: UniformColorPreset[] = [
  {
    id: 'desert',
    labelAr: 'تمويه صحراوي',
    labelEn: 'Desert',
    swatchHex: '#c9b58b',
    suitHex: '#c9b58b',
    helmetHex: '#7a6a4f',
    armorHex: '#7a6a4f',
    pouchHex: '#635641',
    backpackHex: '#635641',
    isCamoPattern: true,
    camoColors: ['#c9b58b', '#9e8b66', '#7a6a4f'],
  },
  {
    id: 'woodland',
    labelAr: 'تمويه غابات',
    labelEn: 'Woodland',
    swatchHex: '#556b43',
    suitHex: '#556b43',
    helmetHex: '#3d4d31',
    armorHex: '#3d4d31',
    pouchHex: '#4a4637',
    backpackHex: '#4a4637',
    isCamoPattern: true,
    camoColors: ['#556b43', '#3d4d31', '#4a4637'],
  },
  {
    id: 'black_ops',
    labelAr: 'قوات خاصة',
    labelEn: 'Black Ops',
    swatchHex: '#32373d',
    suitHex: '#32373d',
    helmetHex: '#22262a',
    armorHex: '#22262a',
    pouchHex: '#2a2e33',
    backpackHex: '#2a2e33',
    isCamoPattern: true,
    camoColors: ['#32373d', '#22262a', '#2a2e33'],
  },
];

export function normalizeUniformColorId(value: unknown): UniformColorId {
  if (value === 'desert' || value === 'woodland' || value === 'black_ops') {
    return value;
  }
  if (value === 'olive_drab') return 'woodland';
  if (value === 'charcoal') return 'black_ops';
  return 'desert';
}

export function clampPlayerNameInput(raw: string): {
  value: string;
  overflowed: boolean;
} {
  const normalized = raw.replace(/\s+/g, ' ');
  if (normalized.length > PLAYER_NAME_MAX_LENGTH) {
    return {
      value: normalized.slice(0, PLAYER_NAME_MAX_LENGTH),
      overflowed: true,
    };
  }
  return { value: normalized, overflowed: false };
}

export function validatePlayerName(raw: string): {
  valid: boolean;
  cleaned: string;
  error?: string;
} {
  const trimmed = raw.replace(/\s+/g, ' ').trim();
  if (trimmed.length > PLAYER_NAME_MAX_LENGTH) {
    return {
      valid: false,
      cleaned: trimmed.slice(0, PLAYER_NAME_MAX_LENGTH),
      error: `الحد الأقصى للاسم ${PLAYER_NAME_MAX_LENGTH} أحرف فقط`,
    };
  }
  const cleaned = trimmed.slice(0, PLAYER_NAME_MAX_LENGTH);
  if (cleaned.length < 2) {
    return {
      valid: false,
      cleaned,
      error: 'يرجى كتابة اسم الجندي (حرفين على الأقل)',
    };
  }
  return { valid: true, cleaned };
}

export function validateRoomName(raw: string): {
  valid: boolean;
  cleaned: string;
  error?: string;
} {
  const cleaned = raw.replace(/\s+/g, ' ').trim().slice(0, 28);
  if (cleaned.length === 0) {
    return {
      valid: false,
      cleaned,
      error: 'يرجى كتابة اسم الغرفة قبل المتابعة',
    };
  }
  if (cleaned.length < 2) {
    return {
      valid: false,
      cleaned,
      error: 'اسم الغرفة قصير جداً (حرفان على الأقل)',
    };
  }
  return { valid: true, cleaned };
}

export interface RawFirebaseRoomRecord {
  name?: unknown;
  createdAt?: unknown;
  maxPlayers?: unknown;
  emptySince?: unknown;
  hostId?: unknown;
  match?: {
    matchStartTime?: unknown;
    durationSec?: unknown;
    roundNumber?: unknown;
    endedAt?: unknown;
  } | null;
  players?: Record<string, { team?: unknown; updatedAt?: unknown } | null> | null;
}

export function parseFirebaseRooms(
  rawRooms: Record<string, RawFirebaseRoomRecord> | null | undefined,
  nowMs: number
): {
  activeRooms: MultiplayerRoomSummary[];
  expiredRoomIds: string[];
  newlyEmptyRoomIds: string[];
} {
  if (!rawRooms || typeof rawRooms !== 'object') {
    return { activeRooms: [], expiredRoomIds: [], newlyEmptyRoomIds: [] };
  }

  const activeRooms: MultiplayerRoomSummary[] = [];
  const expiredRoomIds: string[] = [];
  const newlyEmptyRoomIds: string[] = [];

  for (const [id, rec] of Object.entries(rawRooms)) {
    if (!rec || typeof rec !== 'object') continue;
    const roomName =
      typeof rec.name === 'string' ? rec.name.trim() : '';
    if (!roomName) continue;

    const playersObj =
      rec.players && typeof rec.players === 'object' ? rec.players : {};
    const activePlayerEntries = Object.entries(playersObj).filter(([, p]) => {
      if (!p || typeof p !== 'object') return false;
      if (typeof p.updatedAt === 'number' && nowMs - p.updatedAt > PLAYER_STALE_TIMEOUT_MS) {
        return false;
      }
      return true;
    });

    const playerCount = activePlayerEntries.length;
    let blueCount = 0;
    let redCount = 0;
    for (const [, p] of activePlayerEntries) {
      if (p?.team === 'red') redCount += 1;
      else blueCount += 1;
    }
    const emptySince =
      typeof rec.emptySince === 'number' ? rec.emptySince : null;
    const createdAt =
      typeof rec.createdAt === 'number' ? rec.createdAt : nowMs;
    const maxPlayers =
      typeof rec.maxPlayers === 'number' && rec.maxPlayers > 0
        ? Math.min(ROOM_MAX_PLAYERS, rec.maxPlayers)
        : ROOM_MAX_PLAYERS;
    const hostId = typeof rec.hostId === 'string' ? rec.hostId : '';
    const matchStartTime =
      rec.match && typeof rec.match.matchStartTime === 'number'
        ? rec.match.matchStartTime
        : createdAt;

    if (playerCount === 0) {
      if (emptySince === null) {
        newlyEmptyRoomIds.push(id);
      }
      if (EMPTY_ROOM_DELETE_DELAY_MS <= 0 || (emptySince !== null && nowMs - emptySince >= EMPTY_ROOM_DELETE_DELAY_MS)) {
        expiredRoomIds.push(id);
        continue;
      }
    }

    activeRooms.push({
      id,
      name: roomName,
      createdAt,
      maxPlayers,
      playerCount,
      blueCount,
      redCount,
      emptySince,
      hostId,
      matchStartTime,
    });
  }

  activeRooms.sort((a, b) => b.createdAt - a.createdAt);
  return { activeRooms, expiredRoomIds, newlyEmptyRoomIds };
}

export function canJoinRoom(room: MultiplayerRoomSummary): boolean {
  const effectiveMax = Math.min(ROOM_MAX_PLAYERS, room.maxPlayers || ROOM_MAX_PLAYERS);
  if (room.playerCount >= effectiveMax) return false;
  if (
    typeof room.blueCount === 'number' &&
    typeof room.redCount === 'number' &&
    room.blueCount >= TEAM_MAX_PLAYERS &&
    room.redCount >= TEAM_MAX_PLAYERS
  ) {
    return false;
  }
  return true;
}

export function getWeaponBaseDamage(weaponId: WeaponId): number {
  switch (weaponId) {
    case 'kar98k':
      return 90;
    case 'awp':
      return 95;
    case 'm24':
      return 84;
    case 'kar98_bolt':
      return 82;
    case 'm14':
      return 52;
    case 'm1garand':
      return 42;
    case 'groza':
      return 38;
    case 'ak47':
      return 36;
    case 'scarl':
      return 34;
    case 'an94':
      return 33;
    case 'g36':
      return 31;
    case 'm9':
      return 24;
    case 'thompson':
      return 22;
    case 'mini_uzi':
    case 'mg42':
    case 'm1873':
      return 18;
    case 'm1014':
      return 16;
    case 'bazooka':
    case 'at4':
      return 120;
    case 'jokr':
      return 150;
    default:
      return 22;
  }
}

export function getWeaponSoldierClass(weaponId: WeaponId): SoldierClassId {
  switch (weaponId) {
    case 'bazooka':
    case 'at4':
    case 'jokr':
      return 'bazooka';
    case 'mg42':
      return 'mg42';
    case 'kar98k':
    case 'awp':
    case 'm24':
    case 'kar98_bolt':
    case 'm14':
      return 'kar98k';
    default:
      return 'thompson';
  }
}

/**
 * Ballistics & Damage Matrix against armored vehicles and aircraft:
 * - Standard rounds (AR/SMG/Pistol/Shotgun): 0 damage vs M1 Abrams tank (richochet sparks),
 *   negligible/minimal vs armored Humvee & trucks.
 * - Heavy caliber & sniper rifles (M249 SAW, M14, Barrett M82, AWP, M24, Kar98):
 *   moderate armor-piercing damage vs Humvee/trucks/aircraft; only .50 BMG Barrett chips tank armor.
 * - Explosives (RPG-7, JOKR, Tank 120mm): full splash & direct-hit anti-armor destruction.
 */
export function computeVehicleBulletDamage(
  weaponId: WeaponId,
  vehicleKind: GroundVehicleKind | 'aircraft'
): number {
  if (weaponId === 'bazooka' || weaponId === 'at4') {
    return vehicleKind === 'tank' ? 140 : 185;
  }
  if (weaponId === 'jokr') {
    return vehicleKind === 'tank' ? 210 : 260;
  }

  if (vehicleKind === 'tank') {
    // Only .50 BMG anti-materiel sniper slightly chips heavy composite armor; bullets bounce off with sparks
    return weaponId === 'kar98k' ? 8 : 0;
  }

  // Humvee (jeep), drone_truck, tanker, cargo, and aircraft
  switch (weaponId) {
    case 'kar98k':
      return 44;
    case 'awp':
      return 34;
    case 'm24':
      return 26;
    case 'kar98_bolt':
      return 24;
    case 'm14':
      return 18;
    case 'mg42':
      return 10;
    case 'ak47':
    case 'groza':
      return 3;
    case 'm1garand':
    case 'scarl':
    case 'an94':
    case 'g36':
      return 2;
    case 'thompson':
    case 'mini_uzi':
    case 'm9':
    case 'm1014':
    case 'm1873':
    default:
      return 0;
  }
}

export function computeSoldierHitDamage(
  weaponId: WeaponId,
  hitZone: HitZone
): number {
  if (hitZone === 'head') {
    return SOLDIER_MAX_HP;
  }
  const base = getWeaponBaseDamage(weaponId);
  if (hitZone === 'limbs') {
    return Math.max(1, Math.round(base * 0.5));
  }
  return base;
}

export function getVehicleMaxHp(kind: GroundVehicleKind | 'aircraft'): number {
  if (kind === 'jeep') return 300;
  if (kind === 'drone_truck') return 380;
  if (kind === 'aircraft') return 500;
  return 400; // tank, tanker, cargo
}

export type VehicleDamageStage = 'healthy' | 'smoke' | 'fire' | 'destroyed';

export function getVehicleDamageStage(
  hp: number,
  maxHp: number
): {
  stage: VehicleDamageStage;
  ratio: number;
  speedScale: number;
} {
  if (hp <= 0 || maxHp <= 0) {
    return { stage: 'destroyed', ratio: 0, speedScale: 0 };
  }
  const ratio = Math.max(0, Math.min(1, hp / maxHp));
  if (ratio < 0.3) {
    return { stage: 'fire', ratio, speedScale: 0.72 };
  }
  if (ratio < 0.6) {
    return { stage: 'smoke', ratio, speedScale: 1.0 };
  }
  return { stage: 'healthy', ratio, speedScale: 1.0 };
}

export function computeBlastDamage(
  distanceMeters: number,
  maxDamage = 135,
  blastRadius = PROXIMITY_BLAST_RADIUS,
  soldierInstantKillRadius = 0
): number {
  if (distanceMeters < 0 || distanceMeters >= blastRadius) return 0;
  if (soldierInstantKillRadius > 0 && distanceMeters < soldierInstantKillRadius) {
    return SOLDIER_MAX_HP;
  }
  return Math.max(
    0,
    Math.round(maxDamage * (1 - distanceMeters / blastRadius))
  );
}

export function normalizePlayerStance(
  rawStance: unknown,
  crouching = false,
  prone = false
): SoldierStance {
  if (rawStance === 'prone') return 'prone';
  if (rawStance === 'crouch') return 'crouch';
  if (rawStance === 'stand') return 'stand';
  if (prone) return 'prone';
  if (crouching) return 'crouch';
  return 'stand';
}

/**
 * Evaluates a ray/segment against a 3-zone anatomical soldier hitbox:
 * - head: sphere around helmet/head (lethal 100% headshot)
 * - torso: central chest/abdomen cylinder (100% weapon damage)
 * - limbs: outer arms/shoulders & legs/feet (50% weapon damage)
 * Supports Standing (1.8m), Crouching (height * 0.65), and Prone (0.4m low collider).
 */
export function evaluateSoldierSegmentHit(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  maxDist: number,
  soldierEyeX: number,
  soldierEyeY: number,
  soldierEyeZ: number,
  crouching: boolean,
  stance?: SoldierStance
): { distance: number; zone: HitZone } | null {
  const feetY = soldierEyeY - 1.72;
  const effectiveStance = stance ?? (crouching ? 'crouch' : 'stand');

  if (effectiveStance === 'prone') {
    const proneHeadY = feetY + 0.25;
    const headRadius = 0.21;
    const hcx = soldierEyeX - ox;
    const hcy = proneHeadY - oy;
    const hcz = soldierEyeZ - oz;
    const hProj = hcx * dx + hcy * dy + hcz * dz;
    let bestDist = maxDist;
    let bestZone: HitZone | null = null;

    if (hProj > 0.35 && hProj < bestDist) {
      const px = ox + dx * hProj - soldierEyeX;
      const py = oy + dy * hProj - proneHeadY;
      const pz = oz + dz * hProj - soldierEyeZ;
      if (px * px + py * py + pz * pz <= headRadius * headRadius) {
        bestDist = hProj;
        bestZone = 'head';
      }
    }

    const colDx = soldierEyeX - ox;
    const colDz = soldierEyeZ - oz;
    const horizLenSq = dx * dx + dz * dz;
    const colProj = horizLenSq > 1e-5 ? (colDx * dx + colDz * dz) / horizLenSq : hProj;

    if (colProj > 0.35 && colProj < bestDist) {
      const hitX = ox + dx * colProj;
      const hitY = oy + dy * colProj;
      const hitZ = oz + dz * colProj;
      const radialDist = Math.hypot(hitX - soldierEyeX, hitZ - soldierEyeZ);
      // Prone collider height = 0.40m (feetY .. feetY + 0.42m)
      if (hitY >= feetY - 0.04 && hitY <= feetY + 0.42) {
        if (radialDist <= 0.42) {
          bestDist = colProj;
          bestZone = 'torso';
        } else if (radialDist <= 0.72) {
          bestDist = colProj;
          bestZone = 'limbs';
        }
      }
    }
    return bestZone ? { distance: bestDist, zone: bestZone } : null;
  }

  const heightScale = effectiveStance === 'crouch' ? 0.65 : 1.0;

  // Approximate anatomical heights from ground (soldier total height ~1.80m standing, *0.65 crouch)
  const legTopY = feetY + 0.86 * heightScale;
  const torsoTopY = feetY + 1.44 * heightScale;
  const headCenterY = feetY + (effectiveStance === 'crouch' ? 1.12 : 1.62);
  const headRadius = 0.22;

  // 1. Check Head sphere first (smallest, highest priority if ray pierces head)
  const hcx = soldierEyeX - ox;
  const hcy = headCenterY - oy;
  const hcz = soldierEyeZ - oz;
  const hProj = hcx * dx + hcy * dy + hcz * dz;
  let bestDist = maxDist;
  let bestZone: HitZone | null = null;

  if (hProj > 0.35 && hProj < bestDist) {
    const px = ox + dx * hProj - soldierEyeX;
    const py = oy + dy * hProj - headCenterY;
    const pz = oz + dz * hProj - soldierEyeZ;
    if (px * px + py * py + pz * pz <= headRadius * headRadius) {
      bestDist = hProj;
      bestZone = 'head';
    }
  }

  // 2. Check Torso / Arms / Legs along vertical column at ray closest approach
  const colDx = soldierEyeX - ox;
  const colDz = soldierEyeZ - oz;
  const horizLenSq = dx * dx + dz * dz;
  let colProj = hProj;
  if (horizLenSq > 1e-5) {
    colProj = (colDx * dx + colDz * dz) / horizLenSq;
  }

  if (colProj > 0.35 && colProj < bestDist) {
    const hitX = ox + dx * colProj;
    const hitY = oy + dy * colProj;
    const hitZ = oz + dz * colProj;
    const radialDist = Math.hypot(hitX - soldierEyeX, hitZ - soldierEyeZ);

    if (hitY >= feetY - 0.04 && hitY <= torsoTopY + 0.05) {
      if (hitY >= legTopY) {
        // Upper body: central chest (torso) vs outer lateral arms (limbs)
        if (radialDist <= 0.27) {
          bestDist = colProj;
          bestZone = 'torso';
        } else if (radialDist <= 0.52) {
          bestDist = colProj;
          bestZone = 'limbs';
        }
      } else if (radialDist <= 0.34) {
        // Lower body: legs & feet (limbs)
        bestDist = colProj;
        bestZone = 'limbs';
      }
    }
  }

  return bestZone ? { distance: bestDist, zone: bestZone } : null;
}

export function lerpAngleRadians(a: number, b: number, t: number): number {
  const diff = Math.atan2(Math.sin(b - a), Math.cos(b - a));
  return a + diff * Math.max(0, Math.min(1, t));
}

export function toSimpleFirebaseAnimState(
  state: SoldierAnimState | string | undefined,
  hp = 100
): FirebaseSimpleAnimState {
  if (hp <= 0 || state === 'death') return 'death';
  if (
    state === 'crouch' ||
    state === 'crouch_walk' ||
    state === 'crouch_aim' ||
    state === 'crouch_idle'
  ) {
    return 'crouch';
  }
  if (state === 'aim' || state === 'aim_idle' || state === 'reload') {
    return 'aim';
  }
  if (state === 'run' || state === 'walk' || state === 'jump') {
    return 'run';
  }
  return 'idle';
}

export function normalizeFirebaseAnimState(
  raw: unknown,
  hp = 100
): FirebaseSimpleAnimState {
  if (hp <= 0) return 'death';
  const s = typeof raw === 'string' ? raw.trim().toLowerCase() : 'idle';
  if (s === 'death') return 'death';
  if (s === 'crouch' || s === 'crouch_idle' || s === 'crouch_walk' || s === 'crouch_aim') {
    return 'crouch';
  }
  if (s === 'aim' || s === 'aim_idle' || s === 'fire' || s === 'reload') {
    return 'aim';
  }
  if (s === 'run' || s === 'walk' || s === 'sprint' || s === 'jump') {
    return 'run';
  }
  return 'idle';
}

export function resolveRemoteSoldierAnimState(input: {
  animState?: unknown;
  hp: number;
  crouching: boolean;
  aiming: boolean;
  speed: number;
  sprinting: boolean;
}): SoldierAnimState {
  if (input.hp <= 0) return 'death';
  const simple = normalizeFirebaseAnimState(input.animState, input.hp);
  if (simple === 'death') return 'death';

  const isMoving = input.speed > 0.35;
  if (simple === 'crouch' || input.crouching) {
    if (isMoving) return 'crouch_walk';
    if (input.aiming) return 'crouch_aim';
    return 'crouch';
  }
  if (simple === 'aim' || (input.aiming && !isMoving)) {
    return isMoving ? 'walk' : 'aim';
  }
  if (simple === 'run' || isMoving) {
    return input.sprinting || input.speed > 3.5 ? 'run' : 'walk';
  }
  return 'idle';
}

export const FOOTSTEP_LIGHT_WEAPON_MAX_DIST_M = 70;
export const VEHICLE_DRONE_MAX_DIST_M = 180;
export const HEAVY_EXPLOSION_AC130_MAX_DIST_M = 500;

export function getSoundSpatialProfile(soundType: SpatialSoundType): {
  refDistance: number;
  maxDistance: number;
  rolloffFactor: number;
} {
  switch (soundType) {
    case 'footstep_sand':
    case 'footstep_asphalt':
    case 'gun_thompson':
    case 'gun_m1garand':
    case 'gun_kar98k':
    case 'gun_mg42':
    case 'gun_pistol':
    case 'gun_shotgun':
    case 'gun_sniper':
    case 'gun_smg':
      return {
        refDistance: 4.5,
        maxDistance: FOOTSTEP_LIGHT_WEAPON_MAX_DIST_M,
        rolloffFactor: 1.4,
      };
    case 'gun_heavy':
    case 'smoke':
    case 'drone_launch':
      return {
        refDistance: 12,
        maxDistance: VEHICLE_DRONE_MAX_DIST_M,
        rolloffFactor: 1.1,
      };
    case 'tank_cannon':
    case 'rocket_bazooka':
    case 'rocket_jokr':
    case 'explosion':
    case 'explosion_heavy':
    case 'ac130_25mm':
    case 'ac130_40mm':
    case 'ac130_105mm':
    case 'flares':
    default:
      return {
        refDistance: 28,
        maxDistance: HEAVY_EXPLOSION_AC130_MAX_DIST_M,
        rolloffFactor: 0.85,
      };
  }
}

export function shouldPlayRemoteSoundEvent(
  listenerX: number,
  listenerY: number,
  listenerZ: number,
  soundX: number,
  soundY: number,
  soundZ: number,
  soundType: SpatialSoundType
): { audible: boolean; distance: number; maxDistance: number } {
  const { maxDistance } = getSoundSpatialProfile(soundType);
  if (
    !Number.isFinite(listenerX) ||
    !Number.isFinite(listenerY) ||
    !Number.isFinite(listenerZ) ||
    !Number.isFinite(soundX) ||
    !Number.isFinite(soundY) ||
    !Number.isFinite(soundZ)
  ) {
    return { audible: false, distance: Infinity, maxDistance };
  }
  const distance = Math.hypot(
    soundX - listenerX,
    soundY - listenerY,
    soundZ - listenerZ
  );
  return {
    audible: distance <= maxDistance,
    distance,
    maxDistance,
  };
}

export function formatKillFeedText(killerName: string, victimName: string): string {
  const killer = (killerName || 'مجهول').trim() || 'مجهول';
  const victim = (victimName || 'لاعب').trim() || 'لاعب';
  return `${killer} 🔫 ${victim}`;
}

export function pruneExpiredKillFeed<T extends { createdAt: number }>(
  items: ReadonlyArray<T>,
  nowMs: number,
  ttlMs = KILL_FEED_DURATION_MS
): T[] {
  return items.filter(
    (item) => Number.isFinite(item.createdAt) && nowMs - item.createdAt < ttlMs
  );
}

export function normalizeTeamId(raw: unknown): TeamId {
  return raw === 'red' ? 'red' : 'blue';
}

export function getPingTier(pingMs: number | null): {
  bars: number;
  hex: string;
  label: string;
} {
  if (pingMs === null || !Number.isFinite(pingMs)) {
    return { bars: 3, hex: '#A8B0A0', label: '-- ms' };
  }
  const rounded = Math.max(1, Math.round(pingMs));
  if (rounded < 80) {
    return { bars: 4, hex: '#22C55E', label: `${rounded} ms` };
  }
  if (rounded <= 150) {
    return { bars: 3, hex: '#EAB308', label: `${rounded} ms` };
  }
  return { bars: 1, hex: '#EF4444', label: `${rounded} ms` };
}

export function countTeamPlayers(
  players: Record<string, { team?: unknown } | null | undefined> | null | undefined,
  excludePlayerId?: string
): { blueCount: number; redCount: number } {
  let blueCount = 0;
  let redCount = 0;
  if (!players || typeof players !== 'object') {
    return { blueCount: 0, redCount: 0 };
  }
  for (const [pid, p] of Object.entries(players)) {
    if (!p || typeof p !== 'object') continue;
    if (excludePlayerId && pid === excludePlayerId) continue;
    if (p.team === 'red') redCount += 1;
    else blueCount += 1;
  }
  return { blueCount, redCount };
}

export function assignAutoBalanceTeam(
  players: Record<string, { team?: unknown } | null | undefined> | null | undefined,
  joiningPlayerId: string
): TeamId {
  const existing = players?.[joiningPlayerId];
  if (existing && (existing.team === 'blue' || existing.team === 'red')) {
    return existing.team;
  }
  const { blueCount, redCount } = countTeamPlayers(players, joiningPlayerId);
  if (blueCount === 0 && redCount === 0) return 'blue';
  if (blueCount > redCount && redCount < TEAM_MAX_PLAYERS) return 'red';
  if (redCount > blueCount && blueCount < TEAM_MAX_PLAYERS) return 'blue';
  if (blueCount <= redCount && blueCount < TEAM_MAX_PLAYERS) return 'blue';
  return redCount < TEAM_MAX_PLAYERS ? 'red' : 'blue';
}

export function canSwitchTeam(
  myTeam: TeamId,
  blueCount: number,
  redCount: number
): { allowed: boolean; targetTeam: TeamId; reason?: string } {
  const targetTeam: TeamId = myTeam === 'blue' ? 'red' : 'blue';
  const myCount = myTeam === 'blue' ? blueCount : redCount;
  const targetCount = targetTeam === 'blue' ? blueCount : redCount;
  if (targetCount >= TEAM_MAX_PLAYERS) {
    return {
      allowed: false,
      targetTeam,
      reason: 'لا يمكن التبديل: الفريق المستهدف مكتمل العدد (10/10)',
    };
  }
  if (targetCount > myCount) {
    return {
      allowed: false,
      targetTeam,
      reason: 'لا يمكن التبديل لأن الفريق المستهدف يضم عدداً أكبر من اللاعبين حالياً',
    };
  }
  return { allowed: true, targetTeam };
}

export function isFriendlyFire(
  teamA: TeamId | null | undefined,
  teamB: TeamId | null | undefined
): boolean {
  if (!teamA || !teamB) return false;
  return teamA === teamB;
}

export function createInitialCapturePoints(nowMs = Date.now()): CapturePointsMap {
  return {
    A: {
      id: 'A',
      owner: 'neutral',
      progress: 0,
      capturingTeam: null,
      contested: false,
      updatedAt: nowMs,
    },
    B: {
      id: 'B',
      owner: 'neutral',
      progress: 0,
      capturingTeam: null,
      contested: false,
      updatedAt: nowMs,
    },
    C: {
      id: 'C',
      owner: 'neutral',
      progress: 0,
      capturingTeam: null,
      contested: false,
      updatedAt: nowMs,
    },
  };
}

export function normalizeCapturePoints(
  raw: Partial<Record<CapturePointId, Partial<CapturePointState> | null>> | null | undefined,
  nowMs = Date.now()
): CapturePointsMap {
  const base = createInitialCapturePoints(nowMs);
  if (!raw || typeof raw !== 'object') return base;
  for (const id of ['A', 'B', 'C'] as const) {
    const item = raw[id];
    if (!item || typeof item !== 'object') continue;
    const owner: CaptureOwner =
      item.owner === 'blue' || item.owner === 'red' ? item.owner : 'neutral';
    const capturingTeam: TeamId | null =
      item.capturingTeam === 'blue' || item.capturingTeam === 'red'
        ? item.capturingTeam
        : null;
    const progress =
      typeof item.progress === 'number' && Number.isFinite(item.progress)
        ? Math.max(0, Math.min(100, item.progress))
        : owner === 'neutral'
          ? 0
          : 100;
    base[id] = {
      id,
      owner,
      progress,
      capturingTeam,
      contested: Boolean(item.contested),
      updatedAt:
        typeof item.updatedAt === 'number' && Number.isFinite(item.updatedAt)
          ? item.updatedAt
          : nowMs,
    };
  }
  return base;
}

export function isSpawnPointAvailable(
  spawnId: SpawnPointId,
  myTeam: TeamId,
  capturePoints: CapturePointsMap
): boolean {
  if (spawnId === 'blue_base') return myTeam === 'blue';
  if (spawnId === 'red_base') return myTeam === 'red';
  return capturePoints[spawnId]?.owner === myTeam;
}

export interface CaptureZoneCompletion {
  pointId: CapturePointId;
  capturedBy: TeamId;
  beneficiaryPlayerIds: string[];
}

export function stepCapturePoints(
  current: CapturePointsMap,
  players: ReadonlyArray<{
    id: string;
    team: TeamId;
    x: number;
    z: number;
    hp: number;
    isDeployed: boolean;
  }>,
  pointCoords: Record<CapturePointId, { x: number; z: number }>,
  dtSec: number,
  nowMs: number
): {
  next: CapturePointsMap;
  changed: boolean;
  completions: CaptureZoneCompletion[];
} {
  const ratePerSec = 100 / CAPTURE_DURATION_SEC; // 10%/s => 10s capture
  const radiusSq = CAPTURE_RADIUS_M * CAPTURE_RADIUS_M;
  const next: CapturePointsMap = {
    A: { ...current.A },
    B: { ...current.B },
    C: { ...current.C },
  };
  let changed = false;
  const completions: CaptureZoneCompletion[] = [];

  for (const pid of ['A', 'B', 'C'] as const) {
    const coord = pointCoords[pid];
    const blueIds: string[] = [];
    const redIds: string[] = [];
    for (const p of players) {
      if (!p.isDeployed || p.hp <= 0) continue;
      const dx = p.x - coord.x;
      const dz = p.z - coord.z;
      if (dx * dx + dz * dz <= radiusSq) {
        if (p.team === 'blue') blueIds.push(p.id);
        else redIds.push(p.id);
      }
    }

    const pt = next[pid];
    const bluePresent = blueIds.length;
    const redPresent = redIds.length;

    if (bluePresent > 0 && redPresent > 0 && bluePresent === redPresent) {
      if (!pt.contested) {
        pt.contested = true;
        pt.updatedAt = nowMs;
        changed = true;
      }
      continue;
    }

    if (pt.contested) {
      pt.contested = false;
      changed = true;
    }

    if (bluePresent === 0 && redPresent === 0) {
      // Decay incomplete neutral/enemy capture progress gently if nobody is inside
      if (pt.owner === 'neutral' && pt.progress > 0 && pt.progress < 100) {
        pt.progress = Math.max(0, pt.progress - ratePerSec * 0.35 * dtSec);
        if (pt.progress <= 0.01) {
          pt.progress = 0;
          pt.capturingTeam = null;
        }
        pt.updatedAt = nowMs;
        changed = true;
      }
      continue;
    }

    const dominantTeam: TeamId = bluePresent > redPresent ? 'blue' : 'red';
    const dominantIds = dominantTeam === 'blue' ? blueIds : redIds;
    const netDelta = Math.abs(bluePresent - redPresent);
    const speedMultiplier = Math.min(1.6, 1 + (netDelta - 1) * 0.2);

    if (pt.owner === dominantTeam) {
      if (pt.progress < 100 || pt.capturingTeam !== dominantTeam) {
        pt.progress = Math.min(100, pt.progress + ratePerSec * speedMultiplier * dtSec);
        pt.capturingTeam = dominantTeam;
        pt.updatedAt = nowMs;
        changed = true;
      }
      continue;
    }

    // Either neutral or held by enemy team
    if (pt.owner === 'neutral') {
      if (pt.capturingTeam === null || pt.capturingTeam === dominantTeam) {
        pt.capturingTeam = dominantTeam;
        pt.progress = Math.min(100, pt.progress + ratePerSec * speedMultiplier * dtSec);
        pt.updatedAt = nowMs;
        changed = true;
        if (pt.progress >= 100) {
          pt.owner = dominantTeam;
          pt.progress = 100;
          completions.push({
            pointId: pid,
            capturedBy: dominantTeam,
            beneficiaryPlayerIds: dominantIds,
          });
        }
      } else {
        // Push opposing neutral progress back toward 0 first
        pt.progress = Math.max(0, pt.progress - ratePerSec * speedMultiplier * dtSec);
        if (pt.progress <= 0.01) {
          pt.progress = 0;
          pt.capturingTeam = dominantTeam;
        }
        pt.updatedAt = nowMs;
        changed = true;
      }
    } else {
      // Currently held by the enemy -> neutralize down to 0 first
      pt.progress = Math.max(0, pt.progress - ratePerSec * speedMultiplier * dtSec);
      pt.capturingTeam = dominantTeam;
      pt.updatedAt = nowMs;
      changed = true;
      if (pt.progress <= 0.01) {
        pt.owner = 'neutral';
        pt.progress = 0;
      }
    }
  }

  return { next, changed, completions };
}

export function computePlayerScore(kills: number, captures: number): number {
  const k = Number.isFinite(kills) && kills > 0 ? Math.round(kills) : 0;
  const c = Number.isFinite(captures) && captures > 0 ? Math.round(captures) : 0;
  return k * 100 + c * 200;
}

export function computeMatchRemainingSec(
  matchStartTime: number | undefined,
  nowMs: number,
  durationSec = MATCH_DURATION_SEC
): number {
  if (typeof matchStartTime !== 'number' || !Number.isFinite(matchStartTime)) {
    return durationSec;
  }
  const elapsedSec = Math.max(0, (nowMs - matchStartTime) / 1000);
  return Math.max(0, Math.ceil(durationSec - elapsedSec));
}

export function formatMatchClock(remainingSec: number): string {
  const safe = Math.max(0, Math.floor(remainingSec));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function buildScoreboardEntries(
  allPlayers: Record<string, SyncedPlayerState | null | undefined>,
  localPlayerId: string
): MultiplayerScoreboardEntry[] {
  const out: MultiplayerScoreboardEntry[] = [];
  for (const [pid, player] of Object.entries(allPlayers)) {
    if (!player || typeof player !== 'object') continue;
    const team = normalizeTeamId(player.team);
    const kills =
      typeof player.kills === 'number' && Number.isFinite(player.kills) && player.kills >= 0
        ? Math.round(player.kills)
        : 0;
    const deaths =
      typeof player.deaths === 'number' && Number.isFinite(player.deaths) && player.deaths >= 0
        ? Math.round(player.deaths)
        : 0;
    const captures =
      typeof player.captures === 'number' && Number.isFinite(player.captures) && player.captures >= 0
        ? Math.round(player.captures)
        : 0;
    const score =
      typeof player.score === 'number' && Number.isFinite(player.score) && player.score >= 0
        ? Math.round(player.score)
        : computePlayerScore(kills, captures);
    const pingMs =
      typeof player.pingMs === 'number' && Number.isFinite(player.pingMs)
        ? Math.max(1, Math.round(player.pingMs))
        : null;
    const name =
      typeof player.name === 'string' && player.name.trim().length > 0
        ? player.name.trim().slice(0, PLAYER_NAME_MAX_LENGTH)
        : 'جندي';
    const isDeployed = player.isDeployed === undefined ? true : Boolean(player.isDeployed);
    const alive = isDeployed && (typeof player.hp === 'number' ? player.hp > 0 : true);

    out.push({
      id: pid,
      name,
      team,
      alive,
      isDeployed,
      kills,
      deaths,
      captures,
      score,
      pingMs,
      weaponId: player.weaponId || 'thompson',
      isLocal: pid === localPlayerId,
    });
  }
  out.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (b.kills !== a.kills) return b.kills - a.kills;
    if (a.deaths !== b.deaths) return a.deaths - b.deaths;
    if (a.isLocal !== b.isLocal) return a.isLocal ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
  return out;
}

export function buildTeamScoreboard(entries: ReadonlyArray<MultiplayerScoreboardEntry>): {
  blue: MultiplayerScoreboardEntry[];
  red: MultiplayerScoreboardEntry[];
  blueTotalKills: number;
  redTotalKills: number;
} {
  const blue: MultiplayerScoreboardEntry[] = [];
  const red: MultiplayerScoreboardEntry[] = [];
  let blueTotalKills = 0;
  let redTotalKills = 0;
  for (const e of entries) {
    if (e.team === 'red') {
      red.push(e);
      redTotalKills += e.kills;
    } else {
      blue.push(e);
      blueTotalKills += e.kills;
    }
  }
  return { blue, red, blueTotalKills, redTotalKills };
}

export interface MatchWinnerResult {
  winner: 'blue' | 'red' | 'draw';
  bluePoints: number;
  redPoints: number;
  blueKills: number;
  redKills: number;
  blueScore: number;
  redScore: number;
  winReason: 'score_limit' | 'domination' | 'time_score' | 'draw';
}

export const TOTAL_DOMINATION_DURATION_SEC = 20;

export function checkAllPointsCapturedWinner(
  capturePoints: CapturePointsMap
): TeamId | null {
  const a = capturePoints.A?.owner;
  const b = capturePoints.B?.owner;
  const c = capturePoints.C?.owner;
  if (a === 'blue' && b === 'blue' && c === 'blue') return 'blue';
  if (a === 'red' && b === 'red' && c === 'red') return 'red';
  return null;
}

export interface TotalDominationTransition {
  dominationTeam: TeamId | null;
  dominationEndsAt: number | null;
  shouldEndMatch: boolean;
  changed: boolean;
}

/**
 * Evaluates the 20-second Total Domination countdown state:
 * - Starts a 20s countdown when one team owns A, B, and C simultaneously.
 * - Cancels the countdown immediately if any point turns neutral or is lost.
 * - Triggers instant match victory once the countdown reaches 0.
 */
export function evaluateTotalDominationTransition(
  currentTeam: TeamId | null | undefined,
  currentEndsAt: number | null | undefined,
  capturePoints: CapturePointsMap,
  nowMs: number
): TotalDominationTransition {
  const sweepTeam = checkAllPointsCapturedWinner(capturePoints);
  const normTeam = currentTeam === 'blue' || currentTeam === 'red' ? currentTeam : null;
  const normEndsAt =
    typeof currentEndsAt === 'number' && Number.isFinite(currentEndsAt) && currentEndsAt > 0
      ? currentEndsAt
      : null;

  if (!sweepTeam) {
    return {
      dominationTeam: null,
      dominationEndsAt: null,
      shouldEndMatch: false,
      changed: normTeam !== null || normEndsAt !== null,
    };
  }

  if (normTeam === sweepTeam && normEndsAt !== null) {
    return {
      dominationTeam: sweepTeam,
      dominationEndsAt: normEndsAt,
      shouldEndMatch: nowMs >= normEndsAt,
      changed: false,
    };
  }

  return {
    dominationTeam: sweepTeam,
    dominationEndsAt: nowMs + TOTAL_DOMINATION_DURATION_SEC * 1000,
    shouldEndMatch: false,
    changed: true,
  };
}

export function computeDominationRemainingSec(
  dominationEndsAt: number | null | undefined,
  nowMs: number
): number {
  if (
    typeof dominationEndsAt !== 'number' ||
    !Number.isFinite(dominationEndsAt) ||
    dominationEndsAt <= 0
  ) {
    return 0;
  }
  return Math.max(0, Math.ceil((dominationEndsAt - nowMs) / 1000));
}

export function resolveMatchWinner(
  capturePoints: CapturePointsMap,
  entries: ReadonlyArray<MultiplayerScoreboardEntry>,
  scores?: { blueScore?: number; redScore?: number }
): MatchWinnerResult {
  let bluePoints = 0;
  let redPoints = 0;
  for (const id of ['A', 'B', 'C'] as const) {
    if (capturePoints[id]?.owner === 'blue') bluePoints += 1;
    else if (capturePoints[id]?.owner === 'red') redPoints += 1;
  }
  const { blueTotalKills, redTotalKills } = buildTeamScoreboard(entries);
  const hasExplicitScores =
    scores &&
    (typeof scores.blueScore === 'number' || typeof scores.redScore === 'number');
  const blueScore =
    typeof scores?.blueScore === 'number' && Number.isFinite(scores.blueScore)
      ? Math.max(0, Math.round(scores.blueScore))
      : 0;
  const redScore =
    typeof scores?.redScore === 'number' && Number.isFinite(scores.redScore)
      ? Math.max(0, Math.round(scores.redScore))
      : 0;

  let winner: 'blue' | 'red' | 'draw' = 'draw';
  let winReason: MatchWinnerResult['winReason'] = 'draw';

  if (bluePoints === 3) {
    winner = 'blue';
    winReason = 'domination';
  } else if (redPoints === 3) {
    winner = 'red';
    winReason = 'domination';
  } else if (blueScore >= TEAM_WIN_SCORE && blueScore > redScore) {
    winner = 'blue';
    winReason = 'score_limit';
  } else if (redScore >= TEAM_WIN_SCORE && redScore > blueScore) {
    winner = 'red';
    winReason = 'score_limit';
  } else if (hasExplicitScores && blueScore !== redScore) {
    winner = blueScore > redScore ? 'blue' : 'red';
    winReason = 'time_score';
  } else if (bluePoints !== redPoints) {
    winner = bluePoints > redPoints ? 'blue' : 'red';
    winReason = 'time_score';
  } else if (blueTotalKills !== redTotalKills) {
    winner = blueTotalKills > redTotalKills ? 'blue' : 'red';
    winReason = 'time_score';
  }

  return {
    winner,
    bluePoints,
    redPoints,
    blueKills: blueTotalKills,
    redKills: redTotalKills,
    blueScore,
    redScore,
    winReason,
  };
}

export function getTopThreeMvp(
  entries: ReadonlyArray<MultiplayerScoreboardEntry>
): MultiplayerScoreboardEntry[] {
  return [...entries]
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (b.kills !== a.kills) return b.kills - a.kills;
      if (b.captures !== a.captures) return b.captures - a.captures;
      return a.deaths - b.deaths;
    })
    .slice(0, 3);
}

