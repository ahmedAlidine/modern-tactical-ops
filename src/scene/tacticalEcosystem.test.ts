import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import {
  ECOSYSTEM_DETAIL_CATALOG,
  ECOSYSTEM_PALETTE,
  MIN_WALKABLE_NORMAL_Y,
  PoissonSpatialHash,
  fractHashScale,
  gaussianRadialOffset,
  generateEcosystemPlacements,
  isWalkableSlope,
  sampleTerrainHeightAndNormal,
} from './tacticalEcosystemMath';
import { createTacticalEcosystem } from './tacticalEcosystem';
import { getCurvedDesertRoadZ, groundHeightAt, isRoadSurface } from './terrain';

test('ECOSYSTEM_DETAIL_CATALOG contains exactly 100 unique details (20 per zone) within low-poly budget', () => {
  assert.equal(ECOSYSTEM_DETAIL_CATALOG.length, 100);
  const zoneCounts: Record<string, number> = { A: 0, B: 0, C: 0, D: 0, E: 0 };
  const keys = new Set<string>();
  const ids = new Set<number>();

  for (const spec of ECOSYSTEM_DETAIL_CATALOG) {
    assert.ok(!ids.has(spec.id), `Duplicate id ${spec.id}`);
    assert.ok(!keys.has(spec.key), `Duplicate key ${spec.key}`);
    ids.add(spec.id);
    keys.add(spec.key);
    zoneCounts[spec.zone] += 1;
    assert.ok(spec.triangleCount <= 120, `${spec.key} exceeds 120 triangle budget (${spec.triangleCount})`);
    assert.match(spec.primaryColor, /^#[0-9A-Fa-f]{6}$/);
    assert.match(spec.secondaryColor, /^#[0-9A-Fa-f]{6}$/);
  }

  assert.deepEqual(zoneCounts, { A: 20, B: 20, C: 20, D: 20, E: 20 });
  // Confirm exact hex palette entries requested by spec
  assert.equal(ECOSYSTEM_PALETTE.tanSand, '#D2B48C');
  assert.equal(ECOSYSTEM_PALETTE.weatheredConcrete, '#A8A29E');
  assert.equal(ECOSYSTEM_PALETTE.armyOliveDrab, '#4B5320');
  assert.equal(ECOSYSTEM_PALETTE.heavyRust, '#7C2D12');
  assert.equal(ECOSYSTEM_PALETTE.plasticBlue, '#1D4ED8');
  assert.equal(ECOSYSTEM_PALETTE.palmFronds, '#3F4E2C');
});

test('terrain height/normal alignment and cliff rejection obey exact math equations', () => {
  // Flat terrain yields exact unit up normal
  const flat = sampleTerrainHeightAndNormal(10, 20, () => 2.5);
  assert.equal(flat.y, 2.5);
  assert.ok(Math.abs(flat.nx) < 1e-6);
  assert.ok(Math.abs(flat.ny - 1) < 1e-6);
  assert.ok(Math.abs(flat.nz) < 1e-6);
  assert.equal(isWalkableSlope(flat.ny), true);

  // Steep slope (dy/dx = 1.0) yields N_y = 1/sqrt(2) ~= 0.707 < 0.85 -> rejected
  const cliff = sampleTerrainHeightAndNormal(5, 5, (x) => x * 1.0);
  assert.ok(Math.abs(cliff.ny - Math.SQRT1_2) < 1e-4);
  assert.ok(cliff.nx < -0.7);
  assert.equal(isWalkableSlope(cliff.ny, MIN_WALKABLE_NORMAL_Y), false);

  // Gentle slope (dy/dx = 0.25) yields N_y ~= 0.97 >= 0.85 -> accepted
  const gentle = sampleTerrainHeightAndNormal(5, 5, (x) => x * 0.25);
  assert.equal(isWalkableSlope(gentle.ny), true);
});

test('fractHashScale, gaussianRadialOffset, and PoissonSpatialHash enforce bounds and spacing', () => {
  for (let i = 0; i < 100; i++) {
    const s = fractHashScale(i * 3.1, i * -2.7, 0.75, 1.45);
    assert.ok(s >= 0.75 && s <= 1.45, `scale out of bounds: ${s}`);
  }
  assert.equal(fractHashScale(12.3, 45.6, 0.8, 1.2), fractHashScale(12.3, 45.6, 0.8, 1.2));

  const off = gaussianRadialOffset(10, 3, 0.5, 0.25, 0.5);
  assert.ok(Math.abs(off.theta - Math.PI) < 1e-6);
  assert.ok(Math.abs(off.r - 10) < 1e-4); // cos(PI/2) == 0

  const hash = new PoissonSpatialHash(6);
  assert.equal(hash.insert(0, 0, 5), true);
  assert.equal(hash.insert(3, 3, 5), false); // dist 4.24 <= 5
  assert.equal(hash.insert(6, 0, 5), true); // dist 6 > 5
});

test('createTacticalEcosystem renders all 100 details under 35 draw calls using InstancedMesh rules', () => {
  const layout = generateEcosystemPlacements({
    heightAt: groundHeightAt,
    isRoadOrRunway: isRoadSurface,
    roadZAt: getCurvedDesertRoadZ,
    buildings: [],
  });

  // Verify every single one of the 100 detail IDs generated at least one instance
  for (const spec of ECOSYSTEM_DETAIL_CATALOG) {
    const list = layout.byDetailId.get(spec.id) ?? [];
    assert.ok(list.length > 0, `Detail #${spec.id} (${spec.key}) produced 0 placements`);
  }

  const eco = createTacticalEcosystem({
    heightAt: groundHeightAt,
    isRoadOrRunway: isRoadSurface,
    roadZAt: getCurvedDesertRoadZ,
    buildings: [],
  });

  try {
    assert.equal(eco.stats.detailTypeCount, 100);
    assert.ok(
      eco.stats.drawCalls > 0 && eco.stats.drawCalls < 35,
      `Expected < 35 draw calls, got ${eco.stats.drawCalls}`
    );
    assert.ok(
      eco.stats.maxPropTriangles <= 120,
      `Expected max prop triangles <= 120, got ${eco.stats.maxPropTriangles}`
    );
    assert.ok(eco.stats.totalInstances > 1500, `Expected dense world instances, got ${eco.stats.totalInstances}`);
    assert.ok(eco.stats.powerLineSpans > 10, `Expected sagging power line spans, got ${eco.stats.powerLineSpans}`);
    assert.ok(eco.stats.dustParticleCount >= 300);

    let meshCount = 0;
    let regularMeshCount = 0;
    eco.group.traverse((obj) => {
      if (obj instanceof THREE.InstancedMesh) {
        meshCount += 1;
        assert.equal(obj.frustumCulled, true, `${obj.name} must have frustumCulled = true`);
        assert.equal(obj.matrixAutoUpdate, false, `${obj.name} must have matrixAutoUpdate = false`);
        assert.equal(obj.castShadow, false, `${obj.name} clutter must have castShadow = false`);
        assert.ok(obj.geometry.boundingSphere !== null);
      } else if (obj instanceof THREE.Mesh) {
        regularMeshCount += 1;
      }
    });
    assert.equal(regularMeshCount, 0, 'Zero individual THREE.Mesh props permitted');
    assert.equal(meshCount, eco.stats.instancedMeshCount);

    // Ensure update() executes cleanly without errors
    eco.update(0.1, 1.5);
  } finally {
    eco.dispose();
  }
});
