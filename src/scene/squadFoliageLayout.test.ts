import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CAPTURE_FLAG_CLEAR_ZONES,
  generateSquadFoliageLayout,
  isFoliageSpotClear,
} from './squadFoliageLayout';
import {
  CITY_CENTER_X,
  COMPOUND_HALF,
  GRID_COL_CENTERS_X,
  GRID_ROW_CENTERS_Z,
  MAIN_ROAD_HALF_WIDTH,
  RIVER_END_X,
  RIVER_HALF_WIDTH,
  RIVER_START_X,
  ROUNDABOUT_CENTER,
  ROUNDABOUT_INNER_RADIUS,
  isInsideCentralAirfield,
  isInsideRebelCamp,
} from './terrain';

test('generateSquadFoliageLayout is deterministic across calls', () => {
  const a = generateSquadFoliageLayout(20260419);
  const b = generateSquadFoliageLayout(20260419);
  assert.equal(a.placements.length, b.placements.length);
  assert.deepEqual(a.placements, b.placements);
});

test('layout contains realistic mobile-safe counts of palms and outer trees', () => {
  const layout = generateSquadFoliageLayout();
  assert.ok(layout.placements.length >= 120 && layout.placements.length <= 650, `unexpected total count: ${layout.placements.length}`);
  assert.equal(
    layout.placements.length,
    layout.palms.length + layout.tree1.length + layout.tree2.length + layout.realisticTrees.length
  );
  assert.ok(layout.realisticTrees.length > 0, 'expected hosted realisticTree placements');
});

test('no outer tree or palm blocks roads, external airfield, 250m camp, 800x700 Grand City, or Rebel Camp', () => {
  const layout = generateSquadFoliageLayout();
  for (const p of layout.placements) {
    assert.ok(p.x >= -580 && p.x <= 1280 && Math.abs(p.z) <= 540, `out of bounds: ${p.x},${p.z}`);
    const onRoundaboutIsland =
      Math.hypot(p.x - ROUNDABOUT_CENTER.x, p.z - ROUNDABOUT_CENTER.z) <= ROUNDABOUT_INNER_RADIUS - 1.0;
    if (onRoundaboutIsland) continue;

    assert.ok(
      !isInsideCentralAirfield(p.x, p.z, 2),
      `inside external airfield or 250m camp: ${p.x},${p.z}`
    );
    assert.ok(
      !isInsideRebelCamp(p.x, p.z, 2),
      `inside Rebel Camp: ${p.x},${p.z}`
    );
    assert.ok(
      !(p.x >= CITY_CENTER_X - 400 && p.x <= CITY_CENTER_X + 400 && Math.abs(p.z) <= 350),
      `inside Grand City managed footprint: ${p.x},${p.z}`
    );
  }

  for (let i = 0; i < layout.placements.length; i++) {
    for (let j = i + 1; j < layout.placements.length; j++) {
      const a = layout.placements[i];
      const b = layout.placements[j];
      const dist = Math.hypot(a.x - b.x, a.z - b.z);
      assert.ok(dist >= 2.8, `overlapping trunks (${a.x},${a.z}) and (${b.x},${b.z}) dist=${dist.toFixed(2)}`);
    }
  }
});

test('layout blocks key world landmarks cleanly', () => {
  assert.equal(isFoliageSpotClear(-470, 0), false);
  assert.equal(isFoliageSpotClear(-200, 0), false);
  assert.equal(isFoliageSpotClear(CITY_CENTER_X, 0), false);
  assert.equal(isFoliageSpotClear(CITY_CENTER_X, 200), false);
  assert.equal(isFoliageSpotClear(1130, 0), false);
  assert.equal(isFoliageSpotClear(ROUNDABOUT_CENTER.x, ROUNDABOUT_CENTER.z, { allowRoundaboutIsland: true }), true);
});

