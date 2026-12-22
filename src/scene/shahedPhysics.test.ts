import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SHAHED_BOOST_SPEED,
  SHAHED_CRUISE_SPEED,
  SHAHED_MAX_SPEED,
  SHAHED_MIN_AIRSPEED,
  computePropBlurOpacity,
  computeTargetPropOmega,
  createShahedFlightState,
  mixDeltaWingSurfaces,
  stepShahedPhysics,
} from './shahedPhysics';

test('propeller omega and blur scale smoothly with airspeed and throttle', () => {
  const slowOmega = computeTargetPropOmega(SHAHED_MIN_AIRSPEED, 0.24);
  const cruiseOmega = computeTargetPropOmega(SHAHED_CRUISE_SPEED, 0.62);
  const fastOmega = computeTargetPropOmega(SHAHED_MAX_SPEED, 1.0);

  assert.ok(cruiseOmega > slowOmega, 'cruise RPM should exceed loiter RPM');
  assert.ok(fastOmega > cruiseOmega, 'dive/boost RPM should exceed cruise RPM');
  assert.ok(computePropBlurOpacity(fastOmega) > computePropBlurOpacity(cruiseOmega));
  assert.ok(computePropBlurOpacity(slowOmega) < 0.25);
});

test('differential delta-wing elevon and wingtip rudder mixing matches real aerodynamics', () => {
  const pitchUp = mixDeltaWingSurfaces(1, 0, 0);
  assert.ok(pitchUp.leftElevon > 0 && pitchUp.rightElevon > 0, 'pitch up raises both elevons');
  assert.equal(pitchUp.leftElevon, pitchUp.rightElevon);

  const pitchDown = mixDeltaWingSurfaces(-1, 0, 0);
  assert.ok(pitchDown.leftElevon < 0 && pitchDown.rightElevon < 0, 'pitch down lowers both elevons');

  const bankRight = mixDeltaWingSurfaces(0, 1, 1);
  assert.ok(bankRight.rightElevon > 0, 'bank right raises right elevon');
  assert.ok(bankRight.leftElevon < 0, 'bank right lowers left elevon');
  assert.ok(bankRight.rudder > 0, 'turn right deflects wingtip rudders right');
});

test('diving converts gravity into higher airspeed and climbing bleeds speed', () => {
  const diving = createShahedFlightState({
    x: 0, y: 120, z: 0, vx: 0, vy: 0, vz: -SHAHED_CRUISE_SPEED, yaw: 0, pitch: -0.75,
  });
  const climbing = createShahedFlightState({
    x: 0, y: 40, z: 0, vx: 0, vy: 0, vz: -SHAHED_CRUISE_SPEED, yaw: 0, pitch: 0.65,
  });

  for (let i = 0; i < 60; i++) {
    stepShahedPhysics(diving, { turnRightCmd: 0, pitchUpCmd: 0, altCmd: 0, boost: false, loiter: false, dt: 1 / 60 });
    stepShahedPhysics(climbing, { turnRightCmd: 0, pitchUpCmd: 0, altCmd: 0, boost: false, loiter: false, dt: 1 / 60 });
  }

  assert.ok(diving.airspeed > SHAHED_CRUISE_SPEED + 4, 'steep dive accelerates airframe');
  assert.ok(climbing.airspeed < SHAHED_CRUISE_SPEED - 3, 'steep climb bleeds airspeed');
  assert.ok(diving.propOmega > climbing.propOmega, 'diving spins rear pusher prop faster');
});

test('boost increases airspeed, banks coordinate turns, and elevons deflect physically', () => {
  const state = createShahedFlightState({
    x: 0, y: 80, z: 0, vx: 0, vy: 0, vz: -SHAHED_CRUISE_SPEED, yaw: 0, pitch: 0,
  });

  for (let i = 0; i < 90; i++) {
    stepShahedPhysics(state, {
      turnRightCmd: 0.9,
      pitchUpCmd: 0.25,
      altCmd: 0,
      boost: true,
      loiter: false,
      dt: 1 / 60,
    });
  }

  assert.ok(state.airspeed > SHAHED_BOOST_SPEED * 0.72, 'boost accelerates significantly');
  assert.ok(state.roll < -0.25, 'right turn banks right wing down (negative roll)');
  assert.ok(state.yaw < -0.35, 'right turn decreases yaw angle');
  assert.ok(state.rightElevon > state.leftElevon, 'elevons deflect differentially in right bank');
  assert.ok(state.rudder > 0.1, 'wingtip rudders deflect into right turn');
  assert.ok(state.propAngle > 20, 'pusher prop accumulates continuous rotation');
});
