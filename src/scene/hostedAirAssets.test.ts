import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ATTACK_DRONE_GLB_FALLBACK_URL,
  ATTACK_DRONE_GLB_PRIMARY_URL,
  OSPREY_GLB_FALLBACK_URL,
  OSPREY_GLB_PRIMARY_URL,
  SEAHAWK_GLB_FALLBACK_URL,
  SEAHAWK_GLB_PRIMARY_URL,
  SHAHED_CELL_HEIGHT_M,
  SHAHED_CELL_LENGTH_M,
  SHAHED_CELL_WIDTH_M,
  SHAHED_GLB_FALLBACK_URL,
  SHAHED_GLB_PRIMARY_URL,
  SHAHED_HEIGHT_M,
  SHAHED_LENGTH_M,
  SHAHED_WINGSPAN_M,
  WINGED_DRONE_GLB_FALLBACK_URL,
  WINGED_DRONE_GLB_PRIMARY_URL,
  buildHostedAirAssetUrl,
  computeUniformScaleByAxis,
} from './hostedAirAssets';

test('buildHostedAirAssetUrl encodes Arabic filenames and trailing spaces cleanly', () => {
  const url = buildHostedAirAssetUrl(
    'https://raw.githubusercontent.com/ahmedAlidine/game-assets/main',
    'مروحية شينهوك .glb'
  );
  assert.equal(
    url,
    'https://raw.githubusercontent.com/ahmedAlidine/game-assets/main/%D9%85%D8%B1%D9%88%D8%AD%D9%8A%D8%A9%20%D8%B4%D9%8A%D9%86%D9%87%D9%88%D9%83%20.glb'
  );
  assert.ok(url.endsWith('%20.glb'));
});

test('all four hosted air asset URLs end with encoded trailing space before .glb', () => {
  for (const url of [
    SEAHAWK_GLB_PRIMARY_URL,
    SEAHAWK_GLB_FALLBACK_URL,
    OSPREY_GLB_PRIMARY_URL,
    OSPREY_GLB_FALLBACK_URL,
    ATTACK_DRONE_GLB_PRIMARY_URL,
    ATTACK_DRONE_GLB_FALLBACK_URL,
    WINGED_DRONE_GLB_PRIMARY_URL,
    WINGED_DRONE_GLB_FALLBACK_URL,
  ]) {
    assert.ok(url.endsWith('%20.glb'), `Expected %20.glb suffix on ${url}`);
    assert.ok(!url.includes(' '), `Expected no raw spaces in ${url}`);
  }
});

test('computeUniformScaleByAxis scales accurately and guards zero size', () => {
  assert.ok(
    Math.abs(computeUniformScaleByAxis({ x: 963.72, y: 284.3, z: 771.95 }, 'x', 20.2) - 20.2 / 963.72) <
      1e-6
  );
  assert.ok(
    Math.abs(computeUniformScaleByAxis({ x: 1689.55, y: 647.17, z: 2196.34 }, 'z', 19.6) - 19.6 / 2196.34) <
      1e-6
  );
  assert.ok(Number.isFinite(computeUniformScaleByAxis({ x: 0, y: 0, z: 0 }, 'x', 10)));
});

test('shahed-136 hosted asset URL and exact launch cell clearances match blueprint', () => {
  assert.ok(SHAHED_GLB_PRIMARY_URL.endsWith('/shahed-136.glb'));
  assert.ok(SHAHED_GLB_FALLBACK_URL.endsWith('/shahed-136.glb'));
  assert.equal(SHAHED_LENGTH_M, 3.5);
  assert.equal(SHAHED_WINGSPAN_M, 2.5);
  assert.equal(SHAHED_HEIGHT_M, 0.55);
  assert.ok(SHAHED_CELL_LENGTH_M > SHAHED_LENGTH_M);
  assert.ok(SHAHED_CELL_WIDTH_M > SHAHED_WINGSPAN_M);
  assert.ok(SHAHED_CELL_HEIGHT_M > SHAHED_HEIGHT_M);
});

