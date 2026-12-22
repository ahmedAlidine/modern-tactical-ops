export const APP_VERSION = '1.0.31';
export const INSTALLED_VERSION_STORAGE_KEY = 'installed_game_version';
export const SILENT_UPDATE_DELAY_MS = 1200;

export interface FirebaseAppConfig {
  /** Primary schema field in Firebase RTDB `/app_config/version` */
  version: string;
  /** Primary schema field in Firebase RTDB `/app_config/url` */
  url: string;
  /** Legacy alias kept in sync with `version` */
  latest_version: string;
  /** Legacy alias kept in sync with `url` */
  update_url: string;
  force_update: boolean;
  update_message: string;
}

export const DEFAULT_FIREBASE_APP_CONFIG: FirebaseAppConfig = {
  version: APP_VERSION,
  url: '',
  latest_version: APP_VERSION,
  update_url: '',
  force_update: false,
  update_message: 'يتوفر إصدار جديد يتضمن تحسينات وتحديثات للعبة',
};

export interface VersionStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function normalizeVersionString(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .trim()
    .replace(/^["']+|["']+$/g, '')
    .trim()
    .replace(/^v/i, '');
}

/**
 * Ensures `localStorage('installed_game_version')` is initialized to APP_VERSION ("1.0.31")
 * on first install, then returns the active locally installed version string.
 */
export function ensureInitialInstalledVersion(
  storage: VersionStorageLike | null | undefined =
    typeof window !== 'undefined' ? window.localStorage : null
): string {
  if (!storage) return APP_VERSION;
  try {
    const saved = normalizeVersionString(storage.getItem(INSTALLED_VERSION_STORAGE_KEY));
    if (saved) return saved;
    storage.setItem(INSTALLED_VERSION_STORAGE_KEY, APP_VERSION);
    return APP_VERSION;
  } catch {
    return APP_VERSION;
  }
}

/**
 * Reads the locally installed game version from localStorage('installed_game_version'),
 * falling back to APP_VERSION on first launch or storage unavailability.
 */
export function getInstalledGameVersion(
  storage: Pick<VersionStorageLike, 'getItem'> | null | undefined =
    typeof window !== 'undefined' ? window.localStorage : null
): string {
  if (!storage) return APP_VERSION;
  try {
    const saved = normalizeVersionString(storage.getItem(INSTALLED_VERSION_STORAGE_KEY));
    return saved || APP_VERSION;
  } catch {
    return APP_VERSION;
  }
}

export function saveInstalledGameVersion(
  version: string,
  storage: Pick<VersionStorageLike, 'setItem'> | null | undefined =
    typeof window !== 'undefined' ? window.localStorage : null
): string {
  const clean = normalizeVersionString(version) || APP_VERSION;
  if (!storage) return clean;
  try {
    storage.setItem(INSTALLED_VERSION_STORAGE_KEY, clean);
  } catch {
    // Ignore storage quota / private browsing errors
  }
  return clean;
}

/**
 * Parses `/app_config` payload from Firebase Realtime Database.
 * Prioritizes `{ version, url }` and falls back to legacy `{ latest_version, update_url }`.
 */
export function parseAppConfigPayload(rawInput: unknown): FirebaseAppConfig {
  if (!rawInput || typeof rawInput !== 'object') {
    return { ...DEFAULT_FIREBASE_APP_CONFIG };
  }
  const raw = rawInput as Record<string, unknown>;
  const rawVersion =
    normalizeVersionString(raw.version) ||
    normalizeVersionString(raw.latest_version) ||
    normalizeVersionString(raw.latestVersion) ||
    normalizeVersionString(raw.new_version) ||
    normalizeVersionString(raw.app_version) ||
    DEFAULT_FIREBASE_APP_CONFIG.version;
  const rawUrlCandidate =
    (typeof raw.url === 'string' && raw.url.trim()) ||
    (typeof raw.update_url === 'string' && raw.update_url.trim()) ||
    (typeof raw.updateUrl === 'string' && raw.updateUrl.trim()) ||
    (typeof raw.publish_url === 'string' && raw.publish_url.trim()) ||
    (typeof raw.publishUrl === 'string' && raw.publishUrl.trim()) ||
    (typeof raw.link === 'string' && raw.link.trim()) ||
    '';
  const rawUrl = rawUrlCandidate.replace(/^["']+|["']+$/g, '').trim();
  const updateMessage =
    typeof raw.update_message === 'string' && raw.update_message.trim().length > 0
      ? raw.update_message.trim()
      : typeof raw.message === 'string' && raw.message.trim().length > 0
        ? raw.message.trim()
        : DEFAULT_FIREBASE_APP_CONFIG.update_message;

  return {
    version: rawVersion,
    url: rawUrl,
    latest_version: rawVersion,
    update_url: rawUrl,
    force_update: Boolean(raw.force_update ?? raw.forceUpdate),
    update_message: updateMessage,
  };
}

/**
 * Validates that an OTA update URL is a safe http/https absolute URL.
 */
export function isValidOtaUpdateUrl(rawUrl: string): boolean {
  const clean = String(rawUrl || '').trim();
  if (!clean) return false;
  try {
    const parsed = new URL(clean);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

/**
 * Compares two semantic version strings (e.g. "1.0.31" vs "1.0.30").
 * Returns > 0 when a > b, < 0 when a < b, 0 when equal.
 */
export function compareVersions(a: string, b: string): number {
  const cleanA = normalizeVersionString(a)
    .split(/[^0-9]+/)
    .filter(Boolean)
    .map((n) => Number.parseInt(n, 10) || 0);
  const cleanB = normalizeVersionString(b)
    .split(/[^0-9]+/)
    .filter(Boolean)
    .map((n) => Number.parseInt(n, 10) || 0);
  const len = Math.max(cleanA.length, cleanB.length, 3);
  for (let i = 0; i < len; i++) {
    const va = cleanA[i] ?? 0;
    const vb = cleanB[i] ?? 0;
    if (va !== vb) return va > vb ? 1 : -1;
  }
  return 0;
}

export function isNewerVersionAvailable(
  remoteVersion: string,
  installedVersion = getInstalledGameVersion()
): boolean {
  const cleanRemote = normalizeVersionString(remoteVersion);
  if (!cleanRemote) return false;
  return compareVersions(cleanRemote, installedVersion) > 0;
}

export function shouldTriggerOtaUpdate(
  cfg: Pick<FirebaseAppConfig, 'version' | 'url' | 'latest_version' | 'update_url'>,
  installedVersion = getInstalledGameVersion(),
  isOnline = typeof navigator !== 'undefined' ? navigator.onLine !== false : true
): boolean {
  if (!isOnline) return false;
  const remoteVersion =
    normalizeVersionString(cfg.version) || normalizeVersionString(cfg.latest_version);
  const targetUrl = String(cfg.url || cfg.update_url || '').trim();
  if (!remoteVersion || !isValidOtaUpdateUrl(targetUrl)) return false;
  return compareVersions(remoteVersion, installedVersion) > 0;
}

export function isMandatoryUpdateRequired(
  cfg: FirebaseAppConfig,
  currentVersion = getInstalledGameVersion()
): boolean {
  const remoteVersion =
    normalizeVersionString(cfg.version) || normalizeVersionString(cfg.latest_version);
  return isNewerVersionAvailable(remoteVersion, currentVersion);
}

/**
 * Builds the cache-busted reload URL for OTA updates without duplicating `?v=`.
 */
export function buildCacheBustUpdateUrl(
  updateUrl: string,
  currentHref: string,
  remoteVersion: string
): string {
  const cleanRemote = normalizeVersionString(remoteVersion) || APP_VERSION;
  const cleanUpdate = String(updateUrl || '').trim();
  try {
    const target = cleanUpdate
      ? new URL(cleanUpdate, currentHref)
      : new URL(currentHref);
    target.searchParams.set('v', cleanRemote);
    return target.toString();
  } catch {
    const sep = (cleanUpdate || currentHref).includes('?') ? '&' : '?';
    return `${cleanUpdate || currentHref}${sep}v=${encodeURIComponent(cleanRemote)}`;
  }
}

export async function clearBrowserCaches(): Promise<void> {
  if (typeof window === 'undefined' || !('caches' in window)) return;
  try {
    const keys = await window.caches.keys();
    await Promise.all(keys.map((key) => window.caches.delete(key)));
  } catch {
    // Ignore cache API failures on restricted contexts
  }
}
