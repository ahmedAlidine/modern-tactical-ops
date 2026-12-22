import type { CSSProperties } from 'react';
import { getLogicalViewportSize } from './landscapeOrientation.ts';

export type ControlTabId = 'soldier' | 'aircraft' | 'vehicle' | 'drone';

export interface ControlItemLayout {
  xPct: number;
  yPct: number;
  scale: number;
  opacity: number;
}

export interface ViewportDimensions {
  width: number;
  height: number;
}

export interface ControlPixelRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

export type SoldierControlId =
  | 'joystick'
  | 'switchWeapon'
  | 'reload'
  | 'prone'
  | 'crouch'
  | 'jump'
  | 'aim'
  | 'fire';

export type AircraftControlId =
  | 'radar'
  | 'pitchRoll'
  | 'throttle'
  | 'switchCam'
  | 'ejectExit'
  | 'landingGear'
  | 'flares'
  | 'fireMg'
  | 'missileType'
  | 'fireMissile';

export type VehicleControlId =
  | 'radar'
  | 'horn'
  | 'lights'
  | 'steerPad'
  | 'switchCam'
  | 'exitVehicle'
  | 'smoke'
  | 'fireWeapon'
  | 'brake'
  | 'accelerate';

export type DroneControlId = 'boost' | 'fireAndForget' | 'thermal' | 'zoom' | 'switchCam';

export interface ControlLayoutConfig {
  soldier: Record<SoldierControlId, ControlItemLayout>;
  aircraft: Record<AircraftControlId, ControlItemLayout>;
  vehicle: Record<VehicleControlId, ControlItemLayout>;
  drone: Record<DroneControlId, ControlItemLayout>;
}

export interface ControlMeta<T extends string = string> {
  id: T;
  labelAr: string;
  labelEn: string;
}

export const CONTROL_LAYOUT_STORAGE_KEY = 'modern_ops_control_layout_v4';
export const CONTROL_LAYOUT_IDB_NAME = 'ModernOpsHudLayoutDB';
export const CONTROL_LAYOUT_IDB_STORE = 'hudLayouts';
export const CONTROL_LAYOUT_IDB_KEY = 'control_layout_v4';
export const LEGACY_HUD_PURGE_FLAG = 'modern_ops_hud_legacy_purged_v4';
const LEGACY_HUD_STORAGE_KEYS = [
  'modern_ops_control_layout_v1',
  'modern_ops_control_layout_v2',
  'modern_ops_control_layout_v3',
  'modern_ops_hud_layout_v1',
  'modern_ops_hud_layout_v2',
] as const;

export function purgeLegacyControlLayoutStorageOnce(): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    if (window.localStorage.getItem(LEGACY_HUD_PURGE_FLAG) === '1') return;
    for (const oldKey of LEGACY_HUD_STORAGE_KEYS) {
      window.localStorage.removeItem(oldKey);
    }
    window.localStorage.setItem(LEGACY_HUD_PURGE_FLAG, '1');
  } catch {
    // Ignore storage access errors
  }
}

export const SOLDIER_CONTROLS_META: ReadonlyArray<ControlMeta<SoldierControlId>> = [
  { id: 'joystick', labelAr: 'عصا الحركة', labelEn: 'JOYSTICK' },
  { id: 'reload', labelAr: 'تعبئة الذخيرة', labelEn: 'RELOAD' },
  { id: 'prone', labelAr: 'الانبطاح الكامل', labelEn: 'PRONE' },
  { id: 'crouch', labelAr: 'الانحناء', labelEn: 'CROUCH' },
  { id: 'jump', labelAr: 'القفز', labelEn: 'JUMP' },
  { id: 'aim', labelAr: 'التصويب', labelEn: 'AIM' },
  { id: 'fire', labelAr: 'إطلاق النار', labelEn: 'FIRE' },
];

export const THUMB_ARC_RADIUS_PX = 136;
export const FIRE_ANCHOR_BOTTOM_PX = 24;
export const FIRE_ANCHOR_RIGHT_PX = 50;
export const FIRE_BUTTON_SIZE_PX = 86;

export type ThumbArcControlId = 'prone' | 'crouch' | 'aim' | 'jump' | 'reload';

export interface ThumbArcPolarSpec {
  id: ThumbArcControlId;
  angleDeg: number;
  sizePx: number;
}

export const THUMB_ARC_SPECS: readonly ThumbArcPolarSpec[] = [
  { id: 'prone', angleDeg: 175, sizePx: 56 },
  { id: 'crouch', angleDeg: 148, sizePx: 56 },
  { id: 'aim', angleDeg: 122, sizePx: 62 },
  { id: 'jump', angleDeg: 96, sizePx: 56 },
  { id: 'reload', angleDeg: 68, sizePx: 54 },
];

/**
 * Polar Coordinates math: x = R * cos(theta), y = R * sin(theta) relative to the
 * bottom-right Fire anchor center (+x rightward, +y upward from bottom edge).
 */
export function computeThumbArcButtonOffset(
  angleDeg: number,
  radiusPx: number = THUMB_ARC_RADIUS_PX
): { x: number; y: number; rightOffsetFromFireCenter: number; bottomOffsetFromFireCenter: number } {
  const rad = (angleDeg * Math.PI) / 180;
  const x = radiusPx * Math.cos(rad);
  const y = radiusPx * Math.sin(rad);
  return {
    x,
    y,
    rightOffsetFromFireCenter: -x,
    bottomOffsetFromFireCenter: y,
  };
}

export const AIRCRAFT_CONTROLS_META: ReadonlyArray<ControlMeta<AircraftControlId>> = [
  { id: 'radar', labelAr: 'الرادار والسرعة', labelEn: 'RADAR' },
  { id: 'pitchRoll', labelAr: 'عصا الطيران', labelEn: 'PITCH / ROLL' },
  { id: 'throttle', labelAr: 'شريط السرعة', labelEn: 'THROTTLE' },
  { id: 'switchCam', labelAr: 'تبديل الكاميرا', labelEn: 'SWITCH CAMERA' },
  { id: 'ejectExit', labelAr: 'الخروج / القفز', labelEn: 'EJECT / EXIT' },
  { id: 'landingGear', labelAr: 'عجلات الهبوط', labelEn: 'LANDING GEAR' },
  { id: 'flares', labelAr: 'شعلات حرارية', labelEn: 'FLARES' },
  { id: 'fireMg', labelAr: 'رشاش M61 Vulcan', labelEn: 'FIRE MG' },
  { id: 'missileType', labelAr: 'نوع الصاروخ', labelEn: 'MISSILE TYPE' },
  { id: 'fireMissile', labelAr: 'إطلاق صاروخ موجه', labelEn: 'FIRE MISSILE' },
];

export const VEHICLE_CONTROLS_META: ReadonlyArray<ControlMeta<VehicleControlId>> = [
  { id: 'radar', labelAr: 'الرادار والسرعة', labelEn: 'RADAR' },
  { id: 'horn', labelAr: 'البوق', labelEn: 'HORN' },
  { id: 'lights', labelAr: 'المصابيح', labelEn: 'LIGHTS' },
  { id: 'steerPad', labelAr: 'أزرار التوجيه (يمين/يسار)', labelEn: 'LEFT / RIGHT' },
  { id: 'switchCam', labelAr: 'تبديل الكاميرا', labelEn: 'CAMERA' },
  { id: 'exitVehicle', labelAr: 'الخروج من المركبة', labelEn: 'EXIT' },
  { id: 'smoke', labelAr: 'دخان دفاعي', labelEn: 'SMOKE' },
  { id: 'fireWeapon', labelAr: 'إطلاق السلاح', labelEn: 'FIRE' },
  { id: 'brake', labelAr: 'الفرامل / للخلف', labelEn: 'BRAKE' },
  { id: 'accelerate', labelAr: 'دواسة الوقود', labelEn: 'GAS' },
];

export const DRONE_CONTROLS_META: ReadonlyArray<ControlMeta<DroneControlId>> = [
  { id: 'boost', labelAr: 'زيادة سرعة', labelEn: 'BOOST' },
  { id: 'fireAndForget', labelAr: 'أطلق واترك', labelEn: 'FIRE & FORGET' },
  { id: 'thermal', labelAr: 'رؤية حرارية', labelEn: 'THERMAL' },
  { id: 'zoom', labelAr: 'تقريب 1X', labelEn: 'ZOOM' },
  { id: 'switchCam', labelAr: 'تبديل الكاميرا', labelEn: 'CAMERA' },
];

export interface DronePixelAnchorSpec {
  id: DroneControlId;
  sizePx: number;
  bottomPx: number;
  rightPx: number;
}

/**
 * Calibrated right-thumb coordinates for Redmi Note 11 Pro+ (20:9 Landscape)
 */
export const DRONE_20_9_ANCHORS: Record<DroneControlId, DronePixelAnchorSpec> = {
  boost: { id: 'boost', sizePx: 86, bottomPx: 24, rightPx: 28 },
  fireAndForget: { id: 'fireAndForget', sizePx: 72, bottomPx: 28, rightPx: 132 },
  thermal: { id: 'thermal', sizePx: 64, bottomPx: 126, rightPx: 36 },
  zoom: { id: 'zoom', sizePx: 64, bottomPx: 118, rightPx: 118 },
  switchCam: { id: 'switchCam', sizePx: 60, bottomPx: 118, rightPx: 196 },
};

export const DEFAULT_CONTROL_LAYOUT: ControlLayoutConfig = {
  soldier: {
    joystick: { xPct: 12, yPct: 76, scale: 1, opacity: 0.95 },
    switchWeapon: { xPct: 68, yPct: 68, scale: 1, opacity: 0.92 },
    reload: { xPct: 76, yPct: 68, scale: 1, opacity: 0.92 },
    prone: { xPct: 60, yPct: 85, scale: 1, opacity: 0.92 },
    crouch: { xPct: 68, yPct: 85, scale: 1, opacity: 0.92 },
    jump: { xPct: 76, yPct: 85, scale: 1, opacity: 0.92 },
    aim: { xPct: 89, yPct: 63, scale: 1, opacity: 0.95 },
    fire: { xPct: 89, yPct: 83, scale: 1, opacity: 0.95 },
  },
  aircraft: {
    radar: { xPct: 9, yPct: 14, scale: 1, opacity: 0.96 },
    pitchRoll: { xPct: 12, yPct: 76, scale: 1, opacity: 0.95 },
    throttle: { xPct: 26, yPct: 76, scale: 1, opacity: 0.95 },
    switchCam: { xPct: 9, yPct: 35, scale: 1, opacity: 0.94 },
    ejectExit: { xPct: 91, yPct: 49, scale: 1, opacity: 0.94 },
    landingGear: { xPct: 81, yPct: 49, scale: 1, opacity: 0.94 },
    flares: { xPct: 81, yPct: 68, scale: 1, opacity: 0.96 },
    fireMg: { xPct: 81, yPct: 87, scale: 1, opacity: 0.96 },
    missileType: { xPct: 91, yPct: 68, scale: 1, opacity: 0.96 },
    fireMissile: { xPct: 91, yPct: 87, scale: 1, opacity: 0.96 },
  },
  vehicle: {
    radar: { xPct: 9, yPct: 17, scale: 1, opacity: 0.96 },
    horn: { xPct: 7.5, yPct: 65, scale: 1, opacity: 0.94 },
    lights: { xPct: 16.5, yPct: 65, scale: 1, opacity: 0.94 },
    steerPad: { xPct: 11.5, yPct: 86, scale: 1, opacity: 0.95 },
    switchCam: { xPct: 82, yPct: 48, scale: 1, opacity: 0.94 },
    exitVehicle: { xPct: 91, yPct: 48, scale: 1, opacity: 0.94 },
    smoke: { xPct: 82, yPct: 66, scale: 1, opacity: 0.96 },
    fireWeapon: { xPct: 91, yPct: 66, scale: 1, opacity: 0.96 },
    brake: { xPct: 82, yPct: 86, scale: 1, opacity: 0.96 },
    accelerate: { xPct: 91, yPct: 85, scale: 1, opacity: 0.96 },
  },
  drone: {
    boost: { xPct: 91.9, yPct: 83.0, scale: 1, opacity: 0.96 },
    fireAndForget: { xPct: 80.8, yPct: 83.7, scale: 1, opacity: 0.96 },
    thermal: { xPct: 92.2, yPct: 59.8, scale: 1, opacity: 0.96 },
    zoom: { xPct: 82.8, yPct: 61.8, scale: 1, opacity: 0.96 },
    switchCam: { xPct: 74.1, yPct: 62.3, scale: 1, opacity: 0.96 },
  },
};

export const PORTRAIT_DEFAULT_CONTROL_LAYOUT: ControlLayoutConfig = {
  soldier: {
    joystick: { xPct: 19, yPct: 83, scale: 1, opacity: 0.95 },
    switchWeapon: { xPct: 48, yPct: 61, scale: 1, opacity: 0.92 },
    reload: { xPct: 66, yPct: 61, scale: 1, opacity: 0.92 },
    prone: { xPct: 48, yPct: 74, scale: 1, opacity: 0.92 },
    crouch: { xPct: 48, yPct: 87, scale: 1, opacity: 0.92 },
    jump: { xPct: 66, yPct: 86, scale: 1, opacity: 0.92 },
    aim: { xPct: 86, yPct: 71, scale: 1, opacity: 0.95 },
    fire: { xPct: 86, yPct: 85, scale: 1, opacity: 0.95 },
  },
  aircraft: {
    radar: { xPct: 14, yPct: 14, scale: 1, opacity: 0.96 },
    pitchRoll: { xPct: 14, yPct: 84, scale: 1, opacity: 0.95 },
    throttle: { xPct: 38, yPct: 84, scale: 1, opacity: 0.95 },
    switchCam: { xPct: 14, yPct: 28, scale: 1, opacity: 0.94 },
    landingGear: { xPct: 67, yPct: 54, scale: 1, opacity: 0.94 },
    ejectExit: { xPct: 87, yPct: 54, scale: 1, opacity: 0.94 },
    flares: { xPct: 67, yPct: 70, scale: 1, opacity: 0.96 },
    missileType: { xPct: 87, yPct: 70, scale: 1, opacity: 0.96 },
    fireMg: { xPct: 67, yPct: 86, scale: 1, opacity: 0.96 },
    fireMissile: { xPct: 87, yPct: 86, scale: 1, opacity: 0.96 },
  },
  vehicle: {
    radar: { xPct: 15, yPct: 16, scale: 1, opacity: 0.96 },
    horn: { xPct: 12, yPct: 69, scale: 1, opacity: 0.94 },
    lights: { xPct: 30, yPct: 69, scale: 1, opacity: 0.94 },
    steerPad: { xPct: 23, yPct: 86, scale: 1, opacity: 0.95 },
    switchCam: { xPct: 66, yPct: 55, scale: 1, opacity: 0.94 },
    exitVehicle: { xPct: 86, yPct: 55, scale: 1, opacity: 0.94 },
    smoke: { xPct: 66, yPct: 70, scale: 1, opacity: 0.96 },
    fireWeapon: { xPct: 86, yPct: 70, scale: 1, opacity: 0.96 },
    brake: { xPct: 66, yPct: 86, scale: 1, opacity: 0.96 },
    accelerate: { xPct: 86, yPct: 85, scale: 1, opacity: 0.96 },
  },
  drone: {
    boost: { xPct: 84, yPct: 85, scale: 1, opacity: 0.96 },
    fireAndForget: { xPct: 58, yPct: 85, scale: 1, opacity: 0.96 },
    thermal: { xPct: 84, yPct: 68, scale: 1, opacity: 0.96 },
    zoom: { xPct: 58, yPct: 68, scale: 1, opacity: 0.96 },
    switchCam: { xPct: 32, yPct: 68, scale: 1, opacity: 0.96 },
  },
};

export const CONTROL_FOOTPRINTS: Record<
  ControlTabId,
  Record<string, { width: number; height: number }>
> = {
  soldier: {
    joystick: { width: 116, height: 116 },
    switchWeapon: { width: 48, height: 48 },
    reload: { width: 48, height: 48 },
    prone: { width: 50, height: 50 },
    crouch: { width: 50, height: 50 },
    jump: { width: 50, height: 50 },
    aim: { width: 56, height: 56 },
    fire: { width: 78, height: 78 },
  },
  aircraft: {
    radar: { width: 88, height: 78 },
    pitchRoll: { width: 82, height: 86 },
    throttle: { width: 82, height: 88 },
    switchCam: { width: 60, height: 58 },
    ejectExit: { width: 58, height: 58 },
    landingGear: { width: 58, height: 58 },
    flares: { width: 60, height: 60 },
    fireMg: { width: 60, height: 60 },
    missileType: { width: 60, height: 60 },
    fireMissile: { width: 64, height: 64 },
  },
  vehicle: {
    radar: { width: 92, height: 106 },
    horn: { width: 52, height: 58 },
    lights: { width: 52, height: 58 },
    steerPad: { width: 140, height: 68 },
    switchCam: { width: 54, height: 54 },
    exitVehicle: { width: 54, height: 54 },
    smoke: { width: 56, height: 56 },
    fireWeapon: { width: 56, height: 56 },
    brake: { width: 58, height: 60 },
    accelerate: { width: 62, height: 76 },
  },
  drone: {
    boost: { width: 86, height: 86 },
    fireAndForget: { width: 72, height: 72 },
    thermal: { width: 64, height: 64 },
    zoom: { width: 64, height: 64 },
    switchCam: { width: 60, height: 60 },
  },
};

function clamp(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min;
  return Math.max(min, Math.min(max, v));
}

export function isPortraitNarrowViewport(width: number, height: number): boolean {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return false;
  }
  return width < 640 && height > width;
}

export function clampControlItem(item: ControlItemLayout): ControlItemLayout {
  return {
    xPct: Math.round(clamp(item.xPct, 4, 96) * 10) / 10,
    yPct: Math.round(clamp(item.yPct, 6, 94) * 10) / 10,
    scale: Math.round(clamp(item.scale, 0.5, 1.5) * 100) / 100,
    opacity: Math.round(clamp(item.opacity, 0.2, 1.0) * 100) / 100,
  };
}

export function cloneControlLayout(cfg: ControlLayoutConfig): ControlLayoutConfig {
  const cloneGroup = <K extends string>(
    src: Record<K, ControlItemLayout>
  ): Record<K, ControlItemLayout> => {
    const out = {} as Record<K, ControlItemLayout>;
    (Object.keys(src) as K[]).forEach((k) => {
      out[k] = { ...src[k] };
    });
    return out;
  };
  return {
    soldier: cloneGroup(cfg.soldier),
    aircraft: cloneGroup(cfg.aircraft),
    vehicle: cloneGroup(cfg.vehicle),
    drone: cloneGroup(cfg.drone),
  };
}

function mergeGroup<K extends string>(
  defaults: Record<K, ControlItemLayout>,
  raw: unknown
): Record<K, ControlItemLayout> {
  const out = {} as Record<K, ControlItemLayout>;
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  (Object.keys(defaults) as K[]).forEach((k) => {
    const candidate = obj[k];
    if (candidate && typeof candidate === 'object') {
      const c = candidate as Partial<ControlItemLayout>;
      out[k] = clampControlItem({
        xPct: typeof c.xPct === 'number' ? c.xPct : defaults[k].xPct,
        yPct: typeof c.yPct === 'number' ? c.yPct : defaults[k].yPct,
        scale: typeof c.scale === 'number' ? c.scale : defaults[k].scale,
        opacity: typeof c.opacity === 'number' ? c.opacity : defaults[k].opacity,
      });
    } else {
      out[k] = { ...defaults[k] };
    }
  });
  return out;
}

export function normalizeControlLayout(raw: unknown): ControlLayoutConfig {
  const parsed = raw && typeof raw === 'object' ? (raw as Partial<ControlLayoutConfig>) : {};
  return {
    soldier: mergeGroup(DEFAULT_CONTROL_LAYOUT.soldier, parsed.soldier),
    aircraft: mergeGroup(DEFAULT_CONTROL_LAYOUT.aircraft, parsed.aircraft),
    vehicle: mergeGroup(DEFAULT_CONTROL_LAYOUT.vehicle, parsed.vehicle),
    drone: mergeGroup(DEFAULT_CONTROL_LAYOUT.drone, parsed.drone),
  };
}

export function isDefaultDroneControlItem(
  id: DroneControlId,
  item: ControlItemLayout
): boolean {
  const def = DEFAULT_CONTROL_LAYOUT.drone[id];
  return (
    Math.abs(item.xPct - def.xPct) <= 0.25 &&
    Math.abs(item.yPct - def.yPct) <= 0.25 &&
    Math.abs(item.scale - def.scale) <= 0.02
  );
}

export function isDefaultDroneLayout(layout: ControlLayoutConfig['drone']): boolean {
  return (Object.keys(DEFAULT_CONTROL_LAYOUT.drone) as DroneControlId[]).every((id) =>
    isDefaultDroneControlItem(id, layout[id])
  );
}

function openHudLayoutDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(CONTROL_LAYOUT_IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(CONTROL_LAYOUT_IDB_STORE)) {
          db.createObjectStore(CONTROL_LAYOUT_IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveControlLayoutToIndexedDB(
  cfg: ControlLayoutConfig
): Promise<boolean> {
  const db = await openHudLayoutDb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(CONTROL_LAYOUT_IDB_STORE, 'readwrite');
      const store = tx.objectStore(CONTROL_LAYOUT_IDB_STORE);
      store.put(cloneControlLayout(cfg), CONTROL_LAYOUT_IDB_KEY);
      tx.oncomplete = () => {
        db.close();
        resolve(true);
      };
      tx.onerror = () => {
        db.close();
        resolve(false);
      };
    } catch {
      db.close();
      resolve(false);
    }
  });
}

export async function loadControlLayoutFromIndexedDB(): Promise<ControlLayoutConfig | null> {
  const db = await openHudLayoutDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(CONTROL_LAYOUT_IDB_STORE, 'readonly');
      const store = tx.objectStore(CONTROL_LAYOUT_IDB_STORE);
      const req = store.get(CONTROL_LAYOUT_IDB_KEY);
      req.onsuccess = () => {
        db.close();
        if (!req.result) {
          resolve(null);
          return;
        }
        resolve(normalizeControlLayout(req.result));
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    } catch {
      db.close();
      resolve(null);
    }
  });
}

export function loadControlLayout(): ControlLayoutConfig {
  purgeLegacyControlLayoutStorageOnce();
  try {
    const raw = window.localStorage.getItem(CONTROL_LAYOUT_STORAGE_KEY);
    if (!raw) return cloneControlLayout(DEFAULT_CONTROL_LAYOUT);
    return normalizeControlLayout(JSON.parse(raw));
  } catch {
    return cloneControlLayout(DEFAULT_CONTROL_LAYOUT);
  }
}

export function saveControlLayout(cfg: ControlLayoutConfig): void {
  try {
    window.localStorage.setItem(CONTROL_LAYOUT_STORAGE_KEY, JSON.stringify(cfg));
  } catch {
    // Ignore storage quota errors
  }
  void saveControlLayoutToIndexedDB(cfg);
}

export type MobileControlPresetId = 'standard' | 'claw' | 'lefty';

export const SOLDIER_CLAW_PRESET: Record<SoldierControlId, ControlItemLayout> = {
  joystick: { xPct: 18, yPct: 78, scale: 1, opacity: 0.95 },
  switchWeapon: { xPct: 68, yPct: 61, scale: 0.95, opacity: 0.92 },
  reload: { xPct: 86, yPct: 72, scale: 0.95, opacity: 0.92 },
  prone: { xPct: 50, yPct: 86, scale: 0.95, opacity: 0.92 },
  crouch: { xPct: 68, yPct: 86, scale: 0.95, opacity: 0.92 },
  jump: { xPct: 86, yPct: 86, scale: 0.95, opacity: 0.92 },
  aim: { xPct: 84, yPct: 28, scale: 1, opacity: 0.95 },
  fire: { xPct: 16, yPct: 29, scale: 1, opacity: 0.95 },
};

export const SOLDIER_LEFTY_PRESET: Record<SoldierControlId, ControlItemLayout> = {
  joystick: { xPct: 82, yPct: 79, scale: 1, opacity: 0.95 },
  switchWeapon: { xPct: 53, yPct: 61, scale: 0.95, opacity: 0.92 },
  reload: { xPct: 36, yPct: 72, scale: 0.95, opacity: 0.92 },
  prone: { xPct: 53, yPct: 74, scale: 0.95, opacity: 0.92 },
  crouch: { xPct: 53, yPct: 86, scale: 0.95, opacity: 0.92 },
  jump: { xPct: 36, yPct: 86, scale: 0.95, opacity: 0.92 },
  aim: { xPct: 14, yPct: 68, scale: 1, opacity: 0.95 },
  fire: { xPct: 14, yPct: 84, scale: 1, opacity: 0.95 },
};

export function resetControlLayoutTab(
  cfg: ControlLayoutConfig,
  tab: ControlTabId
): ControlLayoutConfig {
  const next = cloneControlLayout(cfg);
  if (tab === 'soldier') {
    next.soldier = cloneControlLayout(DEFAULT_CONTROL_LAYOUT).soldier;
  } else if (tab === 'aircraft') {
    next.aircraft = cloneControlLayout(DEFAULT_CONTROL_LAYOUT).aircraft;
  } else if (tab === 'vehicle') {
    next.vehicle = cloneControlLayout(DEFAULT_CONTROL_LAYOUT).vehicle;
  } else {
    next.drone = cloneControlLayout(DEFAULT_CONTROL_LAYOUT).drone;
  }
  return next;
}

export function applyControlPreset(
  cfg: ControlLayoutConfig,
  preset: MobileControlPresetId
): ControlLayoutConfig {
  const next = cloneControlLayout(cfg);
  if (preset === 'standard') {
    next.soldier = cloneControlLayout(DEFAULT_CONTROL_LAYOUT).soldier;
  } else if (preset === 'claw') {
    Object.keys(SOLDIER_CLAW_PRESET).forEach((k) => {
      const id = k as SoldierControlId;
      next.soldier[id] = { ...SOLDIER_CLAW_PRESET[id] };
    });
  } else if (preset === 'lefty') {
    Object.keys(SOLDIER_LEFTY_PRESET).forEach((k) => {
      const id = k as SoldierControlId;
      next.soldier[id] = { ...SOLDIER_LEFTY_PRESET[id] };
    });
  }
  return next;
}

export function resolveControlLayoutItem(
  tab: ControlTabId,
  id: string,
  item: ControlItemLayout,
  viewportW: number,
  viewportH: number
): ControlItemLayout {
  let xPct = item.xPct;
  let yPct = item.yPct;

  const landscapeDef = (DEFAULT_CONTROL_LAYOUT[tab] as Record<string, ControlItemLayout>)[id];
  const portraitDef = (PORTRAIT_DEFAULT_CONTROL_LAYOUT[tab] as Record<string, ControlItemLayout>)[id];

  if (
    isPortraitNarrowViewport(viewportW, viewportH) &&
    landscapeDef &&
    portraitDef &&
    Math.abs(item.xPct - landscapeDef.xPct) <= 0.25 &&
    Math.abs(item.yPct - landscapeDef.yPct) <= 0.25
  ) {
    xPct = portraitDef.xPct;
    yPct = portraitDef.yPct;
  }

  if (viewportW > 0 && viewportH > 0) {
    const fp = CONTROL_FOOTPRINTS[tab][id];
    if (fp) {
      const pad = 8;
      const halfW = (fp.width * item.scale) / 2;
      const halfH = (fp.height * item.scale) / 2;
      const minX = Math.min(viewportW * 0.5, pad + halfW);
      const maxX = Math.max(viewportW * 0.5, viewportW - pad - halfW);
      const minY = Math.min(viewportH * 0.5, pad + halfH);
      const maxY = Math.max(viewportH * 0.5, viewportH - pad - halfH);

      const cx = clamp((xPct / 100) * viewportW, minX, maxX);
      const cy = clamp((yPct / 100) * viewportH, minY, maxY);
      xPct = Math.round(((cx / viewportW) * 100) * 100) / 100;
      yPct = Math.round(((cy / viewportH) * 100) * 100) / 100;
    }
  }

  return {
    xPct,
    yPct,
    scale: item.scale,
    opacity: item.opacity,
  };
}

export function computeControlPixelRect(
  tab: ControlTabId,
  id: string,
  item: ControlItemLayout,
  viewportW: number,
  viewportH: number
): ControlPixelRect {
  const resolved = resolveControlLayoutItem(tab, id, item, viewportW, viewportH);
  const fp = CONTROL_FOOTPRINTS[tab][id] ?? { width: 48, height: 48 };
  const width = fp.width * resolved.scale;
  const height = fp.height * resolved.scale;
  const cx = (resolved.xPct / 100) * viewportW;
  const cy = (resolved.yPct / 100) * viewportH;
  return {
    left: cx - width / 2,
    top: cy - height / 2,
    right: cx + width / 2,
    bottom: cy + height / 2,
    width,
    height,
  };
}

export function getControlFixedStyle(
  item: ControlItemLayout,
  context?: {
    tab: ControlTabId;
    id: string;
    viewport?: ViewportDimensions;
  }
): CSSProperties {
  const fallbackVp =
    !context?.viewport && typeof window !== 'undefined'
      ? getLogicalViewportSize()
      : null;
  const vw = context?.viewport?.width ?? fallbackVp?.width ?? 0;
  const vh = context?.viewport?.height ?? fallbackVp?.height ?? 0;

  const resolved =
    context && vw > 0 && vh > 0
      ? resolveControlLayoutItem(context.tab, context.id, item, vw, vh)
      : item;

  return {
    position: 'fixed',
    left: `${resolved.xPct}%`,
    top: `${resolved.yPct}%`,
    transform: `translate(-50%, -50%) scale(${resolved.scale})`,
    transformOrigin: 'center center',
    opacity: resolved.opacity,
  };
}
