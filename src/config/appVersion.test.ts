import test from 'node:test';
import assert from 'node:assert/strict';
import {
  APP_VERSION,
  INSTALLED_VERSION_STORAGE_KEY,
  buildCacheBustUpdateUrl,
  compareVersions,
  DEFAULT_FIREBASE_APP_CONFIG,
  ensureInitialInstalledVersion,
  getInstalledGameVersion,
  isMandatoryUpdateRequired,
  isNewerVersionAvailable,
  parseAppConfigPayload,
  saveInstalledGameVersion,
  shouldTriggerOtaUpdate,
} from './appVersion.ts';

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

test('APP_VERSION and INSTALLED_VERSION_STORAGE_KEY defaults', () => {
  assert.equal(APP_VERSION, '1.0.31');
  assert.equal(INSTALLED_VERSION_STORAGE_KEY, 'installed_game_version');
  assert.equal(DEFAULT_FIREBASE_APP_CONFIG.version, '1.0.31');
  assert.equal(DEFAULT_FIREBASE_APP_CONFIG.url, '');
  assert.equal(DEFAULT_FIREBASE_APP_CONFIG.latest_version, '1.0.31');
  assert.equal(DEFAULT_FIREBASE_APP_CONFIG.force_update, false);
});

test('ensureInitialInstalledVersion seeds 1.0.31 on first launch and preserves saved version', () => {
  const storage = createMemoryStorage();
  assert.equal(ensureInitialInstalledVersion(storage), '1.0.31');
  assert.equal(storage.getItem(INSTALLED_VERSION_STORAGE_KEY), '1.0.31');

  saveInstalledGameVersion('1.0.32', storage);
  assert.equal(ensureInitialInstalledVersion(storage), '1.0.32');
});

test('parseAppConfigPayload supports primary { version, url } and legacy { latest_version, update_url }', () => {
  const modern = parseAppConfigPayload({
    version: '1.0.31',
    url: 'https://publish.example.com/',
  });
  assert.equal(modern.version, '1.0.31');
  assert.equal(modern.url, 'https://publish.example.com/');
  assert.equal(modern.latest_version, '1.0.31');
  assert.equal(modern.update_url, 'https://publish.example.com/');

  const legacy = parseAppConfigPayload({
    latest_version: 'v1.0.32',
    update_url: 'https://legacy.example.com/',
  });
  assert.equal(legacy.version, '1.0.32');
  assert.equal(legacy.url, 'https://legacy.example.com/');

  const empty = parseAppConfigPayload(null);
  assert.equal(empty.version, '1.0.31');
  assert.equal(empty.url, '');

  const flexible = parseAppConfigPayload({
    latestVersion: ' "v1.0.35" ',
    publish_url: ' "https://new-publish.example.com/" ',
    message: ' تحديث مهم ',
    forceUpdate: true,
  });
  assert.equal(flexible.version, '1.0.35');
  assert.equal(flexible.url, 'https://new-publish.example.com/');
  assert.equal(flexible.update_message, 'تحديث مهم');
  assert.equal(flexible.force_update, true);

  const camelUrl = parseAppConfigPayload({
    app_version: '1.0.36',
    updateUrl: 'https://camel.example.com/app',
  });
  assert.equal(camelUrl.version, '1.0.36');
  assert.equal(camelUrl.url, 'https://camel.example.com/app');
});

test('shouldTriggerOtaUpdate enforces online, newer version, and valid url', () => {
  assert.equal(
    shouldTriggerOtaUpdate(
      parseAppConfigPayload({ version: '1.0.31', url: 'https://app.example.com/' }),
      '1.0.30',
      true
    ),
    true
  );
  // Same version -> no update
  assert.equal(
    shouldTriggerOtaUpdate(
      parseAppConfigPayload({ version: '1.0.30', url: 'https://app.example.com/' }),
      '1.0.30',
      true
    ),
    false
  );
  // Missing url -> no update
  assert.equal(
    shouldTriggerOtaUpdate(
      parseAppConfigPayload({ version: '1.0.31', url: '' }),
      '1.0.30',
      true
    ),
    false
  );
  // Offline -> no update
  assert.equal(
    shouldTriggerOtaUpdate(
      parseAppConfigPayload({ version: '1.0.31', url: 'https://app.example.com/' }),
      '1.0.30',
      false
    ),
    false
  );
  // Unsafe scheme -> no update
  assert.equal(
    shouldTriggerOtaUpdate(
      parseAppConfigPayload({ version: '1.0.31', url: 'javascript:alert(1)' }),
      '1.0.30',
      true
    ),
    false
  );
});

test('compareVersions handles equal and newer semver values accurately', () => {
  assert.equal(compareVersions('1.0.0', '1.0.0'), 0);
  assert.equal(compareVersions('v1.0.0', '1.0.0'), 0);
  assert.equal(compareVersions('1.0.1', '1.0.0'), 1);
  assert.equal(compareVersions('1.2.0', '1.1.9'), 1);
  assert.equal(compareVersions('2.0.0', '1.9.9'), 1);
  assert.equal(compareVersions('0.9.9', '1.0.0'), -1);
});

test('getInstalledGameVersion falls back to APP_VERSION when empty and reads saved value afterward', () => {
  const storage = createMemoryStorage();
  assert.equal(getInstalledGameVersion(storage), APP_VERSION);

  saveInstalledGameVersion('v1.0.1', storage);
  assert.equal(storage.getItem(INSTALLED_VERSION_STORAGE_KEY), '1.0.1');
  assert.equal(getInstalledGameVersion(storage), '1.0.1');
});

test('isNewerVersionAvailable prevents repeat update once installed_game_version matches remote version', () => {
  const storage = createMemoryStorage();
  assert.equal(
    isNewerVersionAvailable('1.0.32', getInstalledGameVersion(storage)),
    true
  );

  saveInstalledGameVersion('1.0.32', storage);

  assert.equal(
    isNewerVersionAvailable('1.0.32', getInstalledGameVersion(storage)),
    false
  );
  assert.equal(
    isMandatoryUpdateRequired(
      {
        version: '1.0.32',
        url: '',
        latest_version: '1.0.32',
        force_update: true,
        update_url: '',
        update_message: '',
      },
      getInstalledGameVersion(storage)
    ),
    false
  );

  assert.equal(
    isNewerVersionAvailable('1.0.33', getInstalledGameVersion(storage)),
    true
  );
});

test('buildCacheBustUpdateUrl appends ?v= cleanly with or without updateUrl', () => {
  assert.equal(
    buildCacheBustUpdateUrl('', 'https://game.example.com/?autostart=1', '1.0.1'),
    'https://game.example.com/?autostart=1&v=1.0.1'
  );
  assert.equal(
    buildCacheBustUpdateUrl('https://cdn.example.com/play', 'https://game.example.com/', '1.0.2'),
    'https://cdn.example.com/play?v=1.0.2'
  );
});
