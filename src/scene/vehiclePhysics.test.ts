import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  HUMVEE_PHYSICS_SPEC,
  TANK_PHYSICS_SPEC,
  computeOffRoadBounce,
  computeVehiclePitchAndRoll,
  getVehiclePhysicsSpec,
  resolveElasticWallSlide,
  stepVehicleLongitudinal,
  stepVehicleSteering,
} from './vehiclePhysics.ts';

describe('vehiclePhysics core equations', () => {
  it('selects exact Humvee and Tank constants', () => {
    const humvee = getVehiclePhysicsSpec('jeep');
    assert.equal(humvee.maxForwardSpeed, 28);
    assert.equal(humvee.maxReverseSpeed, -10);
    assert.equal(humvee.accel, 13.5);
    assert.equal(humvee.brakeDecel, 26.0);

    const tank = getVehiclePhysicsSpec('tank');
    assert.equal(tank.maxForwardSpeed, 16);
    assert.equal(tank.maxReverseSpeed, -7);
    assert.equal(tank.accel, 7.0);
    assert.equal(tank.pivotTurn, true);
  });

  it('integrates Humvee acceleration, brake-to-stop, automatic reverse, and 0.955 inertial friction', () => {
    const dt = 0.1;
    // Accelerate from standstill
    let v = stepVehicleLongitudinal(0, 1, 0, dt, HUMVEE_PHYSICS_SPEC);
    assert.ok(Math.abs(v - 1.35) < 1e-9);

    // Clamps at v_max = 28 m/s
    v = stepVehicleLongitudinal(27.5, 1, 0, 0.2, HUMVEE_PHYSICS_SPEC);
    assert.equal(v, 28);

    // Braking while v > 0.2 uses a_brk = 26.0 and clamps at 0
    v = stepVehicleLongitudinal(10, 0, 1, 0.2, HUMVEE_PHYSICS_SPEC);
    assert.ok(Math.abs(v - (10 - 26 * 0.2)) < 1e-9);
    v = stepVehicleLongitudinal(0.5, 0, 1, 0.1, HUMVEE_PHYSICS_SPEC);
    assert.equal(v, 0);

    // Once stopped (v <= 0.2), holding BRAKE smoothly transitions into reverse down to -10 m/s
    v = stepVehicleLongitudinal(0, 0, 1, 0.5, HUMVEE_PHYSICS_SPEC);
    assert.ok(Math.abs(v - -13.5 * 0.7 * 0.5) < 1e-9);
    v = stepVehicleLongitudinal(-9.5, 0, 1, 1.0, HUMVEE_PHYSICS_SPEC);
    assert.equal(v, -10);

    // Coasting (both pedals released) applies v *= 0.955^(dt * 60)
    const coastStart = 20;
    const coastDt = 1 / 60;
    const coastNext = stepVehicleLongitudinal(coastStart, 0, 0, coastDt, HUMVEE_PHYSICS_SPEC);
    assert.ok(Math.abs(coastNext - coastStart * 0.955) < 1e-9);
  });

  it('integrates Tank speed limits (v_max=16, v_rev=-7, a_acc=7.0)', () => {
    let v = stepVehicleLongitudinal(0, 1, 0, 1.0, TANK_PHYSICS_SPEC);
    assert.ok(Math.abs(v - 7.0) < 1e-9);
    v = stepVehicleLongitudinal(15.5, 1, 0, 1.0, TANK_PHYSICS_SPEC);
    assert.equal(v, 16);
    v = stepVehicleLongitudinal(0, 0, 1, 5.0, TANK_PHYSICS_SPEC);
    assert.equal(v, -7);
  });

  it('computes smooth heavy steering, speed-linked omega, high-speed stability, and tank pivot turn', () => {
    const dt = 0.05;
    // Engage steering toward +1 (right) using dt * 4.2
    const s1 = stepVehicleSteering(0, 1, 13, dt, HUMVEE_PHYSICS_SPEC);
    const expectedSteer = 0 + (1 - 0) * (dt * 4.2);
    assert.ok(Math.abs(s1.currentSteer - expectedSteer) < 1e-9);
    assert.ok(Math.abs(s1.steeringWheelRotZ - -expectedSteer * 1.4) < 1e-9);
    assert.ok(Math.abs(s1.frontWheelRotY - -expectedSteer * 0.52) < 1e-9);

    // Stationary Humvee must not rotate
    const sZero = stepVehicleSteering(0.8, 1, 0, dt, HUMVEE_PHYSICS_SPEC);
    assert.equal(sZero.angularVelocity, 0);

    // High-speed stability reduces angular rate at v_max compared to medium speed (both above 6.5 m/s)
    const sMed = stepVehicleSteering(1, 1, 10, 0, HUMVEE_PHYSICS_SPEC);
    const sHigh = stepVehicleSteering(1, 1, 28, 0, HUMVEE_PHYSICS_SPEC);
    const expectedMedOmega = -1 * 1.32 * 1 * (1 - 0.35 * (10 / 28)) * 1;
    const expectedHighOmega = -1 * 1.32 * 1 * (1 - 0.35 * 1) * 1;
    assert.ok(Math.abs(sMed.angularVelocity - expectedMedOmega) < 1e-9);
    assert.ok(Math.abs(sHigh.angularVelocity - expectedHighOmega) < 1e-9);
    assert.ok(Math.abs(sHigh.angularVelocity) < Math.abs(sMed.angularVelocity));

    // Release steering toward 0 using dt * 5.8
    const sRel = stepVehicleSteering(1, 0, 10, dt, HUMVEE_PHYSICS_SPEC);
    assert.ok(Math.abs(sRel.currentSteer - (1 - dt * 5.8)) < 1e-9);

    // Tank pivots cleanly even when v = 0 using omega = -currentSteer * 0.85
    const sTankPivot = stepVehicleSteering(1, 1, 0, 0, TANK_PHYSICS_SPEC);
    assert.ok(Math.abs(sTankPivot.angularVelocity - -0.85) < 1e-9);
  });

  it('computes chassis pitch, body roll, and off-road suspension bounce', () => {
    const accelTilt = computeVehiclePitchAndRoll(10, 11.35, 0.1, 0.5, HUMVEE_PHYSICS_SPEC);
    assert.ok(Math.abs(accelTilt.targetPitch - 13.5 * -0.0035) < 1e-9);
    assert.ok(
      Math.abs(accelTilt.targetRoll - 0.5 * (11.35 / 28) * 0.11) < 1e-9
    );

    const onRoadBounce = computeOffRoadBounce(4.0, false, 15, HUMVEE_PHYSICS_SPEC);
    assert.equal(onRoadBounce, 0);

    const offRoadBounce = computeOffRoadBounce(2.0, true, 15, HUMVEE_PHYSICS_SPEC);
    assert.ok(Math.abs(offRoadBounce - Math.sin(2.0 * 2.5) * 0.025) < 1e-9);
  });

  it('resolves elastic wall-sliding velocity with restitution = 0.25', () => {
    // Head-on hit into wall whose outward normal is (0, 1) while moving (0, -10)
    const headOn = resolveElasticWallSlide(0, -10, 0, 1, 0.25);
    assert.equal(headOn.collidedIntoWall, true);
    assert.ok(Math.abs(headOn.vx) < 1e-9);
    assert.ok(Math.abs(headOn.vz - 2.5) < 1e-9);

    // Diagonal hit (vx=10, vz=-10) slides along wall X while rebounding off Z by 0.25*10 = 2.5
    const diagonal = resolveElasticWallSlide(10, -10, 0, 1, 0.25);
    assert.equal(diagonal.collidedIntoWall, true);
    assert.ok(Math.abs(diagonal.vx - 10) < 1e-9);
    assert.ok(Math.abs(diagonal.vz - 2.5) < 1e-9);

    // Moving away from wall leaves velocity untouched
    const movingAway = resolveElasticWallSlide(6, 4, 0, 1, 0.25);
    assert.equal(movingAway.collidedIntoWall, false);
    assert.equal(movingAway.vx, 6);
    assert.equal(movingAway.vz, 4);
  });
});
