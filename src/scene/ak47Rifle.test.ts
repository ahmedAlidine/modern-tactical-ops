import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  AK47_BLUEPRINT_MATERIALS,
  AK47_RIFLE_DIMENSIONS,
  createAK47Rifle,
} from './ak47Rifle';
import {
  AK47_LEFT_WRIST_IN_WEAPON,
  AK47_MOUNT_IN_RIGHT_WRIST,
  PER_WEAPON_GRIP_TABLE,
  computeWeaponMountAndIkOffsets,
  getWeaponHoldProfile,
} from './soldierModel';
import { createHandGripSocketRig } from './handGripSocket';
import { WEAPON_CATALOG_ORDER, getBoneMountedWeaponForwardOffsetM } from './weaponsModel';
import {
  SCAR_BUTT_LOCAL_ON_LOCK,
  SCAR_MUZZLE_LOCAL_ON_LOCK,
  createLowPolyProceduralAnimator,
} from './lowPolyProceduralAnim';
import { WEAPON_GRIP_PROGRAMS } from './weaponGripPrograms';

test('AK-47 Blueprint Rev 1.5 dimensions, PBR values, sockets, and articulated parts match spec identically', () => {
  assert.equal(AK47_RIFLE_DIMENSIONS.totalLengthM, 0.88);
  assert.equal(AK47_RIFLE_DIMENSIONS.buttstockLengthM, 0.245);
  assert.equal(AK47_RIFLE_DIMENSIONS.receiverLengthM, 0.26);
  assert.equal(AK47_RIFLE_DIMENSIONS.barrelLengthM, 0.415);
  assert.equal(AK47_RIFLE_DIMENSIONS.pistolGripFromRearM, 0.265);
  assert.equal(AK47_RIFLE_DIMENSIONS.forendGripFromRearM, 0.52);

  // Exact overall span: rear buttpad (+0.265) to muzzle tip (-0.615) === 0.880 m
  const span = AK47_RIFLE_DIMENSIONS.buttstockRearZ - AK47_RIFLE_DIMENSIONS.muzzleTipZ;
  assert.ok(Math.abs(span - 0.88) < 1e-6, `Expected 0.880m span, got ${span}`);

  // Exact PBR material spec from Panel A swatches
  assert.equal(AK47_BLUEPRINT_MATERIALS.woodHex, '#8B4513');
  assert.equal(AK47_BLUEPRINT_MATERIALS.woodRoughness, 0.7);
  assert.equal(AK47_BLUEPRINT_MATERIALS.bakeliteHex, '#A0522D');
  assert.equal(AK47_BLUEPRINT_MATERIALS.bakeliteRoughness, 0.5);
  assert.equal(AK47_BLUEPRINT_MATERIALS.steelHex, '#2B2E2F');
  assert.equal(AK47_BLUEPRINT_MATERIALS.steelMetalness, 0.65);
  assert.equal(AK47_BLUEPRINT_MATERIALS.steelRoughness, 0.35);
  assert.equal(AK47_BLUEPRINT_MATERIALS.magazineHex, '#383E40');
  assert.equal(AK47_BLUEPRINT_MATERIALS.magazineMetalness, 0.8);
  assert.equal(AK47_BLUEPRINT_MATERIALS.magazineRoughness, 0.45);
  assert.equal(AK47_BLUEPRINT_MATERIALS.boltCarrierHex, '#8C9296');
  assert.equal(AK47_BLUEPRINT_MATERIALS.boltCarrierMetalness, 0.9);
  assert.equal(AK47_BLUEPRINT_MATERIALS.boltCarrierRoughness, 0.25);

  const rig = createAK47Rifle({ name: 'TestAK47' });
  try {
    assert.deepEqual(rig.gripPivot.position.toArray(), [0, 0, 0]);
    assert.ok(rig.leftHandSupportGrip.position.z < -0.24 && rig.leftHandSupportGrip.position.z > -0.27);
    assert.ok(Math.abs(rig.muzzlePoint.position.z - -0.615) < 1e-5);
    assert.ok(rig.buttstockShoulderAnchor.position.z > 0.25);
    assert.ok(rig.boltGroup.children.length >= 2);
    assert.ok(rig.magGroup.children.length >= 4);

    // Bounding box should closely match 0.880m real-world AK-47 metric length
    rig.root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(rig.root);
    const lenZ = box.max.z - box.min.z;
    assert.ok(
      lenZ > 0.84 && lenZ < 0.93,
      `Expected procedural AK-47 length ~0.88m, got ${lenZ.toFixed(3)}m`
    );
  } finally {
    rig.dispose();
  }
});

test('AK-47 is primary catalog weapon and matches Panel B shouldered two-handed IK grip pose', () => {
  assert.equal(WEAPON_CATALOG_ORDER[0], 'ak47');
  assert.ok(WEAPON_CATALOG_ORDER.includes('at4'));

  const hold = getWeaponHoldProfile('ak47', false);
  assert.equal(hold.exactOriginPivot, true);
  assert.ok(hold.idleReadyBlend >= 0.95);
  assert.ok(
    hold.lowReadyAngle.pitchRad < -0.12 && hold.lowReadyAngle.pitchRad > -0.30,
    'AK-47 standing stance should tilt muzzle slightly downward like Squad'
  );
  assert.ok(
    hold.buttOffset.x > 0 && hold.buttOffset.z <= -0.10 && hold.buttOffset.y > -0.02,
    'AK-47 buttstock must sit forward in the front right shoulder pocket without piercing the body'
  );
  assert.ok(hold.elbowPoleR.y < -0.8, 'Right elbow should tuck downward like Panel B');
  assert.ok(hold.elbowPoleL.y < -0.85, 'Left elbow should tuck downward under handguard like Panel B');

  const gripEntry = PER_WEAPON_GRIP_TABLE.ak47;
  assert.deepEqual(gripEntry.rightGrip, { x: 0, y: 0, z: 0 });
  assert.deepEqual(gripEntry.leftGrip, { x: -0.012, y: 0.052, z: -0.255 });
  assert.equal(gripEntry.leftGripShape, 'underbarrel');

  const out = {
    palmSeat: new THREE.Vector3(),
    weaponPosInSocket: new THREE.Vector3(),
    ikRightGripLocal: new THREE.Vector3(),
    ikLeftGripLocal: new THREE.Vector3(),
  };
  computeWeaponMountAndIkOffsets(
    'ak47',
    false,
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(-0.012, 0.052, -0.255),
    out
  );
  assert.ok(
    out.palmSeat.distanceTo(
      new THREE.Vector3(
        AK47_MOUNT_IN_RIGHT_WRIST.x,
        AK47_MOUNT_IN_RIGHT_WRIST.y,
        AK47_MOUNT_IN_RIGHT_WRIST.z
      )
    ) < 1e-6
  );
  assert.ok(
    out.ikLeftGripLocal.distanceTo(
      new THREE.Vector3(
        AK47_LEFT_WRIST_IN_WEAPON.x,
        AK47_LEFT_WRIST_IN_WEAPON.y,
        AK47_LEFT_WRIST_IN_WEAPON.z
      )
    ) < 1e-6
  );

  // Verify blueprint AK-47 mounts directly into handGripSocket weaponMount with zero-origin RightGripSocket
  const rig = createAK47Rifle({ name: 'MountTestAK47' });
  const root = new THREE.Group();
  const handR = new THREE.Bone();
  root.add(handR);
  const socketRig = createHandGripSocketRig(handR, root, {
    soldierLocalForward: new THREE.Vector3(0, 0, -1),
  });
  try {
    assert.ok(rig.gripPivot.position.length() < 1e-5, `AK-47 RightGripSocket must be at exact (0,0,0)`);
    assert.ok(Math.abs(rig.leftHandSupportGrip.position.z - -0.255) < 1e-5);
    socketRig.attachWeapon(rig.root, { flipNegativeZForward: true });
    assert.equal(rig.root.parent, socketRig.weaponMount);
  } finally {
    socketRig.dispose();
    rig.dispose();
  }
});

test('AK-47 rear buttplate stays in front of the right shoulder bone in both hip-fire and ADS without overreaching left arm', () => {
  const akRig = createAK47Rifle({ name: 'ClearanceAK47' });
  const akBox = new THREE.Box3().setFromObject(akRig.root);
  const buttRearLocal = new THREE.Vector3(0, akRig.buttstockShoulderAnchor.position.y, akBox.max.z);
  const buttRearVisualLocal = new THREE.Vector3(
    0,
    akRig.buttstockShoulderAnchor.position.y,
    akBox.max.z - getBoneMountedWeaponForwardOffsetM('ak47')
  );
  const muzzleVisualLocal = akRig.muzzlePoint.position
    .clone()
    .add(new THREE.Vector3(0, 0, -getBoneMountedWeaponForwardOffsetM('ak47')));
  let hipVisualButtZInChest: number | null = null;
  let hipMuzzleY: number | null = null;
  const program = WEAPON_GRIP_PROGRAMS.ak47;
  const out = {
    palmSeat: new THREE.Vector3(),
    weaponPosInSocket: new THREE.Vector3(),
    ikRightGripLocal: new THREE.Vector3(),
    ikLeftGripLocal: new THREE.Vector3(),
  };
  computeWeaponMountAndIkOffsets(
    'ak47',
    false,
    new THREE.Vector3(program.defaultRightGrip.x, program.defaultRightGrip.y, program.defaultRightGrip.z),
    new THREE.Vector3(program.defaultLeftGrip.x, program.defaultLeftGrip.y, program.defaultLeftGrip.z),
    out
  );

  try {
    for (const aimBlend of [0, 1]) {
      const world = new THREE.Group();
      const root = new THREE.Group();
      world.add(root);
      const mk = (n: string, x: number, y: number, z: number) => {
        const b = new THREE.Bone();
        b.name = n;
        b.position.set(x, y, z);
        root.add(b);
        return b;
      };
      mk('DEF-pelvis_165', 0, 0.861, 0);
      mk('DEF-spine_166', 0, 1.049, -0.111);
      mk('DEF-Chest_167', 0, 1.293, -0.122);
      mk('DEF-neck_168', 0, 1.511, -0.067);
      mk('DEF-head_169', 0, 1.585, -0.084);
      mk('DEF-shoulderR_282', 0.042, 1.503, -0.067);
      mk('DEF-armR_283', 0.169, 1.461, -0.049);
      mk('DEF-lowerarmR_284', 0.246, 1.232, -0.186);
      mk('DEF-handR_285', 0.076, 1.227, -0.37);
      mk('DEF-finger01R_286', 0.06, 1.21, -0.38);
      mk('DEF-thumb01R_287', 0.068, 1.235, -0.378);
      mk('DEF-thumb02R_288', 0.065, 1.242, -0.402);
      mk('DEF-thumb03R_289', 0.062, 1.248, -0.422);
      mk('DEF-shoulderL_170', -0.042, 1.503, -0.067);
      mk('DEF-armL_171', -0.171, 1.467, -0.048);
      mk('DEF-lowerarmL_172', -0.198, 1.203, 0.036);
      mk('DEF-handL_173', -0.267, 1.126, -0.191);
      mk('DEF-finger01L_174', -0.28, 1.12, -0.2);
      mk('DEF-thumb01L_175', -0.258, 1.132, -0.205);
      mk('DEF-thumb02L_176', -0.255, 1.14, -0.23);
      mk('DEF-thumb03L_177', -0.252, 1.147, -0.252);
      const lock = mk('mch-scar-lock_319', 0.078, 1.157, -0.33);
      lock.quaternion.setFromUnitVectors(
        SCAR_MUZZLE_LOCAL_ON_LOCK.clone().sub(SCAR_BUTT_LOCAL_ON_LOCK).normalize(),
        new THREE.Vector3(-0.938, -0.29, 0.191).normalize()
      );
      world.updateMatrixWorld(true);

      const anim = createLowPolyProceduralAnimator(root);
      for (let i = 0; i < 60; i++) {
        anim.update({
          delta: 0.016,
          stridePhase: 0,
          speed: 0,
          isSprinting: false,
          isGrounded: true,
          crouchBlend: 0,
          proneBlend: 0,
          aimPitch: 0,
          weaponMode: 'scar',
          aimBlend,
          gripProgram: program,
          weaponClass: program.weaponClass,
          weaponLengthM: program.lengthMeters,
          weaponIdleReadyBlend: program.idleReadyBlend,
          weaponLowReadyAngle: program.lowReadyAngle,
          weaponButtOffset: program.buttOffset,
          customRightGripLocal: out.ikRightGripLocal,
          customLeftGripLocal: out.ikLeftGripLocal,
          elbowPoleR: program.elbowPoleR,
          elbowPoleL: program.elbowPoleL,
        });
      }
      world.updateMatrixWorld(true);
      const mPos = new THREE.Vector3();
      const mQuat = new THREE.Quaternion();
      assert.equal(anim.getScarMountTransform?.(mPos, mQuat), true);
      const buttWorld = buttRearLocal.clone().applyQuaternion(mQuat).add(mPos);
      const armR = root.getObjectByName('DEF-armR_283')!.getWorldPosition(new THREE.Vector3());
      const armL = root.getObjectByName('DEF-armL_171')!.getWorldPosition(new THREE.Vector3());
      const handL = root.getObjectByName('DEF-handL_173')!.getWorldPosition(new THREE.Vector3());
      const chestInvQ = root.getObjectByName('DEF-Chest_167')!.getWorldQuaternion(new THREE.Quaternion()).invert();
      const buttInChest = buttWorld.clone().sub(armR).applyQuaternion(chestInvQ);

      const visualButtWorld = buttRearVisualLocal.clone().applyQuaternion(mQuat).add(mPos);
      const visualButtInChest = visualButtWorld.clone().sub(armR).applyQuaternion(chestInvQ);
      const muzzleWorld = muzzleVisualLocal.clone().applyQuaternion(mQuat).add(mPos);
      if (aimBlend === 0) {
        hipVisualButtZInChest = visualButtInChest.z;
        hipMuzzleY = muzzleWorld.y;
        assert.ok(
          buttInChest.z <= -0.055,
          `AK-47 rear buttplate must stay >=5.5cm in front of right shoulder bone in hip-fire (z=${buttInChest.z.toFixed(3)})`
        );
        assert.ok(
          buttInChest.x >= -0.12,
          `AK-47 rear buttplate must stay outside chest/neck centerline in hip-fire (x=${buttInChest.x.toFixed(3)})`
        );
      } else {
        assert.ok(
          visualButtInChest.z <= -0.02,
          `AK-47 visual rear buttplate must seat on the front of the right chest/shoulder pocket in ADS (z=${visualButtInChest.z.toFixed(3)})`
        );
        assert.ok(
          hipVisualButtZInChest !== null && visualButtInChest.z > hipVisualButtZInChest + 0.03,
          `AK-47 ADS must tuck buttstock closer to chest than hip-fire (hip=${hipVisualButtZInChest?.toFixed(3)}, ads=${visualButtInChest.z.toFixed(3)})`
        );
        assert.ok(
          hipMuzzleY !== null && muzzleWorld.y > hipMuzzleY + 0.06,
          `AK-47 ADS must raise the rifle muzzle noticeably above hip-fire (hip=${hipMuzzleY?.toFixed(3)}, ads=${muzzleWorld.y.toFixed(3)})`
        );
      }
      assert.ok(
        handL.distanceTo(armL) < 0.515,
        `AK-47 left arm reach must stay comfortably bent (aim=${aimBlend}, reach=${handL.distanceTo(armL).toFixed(3)})`
      );
      anim.dispose?.();
    }
  } finally {
    akRig.dispose();
  }
});

