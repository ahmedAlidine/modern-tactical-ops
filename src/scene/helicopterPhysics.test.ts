import assert from 'node:assert/strict';
import test from 'node:test';
import {
  HELICOPTER_SPECS,
  computeNacelleTiltRad,
  computeRotorWashIntensity,
  createHelicopterFlightState,
  stepHelicopterPhysics,
} from './helicopterPhysics';

test('helicopter rotors spool up smoothly and kick up strong rotor wash dust near the ground', () => {
  const s = createHelicopterFlightState({ x: 0, y: 0, z: 0, yaw: 0 });
  for (let i = 0; i < 60; i++) {
    stepHelicopterPhysics(s, HELICOPTER_SPECS.blackhawk, {
      delta: 1 / 60,
      throttle: 0.25,
      pitchInput: 0,
      rollInput: 0,
      isPlayerControlled: true,
      groundY: 0,
    });
  }
  assert.ok(s.rotorRpm > 0.6, `expected rotors spun up, got ${s.rotorRpm}`);
  assert.ok(s.washIntensity > 0.4, `expected strong ground dust wash, got ${s.washIntensity}`);
  assert.equal(s.isGrounded, true);
  assert.equal(s.y, 0);
});

test('raising collective climbs smoothly and rotor wash fades out at high altitude', () => {
  const s = createHelicopterFlightState({ x: 0, y: 0, z: 0, yaw: 0 });
  // Climb with full collective for 5 seconds
  for (let i = 0; i < 300; i++) {
    stepHelicopterPhysics(s, HELICOPTER_SPECS.blackhawk, {
      delta: 1 / 60,
      throttle: 1.0,
      pitchInput: 0,
      rollInput: 0,
      isPlayerControlled: true,
      groundY: 0,
    });
  }
  assert.ok(s.y > 30, `expected altitude > 30m, got ${s.y}`);
  assert.equal(s.isGrounded, false);
  assert.equal(computeRotorWashIntensity(1.0, s.altitudeAgl, 25), 0);
});

test('forward cyclic pitches nose down and accelerates helicopter forward (-Z)', () => {
  const s = createHelicopterFlightState({ x: 0, y: 20, z: 0, yaw: 0 });
  s.rotorRpm = 1.0;
  s.isGrounded = false;
  for (let i = 0; i < 180; i++) {
    stepHelicopterPhysics(s, HELICOPTER_SPECS.blackhawk, {
      delta: 1 / 60,
      throttle: 0.52,
      pitchInput: -1, // push stick forward
      rollInput: 0,
      isPlayerControlled: true,
      groundY: 0,
    });
  }
  assert.ok(s.pitch < -0.15, `expected nose-down pitch, got ${s.pitch}`);
  assert.ok(s.z < -20, `expected forward motion (-Z), got z=${s.z}`);
});

test('V-22 Osprey tilts nacelles forward smoothly with airspeed and banks into yaw turns', () => {
  const s = createHelicopterFlightState({ x: 0, y: 25, z: 0, yaw: 0 });
  s.rotorRpm = 1.0;
  s.isGrounded = false;
  assert.equal(computeNacelleTiltRad(0), 0);
  assert.ok(computeNacelleTiltRad(65) > 0.95);

  for (let i = 0; i < 180; i++) {
    stepHelicopterPhysics(s, HELICOPTER_SPECS.osprey, {
      delta: 1 / 60,
      throttle: 0.55,
      pitchInput: -1,
      rollInput: 0, // accelerate straight ahead
      isPlayerControlled: true,
      groundY: 0,
    });
  }
  assert.ok(s.nacelleTiltRad > 0.22, `expected tilting nacelles at 3s, got ${s.nacelleTiltRad}`);
  for (let i = 0; i < 180; i++) {
    stepHelicopterPhysics(s, HELICOPTER_SPECS.osprey, {
      delta: 1 / 60,
      throttle: 0.55,
      pitchInput: -1,
      rollInput: 0,
      isPlayerControlled: true,
      groundY: 0,
    });
  }
  assert.ok(s.nacelleTiltRad > 0.55, `expected strong cruise nacelle tilt at 6s, got ${s.nacelleTiltRad}`);
  for (let i = 0; i < 90; i++) {
    stepHelicopterPhysics(s, HELICOPTER_SPECS.osprey, {
      delta: 1 / 60,
      throttle: 0.55,
      pitchInput: -0.5,
      rollInput: 1, // turn right
      isPlayerControlled: true,
      groundY: 0,
    });
  }
  assert.ok(s.yaw < -0.5, `expected right yaw turn, got ${s.yaw}`);
});
