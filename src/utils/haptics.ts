export type HapticEventKind =
  | 'shot'
  | 'hit'
  | 'headshot'
  | 'damage'
  | 'pickup'
  | 'sprint'
  | 'tap';

const LAST_TRIGGER_BY_KIND: Record<HapticEventKind, number> = {
  shot: 0,
  hit: 0,
  headshot: 0,
  damage: 0,
  pickup: 0,
  sprint: 0,
  tap: 0,
};

const COOLDOWN_MS: Record<HapticEventKind, number> = {
  shot: 48,
  hit: 60,
  headshot: 120,
  damage: 160,
  pickup: 180,
  sprint: 260,
  tap: 45,
};

const PATTERN_MS: Record<HapticEventKind, number | number[]> = {
  shot: 12,
  hit: 18,
  headshot: [16, 28, 32],
  damage: [35, 30, 22],
  pickup: [18, 24, 24],
  sprint: 14,
  tap: 10,
};

export function triggerHaptic(kind: HapticEventKind, enabled = true): void {
  if (!enabled || typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') {
    return;
  }
  const now = performance.now();
  if (now - LAST_TRIGGER_BY_KIND[kind] < COOLDOWN_MS[kind]) {
    return;
  }
  LAST_TRIGGER_BY_KIND[kind] = now;
  try {
    navigator.vibrate(PATTERN_MS[kind]);
  } catch {
    // Silently ignore blocked vibration on unsupported browsers
  }
}
