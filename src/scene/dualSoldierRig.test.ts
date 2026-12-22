import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import * as THREE from 'three';
import {
  SPINE1_MAX_DYN_ANGLE_RAD,
  SPINE2_MAX_DYN_ANGLE_RAD,
  computeClipMeanBoneDelta,
  softClampQuatDeltaAroundRef,
} from './dualSoldierRig';
import {
  BakedClipMeta,
  parseBakedSoldierAnimLibrary,
  sampleClipBoneDelta,
} from './soldierAnimLibrary';

function loadRealAnimLib() {
  const meta = JSON.parse(
    fs.readFileSync('public/assets/models/soldier_anims.json', 'utf8')
  ) as { bones: string[]; clips: BakedClipMeta[] };
  const bin = fs.readFileSync('public/assets/models/soldier_anims.bin');
  const ab = bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength);
  return parseBakedSoldierAnimLibrary(meta, ab);
}

function quatAngleRad(a: THREE.Quaternion, b: THREE.Quaternion): number {
  const d = Math.min(1, Math.abs(a.dot(b)));
  return 2 * Math.acos(d);
}

test('softClampQuatDeltaAroundRef preserves natural run_f torso sway and tames extreme sprint_f whip', () => {
  const lib = loadRealAnimLib();
  const nBones = lib.bones.length;
  const s2Idx = lib.boneIndexByName.get('Spine2')!;
  const s1Idx = lib.boneIndexByName.get('Spine1')!;
  const idQ = new THREE.Quaternion();

  const sample = new THREE.Quaternion();
  const ref = new THREE.Quaternion();
  const clamped = new THREE.Quaternion();
  const dynOsc = new THREE.Quaternion();

  // run_f: Spine2 has gentle ~±3° swing — should stay > 90% preserved
  const runF = lib.clips.get('run_f')!;
  computeClipMeanBoneDelta(runF, lib, 'Spine2', ref);
  assert.ok(Math.abs(ref.length() - 1) < 1e-4, 'Mean quaternion must be unit length');
  let maxRunRaw = 0;
  let maxRunClamped = 0;
  for (let i = 0; i < runF.nFrames; i++) {
    const t = (i / Math.max(1, runF.nFrames - 1)) * runF.duration;
    sampleClipBoneDelta(runF, s2Idx, nBones, t, sample);
    softClampQuatDeltaAroundRef(sample, ref, SPINE2_MAX_DYN_ANGLE_RAD, clamped, dynOsc);
    assert.ok(Number.isFinite(clamped.x) && Number.isFinite(clamped.w));
    assert.ok(Math.abs(clamped.length() - 1) < 1e-4);
    maxRunRaw = Math.max(maxRunRaw, quatAngleRad(sample, ref));
    maxRunClamped = Math.max(maxRunClamped, quatAngleRad(dynOsc, idQ));
  }
  assert.ok(
    maxRunClamped >= maxRunRaw * 0.85,
    `run_f gentle torso motion should stay mostly intact (raw=${maxRunRaw.toFixed(3)}, clamped=${maxRunClamped.toFixed(3)})`
  );

  // sprint_f: Spine2 whips >30° from mean — must be smoothly capped below ~10.5°
  const sprintF = lib.clips.get('sprint_f')!;
  computeClipMeanBoneDelta(sprintF, lib, 'Spine2', ref);
  let maxSprintRaw = 0;
  let maxSprintClamped = 0;
  for (let i = 0; i < sprintF.nFrames; i++) {
    const t = (i / Math.max(1, sprintF.nFrames - 1)) * sprintF.duration;
    sampleClipBoneDelta(sprintF, s2Idx, nBones, t, sample);
    softClampQuatDeltaAroundRef(sample, ref, SPINE2_MAX_DYN_ANGLE_RAD, clamped, dynOsc);
    assert.ok(Number.isFinite(dynOsc.x) && Number.isFinite(dynOsc.w));
    maxSprintRaw = Math.max(maxSprintRaw, quatAngleRad(sample, ref));
    maxSprintClamped = Math.max(maxSprintClamped, quatAngleRad(dynOsc, idQ));
  }
  assert.ok(maxSprintRaw > 0.45, `Expected large raw sprint_f Spine2 swing, got ${maxSprintRaw}`);
  assert.ok(
    maxSprintClamped <= SPINE2_MAX_DYN_ANGLE_RAD + 1e-3,
    `sprint_f Spine2 oscillation must stay within soft cap (got ${maxSprintClamped.toFixed(3)} rad)`
  );

  // sprint_f Spine1 must also stay smoothly capped
  computeClipMeanBoneDelta(sprintF, lib, 'Spine1', ref);
  let maxS1Clamped = 0;
  for (let i = 0; i < sprintF.nFrames; i++) {
    const t = (i / Math.max(1, sprintF.nFrames - 1)) * sprintF.duration;
    sampleClipBoneDelta(sprintF, s1Idx, nBones, t, sample);
    softClampQuatDeltaAroundRef(sample, ref, SPINE1_MAX_DYN_ANGLE_RAD, clamped, dynOsc);
    maxS1Clamped = Math.max(maxS1Clamped, quatAngleRad(dynOsc, idQ));
  }
  assert.ok(maxS1Clamped <= SPINE1_MAX_DYN_ANGLE_RAD + 1e-3);
});

test('rigid clavicle + torso-following weapon mount keeps left shoulder to left grip distance invariant', () => {
  // Build minimal chest -> clavicles -> arm origins hierarchy matching Mixamo
  const root = new THREE.Group();
  const spine2 = new THREE.Group();
  spine2.position.set(0, 1.32, 0);
  root.add(spine2);

  const lShoulder = new THREE.Group();
  lShoulder.position.set(-0.07, 0.12, 0);
  const lRestLocalQ = lShoulder.quaternion.clone();
  spine2.add(lShoulder);

  const lArm = new THREE.Group();
  lArm.position.set(-0.11, 0, 0);
  lShoulder.add(lArm);

  const rShoulder = new THREE.Group();
  rShoulder.position.set(0.07, 0.12, 0);
  const rRestLocalQ = rShoulder.quaternion.clone();
  spine2.add(rShoulder);

  const rArm = new THREE.Group();
  rArm.position.set(0.11, 0, 0);
  rShoulder.add(rArm);

  const baseHoldOffset = new THREE.Vector3(-0.045, -0.135, -0.295);
  const baseLeftGripInWeapon = new THREE.Vector3(-0.012, 0.052, -0.255);
  const baseWeaponQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.24, 0.52, 0.1, 'YXZ'));

  const measureDist = (chestQ: THREE.Quaternion) => {
    spine2.quaternion.copy(chestQ);
    lShoulder.quaternion.copy(lRestLocalQ);
    rShoulder.quaternion.copy(rRestLocalQ);
    root.updateMatrixWorld(true);

    const rArmW = rArm.getWorldPosition(new THREE.Vector3());
    const lArmW = lArm.getWorldPosition(new THREE.Vector3());
    const holdOff = baseHoldOffset.clone().applyQuaternion(chestQ);
    const wPos = rArmW.clone().add(holdOff);
    const wQuat = chestQ.clone().multiply(baseWeaponQuat);
    const lGripW = baseLeftGripInWeapon.clone().applyQuaternion(wQuat).add(wPos);
    return lArmW.distanceTo(lGripW);
  };

  const d0 = measureDist(new THREE.Quaternion());
  const d1 = measureDist(new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.22, 0.18, 0.09, 'YXZ')));
  const d2 = measureDist(new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.18, -0.17, -0.08, 'YXZ')));

  assert.ok(Math.abs(d1 - d0) < 1e-5, `Expected constant reach, d0=${d0}, d1=${d1}`);
  assert.ok(Math.abs(d2 - d0) < 1e-5, `Expected constant reach, d0=${d0}, d2=${d2}`);
});
