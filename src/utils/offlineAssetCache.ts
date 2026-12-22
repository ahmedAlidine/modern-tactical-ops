export const OFFLINE_CACHE_DB_NAME = 'ModernOpsFullCacheDB';
export const OFFLINE_CACHE_STORE_NAME = 'assets';
export const OTA_CACHE_STORE_NAME = 'ota_files';
export const OFFLINE_CACHE_DB_VERSION = 2;

export type AssetKind =
  | 'glb'
  | 'fbx'
  | 'audio'
  | 'image'
  | 'video'
  | 'wasm'
  | 'script'
  | 'binary';

export type AssetSource = 'local' | 'idb' | 'network';

export interface SmartAssetResult {
  key: string;
  buffer: ArrayBuffer;
  blob: Blob;
  mimeType: string;
  source: AssetSource;
  size: number;
  localPath: string;
  remoteUrl: string;
}

export interface FetchAssetSmartOptions {
  fallbackUrls?: readonly string[];
  kind?: AssetKind;
  mimeType?: string;
  timeoutMs?: number;
  forceRefresh?: boolean;
  onProgress?: (loadedBytes: number, totalBytes: number) => void;
}

export interface CachedAssetRecord {
  key: string;
  localPath: string;
  remoteUrl: string;
  mimeType: string;
  kind: AssetKind;
  size: number;
  updatedAt: number;
  data: ArrayBuffer;
}

export interface GameOfflineAssetSpec {
  id: string;
  labelAr: string;
  localPath: string;
  remoteUrl: string;
  fallbackUrls?: readonly string[];
  kind: AssetKind;
  mimeType: string;
  estimatedBytes: number;
  required: boolean;
}

export interface PreloadProgressSnapshot {
  percent: number;
  completedCount: number;
  totalCount: number;
  loadedBytes: number;
  totalBytes: number;
  currentLabelAr: string;
  cacheHits: number;
  localHits: number;
  networkDownloads: number;
  failedCount: number;
  allFromCache: boolean;
  done: boolean;
}

export const GAME_OFFLINE_ASSET_MANIFEST: readonly GameOfflineAssetSpec[] = [
  {
    id: 'soldier_ukrainian_glb',
    labelAr: 'مجسم الجندي الأوكراني (GLB)',
    localPath: './assets/models/ukrainian_soldier.glb',
    remoteUrl:
      'https://cdn.jsdelivr.net/gh/ahmedAlidine/game-assets@main/ukrainian_soldier.glb',
    fallbackUrls: [
      'https://raw.githubusercontent.com/ahmedAlidine/game-assets/main/ukrainian_soldier.glb',
    ],
    kind: 'glb',
    mimeType: 'model/gltf-binary',
    estimatedBytes: 9_394_296,
    required: true,
  },
  {
    id: 'soldier_anims_bin',
    labelAr: 'حركات الجنود (Mixamo Pack)',
    localPath: './assets/models/soldier_anims.bin',
    remoteUrl: './assets/models/soldier_anims.bin',
    kind: 'binary',
    mimeType: 'application/octet-stream',
    estimatedBytes: 282_012,
    required: true,
  },
  {
    id: 'draco_js',
    labelAr: 'مفكك ضغط المجسمات (JS)',
    localPath: './assets/draco/draco_wasm_wrapper.js',
    remoteUrl:
      'https://www.gstatic.com/draco/versioned/decoders/1.5.6/draco_wasm_wrapper.js',
    fallbackUrls: [
      'https://cdn.jsdelivr.net/npm/three@0.187.0/examples/jsm/libs/draco/gltf/draco_wasm_wrapper.js',
    ],
    kind: 'script',
    mimeType: 'application/javascript',
    estimatedBytes: 95_000,
    required: true,
  },
  {
    id: 'draco_wasm',
    labelAr: 'مفكك ضغط المجسمات (WASM)',
    localPath: './assets/draco/draco_decoder.wasm',
    remoteUrl:
      'https://www.gstatic.com/draco/versioned/decoders/1.5.6/draco_decoder.wasm',
    fallbackUrls: [
      'https://cdn.jsdelivr.net/npm/three@0.187.0/examples/jsm/libs/draco/gltf/draco_decoder.wasm',
    ],
    kind: 'wasm',
    mimeType: 'application/wasm',
    estimatedBytes: 340_000,
    required: true,
  },
  {
    id: 'abrams_glb',
    labelAr: 'مجسم دبابة M1 Abrams',
    localPath: './assets/models/low_poly_m1_abrams.glb',
    remoteUrl:
      'https://cdn.jsdelivr.net/gh/ahmedAlidine/game-assets@main/low_poly_m1_abrams.glb',
    fallbackUrls: [
      'https://raw.githubusercontent.com/ahmedAlidine/game-assets/main/low_poly_m1_abrams.glb',
    ],
    kind: 'glb',
    mimeType: 'model/gltf-binary',
    estimatedBytes: 1_270_000,
    required: true,
  },
  {
    id: 'humvee_glb',
    labelAr: 'مجسم مدرعة Humvee',
    localPath: './assets/models/low_poly_humvee_vehicle.glb',
    remoteUrl:
      'https://cdn.jsdelivr.net/gh/ahmedAlidine/game-assets@main/low_poly_humvee_vehicle.glb',
    fallbackUrls: [
      'https://raw.githubusercontent.com/ahmedAlidine/game-assets/main/low_poly_humvee_vehicle.glb',
    ],
    kind: 'glb',
    mimeType: 'model/gltf-binary',
    estimatedBytes: 980_000,
    required: true,
  },
  {
    id: 'ac130_glb',
    labelAr: 'طائرة الدعم AC-130',
    localPath: './assets/models/lockheed_ac-130u_spooky.glb',
    remoteUrl:
      'https://cdn.jsdelivr.net/gh/ahmedAlidine/game-assets@main/lockheed_ac-130u_spooky.glb',
    fallbackUrls: [
      'https://raw.githubusercontent.com/ahmedAlidine/game-assets/main/lockheed_ac-130u_spooky.glb',
    ],
    kind: 'glb',
    mimeType: 'model/gltf-binary',
    estimatedBytes: 2_100_000,
    required: true,
  },
  {
    id: 'seahawk_glb',
    labelAr: 'مروحية SH-60B Seahawk',
    localPath: './assets/models/seahawk_sh60b.glb',
    remoteUrl:
      'https://cdn.jsdelivr.net/gh/ahmedAlidine/game-assets@main/%D9%85%D8%B1%D9%88%D8%AD%D9%8A%D8%A9%20%D8%B4%D9%8A%D9%86%D9%87%D9%88%D9%83%20.glb',
    fallbackUrls: [
      'https://raw.githubusercontent.com/ahmedAlidine/game-assets/main/%D9%85%D8%B1%D9%88%D8%AD%D9%8A%D8%A9%20%D8%B4%D9%8A%D9%86%D9%87%D9%88%D9%83%20.glb',
    ],
    kind: 'glb',
    mimeType: 'model/gltf-binary',
    estimatedBytes: 8_350_000,
    required: false,
  },
  {
    id: 'osprey_glb',
    labelAr: 'طائرة النقل العمودي V-22 Osprey',
    localPath: './assets/models/v22_osprey.glb',
    remoteUrl:
      'https://cdn.jsdelivr.net/gh/ahmedAlidine/game-assets@main/%D9%85%D8%B1%D9%88%D8%AD%D8%A9%20%D9%86%D9%82%D9%84%20%D8%B9%D9%85%D9%88%D8%AF%D9%8A%D8%A9%20.glb',
    fallbackUrls: [
      'https://raw.githubusercontent.com/ahmedAlidine/game-assets/main/%D9%85%D8%B1%D9%88%D8%AD%D8%A9%20%D9%86%D9%82%D9%84%20%D8%B9%D9%85%D9%88%D8%AF%D9%8A%D8%A9%20.glb',
    ],
    kind: 'glb',
    mimeType: 'model/gltf-binary',
    estimatedBytes: 1_520_000,
    required: false,
  },
  {
    id: 'attack_drone_glb',
    labelAr: 'درون هجومي FPV',
    localPath: './assets/models/attack_fpv_drone.glb',
    remoteUrl:
      'https://cdn.jsdelivr.net/gh/ahmedAlidine/game-assets@main/%D8%AF%D8%B1%D9%88%D9%86%20%D9%87%D8%AC%D9%88%D9%85%D9%8A%20.glb',
    fallbackUrls: [
      'https://raw.githubusercontent.com/ahmedAlidine/game-assets/main/%D8%AF%D8%B1%D9%88%D9%86%20%D9%87%D8%AC%D9%88%D9%85%D9%8A%20.glb',
    ],
    kind: 'glb',
    mimeType: 'model/gltf-binary',
    estimatedBytes: 2_400_000,
    required: false,
  },
  {
    id: 'winged_drone_glb',
    labelAr: 'مسيرة مجنحة Wing Loong',
    localPath: './assets/models/wing_loong_uav.glb',
    remoteUrl:
      'https://cdn.jsdelivr.net/gh/ahmedAlidine/game-assets@main/%D9%85%D8%B3%D9%8A%D8%B1%D8%A9%20%D9%85%D8%AC%D9%86%D8%AD%D8%A9%20.glb',
    fallbackUrls: [
      'https://raw.githubusercontent.com/ahmedAlidine/game-assets/main/%D9%85%D8%B3%D9%8A%D8%B1%D8%A9%20%D9%85%D8%AC%D9%86%D8%AD%D8%A9%20.glb',
    ],
    kind: 'glb',
    mimeType: 'model/gltf-binary',
    estimatedBytes: 8_085_000,
    required: false,
  },
  {
    id: 'palm_tree_realistic_glb',
    labelAr: 'مجسم النخيل الواقعي',
    localPath: './assets/models/palm_tree_realistic.glb',
    remoteUrl:
      'https://cdn.jsdelivr.net/gh/ahmedAlidine/game-assets@main/palm_tree_realistic.glb',
    fallbackUrls: [
      'https://raw.githubusercontent.com/ahmedAlidine/game-assets/main/palm_tree_realistic.glb',
    ],
    kind: 'glb',
    mimeType: 'model/gltf-binary',
    estimatedBytes: 1_030_000,
    required: false,
  },
  {
    id: 'tree_low_poly_glb',
    labelAr: 'مجسم الأشجار الصحراوية والحضرية',
    localPath: './assets/models/tree_low_poly_lowpoly.glb',
    remoteUrl:
      'https://cdn.jsdelivr.net/gh/ahmedAlidine/game-assets@main/tree_low_poly_lowpoly.glb',
    fallbackUrls: [
      'https://raw.githubusercontent.com/ahmedAlidine/game-assets/main/tree_low_poly_lowpoly.glb',
    ],
    kind: 'glb',
    mimeType: 'model/gltf-binary',
    estimatedBytes: 175_000,
    required: false,
  },
  {
    id: 'weapons_pack_lowpoly_glb',
    labelAr: 'حزمة الأسلحة ثلاثية الأبعاد (GLB)',
    localPath: './assets/models/weapons_pack_lowpoly_pro.glb',
    remoteUrl:
      'https://cdn.jsdelivr.net/gh/ahmedAlidine/game-assets@main/weapons_pack_lowpoly_pro.glb',
    fallbackUrls: [
      'https://raw.githubusercontent.com/ahmedAlidine/game-assets/main/weapons_pack_lowpoly_pro.glb',
    ],
    kind: 'glb',
    mimeType: 'model/gltf-binary',
    estimatedBytes: 8_651_120,
    required: true,
  },
  {
    id: 'rpg7_lowpoly_glb',
    labelAr: 'مجسم قاذف RPG-7 (GLB)',
    localPath: './assets/models/low-poly_rpg-7.glb',
    remoteUrl:
      'https://cdn.jsdelivr.net/gh/ahmedAlidine/game-assets@main/low-poly_rpg-7.glb',
    fallbackUrls: [
      'https://raw.githubusercontent.com/ahmedAlidine/game-assets/main/low-poly_rpg-7.glb',
    ],
    kind: 'glb',
    mimeType: 'model/gltf-binary',
    estimatedBytes: 198_784,
    required: true,
  },

  {
    id: 'ak47_sfx_mp3',
    labelAr: 'مؤثرات إطلاق النار الصوتية',
    localPath: './assets/aistudio/beetpro-machin-gun-ak47-sound-effect-6-11004_e6393df1.mp3',
    remoteUrl: './assets/aistudio/beetpro-machin-gun-ak47-sound-effect-6-11004_e6393df1.mp3',
    kind: 'audio',
    mimeType: 'audio/mpeg',
    estimatedBytes: 90_000,
    required: false,
  },
  {
    id: 'rifle_run_fbx',
    labelAr: 'حركة الركض العسكرية (FBX)',
    localPath: './assets/models/Rifle Run.fbx',
    remoteUrl:
      'https://raw.githubusercontent.com/ahmedAlidine/game-assets/main/Rifle%20Run.fbx',
    fallbackUrls: [
      'https://cdn.jsdelivr.net/gh/ahmedAlidine/game-assets@main/Rifle%20Run.fbx',
    ],
    kind: 'fbx',
    mimeType: 'application/octet-stream',
    estimatedBytes: 315_000,
    required: false,
  },
  {
    id: 'rifle_walk_fbx',
    labelAr: 'حركة المشي العسكرية (FBX)',
    localPath: './assets/models/Rifle Walk.fbx',
    remoteUrl:
      'https://cdn.jsdelivr.net/gh/ahmedAlidine/game-assets@main/Rifle%20Walk.fbx',
    fallbackUrls: [
      'https://raw.githubusercontent.com/ahmedAlidine/game-assets/main/Rifle%20Walk.fbx',
    ],
    kind: 'fbx',
    mimeType: 'application/octet-stream',
    estimatedBytes: 375_000,
    required: false,
  },
  {
    id: 'rifle_aim_idle_fbx',
    labelAr: 'وقفة التصويب العسكرية (FBX)',
    localPath: './assets/models/Rifle Aiming Idle.fbx',
    remoteUrl:
      'https://cdn.jsdelivr.net/gh/ahmedAlidine/game-assets@main/Rifle%20Aiming%20Idle.fbx',
    fallbackUrls: [
      'https://raw.githubusercontent.com/ahmedAlidine/game-assets/main/Rifle%20Aiming%20Idle.fbx',
    ],
    kind: 'fbx',
    mimeType: 'application/octet-stream',
    estimatedBytes: 340_000,
    required: false,
  },
  {
    id: 'idle_crouching_fbx',
    labelAr: 'وقفة الانحناء العسكرية (FBX)',
    localPath: './assets/models/Idle Crouching.fbx',
    remoteUrl:
      'https://cdn.jsdelivr.net/gh/ahmedAlidine/game-assets@main/Idle%20Crouching.fbx',
    fallbackUrls: [
      'https://raw.githubusercontent.com/ahmedAlidine/game-assets/main/Idle%20Crouching.fbx',
    ],
    kind: 'fbx',
    mimeType: 'application/octet-stream',
    estimatedBytes: 300_000,
    required: false,
  },
  {
    id: 'rifle_crouch_walk_fbx',
    labelAr: 'حركة المشي منحنياً (FBX)',
    localPath: './assets/models/Rifle Crouch Walk.fbx',
    remoteUrl:
      'https://cdn.jsdelivr.net/gh/ahmedAlidine/game-assets@main/Rifle%20Crouch%20Walk.fbx',
    fallbackUrls: [
      'https://raw.githubusercontent.com/ahmedAlidine/game-assets/main/Rifle%20Crouch%20Walk.fbx',
    ],
    kind: 'fbx',
    mimeType: 'application/octet-stream',
    estimatedBytes: 360_000,
    required: false,
  },
  {
    id: 'prone_idle_fbx',
    labelAr: 'وضعية الانبطاح العسكرية (FBX)',
    localPath: './assets/models/Prone Idle.fbx',
    remoteUrl:
      'https://cdn.jsdelivr.net/gh/ahmedAlidine/game-assets@main/Prone%20Idle.fbx',
    fallbackUrls: [
      'https://raw.githubusercontent.com/ahmedAlidine/game-assets/main/Prone%20Idle.fbx',
    ],
    kind: 'fbx',
    mimeType: 'application/octet-stream',
    estimatedBytes: 290_000,
    required: false,
  },
  {
    id: 'ui_bg_menu',
    labelAr: 'خلفيات وواجهات اللعبة',
    localPath: './assets/aistudio/image_3a40545e_0a5bb814.jpg',
    remoteUrl: './assets/aistudio/image_3a40545e_0a5bb814.jpg',
    kind: 'image',
    mimeType: 'image/jpeg',
    estimatedBytes: 120_000,
    required: false,
  },
];

const memoryResultCache = new Map<string, SmartAssetResult>();
const inFlightRequests = new Map<string, Promise<SmartAssetResult | null>>();
const blobUrlRegistry = new Map<string, string>();
const inFlightBlobUrls = new Map<string, Promise<string | null>>();
const missingLocalPaths = new Set<string>();
let dbOpenPromise: Promise<IDBDatabase | null> | null = null;
let preloadPromise: Promise<PreloadProgressSnapshot> | null = null;
let backgroundOptionalPreloadStarted = false;

// Local files actually bundled inside public/assets/ on web builds.
// Other ./assets/models/* paths are only present inside APK/Capacitor packages.
const KNOWN_WEB_LOCAL_PREFIXES = [
  'assets/aistudio/',
  'assets/models/soldier_anims.',
] as const;

function isWebHttpRuntime(): boolean {
  if (typeof window === 'undefined') return false;
  const proto = window.location?.protocol ?? '';
  return proto === 'http:' || proto === 'https:';
}

function isKnownWebLocalAsset(localPath: string): boolean {
  const norm = normalizePathOrUrl(localPath).replace(/^\.?\//, '');
  return KNOWN_WEB_LOCAL_PREFIXES.some((prefix) => norm.startsWith(prefix));
}

function normalizePathOrUrl(raw: string | undefined | null): string {
  return String(raw ?? '').trim();
}

export function buildCanonicalAssetKey(
  localPath: string,
  remoteUrl: string
): string {
  const cleanLocal = normalizePathOrUrl(localPath);
  const cleanRemote = normalizePathOrUrl(remoteUrl);
  if (cleanLocal) {
    return cleanLocal.replace(/^\.?\//, '');
  }
  return cleanRemote;
}

export function inferAssetKind(pathOrUrl: string): AssetKind {
  const lower = pathOrUrl.toLowerCase().split('?')[0].split('#')[0];
  if (lower.endsWith('.glb') || lower.endsWith('.gltf')) return 'glb';
  if (lower.endsWith('.fbx')) return 'fbx';
  if (
    lower.endsWith('.mp3') ||
    lower.endsWith('.wav') ||
    lower.endsWith('.ogg') ||
    lower.endsWith('.m4a')
  ) {
    return 'audio';
  }
  if (
    lower.endsWith('.png') ||
    lower.endsWith('.jpg') ||
    lower.endsWith('.jpeg') ||
    lower.endsWith('.webp') ||
    lower.endsWith('.gif') ||
    lower.endsWith('.svg')
  ) {
    return 'image';
  }
  if (lower.endsWith('.mp4') || lower.endsWith('.webm')) return 'video';
  if (lower.endsWith('.wasm')) return 'wasm';
  if (lower.endsWith('.js') || lower.endsWith('.mjs')) return 'script';
  return 'binary';
}

export function inferMimeType(kind: AssetKind, pathOrUrl = ''): string {
  const lower = pathOrUrl.toLowerCase().split('?')[0].split('#')[0];
  switch (kind) {
    case 'glb':
      return 'model/gltf-binary';
    case 'fbx':
      return 'application/octet-stream';
    case 'wasm':
      return 'application/wasm';
    case 'script':
      return 'application/javascript';
    case 'audio':
      if (lower.endsWith('.wav')) return 'audio/wav';
      if (lower.endsWith('.ogg')) return 'audio/ogg';
      return 'audio/mpeg';
    case 'image':
      if (lower.endsWith('.png')) return 'image/png';
      if (lower.endsWith('.webp')) return 'image/webp';
      if (lower.endsWith('.svg')) return 'image/svg+xml';
      return 'image/jpeg';
    case 'video':
      if (lower.endsWith('.webm')) return 'video/webm';
      return 'video/mp4';
    default:
      return 'application/octet-stream';
  }
}

/**
 * Validates fetched binary payloads so SPA HTML fallbacks (`index.html`),
 * empty files, or error pages are never mistakenly cached as game assets.
 */
export function isValidAssetPayload(
  buffer: ArrayBuffer,
  kind: AssetKind,
  contentType?: string | null
): boolean {
  if (!buffer || buffer.byteLength < 16) return false;

  const ct = String(contentType ?? '').toLowerCase();
  if (ct.includes('text/html') || ct.includes('application/xhtml')) {
    return false;
  }

  const headBytes = new Uint8Array(buffer, 0, Math.min(32, buffer.byteLength));
  // Detect leading HTML tags (`<!DOCTYPE`, `<html`, `<?xml`, whitespace + `<`)
  let firstNonSpace = 0;
  while (
    firstNonSpace < headBytes.length &&
    (headBytes[firstNonSpace] === 0x20 ||
      headBytes[firstNonSpace] === 0x0a ||
      headBytes[firstNonSpace] === 0x0d ||
      headBytes[firstNonSpace] === 0x09)
  ) {
    firstNonSpace++;
  }
  if (
    firstNonSpace < headBytes.length &&
    headBytes[firstNonSpace] === 0x3c /* '<' */
  ) {
    return false;
  }

  if (kind === 'glb') {
    if (buffer.byteLength < 128) return false;
    // GLB binary magic: "glTF" (0x67, 0x6C, 0x54, 0x46)
    return (
      headBytes[0] === 0x67 &&
      headBytes[1] === 0x6c &&
      headBytes[2] === 0x54 &&
      headBytes[3] === 0x46
    );
  }

  if (kind === 'fbx') {
    if (buffer.byteLength < 128) return false;
    // FBX Binary header: "Kaydara FBX Binary" or ASCII "; FBX"
    const headerAscii = String.fromCharCode(...headBytes.slice(0, 18));
    if (headerAscii.startsWith('Kaydara FBX Binary')) return true;
    const trimmed = headerAscii.trimStart();
    return trimmed.startsWith('; FBX') || trimmed.startsWith('FBXHeaderExtension');
  }

  if (kind === 'wasm') {
    if (buffer.byteLength < 64) return false;
    // WASM magic: \0asm (0x00, 0x61, 0x73, 0x6D)
    return (
      headBytes[0] === 0x00 &&
      headBytes[1] === 0x61 &&
      headBytes[2] === 0x73 &&
      headBytes[3] === 0x6d
    );
  }

  return true;
}

function getIndexedDbFactory(): IDBFactory | null {
  try {
    if (typeof globalThis !== 'undefined' && 'indexedDB' in globalThis) {
      return globalThis.indexedDB ?? null;
    }
  } catch {
    return null;
  }
  return null;
}

export function openOfflineCacheDb(): Promise<IDBDatabase | null> {
  if (dbOpenPromise) return dbOpenPromise;

  const factory = getIndexedDbFactory();
  if (!factory) {
    return Promise.resolve(null);
  }

  dbOpenPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const req = factory.open(OFFLINE_CACHE_DB_NAME, OFFLINE_CACHE_DB_VERSION);
      req.onupgradeneeded = () => {
        try {
          const db = req.result;
          if (!db.objectStoreNames.contains(OFFLINE_CACHE_STORE_NAME)) {
            const store = db.createObjectStore(OFFLINE_CACHE_STORE_NAME, {
              keyPath: 'key',
            });
            store.createIndex('localPath', 'localPath', { unique: false });
            store.createIndex('remoteUrl', 'remoteUrl', { unique: false });
            store.createIndex('kind', 'kind', { unique: false });
          }
          if (!db.objectStoreNames.contains(OTA_CACHE_STORE_NAME)) {
            const otaStore = db.createObjectStore(OTA_CACHE_STORE_NAME, {
              keyPath: 'key',
            });
            otaStore.createIndex('version', 'version', { unique: false });
            otaStore.createIndex('path', 'path', { unique: false });
          }
        } catch {
          // Ignore upgrade errors if store already exists
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onversionchange = () => {
          try {
            db.close();
          } catch {
            // Ignore close failure
          }
          dbOpenPromise = null;
        };
        if (!legacySoldierPurged) {
          legacySoldierPurged = true;
          void purgeLegacySoldierCacheFromDb(db);
        }
        resolve(db);
      };
      req.onerror = () => {
        dbOpenPromise = null;
        resolve(null);
      };
      req.onblocked = () => {
        dbOpenPromise = null;
        resolve(null);
      };
    } catch {
      dbOpenPromise = null;
      resolve(null);
    }
  });

  return dbOpenPromise;
}

async function readFromIndexedDbByCandidates(
  candidates: readonly string[]
): Promise<CachedAssetRecord | null> {
  const db = await openOfflineCacheDb();
  if (!db) return null;

  return new Promise<CachedAssetRecord | null>((resolve) => {
    try {
      const tx = db.transaction(OFFLINE_CACHE_STORE_NAME, 'readonly');
      const store = tx.objectStore(OFFLINE_CACHE_STORE_NAME);

      const lookupNext = (idx: number) => {
        if (idx >= candidates.length) {
          resolve(null);
          return;
        }
        const candidate = candidates[idx];
        if (!candidate) {
          lookupNext(idx + 1);
          return;
        }
        const req = store.get(candidate);
        req.onsuccess = () => {
          const rec = req.result as CachedAssetRecord | undefined;
          if (rec && rec.data instanceof ArrayBuffer && rec.data.byteLength > 0) {
            resolve(rec);
          } else {
            // Also try lookup via remoteUrl index when primary key lookup misses
            try {
              const urlIndex = store.index('remoteUrl');
              const idxReq = urlIndex.get(candidate);
              idxReq.onsuccess = () => {
                const idxRec = idxReq.result as CachedAssetRecord | undefined;
                if (
                  idxRec &&
                  idxRec.data instanceof ArrayBuffer &&
                  idxRec.data.byteLength > 0
                ) {
                  resolve(idxRec);
                } else {
                  lookupNext(idx + 1);
                }
              };
              idxReq.onerror = () => lookupNext(idx + 1);
            } catch {
              lookupNext(idx + 1);
            }
          }
        };
        req.onerror = () => lookupNext(idx + 1);
      };

      lookupNext(0);
    } catch {
      resolve(null);
    }
  });
}

async function writeToIndexedDb(record: CachedAssetRecord): Promise<boolean> {
  const db = await openOfflineCacheDb();
  if (!db) return false;

  return new Promise<boolean>((resolve) => {
    try {
      const tx = db.transaction(OFFLINE_CACHE_STORE_NAME, 'readwrite');
      const store = tx.objectStore(OFFLINE_CACHE_STORE_NAME);
      // Store an isolated copy so consumer transfers (like Draco worker postMessage) never detach IDB payload
      const clonedRecord: CachedAssetRecord = {
        ...record,
        data: record.data.slice(0),
      };
      const req = store.put(clonedRecord);
      req.onsuccess = () => resolve(true);
      req.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

async function readResponseBufferWithProgress(
  res: Response,
  onProgress?: (loadedBytes: number, totalBytes: number) => void
): Promise<ArrayBuffer> {
  const contentLengthHeader = res.headers?.get?.('Content-Length');
  const expectedTotal = contentLengthHeader
    ? Number.parseInt(contentLengthHeader, 10) || 0
    : 0;

  if (!onProgress || !res.body || typeof res.body.getReader !== 'function') {
    const buf = await res.arrayBuffer();
    if (onProgress) {
      onProgress(buf.byteLength, expectedTotal || buf.byteLength);
    }
    return buf;
  }

  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let loaded = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value && value.byteLength > 0) {
      chunks.push(value);
      loaded += value.byteLength;
      onProgress(loaded, Math.max(expectedTotal, loaded));
    }
  }

  const merged = new Uint8Array(loaded);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  onProgress(loaded, Math.max(expectedTotal, loaded));
  return merged.buffer;
}

function tryLoadLocalViaXhr(
  url: string,
  timeoutMs: number
): Promise<{ buffer: ArrayBuffer; contentType: string } | null> {
  if (typeof XMLHttpRequest === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const xhr = new XMLHttpRequest();
      xhr.open('GET', url, true);
      xhr.responseType = 'arraybuffer';
      xhr.timeout = timeoutMs;
      xhr.onload = () => {
        if ((xhr.status >= 200 && xhr.status < 300) || xhr.status === 0) {
          const buf = xhr.response as ArrayBuffer | null;
          if (buf && buf.byteLength > 0) {
            resolve({
              buffer: buf,
              contentType: xhr.getResponseHeader('Content-Type') ?? '',
            });
            return;
          }
        }
        resolve(null);
      };
      xhr.onerror = () => resolve(null);
      xhr.ontimeout = () => resolve(null);
      xhr.send();
    } catch {
      resolve(null);
    }
  });
}

function resolveLocalAssetCandidateUrls(localPath: string): string[] {
  const clean = normalizePathOrUrl(localPath);
  if (!clean) return [];
  // Prefer a single canonical URL when document.baseURI is available so we never
  // issue two duplicate HTTP requests for the same relative `./assets/...` path.
  if (typeof document !== 'undefined' && document.baseURI) {
    try {
      return [new URL(clean, document.baseURI).toString()];
    } catch {
      // Fall through to raw path
    }
  }
  return [clean];
}

async function tryStage1LocalPackageAsset(
  localPath: string,
  kind: AssetKind,
  fallbackMime: string,
  timeoutMs: number,
  onProgress?: (loaded: number, total: number) => void
): Promise<{ buffer: ArrayBuffer; mimeType: string } | null> {
  const cleanKey = normalizePathOrUrl(localPath).replace(/^\.?\//, '');
  if (cleanKey && missingLocalPaths.has(cleanKey)) {
    return null;
  }

  const candidates = resolveLocalAssetCandidateUrls(localPath);
  if (candidates.length === 0) return null;

  const localTimeoutMs = Math.min(timeoutMs, isWebHttpRuntime() ? 2000 : 5000);

  for (const candidateUrl of candidates) {
    try {
      if (typeof fetch === 'function') {
        const controller =
          typeof AbortController !== 'undefined' ? new AbortController() : null;
        const timer =
          controller && typeof setTimeout === 'function'
            ? setTimeout(() => controller.abort(), localTimeoutMs)
            : null;
        try {
          const res = await fetch(candidateUrl, {
            cache: 'force-cache',
            signal: controller?.signal,
          });
          if (res && (res.ok || res.status === 0)) {
            const contentType = res.headers?.get?.('Content-Type') ?? '';
            const ctLower = contentType.toLowerCase();
            // Reject SPA HTML fallback immediately from headers without downloading the body
            if (ctLower.includes('text/html') || ctLower.includes('application/xhtml')) {
              if (controller) controller.abort();
              if (cleanKey) missingLocalPaths.add(cleanKey);
              continue;
            }
            const buf = await readResponseBufferWithProgress(res, onProgress);
            if (isValidAssetPayload(buf, kind, contentType)) {
              return {
                buffer: buf,
                mimeType:
                  contentType && !ctLower.includes('text/html')
                    ? contentType
                    : fallbackMime,
              };
            }
            if (cleanKey) missingLocalPaths.add(cleanKey);
          } else if (res && res.status === 404 && cleanKey) {
            missingLocalPaths.add(cleanKey);
          }
        } finally {
          if (timer !== null) clearTimeout(timer);
        }
      }
    } catch {
      // In Android WebView `file://`, fetch('./assets/...') may reject cleanly; fall through to XHR
    }

    if (
      typeof window !== 'undefined' &&
      (window.location?.protocol === 'file:' ||
        window.location?.protocol === 'capacitor:' ||
        candidateUrl.startsWith('file:'))
    ) {
      const xhrRes = await tryLoadLocalViaXhr(candidateUrl, localTimeoutMs);
      if (xhrRes && isValidAssetPayload(xhrRes.buffer, kind, xhrRes.contentType)) {
        if (onProgress) onProgress(xhrRes.buffer.byteLength, xhrRes.buffer.byteLength);
        return {
          buffer: xhrRes.buffer,
          mimeType: xhrRes.contentType || fallbackMime,
        };
      }
    }
  }

  if (cleanKey) missingLocalPaths.add(cleanKey);
  return null;
}

export function isDeviceOnline(): boolean {
  if (typeof navigator === 'undefined') return true;
  return navigator.onLine !== false;
}

async function tryStage3NetworkDownload(
  urls: readonly string[],
  kind: AssetKind,
  fallbackMime: string,
  timeoutMs: number,
  onProgress?: (loaded: number, total: number) => void
): Promise<{ buffer: ArrayBuffer; mimeType: string; resolvedUrl: string } | null> {
  if (typeof fetch !== 'function' || !isDeviceOnline()) return null;

  for (const url of urls) {
    const cleanUrl = normalizePathOrUrl(url);
    if (!cleanUrl || !isDeviceOnline()) continue;

    const controller =
      typeof AbortController !== 'undefined' ? new AbortController() : null;
    // Allow up to 15s for initial TLS/headers on large remote assets (21MB+ FBX);
    // cleared once headers arrive so active asset downloads can stream cleanly.
    const connectTimeoutMs = Math.min(timeoutMs, 15000);
    const connectTimer =
      controller && typeof setTimeout === 'function'
        ? setTimeout(() => controller.abort(), connectTimeoutMs)
        : null;
    let streamTimer: ReturnType<typeof setTimeout> | null = null;

    try {
      const isRemote = /^https?:\/\//i.test(cleanUrl);
      const res = await fetch(cleanUrl, {
        mode: isRemote ? 'cors' : 'same-origin',
        cache: 'default',
        signal: controller?.signal,
      });
      if (connectTimer !== null) clearTimeout(connectTimer);
      if (!res || !res.ok) continue;

      const resetStreamWatchdog = () => {
        if (!controller || typeof setTimeout !== 'function') return;
        if (streamTimer !== null) clearTimeout(streamTimer);
        streamTimer = setTimeout(() => controller.abort(), timeoutMs);
      };
      resetStreamWatchdog();

      const contentType = res.headers?.get?.('Content-Type') ?? '';
      const buffer = await readResponseBufferWithProgress(res, (loaded, total) => {
        resetStreamWatchdog();
        onProgress?.(loaded, total);
      });
      if (!isValidAssetPayload(buffer, kind, contentType)) {
        continue;
      }
      return {
        buffer,
        mimeType:
          contentType && !contentType.includes('text/html')
            ? contentType
            : fallbackMime,
        resolvedUrl: cleanUrl,
      };
    } catch {
      // Try next mirror URL
    } finally {
      if (connectTimer !== null) clearTimeout(connectTimer);
      if (streamTimer !== null) clearTimeout(streamTimer);
    }
  }

  return null;
}

function makeSmartAssetResult(
  key: string,
  localPath: string,
  remoteUrl: string,
  buffer: ArrayBuffer,
  mimeType: string,
  source: AssetSource
): SmartAssetResult {
  const blob = new Blob([buffer], { type: mimeType });
  return {
    key,
    buffer,
    blob,
    mimeType,
    source,
    size: buffer.byteLength,
    localPath,
    remoteUrl,
  };
}

/**
 * Unified 3-stage offline-first asset retrieval:
 * 1) Bundled Local App Assets (`./assets/...` inside APK/dist)
 * 2) Device IndexedDB Storage (`ModernOpsFullCacheDB`)
 * 3) Network Download + Auto-Persist to IndexedDB
 */
export async function fetchAssetSmart(
  localPath: string,
  remoteUrl: string,
  options: FetchAssetSmartOptions = {}
): Promise<SmartAssetResult | null> {
  const cleanLocal = normalizePathOrUrl(localPath);
  const cleanRemote = normalizePathOrUrl(remoteUrl);
  const key = buildCanonicalAssetKey(cleanLocal, cleanRemote);
  if (!key) return null;

  const kind =
    options.kind ?? inferAssetKind(cleanLocal || cleanRemote);
  const fallbackMime =
    options.mimeType ?? inferMimeType(kind, cleanLocal || cleanRemote);
  const timeoutMs = options.timeoutMs ?? 25000;

  if (!options.forceRefresh) {
    const inMem = memoryResultCache.get(key);
    if (inMem && inMem.buffer.byteLength > 0) {
      options.onProgress?.(inMem.size, inMem.size);
      // Always return a fresh cloned buffer view so caller transfers never detach cache
      return {
        ...inMem,
        buffer: inMem.buffer.slice(0),
      };
    }
  }

  if (!options.forceRefresh) {
    const existingFlight = inFlightRequests.get(key);
    if (existingFlight) {
      const shared = await existingFlight;
      if (!shared) return null;
      options.onProgress?.(shared.size, shared.size);
      return {
        ...shared,
        buffer: shared.buffer.slice(0),
      };
    }
  }

  const runPromise = (async (): Promise<SmartAssetResult | null> => {
    const preferIdbBeforeLocal =
      isWebHttpRuntime() &&
      Boolean(cleanRemote) &&
      cleanRemote !== cleanLocal &&
      !isKnownWebLocalAsset(cleanLocal);

    const tryLocal = async (): Promise<SmartAssetResult | null> => {
      if (options.forceRefresh || !cleanLocal) return null;
      const localAsset = await tryStage1LocalPackageAsset(
        cleanLocal,
        kind,
        fallbackMime,
        timeoutMs,
        options.onProgress
      );
      if (!localAsset) return null;
      const result = makeSmartAssetResult(
        key,
        cleanLocal,
        cleanRemote,
        localAsset.buffer,
        localAsset.mimeType,
        'local'
      );
      memoryResultCache.set(key, result);
      return {
        ...result,
        buffer: result.buffer.slice(0),
      };
    };

    const tryIdb = async (): Promise<SmartAssetResult | null> => {
      if (options.forceRefresh) return null;
      const idbCandidates = [
        key,
        cleanLocal,
        cleanRemote,
        ...(options.fallbackUrls ?? []),
      ].filter(Boolean);
      const cached = await readFromIndexedDbByCandidates(idbCandidates);
      if (!cached || !isValidAssetPayload(cached.data, kind, cached.mimeType)) {
        return null;
      }
      options.onProgress?.(cached.data.byteLength, cached.data.byteLength);
      const result = makeSmartAssetResult(
        key,
        cleanLocal,
        cleanRemote,
        cached.data,
        cached.mimeType || fallbackMime,
        'idb'
      );
      memoryResultCache.set(key, result);
      return {
        ...result,
        buffer: result.buffer.slice(0),
      };
    };

    // On web HTTP/HTTPS builds, external CDN assets aren't bundled in dist/, so check
    // IndexedDB first and avoid wasting 404/HTML round-trips on every cold start.
    // On APK/Capacitor (`file:`/`capacitor:`) and bundled assets, Stage 1 local always wins first.
    if (preferIdbBeforeLocal) {
      const idbHit = await tryIdb();
      if (idbHit) return idbHit;
    } else {
      const localHit = await tryLocal();
      if (localHit) return localHit;
      const idbHit = await tryIdb();
      if (idbHit) return idbHit;
    }

    // Stage 3: Download over network (only when online) and persist full binary into ModernOpsFullCacheDB
    if (!isDeviceOnline()) {
      return null;
    }
    const networkUrls = [cleanRemote, ...(options.fallbackUrls ?? [])].filter(
      Boolean
    );
    const downloaded = await tryStage3NetworkDownload(
      networkUrls,
      kind,
      fallbackMime,
      timeoutMs,
      options.onProgress
    );
    if (!downloaded) return null;

    await writeToIndexedDb({
      key,
      localPath: cleanLocal,
      remoteUrl: cleanRemote || downloaded.resolvedUrl,
      mimeType: downloaded.mimeType,
      kind,
      size: downloaded.buffer.byteLength,
      updatedAt: Date.now(),
      data: downloaded.buffer,
    });

    const result = makeSmartAssetResult(
      key,
      cleanLocal,
      cleanRemote || downloaded.resolvedUrl,
      downloaded.buffer,
      downloaded.mimeType,
      'network'
    );
    memoryResultCache.set(key, result);
    return {
      ...result,
      buffer: result.buffer.slice(0),
    };
  })();

  if (!options.forceRefresh) {
    inFlightRequests.set(key, runPromise);
  }
  try {
    return await runPromise;
  } finally {
    inFlightRequests.delete(key);
  }
}

export async function fetchAssetBufferSmart(
  localPath: string,
  remoteUrl: string,
  options: FetchAssetSmartOptions = {}
): Promise<ArrayBuffer | null> {
  const res = await fetchAssetSmart(localPath, remoteUrl, options);
  return res ? res.buffer : null;
}

/**
 * Returns a persistent in-session `blob:` URL backed by IndexedDB / bundled APK asset,
 * avoiding CORS blocks inside Android WebView for <img>, <audio>, <video>, and Textures.
 */
export async function fetchAssetBlobUrlSmart(
  localPath: string,
  remoteUrl: string,
  options: FetchAssetSmartOptions = {}
): Promise<string | null> {
  const key = buildCanonicalAssetKey(localPath, remoteUrl);
  if (!key) return null;

  if (!options.forceRefresh) {
    const existingUrl = blobUrlRegistry.get(key);
    if (existingUrl) return existingUrl;
    const pendingUrl = inFlightBlobUrls.get(key);
    if (pendingUrl) return pendingUrl;
  }

  const runPromise = (async (): Promise<string | null> => {
    const asset = await fetchAssetSmart(localPath, remoteUrl, options);
    if (!asset || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
      return null;
    }

    if (!options.forceRefresh) {
      const existingUrl = blobUrlRegistry.get(key);
      if (existingUrl) return existingUrl;
    } else {
      const prevUrl = blobUrlRegistry.get(key);
      if (prevUrl && typeof URL.revokeObjectURL === 'function') {
        try {
          URL.revokeObjectURL(prevUrl);
        } catch {
          // Ignore revoke error
        }
      }
    }

    const objectUrl = URL.createObjectURL(asset.blob);
    blobUrlRegistry.set(key, objectUrl);
    return objectUrl;
  })();

  if (!options.forceRefresh) {
    inFlightBlobUrls.set(key, runPromise);
  }
  try {
    return await runPromise;
  } finally {
    inFlightBlobUrls.delete(key);
  }
}

/**
 * Fetches an audio asset offline-first and decodes a cloned ArrayBuffer safely
 * with Web Audio API's `decodeAudioData` for WebView & browser compatibility.
 */
export async function decodeAudioAssetSmart(
  audioCtx: BaseAudioContext,
  localPath: string,
  remoteUrl: string,
  options: FetchAssetSmartOptions = {}
): Promise<AudioBuffer | null> {
  const asset = await fetchAssetSmart(localPath, remoteUrl, {
    ...options,
    kind: options.kind ?? 'audio',
  });
  if (!asset) return null;
  try {
    return await audioCtx.decodeAudioData(asset.buffer.slice(0));
  } catch {
    return null;
  }
}

export async function hasAssetInOfflineCache(
  localPath: string,
  remoteUrl = ''
): Promise<boolean> {
  const key = buildCanonicalAssetKey(localPath, remoteUrl);
  if (!key) return false;
  if (memoryResultCache.has(key)) return true;
  const rec = await readFromIndexedDbByCandidates([key, localPath, remoteUrl].filter(Boolean));
  return Boolean(rec && rec.data && rec.data.byteLength > 0);
}

export async function getOfflineCacheSummary(): Promise<{
  count: number;
  totalBytes: number;
  keys: string[];
}> {
  const db = await openOfflineCacheDb();
  if (!db) {
    return { count: 0, totalBytes: 0, keys: [] };
  }
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(OFFLINE_CACHE_STORE_NAME, 'readonly');
      const store = tx.objectStore(OFFLINE_CACHE_STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const rows = (req.result as CachedAssetRecord[] | undefined) ?? [];
        let totalBytes = 0;
        const keys: string[] = [];
        for (const r of rows) {
          totalBytes += r.size || r.data?.byteLength || 0;
          if (r.key) keys.push(r.key);
        }
        resolve({ count: rows.length, totalBytes, keys });
      };
      req.onerror = () => resolve({ count: 0, totalBytes: 0, keys: [] });
    } catch {
      resolve({ count: 0, totalBytes: 0, keys: [] });
    }
  });
}

export function revokeAssetBlobUrl(localPath: string, remoteUrl = ''): void {
  const key = buildCanonicalAssetKey(localPath, remoteUrl);
  const url = blobUrlRegistry.get(key);
  if (url && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
    try {
      URL.revokeObjectURL(url);
    } catch {
      // Ignore
    }
  }
  blobUrlRegistry.delete(key);
}

export function revokeAllAssetBlobUrls(): void {
  if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
    for (const url of blobUrlRegistry.values()) {
      try {
        URL.revokeObjectURL(url);
      } catch {
        // Ignore
      }
    }
  }
  blobUrlRegistry.clear();
}

export async function clearOfflineAssetCache(): Promise<void> {
  memoryResultCache.clear();
  revokeAllAssetBlobUrls();
  const db = await openOfflineCacheDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(OFFLINE_CACHE_STORE_NAME, 'readwrite');
      const store = tx.objectStore(OFFLINE_CACHE_STORE_NAME);
      const req = store.clear();
      req.onsuccess = () => resolve();
      req.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

let legacySoldierPurged = false;

const LEGACY_SOLDIER_SUBSTRS = [
  'modern_army_soldier_with_24_pro_animations',
  'tactical_soldier_game_ready_low_poly',
  'Rifle%20Idle.fbx',
  'Rifle_Idle.fbx',
  'Rifle_Run.fbx',
  'soldier_idle_fbx',
];

function isLegacySoldierCacheEntry(text: string): boolean {
  for (let i = 0; i < LEGACY_SOLDIER_SUBSTRS.length; i++) {
    if (text.includes(LEGACY_SOLDIER_SUBSTRS[i])) return true;
  }
  return false;
}

async function purgeLegacySoldierCacheFromDb(db: IDBDatabase): Promise<void> {
  try {
    for (const [k, v] of memoryResultCache.entries()) {
      if (
        isLegacySoldierCacheEntry(k) ||
        isLegacySoldierCacheEntry(v.localPath) ||
        isLegacySoldierCacheEntry(v.remoteUrl)
      ) {
        memoryResultCache.delete(k);
      }
    }
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(OFFLINE_CACHE_STORE_NAME, 'readwrite');
        const store = tx.objectStore(OFFLINE_CACHE_STORE_NAME);
        const req = store.openCursor();
        req.onsuccess = () => {
          const cursor = req.result;
          if (!cursor) {
            resolve();
            return;
          }
          const rec = cursor.value as CachedAssetRecord | undefined;
          const match =
            isLegacySoldierCacheEntry(String(cursor.key)) ||
            Boolean(rec?.key && isLegacySoldierCacheEntry(rec.key)) ||
            Boolean(rec?.localPath && isLegacySoldierCacheEntry(rec.localPath)) ||
            Boolean(rec?.remoteUrl && isLegacySoldierCacheEntry(rec.remoteUrl));
          if (match) {
            cursor.delete();
          }
          cursor.continue();
        };
        req.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  } catch {
    // Ignore cleanup errors
  }
}

export async function purgeLegacySoldierCache(): Promise<void> {
  const db = await openOfflineCacheDb();
  if (!db) return;
  await purgeLegacySoldierCacheFromDb(db);
}

export interface PreloadAllGameAssetsOptions {
  /**
   * When false, startup awaits only `required: true` core assets (concurrency 6)
   * and immediately streams optional assets (`required: false`) in the background
   * so heavy helicopters/drones/FBX never block the loading screen.
   */
  waitForOptional?: boolean;
}

/**
 * Preloads & caches core game assets (3D GLBs, Draco decoders, Audio SFX, UI images)
 * into ModernOpsFullCacheDB while streaming throttled 0-100% progress.
 * Subsequent launches resolve near-instantaneously from IndexedDB or bundled assets.
 */
export function preloadAllGameAssets(
  onProgress?: (snapshot: PreloadProgressSnapshot) => void,
  manifest: readonly GameOfflineAssetSpec[] = GAME_OFFLINE_ASSET_MANIFEST,
  options: PreloadAllGameAssetsOptions = {}
): Promise<PreloadProgressSnapshot> {
  if (preloadPromise) {
    return preloadPromise.then((finalSnap) => {
      onProgress?.(finalSnap);
      return finalSnap;
    });
  }

  const waitForOptional = options.waitForOptional !== false;

  preloadPromise = (async (): Promise<PreloadProgressSnapshot> => {
    await purgeLegacySoldierCache();
    const allItems = [...manifest];
    const primaryItems = waitForOptional
      ? allItems
      : allItems.filter((item) => item.required);
    const backgroundItems = waitForOptional
      ? []
      : allItems.filter((item) => !item.required);
    const items = primaryItems.length > 0 ? primaryItems : allItems;
    const totalCount = items.length;
    if (totalCount === 0) {
      const emptySnap: PreloadProgressSnapshot = {
        percent: 100,
        completedCount: 0,
        totalCount: 0,
        loadedBytes: 0,
        totalBytes: 0,
        currentLabelAr: 'تم تجهيز جميع الملفات',
        cacheHits: 0,
        localHits: 0,
        networkDownloads: 0,
        failedCount: 0,
        allFromCache: true,
        done: true,
      };
      onProgress?.(emptySnap);
      return emptySnap;
    }

    const loadedPerId = new Map<string, number>();
    const totalPerId = new Map<string, number>();
    for (const item of items) {
      loadedPerId.set(item.id, 0);
      totalPerId.set(item.id, item.estimatedBytes);
    }

    let completedCount = 0;
    let cacheHits = 0;
    let localHits = 0;
    let networkDownloads = 0;
    let failedCount = 0;
    let currentLabelAr = items[0]?.labelAr ?? 'فحص الذاكرة المحلية';
    let lastEmitAtMs = 0;

    const emitSnapshot = (done = false, force = false) => {
      const now = Date.now();
      if (!done && !force && now - lastEmitAtMs < 90) return;
      lastEmitAtMs = now;

      let loadedBytes = 0;
      let totalBytes = 0;
      for (const item of items) {
        loadedBytes += loadedPerId.get(item.id) ?? 0;
        totalBytes += Math.max(
          totalPerId.get(item.id) ?? item.estimatedBytes,
          loadedPerId.get(item.id) ?? 0
        );
      }
      const byteRatio = totalBytes > 0 ? loadedBytes / totalBytes : 0;
      const countRatio = totalCount > 0 ? completedCount / totalCount : 1;
      const rawPct = done
        ? 100
        : Math.round(Math.min(99, (byteRatio * 0.75 + countRatio * 0.25) * 100));

      onProgress?.({
        percent: Math.max(0, Math.min(100, rawPct)),
        completedCount,
        totalCount,
        loadedBytes,
        totalBytes,
        currentLabelAr,
        cacheHits,
        localHits,
        networkDownloads,
        failedCount,
        allFromCache: networkDownloads === 0,
        done,
      });
    };

    emitSnapshot(false, true);

    // Process critical assets with higher concurrency (6 workers) over HTTP/2 CDN
    let nextIdx = 0;
    const concurrency = Math.min(6, items.length);

    const runWorker = async () => {
      while (nextIdx < items.length) {
        const idx = nextIdx++;
        const spec = items[idx];
        currentLabelAr = spec.labelAr;

        const res = await fetchAssetSmart(spec.localPath, spec.remoteUrl, {
          fallbackUrls: spec.fallbackUrls,
          kind: spec.kind,
          mimeType: spec.mimeType,
          timeoutMs: spec.kind === 'fbx' ? 180000 : spec.required ? 45000 : 12000,
          onProgress: (loaded, total) => {
            loadedPerId.set(spec.id, loaded);
            if (total > 0) {
              totalPerId.set(spec.id, total);
            }
            emitSnapshot(false, false);
          },
        });

        completedCount++;
        if (res) {
          loadedPerId.set(spec.id, res.size);
          totalPerId.set(spec.id, res.size);
          if (res.source === 'idb') cacheHits++;
          else if (res.source === 'local') localHits++;
          else networkDownloads++;
        } else {
          failedCount++;
          const est = totalPerId.get(spec.id) ?? spec.estimatedBytes;
          loadedPerId.set(spec.id, est);
        }

        emitSnapshot(false, true);
      }
    };

    await Promise.all(Array.from({ length: concurrency }, () => runWorker()));

    // Warm optional assets silently in the background once critical assets are ready
    if (backgroundItems.length > 0 && !backgroundOptionalPreloadStarted) {
      backgroundOptionalPreloadStarted = true;
      let bgIdx = 0;
      const bgWorkers = Math.min(4, backgroundItems.length);
      const runBgWorker = async () => {
        while (bgIdx < backgroundItems.length) {
          const spec = backgroundItems[bgIdx++];
          try {
            await fetchAssetSmart(spec.localPath, spec.remoteUrl, {
              fallbackUrls: spec.fallbackUrls,
              kind: spec.kind,
              mimeType: spec.mimeType,
              timeoutMs: spec.kind === 'fbx' ? 120000 : 25000,
            });
          } catch {
            // Optional background warming is non-fatal
          }
        }
      };
      void Promise.all(Array.from({ length: bgWorkers }, () => runBgWorker()));
    }

    const finalSnap: PreloadProgressSnapshot = {
      percent: 100,
      completedCount,
      totalCount,
      loadedBytes: Array.from(loadedPerId.values()).reduce((a, b) => a + b, 0),
      totalBytes: Array.from(totalPerId.values()).reduce((a, b) => a + b, 0),
      currentLabelAr:
        networkDownloads > 0
          ? 'تم تحميل وحفظ ملفات اللعبة على الذاكرة'
          : 'تم استرجاع جميع الملفات من الذاكرة المحلية',
      cacheHits,
      localHits,
      networkDownloads,
      failedCount,
      allFromCache: networkDownloads === 0,
      done: true,
    };
    onProgress?.(finalSnap);
    return finalSnap;
  })();

  return preloadPromise;
}

export function resetPreloadCacheStateForTests(): void {
  memoryResultCache.clear();
  inFlightRequests.clear();
  inFlightBlobUrls.clear();
  missingLocalPaths.clear();
  revokeAllAssetBlobUrls();
  preloadPromise = null;
  backgroundOptionalPreloadStarted = false;
  dbOpenPromise = null;
}
