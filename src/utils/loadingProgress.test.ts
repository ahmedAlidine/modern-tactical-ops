import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeUnifiedLoadProgress,
  stepSmoothProgressPhysics,
} from './loadingProgress';

test('loading progress strictly blocks ready until updates and ALL assets finish and shows only minimal status text', () => {
  const checking = computeUnifiedLoadProgress({
    updateCheckDone: false,
    assetPreloadPercent: 0,
    assetPreloadDone: false,
    networkDownloads: 0,
    sceneLoadProgress: 0,
    isSceneLoading: true,
    loadingTimedOut: false,
    currentLabelAr: 'مجسم دبابة M1 Abrams',
    prevDisplayedPct: 0,
  });
  assert.ok(checking.percent >= 1 && checking.percent < 15);
  assert.equal(checking.stageLabelAr, 'جاري التحديث');
  assert.equal(checking.allReady, false);

  const loadingAssets = computeUnifiedLoadProgress({
    updateCheckDone: true,
    assetPreloadPercent: 100,
    assetPreloadDone: false,
    networkDownloads: 2,
    sceneLoadProgress: 100,
    isSceneLoading: false,
    loadingTimedOut: true, // Even if timedOut is true, assets are NOT done!
    currentLabelAr: 'مجسم النخيل الواقعي',
    prevDisplayedPct: 95,
  });
  assert.equal(loadingAssets.percent, 99);
  assert.equal(loadingAssets.stageLabelAr, 'جاري التحميل');
  assert.equal(loadingAssets.allReady, false);

  const updatingFlag = computeUnifiedLoadProgress({
    updateCheckDone: true,
    isUpdating: true,
    assetPreloadPercent: 100,
    assetPreloadDone: true,
    networkDownloads: 0,
    sceneLoadProgress: 100,
    isSceneLoading: false,
    loadingTimedOut: true,
    currentLabelAr: 'أي نص فرعي',
    prevDisplayedPct: 40,
  });
  assert.equal(updatingFlag.stageLabelAr, 'جاري التحديث');
  assert.equal(updatingFlag.allReady, false);
});

test('loading progress is strictly monotonic even if asset estimates adjust downward', () => {
  const dropped = computeUnifiedLoadProgress({
    updateCheckDone: true,
    assetPreloadPercent: 25,
    assetPreloadDone: false,
    networkDownloads: 3,
    sceneLoadProgress: 20,
    isSceneLoading: true,
    loadingTimedOut: false,
    currentLabelAr: 'مجسم دبابة M1 Abrams',
    prevDisplayedPct: 68,
  });
  assert.equal(dropped.percent, 68);
  assert.equal(dropped.stageLabelAr, 'جاري التحميل');
});

test('loading progress completes cleanly at 100% only when updates and all assets finish', () => {
  const done = computeUnifiedLoadProgress({
    updateCheckDone: true,
    assetPreloadPercent: 100,
    assetPreloadDone: true,
    networkDownloads: 1,
    sceneLoadProgress: 100,
    isSceneLoading: false,
    loadingTimedOut: false,
    currentLabelAr: 'تم تحميل وحفظ ملفات اللعبة',
    prevDisplayedPct: 99,
  });
  assert.equal(done.percent, 100);
  assert.equal(done.stageLabelAr, 'جاري التحميل');
  assert.equal(done.allReady, true);

  const sceneTimedOutAfterAssets = computeUnifiedLoadProgress({
    updateCheckDone: true,
    assetPreloadPercent: 100,
    assetPreloadDone: true,
    networkDownloads: 1,
    sceneLoadProgress: 80,
    isSceneLoading: true,
    loadingTimedOut: true,
    currentLabelAr: 'أي اسم',
    prevDisplayedPct: 85,
  });
  assert.equal(sceneTimedOutAfterAssets.percent, 100);
  assert.equal(sceneTimedOutAfterAssets.allReady, true);
});

test('stepSmoothProgressPhysics glides smoothly without jumping and reaches 100%', () => {
  let state = { position: 0, velocity: 0 };
  // Large jump in target from 0 -> 80 must advance gradually on first frame
  state = stepSmoothProgressPhysics(state, 80, 0.016);
  assert.ok(state.position > 0 && state.position < 2, `Expected gentle start, got ${state.position}`);
  assert.ok(state.velocity > 0);

  // Over ~1 second at 60fps it should smoothly advance without overshooting target
  let maxSingleStep = 0;
  for (let i = 0; i < 60; i++) {
    const prev = state.position;
    state = stepSmoothProgressPhysics(state, 80, 0.016);
    assert.ok(state.position >= prev, 'Must never move backwards');
    assert.ok(state.position <= 80, 'Must never overshoot target');
    maxSingleStep = Math.max(maxSingleStep, state.position - prev);
  }
  assert.ok(maxSingleStep < 1.2, `Expected smooth physical step, got ${maxSingleStep}`);
  assert.ok(state.position > 15 && state.position < 40);

  // Gliding to 100% converges cleanly to exact 100
  for (let i = 0; i < 240; i++) {
    state = stepSmoothProgressPhysics(state, 100, 0.016);
  }
  assert.equal(state.position, 100);
  assert.equal(state.velocity, 0);
});
