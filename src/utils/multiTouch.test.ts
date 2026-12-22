import test from 'node:test';
import assert from 'node:assert/strict';
import { findChangedTouchById } from './multiTouch';

test('findChangedTouchById isolates independent multi-touch fingers by identifier', () => {
  const touches = {
    length: 2,
    0: { identifier: 11, clientX: 80, clientY: 500 },
    1: { identifier: 29, clientX: 980, clientY: 620 },
  };

  const joystickFinger = findChangedTouchById(touches, 11);
  const fireFinger = findChangedTouchById(touches, 29);
  const releasedFinger = findChangedTouchById(touches, 99);

  assert.equal(joystickFinger?.clientX, 80);
  assert.equal(fireFinger?.clientX, 980);
  assert.equal(releasedFinger, null);
  assert.equal(findChangedTouchById(touches, null), null);
});
