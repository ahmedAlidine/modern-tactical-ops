export interface SquadLocomotionConfig {
  proneSpeed: number;
  crouchSpeed: number;
  adsWalkSpeed: number;
  walkSpeed: number;
  sprintSpeed: number;
  tiredSprintSpeed: number;
  backpedalScale: number;
  strafeScale: number;
  waterScale: number;
  accelStand: number;
  accelCrouch: number;
  accelProne: number;
  decelGround: number;
  decelReversal: number;
  staminaDrainPerSec: number;
  staminaRecoverIdlePerSec: number;
  staminaRecoverWalkPerSec: number;
  staminaRecoverLowStancePerSec: number;
  tiredStaminaThreshold: number;
  jumpImpulse: number;
  gravity: number;
}

export const SQUAD_LOCOMOTION_CONFIG: Readonly<SquadLocomotionConfig> = {
  proneSpeed: 1.15,
  crouchSpeed: 2.25,
  adsWalkSpeed: 1.95,
  walkSpeed: 3.85,
  sprintSpeed: 5.85,
  tiredSprintSpeed: 4.45,
  backpedalScale: 0.66,
  strafeScale: 0.82,
  waterScale: 0.62,
  accelStand: 6.4,
  accelCrouch: 5.6,
  accelProne: 4.2,
  decelGround: 10.5,
  decelReversal: 8.0,
  staminaDrainPerSec: 1 / 19,
  staminaRecoverIdlePerSec: 1 / 7,
  staminaRecoverWalkPerSec: 1 / 13.5,
  staminaRecoverLowStancePerSec: 1 / 5.5,
  tiredStaminaThreshold: 0.28,
  jumpImpulse: 4.6,
  gravity: 16.5,
};

export interface LocomotionStepInput {
  delta: number;
  inputX: number; // local strafe [-1..1]
  inputY: number; // local forward [-1..1]
  forwardX: number;
  forwardZ: number;
  rightX: number;
  rightZ: number;
  velX: number;
  velZ: number;
  stamina: number; // [0..1]
  crouchBlend: number;
  proneBlend: number;
  isAiming: boolean;
  wantsSprint: boolean;
  isGrounded: boolean;
  isSwimming: boolean;
  weaponSpeedMultiplier: number;
}

export interface LocomotionStepOutput {
  velX: number;
  velZ: number;
  targetSpeed: number;
  stamina: number;
  isSprinting: boolean;
  speedNorm: number;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Directional biomechanical speed multiplier matching human infantry movement:
 * 100% forward, ~82% lateral strafe, ~66% backpedal.
 */
export function computeDirectionalSpeedFactor(
  inputX: number,
  inputY: number,
  cfg: Readonly<SquadLocomotionConfig> = SQUAD_LOCOMOTION_CONFIG
): number {
  const mag = Math.hypot(inputX, inputY);
  if (mag < 1e-4) return 1;
  const nx = inputX / mag;
  const ny = inputY / mag;
  const fwdWeight = ny * ny;
  const strafeWeight = nx * nx;
  const longitudinalScale = ny < 0 ? cfg.backpedalScale : 1;
  return longitudinalScale * fwdWeight + cfg.strafeScale * strafeWeight;
}

/**
 * Smoothly steps soldier horizontal velocity and stamina with Squad-inspired
 * human inertia, stance speeds, directional penalties, and fatigue taper.
 */
export function stepSquadLocomotion(
  input: LocomotionStepInput,
  cfg: Readonly<SquadLocomotionConfig> = SQUAD_LOCOMOTION_CONFIG
): LocomotionStepOutput {
  const dt = Number.isFinite(input.delta) ? clamp(input.delta, 0, 0.1) : 0;
  const rawMag = Math.hypot(input.inputX, input.inputY);
  const clampedMag = Math.min(1, rawMag);
  const hasInput = clampedMag > 0.04;

  const isProne = input.proneBlend > 0.4;
  const isCrouch = !isProne && input.crouchBlend > 0.4;

  let stamina = Number.isFinite(input.stamina) ? clamp(input.stamina, 0, 1) : 1;
  const canSprint =
    input.wantsSprint &&
    hasInput &&
    !input.isAiming &&
    !isProne &&
    !isCrouch &&
    !input.isSwimming;

  // Compute target sprint speed tapered smoothly by fatigue
  const tiredT =
    stamina < cfg.tiredStaminaThreshold
      ? clamp(stamina / Math.max(0.01, cfg.tiredStaminaThreshold), 0, 1)
      : 1;
  const smoothTiredT = tiredT * tiredT * (3 - 2 * tiredT);
  const effectiveSprintSpeed = lerp(cfg.tiredSprintSpeed, cfg.sprintSpeed, smoothTiredT);

  let baseSpeed: number;
  if (isProne) {
    baseSpeed = cfg.proneSpeed;
  } else if (isCrouch) {
    baseSpeed = cfg.crouchSpeed;
  } else if (canSprint) {
    baseSpeed = effectiveSprintSpeed;
  } else if (input.isAiming) {
    baseSpeed = cfg.adsWalkSpeed;
  } else {
    baseSpeed = cfg.walkSpeed;
  }

  // During strong omnidirectional sprint the soldier turns his body toward travel,
  // so grant full sprint speed in all 360° directions. Keep realistic penalties when walking/ADS.
  const dirFactor = canSprint ? 1 : computeDirectionalSpeedFactor(input.inputX, input.inputY, cfg);
  const weaponScale = Number.isFinite(input.weaponSpeedMultiplier)
    ? clamp(input.weaponSpeedMultiplier, 0.72, 1.12)
    : 1;
  const waterScale = input.isSwimming ? cfg.waterScale : 1;
  const targetSpeed = baseSpeed * dirFactor * weaponScale * waterScale * clampedMag;

  let wishX = 0;
  let wishZ = 0;
  if (hasInput && rawMag > 1e-4) {
    const dirX = input.forwardX * (input.inputY / rawMag) + input.rightX * (input.inputX / rawMag);
    const dirZ = input.forwardZ * (input.inputY / rawMag) + input.rightZ * (input.inputX / rawMag);
    const dLen = Math.hypot(dirX, dirZ);
    if (dLen > 1e-5) {
      wishX = (dirX / dLen) * targetSpeed;
      wishZ = (dirZ / dLen) * targetSpeed;
    }
  }

  const curVelX = Number.isFinite(input.velX) ? input.velX : 0;
  const curVelZ = Number.isFinite(input.velZ) ? input.velZ : 0;
  const curSpeed = Math.hypot(curVelX, curVelZ);

  let rate: number;
  if (!hasInput) {
    rate = cfg.decelGround;
  } else if (curSpeed > 0.5 && curVelX * wishX + curVelZ * wishZ < 0) {
    // Grounded foot-plant inertia on sharp direction reversals
    rate = cfg.decelReversal;
  } else if (isProne) {
    rate = cfg.accelProne;
  } else if (isCrouch) {
    rate = cfg.accelCrouch;
  } else {
    rate = cfg.accelStand;
  }

  // Airborne directional control is heavily dampened (realistic jump arc)
  if (!input.isGrounded) {
    rate *= 0.22;
  }

  const blend = dt > 0 ? 1 - Math.exp(-rate * dt) : 0;
  let nextVelX = lerp(curVelX, wishX, blend);
  let nextVelZ = lerp(curVelZ, wishZ, blend);

  if (!hasInput && Math.hypot(nextVelX, nextVelZ) < 0.03) {
    nextVelX = 0;
    nextVelZ = 0;
  }

  const nextSpeed = Math.hypot(nextVelX, nextVelZ);
  const activelySprinting = canSprint && nextSpeed > cfg.walkSpeed * weaponScale * 0.92;

  if (dt > 0) {
    if (activelySprinting) {
      stamina = clamp(stamina - cfg.staminaDrainPerSec * dt, 0, 1);
    } else if (isProne || isCrouch) {
      stamina = clamp(stamina + cfg.staminaRecoverLowStancePerSec * dt, 0, 1);
    } else if (nextSpeed < 0.35) {
      stamina = clamp(stamina + cfg.staminaRecoverIdlePerSec * dt, 0, 1);
    } else {
      stamina = clamp(stamina + cfg.staminaRecoverWalkPerSec * dt, 0, 1);
    }
  }

  return {
    velX: nextVelX,
    velZ: nextVelZ,
    targetSpeed,
    stamina,
    isSprinting: activelySprinting,
    speedNorm: clamp(nextSpeed / Math.max(0.1, cfg.sprintSpeed), 0, 1),
  };
}
