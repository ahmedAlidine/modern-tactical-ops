export const JOYSTICK_DEAD_ZONE = 0.12;
export const JOYSTICK_SPRINT_ENTER_MAG = 0.85;
export const JOYSTICK_SPRINT_EXIT_MAG = 0.72;
export const JOYSTICK_SPRINT_FORWARD_COS = 0.55;
export const JOYSTICK_LOCK_ENTER_UP_RATIO = 1.15;
export const JOYSTICK_LOCK_MAX_LATERAL_RATIO = 0.95;

export interface JoystickDragResult {
  x: number;
  y: number;
  visualX: number;
  visualY: number;
  magnitude: number;
  sprintActive: boolean;
  lockZoneHover: boolean;
  lockZoneProgress: number;
}

export function evaluateJoystickDrag(
  dx: number,
  dy: number,
  maxRadius: number,
  prevSprintActive: boolean
): JoystickDragResult {
  const safeRadius = Math.max(1, maxRadius);
  const dist = Math.hypot(dx, dy);
  const clampedDist = Math.min(dist, safeRadius);
  const normMag = clampedDist / safeRadius;

  const dirX = dist > 1e-5 ? dx / dist : 0;
  const dirY = dist > 1e-5 ? dy / dist : 0;
  const forwardCos = -dirY; // up on screen (dy < 0) = +1 forward

  const lockEnterDistUp = safeRadius * JOYSTICK_LOCK_ENTER_UP_RATIO;
  const lockMaxLateral = safeRadius * JOYSTICK_LOCK_MAX_LATERAL_RATIO;
  const lockZoneHover =
    -dy >= lockEnterDistUp && Math.abs(dx) <= lockMaxLateral && forwardCos >= 0.65;

  const lockStartUp = safeRadius * 0.78;
  const lockZoneProgress =
    forwardCos >= JOYSTICK_SPRINT_FORWARD_COS && -dy > lockStartUp
      ? Math.min(1, Math.max(0, (-dy - lockStartUp) / Math.max(1, lockEnterDistUp - lockStartUp)))
      : 0;

  let visualX = dirX * clampedDist;
  let visualY = dirY * clampedDist;
  if (lockZoneHover) {
    visualX = Math.max(-safeRadius * 0.35, Math.min(safeRadius * 0.35, dx * 0.45));
    visualY = -Math.min(safeRadius * 1.32, Math.max(safeRadius, -dy));
  }

  if (normMag < JOYSTICK_DEAD_ZONE) {
    return {
      x: 0,
      y: 0,
      visualX: 0,
      visualY: 0,
      magnitude: 0,
      sprintActive: false,
      lockZoneHover: false,
      lockZoneProgress: 0,
    };
  }

  const linear = (normMag - JOYSTICK_DEAD_ZONE) / (1 - JOYSTICK_DEAD_ZONE);
  const curved = Math.pow(linear, 1.24);
  const outX = dirX * curved;
  const outY = -dirY * curved;

  const magThreshold = prevSprintActive
    ? JOYSTICK_SPRINT_EXIT_MAG
    : JOYSTICK_SPRINT_ENTER_MAG;
  const sprintActive = lockZoneHover || normMag >= magThreshold;

  return {
    x: outX,
    y: outY,
    visualX,
    visualY,
    magnitude: curved,
    sprintActive,
    lockZoneHover,
    lockZoneProgress,
  };
}
