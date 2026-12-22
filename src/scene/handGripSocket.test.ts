import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import {
  DEFAULT_HAND_GRIP_SOCKET_TUNING,
  HAND_GRIP_SOCKET_NAME,
  HAND_GRIP_SOCKET_PER_WEAPON_STORAGE_KEY,
  clampHandGripSocketTuning,
  createHandGripSocketRig,
  formatWeaponCalibrationCode,
  isDefaultHandGripSocketTuning,
  loadPerWeaponHandGripSocketTuning,
  parseWeaponCalibrationCode,
  resolveWeaponHandGripTuning,
  savePerWeaponHandGripSocketTuning,
} from './handGripSocket';

test('handGripSocket attaches to RightHand and aligns local +Z to World Forward and +Y to World Up despite tilted bone', () => {
  const soldierRoot = new THREE.Group();
  soldierRoot.rotation.set(0, Math.PI * 0.35, 0); // Facing rotated direction in world space

  const arm = new THREE.Bone();
  arm.position.set(0.25, 1.35, 0);
  arm.rotation.set(0.7, -0.4, 0.9);
  soldierRoot.add(arm);

  const rightHand = new THREE.Bone();
  rightHand.name = 'DEF-hand.R';
  rightHand.position.set(0.18, -0.25, -0.2);
  // Heavily tilted & twisted bone axis (simulating uploaded GLB/FBX soldier)
  rightHand.rotation.set(-1.15, 0.82, 0.64);
  arm.add(rightHand);

  const rig = createHandGripSocketRig(rightHand, soldierRoot, {
    soldierLocalForward: new THREE.Vector3(0, 0, -1),
  });

  try {
    assert.equal(rig.handGripSocket.name, HAND_GRIP_SOCKET_NAME);
    assert.equal(rig.handGripSocket.parent, rightHand);

    soldierRoot.updateMatrixWorld(true);
    const soldierForward = new THREE.Vector3(0, 0, -1)
      .applyQuaternion(soldierRoot.getWorldQuaternion(new THREE.Quaternion()))
      .normalize();

    const socketWorldQuat = rig.handGripSocket.getWorldQuaternion(new THREE.Quaternion());
    const socketForwardZ = new THREE.Vector3(0, 0, 1).applyQuaternion(socketWorldQuat);
    const socketUpY = new THREE.Vector3(0, 1, 0).applyQuaternion(socketWorldQuat);

    assert.ok(
      socketForwardZ.dot(soldierForward) > 0.9999,
      `Expected handGripSocket +Z (${socketForwardZ.toArray()}) to match World Forward (${soldierForward.toArray()})`
    );
    assert.ok(
      socketUpY.dot(new THREE.Vector3(0, 1, 0)) > 0.9999,
      `Expected handGripSocket +Y (${socketUpY.toArray()}) to match World Up (0,1,0)`
    );
  } finally {
    rig.dispose();
  }
});

test('handGripSocket compensates scaled parent bone (0.01x Mixamo/Blender) and flips -Z weapons to point along +Z forward', () => {
  const soldierRoot = new THREE.Group();
  const scaledBone = new THREE.Bone();
  scaledBone.name = 'mixamorigRightHand';
  scaledBone.scale.setScalar(0.01);
  scaledBone.rotation.set(0.5, 1.1, -0.3);
  soldierRoot.add(scaledBone);

  const rig = createHandGripSocketRig(scaledBone, soldierRoot);
  try {
    const weapon = new THREE.Group();
    const barrel = new THREE.Mesh(
      new THREE.BoxGeometry(0.05, 0.05, 0.8),
      new THREE.MeshBasicMaterial()
    );
    barrel.position.set(0, 0, -0.4); // authored along -Z
    weapon.add(barrel);

    rig.attachWeapon(weapon, { flipNegativeZForward: true });
    soldierRoot.updateMatrixWorld(true);

    const barrelBox = new THREE.Box3().setFromObject(barrel);
    const size = barrelBox.getSize(new THREE.Vector3());
    assert.ok(Math.abs(size.z - 0.8) < 1e-3, `Expected preserved 0.8m barrel length, got ${size.z}`);
    assert.ok(barrelBox.getCenter(new THREE.Vector3()).z < -0.3, 'Barrel must still point forward downrange');
  } finally {
    rig.dispose();
  }
});

test('handGripSocket tuning applies uniformly to every weapon inside socket and clamps safely', () => {
  const soldierRoot = new THREE.Group();
  const rightHand = new THREE.Bone();
  rightHand.name = 'RightHand';
  rightHand.rotation.set(0.6, -0.7, 0.4);
  soldierRoot.add(rightHand);

  const rig = createHandGripSocketRig(rightHand, soldierRoot, {
    initialTuning: DEFAULT_HAND_GRIP_SOCKET_TUNING,
  });

  try {
    const w1 = new THREE.Group();
    const w2 = new THREE.Group();
    rig.attachWeapon(w1);
    rig.attachWeapon(w2);

    const posBefore = w1.getWorldPosition(new THREE.Vector3());
    rig.applyTuning({
      position: { x: 0.05, y: 0.1, z: 0.15 },
      rotationDeg: { x: 10, y: -15, z: 5 },
    });
    soldierRoot.updateMatrixWorld(true);

    const posAfter1 = w1.getWorldPosition(new THREE.Vector3());
    const posAfter2 = w2.getWorldPosition(new THREE.Vector3());
    const delta = posAfter1.clone().sub(posBefore);

    // Right-handed socket basis (+Z = World Forward (0,0,-1), +Y = World Up (0,1,0)) => +X = (-1,0,0)
    assert.ok(Math.abs(delta.x - -0.05) < 1e-3, `Expected +0.05 socket-X (-0.05 world-X) shift, got ${delta.x}`);
    assert.ok(Math.abs(delta.y - 0.1) < 1e-3, `Expected +0.10 Y shift, got ${delta.y}`);
    assert.ok(Math.abs(delta.z - -0.15) < 1e-3, `Expected +0.15 socket-Z (-0.15 world-Z forward) shift, got ${delta.z}`);
    assert.ok(posAfter1.distanceTo(posAfter2) < 1e-5, 'Both weapons must move identically inside handGripSocket');

    const clamped = clampHandGripSocketTuning({
      position: { x: 99, y: -99, z: NaN },
      rotationDeg: { x: 500, y: -500, z: Infinity },
    });
    assert.deepEqual(clamped.position, { x: 0.5, y: -0.5, z: 0 });
    assert.deepEqual(clamped.rotationDeg, { x: 180, y: -180, z: 0 });
  } finally {
    rig.dispose();
  }
});

test('alignToWeaponWorldQuat keeps barrel locked onto aim axis as RightHand rotates from idle to ADS', () => {
  const soldierRoot = new THREE.Group();
  const rightHand = new THREE.Group();
  rightHand.name = 'RightHand';
  rightHand.rotation.set(0.35, -0.82, 0.25); // Idle tilted pose
  soldierRoot.add(rightHand);

  const rig = createHandGripSocketRig(rightHand, soldierRoot);
  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, 0, -0.555); // -Z forward weapon
  rig.attachWeapon(muzzle, { flipNegativeZForward: true });

  try {
    // Rotate RightHand dramatically (simulating ADS transition)
    rightHand.rotation.set(-0.92, 0.64, -0.48);
    // Live weapon aim quaternion pointing strictly straight forward (-Z world)
    const adsWeaponWorldQuat = new THREE.Quaternion();
    rig.alignToWeaponWorldQuat(adsWeaponWorldQuat, { weaponIsNegativeZForward: true });
    soldierRoot.updateMatrixWorld(true);

    const socketWorldQ = rig.handGripSocket.getWorldQuaternion(new THREE.Quaternion());
    const socketForwardZ = new THREE.Vector3(0, 0, 1).applyQuaternion(socketWorldQ);
    assert.ok(
      socketForwardZ.distanceTo(new THREE.Vector3(0, 0, -1)) < 1e-4,
      `Expected live handGripSocket +Z to point straight forward (0,0,-1), got ${socketForwardZ.toArray()}`
    );

    const muzzlePos = muzzle.getWorldPosition(new THREE.Vector3());
    assert.ok(muzzlePos.z < -0.55, `Expected muzzle pointing forward downrange, got z=${muzzlePos.z}`);
    assert.ok(Math.abs(muzzlePos.x) < 1e-4, `Expected muzzle centered on x=0, got x=${muzzlePos.x}`);
  } finally {
    rig.dispose();
  }
});

test('per-weapon handGripSocket tuning stays isolated across weapons and round-trips through storage', () => {
  const store = new Map<string, string>();
  const origDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, val: string) => {
        store.set(key, val);
      },
      removeItem: (key: string) => {
        store.delete(key);
      },
    },
  });

  try {
    const map = {
      ak47: {
        position: { x: 0.03, y: -0.02, z: 0.04 },
        rotationDeg: { x: 6, y: -4, z: 2 },
      },
      m9: {
        position: { x: -0.02, y: 0.01, z: -0.03 },
        rotationDeg: { x: -8, y: 12, z: 0 },
      },
      scifi_tool: {
        position: { x: 0.01, y: 0.05, z: 0 },
        rotationDeg: { x: 0, y: 0, z: 10 },
      },
      bazooka: DEFAULT_HAND_GRIP_SOCKET_TUNING,
    };

    savePerWeaponHandGripSocketTuning(map);
    const raw = store.get(HAND_GRIP_SOCKET_PER_WEAPON_STORAGE_KEY);
    assert.ok(raw, 'Expected v2 per-weapon tuning map to be saved in storage');
    const parsed = JSON.parse(raw!) as Record<string, unknown>;
    assert.ok(!('bazooka' in parsed), 'Zero-default entries should be omitted on save');

    const loaded = loadPerWeaponHandGripSocketTuning();
    const ak = resolveWeaponHandGripTuning(loaded, 'ak47');
    const m9 = resolveWeaponHandGripTuning(loaded, 'm9');
    const scifi = resolveWeaponHandGripTuning(loaded, 'scifi_tool');
    const untouched = resolveWeaponHandGripTuning(loaded, 'thompson');

    assert.deepEqual(ak.position, { x: 0.03, y: -0.02, z: 0.04 });
    assert.deepEqual(m9.rotationDeg, { x: -8, y: 12, z: 0 });
    assert.deepEqual(scifi.rotationDeg, { x: 0, y: 0, z: 10 });
    assert.deepEqual(untouched, DEFAULT_HAND_GRIP_SOCKET_TUNING);

    // Returned clones must not mutate the underlying map
    ak.position.x = 0.4;
    assert.equal(resolveWeaponHandGripTuning(loaded, 'ak47').position.x, 0.03);
  } finally {
    if (origDescriptor) {
      Object.defineProperty(globalThis, 'localStorage', origDescriptor);
    } else {
      delete (globalThis as { localStorage?: unknown }).localStorage;
    }
  }
});

test('per-hand Z offsets clamp safely, omit at zero, and calibration code round-trips cleanly', () => {
  const zeroClamped = clampHandGripSocketTuning({
    position: { x: 0, y: 0, z: 0 },
    rotationDeg: { x: 0, y: 0, z: 0 },
    rightHandZ: 0,
    leftHandZ: 0,
  });
  assert.equal('rightHandZ' in zeroClamped, false);
  assert.equal('leftHandZ' in zeroClamped, false);
  assert.equal(isDefaultHandGripSocketTuning(zeroClamped), true);

  const clamped = clampHandGripSocketTuning({
    position: { x: 0.02, y: 0.03, z: -0.05 },
    rotationDeg: { x: 4, y: -2, z: 0 },
    rightHandZ: -9,
    leftHandZ: 0.0456,
  });
  assert.equal(clamped.rightHandZ, -0.35);
  assert.equal(clamped.leftHandZ, 0.046);
  assert.equal(isDefaultHandGripSocketTuning(clamped), false);

  const code = formatWeaponCalibrationCode('jokr', clamped);
  const parsed = parseWeaponCalibrationCode(code);
  assert.ok(parsed);
  assert.equal(parsed!.weaponKey, 'jokr');
  assert.deepEqual(parsed!.tuning, clamped);

  assert.equal(parseWeaponCalibrationCode('not-json'), null);
  assert.equal(parseWeaponCalibrationCode('{}'), null);
});

