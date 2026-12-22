import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  AIRCRAFT_CONTROLS_META,
  ControlLayoutConfig,
  ControlTabId,
  DEFAULT_CONTROL_LAYOUT,
  DRONE_CONTROLS_META,
  SOLDIER_CONTROLS_META,
  VEHICLE_CONTROLS_META,
  clampControlItem,
  computeControlPixelRect,
  isPortraitNarrowViewport,
  resolveControlLayoutItem,
} from './controlLayout.ts';

function rectsOverlap(
  a: ReturnType<typeof computeControlPixelRect>,
  b: ReturnType<typeof computeControlPixelRect>
): boolean {
  return !(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top);
}

function assertAllControlsFitWithoutOverlap(
  tab: ControlTabId,
  ids: string[],
  vw: number,
  vh: number,
  layout: ControlLayoutConfig = DEFAULT_CONTROL_LAYOUT
) {
  const group = layout[tab] as Record<string, (typeof layout.soldier)['fire']>;
  const rects = ids.map((id) => ({
    id,
    rect: computeControlPixelRect(tab, id, group[id], vw, vh),
  }));

  for (const { id, rect } of rects) {
    assert.ok(
      rect.left >= 7,
      `${tab}.${id} clipped left edge at ${vw}x${vh}: left=${rect.left}`
    );
    assert.ok(
      rect.right <= vw - 7,
      `${tab}.${id} clipped right edge at ${vw}x${vh}: right=${rect.right} > ${vw - 7}`
    );
    assert.ok(
      rect.top >= 7,
      `${tab}.${id} clipped top edge at ${vw}x${vh}: top=${rect.top}`
    );
    assert.ok(
      rect.bottom <= vh - 7,
      `${tab}.${id} clipped bottom edge at ${vw}x${vh}: bottom=${rect.bottom} > ${vh - 7}`
    );
  }

  for (let i = 0; i < rects.length; i++) {
    for (let j = i + 1; j < rects.length; j++) {
      const a = rects[i];
      const b = rects[j];
      assert.equal(
        rectsOverlap(a.rect, b.rect),
        false,
        `${tab} controls ${a.id} (${JSON.stringify(a.rect)}) and ${b.id} (${JSON.stringify(b.rect)}) overlap at ${vw}x${vh}`
      );
    }
  }
}

describe('responsive control layout & viewport safety', () => {
  it('detects narrow portrait mobile viewports accurately', () => {
    assert.equal(isPortraitNarrowViewport(390, 844), true);
    assert.equal(isPortraitNarrowViewport(360, 640), true);
    assert.equal(isPortraitNarrowViewport(844, 390), false);
    assert.equal(isPortraitNarrowViewport(1440, 900), false);
  });

  it('lays out all soldier, aircraft, vehicle, and drone controls without overlap or edge clipping on 390x844 portrait', () => {
    assertAllControlsFitWithoutOverlap(
      'soldier',
      SOLDIER_CONTROLS_META.map((m) => m.id),
      390,
      844
    );
    assertAllControlsFitWithoutOverlap(
      'aircraft',
      AIRCRAFT_CONTROLS_META.map((m) => m.id),
      390,
      844
    );
    assertAllControlsFitWithoutOverlap(
      'vehicle',
      VEHICLE_CONTROLS_META.map((m) => m.id),
      390,
      844
    );
    assertAllControlsFitWithoutOverlap(
      'drone',
      DRONE_CONTROLS_META.map((m) => m.id),
      390,
      844
    );
  });

  it('lays out all controls without overlap or edge clipping on compact 360x640 portrait', () => {
    assertAllControlsFitWithoutOverlap(
      'soldier',
      SOLDIER_CONTROLS_META.map((m) => m.id),
      360,
      640
    );
    assertAllControlsFitWithoutOverlap(
      'aircraft',
      AIRCRAFT_CONTROLS_META.map((m) => m.id),
      360,
      640
    );
    assertAllControlsFitWithoutOverlap(
      'vehicle',
      VEHICLE_CONTROLS_META.map((m) => m.id),
      360,
      640
    );
    assertAllControlsFitWithoutOverlap(
      'drone',
      DRONE_CONTROLS_META.map((m) => m.id),
      360,
      640
    );
  });

  it('lays out all controls cleanly on 1440x900 desktop, 844x390 landscape, and 873x393 (20:9 Redmi Note 11 Pro+)', () => {
    for (const [vw, vh] of [
      [1440, 900],
      [844, 390],
      [873, 393],
    ]) {
      assertAllControlsFitWithoutOverlap(
        'soldier',
        SOLDIER_CONTROLS_META.map((m) => m.id),
        vw,
        vh
      );
      assertAllControlsFitWithoutOverlap(
        'aircraft',
        AIRCRAFT_CONTROLS_META.map((m) => m.id),
        vw,
        vh
      );
      assertAllControlsFitWithoutOverlap(
        'vehicle',
        VEHICLE_CONTROLS_META.map((m) => m.id),
        vw,
        vh
      );
      assertAllControlsFitWithoutOverlap(
        'drone',
        DRONE_CONTROLS_META.map((m) => m.id),
        vw,
        vh
      );
    }
  });

  it('preserves user custom positions while still clamping oversized controls inside viewport edges', () => {
    const customItem = clampControlItem({
      xPct: 95,
      yPct: 93,
      scale: 1.4,
      opacity: 0.9,
    });
    const resolved = resolveControlLayoutItem('soldier', 'aim', customItem, 390, 844);
    const rect = computeControlPixelRect('soldier', 'aim', resolved, 390, 844);
    assert.ok(rect.right <= 390 - 7, `custom aim should stay inside right edge: ${rect.right}`);
    assert.ok(rect.bottom <= 844 - 7, `custom aim should stay inside bottom edge: ${rect.bottom}`);

    const centeredCustom = resolveControlLayoutItem(
      'soldier',
      'fire',
      { xPct: 50, yPct: 50, scale: 1, opacity: 0.85 },
      390,
      844
    );
    assert.equal(centeredCustom.xPct, 50);
    assert.equal(centeredCustom.yPct, 50);
  });

  it('lays out claw and lefty mobile presets cleanly without clipping or overlap on 390x844 and 1440x900', async () => {
    const { applyControlPreset } = await import('./controlLayout.ts');
    for (const preset of ['claw', 'lefty'] as const) {
      const layout = applyControlPreset(DEFAULT_CONTROL_LAYOUT, preset);
      assertAllControlsFitWithoutOverlap(
        'soldier',
        SOLDIER_CONTROLS_META.map((m) => m.id),
        390,
        844,
        layout
      );
      assertAllControlsFitWithoutOverlap(
        'soldier',
        SOLDIER_CONTROLS_META.map((m) => m.id),
        1440,
        900,
        layout
      );
    }
  });

  it('computes polar coordinates Thumb-Arc offsets cleanly inside bottom-right anchor without circle overlap', async () => {
    const {
      FIRE_ANCHOR_BOTTOM_PX,
      FIRE_ANCHOR_RIGHT_PX,
      FIRE_BUTTON_SIZE_PX,
      THUMB_ARC_RADIUS_PX,
      THUMB_ARC_SPECS,
      computeThumbArcButtonOffset,
    } = await import('./controlLayout.ts');

    assert.equal(THUMB_ARC_RADIUS_PX, 136);
    assert.equal(THUMB_ARC_SPECS.length, 5);
    const fireCenterRight = FIRE_ANCHOR_RIGHT_PX + FIRE_BUTTON_SIZE_PX / 2;
    const fireCenterBottom = FIRE_ANCHOR_BOTTOM_PX + FIRE_BUTTON_SIZE_PX / 2;

    const centers = THUMB_ARC_SPECS.map((spec) => {
      const off = computeThumbArcButtonOffset(spec.angleDeg, THUMB_ARC_RADIUS_PX);
      const dist = Math.hypot(off.x, off.y);
      assert.ok(Math.abs(dist - THUMB_ARC_RADIUS_PX) < 1e-6, `${spec.id} radius=${dist}`);
      const cx = fireCenterRight + off.rightOffsetFromFireCenter;
      const cy = fireCenterBottom + off.bottomOffsetFromFireCenter;
      const rightEdge = cx - spec.sizePx / 2;
      const bottomEdge = cy - spec.sizePx / 2;
      assert.ok(rightEdge >= 6, `${spec.id} should stay inside right viewport edge: ${rightEdge}`);
      assert.ok(bottomEdge >= 16, `${spec.id} should stay inside bottom viewport edge: ${bottomEdge}`);
      return { id: spec.id, cx, cy, r: spec.sizePx / 2 };
    });

    for (let i = 0; i < centers.length; i++) {
      for (let j = i + 1; j < centers.length; j++) {
        const a = centers[i];
        const b = centers[j];
        const centerDist = Math.hypot(a.cx - b.cx, a.cy - b.cy);
        assert.ok(
          centerDist >= a.r + b.r,
          `${a.id} and ${b.id} circles overlap: dist=${centerDist.toFixed(1)} < ${(a.r + b.r).toFixed(1)}`
        );
      }
    }
  });

  it('purges legacy control layout storage keys once and preserves v4 key', async () => {
    const {
      CONTROL_LAYOUT_STORAGE_KEY,
      LEGACY_HUD_PURGE_FLAG,
      loadControlLayout,
    } = await import('./controlLayout.ts');

    const store = new Map<string, string>([
      ['modern_ops_control_layout_v1', '{}'],
      ['modern_ops_control_layout_v2', '{}'],
      ['modern_ops_control_layout_v3', '{}'],
      ['modern_ops_hud_layout_v1', '{}'],
      ['modern_ops_hud_layout_v2', '{}'],
    ]);

    const prevWindow = (globalThis as { window?: unknown }).window;
    (globalThis as { window?: unknown }).window = {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => void store.set(k, v),
        removeItem: (k: string) => void store.delete(k),
      },
    };

    try {
      const cfg = loadControlLayout();
      assert.equal(CONTROL_LAYOUT_STORAGE_KEY, 'modern_ops_control_layout_v4');
      assert.equal(store.get(LEGACY_HUD_PURGE_FLAG), '1');
      assert.equal(store.has('modern_ops_control_layout_v3'), false);
      assert.equal(store.has('modern_ops_hud_layout_v1'), false);
      assert.deepEqual(cfg.aircraft, DEFAULT_CONTROL_LAYOUT.aircraft);
      assert.deepEqual(cfg.vehicle, DEFAULT_CONTROL_LAYOUT.vehicle);
    } finally {
      (globalThis as { window?: unknown }).window = prevWindow;
    }
  });
});


