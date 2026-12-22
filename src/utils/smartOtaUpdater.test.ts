import test from 'node:test';
import assert from 'node:assert/strict';
import {
  INSTALLED_VERSION_STORAGE_KEY,
} from '../config/appVersion.ts';
import {
  OFFLINE_CACHE_DB_NAME,
  OTA_CACHE_STORE_NAME,
  resetPreloadCacheStateForTests,
} from './offlineAssetCache.ts';
import {
  OTA_CACHE_PREFIX,
  OtaProgressSnapshot,
  downloadAndInstallOtaUpdate,
  extractAssetUrlsFromHtml,
  extractAssetUrlsFromManifest,
  getOtaCacheName,
  getOtaFileFromIndexedDb,
  getOtaManifestFromIndexedDb,
} from './smartOtaUpdater.ts';

function createMemoryStorage(initial: Record<string, string> = {}) {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    setItem(key: string, value: string) {
      map.set(key, value);
    },
  };
}

function createMockCacheStorage() {
  const buckets = new Map<string, Map<string, Response>>();
  const cachesImpl = {
    async open(name: string) {
      if (!buckets.has(name)) buckets.set(name, new Map());
      const map = buckets.get(name)!;
      return {
        async put(req: RequestInfo | URL, res: Response) {
          map.set(String(req), res);
        },
        async match(req: RequestInfo | URL) {
          return map.get(String(req));
        },
      } as unknown as Cache;
    },
    async keys() {
      return Array.from(buckets.keys());
    },
    async delete(name: string) {
      return buckets.delete(name);
    },
  } as unknown as CacheStorage;
  return { cachesImpl, buckets };
}

function createMockIdb() {
  const stores = new Map<string, Map<string, unknown>>();
  const makeReq = <T>(getValue: () => T) => {
    const req: { result?: T; onsuccess?: (() => void) | null; onerror?: (() => void) | null } = {};
    queueMicrotask(() => {
      req.result = getValue();
      req.onsuccess?.();
    });
    return req;
  };
  const factory = {
    open(dbName: string) {
      assert.equal(dbName, OFFLINE_CACHE_DB_NAME);
      const openReq: {
        result?: unknown;
        onupgradeneeded?: (() => void) | null;
        onsuccess?: (() => void) | null;
        onerror?: (() => void) | null;
        onblocked?: (() => void) | null;
      } = {};
      const db = {
        objectStoreNames: { contains: (n: string) => stores.has(n) },
        createObjectStore(n: string) {
          if (!stores.has(n)) stores.set(n, new Map());
          return { createIndex: () => undefined };
        },
        transaction(n: string) {
          if (!stores.has(n)) stores.set(n, new Map());
          const map = stores.get(n)!;
          return {
            objectStore: () => ({
              get: (k: string) => makeReq(() => map.get(k)),
              put: (v: { key: string }) =>
                makeReq(() => {
                  map.set(v.key, v);
                  return v.key;
                }),
              openCursor: () => {
                const entries = Array.from(map.entries());
                let idx = 0;
                const req: { result?: unknown; onsuccess?: (() => void) | null } = {};
                const step = () => {
                  if (idx >= entries.length) {
                    req.result = null;
                    req.onsuccess?.();
                    return;
                  }
                  const [k, val] = entries[idx++];
                  req.result = {
                    key: k,
                    value: val,
                    delete: () => map.delete(k),
                    continue: () => queueMicrotask(step),
                  };
                  req.onsuccess?.();
                };
                queueMicrotask(step);
                return req;
              },
            }),
          };
        },
        close: () => undefined,
        onversionchange: null as (() => void) | null,
      };
      queueMicrotask(() => {
        openReq.result = db;
        openReq.onupgradeneeded?.();
        openReq.onsuccess?.();
      });
      return openReq;
    },
  };
  return { factory, stores };
}

test('extractAssetUrlsFromHtml and extractAssetUrlsFromManifest resolve same-origin assets only', () => {
  const html = `
    <!doctype html>
    <html>
      <head>
        <link rel="stylesheet" href="./assets/main.css" />
        <link rel="modulepreload" href="/assets/vendor.js" />
        <link rel="manifest" href="./manifest.webmanifest" />
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Cairo" />
      </head>
      <body>
        <script type="module" src="./assets/index.js"></script>
        <img src="data:image/png;base64,abc" />
      </body>
    </html>
  `;
  const urls = extractAssetUrlsFromHtml(html, 'https://game.example.com/');
  assert.deepEqual(urls, [
    'https://game.example.com/assets/index.js',
    'https://game.example.com/assets/main.css',
    'https://game.example.com/assets/vendor.js',
    'https://game.example.com/manifest.webmanifest',
  ]);

  const manifestIcons = extractAssetUrlsFromManifest(
    JSON.stringify({
      icons: [
        { src: './icon-192.png' },
        { src: 'https://cdn.other.com/icon.png' },
      ],
    }),
    'https://game.example.com/manifest.webmanifest'
  );
  assert.deepEqual(manifestIcons, ['https://game.example.com/icon-192.png']);
});

test('downloadAndInstallOtaUpdate downloads files to IndexedDB + Cache API and updates localStorage after completion', async () => {
  const prevIdb = (globalThis as Record<string, unknown>).indexedDB;
  const { factory, stores } = createMockIdb();
  const { cachesImpl, buckets } = createMockCacheStorage();
  const storage = createMemoryStorage({ [INSTALLED_VERSION_STORAGE_KEY]: '1.0.30' });

  // Seed an older OTA cache to verify cleanup after new version succeeds
  await cachesImpl.open(`${OTA_CACHE_PREFIX}1.0.29`);

  try {
    (globalThis as Record<string, unknown>).indexedDB = factory;
    resetPreloadCacheStateForTests();

    const files = new Map<string, { body: string; type: string }>([
      [
        'https://game.example.com/',
        {
          body: '<!doctype html><html><head><link rel="stylesheet" href="./assets/app.css"><link rel="manifest" href="./manifest.webmanifest"></head><body><script type="module" src="./assets/app.js"></script></body></html>',
          type: 'text/html; charset=utf-8',
        },
      ],
      [
        'https://game.example.com/assets/app.css',
        { body: 'body{background:#000;}', type: 'text/css' },
      ],
      [
        'https://game.example.com/assets/app.js',
        { body: 'console.log("v1.0.31");', type: 'application/javascript' },
      ],
      [
        'https://game.example.com/manifest.webmanifest',
        {
          body: JSON.stringify({ icons: [{ src: './icon-192.png' }] }),
          type: 'application/json',
        },
      ],
      [
        'https://game.example.com/icon-192.png',
        { body: 'PNG_ICON_BYTES', type: 'image/png' },
      ],
    ]);

    const progressLog: OtaProgressSnapshot[] = [];
    const mockFetch = (async (input: RequestInfo | URL) => {
      const cleanUrl = String(input).replace(/\?v=1\.0\.31$/, '');
      const hit = files.get(cleanUrl);
      if (!hit) return new Response('not found', { status: 404 });
      return new Response(hit.body, {
        status: 200,
        headers: { 'Content-Type': hit.type },
      });
    }) as typeof fetch;

    const result = await downloadAndInstallOtaUpdate({
      currentVersion: '1.0.30',
      targetVersion: '1.0.31',
      updateUrl: 'https://game.example.com/',
      currentOrigin: 'https://game.example.com',
      fetchImpl: mockFetch,
      cachesImpl,
      storage,
      isOnline: true,
      onProgress: (snap) => progressLog.push(snap),
    });

    assert.equal(result.ok, true);
    assert.equal(result.mode, 'full-offline');
    assert.equal(storage.getItem(INSTALLED_VERSION_STORAGE_KEY), '1.0.31');
    assert.equal(progressLog[progressLog.length - 1]?.percent, 100);
    assert.equal(progressLog[progressLog.length - 1]?.stage, 'restarting');

    // Old OTA cache removed, new cache populated
    assert.equal(buckets.has(`${OTA_CACHE_PREFIX}1.0.29`), false);
    assert.equal(buckets.has(getOtaCacheName('1.0.31')), true);
    assert.equal(buckets.get(getOtaCacheName('1.0.31'))?.has('./index.html'), true);

    // IndexedDB ota_files populated with files and manifest
    const otaStore = stores.get(OTA_CACHE_STORE_NAME);
    assert.ok(otaStore && otaStore.size >= 5);
    const savedJs = await getOtaFileFromIndexedDb('./assets/app.js');
    assert.ok(savedJs);
    assert.equal(savedJs.version, '1.0.31');

    const manifest = await getOtaManifestFromIndexedDb();
    assert.ok(manifest);
    assert.equal(manifest.version, '1.0.31');
    assert.equal(manifest.mode, 'full-offline');
    assert.equal(manifest.fileCount, 5);
  } finally {
    resetPreloadCacheStateForTests();
    (globalThis as Record<string, unknown>).indexedDB = prevIdb;
  }
});

test('downloadAndInstallOtaUpdate supports cross-origin CORS fallback and protects localStorage on network failure', async () => {
  const prevIdb = (globalThis as Record<string, unknown>).indexedDB;
  const { factory } = createMockIdb();
  const { cachesImpl } = createMockCacheStorage();
  const storage = createMemoryStorage({ [INSTALLED_VERSION_STORAGE_KEY]: '1.0.30' });

  try {
    (globalThis as Record<string, unknown>).indexedDB = factory;
    resetPreloadCacheStateForTests();

    // 1) Cross-origin CORS blocks body read, no-cors probe succeeds
    const corsFetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.mode === 'cors') {
        throw new TypeError('Failed to fetch (CORS)');
      }
      return new Response('', { status: 200 });
    }) as typeof fetch;

    const crossOriginOk = await downloadAndInstallOtaUpdate({
      currentVersion: '1.0.30',
      targetVersion: '1.0.31',
      updateUrl: 'https://published-v31.example.com/',
      currentOrigin: 'https://installed-v30.example.com',
      fetchImpl: corsFetch,
      cachesImpl,
      storage,
      isOnline: true,
    });
    assert.equal(crossOriginOk.ok, true);
    assert.equal(crossOriginOk.mode, 'cross-origin-redirect');
    assert.equal(storage.getItem(INSTALLED_VERSION_STORAGE_KEY), '1.0.31');

    // 2) Full network failure must NOT overwrite localStorage
    const failStorage = createMemoryStorage({ [INSTALLED_VERSION_STORAGE_KEY]: '1.0.30' });
    const failingFetch = (async () => {
      throw new TypeError('Network unreachable');
    }) as typeof fetch;

    const failed = await downloadAndInstallOtaUpdate({
      currentVersion: '1.0.30',
      targetVersion: '1.0.32',
      updateUrl: 'https://published-v32.example.com/',
      currentOrigin: 'https://installed-v30.example.com',
      fetchImpl: failingFetch,
      cachesImpl,
      storage: failStorage,
      isOnline: true,
    });
    assert.equal(failed.ok, false);
    assert.equal(failed.mode, 'failed');
    assert.equal(failStorage.getItem(INSTALLED_VERSION_STORAGE_KEY), '1.0.30');
  } finally {
    resetPreloadCacheStateForTests();
    (globalThis as Record<string, unknown>).indexedDB = prevIdb;
  }
});
