import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  clientDeltaToLogicalDelta,
  clientToLogicalPoint,
  computeOrientationViewport,
  getLogicalRectCenter,
  getLogicalScaleFactor,
  getLogicalVerticalNorm,
  shouldForceCssLandscape,
} from './landscapeOrientation.ts';

describe('landscapeOrientation 90deg CSS rotation math', () => {
  it('enables CSS landscape fallback only for touch/mobile devices in portrait', () => {
    assert.equal(shouldForceCssLandscape(390, 844, true), true);
    assert.equal(shouldForceCssLandscape(844, 390, true), false);
    assert.equal(shouldForceCssLandscape(390, 844, false), false);
    assert.equal(shouldForceCssLandscape(1440, 900, false), false);
  });

  it('swaps logical width/height when rotated on mobile portrait', () => {
    const vp = computeOrientationViewport(390, 844, true);
    assert.equal(vp.isCssRotated, true);
    assert.equal(vp.width, 844);
    assert.equal(vp.height, 390);
    assert.equal(vp.physicalWidth, 390);
    assert.equal(vp.physicalHeight, 844);

    const native = computeOrientationViewport(844, 390, true);
    assert.equal(native.isCssRotated, false);
    assert.equal(native.width, 844);
    assert.equal(native.height, 390);
  });

  it('maps physical corners back to exact logical landscape corners under 90deg clockwise rotation', () => {
    const physW = 390;
    const physH = 844;

    // Game top-left (0, 0) renders at physical top-right (390, 0)
    assert.deepEqual(clientToLogicalPoint(physW, 0, true, physW), { x: 0, y: 0 });
    // Game top-right (844, 0) renders at physical bottom-right (390, 844)
    assert.deepEqual(clientToLogicalPoint(physW, physH, true, physW), { x: physH, y: 0 });
    // Game bottom-left (0, 390) renders at physical top-left (0, 0)
    assert.deepEqual(clientToLogicalPoint(0, 0, true, physW), { x: 0, y: physW });
    // Game bottom-right (844, 390) renders at physical bottom-left (0, 844)
    assert.deepEqual(clientToLogicalPoint(0, physH, true, physW), { x: physH, y: physW });

    // Unrotated passthrough
    assert.deepEqual(clientToLogicalPoint(120, 240, false, 844), { x: 120, y: 240 });
  });

  it('maps touch/joystick drag deltas consistently under 90deg clockwise rotation', () => {
    // Dragging UP (forward) in landscape = dragging RIGHT on portrait phone (+dx_phys, 0)
    assert.deepEqual(clientDeltaToLogicalDelta(40, 0, true), { dx: 0, dy: -40 });
    // Dragging RIGHT in landscape = dragging DOWN on portrait phone (0, +dy_phys)
    assert.deepEqual(clientDeltaToLogicalDelta(0, 55, true), { dx: 55, dy: 0 });
    // Dragging DOWN in landscape = dragging LEFT on portrait phone (-dx_phys, 0)
    assert.deepEqual(clientDeltaToLogicalDelta(-30, 0, true), { dx: 0, dy: 30 });
    // Dragging LEFT in landscape = dragging UP on portrait phone (0, -dy_phys)
    assert.deepEqual(clientDeltaToLogicalDelta(0, -25, true), { dx: -25, dy: 0 });
  });

  it('computes logical rect center, scale factor, and throttle slider norm accurately', () => {
    const physW = 390;
    const rect = { left: 100, right: 235, top: 40, bottom: 64, width: 135, height: 24 };
    // Logical center of physical (167.5, 52) -> (52, 390 - 167.5 = 222.5)
    assert.deepEqual(getLogicalRectCenter(rect, true, physW), { x: 52, y: 222.5 });
    // Under 90deg rotation, rect.height corresponds to rendered logical width
    assert.equal(getLogicalScaleFactor(rect, 24, true), 1);
    assert.equal(getLogicalScaleFactor(rect, 48, true), 0.5);

    // Rotated vertical throttle bar: top is rect.right (1.0), bottom is rect.left (0.0)
    assert.equal(getLogicalVerticalNorm(rect.right, 52, rect, true, physW), 1);
    assert.equal(getLogicalVerticalNorm(rect.left, 52, rect, true, physW), 0);
    assert.ok(
      Math.abs(getLogicalVerticalNorm((rect.left + rect.right) / 2, 52, rect, true, physW) - 0.5) <
        1e-9
    );

    // Unrotated vertical throttle bar
    assert.equal(getLogicalVerticalNorm(50, rect.top, rect, false, physW), 1);
    assert.equal(getLogicalVerticalNorm(50, rect.bottom, rect, false, physW), 0);
  });
});
