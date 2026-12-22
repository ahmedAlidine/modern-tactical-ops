import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  WEAPON_GRIP_PROGRAMS,
  WeaponGripProgramKey,
  computeOffsetsForGripProgram,
  createWeaponGripOffsetStore,
  getWeaponGripProgram,
  getWeaponGripProgramForLoadout,
  resolveWeaponGripProgramKey,
} from './weaponGripPrograms';
import {
  SCAR_BUTT_LOCAL_ON_LOCK,
  SCAR_MUZZLE_LOCAL_ON_LOCK,
  createLowPolyProceduralAnimator,
} from './lowPolyProceduralAnim';
import {
  HAND_GRIP_SOCKET_PER_WEAPON_STORAGE_KEY,
  HAND_GRIP_SOCKET_STORAGE_KEY,
} from './handGripSocket';
import { createSoldierFullBodyModel } from './soldierModel';
import { WeaponId } from '../types/controls';

const ALL_WEAPON_IDS: WeaponId[] = [
  'm1garand',
  'ak47',
  'scarl',
  'an94',
  'g36',
  'groza',
  'm14',
  'thompson',
  'mini_uzi',
  'mg42',
  'kar98k',
  'awp',
  'm24',
  'kar98_bolt',
  'm1014',
  'm1873',
  'm9',
  'bazooka',
  'at4',
  'jokr',
];

const ALL_PROGRAM_KEYS: WeaponGripProgramKey[] = [...ALL_WEAPON_IDS, 'scifi_tool'];

function buildSyntheticRig() {
  const world = new THREE.Group();
  const root = new THREE.Group();
  world.add(root);
  const mk = (name: string, x: number, y: number, z: number) => {
    const b = new THREE.Bone();
    b.name = name;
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
  const rThumb1 = mk('DEF-thumb01R_287', 0.068, 1.235, -0.378);
  const rThumb2 = mk('DEF-thumb02R_288', 0.065, 1.242, -0.402);
  mk('DEF-thumb03R_289', 0.062, 1.248, -0.422);
  mk('DEF-shoulderL_170', -0.042, 1.503, -0.067);
  mk('DEF-armL_171', -0.171, 1.467, -0.048);
  mk('DEF-lowerarmL_172', -0.198, 1.203, 0.036);
  mk('DEF-handL_173', -0.267, 1.126, -0.191);
  mk('DEF-finger01L_174', -0.28, 1.12, -0.2);
  const lThumb1 = mk('DEF-thumb01L_175', -0.258, 1.132, -0.205);
  const lThumb2 = mk('DEF-thumb02L_176', -0.255, 1.14, -0.23);
  mk('DEF-thumb03L_177', -0.252, 1.147, -0.252);
  const lock = mk('mch-scar-lock_319', 0.078, 1.157, -0.33);
  const localBarrel = SCAR_MUZZLE_LOCAL_ON_LOCK.clone().sub(SCAR_BUTT_LOCAL_ON_LOCK).normalize();
  const targetCrossChest = new THREE.Vector3(-0.938, -0.29, 0.191).normalize();
  lock.quaternion.setFromUnitVectors(localBarrel, targetCrossChest);
  world.updateMatrixWorld(true);
  return { root, rThumb1, rThumb2, lThumb1, lThumb2 };
}

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

function ensureStubDocumentCanvas(): void {
  const g = globalThis as unknown as {
    document?: { createElement: (tag: string) => unknown };
  };
  if (g.document && typeof g.document.createElement === 'function') return;
  const noop = () => undefined;
  const fakeCtx = {
    fillStyle: '#000000',
    strokeStyle: '#000000',
    lineWidth: 1,
    globalAlpha: 1,
    fillRect: noop,
    clearRect: noop,
    beginPath: noop,
    moveTo: noop,
    lineTo: noop,
    closePath: noop,
    stroke: noop,
    fill: noop,
    arc: noop,
    drawImage: noop,
    createImageData: (w: number, h: number) => ({
      width: w,
      height: h,
      data: new Uint8ClampedArray(w * h * 4),
    }),
    getImageData: (_x: number, _y: number, w: number, h: number) => ({
      width: w,
      height: h,
      data: new Uint8ClampedArray(w * h * 4),
    }),
    putImageData: noop,
  };
  g.document = {
    createElement: () => ({
      width: 256,
      height: 256,
      getContext: () => fakeCtx,
    }),
  };
}

test('WEAPON_GRIP_PROGRAMS defines deeply frozen isolated records for all 20 weapons and scifi_tool', () => {
  assert.equal(Object.keys(WEAPON_GRIP_PROGRAMS).length, ALL_PROGRAM_KEYS.length);
  assert.equal(Object.isFrozen(WEAPON_GRIP_PROGRAMS), true);

  const seenPalmRefs = new Set<object>();
  const seenRightGripRefs = new Set<object>();
  const seenLeftGripRefs = new Set<object>();
  const seenPoleRRefs = new Set<object>();
  const seenPoleLRefs = new Set<object>();

  for (const key of ALL_PROGRAM_KEYS) {
    const p = WEAPON_GRIP_PROGRAMS[key];
    assert.ok(p, `Missing program for ${key}`);
    assert.equal(p.key, key);
    assert.equal(Object.isFrozen(p), true, `${key} program must be frozen`);
    assert.equal(Object.isFrozen(p.palmSeat), true);
    assert.equal(Object.isFrozen(p.defaultRightGrip), true);
    assert.equal(Object.isFrozen(p.defaultLeftGrip), true);
    assert.equal(Object.isFrozen(p.elbowPoleR), true);
    assert.equal(Object.isFrozen(p.elbowPoleL), true);
    assert.equal(Object.isFrozen(p.buttOffset), true);
    assert.equal(Object.isFrozen(p.lowReadyAngle), true);

    assert.equal(seenPalmRefs.has(p.palmSeat), false, `${key} shares palmSeat object`);
    assert.equal(
      seenRightGripRefs.has(p.defaultRightGrip),
      false,
      `${key} shares defaultRightGrip object`
    );
    assert.equal(
      seenLeftGripRefs.has(p.defaultLeftGrip),
      false,
      `${key} shares defaultLeftGrip object`
    );
    assert.equal(seenPoleRRefs.has(p.elbowPoleR), false, `${key} shares elbowPoleR object`);
    assert.equal(seenPoleLRefs.has(p.elbowPoleL), false, `${key} shares elbowPoleL object`);

    seenPalmRefs.add(p.palmSeat);
    seenRightGripRefs.add(p.defaultRightGrip);
    seenLeftGripRefs.add(p.defaultLeftGrip);
    seenPoleRRefs.add(p.elbowPoleR);
    seenPoleLRefs.add(p.elbowPoleL);
  }

  assert.equal(resolveWeaponGripProgramKey('ak47', false), 'ak47');
  assert.equal(resolveWeaponGripProgramKey('ak47', true), 'scifi_tool');
  assert.equal(getWeaponGripProgramForLoadout('jokr', true).key, 'scifi_tool');
  assert.equal(getWeaponGripProgram('at4').key, 'at4');
});

test('ak47, jokr, at4, and bazooka have dedicated mount channels and distinct grip geometry', () => {
  assert.equal(WEAPON_GRIP_PROGRAMS.ak47.mountChannel, 'right_hand_socket');
  assert.equal(WEAPON_GRIP_PROGRAMS.jokr.mountChannel, 'shoulder_jokr');
  assert.equal(WEAPON_GRIP_PROGRAMS.at4.mountChannel, 'shoulder_at4');
  assert.equal(WEAPON_GRIP_PROGRAMS.bazooka.mountChannel, 'shoulder_bazooka');

  assert.equal(WEAPON_GRIP_PROGRAMS.ak47.shoulderMount, null);
  assert.ok(WEAPON_GRIP_PROGRAMS.jokr.shoulderMount);
  assert.ok(WEAPON_GRIP_PROGRAMS.at4.shoulderMount);
  assert.ok(WEAPON_GRIP_PROGRAMS.bazooka.shoulderMount);

  const origins = new Set([
    JSON.stringify(WEAPON_GRIP_PROGRAMS.jokr.shoulderMount!.origin),
    JSON.stringify(WEAPON_GRIP_PROGRAMS.at4.shoulderMount!.origin),
    JSON.stringify(WEAPON_GRIP_PROGRAMS.bazooka.shoulderMount!.origin),
  ]);
  assert.equal(origins.size, 3, 'Each launcher must own a distinct shoulderMount origin');

  // Only AK-47 specifies custom thumb-wrap vectors (AT4 uses default finger-preset curl with thumbsUpInMount false)
  for (const key of ALL_PROGRAM_KEYS) {
    const p = WEAPON_GRIP_PROGRAMS[key];
    if (key === 'ak47') {
      assert.ok(p.rightThumbWrap && p.leftThumbWrap, 'AK-47 should keep its custom thumb wrap');
    } else if (key === 'at4') {
      assert.equal(p.rightThumbWrap, null, 'AT4 must use default finger-preset thumb curl (no custom wrap)');
      assert.equal(p.leftThumbWrap, null, 'AT4 must use default finger-preset thumb curl (no custom wrap)');
      assert.equal(p.shoulderMount?.thumbsUpInMount, false, 'AT4 must not raise thumbs upward');
    } else {
      assert.equal(p.rightThumbWrap, null, `${key} must not inherit custom rightThumbWrap`);
      assert.equal(p.leftThumbWrap, null, `${key} must not inherit custom leftThumbWrap`);
    }
  }
});

test('createWeaponGripOffsetStore isolates per-weapon offsets and resets omitted values to weapon defaults', () => {
  const store = createWeaponGripOffsetStore();
  const outR = new THREE.Vector3();
  const outL = new THREE.Vector3();

  store.setOffsets(
    'ak47',
    new THREE.Vector3(0.01, 0.02, -0.03),
    new THREE.Vector3(-0.08, 0.09, -0.31)
  );
  // Switch to m1garand with omitted left grip — must reset to m1garand default, NOT ak47's (-0.08, 0.09, -0.31)
  store.setOffsets('m1garand', new THREE.Vector3(0.005, 0, -0.01), null);

  store.getOffsets('m1garand', outR, outL);
  assert.deepEqual(
    { x: outL.x, y: outL.y, z: outL.z },
    WEAPON_GRIP_PROGRAMS.m1garand.defaultLeftGrip
  );

  // AK-47 slot remains untouched
  store.getOffsets('ak47', outR, outL);
  assert.ok(Math.abs(outR.x - 0.01) < 1e-6);
  assert.ok(Math.abs(outL.z - -0.31) < 1e-6);

  // Resetting one weapon does not clear another
  store.resetKey('ak47');
  store.getOffsets('ak47', outR, outL);
  assert.deepEqual(
    { x: outL.x, y: outL.y, z: outL.z },
    WEAPON_GRIP_PROGRAMS.ak47.defaultLeftGrip
  );
  store.getOffsets('m1garand', outR, outL);
  assert.ok(Math.abs(outR.x - 0.005) < 1e-6);

  // computeOffsetsForGripProgram guarantees zero drift between right grip and palm seat
  const out = {
    palmSeat: new THREE.Vector3(),
    weaponPosInSocket: new THREE.Vector3(),
    ikRightGripLocal: new THREE.Vector3(),
    ikLeftGripLocal: new THREE.Vector3(),
  };
  const customR = new THREE.Vector3(0.02, -0.01, 0.04);
  const customL = new THREE.Vector3(-0.01, 0.03, -0.22);
  for (const key of ['ak47', 'm1garand', 'scarl', 'm9', 'scifi_tool'] as const) {
    const p = WEAPON_GRIP_PROGRAMS[key];
    computeOffsetsForGripProgram(p, customR, customL, out);
    const reconstructedRight = out.weaponPosInSocket.clone().add(customR);
    assert.ok(
      reconstructedRight.distanceTo(out.palmSeat) < 1e-6,
      `${key} right grip must land exactly on palmSeat`
    );
    if (p.overrideLeftWristInWeapon) {
      assert.deepEqual(
        { x: out.ikLeftGripLocal.x, y: out.ikLeftGripLocal.y, z: out.ikLeftGripLocal.z },
        p.overrideLeftWristInWeapon
      );
    } else {
      assert.ok(out.ikLeftGripLocal.distanceTo(customL) < 1e-6);
    }
  }
});

test('lowPolyProceduralAnim uses distinct launcher mount origins per weapon gripProgram', () => {
  const sampleOrigin = (key: 'jokr' | 'at4' | 'bazooka') => {
    const { root } = buildSyntheticRig();
    const anim = createLowPolyProceduralAnimator(root);
    const program = WEAPON_GRIP_PROGRAMS[key];
    anim.update({
      delta: 0.016,
      stridePhase: 0,
      speed: 0,
      isSprinting: false,
      isGrounded: true,
      crouchBlend: 0,
      proneBlend: 0,
      aimPitch: 0,
      weaponMode: 'jokr',
      gripProgram: program,
      jokrRightGripLocal: new THREE.Vector3(
        program.defaultRightGrip.x,
        program.defaultRightGrip.y,
        program.defaultRightGrip.z
      ),
      jokrLeftGripLocal: new THREE.Vector3(
        program.defaultLeftGrip.x,
        program.defaultLeftGrip.y,
        program.defaultLeftGrip.z
      ),
    });
    const posOut = new THREE.Vector3();
    const quatOut = new THREE.Quaternion();
    const ok = anim.getJokrMountTransform?.(posOut, quatOut) ?? false;
    assert.equal(ok, true, `Expected mount transform for ${key}`);
    return posOut;
  };

  const jokrPos = sampleOrigin('jokr');
  const at4Pos = sampleOrigin('at4');
  const bazookaPos = sampleOrigin('bazooka');

  assert.ok(jokrPos.distanceTo(at4Pos) > 0.01, 'jokr and at4 must have distinct mount positions');
  assert.ok(
    jokrPos.distanceTo(bazookaPos) > 0.01,
    'jokr and bazooka must have distinct mount positions'
  );
  assert.ok(
    at4Pos.distanceTo(bazookaPos) > 0.005,
    'at4 and bazooka must have distinct mount positions'
  );
});

test('lowPolyProceduralAnim leaves AT4 thumbs on natural curl (not thumbs-up) while keeping Javelin thumbs-up', () => {
  const sampleLauncherThumbs = (key: 'at4' | 'jokr') => {
    const { root, rThumb1, rThumb2, lThumb1, lThumb2 } = buildSyntheticRig();
    const anim = createLowPolyProceduralAnimator(root);
    const program = WEAPON_GRIP_PROGRAMS[key];
    anim.update({
      delta: 0.016,
      stridePhase: 0,
      speed: 0,
      isSprinting: false,
      isGrounded: true,
      crouchBlend: 0,
      proneBlend: 0,
      aimPitch: 0,
      weaponMode: 'jokr',
      gripProgram: program,
      jokrRightGripLocal: new THREE.Vector3(
        program.defaultRightGrip.x,
        program.defaultRightGrip.y,
        program.defaultRightGrip.z
      ),
      jokrLeftGripLocal: new THREE.Vector3(
        program.defaultLeftGrip.x,
        program.defaultLeftGrip.y,
        program.defaultLeftGrip.z
      ),
    });
    const mPos = new THREE.Vector3();
    const mQuat = new THREE.Quaternion();
    assert.equal(anim.getJokrMountTransform?.(mPos, mQuat), true);
    const invMount = mQuat.clone().invert();
    const rProx = rThumb2
      .getWorldPosition(new THREE.Vector3())
      .sub(rThumb1.getWorldPosition(new THREE.Vector3()))
      .normalize()
      .applyQuaternion(invMount);
    const lProx = lThumb2
      .getWorldPosition(new THREE.Vector3())
      .sub(lThumb1.getWorldPosition(new THREE.Vector3()))
      .normalize()
      .applyQuaternion(invMount);
    return { rProx, lProx };
  };

  const at4 = sampleLauncherThumbs('at4');
  const jokr = sampleLauncherThumbs('jokr');

  // AT4 uses its original natural thumb curl — NOT locked straight up [0, 1, 0] like Javelin
  assert.ok(at4.rProx.y < 0.95, `AT4 right thumb must not be locked thumbs-up, got y=${at4.rProx.y}`);
  assert.ok(at4.lProx.y < 0.95, `AT4 left thumb must not be locked thumbs-up, got y=${at4.lProx.y}`);

  // Javelin stays strictly thumbs-up (+Y) untouched
  assert.ok(jokr.rProx.y > 0.99, `Javelin right thumb must remain pointing straight up (+Y), got y=${jokr.rProx.y}`);
  assert.ok(jokr.lProx.y > 0.99, `Javelin left thumb must remain pointing straight up (+Y), got y=${jokr.lProx.y}`);
});

test('lowPolyProceduralAnim does not bleed AK-47 thumb wrap onto m1garand, scarl, or scifi_tool', () => {
  const sampleThumbDir = (key: 'ak47' | 'm1garand' | 'scarl' | 'scifi_tool') => {
    const { root, rThumb1, rThumb2, lThumb1, lThumb2 } = buildSyntheticRig();
    const anim = createLowPolyProceduralAnimator(root);
    const program = WEAPON_GRIP_PROGRAMS[key];
    anim.update({
      delta: 0.016,
      stridePhase: 0,
      speed: 0,
      isSprinting: false,
      isGrounded: true,
      crouchBlend: 0,
      proneBlend: 0,
      aimPitch: 0,
      isAiming: true,
      weaponMode: 'scar',
      gripProgram: program,
      leftGripShape: program.leftGripShape,
      customRightGripLocal: new THREE.Vector3(
        program.defaultRightGrip.x,
        program.defaultRightGrip.y,
        program.defaultRightGrip.z
      ),
      customLeftGripLocal: new THREE.Vector3(
        program.defaultLeftGrip.x,
        program.defaultLeftGrip.y,
        program.defaultLeftGrip.z
      ),
    });
    const rDir = rThumb2
      .getWorldPosition(new THREE.Vector3())
      .sub(rThumb1.getWorldPosition(new THREE.Vector3()))
      .normalize();
    const lDir = lThumb2
      .getWorldPosition(new THREE.Vector3())
      .sub(lThumb1.getWorldPosition(new THREE.Vector3()))
      .normalize();
    return { rDir, lDir };
  };

  const ak = sampleThumbDir('ak47');
  const m4 = sampleThumbDir('m1garand');
  const scar = sampleThumbDir('scarl');
  const sciFi = sampleThumbDir('scifi_tool');

  assert.ok(
    ak.rDir.angleTo(m4.rDir) > 0.05,
    `m1garand right thumb must differ from AK-47 custom thumb wrap (angle=${ak.rDir.angleTo(m4.rDir)})`
  );
  assert.ok(
    ak.rDir.angleTo(scar.rDir) > 0.05,
    `scarl right thumb must differ from AK-47 custom thumb wrap (angle=${ak.rDir.angleTo(scar.rDir)})`
  );
  assert.ok(
    ak.rDir.angleTo(sciFi.rDir) > 0.05,
    `scifi_tool right thumb must differ from AK-47 custom thumb wrap (angle=${ak.rDir.angleTo(sciFi.rDir)})`
  );
  assert.ok(
    ak.lDir.angleTo(m4.lDir) > 0.05,
    `m1garand left thumb must differ from AK-47 custom thumb wrap (angle=${ak.lDir.angleTo(m4.lDir)})`
  );
});

test('soldierModel keeps per-weapon socket tuning isolated and ignores legacy global storage key', () => {
  ensureStubDocumentCanvas();
  const prevStorage = (globalThis as { localStorage?: Storage }).localStorage;
  const mem = createMemoryStorage();
  mem.setItem(
    HAND_GRIP_SOCKET_STORAGE_KEY,
    JSON.stringify({
      position: { x: 0.25, y: -0.15, z: 0.3 },
      rotationDeg: { x: 45, y: -30, z: 20 },
    })
  );
  (globalThis as { localStorage?: Storage }).localStorage = mem;

  try {
    const soldier = createSoldierFullBodyModel();
    try {
      // Must NOT inherit legacy global tuning onto ak47
      assert.deepEqual(soldier.getHandGripSocketTuning(), {
        position: { x: 0, y: 0, z: 0 },
        rotationDeg: { x: 0, y: 0, z: 0 },
      });

      const dummyWeapon = new THREE.Group();
      soldier.attachWeapon(
        dummyWeapon,
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(0, 0.05, -0.25),
        'ak47'
      );
      soldier.setHandGripSocketTuning(
        {
          position: { x: 0.04, y: -0.02, z: 0.03 },
          rotationDeg: { x: 5, y: -8, z: 3 },
        },
        true
      );

      // Switching weapon via updateWeaponGripOffset must isolate tuning immediately
      soldier.updateWeaponGripOffset(
        new THREE.Vector3(0, -0.04, -0.015),
        new THREE.Vector3(0, -0.038, -0.235),
        'at4'
      );
      assert.equal(soldier.getHandGripSocketTuningKey(), 'at4');
      assert.deepEqual(soldier.getHandGripSocketTuning(), {
        position: { x: 0, y: 0, z: 0 },
        rotationDeg: { x: 0, y: 0, z: 0 },
      });

      // Returning to ak47 restores ak47's own tuning untouched
      soldier.updateWeaponGripOffset(
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(0, 0.05, -0.25),
        'ak47'
      );
      assert.equal(soldier.getHandGripSocketTuningKey(), 'ak47');
      assert.deepEqual(soldier.getHandGripSocketTuning(), {
        position: { x: 0.04, y: -0.02, z: 0.03 },
        rotationDeg: { x: 5, y: -8, z: 3 },
      });

      // Must persist strictly to per-weapon key, not overwrite legacy global key
      const persisted = JSON.parse(
        mem.getItem(HAND_GRIP_SOCKET_PER_WEAPON_STORAGE_KEY) || '{}'
      );
      assert.ok(persisted.ak47, 'ak47 tuning must be persisted in per-weapon store');
      assert.equal(persisted.at4, undefined, 'at4 must not receive ak47 tuning');
    } finally {
      soldier.dispose();
    }
  } finally {
    (globalThis as { localStorage?: Storage }).localStorage = prevStorage;
  }
});
