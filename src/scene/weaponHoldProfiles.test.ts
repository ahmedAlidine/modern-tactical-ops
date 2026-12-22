import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import {
  WEAPON_HOLD_PROFILES,
  computeCanonicalHandBasisQuat,
  enforceTorsoElbowClearance,
  evaluateWeaponHoldMount,
  getWeaponHoldProfile,
  solveTwoBoneArmIK,
} from './weaponHoldProfiles';
import { AK47_RIFLE_DIMENSIONS } from './ak47Rifle';

test('AK-47, AT4, and Javelin hold profiles match exact 3D mesh grip coordinates and shoulder clearance', () => {
  const ak = getWeaponHoldProfile('ak47');
  assert.equal(ak.carryStyle, 'shoulder_rifle');
  assert.deepEqual(ak.rightGripLocal, AK47_RIFLE_DIMENSIONS.rightGrip);
  assert.deepEqual(ak.leftGripLocal, AK47_RIFLE_DIMENSIONS.leftHandSupportGrip);
  assert.deepEqual(ak.aimMountOffset, { x: 0.01, y: -0.04, z: -0.36 });

  const at4 = getWeaponHoldProfile('at4');
  assert.equal(at4.carryStyle, 'shoulder_tube');
  assert.ok(at4.aimMountOffset.y > 0.08, 'AT4 must rest above the right shoulder');
  assert.ok(at4.aimMountOffset.x > 0, 'AT4 must stay clear to the right');
  assert.deepEqual(at4.aimMountOffset, { x: 0.028, y: 0.093, z: -0.3 });
  assert.deepEqual(at4.rightGripLocal, { x: 0.0, y: -0.036, z: 0.005 });
  assert.deepEqual(at4.leftGripLocal, { x: 0.0, y: -0.032, z: -0.215 });

  const jokr = getWeaponHoldProfile('jokr');
  assert.equal(jokr.carryStyle, 'clu_launcher');
  assert.ok(jokr.aimMountOffset.y > 0.1, 'Javelin must sit high on right shoulder');
  assert.ok(jokr.aimEuler.x > 0.05, 'Javelin must have slight realistic top-attack elevation');
  assert.deepEqual(jokr.aimMountOffset, { x: 0.04, y: 0.11, z: -0.345 });
  // Dual side-by-side CLU handgrips must span ~26cm symmetrically around CLU center
  assert.ok(jokr.rightGripLocal.x > 0 && jokr.leftGripLocal.x < -0.15);
  assert.equal(jokr.rightGripLocal.z, jokr.leftGripLocal.z);
  assert.equal(jokr.rightGripLocal.y, jokr.leftGripLocal.y);

  const m4 = getWeaponHoldProfile('m1garand');
  assert.equal(m4.carryStyle, 'shoulder_rifle');
  assert.deepEqual(m4.aimMountOffset, { x: -0.045, y: -0.035, z: -0.37 });
  assert.deepEqual(m4.idleMountOffset, { x: -0.033, y: -0.09, z: -0.355 });
  assert.deepEqual(m4.sprintMountOffset, { x: -0.1, y: -0.13, z: -0.38 });
  assert.equal(m4.rightHandZ, 0.045);
  assert.equal(m4.leftHandZ, 0.045);
});

test('computeCanonicalHandBasisQuat produces exact thumb-up vertical grips for AT4/JOKR and palm-up cradle for AK-47', () => {
  const q = new THREE.Quaternion();
  const f = new THREE.Vector3();
  const p = new THREE.Vector3();
  const thumb = new THREE.Vector3();

  // AT4 left hand wraps vertically around front ribbed cylinder (palm +X, thumb UP)
  const at4L = WEAPON_HOLD_PROFILES.at4.leftHandFrame;
  computeCanonicalHandBasisQuat(
    f.set(at4L.fingerDir.x, at4L.fingerDir.y, at4L.fingerDir.z),
    p.set(at4L.palmNormal.x, at4L.palmNormal.y, at4L.palmNormal.z),
    q
  );
  thumb.set(-1, 0, 0).applyQuaternion(q); // Left hand thumb is -X in canonical basis
  assert.ok(thumb.y > 0.95, `AT4 left thumb should point UP, got ${thumb.toArray()}`);
  assert.ok(new THREE.Vector3(0, 0, 1).applyQuaternion(q).x > 0.95, 'AT4 left palm should face inward (+X)');

  // JOKR right hand wraps raked CLU handle (palm -X, thumb UP & slightly forward)
  const jokrR = WEAPON_HOLD_PROFILES.jokr.rightHandFrame;
  computeCanonicalHandBasisQuat(
    f.set(jokrR.fingerDir.x, jokrR.fingerDir.y, jokrR.fingerDir.z),
    p.set(jokrR.palmNormal.x, jokrR.palmNormal.y, jokrR.palmNormal.z),
    q
  );
  thumb.set(1, 0, 0).applyQuaternion(q); // Right hand thumb is +X in canonical basis
  assert.ok(thumb.y > 0.90 && thumb.z < -0.20, `JOKR right thumb should match raked handle, got ${thumb.toArray()}`);
  assert.ok(new THREE.Vector3(0, 0, 1).applyQuaternion(q).x < -0.95, 'JOKR right palm should face inward (-X)');

  // AK-47 left hand palm cradles UP & INWARD against bottom-left of handguard
  const akL = WEAPON_HOLD_PROFILES.ak47.leftHandFrame;
  computeCanonicalHandBasisQuat(
    f.set(akL.fingerDir.x, akL.fingerDir.y, akL.fingerDir.z),
    p.set(akL.palmNormal.x, akL.palmNormal.y, akL.palmNormal.z),
    q
  );
  const akLPalm = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
  assert.ok(akLPalm.y > 0.6 && akLPalm.x > 0.45, `AK left palm should cradle UP & INWARD, got ${akLPalm.toArray()}`);
});

test('evaluateWeaponHoldMount blends smoothly between idle, aim, and sprint', () => {
  const ak = WEAPON_HOLD_PROFILES.ak47;
  const off = new THREE.Vector3();
  const rot = new THREE.Euler();

  evaluateWeaponHoldMount(ak, 0, 0, off, rot);
  assert.ok(Math.abs(off.y - ak.idleMountOffset.y) < 1e-6);

  evaluateWeaponHoldMount(ak, 1, 0, off, rot);
  assert.ok(Math.abs(off.y - ak.aimMountOffset.y) < 1e-6);
  assert.ok(Math.abs(rot.x - ak.aimEuler.x) < 1e-6);

  evaluateWeaponHoldMount(ak, 0, 1, off, rot);
  assert.ok(Math.abs(rot.y - ak.sprintEuler.y) < 1e-6);
});

test('solveTwoBoneArmIK preserves exact bone lengths, bends toward pole, and never returns NaN', () => {
  const shoulder = new THREE.Vector3(0.18, 1.48, 0.0);
  const target = new THREE.Vector3(0.22, 1.40, -0.38);
  const pole = new THREE.Vector3(0.75, -0.6, 0.15);
  const elbow = new THREE.Vector3();
  const clamped = new THREE.Vector3();
  const L1 = 0.28;
  const L2 = 0.27;

  const reachable = solveTwoBoneArmIK(shoulder, target, L1, L2, pole, elbow, clamped);
  assert.equal(reachable, true);
  assert.ok(Math.abs(elbow.distanceTo(shoulder) - L1) < 1e-4);
  assert.ok(Math.abs(clamped.distanceTo(elbow) - L2) < 1e-4);
  assert.ok(clamped.distanceTo(target) < 1e-4);
  assert.ok(elbow.x > shoulder.x, 'Right elbow should bend outward (+X)');
  assert.ok(elbow.y < shoulder.y, 'Right elbow should bend downward (-Y)');

  // Out-of-reach target clamps cleanly without NaN
  const far = new THREE.Vector3(0, 1.5, -5.0);
  const farReach = solveTwoBoneArmIK(shoulder, far, L1, L2, pole, elbow, clamped);
  assert.equal(farReach, false);
  assert.ok(Number.isFinite(elbow.x) && Number.isFinite(elbow.y) && Number.isFinite(elbow.z));
  assert.ok(Math.abs(elbow.distanceTo(shoulder) - L1) < 1e-4);
  assert.ok(Math.abs(clamped.distanceTo(elbow) - L2) < 1e-4);

  // Coincident target handles degenerate case without NaN
  solveTwoBoneArmIK(shoulder, shoulder.clone(), L1, L2, pole, elbow, clamped);
  assert.ok(Number.isFinite(elbow.x) && Number.isFinite(elbow.y) && Number.isFinite(elbow.z));
});

test('enforceTorsoElbowClearance pushes clipping left elbow outside plate carrier and preserves upper-arm length', () => {
  const leftShoulder = new THREE.Vector3(-0.18, 1.44, -0.04);
  const clippingElbow = new THREE.Vector3(-0.08, 1.24, -0.02); // Inside torso/chest
  const L1 = 0.28;
  const pushed = enforceTorsoElbowClearance(clippingElbow, leftShoulder, L1, -1);
  assert.equal(pushed, true);
  assert.ok(clippingElbow.x < -0.22, `Left elbow must stay outside chest, got x=${clippingElbow.x}`);
  assert.ok(clippingElbow.z <= -0.05, `Left elbow must stay forward of torso back, got z=${clippingElbow.z}`);
  assert.ok(
    Math.abs(clippingElbow.distanceTo(leftShoulder) - L1) < 1e-4,
    'Bone length must stay exact after clearance pushout'
  );

  // All 3 weapons share consistent Low-Ready downward sprint tilt & outward left elbow poles
  for (const id of ['ak47', 'at4', 'jokr'] as const) {
    const p = WEAPON_HOLD_PROFILES[id];
    assert.ok(p.sprintEuler.x < -0.18, `${id} sprint Low-Ready must tilt downward`);
    assert.ok(p.sprintEuler.y > 0.35, `${id} sprint Low-Ready must angle across front of chest`);
    assert.ok(p.leftElbowPole.x < -0.7 && p.leftElbowPole.z < 0, `${id} leftElbowPole must steer wide & forward`);
  }
});
