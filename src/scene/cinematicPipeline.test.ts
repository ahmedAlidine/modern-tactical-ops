import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CINEMATIC_GRADE_SHADER,
  MOBILE_PIXEL_BUDGET_HIGH,
  MOBILE_PIXEL_BUDGET_ULTRA,
  getCinematicGradeParams,
  resolveOptimalPixelRatio,
} from './cinematicPipeline';

test('resolveOptimalPixelRatio sharpens desktop & mobile while bounding mobile fillrate budget', () => {
  // Desktop 1440p/Retina sharp scaling
  assert.equal(
    resolveOptimalPixelRatio({ rawDpr: 2, width: 1920, height: 1080, quality: 'high', isMobileTouch: false }),
    2
  );
  assert.equal(
    resolveOptimalPixelRatio({ rawDpr: 3, width: 1920, height: 1080, quality: 'ultra', isMobileTouch: false }),
    2.25
  );
  assert.equal(
    resolveOptimalPixelRatio({ rawDpr: 2, width: 1280, height: 720, quality: 'low', isMobileTouch: false }),
    1
  );

  // Flagship phone landscape (~844x390 @3x DPR): capped at smooth 1.25x High / 1.5x Ultra
  assert.equal(
    resolveOptimalPixelRatio({ rawDpr: 3, width: 844, height: 390, quality: 'high', isMobileTouch: true }),
    1.25
  );
  assert.equal(
    resolveOptimalPixelRatio({ rawDpr: 3, width: 844, height: 390, quality: 'ultra', isMobileTouch: true }),
    1.5
  );

  // Large high-DPI tablet (~1366x1024 @2x DPR): stays within mobile GPU pixel budget
  const tabletHighDpr = resolveOptimalPixelRatio({
    rawDpr: 2,
    width: 1366,
    height: 1024,
    quality: 'high',
    isMobileTouch: true,
  });
  assert.ok(tabletHighDpr >= 1.0 && tabletHighDpr < 1.75);
  assert.ok(1366 * 1024 * tabletHighDpr * tabletHighDpr <= MOBILE_PIXEL_BUDGET_HIGH * 1.02);

  const tabletUltraDpr = resolveOptimalPixelRatio({
    rawDpr: 2,
    width: 1366,
    height: 1024,
    quality: 'ultra',
    isMobileTouch: true,
  });
  assert.ok(tabletUltraDpr >= tabletHighDpr);
  assert.ok(1366 * 1024 * tabletUltraDpr * tabletUltraDpr <= MOBILE_PIXEL_BUDGET_ULTRA * 1.02);
});

test('getCinematicGradeParams keeps bloom disabled on mobile and enables subtle crisp grading', () => {
  const mobileMed = getCinematicGradeParams('medium', true);
  assert.equal(mobileMed.enableBloom, false);
  assert.ok(mobileMed.sharpen > 0.3 && mobileMed.sharpen < 0.5);
  assert.ok(mobileMed.vignette > 0.1 && mobileMed.vignette < 0.3);
  assert.ok(mobileMed.grain > 0 && mobileMed.grain <= 0.015);

  const mobileHigh = getCinematicGradeParams('high', true);
  assert.equal(mobileHigh.enableBloom, false, 'Mobile must skip bloom to preserve 60 FPS');
  assert.ok(mobileHigh.sharpen > mobileMed.sharpen);

  const desktopHigh = getCinematicGradeParams('high', false);
  assert.equal(desktopHigh.enableBloom, true);
  assert.ok(desktopHigh.bloomStrength > 0 && desktopHigh.bloomStrength <= 0.25);
  assert.ok(desktopHigh.bloomThreshold >= 0.9);

  const low = getCinematicGradeParams('low', true);
  assert.equal(low.enableBloom, false);
  assert.equal(low.sharpen, 0);
  assert.equal(low.vignette, 0);

  // Desaturated warm grading defaults
  assert.ok(mobileMed.saturation < 0.96 && mobileMed.saturation > 0.85);
  assert.ok(mobileHigh.saturation < 0.96 && mobileHigh.saturation > 0.85);
  assert.equal(CINEMATIC_GRADE_SHADER.uniforms.uExposure.value, 1.05);

  // Verify shader defines ACES tone mapping, sRGB encoding, and CAS sharpening hooks
  assert.ok(CINEMATIC_GRADE_SHADER.fragmentShader.includes('acesFilm'));
  assert.ok(CINEMATIC_GRADE_SHADER.fragmentShader.includes('linearToSrgb'));
  assert.ok(CINEMATIC_GRADE_SHADER.fragmentShader.includes('uTexelSize'));
});
