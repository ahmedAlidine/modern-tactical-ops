import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CachedAssetRecord,
  GameOfflineAssetSpec,
  OFFLINE_CACHE_DB_NAME,
  decodeAudioAssetSmart,
  fetchAssetBlobUrlSmart,
  fetchAssetSmart,
  getOfflineCacheSummary,
  hasAssetInOfflineCache,
  isValidAssetPayload,
  preloadAllGameAssets,
  resetPreloadCacheStateForTests,
} from './offlineAssetCache';

function makeGlbBytes(size = 256): ArrayBuffer {
  const arr = new Uint8Array(size);
  // Magic header "glTF"
  arr[0] = 0x67;
  arr[1] = 0x6c;
  arr[2] = 0x54;
  arr[3] = 0x46;
  arr[4] = 2;
  return arr.buffer;
}

function makeWasmBytes(size = 128): ArrayBuffer {
  const arr = new Uint8Array(size);
  // Magic header "\0asm"
  arr[0] = 0x00;
  arr[1] = 0x61;
  arr[2] = 0x73;
  arr[3] = 0x6d;
  arr[4] = 1;
  return arr.buffer;
}

function makeAudioBytes(size = 128): ArrayBuffer {
  const arr = new Uint8Array(size);
  // ID3 tag
  arr[0] = 0x49;
  arr[1] = 0x44;
  arr[2] = 0x33;
  return arr.buffer;
}

function createMockIndexedDbFactory() {
  const stores = new Map<string, Map<string, CachedAssetRecord>>();

  const makeReq = <T>(getValue: () => T) => {
    const req: {
      result?: T;
      onsuccess?: (() => void) | null;
      onerror?: (() => void) | null;
    } = {};
    queueMicrotask(() => {
      req.result = getValue();
      req.onsuccess?.();
    });
    return req;
  };

  const mockFactory = {
    open(dbName: string) {
      assert.equal(dbName, OFFLINE_CACHE_DB_NAME);
      const openReq: {
        result?: unknown;
        onupgradeneeded?: (() => void) | null;
        onsuccess?: (() => void) | null;
        onerror?: (() => void) | null;
        onblocked?: (() => void) | null;
      } = {};

      const dbObj = {
        objectStoreNames: {
          contains: (name: string) => stores.has(name),
        },
        createObjectStore(name: string) {
          if (!stores.has(name)) stores.set(name, new Map());
          return {
            createIndex: () => undefined,
          };
        },
        transaction(storeName: string) {
          if (!stores.has(storeName)) stores.set(storeName, new Map());
          const storeMap = stores.get(storeName)!;
          return {
            objectStore: () => ({
              get: (key: string) => makeReq(() => storeMap.get(key)),
              getAll: () => makeReq(() => Array.from(storeMap.values())),
              put: (val: CachedAssetRecord) =>
                makeReq(() => {
                  storeMap.set(val.key, {
                    ...val,
                    data: val.data.slice(0),
                  });
                  return val.key;
                }),
              clear: () =>
                makeReq(() => {
                  storeMap.clear();
                  return undefined;
                }),
              index: (indexName: string) => ({
                get: (target: string) =>
                  makeReq(() => {
                    for (const rec of storeMap.values()) {
                      if (indexName === 'remoteUrl' && rec.remoteUrl === target) {
                        return rec;
                      }
                      if (indexName === 'localPath' && rec.localPath === target) {
                        return rec;
                      }
                    }
                    return undefined;
                  }),
              }),
            }),
          };
        },
        close: () => undefined,
        onversionchange: null as (() => void) | null,
      };

      queueMicrotask(() => {
        openReq.result = dbObj;
        openReq.onupgradeneeded?.();
        openReq.onsuccess?.();
      });

      return openReq;
    },
  };

  return { mockFactory, stores };
}

test('isValidAssetPayload validates GLB/WASM magic headers and rejects SPA HTML fallbacks', () => {
  const htmlBytes = new TextEncoder().encode(
    '<!doctype html><html><body>Modern Ops SPA Fallback</body></html>'
  ).buffer;

  assert.equal(isValidAssetPayload(htmlBytes, 'glb', 'text/html'), false);
  assert.equal(isValidAssetPayload(htmlBytes, 'image', 'image/png'), false);
  assert.equal(isValidAssetPayload(makeGlbBytes(256), 'glb', 'model/gltf-binary'), true);
  assert.equal(isValidAssetPayload(makeWasmBytes(128), 'wasm', 'application/wasm'), true);
  assert.equal(isValidAssetPayload(makeAudioBytes(128), 'audio', 'audio/mpeg'), true);
});

test('fetchAssetSmart follows APK Local -> ModernOpsFullCacheDB -> Network priority with fallback retry', async () => {
  const { mockFactory } = createMockIndexedDbFactory();
  const prevIdb = (globalThis as Record<string, unknown>).indexedDB;
  const prevFetch = globalThis.fetch;

  try {
    (globalThis as Record<string, unknown>).indexedDB = mockFactory;
    resetPreloadCacheStateForTests();

    const calls: string[] = [];
    const glbBuf = makeGlbBytes(512);

    // 1. Local APK path missing (returns SPA HTML), primary remote 404s, fallback mirror succeeds
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      calls.push(url);
      if (url.startsWith('./assets/')) {
        return new Response('<!doctype html><html></html>', {
          status: 200,
          headers: { 'Content-Type': 'text/html' },
        });
      }
      if (url.includes('primary.example')) {
        return new Response('Not found', { status: 404 });
      }
      return new Response(glbBuf.slice(0), {
        status: 200,
        headers: {
          'Content-Type': 'model/gltf-binary',
          'Content-Length': String(glbBuf.byteLength),
        },
      });
    }) as typeof fetch;

    const firstResult = await fetchAssetSmart(
      './assets/models/test_tank.glb',
      'https://primary.example/test_tank.glb',
      {
        fallbackUrls: ['https://fallback.example/test_tank.glb'],
        kind: 'glb',
      }
    );

    assert.ok(firstResult);
    assert.equal(firstResult.source, 'network');
    assert.equal(firstResult.size, 512);
    assert.equal(
      calls.includes('https://fallback.example/test_tank.glb'),
      true
    );

    // Verify stored in ModernOpsFullCacheDB
    const hasCached = await hasAssetInOfflineCache('./assets/models/test_tank.glb');
    assert.equal(hasCached, true);
    const summary = await getOfflineCacheSummary();
    assert.equal(summary.count, 1);
    assert.equal(summary.totalBytes, 512);

    // 2. Simulate app restart by clearing in-memory map ONLY (keep IndexedDB intact)
    // and ensure Stage 2 resolves from ModernOpsFullCacheDB with ZERO remote network fetch!
    resetPreloadCacheStateForTests();
    const remoteCallsAfterRestart: string[] = [];
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      remoteCallsAfterRestart.push(url);
      if (url.startsWith('./assets/')) {
        return new Response('<!doctype html>', {
          status: 200,
          headers: { 'Content-Type': 'text/html' },
        });
      }
      throw new Error('Offline! Network must not be hit when cached in IndexedDB');
    }) as typeof fetch;

    const secondResult = await fetchAssetSmart(
      './assets/models/test_tank.glb',
      'https://primary.example/test_tank.glb',
      { kind: 'glb' }
    );
    assert.ok(secondResult);
    assert.equal(secondResult.source, 'idb');
    assert.equal(secondResult.size, 512);
    assert.equal(
      remoteCallsAfterRestart.some((u) => u.startsWith('https://')),
      false
    );

    // 3. Stage 1 Bundled APK asset takes highest priority when present locally
    resetPreloadCacheStateForTests();
    const apkCalls: string[] = [];
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      apkCalls.push(url);
      return new Response(makeGlbBytes(640), {
        status: 200,
        headers: { 'Content-Type': 'model/gltf-binary' },
      });
    }) as typeof fetch;

    const apkResult = await fetchAssetSmart(
      './assets/models/bundled_apk.glb',
      'https://primary.example/bundled_apk.glb',
      { kind: 'glb' }
    );
    assert.ok(apkResult);
    assert.equal(apkResult.source, 'local');
    assert.equal(apkResult.size, 640);
    assert.equal(apkCalls.length, 1);
    assert.equal(apkCalls[0], './assets/models/bundled_apk.glb');
  } finally {
    resetPreloadCacheStateForTests();
    (globalThis as Record<string, unknown>).indexedDB = prevIdb;
    globalThis.fetch = prevFetch;
  }
});

test('preloadAllGameAssets streams 0-100% progress, caches offline, and supports blob URLs + Audio decode', async () => {
  const { mockFactory } = createMockIndexedDbFactory();
  const prevIdb = (globalThis as Record<string, unknown>).indexedDB;
  const prevFetch = globalThis.fetch;

  try {
    (globalThis as Record<string, unknown>).indexedDB = mockFactory;
    resetPreloadCacheStateForTests();

    const miniManifest: GameOfflineAssetSpec[] = [
      {
        id: 'tank',
        labelAr: 'دبابة M1',
        localPath: './assets/models/tank.glb',
        remoteUrl: 'https://cdn.example/tank.glb',
        kind: 'glb',
        mimeType: 'model/gltf-binary',
        estimatedBytes: 512,
        required: true,
      },
      {
        id: 'sfx',
        labelAr: 'صوت السلاح',
        localPath: './assets/audio/fire.mp3',
        remoteUrl: 'https://cdn.example/fire.mp3',
        kind: 'audio',
        mimeType: 'audio/mpeg',
        estimatedBytes: 256,
        required: true,
      },
      {
        id: 'optional_missing',
        labelAr: 'ملف إضافي',
        localPath: './assets/models/opt.glb',
        remoteUrl: 'https://cdn.example/missing.glb',
        kind: 'glb',
        mimeType: 'model/gltf-binary',
        estimatedBytes: 200,
        required: false,
      },
    ];

    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith('./assets/')) {
        return new Response('<html></html>', {
          status: 404,
          headers: { 'Content-Type': 'text/html' },
        });
      }
      if (url.endsWith('tank.glb')) {
        return new Response(makeGlbBytes(512), {
          status: 200,
          headers: { 'Content-Type': 'model/gltf-binary' },
        });
      }
      if (url.endsWith('fire.mp3')) {
        return new Response(makeAudioBytes(256), {
          status: 200,
          headers: { 'Content-Type': 'audio/mpeg' },
        });
      }
      return new Response('not found', { status: 404 });
    }) as typeof fetch;

    const pcts: number[] = [];
    const firstSnap = await preloadAllGameAssets((s) => pcts.push(s.percent), miniManifest);
    assert.equal(firstSnap.done, true);
    assert.equal(firstSnap.percent, 100);
    assert.equal(firstSnap.networkDownloads, 2);
    assert.equal(firstSnap.failedCount, 1);
    assert.equal(firstSnap.allFromCache, false);
    assert.equal(pcts[pcts.length - 1], 100);

    // Blob URL & AudioContext decode work cleanly without hitting network again
    const blobUrl = await fetchAssetBlobUrlSmart(
      './assets/audio/fire.mp3',
      'https://cdn.example/fire.mp3',
      { kind: 'audio' }
    );
    assert.ok(blobUrl && blobUrl.startsWith('blob:'));

    const mockAudioCtx = {
      decodeAudioData: async (ab: ArrayBuffer) =>
        ({ byteLength: ab.byteLength, duration: 1.2 } as unknown as AudioBuffer),
    } as unknown as BaseAudioContext;
    const decoded = await decodeAudioAssetSmart(
      mockAudioCtx,
      './assets/audio/fire.mp3',
      'https://cdn.example/fire.mp3'
    );
    assert.ok(decoded);
    assert.equal((decoded as unknown as { byteLength: number }).byteLength, 256);

    // Second launch after memory reset loads everything cached offline from IndexedDB
    resetPreloadCacheStateForTests();
    const offlineManifest = miniManifest.slice(0, 2);
    const secondSnap = await preloadAllGameAssets(undefined, offlineManifest);
    assert.equal(secondSnap.done, true);
    assert.equal(secondSnap.percent, 100);
    assert.equal(secondSnap.cacheHits, 2);
    assert.equal(secondSnap.networkDownloads, 0);
    assert.equal(secondSnap.allFromCache, true);
  } finally {
    resetPreloadCacheStateForTests();
    (globalThis as Record<string, unknown>).indexedDB = prevIdb;
    globalThis.fetch = prevFetch;
  }
});

test('offline mode (navigator.onLine === false) skips Stage 3 network waits immediately while serving IndexedDB hits', async () => {
  const { mockFactory } = createMockIndexedDbFactory();
  const prevIdb = (globalThis as Record<string, unknown>).indexedDB;
  const prevFetch = globalThis.fetch;
  const prevNavDesc = Object.getOwnPropertyDescriptor(globalThis, 'navigator');

  try {
    (globalThis as Record<string, unknown>).indexedDB = mockFactory;
    resetPreloadCacheStateForTests();

    // Seed one asset while online
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith('./assets/')) {
        return new Response('<html></html>', {
          status: 404,
          headers: { 'Content-Type': 'text/html' },
        });
      }
      return new Response(makeGlbBytes(384), {
        status: 200,
        headers: { 'Content-Type': 'model/gltf-binary' },
      });
    }) as typeof fetch;

    const seeded = await fetchAssetSmart(
      './assets/models/cached_offline.glb',
      'https://cdn.example/cached_offline.glb',
      { kind: 'glb' }
    );
    assert.ok(seeded);

    // Go completely offline
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: { onLine: false },
    });
    resetPreloadCacheStateForTests();

    const networkAttempts: string[] = [];
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (!url.startsWith('./assets/')) {
        networkAttempts.push(url);
      }
      return new Response('<html></html>', {
        status: 404,
        headers: { 'Content-Type': 'text/html' },
      });
    }) as typeof fetch;

    const hit = await fetchAssetSmart(
      './assets/models/cached_offline.glb',
      'https://cdn.example/cached_offline.glb',
      { kind: 'glb' }
    );
    assert.ok(hit);
    assert.equal(hit.source, 'idb');
    assert.equal(networkAttempts.length, 0);

    const miss = await fetchAssetSmart(
      './assets/models/never_cached.glb',
      'https://cdn.example/never_cached.glb',
      { kind: 'glb' }
    );
    assert.equal(miss, null);
    assert.equal(networkAttempts.length, 0);
  } finally {
    resetPreloadCacheStateForTests();
    (globalThis as Record<string, unknown>).indexedDB = prevIdb;
    globalThis.fetch = prevFetch;
    if (prevNavDesc) {
      Object.defineProperty(globalThis, 'navigator', prevNavDesc);
    } else {
      delete (globalThis as Record<string, unknown>).navigator;
    }
  }
});

test('concurrent fetchAssetBlobUrlSmart calls deduplicate and never revoke active blob URLs', async () => {
  const prevIdb = (globalThis as Record<string, unknown>).indexedDB;
  const prevFetch = globalThis.fetch;
  const prevCreateObj = URL.createObjectURL;
  const prevRevokeObj = URL.revokeObjectURL;

  (globalThis as Record<string, unknown>).indexedDB = createMockIndexedDbFactory();
  let createdSeq = 0;
  const revoked: string[] = [];
  URL.createObjectURL = () => `blob:test-url-${++createdSeq}`;
  URL.revokeObjectURL = (url: string) => {
    revoked.push(url);
  };
  globalThis.fetch = (async () =>
    new Response(makeWasmBytes(256), {
      status: 200,
      headers: { 'Content-Type': 'application/wasm' },
    })) as typeof fetch;

  try {
    resetPreloadCacheStateForTests();
    const [urlA, urlB] = await Promise.all([
      fetchAssetBlobUrlSmart(
        './assets/draco/draco_decoder.wasm',
        'https://cdn.example/draco_decoder.wasm',
        { kind: 'wasm', mimeType: 'application/wasm' }
      ),
      fetchAssetBlobUrlSmart(
        './assets/draco/draco_decoder.wasm',
        'https://cdn.example/draco_decoder.wasm',
        { kind: 'wasm', mimeType: 'application/wasm' }
      ),
    ]);
    assert.equal(urlA, 'blob:test-url-1');
    assert.equal(urlB, 'blob:test-url-1');
    assert.equal(createdSeq, 1);
    assert.equal(revoked.length, 0);
  } finally {
    resetPreloadCacheStateForTests();
    (globalThis as Record<string, unknown>).indexedDB = prevIdb;
    globalThis.fetch = prevFetch;
    URL.createObjectURL = prevCreateObj;
    URL.revokeObjectURL = prevRevokeObj;
  }
});

test('preloadAllGameAssets with waitForOptional: false completes immediately after required assets and warms optional in background', async () => {
  const { mockFactory } = createMockIndexedDbFactory();
  const prevIdb = (globalThis as Record<string, unknown>).indexedDB;
  const prevFetch = globalThis.fetch;

  const optionalGate = { release: () => undefined as void };
  const optionalStarted = new Promise<void>((resolve) => {
    const startFetch = async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith('./assets/')) {
        return new Response('<html></html>', {
          status: 404,
          headers: { 'Content-Type': 'text/html' },
        });
      }
      if (url.includes('req.glb')) {
        return new Response(makeGlbBytes(320), {
          status: 200,
          headers: { 'Content-Type': 'model/gltf-binary' },
        });
      }
      if (url.includes('opt.glb')) {
        resolve();
        await new Promise<void>((r) => {
          optionalGate.release = r;
        });
        return new Response(makeGlbBytes(640), {
          status: 200,
          headers: { 'Content-Type': 'model/gltf-binary' },
        });
      }
      return new Response('not found', { status: 404 });
    };
    globalThis.fetch = startFetch as typeof fetch;
  });

  try {
    (globalThis as Record<string, unknown>).indexedDB = mockFactory;
    resetPreloadCacheStateForTests();

    const manifest: GameOfflineAssetSpec[] = [
      {
        id: 'req_asset',
        labelAr: 'أصل أساسي',
        localPath: './assets/models/req.glb',
        remoteUrl: 'https://cdn.example/req.glb',
        kind: 'glb',
        mimeType: 'model/gltf-binary',
        estimatedBytes: 320,
        required: true,
      },
      {
        id: 'opt_asset',
        labelAr: 'أصل اختياري',
        localPath: './assets/models/opt_bg.glb',
        remoteUrl: 'https://cdn.example/opt.glb',
        kind: 'glb',
        mimeType: 'model/gltf-binary',
        estimatedBytes: 640,
        required: false,
      },
    ];

    const snap = await preloadAllGameAssets(undefined, manifest, {
      waitForOptional: false,
    });
    assert.equal(snap.done, true);
    assert.equal(snap.percent, 100);
    assert.equal(snap.totalCount, 1);
    assert.equal(snap.networkDownloads, 1);

    await optionalStarted;
    optionalGate.release();
  } finally {
    optionalGate.release();
    resetPreloadCacheStateForTests();
    (globalThis as Record<string, unknown>).indexedDB = prevIdb;
    globalThis.fetch = prevFetch;
  }
});

test('missingLocalPaths prevents repeat dead local probes for HTML/404 assets', async () => {
  const { mockFactory } = createMockIndexedDbFactory();
  const prevIdb = (globalThis as Record<string, unknown>).indexedDB;
  const prevFetch = globalThis.fetch;

  try {
    (globalThis as Record<string, unknown>).indexedDB = mockFactory;
    resetPreloadCacheStateForTests();

    let localProbeCount = 0;
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith('./assets/')) {
        localProbeCount++;
        return new Response('<!doctype html><html></html>', {
          status: 200,
          headers: { 'Content-Type': 'text/html' },
        });
      }
      return new Response('not found', { status: 404 });
    }) as typeof fetch;

    const first = await fetchAssetSmart(
      './assets/models/missing_once.glb',
      'https://cdn.example/missing_once.glb',
      { kind: 'glb' }
    );
    assert.equal(first, null);
    assert.equal(localProbeCount, 1);

    const second = await fetchAssetSmart(
      './assets/models/missing_once.glb',
      'https://cdn.example/missing_once.glb',
      { kind: 'glb' }
    );
    assert.equal(second, null);
    assert.equal(localProbeCount, 1);
  } finally {
    resetPreloadCacheStateForTests();
    (globalThis as Record<string, unknown>).indexedDB = prevIdb;
    globalThis.fetch = prevFetch;
  }
});


