import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildEnterableCivicBlueprint,
  buildResidentialHouseBlueprint,
  registerEnterableBlueprintInstance,
} from './grandCityBuildings';
import { WorldSpatialGrid } from './spatialGrid';
import { BoxCollider2D, SolidBox3D } from './campAssets';
import { WalkableSurfaceRecord } from './spatialGrid';

test('residential 1-story and 2-story houses have open front doors, hollow windows, and stairs to roof', () => {
  for (const floors of [1, 2] as const) {
    const bp = buildResidentialHouseBlueprint(`test_${floors}f`, 12.4, 10.8, floors, 3.6);

    // 1. Verify NO player-solid collider blocks the front doorway (x = 0.8, z = +hd, y = 1.0m)
    const doorBlocking = bp.colliders.filter(
      (c) =>
        c.playerSolid &&
        c.cy - c.h * 0.5 < 1.8 &&
        c.cy + c.h * 0.5 > 0.4 &&
        Math.abs(c.cx - 0.8) < c.w * 0.5 + 0.5 &&
        Math.abs(c.cz - bp.depth * 0.5) < c.d * 0.5 + 0.35
    );
    assert.equal(doorBlocking.length, 0, `${floors}F house front doorway must be clear`);

    // 2. Verify stairs exist for every floor up to roofY
    const stairs = bp.walkables.filter((w) => w.kind === 'stair');
    assert.equal(stairs.length, floors * 2, `${floors}F house should have 2 stair flights per floor`);
    const maxStairY = Math.max(...stairs.map((s) => Math.max(s.yStart, s.yEnd)));
    assert.ok(Math.abs(maxStairY - bp.roofY) < 0.02, `top stair (${maxStairY}) must reach roof (${bp.roofY})`);

    // 3. Verify walkable roof exists with exact cutout (multiple strips)
    const roofs = bp.walkables.filter((w) => w.kind === 'roof');
    assert.ok(roofs.length >= 3, 'roof slab must be split around stairwell cutout hole');

    bp.wallGeo.dispose();
    bp.slabGeo.dispose();
    bp.trimGeo.dispose();
  }
});

test('rotated house instance registers walkable ground floor, mid-stair, and roof accurately', () => {
  const bp = buildResidentialHouseBlueprint('rot_test', 12.4, 10.8, 1, 3.6);
  const boxes: BoxCollider2D[] = [];
  const bullets: SolidBox3D[] = [];
  const walkables: WalkableSurfaceRecord[] = [];
  const rotY = 0.44;
  const cx = 500;
  const cz = 80;

  registerEnterableBlueprintInstance(bp, cx, cz, rotY, boxes, bullets, walkables);

  const grid = new WorldSpatialGrid();
  grid.insertAll({ boxes, walkables });

  // Sample ground floor near center-east living room (lx = +2.5, lz = +1.0)
  const cosR = Math.cos(rotY);
  const sinR = Math.sin(rotY);
  const fx = cx + 2.5 * cosR + 1.0 * sinR;
  const fz = cz - 2.5 * sinR + 1.0 * cosR;
  const groundHit = grid.sampleWalkableSurface(fx, fz, 0.0);
  assert.equal(groundHit.surfaceKind, 'floor');
  assert.ok(Math.abs(groundHit.y - 0.08) < 0.02);

  // Sample roof directly above living room
  const roofHit = grid.sampleWalkableSurface(fx, fz, 3.65);
  assert.equal(roofHit.surfaceKind, 'roof');
  assert.ok(Math.abs(roofHit.y - 3.6) < 0.02);

  bp.wallGeo.dispose();
  bp.slabGeo.dispose();
  bp.trimGeo.dispose();
});

test('enterable civic building supports walkable roof terrace and continuous interior stairs', () => {
  const civic = buildEnterableCivicBlueprint(56, 30, 2, 4.0);
  const stairs = civic.walkables.filter((w) => w.kind === 'stair');
  assert.equal(stairs.length, 4);
  const maxY = Math.max(...stairs.map((s) => Math.max(s.yStart, s.yEnd)));
  assert.ok(Math.abs(maxY - civic.roofY) < 0.02);
  civic.wallGeo.dispose();
  civic.slabGeo.dispose();
  civic.trimGeo.dispose();
});

test('stairwell walls on residential houses and civic landmark are solid with no overlapping windows', () => {
  const assertWallSolid = (
    bp: ReturnType<typeof buildResidentialHouseBlueprint>,
    axis: 'back' | 'west',
    fixedCoord: number,
    spanMin: number,
    spanMax: number,
    label: string
  ) => {
    for (let f = 0; f < bp.floors; f++) {
      const sampleY = f * bp.storyH + 1.5; // middle of typical window height
      const wallHits = bp.colliders.filter((c) => {
        if (!c.playerSolid) return false;
        const y0 = c.cy - c.h * 0.5;
        const y1 = c.cy + c.h * 0.5;
        if (sampleY < y0 || sampleY > y1) return false;
        if (axis === 'back') {
          return Math.abs(c.cz - fixedCoord) < 0.25;
        }
        return Math.abs(c.cx - fixedCoord) < 0.25;
      });
      const stepCount = 12;
      for (let i = 0; i <= stepCount; i++) {
        const s = spanMin + ((spanMax - spanMin) * i) / stepCount;
        const covered = wallHits.some((c) => {
          const half = axis === 'back' ? c.w * 0.5 : c.d * 0.5;
          const center = axis === 'back' ? c.cx : c.cz;
          return s >= center - half - 0.01 && s <= center + half + 0.01;
        });
        assert.ok(covered, `${label} ${axis} wall floor ${f + 1} has an opening overlapping stairs at ${s.toFixed(2)}`);
      }
    }
  };

  for (const [w, d, floors] of [
    [12.4, 10.8, 1 as const],
    [13.2, 11.4, 2 as const],
  ] as const) {
    const bp = buildResidentialHouseBlueprint(`stairs_win_${floors}f`, w, d, floors, 3.6);
    const hw = w * 0.5;
    const hd = d * 0.5;
    const wallT = 0.34;
    assertWallSolid(bp, 'back', -hd + wallT * 0.5, -hw + wallT + 0.1, -hw + wallT + 3.4, `${floors}F house`);
    assertWallSolid(bp, 'west', -hw + wallT * 0.5, -hd + wallT + 0.1, -hd + wallT + 5.1, `${floors}F house`);
    bp.wallGeo.dispose();
    bp.slabGeo.dispose();
    bp.trimGeo.dispose();
  }

  const civic = buildEnterableCivicBlueprint(56, 30, 2, 4.0);
  const chw = 28;
  const chd = 15;
  const cWallT = 0.42;
  assertWallSolid(civic, 'back', -chd + cWallT * 0.5, -chw + 2.2, -chw + 6.4, 'civic');
  assertWallSolid(civic, 'west', -chw + cWallT * 0.5, -chd + 1.8, -chd + 8.0, 'civic');
  civic.wallGeo.dispose();
  civic.slabGeo.dispose();
  civic.trimGeo.dispose();
});

