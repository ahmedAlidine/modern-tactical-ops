import {
  VersionStorageLike,
  isValidOtaUpdateUrl,
  normalizeVersionString,
  saveInstalledGameVersion,
} from '../config/appVersion';
import {
  OTA_CACHE_STORE_NAME,
  isDeviceOnline,
  openOfflineCacheDb,
} from './offlineAssetCache';

export const OTA_CACHE_PREFIX = 'modern-ops-ota-v';
export const OTA_MANIFEST_KEY = '__ota_manifest__';
export const OTA_ACTIVE_VERSION_STORAGE_KEY = 'ota_active_cache_version';

export interface OtaFileRecord {
  key: string;
  path: string;
  url: string;
  version: string;
  mimeType: string;
  size: number;
  updatedAt: number;
  data: ArrayBuffer;
}

export interface OtaManifestRecord {
  key: typeof OTA_MANIFEST_KEY;
  version: string;
  url: string;
  downloadedAt: number;
  fileCount: number;
  totalBytes: number;
  files: string[];
  mode: 'full-offline' | 'cross-origin-redirect';
}

export type OtaUpdateStage =
  | 'checking'
  | 'downloading'
  | 'caching'
  | 'restarting'
  | 'skipped'
  | 'error';

export interface OtaProgressSnapshot {
  stage: OtaUpdateStage;
  percent: number;
  completedFiles: number;
  totalFiles: number;
  loadedBytes: number;
  totalBytes: number;
  currentFileLabel: string;
  statusTextAr: string;
  currentVersion: string;
  targetVersion: string;
}

export interface SmartOtaInstallOptions {
  currentVersion: string;
  targetVersion: string;
  updateUrl: string;
  currentOrigin?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
  cachesImpl?: CacheStorage | null;
  storage?: VersionStorageLike | null;
  isOnline?: boolean;
  onProgress?: (snapshot: OtaProgressSnapshot) => void;
}

export interface SmartOtaInstallResult {
  ok: boolean;
  mode: 'full-offline' | 'cross-origin-redirect' | 'failed';
  manifest?: OtaManifestRecord;
  error?: string;
}

export function getOtaCacheName(version: string): string {
  const clean = normalizeVersionString(version) || '0.0.0';
  return `${OTA_CACHE_PREFIX}${clean}`;
}

function getDefaultCacheStorage(): CacheStorage | null {
  try {
    if (typeof window !== 'undefined' && 'caches' in window && window.caches) {
      return window.caches;
    }
  } catch {
    // Ignore restricted contexts
  }
  return null;
}

function getDefaultOrigin(): string {
  try {
    if (typeof window !== 'undefined' && window.location?.origin) {
      return window.location.origin;
    }
  } catch {
    // Ignore
  }
  return '';
}

function shouldSkipAssetCandidate(rawRef: string): boolean {
  const trimmed = rawRef.trim();
  if (!trimmed) return true;
  const lower = trimmed.toLowerCase();
  return (
    lower.startsWith('data:') ||
    lower.startsWith('blob:') ||
    lower.startsWith('javascript:') ||
    lower.startsWith('mailto:') ||
    lower.startsWith('#')
  );
}

function inferOtaMimeType(urlStr: string, headerMime: string | null): string {
  const cleanHeader = String(headerMime ?? '').trim();
  if (cleanHeader && cleanHeader !== 'application/octet-stream') {
    return cleanHeader;
  }
  const lower = urlStr.toLowerCase().split('?')[0].split('#')[0];
  if (lower.endsWith('.html') || lower.endsWith('.htm')) return 'text/html; charset=utf-8';
  if (lower.endsWith('.js') || lower.endsWith('.mjs')) return 'application/javascript; charset=utf-8';
  if (lower.endsWith('.css')) return 'text/css; charset=utf-8';
  if (lower.endsWith('.json') || lower.endsWith('.webmanifest')) return 'application/json; charset=utf-8';
  if (lower.endsWith('.svg')) return 'image/svg+xml';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.wasm')) return 'application/wasm';
  if (lower.endsWith('.mp3')) return 'audio/mpeg';
  if (lower.endsWith('.glb')) return 'model/gltf-binary';
  return 'application/octet-stream';
}

function toRelativeCacheKey(assetUrl: string, baseUrl: string): string {
  try {
    const parsed = new URL(assetUrl);
    const base = new URL(baseUrl);
    if (parsed.origin === base.origin) {
      let rel = parsed.pathname;
      const baseDir = base.pathname.endsWith('/')
        ? base.pathname
        : base.pathname.slice(0, base.pathname.lastIndexOf('/') + 1);
      if (baseDir && baseDir !== '/' && rel.startsWith(baseDir)) {
        rel = `./${rel.slice(baseDir.length)}`;
      } else {
        rel = `.${rel}`;
      }
      return rel || './index.html';
    }
  } catch {
    // Fallback
  }
  return assetUrl;
}

function formatShortFileLabel(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    const segments = parsed.pathname.split('/').filter(Boolean);
    const last = segments[segments.length - 1] || 'index.html';
    return last.length > 28 ? `${last.slice(0, 25)}...` : last;
  } catch {
    return rawUrl.length > 28 ? `${rawUrl.slice(0, 25)}...` : rawUrl;
  }
}

/**
 * Extracts same-origin asset URLs referenced in an HTML entry document
 * (`<script src>`, `<link href>` for stylesheets/preload/modulepreload/manifest/icons, `<img src>`).
 */
export function extractAssetUrlsFromHtml(html: string, baseUrl: string): string[] {
  if (!html || !baseUrl) return [];
  let baseOrigin = '';
  try {
    baseOrigin = new URL(baseUrl).origin;
  } catch {
    return [];
  }

  const found = new Set<string>();
  const addCandidate = (rawRef: string | undefined) => {
    if (!rawRef || shouldSkipAssetCandidate(rawRef)) return;
    try {
      const resolved = new URL(rawRef.trim(), baseUrl);
      if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') return;
      if (resolved.origin !== baseOrigin) return;
      // Avoid re-downloading the exact root HTML as a sub-asset
      const normalizedSelf = new URL(baseUrl);
      if (
        resolved.pathname === normalizedSelf.pathname &&
        resolved.search === normalizedSelf.search
      ) {
        return;
      }
      found.add(resolved.toString());
    } catch {
      // Skip malformed references
    }
  };

  // Match <script ... src="...">
  const scriptRe = /<script\b[^>]*\bsrc\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))/gi;
  let m: RegExpExecArray | null;
  while ((m = scriptRe.exec(html)) !== null) {
    addCandidate(m[1] || m[2] || m[3]);
  }

  // Match <link ... rel="..." href="...">
  const linkTagRe = /<link\b[^>]*>/gi;
  const relRe = /\brel\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))/i;
  const hrefRe = /\bhref\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))/i;
  while ((m = linkTagRe.exec(html)) !== null) {
    const tag = m[0];
    const relMatch = relRe.exec(tag);
    const hrefMatch = hrefRe.exec(tag);
    const rel = String(relMatch?.[1] || relMatch?.[2] || relMatch?.[3] || '').toLowerCase();
    const href = hrefMatch?.[1] || hrefMatch?.[2] || hrefMatch?.[3];
    if (
      rel.includes('stylesheet') ||
      rel.includes('modulepreload') ||
      rel.includes('preload') ||
      rel.includes('manifest') ||
      rel.includes('icon')
    ) {
      addCandidate(href);
    }
  }

  // Match <img ... src="...">
  const imgRe = /<img\b[^>]*\bsrc\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))/gi;
  while ((m = imgRe.exec(html)) !== null) {
    addCandidate(m[1] || m[2] || m[3]);
  }

  return Array.from(found);
}

/**
 * Extracts icon URLs from a parsed Web App Manifest JSON string.
 */
export function extractAssetUrlsFromManifest(manifestJson: string, manifestUrl: string): string[] {
  try {
    const data = JSON.parse(manifestJson) as { icons?: Array<{ src?: unknown }> };
    if (!Array.isArray(data?.icons)) return [];
    const baseOrigin = new URL(manifestUrl).origin;
    const out = new Set<string>();
    for (const icon of data.icons) {
      if (typeof icon?.src !== 'string' || shouldSkipAssetCandidate(icon.src)) continue;
      try {
        const resolved = new URL(icon.src, manifestUrl);
        if (resolved.origin === baseOrigin) {
          out.add(resolved.toString());
        }
      } catch {
        // Ignore invalid icon URI
      }
    }
    return Array.from(out);
  } catch {
    return [];
  }
}

export async function saveOtaFileToIndexedDb(record: OtaFileRecord): Promise<boolean> {
  const db = await openOfflineCacheDb();
  if (!db || !db.objectStoreNames.contains(OTA_CACHE_STORE_NAME)) return false;

  return new Promise<boolean>((resolve) => {
    try {
      const tx = db.transaction(OTA_CACHE_STORE_NAME, 'readwrite');
      const store = tx.objectStore(OTA_CACHE_STORE_NAME);
      const safeRecord: OtaFileRecord = {
        ...record,
        data: record.data.slice(0),
      };
      const req = store.put(safeRecord);
      req.onsuccess = () => resolve(true);
      req.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

export async function getOtaFileFromIndexedDb(key: string): Promise<OtaFileRecord | null> {
  const db = await openOfflineCacheDb();
  if (!db || !db.objectStoreNames.contains(OTA_CACHE_STORE_NAME)) return null;

  return new Promise<OtaFileRecord | null>((resolve) => {
    try {
      const tx = db.transaction(OTA_CACHE_STORE_NAME, 'readonly');
      const store = tx.objectStore(OTA_CACHE_STORE_NAME);
      const req = store.get(key);
      req.onsuccess = () => {
        const rec = req.result as OtaFileRecord | undefined;
        if (rec && rec.data instanceof ArrayBuffer && rec.data.byteLength > 0) {
          resolve(rec);
        } else {
          resolve(null);
        }
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveOtaManifestToIndexedDb(
  manifest: OtaManifestRecord
): Promise<boolean> {
  const db = await openOfflineCacheDb();
  if (!db || !db.objectStoreNames.contains(OTA_CACHE_STORE_NAME)) return false;

  return new Promise<boolean>((resolve) => {
    try {
      const tx = db.transaction(OTA_CACHE_STORE_NAME, 'readwrite');
      const store = tx.objectStore(OTA_CACHE_STORE_NAME);
      const req = store.put(manifest);
      req.onsuccess = () => resolve(true);
      req.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

export async function getOtaManifestFromIndexedDb(): Promise<OtaManifestRecord | null> {
  const db = await openOfflineCacheDb();
  if (!db || !db.objectStoreNames.contains(OTA_CACHE_STORE_NAME)) return null;

  return new Promise<OtaManifestRecord | null>((resolve) => {
    try {
      const tx = db.transaction(OTA_CACHE_STORE_NAME, 'readonly');
      const store = tx.objectStore(OTA_CACHE_STORE_NAME);
      const req = store.get(OTA_MANIFEST_KEY);
      req.onsuccess = () => {
        const rec = req.result as OtaManifestRecord | undefined;
        resolve(rec && typeof rec.version === 'string' ? rec : null);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function purgeOldOtaFilesFromIndexedDb(keepVersion: string): Promise<void> {
  const cleanKeep = normalizeVersionString(keepVersion);
  const db = await openOfflineCacheDb();
  if (!db || !db.objectStoreNames.contains(OTA_CACHE_STORE_NAME)) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(OTA_CACHE_STORE_NAME, 'readwrite');
      const store = tx.objectStore(OTA_CACHE_STORE_NAME);
      if (typeof store.openCursor !== 'function') {
        resolve();
        return;
      }
      const req = store.openCursor();
      req.onsuccess = () => {
        const cursor = req.result;
        if (!cursor) {
          resolve();
          return;
        }
        const key = String(cursor.key);
        const val = cursor.value as Partial<OtaFileRecord> | undefined;
        if (key !== OTA_MANIFEST_KEY && val?.version && val.version !== cleanKeep) {
          cursor.delete();
        }
        cursor.continue();
      };
      req.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function clearOldOtaBrowserCaches(
  keepCacheName: string,
  cachesImpl: CacheStorage | null = getDefaultCacheStorage()
): Promise<void> {
  if (!cachesImpl || typeof cachesImpl.keys !== 'function') return;
  try {
    const keys = await cachesImpl.keys();
    await Promise.all(
      keys
        .filter((k) => k.startsWith(OTA_CACHE_PREFIX) && k !== keepCacheName)
        .map((k) => cachesImpl.delete(k))
    );
  } catch {
    // Ignore Cache API cleanup errors
  }
}

async function fetchWithTimeout(
  fetchImpl: typeof fetch,
  url: string,
  init: RequestInit,
  timeoutMs: number
): Promise<Response> {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer =
    controller && typeof setTimeout === 'function'
      ? setTimeout(() => controller.abort(), timeoutMs)
      : null;
  try {
    return await fetchImpl(url, {
      ...init,
      signal: controller?.signal,
    });
  } finally {
    if (timer !== null) clearTimeout(timer);
  }
}

async function putInCacheSafe(
  cache: Cache | null,
  key: string,
  buffer: ArrayBuffer,
  mimeType: string
): Promise<void> {
  if (!cache || typeof Response === 'undefined') return;
  try {
    const res = new Response(buffer.slice(0), {
      status: 200,
      headers: { 'Content-Type': mimeType },
    });
    await cache.put(key, res);
  } catch {
    // Ignore individual Cache API write failure (IndexedDB still holds the copy)
  }
}

/**
 * Full Smart OTA Update engine:
 * 1. Downloads entry HTML + all referenced JS/CSS/manifest/icon assets from `updateUrl`
 * 2. Stores every file in IndexedDB (`ModernOpsFullCacheDB/ota_files`) and Cache API (`modern-ops-ota-v*`)
 * 3. Updates `localStorage('installed_game_version')` ONLY after caching completes cleanly
 * 4. Gracefully supports cross-origin Publish URLs (if CORS blocks reading HTML, verifies reachability before redirect)
 * 5. Never overwrites `localStorage` if the device is offline or the update server cannot be reached
 */
export async function downloadAndInstallOtaUpdate(
  options: SmartOtaInstallOptions
): Promise<SmartOtaInstallResult> {
  const currentVersion = normalizeVersionString(options.currentVersion);
  const targetVersion = normalizeVersionString(options.targetVersion);
  const rawUrl = String(options.updateUrl || '').trim();
  const online = options.isOnline ?? isDeviceOnline();
  const fetchImpl = options.fetchImpl ?? (typeof fetch === 'function' ? fetch : null);
  const cachesImpl = options.cachesImpl !== undefined ? options.cachesImpl : getDefaultCacheStorage();
  const storage =
    options.storage !== undefined
      ? options.storage
      : typeof window !== 'undefined'
        ? window.localStorage
        : null;
  const currentOrigin = options.currentOrigin ?? getDefaultOrigin();
  const timeoutMs = options.timeoutMs ?? 15000;

  if (!online || !fetchImpl || !targetVersion || !isValidOtaUpdateUrl(rawUrl)) {
    return {
      ok: false,
      mode: 'failed',
      error: 'لا يوجد اتصال بالإنترنت أو رابط التحديث غير صالح',
    };
  }

  let targetOrigin = '';
  let cacheBustedEntryUrl = rawUrl;
  try {
    const parsed = new URL(rawUrl);
    targetOrigin = parsed.origin;
    parsed.searchParams.set('v', targetVersion);
    cacheBustedEntryUrl = parsed.toString();
  } catch {
    return {
      ok: false,
      mode: 'failed',
      error: 'رابط التحديث غير صالح',
    };
  }

  const emit = (partial: Omit<OtaProgressSnapshot, 'currentVersion' | 'targetVersion'>) => {
    options.onProgress?.({
      ...partial,
      currentVersion,
      targetVersion,
    });
  };

  emit({
    stage: 'downloading',
    percent: 6,
    completedFiles: 0,
    totalFiles: 1,
    loadedBytes: 0,
    totalBytes: 0,
    currentFileLabel: 'index.html',
    statusTextAr: 'جاري تنزيل التحديث...',
  });

  // Step 1: Fetch entry HTML from Publish URL
  let entryRes: Response | null = null;
  try {
    entryRes = await fetchWithTimeout(
      fetchImpl,
      cacheBustedEntryUrl,
      { mode: 'cors', cache: 'no-store' },
      timeoutMs
    );
  } catch {
    entryRes = null;
  }

  // Handle cross-origin Publish URL where CORS blocks reading body directly
  if (!entryRes || (!entryRes.ok && targetOrigin && currentOrigin && targetOrigin !== currentOrigin)) {
    const isCrossOrigin = Boolean(targetOrigin && currentOrigin && targetOrigin !== currentOrigin);
    if (isCrossOrigin) {
      let reachable = false;
      try {
        await fetchWithTimeout(
          fetchImpl,
          cacheBustedEntryUrl,
          { mode: 'no-cors', cache: 'no-store' },
          Math.min(timeoutMs, 8000)
        );
        reachable = true;
      } catch {
        reachable = false;
      }

      if (reachable) {
        emit({
          stage: 'caching',
          percent: 85,
          completedFiles: 1,
          totalFiles: 1,
          loadedBytes: 0,
          totalBytes: 0,
          currentFileLabel: 'Publish App',
          statusTextAr: 'جاري تجهيز التحديث الجديد...',
        });

        const manifest: OtaManifestRecord = {
          key: OTA_MANIFEST_KEY,
          version: targetVersion,
          url: rawUrl,
          downloadedAt: Date.now(),
          fileCount: 0,
          totalBytes: 0,
          files: [],
          mode: 'cross-origin-redirect',
        };
        await saveOtaManifestToIndexedDb(manifest);
        saveInstalledGameVersion(targetVersion, storage);
        try {
          storage?.setItem(OTA_ACTIVE_VERSION_STORAGE_KEY, targetVersion);
        } catch {
          // Ignore storage errors
        }

        emit({
          stage: 'restarting',
          percent: 100,
          completedFiles: 1,
          totalFiles: 1,
          loadedBytes: 0,
          totalBytes: 0,
          currentFileLabel: `v${targetVersion}`,
          statusTextAr: 'تم التحديث! جاري إعادة التشغيل...',
        });

        return { ok: true, mode: 'cross-origin-redirect', manifest };
      }
    }

    emit({
      stage: 'error',
      percent: 0,
      completedFiles: 0,
      totalFiles: 1,
      loadedBytes: 0,
      totalBytes: 0,
      currentFileLabel: '',
      statusTextAr: 'تعذر تحميل التحديث — تشغيل النسخة المحلية',
    });
    return {
      ok: false,
      mode: 'failed',
      error: 'تعذر تحميل ملفات التحديث من الخادم',
    };
  }

  if (!entryRes.ok) {
    return {
      ok: false,
      mode: 'failed',
      error: `فشل تحميل التحديث (${entryRes.status})`,
    };
  }

  const entryBuffer = await entryRes.arrayBuffer();
  if (!entryBuffer || entryBuffer.byteLength === 0) {
    return {
      ok: false,
      mode: 'failed',
      error: 'ملف التحديث الرئيسي فارغ',
    };
  }

  const entryMime = inferOtaMimeType('index.html', entryRes.headers?.get?.('Content-Type'));
  const htmlText = new TextDecoder('utf-8').decode(entryBuffer);
  const discoveredUrls = extractAssetUrlsFromHtml(htmlText, entryRes.url || rawUrl);

  // Open target version Cache API bucket
  const cacheName = getOtaCacheName(targetVersion);
  let targetCache: Cache | null = null;
  if (cachesImpl && typeof cachesImpl.open === 'function') {
    try {
      targetCache = await cachesImpl.open(cacheName);
    } catch {
      targetCache = null;
    }
  }

  const savedKeys: string[] = [];
  let loadedBytes = entryBuffer.byteLength;
  const now = Date.now();

  // Save HTML entry first into IndexedDB & Cache API
  await saveOtaFileToIndexedDb({
    key: './index.html',
    path: './index.html',
    url: rawUrl,
    version: targetVersion,
    mimeType: entryMime,
    size: entryBuffer.byteLength,
    updatedAt: now,
    data: entryBuffer,
  });
  savedKeys.push('./index.html');
  await putInCacheSafe(targetCache, './index.html', entryBuffer, entryMime);
  await putInCacheSafe(targetCache, './', entryBuffer, entryMime);
  await putInCacheSafe(targetCache, rawUrl, entryBuffer, entryMime);

  // Expand manifest icons if webmanifest is referenced
  const queue = [...discoveredUrls];
  const visited = new Set<string>(queue);
  const totalEstimatedFiles = () => Math.max(1, 1 + visited.size);
  let completedFiles = 1;

  emit({
    stage: 'downloading',
    percent: Math.min(80, Math.round((completedFiles / totalEstimatedFiles()) * 85)),
    completedFiles,
    totalFiles: totalEstimatedFiles(),
    loadedBytes,
    totalBytes: loadedBytes,
    currentFileLabel: 'index.html',
    statusTextAr: 'جاري تنزيل التحديث...',
  });

  // Download referenced assets with bounded concurrency (4 workers)
  let nextIdx = 0;
  let criticalMiss = false;
  const concurrency = Math.min(4, Math.max(1, queue.length));

  const runWorker = async () => {
    while (nextIdx < queue.length) {
      const idx = nextIdx++;
      const assetUrl = queue[idx];
      const label = formatShortFileLabel(assetUrl);
      const isCritical = /\.(?:m?js|css)(?:[?#]|$)/i.test(assetUrl);

      try {
        const res = await fetchWithTimeout(
          fetchImpl,
          assetUrl,
          { mode: 'cors', cache: 'reload' },
          timeoutMs
        );
        if (!res || !res.ok) {
          if (isCritical) criticalMiss = true;
          completedFiles++;
          continue;
        }

        const buf = await res.arrayBuffer();
        if (!buf || buf.byteLength === 0) {
          if (isCritical) criticalMiss = true;
          completedFiles++;
          continue;
        }

        const mime = inferOtaMimeType(assetUrl, res.headers?.get?.('Content-Type'));
        const relKey = toRelativeCacheKey(assetUrl, entryRes?.url || rawUrl);

        // If this is a webmanifest, queue its icon assets for offline support
        if (assetUrl.toLowerCase().includes('manifest')) {
          try {
            const manifestText = new TextDecoder('utf-8').decode(buf);
            const iconUrls = extractAssetUrlsFromManifest(manifestText, assetUrl);
            for (const iconUrl of iconUrls) {
              if (!visited.has(iconUrl)) {
                visited.add(iconUrl);
                queue.push(iconUrl);
              }
            }
          } catch {
            // Ignore malformed manifest
          }
        }

        await saveOtaFileToIndexedDb({
          key: relKey,
          path: relKey,
          url: assetUrl,
          version: targetVersion,
          mimeType: mime,
          size: buf.byteLength,
          updatedAt: Date.now(),
          data: buf,
        });
        await putInCacheSafe(targetCache, relKey, buf, mime);
        await putInCacheSafe(targetCache, assetUrl, buf, mime);

        loadedBytes += buf.byteLength;
        savedKeys.push(relKey);
      } catch {
        if (isCritical) criticalMiss = true;
      }

      completedFiles++;
      const totalFiles = totalEstimatedFiles();
      const pct = Math.min(88, Math.max(8, Math.round((completedFiles / totalFiles) * 85)));
      emit({
        stage: 'downloading',
        percent: pct,
        completedFiles,
        totalFiles,
        loadedBytes,
        totalBytes: loadedBytes,
        currentFileLabel: label,
        statusTextAr: 'جاري تنزيل التحديث...',
      });
    }
  };

  if (queue.length > 0) {
    await Promise.all(Array.from({ length: concurrency }, () => runWorker()));
  }

  // If critical JS/CSS bundles failed to download, abort cleanly so offline app stays intact
  if (criticalMiss && savedKeys.length <= 1 && discoveredUrls.length > 0) {
    emit({
      stage: 'error',
      percent: 0,
      completedFiles,
      totalFiles: totalEstimatedFiles(),
      loadedBytes,
      totalBytes: loadedBytes,
      currentFileLabel: '',
      statusTextAr: 'فشل حفظ ملفات التحديث — ستعمل النسخة الحالية',
    });
    return {
      ok: false,
      mode: 'failed',
      error: 'تعذر تحميل الملفات الأساسية للتحديث',
    };
  }

  emit({
    stage: 'caching',
    percent: 94,
    completedFiles,
    totalFiles: totalEstimatedFiles(),
    loadedBytes,
    totalBytes: loadedBytes,
    currentFileLabel: `v${targetVersion}`,
    statusTextAr: 'جاري حفظ الملفات للعمل أوفلاين...',
  });

  const manifest: OtaManifestRecord = {
    key: OTA_MANIFEST_KEY,
    version: targetVersion,
    url: rawUrl,
    downloadedAt: Date.now(),
    fileCount: savedKeys.length,
    totalBytes: loadedBytes,
    files: savedKeys,
    mode: 'full-offline',
  };

  await saveOtaManifestToIndexedDb(manifest);
  await purgeOldOtaFilesFromIndexedDb(targetVersion);
  await clearOldOtaBrowserCaches(cacheName, cachesImpl);

  // Persist new version in localStorage ONLY after caching completes successfully
  saveInstalledGameVersion(targetVersion, storage);
  try {
    storage?.setItem(OTA_ACTIVE_VERSION_STORAGE_KEY, targetVersion);
  } catch {
    // Ignore storage errors
  }

  emit({
    stage: 'restarting',
    percent: 100,
    completedFiles: totalEstimatedFiles(),
    totalFiles: totalEstimatedFiles(),
    loadedBytes,
    totalBytes: loadedBytes,
    currentFileLabel: `v${targetVersion}`,
    statusTextAr: 'تم تنزيل التحديث! جاري إعادة التشغيل...',
  });

  return {
    ok: true,
    mode: 'full-offline',
    manifest,
  };
}
