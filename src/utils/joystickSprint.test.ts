import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateJoystickDrag,
  JOYSTICK_DEAD_ZONE,
  JOYSTICK_LOCK_ENTER_UP_RATIO,
  JOYSTICK_SPRINT_ENTER_MAG,
} from './joystickSprint.ts';

const R = 52;

test('deadzone (< 0.12) keeps output zero and sprint inactive', () => {
  assert.equal(JOYSTICK_DEAD_ZONE, 0.12);
  const res = evaluateJoystickDrag(2, -R * 0.08, R, false);
  assert.equal(res.x, 0);
  assert.equal(res.y, 0);
  assert.equal(res.visualX, 0);
  assert.equal(res.visualY, 0);
  assert.equal(res.sprintActive, false);
  assert.equal(res.lockZoneHover, false);
});

test('moderate forward drag up to 80% walks smoothly without triggering sprint', () => {
  const res = evaluateJoystickDrag(0, -R * 0.78, R, false);
  assert.ok(res.y > 0.65 && res.y < 0.9);
  assert.equal(res.sprintActive, false);
  assert.equal(res.lockZoneHover, false);
});

test('strong forward drag (> 85%) activates sprint across forward diagonal cone', () => {
  assert.equal(JOYSTICK_SPRINT_ENTER_MAG, 0.85);
  const straightUp = evaluateJoystickDrag(0, -R * 0.9, R, false);
  assert.equal(straightUp.sprintActive, true);
  assert.ok(straightUp.y > 0.8);

  const angleRad = (32 * Math.PI) / 180;
  const diag = evaluateJoystickDrag(
    Math.sin(angleRad) * R * 0.92,
    -Math.cos(angleRad) * R * 0.92,
    R,
    false
  );
  assert.equal(diag.sprintActive, true);
});

test('hysteresis preserves sprint under slight thumb wobble until pulling back below exit threshold', () => {
  const hold = evaluateJoystickDrag(0, -R * 0.76, R, true);
  assert.equal(hold.sprintActive, true);

  const pullBack = evaluateJoystickDrag(0, -R * 0.55, R, true);
  assert.equal(pullBack.sprintActive, false);
});

test('strong drags in all directions (backward, left, right, diagonals) activate sprint while moderate drags walk', () => {
  const backStrong = evaluateJoystickDrag(0, R, R, false);
  assert.equal(backStrong.sprintActive, true);
  assert.ok(backStrong.y < -0.9);

  const leftStrong = evaluateJoystickDrag(-R, 0, R, false);
  assert.equal(leftStrong.sprintActive, true);
  assert.ok(leftStrong.x < -0.9);

  const rightStrong = evaluateJoystickDrag(R, 0, R, false);
  assert.equal(rightStrong.sprintActive, true);
  assert.ok(rightStrong.x > 0.9);

  const backModerate = evaluateJoystickDrag(0, R * 0.65, R, false);
  assert.equal(backModerate.sprintActive, false);

  const leftModerate = evaluateJoystickDrag(-R * 0.65, 0, R, false);
  assert.equal(leftModerate.sprintActive, false);
});

test('dragging past upper rim enters sprint lock hover zone', () => {
  const hover = evaluateJoystickDrag(4, -R * (JOYSTICK_LOCK_ENTER_UP_RATIO + 0.15), R, true);
  assert.equal(hover.lockZoneHover, true);
  assert.equal(hover.sprintActive, true);
  assert.equal(hover.lockZoneProgress, 1);
  assert.ok(hover.visualY < -R);
});
