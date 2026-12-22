export interface UnifiedLoadProgressInput {
  updateCheckDone: boolean;
  isUpdating?: boolean;
  assetPreloadPercent: number;
  assetPreloadDone: boolean;
  networkDownloads: number;
  sceneLoadProgress: number;
  isSceneLoading: boolean;
  loadingTimedOut: boolean;
  currentLabelAr: string;
  prevDisplayedPct: number;
}

export interface UnifiedLoadProgressResult {
  percent: number;
  stageLabelAr: string;
  allReady: boolean;
}

export interface SmoothProgressPhysicsState {
  position: number;
  velocity: number;
}

function clampPct(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return value < 0 ? 0 : value > 100 ? 100 : value;
}

/**
 * Computes the strict, monotonic 0..100 target percentage backed by update check,
 * full asset preload, and 3D scene compilation.
 * The game never reports ready until updates are checked and all assets finish loading.
 * Displayed text is intentionally minimal: ONLY "جاري التحديث" or "جاري التحميل".
 */
export function computeUnifiedLoadProgress(
  input: UnifiedLoadProgressInput
): UnifiedLoadProgressResult {
  const prev = clampPct(input.prevDisplayedPct);
  const stageLabelAr =
    input.isUpdating || !input.updateCheckDone ? 'جاري التحديث' : 'جاري التحميل';

  const coreAssetsAndUpdatesDone =
    !input.isUpdating && input.updateCheckDone && input.assetPreloadDone;
  const allReady =
    coreAssetsAndUpdatesDone && (!input.isSceneLoading || input.loadingTimedOut);

  if (allReady) {
    return {
      percent: 100,
      stageLabelAr: 'جاري التحميل',
      allReady: true,
    };
  }

  const updateWeight = input.isUpdating
    ? 4
    : input.updateCheckDone
      ? 10
      : 2;
  const assetWeight = (clampPct(input.assetPreloadPercent) / 100) * 60;
  const sceneWeight = (clampPct(input.sceneLoadProgress) / 100) * 30;
  const rawPct = Math.round(updateWeight + assetWeight + sceneWeight);
  const boundedPct = Math.max(1, Math.min(99, rawPct));
  const percent = Math.max(Math.min(99, prev), boundedPct);

  return {
    percent,
    stageLabelAr,
    allReady: false,
  };
}

/**
 * Integrates a smooth, monotonic, critically-damped physical progress bar step
 * with velocity & acceleration clamping so the bar glides naturally instead of jumping.
 */
export function stepSmoothProgressPhysics(
  state: SmoothProgressPhysicsState,
  targetPct: number,
  dtSec: number
): SmoothProgressPhysicsState {
  const dt = Math.max(0.001, Math.min(0.05, Number.isFinite(dtSec) ? dtSec : 0.016));
  const current = clampPct(state.position);
  const target = Math.max(current, clampPct(targetPct));
  const gap = target - current;

  if (gap <= 0.01) {
    return {
      position: target >= 99.95 ? 100 : target,
      velocity: 0,
    };
  }

  // Smooth max cruise speed: gentle during loading, slightly brisker when gliding to 100%
  const finishing = target >= 100;
  const maxSpeed = finishing ? 44 : 26;
  const stiffness = finishing ? 6.5 : 3.2;
  const maxAccel = finishing ? 95 : 55;

  // Desired velocity scales smoothly with remaining gap and caps at maxSpeed
  const desiredVel = Math.min(maxSpeed, Math.max(finishing ? 14 : 3.5, gap * stiffness));
  const velDelta = desiredVel - state.velocity;
  const maxVelStep = maxAccel * dt;
  const nextVel = Math.max(
    0,
    Math.min(maxSpeed, state.velocity + Math.max(-maxVelStep, Math.min(maxVelStep, velDelta)))
  );

  const nextPos = Math.min(target, current + nextVel * dt);
  if (target >= 100 && nextPos >= 99.92) {
    return { position: 100, velocity: 0 };
  }

  return {
    position: nextPos,
    velocity: nextPos >= target ? 0 : nextVel,
  };
}
