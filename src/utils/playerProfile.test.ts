import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_CURRENCY,
  DEFAULT_PURCHASED_WEAPONS,
  PROFILE_STORAGE_KEY,
  attemptPurchaseVehicle,
  attemptPurchaseWeapon,
  createDefaultPlayerProfile,
  loadPlayerProfile,
  loadPlayerProfileFromIndexedDb,
  mergePlayerProgress,
  savePlayerProfileSync,
  savePlayerProfileToIndexedDb,
} from './playerProfile';

function createMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
  };
}

test('loadPlayerProfile returns AK-47 + Javelin + AT4 defaults on empty storage and normalizes legacy saved weapons', () => {
  const storage = createMemoryStorage();
  const initial = loadPlayerProfile(storage);
  assert.equal(initial.currency, DEFAULT_CURRENCY);
  assert.deepEqual(initial.purchasedWeapons, DEFAULT_PURCHASED_WEAPONS);
  assert.equal(initial.weaponId, 'ak47');
  assert.equal(initial.soldierClass, 'thompson');
  assert.equal(initial.purchasedVehicles.includes('jeep'), true);

  const modified = {
    ...initial,
    playerName: 'أحمد البطل',
    hasConfirmedName: true,
    soldierClass: 'kar98k' as const,
    weaponId: 'kar98k' as const,
    uniformColor: 'black_ops' as const,
    currency: 1850,
    purchasedWeapons: ['thompson', 'm1garand', 'kar98k'] as const,
    purchasedVehicles: ['jeep', 'tank'] as const,
  };
  const ok = savePlayerProfileSync(
    {
      ...modified,
      purchasedWeapons: [...modified.purchasedWeapons],
      purchasedVehicles: [...modified.purchasedVehicles],
    },
    storage
  );
  assert.equal(ok, true);
  assert.equal(storage.getItem(PROFILE_STORAGE_KEY) !== null, true);

  const restored = loadPlayerProfile(storage);
  assert.equal(restored.playerName, 'أحمد البطل');
  assert.equal(restored.hasConfirmedName, true);
  assert.equal(restored.weaponId, 'kar98k');
  assert.equal(restored.soldierClass, 'kar98k');
  assert.equal(restored.uniformColor, 'black_ops');
  assert.equal(restored.currency, 1850);
  assert.deepEqual(restored.purchasedWeapons, DEFAULT_PURCHASED_WEAPONS);
  assert.equal(restored.purchasedVehicles.includes('tank'), true);

  // Also verify >10-char names are clamped cleanly on load
  savePlayerProfileSync(
    {
      ...restored,
      playerName: 'القائد خالد البطل',
    },
    storage
  );
  const clamped = loadPlayerProfile(storage);
  assert.equal(clamped.playerName.length, 10);
});

test('attemptPurchaseWeapon keeps AK-47, Javelin & AT4 owned at zero cost and rejects insufficient funds', () => {
  const defaults = createDefaultPlayerProfile();
  const rebuyJokr = attemptPurchaseWeapon(defaults.currency, defaults.purchasedWeapons, 'jokr');
  assert.equal(rebuyJokr.success, true);
  assert.equal(rebuyJokr.alreadyOwned, true);
  assert.equal(rebuyJokr.currency, defaults.currency);
  assert.deepEqual(rebuyJokr.purchasedWeapons, DEFAULT_PURCHASED_WEAPONS);

  // Rejects when currency is insufficient for a locked spec (m9 costs 150)
  const buyFail = attemptPurchaseWeapon(100, defaults.purchasedWeapons, 'm9');
  assert.equal(buyFail.success, false);
  assert.equal(buyFail.currency, 100);
  assert.equal(buyFail.purchasedWeapons.includes('m9'), false);
});

test('attemptPurchaseVehicle deducts currency and unlocks vehicles', () => {
  const res = attemptPurchaseVehicle(2000, ['jeep'], 'aircraft');
  assert.equal(res.success, true);
  assert.equal(res.currency, 900);
  assert.equal(res.purchasedVehicles.includes('aircraft'), true);

  const fail = attemptPurchaseVehicle(400, ['jeep'], 'tank');
  assert.equal(fail.success, false);
  assert.equal(fail.purchasedVehicles.includes('tank'), false);
});

test('mergePlayerProgress preserves highest XP/score, unions owned items, and prefers newer balance', () => {
  const local = {
    ...createDefaultPlayerProfile(),
    playerName: 'محلي',
    hasConfirmedName: true,
    playerXp: 420,
    bestScore: 300,
    currency: 900,
    purchasedVehicles: ['jeep' as const, 'tank' as const],
    updatedAt: 2000,
  };
  const remote = {
    ...createDefaultPlayerProfile(),
    playerName: 'سحابي',
    hasConfirmedName: true,
    playerXp: 650,
    bestScore: 180,
    currency: 1500,
    purchasedVehicles: ['jeep' as const, 'aircraft' as const],
    updatedAt: 1000,
  };
  const merged = mergePlayerProgress(local, remote);
  assert.equal(merged.playerXp, 650);
  assert.equal(merged.bestScore, 300);
  assert.equal(merged.currency, 900);
  assert.equal(merged.playerName, 'محلي');
  assert.equal(merged.purchasedVehicles.includes('tank'), true);
  assert.equal(merged.purchasedVehicles.includes('aircraft'), true);
  assert.equal(merged.updatedAt, 2000);
});

test('IndexedDB profile helpers degrade safely when indexedDB is unavailable', async () => {
  assert.equal(await loadPlayerProfileFromIndexedDb(), null);
  assert.equal(await savePlayerProfileToIndexedDb(createDefaultPlayerProfile()), false);
});
