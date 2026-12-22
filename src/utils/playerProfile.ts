import {
  FpsLimit,
  GraphicsQuality,
  GraphicsSettingsConfig,
  LookSensitivity,
  MobileSettingsConfig,
  PostProcessingQuality,
  PurchasableVehicleId,
  ShadowQuality,
  SoldierClassId,
  UniformColorId,
  WeaponCamo,
  WeaponId,
  WeaponOptic,
} from '../types/controls';
import { normalizeUniformColorId } from '../multiplayer/roomLogic';

export const PROFILE_STORAGE_KEY = 'wwii_tactical_base_profile_v1';
export const DEFAULT_CURRENCY = 2500;
export const MP_KILL_CURRENCY_REWARD = 100;
export const MP_KILL_XP_REWARD = 50;

export const DEFAULT_PURCHASED_WEAPONS: WeaponId[] = [
  'ak47',
  'jokr',
  'at4',
  'bazooka',
  'm1garand',
  'scarl',
  'an94',
  'g36',
  'groza',
  'm14',
  'mg42',
  'kar98k',
  'awp',
  'm24',
  'kar98_bolt',
  'm1014',
  'm1873',
];
export const DEFAULT_PURCHASED_VEHICLES: PurchasableVehicleId[] = ['jeep'];

export const WEAPON_PRICES: Record<WeaponId, number> = {
  thompson: 0,
  m1garand: 0,
  m9: 150,
  mini_uzi: 280,
  m1873: 300,
  m1014: 340,
  ak47: 380,
  kar98_bolt: 390,
  g36: 410,
  kar98k: 450,
  scarl: 460,
  an94: 480,
  m14: 490,
  m24: 500,
  groza: 520,
  mg42: 550,
  awp: 620,
  bazooka: 650,
  at4: 0,
  jokr: 900,
};

export interface VehicleShopItem {
  id: PurchasableVehicleId;
  labelAr: string;
  subLabel: string;
  price: number;
}

export const VEHICLE_SHOP_CATALOG: ReadonlyArray<VehicleShopItem> = [
  { id: 'jeep', labelAr: 'جيب الاستطلاع', subLabel: '4x4 مسلح', price: 0 },
  { id: 'tank', labelAr: 'دبابة القتال', subLabel: 'مدفع 120mm', price: 750 },
  { id: 'drone_truck', labelAr: 'شاحنة المسيّرات', subLabel: 'إطلاق FPV', price: 950 },
  { id: 'aircraft', labelAr: 'مقاتلة F-16', subLabel: 'قصف وصواريخ', price: 1100 },
];

export const DEFAULT_MOBILE_SETTINGS: MobileSettingsConfig = {
  aimAssist: 'high',
  autoFire: true,
  hapticsEnabled: true,
  gyroAimEnabled: false,
};

export const DEFAULT_GRAPHICS_SETTINGS: GraphicsSettingsConfig = {
  quality: 'medium',
  fpsLimit: 60,
  shadowQuality: 'off',
  viewDistancePct: 72,
  fov: 90,
  postProcessing: 'medium',
  vsync: true,
};

export interface SavedPlayerProfile {
  playerName: string;
  hasConfirmedName: boolean;
  playerXp: number;
  bestScore: number;
  currency: number;
  weaponId: WeaponId;
  weaponCamo: WeaponCamo;
  weaponOptic: WeaponOptic;
  soldierClass: SoldierClassId;
  uniformColor: UniformColorId;
  hasArmor: boolean;
  hasBackpack: boolean;
  purchasedWeapons: WeaponId[];
  purchasedVehicles: PurchasableVehicleId[];
  lookSensitivity: LookSensitivity;
  cameraSensitivity?: number;
  masterVolume: number;
  graphicsQuality: GraphicsQuality;
  graphicsSettings: GraphicsSettingsConfig;
  mobileSettings: MobileSettingsConfig;
  updatedAt?: number;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const VALID_WEAPONS = new Set<WeaponId>(DEFAULT_PURCHASED_WEAPONS);

const VALID_VEHICLES = new Set<PurchasableVehicleId>([
  'jeep',
  'tank',
  'aircraft',
  'drone_truck',
]);

const VALID_CLASSES = new Set<SoldierClassId>([
  'thompson',
  'kar98k',
  'bazooka',
  'mg42',
]);

const VALID_CAMOS = new Set<WeaponCamo>([
  'classic',
  'desert',
  'olive',
  'carbon',
]);

const VALID_OPTICS = new Set<WeaponOptic>(['iron', 'reddot', 'scope2x']);

export function normalizeGraphicsSettings(
  raw: unknown,
  legacyQuality?: unknown
): GraphicsSettingsConfig {
  const baseQuality: GraphicsQuality =
    legacyQuality === 'ultra' ||
    legacyQuality === 'high' ||
    legacyQuality === 'medium' ||
    legacyQuality === 'low'
      ? legacyQuality
      : DEFAULT_GRAPHICS_SETTINGS.quality;

  if (!raw || typeof raw !== 'object') {
    return {
      ...DEFAULT_GRAPHICS_SETTINGS,
      quality: baseQuality,
      shadowQuality: 'off',
    };
  }

  const obj = raw as Record<string, unknown>;
  const quality: GraphicsQuality =
    obj.quality === 'ultra' ||
    obj.quality === 'high' ||
    obj.quality === 'medium' ||
    obj.quality === 'low'
      ? obj.quality
      : baseQuality;

  const fpsLimit: FpsLimit =
    obj.fpsLimit === 30 || obj.fpsLimit === 60 || obj.fpsLimit === 90
      ? obj.fpsLimit
      : DEFAULT_GRAPHICS_SETTINGS.fpsLimit;

  const shadowQuality: ShadowQuality =
    obj.shadowQuality === 'off' ||
    obj.shadowQuality === 'low' ||
    obj.shadowQuality === 'medium' ||
    obj.shadowQuality === 'high'
      ? obj.shadowQuality
      : DEFAULT_GRAPHICS_SETTINGS.shadowQuality;

  const postProcessing: PostProcessingQuality =
    obj.postProcessing === 'low' ||
    obj.postProcessing === 'medium' ||
    obj.postProcessing === 'high'
      ? obj.postProcessing
      : DEFAULT_GRAPHICS_SETTINGS.postProcessing;

  const viewDistancePct =
    typeof obj.viewDistancePct === 'number' && Number.isFinite(obj.viewDistancePct)
      ? Math.max(40, Math.min(100, Math.round(obj.viewDistancePct)))
      : DEFAULT_GRAPHICS_SETTINGS.viewDistancePct;

  const fov =
    typeof obj.fov === 'number' && Number.isFinite(obj.fov)
      ? Math.max(60, Math.min(110, Math.round(obj.fov)))
      : DEFAULT_GRAPHICS_SETTINGS.fov;

  const vsync =
    typeof obj.vsync === 'boolean' ? obj.vsync : DEFAULT_GRAPHICS_SETTINGS.vsync;

  return {
    quality,
    fpsLimit,
    shadowQuality,
    viewDistancePct,
    fov,
    postProcessing,
    vsync,
  };
}

export function normalizePurchasedWeapons(raw: unknown): WeaponId[] {
  const out = new Set<WeaponId>(DEFAULT_PURCHASED_WEAPONS);
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (typeof item === 'string' && VALID_WEAPONS.has(item as WeaponId)) {
        out.add(item as WeaponId);
      }
    }
  }
  return Array.from(out);
}

export function normalizePurchasedVehicles(raw: unknown): PurchasableVehicleId[] {
  const out = new Set<PurchasableVehicleId>(DEFAULT_PURCHASED_VEHICLES);
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (
        typeof item === 'string' &&
        VALID_VEHICLES.has(item as PurchasableVehicleId)
      ) {
        out.add(item as PurchasableVehicleId);
      }
    }
  }
  return Array.from(out);
}

export function createDefaultPlayerProfile(): SavedPlayerProfile {
  return {
    playerName: 'جندي_1944',
    hasConfirmedName: false,
    playerXp: 140,
    bestScore: 0,
    currency: DEFAULT_CURRENCY,
    weaponId: 'ak47',
    weaponCamo: 'classic',
    weaponOptic: 'iron',
    soldierClass: 'thompson',
    uniformColor: 'desert',
    hasArmor: true,
    hasBackpack: true,
    purchasedWeapons: [...DEFAULT_PURCHASED_WEAPONS],
    purchasedVehicles: [...DEFAULT_PURCHASED_VEHICLES],
    lookSensitivity: 'medium',
    cameraSensitivity: 1.0,
    masterVolume: 0.75,
    graphicsQuality: 'high',
    graphicsSettings: { ...DEFAULT_GRAPHICS_SETTINGS },
    mobileSettings: { ...DEFAULT_MOBILE_SETTINGS },
  };
}

export function normalizeSavedPlayerProfile(rawInput: unknown): SavedPlayerProfile {
  const fallback = createDefaultPlayerProfile();
  if (!rawInput || typeof rawInput !== 'object') return fallback;
  const raw = rawInput as Record<string, unknown>;

  const purchasedWeapons = normalizePurchasedWeapons(raw.purchasedWeapons);
  const weaponId =
    typeof raw.weaponId === 'string' && VALID_WEAPONS.has(raw.weaponId as WeaponId)
      ? (raw.weaponId as WeaponId)
      : fallback.weaponId;
  if (!purchasedWeapons.includes(weaponId)) {
    purchasedWeapons.push(weaponId);
  }

  const playerName =
    typeof raw.playerName === 'string' && raw.playerName.trim().length >= 2
      ? raw.playerName.replace(/\s+/g, ' ').trim().slice(0, 10)
      : fallback.playerName;

  const updatedAt =
    typeof raw.updatedAt === 'number' && Number.isFinite(raw.updatedAt) && raw.updatedAt > 0
      ? Math.round(raw.updatedAt)
      : undefined;

  return {
    playerName,
    hasConfirmedName:
      Boolean(raw.hasConfirmedName) && playerName.trim().length >= 2,
    playerXp:
      typeof raw.playerXp === 'number' && Number.isFinite(raw.playerXp) && raw.playerXp >= 0
        ? Math.round(raw.playerXp)
        : fallback.playerXp,
    bestScore:
      typeof raw.bestScore === 'number' && Number.isFinite(raw.bestScore) && raw.bestScore >= 0
        ? Math.round(raw.bestScore)
        : fallback.bestScore,
    currency:
      typeof raw.currency === 'number' && Number.isFinite(raw.currency) && raw.currency >= 0
        ? Math.round(raw.currency)
        : fallback.currency,
    weaponId,
    weaponCamo:
      typeof raw.weaponCamo === 'string' && VALID_CAMOS.has(raw.weaponCamo as WeaponCamo)
        ? (raw.weaponCamo as WeaponCamo)
        : fallback.weaponCamo,
    weaponOptic:
      typeof raw.weaponOptic === 'string' && VALID_OPTICS.has(raw.weaponOptic as WeaponOptic)
        ? (raw.weaponOptic as WeaponOptic)
        : fallback.weaponOptic,
    soldierClass:
      weaponId === 'at4'
        ? 'bazooka'
        : typeof raw.soldierClass === 'string' &&
            VALID_CLASSES.has(raw.soldierClass as SoldierClassId)
          ? (raw.soldierClass as SoldierClassId)
          : fallback.soldierClass,
    uniformColor: normalizeUniformColorId(raw.uniformColor),
    hasArmor:
      raw.hasArmor === undefined ? fallback.hasArmor : Boolean(raw.hasArmor),
    hasBackpack:
      raw.hasBackpack === undefined ? fallback.hasBackpack : Boolean(raw.hasBackpack),
    purchasedWeapons,
    purchasedVehicles: normalizePurchasedVehicles(raw.purchasedVehicles),
    lookSensitivity:
      raw.lookSensitivity === 'low' ||
      raw.lookSensitivity === 'medium' ||
      raw.lookSensitivity === 'high'
        ? raw.lookSensitivity
        : fallback.lookSensitivity,
    cameraSensitivity:
      typeof raw.cameraSensitivity === 'number' && Number.isFinite(raw.cameraSensitivity)
        ? Math.max(0.4, Math.min(2.2, raw.cameraSensitivity))
        : raw.lookSensitivity === 'low'
          ? 0.68
          : raw.lookSensitivity === 'high'
            ? 1.45
            : 1.0,
    masterVolume:
      typeof raw.masterVolume === 'number' && Number.isFinite(raw.masterVolume)
        ? Math.max(0, Math.min(1, raw.masterVolume))
        : fallback.masterVolume,
    graphicsQuality:
      raw.graphicsQuality === 'ultra' ||
      raw.graphicsQuality === 'high' ||
      raw.graphicsQuality === 'medium' ||
      raw.graphicsQuality === 'low'
        ? raw.graphicsQuality
        : fallback.graphicsQuality,
    graphicsSettings: normalizeGraphicsSettings(raw.graphicsSettings, raw.graphicsQuality),
    mobileSettings: {
      ...DEFAULT_MOBILE_SETTINGS,
      ...((raw.mobileSettings as Partial<MobileSettingsConfig> | undefined) || {}),
    },
    ...(updatedAt ? { updatedAt } : {}),
  };
}

/**
 * Merges local (localStorage / IndexedDB) and remote (Firebase RTDB) progress:
 * - Never loses XP, bestScore, or unlocked weapons/vehicles.
 * - Uses the newer timestamp for mutable preferences and coin balance after purchases.
 */
export function mergePlayerProgress(
  local: SavedPlayerProfile,
  remote: SavedPlayerProfile
): SavedPlayerProfile {
  const localTs = local.updatedAt ?? 0;
  const remoteTs = remote.updatedAt ?? 0;
  const remoteNewer = remoteTs > localTs;
  const primary = remoteNewer ? remote : local;
  const secondary = remoteNewer ? local : remote;

  const mergedWeapons = normalizePurchasedWeapons([
    ...local.purchasedWeapons,
    ...remote.purchasedWeapons,
  ]);
  const mergedVehicles = normalizePurchasedVehicles([
    ...local.purchasedVehicles,
    ...remote.purchasedVehicles,
  ]);

  const playerXp = Math.max(local.playerXp, remote.playerXp);
  const bestScore = Math.max(local.bestScore, remote.bestScore);
  const currency =
    localTs === remoteTs ? Math.max(local.currency, remote.currency) : primary.currency;
  const hasConfirmedName = primary.hasConfirmedName || secondary.hasConfirmedName;
  const playerName = primary.hasConfirmedName
    ? primary.playerName
    : secondary.hasConfirmedName
      ? secondary.playerName
      : primary.playerName;

  return {
    ...primary,
    playerName,
    hasConfirmedName,
    playerXp,
    bestScore,
    currency,
    purchasedWeapons: mergedWeapons,
    purchasedVehicles: mergedVehicles,
    updatedAt: Math.max(localTs, remoteTs) || undefined,
  };
}

export const PROFILE_IDB_NAME = 'wwii_player_progress_db';
export const PROFILE_IDB_STORE = 'profiles';
export const PROFILE_IDB_KEY = 'local_profile';

let profileIdbPromise: Promise<IDBDatabase | null> | null = null;

function openProfileIndexedDb(): Promise<IDBDatabase | null> {
  if (typeof globalThis === 'undefined' || !('indexedDB' in globalThis) || !globalThis.indexedDB) {
    return Promise.resolve(null);
  }
  if (profileIdbPromise) return profileIdbPromise;
  profileIdbPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const req = globalThis.indexedDB.open(PROFILE_IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(PROFILE_IDB_STORE)) {
          db.createObjectStore(PROFILE_IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => {
        profileIdbPromise = null;
        resolve(null);
      };
    } catch {
      profileIdbPromise = null;
      resolve(null);
    }
  });
  return profileIdbPromise;
}

export async function loadPlayerProfileFromIndexedDb(): Promise<SavedPlayerProfile | null> {
  const db = await openProfileIndexedDb();
  if (!db) return null;
  return new Promise<SavedPlayerProfile | null>((resolve) => {
    try {
      const tx = db.transaction(PROFILE_IDB_STORE, 'readonly');
      const req = tx.objectStore(PROFILE_IDB_STORE).get(PROFILE_IDB_KEY);
      req.onsuccess = () => {
        if (!req.result) {
          resolve(null);
          return;
        }
        resolve(normalizeSavedPlayerProfile(req.result));
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function savePlayerProfileToIndexedDb(
  profile: SavedPlayerProfile
): Promise<boolean> {
  const db = await openProfileIndexedDb();
  if (!db) return false;
  return new Promise<boolean>((resolve) => {
    try {
      const tx = db.transaction(PROFILE_IDB_STORE, 'readwrite');
      const req = tx.objectStore(PROFILE_IDB_STORE).put(profile, PROFILE_IDB_KEY);
      req.onsuccess = () => resolve(true);
      req.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

export function loadPlayerProfile(
  storage: Pick<StorageLike, 'getItem'> | null | undefined =
    typeof window !== 'undefined' ? window.localStorage : null
): SavedPlayerProfile {
  const fallback = createDefaultPlayerProfile();
  if (!storage) return fallback;
  try {
    const rawStr = storage.getItem(PROFILE_STORAGE_KEY);
    if (!rawStr) return fallback;
    const raw = JSON.parse(rawStr) as Record<string, unknown>;
    return normalizeSavedPlayerProfile(raw);
  } catch {
    return fallback;
  }
}

export function savePlayerProfileSync(
  profile: SavedPlayerProfile,
  storage: Pick<StorageLike, 'setItem'> | null | undefined =
    typeof window !== 'undefined' ? window.localStorage : null
): boolean {
  const isDefaultBrowserStorage =
    typeof window !== 'undefined' && storage === window.localStorage;
  if (isDefaultBrowserStorage) {
    void savePlayerProfileToIndexedDb(profile);
  }
  if (!storage) return false;
  try {
    storage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
    return true;
  } catch {
    return false;
  }
}

export function attemptPurchaseWeapon(
  currentCurrency: number,
  purchasedWeapons: ReadonlyArray<WeaponId>,
  weaponId: WeaponId
): {
  success: boolean;
  alreadyOwned: boolean;
  currency: number;
  purchasedWeapons: WeaponId[];
  cost: number;
} {
  const owned = normalizePurchasedWeapons(purchasedWeapons);
  if (owned.includes(weaponId)) {
    return {
      success: true,
      alreadyOwned: true,
      currency: currentCurrency,
      purchasedWeapons: owned,
      cost: 0,
    };
  }
  const cost = WEAPON_PRICES[weaponId] ?? 0;
  if (currentCurrency < cost) {
    return {
      success: false,
      alreadyOwned: false,
      currency: currentCurrency,
      purchasedWeapons: owned,
      cost,
    };
  }
  return {
    success: true,
    alreadyOwned: false,
    currency: currentCurrency - cost,
    purchasedWeapons: [...owned, weaponId],
    cost,
  };
}

export function attemptPurchaseVehicle(
  currentCurrency: number,
  purchasedVehicles: ReadonlyArray<PurchasableVehicleId>,
  vehicleId: PurchasableVehicleId
): {
  success: boolean;
  alreadyOwned: boolean;
  currency: number;
  purchasedVehicles: PurchasableVehicleId[];
  cost: number;
} {
  const owned = normalizePurchasedVehicles(purchasedVehicles);
  if (owned.includes(vehicleId)) {
    return {
      success: true,
      alreadyOwned: true,
      currency: currentCurrency,
      purchasedVehicles: owned,
      cost: 0,
    };
  }
  const item = VEHICLE_SHOP_CATALOG.find((v) => v.id === vehicleId);
  const cost = item ? item.price : 0;
  if (currentCurrency < cost) {
    return {
      success: false,
      alreadyOwned: false,
      currency: currentCurrency,
      purchasedVehicles: owned,
      cost,
    };
  }
  return {
    success: true,
    alreadyOwned: false,
    currency: currentCurrency - cost,
    purchasedVehicles: [...owned, vehicleId],
    cost,
  };
}
