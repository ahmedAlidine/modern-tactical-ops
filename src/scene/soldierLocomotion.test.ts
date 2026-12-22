import assert from 'node:assert/strict';
import test from 'node:test';
import {
  SQUAD_LOCOMOTION_CONFIG,
  computeDirectionalSpeedFactor,
  stepSquadLocomotion,
} from './soldierLocomotion';

const BASE_INPUT = {
  delta: 1 / 60,
  inputX: 0,
  inputY: 1,
  forwardX: 0,
  forwardZ: -1,
  rightX: 1,
  rightZ: 0,
  velX: 0,
  velZ: 0,
  stamina: 1,
  crouchBlend: 0,
  proneBlend: 0,
  isAiming: false,
  wantsSprint: false,
  isGrounded: true,
  isSwimming: false,
  weaponSpeedMultiplier: 1,
};

test('directional speed factor penalizes strafe and backpedal realistically', () => {
  assert.ok(Math.abs(computeDirectionalSpeedFactor(0, 1) - 1) < 1e-6);
  assert.ok(
    Math.abs(computeDirectionalSpeedFactor(1, 0) - SQUAD_LOCOMOTION_CONFIG.strafeScale) < 1e-6
  );
  assert.ok(
    Math.abs(computeDirectionalSpeedFactor(0, -1) - SQUAD_LOCOMOTION_CONFIG.backpedalScale) < 1e-6
  );
  assert.ok(computeDirectionalSpeedFactor(0, -1) < computeDirectionalSpeedFactor(1, 0));
  assert.ok(computeDirectionalSpeedFactor(1, 0) < computeDirectionalSpeedFactor(0, 1));
});

test('stand walk and sprint converge to realistic human Squad speeds with inertia', () => {
  // First single frame should accelerate gradually, never snap to max speed
  const firstStep = stepSquadLocomotion(BASE_INPUT);
  const firstSpeed = Math.hypot(firstStep.velX, firstStep.velZ);
  assert.ok(firstSpeed > 0.1 && firstSpeed < 1.0, `expected gradual start, got ${firstSpeed}`);

  // After ~1.5s standing walk converges to walkSpeed (~3.85 m/s)
  let state = { ...BASE_INPUT };
  for (let i = 0; i < 90; i++) {
    const out = stepSquadLocomotion(state);
    state = { ...state, velX: out.velX, velZ: out.velZ, stamina: out.stamina };
  }
  const walkSpeed = Math.hypot(state.velX, state.velZ);
  assert.ok(
    Math.abs(walkSpeed - SQUAD_LOCOMOTION_CONFIG.walkSpeed) < 0.08,
    `expected ~${SQUAD_LOCOMOTION_CONFIG.walkSpeed}, got ${walkSpeed}`
  );

  // Sprint converges to sprintSpeed (~5.85 m/s), much slower than old 10.8 m/s arcade sprint
  state = { ...BASE_INPUT, wantsSprint: true };
  for (let i = 0; i < 90; i++) {
    const out = stepSquadLocomotion(state);
    state = { ...state, velX: out.velX, velZ: out.velZ, stamina: out.stamina };
  }
  const sprintSpeed = Math.hypot(state.velX, state.velZ);
  assert.ok(sprintSpeed > 5.5 && sprintSpeed <= 5.9, `expected ~5.85, got ${sprintSpeed}`);
  assert.ok(state.stamina < 1, 'stamina must drain while actively sprinting');
});

test('exhausted stamina smoothly tapers sprint speed down toward tired jog', () => {
  let state = { ...BASE_INPUT, wantsSprint: true, stamina: 0 };
  for (let i = 0; i < 120; i++) {
    const out = stepSquadLocomotion(state);
    state = { ...state, velX: out.velX, velZ: out.velZ, stamina: 0 };
  }
  const tiredSpeed = Math.hypot(state.velX, state.velZ);
  assert.ok(
    Math.abs(tiredSpeed - SQUAD_LOCOMOTION_CONFIG.tiredSprintSpeed) < 0.08,
    `expected ~${SQUAD_LOCOMOTION_CONFIG.tiredSprintSpeed}, got ${tiredSpeed}`
  );
  assert.ok(tiredSpeed > SQUAD_LOCOMOTION_CONFIG.walkSpeed);
  assert.ok(tiredSpeed < SQUAD_LOCOMOTION_CONFIG.sprintSpeed);
});

test('crouch, prone, and ADS stances keep grounded realistic speeds and block sprint', () => {
  const crouchOut = stepSquadLocomotion({
    ...BASE_INPUT,
    crouchBlend: 1,
    wantsSprint: true,
  });
  assert.equal(crouchOut.targetSpeed, SQUAD_LOCOMOTION_CONFIG.crouchSpeed);
  assert.equal(crouchOut.isSprinting, false);

  const proneOut = stepSquadLocomotion({
    ...BASE_INPUT,
    proneBlend: 1,
    wantsSprint: true,
  });
  assert.equal(proneOut.targetSpeed, SQUAD_LOCOMOTION_CONFIG.proneSpeed);
  assert.equal(proneOut.isSprinting, false);

  const adsOut = stepSquadLocomotion({
    ...BASE_INPUT,
    isAiming: true,
    wantsSprint: true,
  });
  assert.equal(adsOut.targetSpeed, SQUAD_LOCOMOTION_CONFIG.adsWalkSpeed);
  assert.equal(adsOut.isSprinting, false);
});

test('strong drags backward and sideways allow full-speed sprint while preserving reversal inertia', () => {
  const revOut = stepSquadLocomotion({
    ...BASE_INPUT,
    inputY: -1,
    wantsSprint: true,
    velX: 0,
    velZ: -5.2,
  });
  assert.equal(revOut.isSprinting, true);
  assert.equal(revOut.targetSpeed, SQUAD_LOCOMOTION_CONFIG.sprintSpeed);
  // Velocity must stay negative (decelerating smoothly toward +5.85) rather than snapping instantly
  assert.ok(revOut.velZ < -3.0 && revOut.velZ > -5.2, `expected smooth reversal, got ${revOut.velZ}`);

  let sState = {
    ...BASE_INPUT,
    inputX: 1,
    inputY: 0,
    wantsSprint: true,
  };
  let strafeSprintOut = stepSquadLocomotion(sState);
  for (let i = 0; i < 60; i++) {
    strafeSprintOut = stepSquadLocomotion(sState);
    sState = { ...sState, velX: strafeSprintOut.velX, velZ: strafeSprintOut.velZ, stamina: strafeSprintOut.stamina };
  }
  assert.equal(strafeSprintOut.isSprinting, true);
  assert.equal(strafeSprintOut.targetSpeed, SQUAD_LOCOMOTION_CONFIG.sprintSpeed);
  assert.ok(Math.hypot(strafeSprintOut.velX, strafeSprintOut.velZ) > 5.5);
});
