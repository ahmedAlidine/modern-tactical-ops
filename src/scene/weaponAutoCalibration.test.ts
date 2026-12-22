import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  STANDARD_WEAPON_LENGTH_M,
  WEAPON_AUTO_CALIBRATION_DEFAULTS,
  attachAutoCalibratedWeaponToRightHand,
  autoCalibrateWeaponModel,
  computeAxisAlignmentQuaternion,
  detectBarrelSignAlongAxis,
  detectLongestAxis,
  findSoldierRightHandBone,
  stripImportedLightsAndCameras,
} from './weaponAutoCalibration';

/**
 * Builds a synthetic rifle oriented along an arbitrary axis with a slim barrel
 * at `muzzleSign` and a taller stock/pistol grip at `-muzzleSign`.
 */
function buildSyntheticRifle(
  length: number,
  axis: 'x' | 'y' | 'z',
  muzzleSign: 1 | -1
): THREE.Group {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0x444444 });
  const w = Math.max(0.005, length * 0.05);
  const h = Math.max(0.012, length * 0.16);

  // Main receiver spanning full length * 0.5 around center
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(w, h * 0.45, length * 0.5),
    mat
  );
  // Tall rear stock + pistol grip spanning [+0.25*L, +0.5*L]
  const grip = new THREE.Mesh(
    new THREE.BoxGeometry(w * 0.85, h * 1.1, length * 0.25),
    mat
  );
  grip.position.set(0, -h * 0.45, length * 0.375);

  // Slim front barrel extending to -0.5*L (exact total span = length)
  const barrel = new THREE.Mesh(
    new THREE.BoxGeometry(w * 0.45, h * 0.18, length * 0.5),
    mat
  );
  barrel.position.set(0, h * 0.08, -length * 0.25);

  const inner = new THREE.Group();
  inner.add(body, grip, barrel);

  // Orient synthetic weapon (built with muzzle at -Z) onto requested axis & sign
  if (axis === 'z' && muzzleSign === 1) {
    inner.rotation.y = Math.PI;
  } else if (axis === 'x' && muzzleSign === -1) {
    inner.rotation.y = Math.PI / 2;
  } else if (axis === 'x' && muzzleSign === 1) {
    inner.rotation.y = -Math.PI / 2;
  } else if (axis === 'y' && muzzleSign === 1) {
    inner.rotation.x = Math.PI / 2;
  } else if (axis === 'y' && muzzleSign === -1) {
    inner.rotation.x = -Math.PI / 2;
  }

  // Offset arbitrarily in world space to verify Auto-Center handles off-origin exports
  inner.position.set(1.8, -0.9, 3.2);
  g.add(inner);
  return g;
}

test('autoCalibrateWeaponModel scales oversized FBX/GLB models down and tiny models up to exact target length', () => {
  // Oversized FBX-style export (120 cm = 120 units)
  const hugeRifle = buildSyntheticRifle(120, 'x', -1);
  const resHuge = autoCalibrateWeaponModel(hugeRifle, {
    weaponId: 'ak47',
    forwardAxis: '-z',
  });
  assert.ok(
    Math.abs(resHuge.calibratedSize.z - STANDARD_WEAPON_LENGTH_M.ak47) < 0.01,
    `Expected AK-47 calibrated length ${STANDARD_WEAPON_LENGTH_M.ak47}m, got ${resHuge.calibratedSize.z}`
  );
  assert.ok(Math.abs(resHuge.scaleFactor - STANDARD_WEAPON_LENGTH_M.ak47 / 120) < 1e-4);

  // Tiny export (0.08 units)
  const tinyRifle = buildSyntheticRifle(0.08, 'z', 1);
  const resTiny = autoCalibrateWeaponModel(tinyRifle, {
    targetLengthM: 1.0,
    forwardAxis: '-z',
  });
  assert.ok(
    Math.abs(resTiny.calibratedSize.z - 1.0) < 0.01,
    `Expected calibrated length 1.0m, got ${resTiny.calibratedSize.z}`
  );
  assert.ok(Math.abs(resTiny.scaleFactor - 12.5) < 0.05);
});

test('autoCalibrateWeaponModel centers weapon box and shifts grip back by exactly 1/4 weapon length', () => {
  const rifle = buildSyntheticRifle(4.0, 'z', -1);
  const targetLen = 1.0;
  const res = autoCalibrateWeaponModel(rifle, {
    targetLengthM: targetLen,
    forwardAxis: '-z',
    gripBackOffsetFraction: WEAPON_AUTO_CALIBRATION_DEFAULTS.gripBackOffsetFraction,
  });

  // Quarter-length forward model shift => box center sits at z = -0.25,
  // muzzle tip at z = -0.75, rear buttstock at z = +0.25, grip right at palm origin (0, 0, 0)!
  assert.ok(Math.abs(res.gripBackOffsetM - 0.25) < 1e-4);
  assert.ok(Math.abs(res.calibratedCenter.x) < 1e-4, `X should be centered, got ${res.calibratedCenter.x}`);
  assert.ok(Math.abs(res.calibratedCenter.y) < 1e-4, `Y should be centered, got ${res.calibratedCenter.y}`);
  assert.ok(
    Math.abs(res.calibratedCenter.z - -0.25) < 1e-3,
    `Expected box center at z=-0.25 for -Z forward grip offset, got ${res.calibratedCenter.z}`
  );
  assert.ok(
    Math.abs(res.calibratedBox.min.z - -0.75) < 0.01,
    `Expected muzzle tip at z=-0.75, got ${res.calibratedBox.min.z}`
  );
  assert.ok(
    Math.abs(res.calibratedBox.max.z - 0.25) < 0.01,
    `Expected rear stock at z=+0.25, got ${res.calibratedBox.max.z}`
  );

  // Also verify '+z' forward axis mode mirrors the shift cleanly
  const riflePosZ = buildSyntheticRifle(2.0, 'z', 1);
  const resPosZ = autoCalibrateWeaponModel(riflePosZ, {
    targetLengthM: targetLen,
    forwardAxis: '+z',
    gripBackOffsetFraction: 0.25,
  });
  assert.ok(
    Math.abs(resPosZ.calibratedCenter.z - 0.25) < 1e-3,
    `Expected box center at z=+0.25 for +Z forward grip offset, got ${resPosZ.calibratedCenter.z}`
  );
  assert.ok(Math.abs(resPosZ.muzzleLocalPos.z - 0.75) < 0.01);
});

test('autoCalibrateWeaponModel auto-orients longest axis forward across all 6 signed axes', () => {
  const cases: Array<{ axis: 'x' | 'y' | 'z'; sign: 1 | -1 }> = [
    { axis: 'x', sign: 1 },
    { axis: 'x', sign: -1 },
    { axis: 'y', sign: 1 },
    { axis: 'y', sign: -1 },
    { axis: 'z', sign: 1 },
    { axis: 'z', sign: -1 },
  ];

  for (const c of cases) {
    const weapon = buildSyntheticRifle(2.4, c.axis, c.sign);
    const res = autoCalibrateWeaponModel(weapon, {
      targetLengthM: 0.9,
      forwardAxis: '-z',
    });

    assert.equal(res.longestSourceAxis, c.axis, `Detected wrong axis for ${c.sign}${c.axis}`);
    assert.equal(res.muzzleSign, c.sign, `Detected wrong muzzle sign for ${c.sign}${c.axis}`);

    // After calibration, Z must always be the longest dimension
    assert.ok(
      res.calibratedSize.z > res.calibratedSize.x &&
        res.calibratedSize.z > res.calibratedSize.y,
      `Expected Z longest after orienting ${c.sign}${c.axis}, got ${res.calibratedSize.toArray()}`
    );
    assert.ok(Math.abs(res.calibratedSize.z - 0.9) < 0.01);

    // Muzzle must point toward -Z
    assert.ok(
      res.muzzleLocalPos.z < res.rearLocalPos.z,
      `Expected muzzle (-Z) < rear (+Z) for ${c.sign}${c.axis}`
    );
  }
});

test('findSoldierRightHandBone locates RightHand across Mixamo, Rigify, and custom rigs while ignoring fingers', () => {
  const rig = new THREE.Group();
  const forearm = new THREE.Bone();
  forearm.name = 'mixamorig:RightForeArm';
  const hand = new THREE.Bone();
  hand.name = 'mixamorig:RightHand';
  const finger = new THREE.Bone();
  finger.name = 'mixamorig:RightHandIndex1';
  hand.add(finger);
  forearm.add(hand);
  rig.add(forearm);

  assert.equal(findSoldierRightHandBone(rig), hand);

  const rigify = new THREE.Group();
  const handR = new THREE.Bone();
  handR.name = 'DEF-hand.R';
  const thumb = new THREE.Bone();
  thumb.name = 'DEF-thumb.01.R';
  handR.add(thumb);
  rigify.add(handR);

  assert.equal(findSoldierRightHandBone(rigify), handR);

  const glbRig = new THREE.Group();
  const tgtHandR = new THREE.Bone();
  tgtHandR.name = 'TGT-handR_75';
  const ctrlFk = new THREE.Bone();
  ctrlFk.name = 'CTRL-FK-handR_93';
  const ctrlIk = new THREE.Bone();
  ctrlIk.name = 'CTRL-IK-handR_97';
  const leftHand = new THREE.Bone();
  leftHand.name = 'DEF-handL_173';
  const defHandR = new THREE.Bone();
  defHandR.name = 'DEF-handR_285';
  const defFingerR = new THREE.Bone();
  defFingerR.name = 'DEF-finger01R_286';
  glbRig.add(tgtHandR, ctrlFk, ctrlIk, leftHand, defHandR, defFingerR);

  assert.equal(findSoldierRightHandBone(glbRig), defHandR);
});

test('attachAutoCalibratedWeaponToRightHand creates Pivot Group inside RightHand and preserves Box3 size under scaled parent bone', () => {
  const soldier = new THREE.Group();
  const rightHand = new THREE.Bone();
  rightHand.name = 'RightHand';
  // Give parent bone a non-unit rotation & position to verify calibration ignores parent world matrix
  rightHand.position.set(0.3, 1.35, -0.2);
  rightHand.rotation.set(0.4, -0.8, 0.2);
  soldier.add(rightHand);

  const rawWeapon = buildSyntheticRifle(3.5, 'x', 1);
  // Add an imported camera & light that must be stripped
  rawWeapon.add(new THREE.PointLight(0xffffff, 1));
  rawWeapon.add(new THREE.PerspectiveCamera());

  const res = attachAutoCalibratedWeaponToRightHand(soldier, rawWeapon, {
    weaponId: 'm1garand',
    replaceExistingPivotOnBone: true,
    label: 'test_rifle',
  });

  assert.equal(res.pivotGroup.parent, rightHand, 'Pivot Group must be parented directly to RightHand bone');
  assert.equal(res.pivotGroup.userData.isAutoCalibratedWeaponPivot, true);
  assert.ok(Math.abs(res.calibratedSize.z - 0.84) < 0.01);
  assert.equal(stripImportedLightsAndCameras(rawWeapon), 0, 'Lights/cameras should already be stripped');

  // Calling again with replaceExistingPivotOnBone swaps cleanly without duplicate pivots
  const rawWeapon2 = buildSyntheticRifle(1.2, 'x', -1);
  const res2 = attachAutoCalibratedWeaponToRightHand(soldier, rawWeapon2, {
    targetLengthM: 0.88,
    replaceExistingPivotOnBone: true,
    label: 'test_rifle_2',
  });
  const pivots = rightHand.children.filter((c) => c.userData?.isAutoCalibratedWeaponPivot);
  assert.equal(pivots.length, 1, 'Expected only one auto-calibrated weapon pivot on RightHand');
  assert.equal(pivots[0], res2.pivotGroup);

  // Also works when RightHand is a THREE.Group (procedural soldier rig)
  const procSoldier = new THREE.Group();
  const procRightHand = new THREE.Group();
  procRightHand.name = 'RightHand';
  procSoldier.add(procRightHand);
  assert.equal(findSoldierRightHandBone(procSoldier), procRightHand);
});

test('detectLongestAxis, detectBarrelSignAlongAxis, and computeAxisAlignmentQuaternion work cleanly', () => {
  assert.equal(detectLongestAxis(new THREE.Vector3(5, 1, 2)), 'x');
  assert.equal(detectLongestAxis(new THREE.Vector3(1, 7, 2)), 'y');
  assert.equal(detectLongestAxis(new THREE.Vector3(1, 2, 9)), 'z');

  const model = buildSyntheticRifle(2.0, 'x', -1);
  const box = new THREE.Box3().setFromObject(model);
  assert.equal(detectBarrelSignAlongAxis(model, box, 'x'), -1);

  const q = computeAxisAlignmentQuaternion('x', -1, '-z');
  const mapped = new THREE.Vector3(-1, 0, 0).applyQuaternion(q);
  assert.ok(Math.abs(mapped.z - -1) < 1e-5, `Expected (-1,0,0) -> (0,0,-1), got ${mapped.toArray()}`);
});
