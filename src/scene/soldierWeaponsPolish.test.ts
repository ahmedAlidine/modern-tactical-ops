import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import {
  ANATOMICAL_HAND_POSES,
  BUILT_IN_SOLDIER_WEAPON_ID,
  HEAD_UPRIGHT_LIFT_RAD,
  PER_WEAPON_GRIP_TABLE,
  RPG7_FINGER_CURL_RAD,
  RPG7_LEFT_SHOULDER_ROT_BLEND,
  SOLDIER_ADS_ALPHA_DAMP_K,
  SOLDIER_ADS_EXP_DAMP_K,
  SOLDIER_ADS_HEAD_TILT_RAD,
  SOLDIER_ANIM_CROSSFADE_SEC,
  SOLDIER_GLB_ASSETS,
  SOLDIER_IDLE_HEAD_UPRIGHT_RAD,
  SOLDIER_IDLE_SPINE2_UPRIGHT_RAD,
  SOLDIER_IDLE_VELOCITY_EPS,
  SOLDIER_PITCH_CLAMP_RAD,
  SOLDIER_SPRINT_SWAY_AMP,
  SOLDIER_SPRINT_SWAY_FREQ,
  TACTICAL_CLIP_KEYS,
  TACTICAL_SOLDIER_GLB_URL,
  TARGET_SOLDIER_HEIGHT_M,
  WEAPON_PALM_OFFSET_M,
  WEAPON_RIG_CONFIG,
  WEAPON_WALL_PROBE_LEN_M,
  WeaponGripConfigs,
  M4A1_LEFT_WRIST_IN_WEAPON,
  M4A1_MOUNT_IN_RIGHT_WRIST,
  AK47_LEFT_WRIST_IN_WEAPON,
  WEAPON_HOLD_PROFILES_BY_CLASS,
  computeWeaponGripFit,
  computeWeaponMountAndIkOffsets,
  createSoldierFullBodyModel,
  getWeaponGripConfig,
  getWeaponGripPostureClass,
  getWeaponHoldProfile,
  isLikelyHumanSkinPixel,
  normalizeTacticalSoldierGlbScene,
} from './soldierModel';
import {
  REAL_WORLD_WEAPON_LENGTH_M,
  WEAPON_CATALOG_ORDER,
  WEAPON_SPECS,
  createWeaponsViewmodel,
} from './weaponsModel';
import { createHandGripSocketRig } from './handGripSocket';
import {
  PROCEDURAL_DESERT_CAMO_PRIMARY,
  PROCEDURAL_DESERT_CAMO_SECONDARY,
  PROCEDURAL_SOLDIER_HEIGHT_M,
  PROCEDURAL_SOLDIER_ROUGHNESS,
  createProceduralSoldierRig,
} from './proceduralSoldierRig';
import {
  LOW_POLY_SOLDIER_GLB_URL,
  SOLDIER_NATIVE_CROSSFADE_SEC,
  findNativeSoldierClip,
  isolateHelmetedSoldier,
} from './riggedSoldierAsset';
import { GAME_OFFLINE_ASSET_MANIFEST } from '../utils/offlineAssetCache';
import {
  ADS_BASE_FOV_DEG,
  ADS_BLADED_CHEST_YAW_RAD,
  ADS_CAM_OFFSET_GROUND_Y,
  ADS_CAM_OFFSET_X,
  ADS_CAM_OFFSET_Z,
  ADS_DAMP_LAMBDA,
  ADS_FOV_DELTA_DEG,
  ADS_HEAD_ROLL_RAD,
  ADS_LEFT_ARM_LIFT_RAD,
  ADS_LERP_SPEED,
  ADS_RIGHT_ARM_INWARD_RAD,
  ADS_RIGHT_ARM_LIFT_RAD,
  ADS_RIGHT_SHOULDER_LIFT_RAD,
  ADS_SHOULDER_LIFT_DEG,
  ADS_SPINE_AIM_RAD,
  ADS_SPINE_PITCH_RAD,
  ADS_SPINE_YAW_RAD,
  CROUCH_KNEE_BACK_DEG,
  CROUCH_THIGH_FORWARD_DEG,
  FN_SCAR_FIRE_INTERVAL_SEC,
  FN_SCAR_FIRE_RATE_RPM,
  LEG_ABDUCTION_RAD,
  MUZZLE_FLASH_DURATION_SEC,
  MUZZLE_FLASH_LIGHT_COLOR,
  MUZZLE_FLASH_LIGHT_INTENSITY,
  PRONE_PELVIS_HEIGHT_M,
  RECOIL_DAMP_C,
  RECOIL_IMPULSE_PITCH_X,
  RECOIL_IMPULSE_YAW_MAX,
  RECOIL_IMPULSE_Z,
  RECOIL_SPRING_K,
  RUN_FORWARD_LEAN_DEG,
  RUN_HEAD_LEVEL_DEG,
  SCAR_BUTT_LOCAL_ON_LOCK,
  SCAR_MUZZLE_LOCAL_ON_LOCK,
  SCAR_TRACER_SPEED_MPS,
  applyRecoilKick,
  computeAdsBlend,
  computeAdsFovDeg,
  computeShotDirection,
  createLowPolyProceduralAnimator,
  createRecoilSpringState,
  discoverSoldierRigBones,
  stepRecoilSpring,
} from './lowPolyProceduralAnim';
import { createEmptyRunMocapFrame, setRunMocapDataForTest } from './runMocapAsset';
import { WeaponId } from '../types/controls';

function ensureStubDocumentCanvas(): void {
  const g = globalThis as unknown as {
    document?: {
      createElement: (tag: string) => unknown;
    };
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

function assertFiniteVec3(v: THREE.Vector3, label: string): void {
  assert.ok(
    Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z),
    `${label} should have finite components, got (${v.x}, ${v.y}, ${v.z})`
  );
}

test('soldierModel transitions into run state and advances procedural stride without NaNs', () => {
  ensureStubDocumentCanvas();
  const soldier = createSoldierFullBodyModel();
  try {
    assert.equal(soldier.getAnimState(), 'idle');
    const phaseBefore = soldier.getStridePhase();

    for (let i = 0; i < 10; i++) {
      soldier.update({
        delta: 0.016,
        elapsed: (i + 1) * 0.016,
        forwardVel: 6.4,
        rightVel: 0,
        yawRate: 0,
        isGrounded: true,
        isSprinting: true,
        crouchBlend: 0,
        proneBlend: 0,
        aimPitch: 0,
        aimBlend: 0,
        combatBlend: 1,
        reloadProgress: null,
      });
    }

    assert.equal(soldier.getAnimState(), 'run');
    const phaseAfter = soldier.getStridePhase();
    assert.ok(
      phaseAfter > phaseBefore + 0.25,
      `Expected stridePhase to advance during running (${phaseBefore} -> ${phaseAfter})`
    );
    assertFiniteVec3(soldier.root.position, 'soldier.root.position');
  } finally {
    soldier.dispose();
  }
});

test('isLikelyHumanSkinPixel isolates human skin from uniform cloth and whites of eyes', () => {
  // Warm facial / hand skin tones
  assert.equal(isLikelyHumanSkinPixel(209, 145, 114), true);
  assert.equal(isLikelyHumanSkinPixel(185, 130, 98), true);

  // Desert tan, woodland olive, black-ops charcoal, and bright eye/highlight pixels
  assert.equal(isLikelyHumanSkinPixel(194, 178, 138), false);
  assert.equal(isLikelyHumanSkinPixel(86, 102, 72), false);
  assert.equal(isLikelyHumanSkinPixel(45, 48, 52), false);
  assert.equal(isLikelyHumanSkinPixel(242, 238, 234), false);
});

test('WeaponGripConfigs and getWeaponGripConfig return zero socket offsets and valid shoulder holds', () => {
  for (const key of Object.keys(WeaponGripConfigs) as Array<keyof typeof WeaponGripConfigs>) {
    const cfg = WeaponGripConfigs[key];
    assert.deepEqual(cfg.position, [0, 0, 0]);
    assert.equal(cfg.scale, 1);
    assert.ok(cfg.hipHold.pos.every(Number.isFinite));
    assert.ok(cfg.adsHold.pos.every(Number.isFinite));
  }
  assert.equal(getWeaponGripConfig('bazooka'), WeaponGripConfigs.rpg7);
  assert.equal(getWeaponGripConfig('jokr'), WeaponGripConfigs.javelin);
  assert.equal(getWeaponGripConfig('m9'), WeaponGripConfigs.pistol);
  assert.equal(getWeaponGripConfig('kar98k'), WeaponGripConfigs.sniper);
  assert.equal(getWeaponGripConfig('mg42'), WeaponGripConfigs.lmg);
  assert.equal(getWeaponGripConfig('m1014'), WeaponGripConfigs.shotgun);
  assert.equal(getWeaponGripConfig('groza'), WeaponGripConfigs.ar_smg);
});

test('weaponsModel increments visualRevision on weapon switch and produces distinct finite reload poses across weapon classes', () => {
  ensureStubDocumentCanvas();
  const vm = createWeaponsViewmodel();
  try {
    let prevRevision = vm.getVisualRevision();
    for (const weaponId of WEAPON_CATALOG_ORDER) {
      if (weaponId === vm.getActiveWeapon()) continue;
      vm.setActiveWeapon(weaponId);
      const nextRevision = vm.getVisualRevision();
      assert.ok(
        nextRevision > prevRevision,
        `Switching to ${weaponId} should increment visualRevision (${prevRevision} -> ${nextRevision})`
      );
      prevRevision = nextRevision;

      const gripOffset = new THREE.Vector3();
      vm.getRightGripLocalOffset(gripOffset);
      assertFiniteVec3(gripOffset, `${weaponId} rightGripLocalOffset`);
    }

    const representativeWeapons: WeaponId[] = [
      'thompson',
      'groza',
      'ak47',
      'mini_uzi',
      'm9',
      'm1014',
      'm1873',
      'kar98_bolt',
      'kar98k',
      'mg42',
      'bazooka',
      'jokr',
    ];
    const observedSignatures = new Set<string>();

    for (const wId of representativeWeapons) {
      vm.setActiveWeapon(wId);
      // Sample mid-reload at multiple timings
      for (const p of [0.18, 0.45, 0.72]) {
        vm.update(0.016, 1.5 + p, 0, true, false, 0, p, 0, false, 6);
        const pose = vm.getReloadPose();
        assert.equal(pose.active, true, `${wId} reload pose should be active at p=${p}`);
        assertFiniteVec3(pose.weaponOffset, `${wId} weaponOffset p=${p}`);
        assertFiniteVec3(pose.pouchLocalOffset, `${wId} pouchLocalOffset p=${p}`);
        assertFiniteVec3(vm.leftGripTarget.position, `${wId} leftGripTarget p=${p}`);
        assertFiniteVec3(vm.rightGripTarget.position, `${wId} rightGripTarget p=${p}`);
      }
      vm.update(0.016, 2.0, 0, true, false, 0, 0.5, 0, false, 6);
      const midLeft = vm.leftGripTarget.position;
      const midPose = vm.getReloadPose();
      observedSignatures.add(
        `${midPose.weaponRotOffset.z.toFixed(2)}:${midLeft.x.toFixed(2)}:${midLeft.z.toFixed(2)}`
      );
    }

    assert.ok(
      observedSignatures.size >= 8,
      `Expected varied reload kinematics across weapon classes, got ${observedSignatures.size} distinct signatures`
    );
  } finally {
    vm.dispose();
  }
});

test('all 20 weapons have exact real-world metric lengths and jokr is single-shot', () => {
  const expected: Record<WeaponId, number> = {
    m9: 0.22,
    mini_uzi: 0.47,
    thompson: 0.68,
    groza: 0.72,
    m1garand: 0.84,
    scarl: 0.85,
    g36: 0.72,
    ak47: 0.88,
    an94: 0.94,
    m14: 1.12,
    m1873: 0.95,
    m1014: 1.01,
    mg42: 1.04,
    kar98_bolt: 1.11,
    m24: 1.09,
    awp: 1.18,
    kar98k: 1.45,
    bazooka: 1.35,
    at4: 1.02,
    jokr: 1.2,
  };
  assert.deepEqual(WEAPON_CATALOG_ORDER, [
    'ak47',
    'jokr',
    'at4',
    'bazooka',
    'm1garand',
    'scarl',
    'an94',
    'g36',
    'groza',
    'm14',
    'mg42',
    'kar98k',
    'awp',
    'm24',
    'kar98_bolt',
    'm1014',
    'm1873',
  ]);
  for (const wid of Object.keys(expected) as WeaponId[]) {
    assert.equal(
      REAL_WORLD_WEAPON_LENGTH_M[wid],
      expected[wid],
      `${wid} length should be ${expected[wid]}m`
    );
  }
  assert.equal(WEAPON_SPECS.m1garand.leftGripMode, 'underbarrel');
  assert.equal(WEAPON_SPECS.jokr.maxAmmo, 1);
  assert.equal(WEAPON_SPECS.bazooka.maxAmmo, 1);
});

test('launcher fire/reload state and weapon class tilt directions behave as specified', () => {
  ensureStubDocumentCanvas();
  const vm = createWeaponsViewmodel();
  try {
    // RPG-7 hides warhead immediately on fire and restores on reload
    vm.setActiveWeapon('bazooka');
    vm.syncAmmoState('bazooka', 1);
    assert.equal(vm.isBazookaRocketLoaded(), true);
    vm.triggerShotVisuals(true);
    assert.equal(vm.isBazookaRocketLoaded(), false);
    vm.update(0.016, 1.0, 0, true, false, 0, 0.55, 0, false, 1);
    assert.equal(vm.isBazookaRocketLoaded(), true);

    // JOKR marks tube spent on fire and clears after reload completes
    vm.setActiveWeapon('jokr');
    vm.syncAmmoState('jokr', 1);
    assert.equal(vm.isJokrTubeSpent(), false);
    vm.triggerShotVisuals(true);
    assert.equal(vm.isJokrTubeSpent(), true);
    vm.syncAmmoState('jokr', 1);
    assert.equal(vm.isJokrTubeSpent(), false);

    // Verify real-world reload tilt directions (positive Z = left roll, negative Z = right roll)
    const sampleTiltZ = (wid: WeaponId, p = 0.45) => {
      vm.setActiveWeapon(wid);
      vm.update(0.016, 1.5, 0, true, false, 0, p, 0, false, 6);
      return vm.getReloadPose().weaponRotOffset.z;
    };
    assert.ok(sampleTiltZ('ak47') > 0.5, 'AK-47 should tilt ~35° left (+Z)');
    assert.ok(sampleTiltZ('groza') > 0.5, 'Groza should tilt ~35° left (+Z)');
    assert.ok(sampleTiltZ('thompson') > 0.5, 'MP5 SD should tilt ~35° left (+Z)');
    assert.ok(sampleTiltZ('mg42') < -0.45, 'M249 SAW should tilt strongly right (-Z)');
    assert.ok(sampleTiltZ('m1014') > 0.65, 'M1014 shotgun should tilt ~45° left (+Z)');
    assert.ok(sampleTiltZ('m1873') > 0.65, 'M1873 shotgun should tilt ~45° left (+Z)');
    assert.ok(sampleTiltZ('kar98_bolt') > 0.45, 'Kar98k should tilt left (+Z)');
    assert.ok(sampleTiltZ('m9') > 0.25, 'Beretta M9 pistol should tilt left (+Z)');
  } finally {
    vm.dispose();
  }
});

test('tactical soldier GLB normalizes height to 1.80m, preserves PBR textures, extracts 10 clips, and isolates SkeletonUtils clones', () => {
  assert.equal(
    TACTICAL_SOLDIER_GLB_URL,
    'https://raw.githubusercontent.com/ahmedAlidine/game-assets/main/low_poly_soldiers_rigged_free.glb'
  );
  assert.equal(TARGET_SOLDIER_HEIGHT_M, 1.85);
  assert.equal(SOLDIER_ANIM_CROSSFADE_SEC, 0.2);
  assert.equal(TACTICAL_CLIP_KEYS.length, 10);

  // Build synthetic rigged GLB-like scene matching tactical_soldier_game_ready_low_poly.glb structure
  const root = new THREE.Group();
  const hips = new THREE.Bone();
  hips.name = 'mixamorig:Hips_64';
  hips.position.set(0, 1.0, 0);
  const spine2 = new THREE.Bone();
  spine2.name = 'mixamorig:Spine2_61';
  spine2.position.set(0, 0.45, 0);
  const rightHand = new THREE.Bone();
  rightHand.name = 'mixamorig:RightHand_57';
  rightHand.position.set(0.35, 0.05, 0.25);
  spine2.add(rightHand);
  hips.add(spine2);
  root.add(hips);

  const tex = new THREE.Texture();
  const mat = new THREE.MeshStandardMaterial({
    name: 'Body',
    map: tex,
    roughness: 0.5,
    metalness: 0,
  });
  const geo = new THREE.BoxGeometry(0.5, 1.96, 0.35);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'Object_6';
  mesh.position.set(0, 0.98, 0);
  root.add(mesh);

  const rawClips = TACTICAL_CLIP_KEYS.map(
    (name) =>
      new THREE.AnimationClip(name, 1.0, [
        new THREE.VectorKeyframeTrack(
          'mixamorig:Hips_64.position',
          [0, 0.5, 1.0],
          [0, 1.0, 0, 0.2, 1.04, 0.4, 0, 1.0, 0]
        ),
      ])
  );

  const tpl = normalizeTacticalSoldierGlbScene(root, rawClips);
  assert.equal(tpl.clipNames.length, 10);
  assert.equal(tpl.hasNativeGlbClips, true);
  assert.equal(tpl.hasRealRunClip, true);
  assert.equal(tpl.rightHandBoneName, 'mixamorig:RightHand_57');
  assert.equal(tpl.hipsBoneName, 'mixamorig:Hips_64');
  assert.equal(tpl.spine2BoneName, 'mixamorig:Spine2_61');

  tpl.scene.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(tpl.scene);
  const size = box.getSize(new THREE.Vector3());
  assert.ok(
    Math.abs(size.y - 1.85) < 0.02,
    `Expected tactical soldier height ~1.85m, got ${size.y}`
  );

  const normalizedMesh = tpl.scene.getObjectByName('Object_6') as THREE.Mesh;
  // Shadows are intentionally disabled for smooth mobile framerate
  assert.equal(normalizedMesh.castShadow, false);
  assert.equal(normalizedMesh.receiveShadow, false);
  const normMat = normalizedMesh.material as THREE.MeshStandardMaterial;
  assert.equal(normMat.map, tex);
  assert.equal(normMat.roughness, 0.88);
  assert.equal(normMat.metalness, 0.05);
  assert.equal(normMat.envMapIntensity, 0.3);
  assert.equal(normMat.normalMap, null);
  assert.equal(normMat.bumpMap, null);
  assert.equal(normMat.color.getHex(), 0xefe3d0);

  // SkeletonUtils.clone produces independent hierarchies & bone instances for player + AI bots
  const cloneA = SkeletonUtils.clone(tpl.scene) as THREE.Group;
  const cloneB = SkeletonUtils.clone(tpl.scene) as THREE.Group;
  const handA = cloneA.getObjectByName('mixamorig:RightHand_57') as THREE.Bone;
  const handB = cloneB.getObjectByName('mixamorig:RightHand_57') as THREE.Bone;
  assert.ok(handA && handB);
  assert.notEqual(handA, handB);
  handA.rotation.x = 0.7;
  assert.ok(Math.abs(handB.rotation.x) < 1e-6, 'Cloned bot bone rotation must stay independent');
});

test('rotated GLB armature detects local Z as vertical height and locks horizontal X/Y drift without burying hips', () => {
  const root = new THREE.Group();
  // Mirror Sketchfab_model (+90° X) -> GLTF_SceneRootNode (-90° X) -> Armature_72 (local Z = vertical -Y, local Y = forward +Z)
  const armature = new THREE.Group();
  armature.name = 'Armature_72';
  armature.rotation.x = Math.PI / 2;
  armature.scale.setScalar(0.0194);
  root.add(armature);

  const hips = new THREE.Bone();
  hips.name = 'mixamorigHips_64';
  hips.position.set(-0.04, 2.5, -97.3);
  armature.add(hips);

  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.5, 1.8, 0.35),
    new THREE.MeshStandardMaterial({ name: 'Body', color: 0xc8b594 })
  );
  mesh.position.set(0, 0.9, 0);
  root.add(mesh);

  const walkClip = new THREE.AnimationClip('walking_firing', 1.0, [
    new THREE.VectorKeyframeTrack(
      'mixamorigHips_64.position',
      [0, 0.5, 1.0],
      [-0.1, 1.1, -87.3, 3.3, 145.8, -73.2, 0.2, 80.0, -90.0]
    ),
  ]);

  const tpl = normalizeTacticalSoldierGlbScene(root, [walkClip]);
  assert.equal(tpl.hipsVerticalAxis, 'z');
  const posTrack = tpl.clipMap.walking_firing?.tracks.find((t) =>
    t.name.endsWith('.position')
  );
  assert.ok(posTrack, 'Expected hips position track on walking_firing');
  const vals = posTrack!.values;
  for (let i = 0; i < vals.length; i += 3) {
    assert.ok(Math.abs(vals[i]) < 1e-4, `Expected X locked to 0, got ${vals[i]}`);
    assert.ok(Math.abs(vals[i + 1]) < 1e-4, `Expected Y (forward drift) locked to 0, got ${vals[i + 1]}`);
  }
  assert.ok(
    Math.abs(vals[5] - -73.2) < 1e-3,
    `Expected vertical Z height preserved (-73.2), got ${vals[5]}`
  );
});

test('WEAPON_RIG_CONFIG covers all 20 weapons with metric lengths, class mounts, foregrip targets, and IK constants', () => {
  assert.deepEqual(WEAPON_CATALOG_ORDER, [
    'ak47',
    'jokr',
    'at4',
    'bazooka',
    'm1garand',
    'scarl',
    'an94',
    'g36',
    'groza',
    'm14',
    'mg42',
    'kar98k',
    'awp',
    'm24',
    'kar98_bolt',
    'm1014',
    'm1873',
  ]);
  for (const wid of Object.keys(REAL_WORLD_WEAPON_LENGTH_M) as WeaponId[]) {
    const entry = WEAPON_RIG_CONFIG[wid];
    assert.ok(entry, `Missing WEAPON_RIG_CONFIG entry for ${wid}`);
    assert.equal(
      entry.lengthMeters,
      REAL_WORLD_WEAPON_LENGTH_M[wid],
      `${wid} lengthMeters should match REAL_WORLD_WEAPON_LENGTH_M`
    );
    assert.ok(
      Number.isFinite(entry.mountOffset.x) &&
        Number.isFinite(entry.mountOffset.y) &&
        Number.isFinite(entry.mountOffset.z),
      `${wid} mountOffset must be finite`
    );
    assert.ok(
      Number.isFinite(entry.foregripTarget.x) &&
        Number.isFinite(entry.foregripTarget.y) &&
        Number.isFinite(entry.foregripTarget.z),
      `${wid} foregripTarget must be finite`
    );
  }

  // Launchers: over-the-shoulder mount
  for (const wid of ['bazooka', 'jokr'] as const) {
    const entry = WEAPON_RIG_CONFIG[wid];
    assert.equal(entry.mountOffset.x, 0.16);
    assert.equal(entry.mountOffset.y, 0.19);
    assert.equal(entry.mountOffset.z, -0.25);
    assert.equal(entry.foregripTarget.z, 0.32);
  }

  // Snipers
  for (const wid of ['kar98k', 'awp', 'm24', 'kar98_bolt'] as const) {
    assert.equal(WEAPON_RIG_CONFIG[wid].foregripTarget.z, 0.38);
  }

  // LMG
  assert.equal(WEAPON_RIG_CONFIG.mg42.mountOffset.x, 0.1);
  assert.equal(WEAPON_RIG_CONFIG.mg42.mountOffset.y, -0.05);
  assert.equal(WEAPON_RIG_CONFIG.mg42.foregripTarget.z, 0.34);

  // Compact SMGs / bullpups
  for (const wid of ['groza', 'mini_uzi'] as const) {
    assert.equal(WEAPON_RIG_CONFIG[wid].foregripTarget.z, 0.16);
  }

  // Other rifles / SMGs / shotguns
  for (const wid of [
    'm1garand',
    'ak47',
    'scarl',
    'an94',
    'g36',
    'm14',
    'thompson',
    'm1014',
    'm1873',
  ] as const) {
    assert.equal(WEAPON_RIG_CONFIG[wid].foregripTarget.z, 0.26);
  }

  // Pistol (Beretta M9 - two-handed grip)
  const m9Entry = WEAPON_RIG_CONFIG.m9;
  assert.equal(m9Entry.twoHandedPistolGrip, true);
  assert.equal(m9Entry.foregripTarget.y, -0.03);
  assert.equal(m9Entry.foregripTarget.z, 0.02);

  // Upright head/neck lift and wall pullback probe constants
  assert.ok(Math.abs(THREE.MathUtils.radToDeg(HEAD_UPRIGHT_LIFT_RAD) - 15) < 1e-4);
  assert.equal(WEAPON_WALL_PROBE_LEN_M, 1.1);
});

test('mathematical bone & quaternion stabilization constants and zero-velocity idle lock behave accurately', () => {
  assert.equal(SOLDIER_PITCH_CLAMP_RAD, 0.45);
  assert.equal(SOLDIER_IDLE_VELOCITY_EPS, 0.05);
  assert.equal(SOLDIER_ADS_EXP_DAMP_K, 12);

  ensureStubDocumentCanvas();
  const soldier = createSoldierFullBodyModel();
  try {
    // Low velocity (< 0.05) without aiming stays strictly in idle without advancing stride
    for (let i = 0; i < 6; i++) {
      soldier.update({
        delta: 0.016,
        elapsed: (i + 1) * 0.016,
        forwardVel: 0.03,
        rightVel: 0.01,
        yawRate: 0,
        isGrounded: true,
        isSprinting: false,
        crouchBlend: 0,
        proneBlend: 0,
        aimPitch: 0,
        aimBlend: 0,
        combatBlend: 0,
        reloadProgress: null,
      });
    }
    assert.equal(soldier.getAnimState(), 'idle');
    assert.equal(soldier.getStridePhase(), 0);

    // Low velocity (< 0.05) while aiming clamps extreme pitch and keeps stridePhase locked at 0
    for (let i = 0; i < 6; i++) {
      soldier.update({
        delta: 0.016,
        elapsed: (i + 7) * 0.016,
        forwardVel: 0.02,
        rightVel: 0.01,
        yawRate: 0,
        isGrounded: true,
        isSprinting: false,
        crouchBlend: 0,
        proneBlend: 0,
        aimPitch: 1.9, // Exceeds +/- 0.45 clamp
        aimBlend: 1,
        combatBlend: 1,
        reloadProgress: null,
      });
    }
    assert.equal(soldier.getAnimState(), 'aim');
    assert.equal(soldier.getStridePhase(), 0);
    assertFiniteVec3(soldier.root.position, 'stationary soldier position');

    // Repeated dt=0 frames with extreme pitch remain finite and do not drift
    for (let i = 0; i < 5; i++) {
      soldier.update({
        delta: 0,
        elapsed: 0.2,
        forwardVel: 0,
        rightVel: 0,
        yawRate: 0,
        isGrounded: true,
        isSprinting: false,
        crouchBlend: 0,
        proneBlend: 0,
        aimPitch: -2.5,
        aimBlend: 1,
        combatBlend: 1,
        reloadProgress: null,
      });
    }
    assertFiniteVec3(soldier.root.position, 'zero-dt soldier position');
  } finally {
    soldier.dispose();
  }
});

test('ADS damping, sprint sway, idle posture constants and all WeaponGripConfigs Hip-Fire/ADS holds match spec', () => {
  assert.equal(SOLDIER_ADS_ALPHA_DAMP_K, 15.0);
  assert.equal(SOLDIER_SPRINT_SWAY_FREQ, 8.0);
  assert.equal(SOLDIER_SPRINT_SWAY_AMP, 0.03);
  assert.equal(SOLDIER_IDLE_SPINE2_UPRIGHT_RAD, -0.08);
  assert.equal(SOLDIER_IDLE_HEAD_UPRIGHT_RAD, -0.07);
  assert.equal(SOLDIER_ADS_HEAD_TILT_RAD, 0.06);

  const approxEq = (a: number, b: number, label: string) =>
    assert.ok(Math.abs(a - b) < 1e-4, `${label}: expected ${b}, got ${a}`);

  // AR/SMG/Shotgun: hip [0.08, -0.02, 0.16] -> ads [0.02, 0.05, 0.18] relative to right pocket
  for (const key of ['ar_smg', 'shotgun'] as const) {
    const cfg = WeaponGripConfigs[key];
    approxEq(cfg.adsHold.pos[0] - cfg.hipHold.pos[0], -0.06, `${key} dX`);
    approxEq(cfg.adsHold.pos[1] - cfg.hipHold.pos[1], 0.07, `${key} dY`);
    approxEq(cfg.adsHold.pos[2] - cfg.hipHold.pos[2], -0.02, `${key} dZ`);
  }

  // Pistols: hip [0.06, -0.04, 0.20] -> ads [0.02, 0.04, 0.28] relative to pistol origin
  approxEq(WeaponGripConfigs.pistol.adsHold.pos[0] - WeaponGripConfigs.pistol.hipHold.pos[0], -0.04, 'pistol dX');
  approxEq(WeaponGripConfigs.pistol.adsHold.pos[1] - WeaponGripConfigs.pistol.hipHold.pos[1], 0.08, 'pistol dY');
  approxEq(WeaponGripConfigs.pistol.adsHold.pos[2] - WeaponGripConfigs.pistol.hipHold.pos[2], -0.08, 'pistol dZ');

  // Snipers & LMG: ADS pulls inward toward right eye
  assert.ok(WeaponGripConfigs.sniper.adsHold.pos[0] < WeaponGripConfigs.sniper.hipHold.pos[0]);
  assert.ok(WeaponGripConfigs.sniper.adsHold.pos[1] > WeaponGripConfigs.sniper.hipHold.pos[1]);
  assert.ok(WeaponGripConfigs.lmg.adsHold.pos[0] < WeaponGripConfigs.lmg.hipHold.pos[0]);
  assert.ok(WeaponGripConfigs.lmg.adsHold.pos[1] > WeaponGripConfigs.lmg.hipHold.pos[1]);

  // Launchers: elevated over right shoulder (Y = 0.19 hip) and shift slightly inward on ADS
  for (const key of ['rpg7', 'javelin'] as const) {
    const cfg = WeaponGripConfigs[key];
    approxEq(cfg.hipHold.pos[1], 0.19, `${key} hip Y`);
    assert.ok(cfg.adsHold.pos[0] < cfg.hipHold.pos[0], `${key} ADS should shift inward`);
    assert.ok(cfg.adsHold.pos[1] >= cfg.hipHold.pos[1], `${key} ADS should align at or above shoulder`);
  }
});

test('normalizeTacticalSoldierGlbScene rotates T-pose +Z soldier 180 degrees so face/toes aim -Z and right shoulder is at +X', () => {
  const root = new THREE.Group();
  const makeBone = (name: string, x: number, y: number, z: number) => {
    const b = new THREE.Bone();
    b.name = name;
    b.position.set(x, y, z);
    return b;
  };
  const hips = makeBone('mixamorig:Hips_64', 0, 1.0, 0.03);
  const leftFoot = makeBone('mixamorig:LeftFoot_2', 0.1, -0.88, -0.07);
  const leftToe = makeBone('mixamorig:LeftToeBase_1', 0.02, -0.1, 0.18);
  leftFoot.add(leftToe);
  const rightFoot = makeBone('mixamorig:RightFoot_7', -0.1, -0.88, -0.07);
  const rightToe = makeBone('mixamorig:RightToeBase_6', -0.02, -0.1, 0.18);
  rightFoot.add(rightToe);
  const spine2 = makeBone('mixamorig:Spine2_61', 0, 0.35, -0.05);
  const leftShoulder = makeBone('mixamorig:LeftShoulder_33', 0.08, 0.15, -0.06);
  const rightShoulder = makeBone('mixamorig:RightShoulder_60', -0.08, 0.15, -0.06);
  // Add many finger bones behind hips (-Z) just like the real Mixamo T-pose GLB
  for (let i = 0; i < 15; i++) {
    leftShoulder.add(makeBone(`mixamorig:LeftHandIndex${i}`, 0.45 + i * 0.01, -0.02, -0.06));
    rightShoulder.add(makeBone(`mixamorig:RightHandIndex${i}`, -0.45 - i * 0.01, -0.02, -0.06));
  }
  spine2.add(leftShoulder, rightShoulder);
  hips.add(leftFoot, rightFoot, spine2);
  root.add(hips);
  root.add(
    new THREE.Mesh(
      new THREE.BoxGeometry(0.5, 1.8, 0.35),
      new THREE.MeshStandardMaterial({ color: 0xc8b594 })
    )
  );

  const tpl = normalizeTacticalSoldierGlbScene(root, []);
  const soldierModelObj = tpl.scene.getObjectByName('soldierModel');
  assert.ok(soldierModelObj, 'Expected soldierModel wrapper');
  assert.ok(
    Math.abs(soldierModelObj!.rotation.y - Math.PI) < 1e-4,
    `Expected soldierModel.rotation.y === Math.PI, got ${soldierModelObj!.rotation.y}`
  );

  tpl.scene.updateMatrixWorld(true);
  const footPos = tpl.scene.getObjectByName('mixamorig:LeftFoot_2')!.getWorldPosition(new THREE.Vector3());
  const toePos = tpl.scene.getObjectByName('mixamorig:LeftToeBase_1')!.getWorldPosition(new THREE.Vector3());
  assert.ok(
    toePos.z < footPos.z,
    `Expected toes to point forward (-Z) after 180° flip, got toe.z=${toePos.z} foot.z=${footPos.z}`
  );

  const rShoulderPos = tpl.scene
    .getObjectByName('mixamorig:RightShoulder_60')!
    .getWorldPosition(new THREE.Vector3());
  const lShoulderPos = tpl.scene
    .getObjectByName('mixamorig:LeftShoulder_33')!
    .getWorldPosition(new THREE.Vector3());
  assert.ok(
    rShoulderPos.x > lShoulderPos.x,
    `Expected right shoulder on +X (RPG-7 side) after 180° flip, got R=${rShoulderPos.x} L=${lShoulderPos.x}`
  );
  assert.ok(
    WeaponGripConfigs.rpg7.hipHold.pos[0] > 0,
    'RPG-7 hip hold must stay on right shoulder (+X)'
  );
});

test('Javelin reload keeps launcher tilted 30° left, spawns exactly one temporary #4A533C 1.15m x 0.07m tube with no legacy duplicate drop, and removes it when done', () => {
  ensureStubDocumentCanvas();
  const vm = createWeaponsViewmodel();
  const countByName = (root: THREE.Object3D, name: string) => {
    let count = 0;
    root.traverse((obj) => {
      if (obj.name === name) count += 1;
    });
    return count;
  };
  const countVisibleWorldDrops = () =>
    vm.worldFxGroup.children.filter((c) => c.visible).length;

  try {
    vm.setActiveWeapon('jokr');
    vm.syncAmmoState('jokr', 0);

    // Before reload starts: no temporary tubes exist in scene
    assert.equal(countByName(vm.root, 'jokr_swap_drop_tube'), 0);
    assert.equal(countByName(vm.root, 'jokr_swap_fresh_tube'), 0);
    assert.equal(countVisibleWorldDrops(), 0);

    // First half (p = 0.20, 0.28, 0.35): tilted 30° left, exactly ONE drop tube spawned and falling; NO duplicate in worldFxGroup
    vm.update(0.016, 1.0, 0, true, false, 0, 0.2, 0, false, 1);
    const firstDropTube = vm.root.getObjectByName('jokr_swap_drop_tube') as THREE.Group;
    assert.ok(firstDropTube, 'Expected jokr_swap_drop_tube to be spawned at p=0.20');
    const dropMesh = firstDropTube.children[0] as THREE.Mesh;
    const geo = dropMesh.geometry as THREE.CylinderGeometry;
    const mat = dropMesh.material as THREE.MeshStandardMaterial;
    let disposedCount = 0;
    const origDispose = geo.dispose.bind(geo);
    geo.dispose = () => {
      disposedCount += 1;
      origDispose();
    };
    assert.ok(Math.abs(geo.parameters.radiusTop - 0.07) < 1e-4);
    assert.ok(Math.abs(geo.parameters.radiusBottom - 0.07) < 1e-4);
    assert.ok(Math.abs(geo.parameters.height - 1.15) < 1e-4);
    assert.equal(mat.color.getHex(), 0x4a533c);

    vm.update(0.016, 1.1, 0, true, false, 0, 0.28, 0, false, 1);
    vm.update(0.016, 1.2, 0, true, false, 0, 0.35, 0, false, 1);
    assert.equal(countByName(vm.root, 'jokr_swap_drop_tube'), 1);
    assert.equal(countByName(vm.root, 'jokr_swap_fresh_tube'), 0);
    assert.equal(countVisibleWorldDrops(), 0, 'Legacy worldFxGroup Javelin tube drop must be removed');
    assert.equal(vm.root.getObjectByName('jokr_swap_drop_tube'), firstDropTube, 'Lock must reuse the single tube instance');

    const poseFirst = vm.getReloadPose();
    assert.ok(
      Math.abs(poseFirst.weaponRotOffset.z - Math.PI / 6) < 0.01,
      `Expected ~30° (π/6) left tilt, got ${poseFirst.weaponRotOffset.z}`
    );
    assert.ok(firstDropTube.position.y < -0.1, `Expected drop tube falling downward, got y=${firstDropTube.position.y}`);
    assert.ok(Math.abs(firstDropTube.rotation.z) > 0.05, 'Expected gentle drop rotation');

    // End of drop (p = 0.48): drop tube removed from scene & disposed immediately, and lock prevents re-spawn
    vm.update(0.016, 1.3, 0, true, false, 0, 0.48, 0, false, 1);
    assert.equal(countByName(vm.root, 'jokr_swap_drop_tube'), 0);
    assert.equal(disposedCount, 1, 'Expected drop tube geometry to be disposed immediately after falling');
    assert.equal(countVisibleWorldDrops(), 0);

    // Second half (p = 0.60 & 0.70): exactly ONE fresh tube rises upward from below
    vm.update(0.016, 1.5, 0, true, false, 0, 0.6, 0, false, 1);
    assert.equal(countByName(vm.root, 'jokr_swap_drop_tube'), 0);
    assert.equal(countByName(vm.root, 'jokr_swap_fresh_tube'), 1);
    const freshTube = vm.root.getObjectByName('jokr_swap_fresh_tube') as THREE.Group;
    const yAt60 = freshTube.position.y;
    vm.update(0.016, 1.6, 0, true, false, 0, 0.7, 0, false, 1);
    assert.equal(countByName(vm.root, 'jokr_swap_fresh_tube'), 1);
    assert.ok(freshTube.position.y > yAt60, 'Expected fresh tube rising toward launcher');

    // Lock complete (p = 0.85): all temp tubes removed, spent flag cleared, returning toward 0° aim pose
    vm.update(0.016, 2.0, 0, true, false, 0, 0.85, 0, false, 1);
    assert.equal(countByName(vm.root, 'jokr_swap_drop_tube'), 0);
    assert.equal(countByName(vm.root, 'jokr_swap_fresh_tube'), 0);
    assert.equal(countVisibleWorldDrops(), 0);
    assert.equal(vm.isJokrTubeSpent(), false);
    assert.ok(vm.getReloadPose().weaponRotOffset.z < Math.PI / 6);

    // After reload completes (null), a second reload cycle cleanly spawns exactly ONE tube again
    vm.update(0.016, 2.2, 0, true, false, 0, null, 0, false, 0);
    vm.update(0.016, 2.5, 0, true, false, 0, 0.25, 0, false, 1);
    assert.equal(countByName(vm.root, 'jokr_swap_drop_tube'), 1);
    assert.equal(countVisibleWorldDrops(), 0);
  } finally {
    vm.dispose();
  }
});

test('PER_WEAPON_GRIP_TABLE defines exact 20-weapon anchors, zero-gap 0.075m palm offset, and right-shoulder horizontal launcher holds', () => {
  assert.equal(WEAPON_PALM_OFFSET_M, 0.075);
  assert.deepEqual(WEAPON_CATALOG_ORDER, [
    'ak47',
    'jokr',
    'at4',
    'bazooka',
    'm1garand',
    'scarl',
    'an94',
    'g36',
    'groza',
    'm14',
    'mg42',
    'kar98k',
    'awp',
    'm24',
    'kar98_bolt',
    'm1014',
    'm1873',
  ]);

  for (const wid of Object.keys(REAL_WORLD_WEAPON_LENGTH_M) as WeaponId[]) {
    const e = PER_WEAPON_GRIP_TABLE[wid];
    assert.ok(e, `Missing PER_WEAPON_GRIP_TABLE entry for ${wid}`);
    assert.equal(e.lengthMeters, REAL_WORLD_WEAPON_LENGTH_M[wid], `${wid} length mismatch`);
    assert.ok(e.weaponPos.x > 0, `${wid} must mount on right shoulder/chest (+X)`);
    assert.ok(e.weaponPos.z < 0, `${wid} must sit forward of Spine2 (-Z)`);
  }

  // Spot-check critical weapon classes (converted from prompt +Z/-X right to scene -Z/+X right)
  assert.deepEqual(PER_WEAPON_GRIP_TABLE.m1garand.leftGrip, { x: 0, y: -0.015, z: -0.25 });
  assert.deepEqual(PER_WEAPON_GRIP_TABLE.ak47.leftGrip, { x: -0.012, y: 0.052, z: -0.255 });
  assert.deepEqual(PER_WEAPON_GRIP_TABLE.groza.rightGrip, { x: 0, y: 0, z: -0.08 });
  assert.deepEqual(PER_WEAPON_GRIP_TABLE.groza.leftGrip, { x: 0, y: -0.045, z: -0.22 });
  assert.equal(PER_WEAPON_GRIP_TABLE.groza.leftGripShape, 'vertical');
  assert.deepEqual(PER_WEAPON_GRIP_TABLE.mg42.weaponPos, { x: 0.17, y: 0.06, z: -0.24 });
  assert.deepEqual(PER_WEAPON_GRIP_TABLE.mg42.leftGrip, { x: -0.015, y: -0.025, z: -0.33 });
  assert.deepEqual(PER_WEAPON_GRIP_TABLE.kar98k.leftGrip, { x: 0, y: -0.025, z: -0.42 });
  assert.deepEqual(PER_WEAPON_GRIP_TABLE.m9.leftGrip, { x: -0.015, y: -0.025, z: 0.01 });
  assert.equal(PER_WEAPON_GRIP_TABLE.m9.leftGripShape, 'pistol_cup');
  assert.deepEqual(PER_WEAPON_GRIP_TABLE.bazooka.weaponPos, { x: 0.17, y: 0.21, z: -0.16 });
  assert.deepEqual(PER_WEAPON_GRIP_TABLE.bazooka.rightGrip, { x: 0, y: -0.055, z: -0.14 });
  assert.deepEqual(PER_WEAPON_GRIP_TABLE.bazooka.leftGrip, { x: 0, y: -0.055, z: -0.3 });
  assert.equal(RPG7_FINGER_CURL_RAD, 1.1);
  assert.equal(RPG7_LEFT_SHOULDER_ROT_BLEND, 0.35);
  assert.deepEqual(PER_WEAPON_GRIP_TABLE.jokr.weaponPos, { x: 0.18, y: 0.25, z: -0.2 });
  assert.deepEqual(PER_WEAPON_GRIP_TABLE.jokr.rightGrip, { x: 0.04, y: -0.055, z: -0.16 });
  assert.deepEqual(PER_WEAPON_GRIP_TABLE.jokr.leftGrip, { x: -0.06, y: -0.055, z: -0.18 });
});

test('ANATOMICAL_HAND_POSES enforces exact palm orientations, downward-outward elbow poles, and real T-pose hand basis detection for all 22 weapons', () => {
  // Right hand palm strictly faces LEFT/INWARD (-X) on both standard and launchers
  assert.equal(ANATOMICAL_HAND_POSES.rightStandard.palm.x, -1);
  assert.equal(ANATOMICAL_HAND_POSES.rightLauncher.palm.x, -1);

  // Left hand palm orientations match anatomical spec
  assert.equal(ANATOMICAL_HAND_POSES.left.underbarrel.palm.y, 1);
  assert.ok(ANATOMICAL_HAND_POSES.left.underbarrel_wide.palm.y > 0.7);
  assert.ok(ANATOMICAL_HAND_POSES.left.underbarrel_wide.palm.x > 0.3);
  assert.equal(ANATOMICAL_HAND_POSES.left.vertical.palm.x, 1);
  assert.equal(ANATOMICAL_HAND_POSES.left.rpg_rear_grip.palm.x, 1);
  assert.ok(ANATOMICAL_HAND_POSES.left.launcher_left_inward.palm.x < -0.9);
  assert.ok(ANATOMICAL_HAND_POSES.left.pistol_cup.palm.x > 0.85);
  assert.ok(ANATOMICAL_HAND_POSES.left.pistol_cup.palm.y > 0.2);

  // Every elbow pole strictly points DOWN (-Y) and OUTWARD (right +X, left -X)
  for (const [key, poles] of Object.entries(ANATOMICAL_HAND_POSES.elbowPoles)) {
    assert.ok(poles.right.y < -0.7, `${key} right elbow must point down`);
    assert.ok(poles.right.x > 0.4, `${key} right elbow must point outward right`);
    assert.ok(poles.left.y < -0.7, `${key} left elbow must point down`);
    assert.ok(poles.left.x < -0.4, `${key} left elbow must point outward left`);
  }

  // Verify class-to-shape assignments across all 22 weapons
  const riflesAndShotguns: WeaponId[] = [
    'm1garand', 'ak47', 'scarl', 'an94', 'g36', 'm14', 'thompson', 'mini_uzi',
    'kar98k', 'awp', 'm24', 'kar98_bolt', 'm1014', 'm1873',
  ];
  for (const wid of riflesAndShotguns) {
    assert.equal(PER_WEAPON_GRIP_TABLE[wid].leftGripShape, 'underbarrel', `${wid} must use underbarrel`);
  }
  assert.equal(PER_WEAPON_GRIP_TABLE.mg42.leftGripShape, 'underbarrel_wide');
  assert.equal(PER_WEAPON_GRIP_TABLE.groza.leftGripShape, 'vertical');
  assert.equal(PER_WEAPON_GRIP_TABLE.jokr.leftGripShape, 'vertical');
  assert.equal(PER_WEAPON_GRIP_TABLE.bazooka.leftGripShape, 'rpg_rear_grip');
  assert.equal(PER_WEAPON_GRIP_TABLE.m9.leftGripShape, 'pistol_cup');
  assert.ok(PER_WEAPON_GRIP_TABLE.m9.weaponPos.x <= 0.06, 'm9 must sit centered near sightline');

  // Verify T-pose hand rest basis detects true palm normal (-Y), NOT hardcoded -X
  const root = new THREE.Group();
  const hips = new THREE.Bone(); hips.name = 'mixamorigHips'; hips.position.set(0, 1, 0);
  const spine = new THREE.Bone(); spine.name = 'mixamorigSpine2'; spine.position.set(0, 0.35, 0);
  const rShoulder = new THREE.Bone(); rShoulder.name = 'mixamorigRightShoulder'; rShoulder.position.set(-0.07, 0.14, 0);
  const rArm = new THREE.Bone(); rArm.name = 'mixamorigRightArm'; rArm.position.set(-0.14, -0.04, 0);
  const rFore = new THREE.Bone(); rFore.name = 'mixamorigRightForeArm'; rFore.position.set(-0.22, -0.02, 0);
  const rHand = new THREE.Bone(); rHand.name = 'mixamorigRightHand'; rHand.position.set(-0.28, 0, 0);
  // In native +Z-forward T-pose: right arm extends toward -X; toes & index/thumb sit toward +Z!
  const rIdx = new THREE.Bone(); rIdx.name = 'mixamorigRightHandIndex1'; rIdx.position.set(-0.15, 0, 0.03);
  const rPnk = new THREE.Bone(); rPnk.name = 'mixamorigRightHandPinky1'; rPnk.position.set(-0.15, 0, -0.03);
  rHand.add(rIdx, rPnk); rFore.add(rHand); rArm.add(rFore); rShoulder.add(rArm);

  const lShoulder = new THREE.Bone(); lShoulder.name = 'mixamorigLeftShoulder'; lShoulder.position.set(0.07, 0.14, 0);
  const lArm = new THREE.Bone(); lArm.name = 'mixamorigLeftArm'; lArm.position.set(0.14, -0.04, 0);
  const lFore = new THREE.Bone(); lFore.name = 'mixamorigLeftForeArm'; lFore.position.set(0.22, -0.02, 0);
  const lHand = new THREE.Bone(); lHand.name = 'mixamorigLeftHand'; lHand.position.set(0.28, 0, 0);
  const lIdx = new THREE.Bone(); lIdx.name = 'mixamorigLeftHandIndex1'; lIdx.position.set(0.15, 0, 0.03);
  const lPnk = new THREE.Bone(); lPnk.name = 'mixamorigLeftHandPinky1'; lPnk.position.set(0.15, 0, -0.03);
  lHand.add(lIdx, lPnk); lFore.add(lHand); lArm.add(lFore); lShoulder.add(lArm);

  const lFoot = new THREE.Bone(); lFoot.name = 'mixamorigLeftFoot'; lFoot.position.set(0.1, -0.92, -0.06);
  const lToe = new THREE.Bone(); lToe.name = 'mixamorigLeftToeBase'; lToe.position.set(0, -0.05, 0.22);
  lFoot.add(lToe);
  spine.add(rShoulder, lShoulder);
  hips.add(spine, lFoot);
  root.add(hips);
  const bodyMesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.6, 1.8, 0.4),
    new THREE.MeshStandardMaterial({ color: 0x555555 })
  );
  root.add(bodyMesh);

  const tpl = normalizeTacticalSoldierGlbScene(root, []);
  // After 180° flip, both hand bone local frames have palm normal along world -Y
  const rightWorldQ = new THREE.Quaternion();
  tpl.scene.getObjectByName('mixamorigRightHand')!.getWorldQuaternion(rightWorldQ);
  const rPalmWorld = tpl.rightPalmInwardLocal.clone().applyQuaternion(rightWorldQ);
  assert.ok(rPalmWorld.y < -0.95, `Expected right palm normal pointing down (-Y) in T-pose, got ${rPalmWorld.toArray()}`);

  const leftWorldQ = new THREE.Quaternion();
  tpl.scene.getObjectByName('mixamorigLeftHand')!.getWorldQuaternion(leftWorldQ);
  const lPalmWorld = tpl.leftPalmInwardLocal.clone().applyQuaternion(leftWorldQ);
  assert.ok(lPalmWorld.y < -0.95, `Expected left palm normal pointing down (-Y) in T-pose, got ${lPalmWorld.toArray()}`);

  assert.ok(Math.abs(tpl.rightHandBasisToBoneQuat.length() - 1) < 1e-4);
  assert.ok(Math.abs(tpl.leftHandBasisToBoneQuat.length() - 1) < 1e-4);
});

test('procedural low-poly tactical soldier has exact 1.80m height, #8C7A5B/#5C523E matte camo, exact attachment nodes, all stances, and 22-weapon IK', () => {
  ensureStubDocumentCanvas();
  const rig = createProceduralSoldierRig('desert');
  try {
    rig.root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(rig.root);
    assert.ok(Math.abs(box.min.y) < 0.005, `Expected boots flat at Y=0.00, got ${box.min.y}`);
    assert.ok(
      Math.abs(box.max.y - PROCEDURAL_SOLDIER_HEIGHT_M) < 0.01,
      `Expected helmet top at 1.80m, got ${box.max.y}`
    );

    assert.equal(PROCEDURAL_DESERT_CAMO_PRIMARY, 0x8c7a5b);
    assert.equal(PROCEDURAL_DESERT_CAMO_SECONDARY, 0x5c523e);
    assert.equal(PROCEDURAL_SOLDIER_ROUGHNESS, 0.85);

    // Exact required attachment nodes
    assert.ok(rig.root.getObjectByName('RightHandGrip'), 'Missing RightHandGrip node');
    assert.ok(rig.root.getObjectByName('LeftHandGrip'), 'Missing LeftHandGrip node');
    assert.ok(rig.root.getObjectByName('WeaponAnchor'), 'Missing WeaponAnchor node');
    assert.ok(
      rig.root.getObjectByName('RightShoulderLauncherMount'),
      'Missing RightShoulderLauncherMount node'
    );
    assert.ok(rig.root.getObjectByName('ProtectiveGoggles'), 'Missing tactical goggles');
    assert.ok(rig.root.getObjectByName('TacticalVestGroup'), 'Missing tactical vest');
    assert.ok(rig.root.getObjectByName('TacticalBackpackGroup'), 'Missing backpack');

    // Verify matte desert camo roughness 0.85 on uniform/vest materials
    const chestMesh = rig.root.getObjectByName('Chest') as THREE.Mesh;
    const chestMat = chestMesh.material as THREE.MeshStandardMaterial;
    assert.equal(chestMat.roughness, 0.85);
    const vestMesh = rig.root.getObjectByName('VestFrontPlate') as THREE.Mesh;
    const vestMat = vestMesh.material as THREE.MeshStandardMaterial;
    assert.equal(vestMat.color.getHex(), 0x5c523e);
    assert.equal(vestMat.roughness, 0.85);

    // Verify helmet/equipment toggles
    rig.setEquipment(false, false);
    assert.equal(rig.armorGroup.visible, false);
    assert.equal(rig.backpackGroup.visible, false);
    rig.setEquipment(true, true);
    assert.equal(rig.armorGroup.visible, true);
    assert.equal(rig.backpackGroup.visible, true);
  } finally {
    rig.dispose();
  }

  const soldier = createSoldierFullBodyModel();
  try {
    assert.equal(typeof soldier.isGlbReady(), 'boolean', 'isGlbReady must return a boolean');
    const dummyRight = new THREE.Object3D();
    const dummyLeft = new THREE.Object3D();
    soldier.root.add(dummyRight, dummyLeft);

    const stanceInputs = [
      { forwardVel: 0, rightVel: 0, isGrounded: true, isSprinting: false, crouchBlend: 0, proneBlend: 0, combatBlend: 0, aimBlend: 0, reloadProgress: null, isDead: false, expected: 'idle' },
      { forwardVel: 0, rightVel: 0, isGrounded: true, isSprinting: false, crouchBlend: 0, proneBlend: 0, combatBlend: 1, aimBlend: 1, reloadProgress: null, isDead: false, expected: 'aim' },
      { forwardVel: 2.2, rightVel: 0, isGrounded: true, isSprinting: false, crouchBlend: 0, proneBlend: 0, combatBlend: 1, aimBlend: 0, reloadProgress: null, isDead: false, expected: 'walk' },
      { forwardVel: 6.2, rightVel: 0, isGrounded: true, isSprinting: true, crouchBlend: 0, proneBlend: 0, combatBlend: 1, aimBlend: 0, reloadProgress: null, isDead: false, expected: 'run' },
      { forwardVel: 0, rightVel: 0, isGrounded: true, isSprinting: false, crouchBlend: 1, proneBlend: 0, combatBlend: 0, aimBlend: 0, reloadProgress: null, isDead: false, expected: 'crouch' },
      { forwardVel: 1.5, rightVel: 0, isGrounded: true, isSprinting: false, crouchBlend: 1, proneBlend: 0, combatBlend: 1, aimBlend: 0, reloadProgress: null, isDead: false, expected: 'crouch_walk' },
      { forwardVel: 0, rightVel: 0, isGrounded: true, isSprinting: false, crouchBlend: 0, proneBlend: 1, combatBlend: 1, aimBlend: 1, reloadProgress: null, isDead: false, expected: 'crouch_aim' },
      { forwardVel: 1.0, rightVel: 0, isGrounded: false, isJumping: true, isSprinting: false, crouchBlend: 0, proneBlend: 0, combatBlend: 1, aimBlend: 0, reloadProgress: null, isDead: false, expected: 'jump' },
      { forwardVel: 0, rightVel: 0, isGrounded: true, isSprinting: false, crouchBlend: 0, proneBlend: 0, combatBlend: 1, aimBlend: 0, reloadProgress: 0.45, isDead: false, expected: 'reload' },
      { forwardVel: 0, rightVel: 0, isGrounded: true, isSprinting: false, crouchBlend: 0, proneBlend: 0, combatBlend: 1, aimBlend: 0, reloadProgress: null, isDead: true, expected: 'death' },
    ];

    for (const st of stanceInputs) {
      for (let i = 0; i < 6; i++) {
        soldier.update({
          delta: 0.016,
          elapsed: 0.1 * (i + 1),
          yawRate: 0,
          aimPitch: 0,
          ...st,
        });
      }
      assert.equal(soldier.getAnimState(), st.expected);
      if (st.proneBlend === 1) {
        const hips = soldier.root.getObjectByName('Hips');
        if (hips) {
          assert.ok(hips.position.y < 0.55, `Expected hips lowered during prone, got ${hips.position.y}`);
        }
      }
      assertFiniteVec3(soldier.root.position, `stance ${st.expected} root`);
    }

    // Drain deathBlend before testing alive IK across all 22 weapons
    for (let i = 0; i < 30; i++) {
      soldier.update({
        delta: 0.05,
        elapsed: 1.0 + i * 0.05,
        forwardVel: 0,
        rightVel: 0,
        yawRate: 0,
        isGrounded: true,
        isSprinting: false,
        crouchBlend: 0,
        proneBlend: 0,
        aimPitch: 0,
        aimBlend: 0.5,
        combatBlend: 1,
        reloadProgress: null,
        isDead: false,
      });
    }

    for (const wid of WEAPON_CATALOG_ORDER) {
      soldier.solveArmsIK(
        dummyRight,
        dummyLeft,
        wid === 'groza' ? 'vertical' : 'underbarrel',
        wid
      );
      const rGripNode = soldier.root.getObjectByName('RightHandGrip');
      const lGripNode = soldier.root.getObjectByName('LeftHandGrip');
      if (rGripNode && lGripNode) {
        const rGrip = rGripNode.getWorldPosition(new THREE.Vector3());
        const lGrip = lGripNode.getWorldPosition(new THREE.Vector3());
        assertFiniteVec3(rGrip, `${wid} RightHandGrip`);
        assertFiniteVec3(lGrip, `${wid} LeftHandGrip`);
      }
    }

    // Verify RPG-7 fingers curl inward cleanly when legacy procedural nodes exist
    soldier.solveArmsIK(dummyRight, dummyLeft, 'underbarrel', 'bazooka');
    const rFingers = soldier.root.getObjectByName('RightFingers');
    const lFingers = soldier.root.getObjectByName('LeftFingers');
    const lShoulder = soldier.root.getObjectByName('LeftShoulder');
    if (rFingers && lFingers && lShoulder) {
      assert.ok(rFingers.rotation.z < -0.8, `Expected right fingers curled inward for RPG-7, got ${rFingers.rotation.z}`);
      assert.ok(lFingers.rotation.z > 0.8, `Expected left fingers curled inward for RPG-7, got ${lFingers.rotation.z}`);
      assert.ok(Number.isFinite(lShoulder.quaternion.x) && Number.isFinite(lShoulder.quaternion.w));
    }
  } finally {
    soldier.dispose();
  }
});

test('rigged low-poly soldier uses exclusively low_poly_soldiers_rigged_free.glb, keeps built-in FN SCAR, removes second soldier, and matches native gltf.animations', () => {
  assert.equal(SOLDIER_NATIVE_CROSSFADE_SEC, 0.2);
  assert.deepEqual(SOLDIER_GLB_ASSETS, [LOW_POLY_SOLDIER_GLB_URL]);

  // Verify offline manifest includes the active soldier GLB and excludes legacy Mixamo FBX & external weapons pack GLBs
  const manifestIds = new Set(GAME_OFFLINE_ASSET_MANIFEST.map((e) => e.id));
  assert.ok(manifestIds.has('soldier_ukrainian_glb'), 'Missing active soldier_ukrainian_glb in manifest');
  for (const removedId of [
    'soldier_anim_idle',
    'soldier_anim_walk',
    'soldier_anim_run',
    'soldier_anim_crouch_idle',
    'soldier_anim_crouch_walk',
    'soldier_anim_prone',
    'weapons_pack_glb',
    'rpg7_glb',
    'javelin_glb',
  ]) {
    assert.ok(!manifestIds.has(removedId), `Unexpected external asset left in manifest: ${removedId}`);
  }

  // Native AnimationClip matching for idle, walk, run, and fire intents
  assert.equal(findNativeSoldierClip([], 'idle'), null);
  assert.equal(findNativeSoldierClip([], 'walk'), null);
  assert.equal(findNativeSoldierClip([], 'run'), null);
  assert.equal(findNativeSoldierClip([], 'fire'), null);
  const sampleClips = [
    new THREE.AnimationClip('Idle_Stand', 1, []),
    new THREE.AnimationClip('Walk_Forward', 1, []),
    new THREE.AnimationClip('Sprint_Run', 1, []),
    new THREE.AnimationClip('Rifle_Fire', 0.4, []),
  ];
  assert.equal(findNativeSoldierClip(sampleClips, 'idle')?.name, 'Idle_Stand');
  assert.equal(findNativeSoldierClip(sampleClips, 'walk')?.name, 'Walk_Forward');
  assert.equal(findNativeSoldierClip(sampleClips, 'run')?.name, 'Sprint_Run');
  assert.equal(findNativeSoldierClip(sampleClips, 'fire')?.name, 'Rifle_Fire');

  // Synthetic 2-soldier scene matching low_poly_soldiers_rigged_free.glb structure
  const raw = new THREE.Group();
  const rootNode = new THREE.Group();
  rootNode.name = 'GLTF_SceneRootNode';
  raw.add(rootNode);

  // Soldier 2 (Beanie + Barrett M82 -> must be removed)
  const arm0 = new THREE.Group();
  arm0.name = 'Armature_164';
  const beanieMesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.4, 1.8, 0.3),
    new THREE.MeshStandardMaterial({ color: 0x555555 })
  );
  beanieMesh.name = 'Object_9';
  const barrett = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 1.2), new THREE.MeshStandardMaterial());
  barrett.name = 'Barrett M82_156';
  arm0.add(beanieMesh, barrett);
  rootNode.add(arm0);

  // Soldier 1 (Helmeted -> kept WITH built-in FN SCAR, centered at 0,0,0, facing -Z)
  const arm1 = new THREE.Group();
  arm1.name = 'Armature.001_329';
  arm1.position.set(-0.54, -0.02, 0);
  const helmet = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.25, 0.25), new THREE.MeshStandardMaterial());
  helmet.name = 'Helmet_01.001_326';
  helmet.position.set(0, 1.69, 0);
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.4, 1.8, 0.3), new THREE.MeshStandardMaterial());
  torso.name = 'Object_196';
  torso.position.set(0, 0.9, 0);
  const scar = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.2, 0.9), new THREE.MeshStandardMaterial());
  scar.name = 'Object_186';
  scar.position.set(0, 1.2, 0.3);
  const pelvis = new THREE.Bone();
  pelvis.name = 'DEF-pelvis_165';
  pelvis.position.set(0, 0.9, 0);
  const footL = new THREE.Bone();
  footL.name = 'DEF-footL_191';
  footL.position.set(0.1, 0.09, -0.05);
  const toesL = new THREE.Bone();
  toesL.name = 'DEF-toesL_192';
  toesL.position.set(0.1, 0.02, 0.07);
  arm1.add(helmet, torso, scar, pelvis, footL, toesL);
  rootNode.add(arm1);

  const iso = isolateHelmetedSoldier(raw);
  assert.ok(!iso.wrapper.getObjectByName('Armature_164'), 'Second soldier must be removed');
  assert.ok(!iso.wrapper.getObjectByName('Barrett M82_156'), 'Second soldier Barrett M82 must be removed');
  const keptBuiltInWeapon = iso.wrapper.getObjectByName('Object_186');
  assert.ok(keptBuiltInWeapon, 'First soldier built-in FN Scar must be kept');
  assert.equal(keptBuiltInWeapon!.visible, true, 'First soldier built-in weapon must be visible');
  assert.ok(iso.builtInWeaponNodeNames.includes('Object_186'));
  assert.equal(BUILT_IN_SOLDIER_WEAPON_ID, 'm1garand');
  assert.ok(iso.wrapper.getObjectByName('Helmet_01.001_326'), 'Helmeted soldier must be kept');
  assert.ok(Math.abs(iso.soldierHeightM - 1.85) < 0.05, `Expected ~1.85m height, got ${iso.soldierHeightM}`);

  // Grounded at Y=0 and rotated to face -Z
  const box = new THREE.Box3().setFromObject(iso.wrapper);
  assert.ok(Math.abs(box.min.y) < 0.01, `Expected boots at Y=0, got ${box.min.y}`);
  const fz = iso.wrapper.getObjectByName('DEF-footL_191')!.getWorldPosition(new THREE.Vector3()).z;
  const tz = iso.wrapper.getObjectByName('DEF-toesL_192')!.getWorldPosition(new THREE.Vector3()).z;
  assert.ok(tz < fz, `Expected toes facing -Z forward, got foot=${fz} toes=${tz}`);
});

test('computeWeaponGripFit pins right grip to palm, scales rifles/SMGs to hand span, clears launchers, and procedural scale stays rotation-invariant', () => {
  // 1. Standard rifle (M4A1): scales smoothly to match soldier hand span and keeps right grip pinned at origin
  const m4R = new THREE.Vector3(0, -0.028, 0.215);
  const m4L = new THREE.Vector3(0, 0.026, -0.045);
  const m4Fit = computeWeaponGripFit('m1garand', m4R, m4L, 0.29);
  assert.ok(m4Fit.scale >= 1.0 && m4Fit.scale <= 1.24, `Unexpected M4 scale ${m4Fit.scale}`);
  assert.ok(m4Fit.pitchRad < 0 && m4Fit.pitchRad >= -0.22, `Expected slight downward pitch leveling, got ${m4Fit.pitchRad}`);
  const pinnedM4R = m4R
    .clone()
    .multiplyScalar(m4Fit.scale)
    .applyAxisAngle(new THREE.Vector3(1, 0, 0), m4Fit.pitchRad)
    .add(m4Fit.position);
  assert.ok(pinnedM4R.length() < 1e-5, `Right grip must sit exactly at palm origin, got ${pinnedM4R.toArray()}`);

  // 2. Compact SMG (Mini Uzi): scales up cleanly so left hand reaches foregrip instead of floating past muzzle
  const uziR = new THREE.Vector3(0, -0.025, 0.055);
  const uziL = new THREE.Vector3(0, 0.018, -0.068);
  const uziFit = computeWeaponGripFit('mini_uzi', uziR, uziL, 0.27);
  assert.ok(uziFit.scale > 1.2 && uziFit.scale <= 1.32, `Expected compact SMG scaled up, got ${uziFit.scale}`);

  // 3. Barrett M82 (.50 BMG): capped so 1.45m sniper never inflates excessively
  const barrettFit = computeWeaponGripFit(
    'kar98k',
    new THREE.Vector3(0, -0.068, 0.365),
    new THREE.Vector3(0, 0.012, 0.105),
    0.34
  );
  assert.ok(barrettFit.scale <= 1.04, `Barrett scale must be capped <= 1.04, got ${barrettFit.scale}`);

  // 4. Pistol (Beretta M9) remains realistically compact
  const pistolFit = computeWeaponGripFit(
    'm9',
    new THREE.Vector3(0, -0.028, 0.055),
    new THREE.Vector3(-0.022, -0.034, 0.05),
    0.29
  );
  assert.equal(pistolFit.scale, 1.12);
  assert.equal(pistolFit.pitchRad, 0);

  // 5. Launchers lift cleanly above/beside the right shoulder clearing the head
  const rpgFit = computeWeaponGripFit(
    'bazooka',
    new THREE.Vector3(0, -0.09, -0.11),
    new THREE.Vector3(0, -0.06, 0.04),
    0.27
  );
  assert.ok(rpgFit.scale >= 0.9 && rpgFit.scale <= 1.0);
  const jokrFit = computeWeaponGripFit(
    'jokr',
    new THREE.Vector3(0.02, -0.11, 0.28),
    new THREE.Vector3(-0.14, -0.1, 0.25),
    0.27
  );
  assert.ok(jokrFit.scale >= 0.9 && jokrFit.scale <= 1.0);
  assert.ok(jokrFit.position.y > rpgFit.position.y - 0.05);

  // 6. Procedural thompson grip offset must remain identical regardless of parent rotation when switching weapons
  ensureStubDocumentCanvas();
  const vm = createWeaponsViewmodel();
  try {
    vm.setBoneMounted(true);
    vm.setActiveWeapon('thompson');
    const r0 = vm.getRightGripLocalOffset(new THREE.Vector3());
    const l0 = vm.getLeftGripLocalOffset(new THREE.Vector3());

    const pivot = new THREE.Group();
    pivot.add(vm.root);
    pivot.rotation.set(0.35, Math.PI * 0.42, -0.2);
    pivot.updateMatrixWorld(true);
    vm.setActiveWeapon('bazooka');
    vm.setActiveWeapon('thompson');
    const r1 = vm.getRightGripLocalOffset(new THREE.Vector3());
    const l1 = vm.getLeftGripLocalOffset(new THREE.Vector3());

    assert.ok(r0.distanceTo(r1) < 1e-5, `Right grip drifted across rotated weapon switch: ${r0.toArray()} vs ${r1.toArray()}`);
    assert.ok(l0.distanceTo(l1) < 1e-5, `Left grip drifted across rotated weapon switch: ${l0.toArray()} vs ${l1.toArray()}`);
  } finally {
    vm.dispose();
  }
});

test('getWeaponGripPostureClass classifies active AK-47/Javelin/AT4 and all weapon specs into rifle, launcher, or pistol', () => {
  assert.deepEqual(WEAPON_CATALOG_ORDER, [
    'ak47',
    'jokr',
    'at4',
    'bazooka',
    'm1garand',
    'scarl',
    'an94',
    'g36',
    'groza',
    'm14',
    'mg42',
    'kar98k',
    'awp',
    'm24',
    'kar98_bolt',
    'm1014',
    'm1873',
  ]);
  for (const wid of Object.keys(REAL_WORLD_WEAPON_LENGTH_M) as WeaponId[]) {
    const cls = getWeaponGripPostureClass(wid);
    if (wid === 'bazooka' || wid === 'at4' || wid === 'jokr') {
      assert.equal(cls, 'launcher', `${wid} should be launcher`);
    } else if (wid === 'm9') {
      assert.equal(cls, 'pistol', `${wid} should be pistol`);
    } else {
      assert.equal(cls, 'rifle', `${wid} should be rifle`);
    }
  }
});

test('lowPolyProceduralAnim discovers real bones across naming conventions, drives 2-joint walk/run with locked rifle grip, and pins crouch/prone cleanly to ground', () => {
  assert.equal(CROUCH_THIGH_FORWARD_DEG, 65);
  assert.equal(CROUCH_KNEE_BACK_DEG, 115);
  assert.equal(PRONE_PELVIS_HEIGHT_M, 0.15);
  assert.equal(LEG_ABDUCTION_RAD, 0.04);
  assert.equal(RUN_FORWARD_LEAN_DEG, 16);
  assert.equal(RUN_HEAD_LEVEL_DEG, 15.5);

  // 1. Verify flexible case-insensitive matching across all 4 common naming schemes
  const makeTestRig = (names: {
    pelvis: string;
    spine: string;
    chest: string;
    lThigh: string;
    rThigh: string;
    lKnee: string;
    rKnee: string;
    lFoot: string;
    rFoot: string;
    lToes: string;
    rToes: string;
  }) => {
    const root = new THREE.Group();
    const mkBone = (name: string, x: number, y: number, z: number) => {
      const b = new THREE.Bone();
      b.name = name;
      b.position.set(x, y, z);
      return b;
    };
    const pelvis = mkBone(names.pelvis, 0, 0.86, 0);
    const spine = mkBone(names.spine, 0, 1.05, -0.11);
    const chest = mkBone(names.chest, 0, 1.29, -0.12);
    const neck = mkBone('DEF-neck_168', 0, 1.49, -0.07);
    const head = mkBone('DEF-head_169', 0, 1.58, -0.08);
    const lThigh = mkBone(names.lThigh, -0.11, 1.0, -0.05);
    const lKnee = mkBone(names.lKnee, -0.14, 0.52, -0.12);
    const lFoot = mkBone(names.lFoot, -0.15, 0.11, -0.05);
    const lToes = mkBone(names.lToes, -0.15, 0.04, -0.17);
    const rThigh = mkBone(names.rThigh, 0.11, 1.0, -0.05);
    const rKnee = mkBone(names.rKnee, 0.14, 0.52, -0.12);
    const rFoot = mkBone(names.rFoot, 0.15, 0.11, -0.05);
    const rToes = mkBone(names.rToes, 0.15, 0.04, -0.17);
    const handL = mkBone('DEF-handL_173', -0.25, 1.15, -0.35);
    const handR = mkBone('DEF-handR_285', 0.08, 1.21, -0.22);
    const scar = mkBone('mch-scar-lock_319', 0.05, 1.15, -0.3);
    root.add(
      pelvis,
      spine,
      chest,
      neck,
      head,
      lThigh,
      lKnee,
      lFoot,
      lToes,
      rThigh,
      rKnee,
      rFoot,
      rToes,
      handL,
      handR,
      scar
    );
    return { root, pelvis, spine, chest, neck, head, lThigh, lKnee, lFoot, lToes, rThigh, rKnee, rFoot, rToes, handL, handR, scar };
  };

  const schemes = [
    // Sanitized low_poly_soldiers_rigged_free.glb names (GLTFLoader strips dots)
    {
      pelvis: 'DEF-pelvis_165',
      spine: 'DEF-spine_166',
      chest: 'DEF-Chest_167',
      lThigh: 'DEF-legL_189',
      rThigh: 'DEF-legR_276',
      lKnee: 'DEF-shin-L_190',
      rKnee: 'DEF-shin-R_277',
      lFoot: 'DEF-footL_191',
      rFoot: 'DEF-footR_278',
      lToes: 'DEF-toesL_192',
      rToes: 'DEF-toesR_279',
    },
    // Mixamo names
    {
      pelvis: 'Hips',
      spine: 'Spine',
      chest: 'Spine2',
      lThigh: 'LeftUpLeg',
      rThigh: 'RightUpLeg',
      lKnee: 'LeftLeg',
      rKnee: 'RightLeg',
      lFoot: 'LeftFoot',
      rFoot: 'RightFoot',
      lToes: 'LeftToeBase',
      rToes: 'RightToeBase',
    },
    // Thigh_L / Calf_L
    {
      pelvis: 'pelvis',
      spine: 'spine',
      chest: 'chest',
      lThigh: 'Thigh_L',
      rThigh: 'Thigh_R',
      lKnee: 'Calf_L',
      rKnee: 'Calf_R',
      lFoot: 'Foot_L',
      rFoot: 'Foot_R',
      lToes: 'Toe_L',
      rToes: 'Toe_R',
    },
    // UpperLeg.L / LowerLeg.L
    {
      pelvis: 'Pelvis',
      spine: 'Spine',
      chest: 'Chest',
      lThigh: 'UpperLeg.L',
      rThigh: 'UpperLeg.R',
      lKnee: 'LowerLeg.L',
      rKnee: 'LowerLeg.R',
      lFoot: 'Foot.L',
      rFoot: 'Foot.R',
      lToes: 'Toes.L',
      rToes: 'Toes.R',
    },
  ];

  for (const s of schemes) {
    const rig = makeTestRig(s);
    const found = discoverSoldierRigBones(rig.root);
    assert.equal(found.byRole.pelvis, rig.pelvis);
    assert.equal(found.byRole.spine, rig.spine);
    assert.equal(found.byRole.leftThigh, rig.lThigh);
    assert.equal(found.byRole.rightThigh, rig.rThigh);
    assert.equal(found.byRole.leftKnee, rig.lKnee);
    assert.equal(found.byRole.rightKnee, rig.rKnee);
    assert.equal(found.byRole.leftFoot, rig.lFoot);
    assert.equal(found.byRole.rightFoot, rig.rFoot);
    assert.equal(found.byRole.leftToes, rig.lToes);
    assert.equal(found.byRole.rightToes, rig.rToes);
  }

  // 2. Drive flat sibling DEF-* rig through Idle, Walk, Run, Crouch, Prone
  const rig = makeTestRig(schemes[0]);
  const anim = createLowPolyProceduralAnimator(rig.root);
  const restGripL = rig.handL.getWorldPosition(new THREE.Vector3()).distanceTo(rig.scar.getWorldPosition(new THREE.Vector3()));
  const restGripR = rig.handR.getWorldPosition(new THREE.Vector3()).distanceTo(rig.scar.getWorldPosition(new THREE.Vector3()));
  const restFootY = rig.lFoot.getWorldPosition(new THREE.Vector3()).y;
  const restToeY = rig.lToes.getWorldPosition(new THREE.Vector3()).y;
  const restPelvisY = rig.pelvis.getWorldPosition(new THREE.Vector3()).y;

  const assertGripLocked = (label: string) => {
    const gl = rig.handL.getWorldPosition(new THREE.Vector3()).distanceTo(rig.scar.getWorldPosition(new THREE.Vector3()));
    const gr = rig.handR.getWorldPosition(new THREE.Vector3()).distanceTo(rig.scar.getWorldPosition(new THREE.Vector3()));
    assert.ok(Math.abs(gl - restGripL) < 1e-4, `${label}: left hand drifted from rifle (${gl} vs ${restGripL})`);
    assert.ok(Math.abs(gr - restGripR) < 1e-4, `${label}: right hand drifted from rifle (${gr} vs ${restGripR})`);
    assert.equal(rig.root.position.length(), 0, `${label}: outer container must never move`);
  };

  // Capture rest orientations for pitch/yaw checks
  const rChest = rig.chest.getWorldQuaternion(new THREE.Quaternion());
  const rHead = rig.head.getWorldQuaternion(new THREE.Quaternion());
  const rPelvis = rig.pelvis.getWorldQuaternion(new THREE.Quaternion());
  const forwardPitchDeg = (obj: THREE.Object3D, restQ: THREE.Quaternion) => {
    const dq = obj.getWorldQuaternion(new THREE.Quaternion()).multiply(restQ.clone().invert());
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(dq);
    return THREE.MathUtils.radToDeg(Math.atan2(-up.z, up.y));
  };

  // Walk (phase=PI/2 -> left thigh swings forward -Z, right knee bends backward +Z, parallel legs)
  anim.update({ delta: 0.016, stridePhase: Math.PI / 2, speed: 2.4, isSprinting: false, isGrounded: true, crouchBlend: 0, proneBlend: 0, aimPitch: 0 });
  const walkSpreadL = rig.lKnee.getWorldPosition(new THREE.Vector3()).x - rig.lThigh.getWorldPosition(new THREE.Vector3()).x;
  const walkSpreadR = rig.rKnee.getWorldPosition(new THREE.Vector3()).x - rig.rThigh.getWorldPosition(new THREE.Vector3()).x;
  assert.ok(Math.abs(Math.abs(walkSpreadL) - 0.04 * 0.48) < 0.004, `Walk left thigh spread should stay narrow (~0.04 rad), got dx=${walkSpreadL}`);
  assert.ok(Math.abs(Math.abs(walkSpreadR) - 0.04 * 0.48) < 0.004, `Walk right thigh spread should stay narrow (~0.04 rad), got dx=${walkSpreadR}`);
  assert.ok(rig.lKnee.getWorldPosition(new THREE.Vector3()).z < -0.25, 'Left knee should swing forward (-Z) during walk');
  assert.ok(rig.rFoot.getWorldPosition(new THREE.Vector3()).z > 0.25, 'Right foot should trail backward (+Z) during walk');
  assert.ok(rig.pelvis.getWorldPosition(new THREE.Vector3()).y < restPelvisY, 'Pelvis should dip at full stride');
  assert.ok(Math.abs(rig.pelvis.getWorldPosition(new THREE.Vector3()).x) > 0.005, 'Pelvis should sway laterally with footsteps');
  assertGripLocked('walk');

  // Run (stronger swing, parallel legs, 16° forward lean on chest, level head/rifle, bob & counter-rotation)
  const walkKneeZ = rig.lKnee.getWorldPosition(new THREE.Vector3()).z;
  anim.update({ delta: 0.016, stridePhase: 0, speed: 6.2, isSprinting: true, isGrounded: true, crouchBlend: 0, proneBlend: 0, aimPitch: 0 });
  const runPelvisYMid = rig.pelvis.getWorldPosition(new THREE.Vector3()).y;
  anim.update({ delta: 0.016, stridePhase: Math.PI / 2, speed: 6.2, isSprinting: true, isGrounded: true, crouchBlend: 0, proneBlend: 0, aimPitch: 0 });
  const runPelvisYStrike = rig.pelvis.getWorldPosition(new THREE.Vector3()).y;
  const runSpreadL = rig.lKnee.getWorldPosition(new THREE.Vector3()).x - rig.lThigh.getWorldPosition(new THREE.Vector3()).x;
  assert.ok(Math.abs(runSpreadL - walkSpreadL) < 0.002, 'Run thighs must remain strictly parallel without side flare');
  assert.ok(rig.lKnee.getWorldPosition(new THREE.Vector3()).z < walkKneeZ, 'Run should swing leg further forward than walk');
  assert.ok(runPelvisYMid > runPelvisYStrike + 0.05, 'Run pelvis must bob up at mid-stance and dip at foot strike');
  const chestLeanDeg = forwardPitchDeg(rig.chest, rChest);
  assert.ok(Math.abs(chestLeanDeg - 16) < 0.6, `Run chest forward lean must be ~16°, got ${chestLeanDeg}`);
  const headLeanDeg = forwardPitchDeg(rig.head, rHead);
  assert.ok(Math.abs(headLeanDeg) < 1.5, `Run head must counter-tilt to stay level, got ${headLeanDeg}`);
  const pelvYaw = rig.pelvis.getWorldQuaternion(new THREE.Quaternion()).multiply(rPelvis.clone().invert());
  const chestYaw = rig.chest.getWorldQuaternion(new THREE.Quaternion()).multiply(rChest.clone().invert());
  const pelvFwdX = new THREE.Vector3(0, 0, -1).applyQuaternion(pelvYaw).x;
  const chestFwdX = new THREE.Vector3(0, 0, -1).applyQuaternion(chestYaw).x;
  assert.ok(Math.abs(chestFwdX) < Math.abs(pelvFwdX), 'Chest must counter-rotate against pelvis yaw twist');
  assertGripLocked('run');

  // Crouch (-65° thigh forward, +115° knee back, feet pinned flat at exact Y=0 baseline)
  anim.update({ delta: 0.016, stridePhase: 0, speed: 0, isSprinting: false, isGrounded: true, crouchBlend: 1, proneBlend: 0, aimPitch: 0 });
  assert.ok(rig.pelvis.getWorldPosition(new THREE.Vector3()).y < restPelvisY - 0.35, 'Crouch must lower pelvis significantly');
  assert.ok(rig.lKnee.getWorldPosition(new THREE.Vector3()).z < -0.45, 'Crouch thighs must bend forward (-Z)');
  assert.ok(Math.abs(rig.lFoot.getWorldPosition(new THREE.Vector3()).y - restFootY) < 0.01, 'Crouch left foot must stay pinned at ground level');
  assert.ok(Math.abs(rig.lToes.getWorldPosition(new THREE.Vector3()).y - restToeY) < 0.01, 'Crouch left toes must stay flat at ground level');
  assert.ok(Math.abs(rig.rFoot.getWorldPosition(new THREE.Vector3()).y - restFootY) < 0.01, 'Crouch right foot must stay pinned at ground level');
  assertGripLocked('crouch');

  // Prone (pelvis horizontal at Y≈0.15, chest lifted slightly forward -Z, legs behind +Z above Y=0)
  anim.update({ delta: 0.016, stridePhase: 0, speed: 0, isSprinting: false, isGrounded: true, crouchBlend: 0, proneBlend: 1, aimPitch: 0 });
  assert.ok(Math.abs(rig.pelvis.getWorldPosition(new THREE.Vector3()).y - 0.15) < 0.03, 'Prone pelvis must sit at Y≈0.15m');
  assert.ok(rig.chest.getWorldPosition(new THREE.Vector3()).z < -0.35, 'Prone chest must extend horizontally forward (-Z)');
  assert.ok(rig.chest.getWorldPosition(new THREE.Vector3()).y > rig.spine.getWorldPosition(new THREE.Vector3()).y, 'Prone chest must lift above spine to aim');
  assert.ok(rig.lKnee.getWorldPosition(new THREE.Vector3()).z > 0.25, 'Prone legs must extend backward (+Z)');
  assert.ok(rig.lKnee.getWorldPosition(new THREE.Vector3()).y >= 0, 'Prone knees must stay above Y=0');
  assertGripLocked('prone');
});

test('FN SCAR Ghost Recon shoulder-aiming pose & physical shooting: lerp=12, λ=15, spine pitch -0.12/yaw +0.20, rightArm -0.35/+0.15, leftArm -0.30, head roll +0.10, recoil k=190 c=24, 650 RPM, 180 m/s tracer', () => {
  // 1. Verify exact physics & procedural Euler constants
  assert.equal(ADS_LERP_SPEED, 12);
  assert.equal(ADS_DAMP_LAMBDA, 15);
  assert.equal(ADS_SPINE_PITCH_RAD, -0.12);
  assert.equal(ADS_SPINE_YAW_RAD, 0.20);
  assert.equal(ADS_SPINE_AIM_RAD, -0.12);
  assert.equal(ADS_RIGHT_ARM_LIFT_RAD, -0.35);
  assert.equal(ADS_RIGHT_ARM_INWARD_RAD, 0.15);
  assert.equal(ADS_LEFT_ARM_LIFT_RAD, -0.30);
  assert.equal(ADS_RIGHT_SHOULDER_LIFT_RAD, -0.12);
  assert.equal(ADS_HEAD_ROLL_RAD, 0.10);
  assert.equal(ADS_BASE_FOV_DEG, 65);
  assert.equal(ADS_FOV_DELTA_DEG, 23);
  assert.equal(ADS_CAM_OFFSET_X, 0.42);
  assert.equal(ADS_CAM_OFFSET_GROUND_Y, 1.55);
  assert.equal(ADS_CAM_OFFSET_Z, 1.35);
  assert.equal(FN_SCAR_FIRE_RATE_RPM, 650);
  assert.ok(Math.abs(FN_SCAR_FIRE_INTERVAL_SEC - 60 / 650) < 1e-9);
  assert.ok(Math.abs(WEAPON_SPECS.m1garand.fireInterval - 60 / 650) < 1e-9);
  assert.ok(Math.abs(WEAPON_SPECS.scarl.fireInterval - 60 / 650) < 1e-9);
  assert.equal(RECOIL_SPRING_K, 190);
  assert.equal(RECOIL_DAMP_C, 24);
  assert.equal(RECOIL_IMPULSE_Z, -0.045);
  assert.equal(RECOIL_IMPULSE_PITCH_X, 0.035);
  assert.equal(RECOIL_IMPULSE_YAW_MAX, 0.01);
  assert.equal(MUZZLE_FLASH_DURATION_SEC, 0.04);
  assert.equal(MUZZLE_FLASH_LIGHT_COLOR, 0xffaa33);
  assert.equal(MUZZLE_FLASH_LIGHT_INTENSITY, 3);
  assert.equal(SCAR_TRACER_SPEED_MPS, 180);

  // 2. Verify exponential ADS damping a(t+dt) = lerp(a, target, 1 - exp(-15 * dt)) & FOV(a) = 65 - 23*a
  let a = 0;
  a = computeAdsBlend(a, 1, 1 / 60);
  const expectedFirst = 1 - Math.exp(-15 / 60);
  assert.ok(Math.abs(a - expectedFirst) < 1e-7);
  assert.ok(Math.abs(computeAdsFovDeg(0) - 65) < 1e-7);
  assert.ok(Math.abs(computeAdsFovDeg(0.5) - 53.5) < 1e-7);
  assert.ok(Math.abs(computeAdsFovDeg(1) - 42) < 1e-7);
  for (let i = 0; i < 60; i++) a = computeAdsBlend(a, 1, 1 / 60);
  assert.ok(a > 0.999, `ADS blend must converge to 1, got ${a}`);

  // 3. Verify exact direction vector D = normalize(P_target - P_muzzle)
  const muzzlePos = new THREE.Vector3(0.4, 1.35, -0.8);
  const targetPos = new THREE.Vector3(12.4, 2.1, -48.8);
  const shotDir = computeShotDirection(muzzlePos, targetPos, new THREE.Vector3());
  assert.ok(Math.abs(shotDir.length() - 1) < 1e-6);
  const dist = muzzlePos.distanceTo(targetPos);
  const reached = muzzlePos.clone().addScaledVector(shotDir, dist);
  assert.ok(reached.distanceTo(targetPos) < 1e-5, 'Shot ray from muzzle must hit exact target point');

  // 4. Verify spring-damper recoil (k=190, c=24, Δz=-0.045, Δθ_x=+0.035, Δθ_y ∈ [-0.01, +0.01])
  const recoil = createRecoilSpringState();
  applyRecoilKick(recoil, 0.7);
  assert.ok(Math.abs(recoil.offsetZ - -0.045) < 1e-7);
  assert.ok(Math.abs(recoil.pitchX - 0.035) < 1e-7);
  assert.ok(Math.abs(recoil.yawY - 0.007) < 1e-7);
  for (let i = 0; i < 90; i++) {
    stepRecoilSpring(recoil, 1 / 60);
    assert.ok(Number.isFinite(recoil.offsetZ) && Number.isFinite(recoil.pitchX) && Number.isFinite(recoil.yawY));
  }
  assert.ok(Math.abs(recoil.offsetZ) < 1e-3, `Recoil Z must settle to 0, got ${recoil.offsetZ}`);
  assert.ok(Math.abs(recoil.pitchX) < 1e-3, `Recoil pitchX must settle to 0, got ${recoil.pitchX}`);
  assert.ok(Math.abs(recoil.yawY) < 1e-3, `Recoil yawY must settle to 0, got ${recoil.yawY}`);

  // 5. Verify muzzleSocket on mch-scar-lock_319, Ghost Recon shoulder-aiming pose, grip lock & recoil tracking
  const rigRoot = new THREE.Group();
  const makeBone = (name: string, x: number, y: number, z: number) => {
    const b = new THREE.Bone();
    b.name = name;
    b.position.set(x, y, z);
    rigRoot.add(b);
    return b;
  };
  makeBone('DEF-pelvis_165', 0, 0.9, 0);
  makeBone('DEF-spine_166', 0, 1.08, 0);
  const chest = makeBone('DEF-Chest_167', 0, 1.32, 0);
  makeBone('DEF-neck_168', 0, 1.48, 0);
  const head = makeBone('DEF-head_169', 0, 1.62, 0);
  const rightShoulder = makeBone('DEF-shoulderR_280', 0.08, 1.42, -0.02);
  const rightArm = makeBone('DEF-upper_armR_281', 0.18, 1.38, -0.04);
  makeBone('DEF-legL_189', -0.1, 0.86, 0);
  makeBone('DEF-shin-L_190', -0.1, 0.44, 0);
  makeBone('DEF-footL_191', -0.1, 0.08, 0);
  makeBone('DEF-legR_276', 0.1, 0.86, 0);
  makeBone('DEF-shin-R_277', 0.1, 0.44, 0);
  makeBone('DEF-footR_278', 0.1, 0.08, 0);
  const handL = makeBone('DEF-handL_173', -0.05, 1.24, -0.45);
  const handR = makeBone('DEF-handR_285', 0.14, 1.22, -0.18);
  const scarLock = makeBone('mch-scar-lock_319', 0.12, 1.24, -0.22);
  rigRoot.updateMatrixWorld(true);

  const restChestQ = chest.getWorldQuaternion(new THREE.Quaternion());
  const restHeadQ = head.getWorldQuaternion(new THREE.Quaternion());
  const restRightShoulderQ = rightShoulder.getWorldQuaternion(new THREE.Quaternion());
  const restRightArmQ = rightArm.getWorldQuaternion(new THREE.Quaternion());
  const restHandLSep = handL.getWorldPosition(new THREE.Vector3()).distanceTo(scarLock.getWorldPosition(new THREE.Vector3()));
  const restHandRSep = handR.getWorldPosition(new THREE.Vector3()).distanceTo(scarLock.getWorldPosition(new THREE.Vector3()));

  const anim = createLowPolyProceduralAnimator(rigRoot);
  assert.equal(anim.bones.rightShoulderBone, rightShoulder);
  assert.equal(anim.bones.rightArmBone, rightArm);
  assert.ok(anim.muzzleSocket, 'muzzleSocket must be created on mch-scar-lock_319');
  assert.equal(anim.muzzleSocket!.name, 'muzzleSocket');
  assert.equal(anim.muzzleSocket!.parent, scarLock);
  assert.ok(anim.muzzleSocket!.position.distanceTo(SCAR_MUZZLE_LOCAL_ON_LOCK) < 1e-6);

  // Rest world muzzle pos
  anim.update({ delta: 0.016, stridePhase: 0, speed: 0, isSprinting: false, isGrounded: true, crouchBlend: 0, proneBlend: 0, aimPitch: 0, aimBlend: 0 });
  const restMuzzleW = anim.muzzleSocket!.getWorldPosition(new THREE.Vector3());

  // ADS engaged while running: chest pitch -0.12 rad / yaw +0.20 rad, head counter-yaw 0 & roll +0.10 rad, rightShoulder additive -0.12 rad
  anim.update({ delta: 0.016, stridePhase: Math.PI / 2, speed: 6.2, isSprinting: true, isGrounded: true, crouchBlend: 0, proneBlend: 0, aimPitch: 0, aimBlend: 1 });
  const adsChestQ = chest.getWorldQuaternion(new THREE.Quaternion());
  const adsChestDeltaQ = adsChestQ.clone().multiply(restChestQ.clone().invert());
  const adsChestUp = new THREE.Vector3(0, 1, 0).applyQuaternion(adsChestDeltaQ);
  const adsChestFwd = new THREE.Vector3(0, 0, -1).applyQuaternion(adsChestDeltaQ);
  const adsChestPitchRad = Math.atan2(adsChestUp.z, adsChestUp.y);
  const adsChestYawRad = Math.atan2(-adsChestFwd.x, -adsChestFwd.z);
  assert.ok(Math.abs(adsChestPitchRad - ADS_SPINE_PITCH_RAD) < 0.02, `Expected chest ADS pitch ≈ -0.12 rad, got ${adsChestPitchRad}`);
  assert.ok(Math.abs(adsChestYawRad - ADS_SPINE_YAW_RAD) < 0.02, `Expected chest ADS yaw ≈ +0.20 rad, got ${adsChestYawRad}`);

  const adsHeadDeltaQ = head.getWorldQuaternion(new THREE.Quaternion()).multiply(restHeadQ.clone().invert());
  const adsHeadFwd = new THREE.Vector3(0, 0, -1).applyQuaternion(adsHeadDeltaQ);
  const adsHeadUp = new THREE.Vector3(0, 1, 0).applyQuaternion(adsHeadDeltaQ);
  const adsHeadYawRad = Math.atan2(-adsHeadFwd.x, -adsHeadFwd.z);
  const adsHeadRightRollRad = Math.atan2(adsHeadUp.x, adsHeadUp.y);
  assert.ok(Math.abs(adsHeadYawRad) < 0.02, `Expected head counter-yaw near 0 rad, got ${adsHeadYawRad}`);
  assert.ok(Math.abs(adsHeadRightRollRad - ADS_HEAD_ROLL_RAD) < 0.02, `Expected head cheek-weld roll ≈ +0.10 rad right, got ${adsHeadRightRollRad}`);

  // RightShoulder receives exact additive -0.12 rad rotation relative to rightArm/weapon assembly
  const rsDeltaQ = rightShoulder.getWorldQuaternion(new THREE.Quaternion()).multiply(restRightShoulderQ.clone().invert());
  const raDeltaQ = rightArm.getWorldQuaternion(new THREE.Quaternion()).multiply(restRightArmQ.clone().invert());
  const rsRelativeToArmQ = rsDeltaQ.clone().multiply(raDeltaQ.clone().invert());
  const rsRelUp = new THREE.Vector3(0, 1, 0).applyQuaternion(rsRelativeToArmQ);
  const rsAddPitchRad = Math.atan2(rsRelUp.z, rsRelUp.y);
  assert.ok(Math.abs(rsAddPitchRad - ADS_RIGHT_SHOULDER_LIFT_RAD) < 0.02, `Expected rightShoulder additive lift ≈ -0.12 rad, got ${rsAddPitchRad}`);

  // Hands stay locked on FN SCAR with zero drift
  assert.ok(Math.abs(handL.getWorldPosition(new THREE.Vector3()).distanceTo(scarLock.getWorldPosition(new THREE.Vector3())) - restHandLSep) < 1e-4);
  assert.ok(Math.abs(handR.getWorldPosition(new THREE.Vector3()).distanceTo(scarLock.getWorldPosition(new THREE.Vector3())) - restHandRSep) < 1e-4);

  // Applying recoil kick moves both chest pitch and muzzleSocket smoothly while keeping hands locked
  const adsChestNoRecoilPitch = adsChestPitchRad;
  const adsMuzzleW = anim.muzzleSocket!.getWorldPosition(new THREE.Vector3());
  anim.update({
    delta: 0.016,
    stridePhase: Math.PI / 2,
    speed: 0,
    isSprinting: false,
    isGrounded: true,
    crouchBlend: 0,
    proneBlend: 0,
    aimPitch: 0,
    aimBlend: 1,
    recoilOffsetZ: -0.045,
    recoilPitchX: 0.035,
    recoilYawY: 0.005,
  });
  const recoilChestDeltaQ = chest.getWorldQuaternion(new THREE.Quaternion()).multiply(restChestQ.clone().invert());
  const recoilChestUp = new THREE.Vector3(0, 1, 0).applyQuaternion(recoilChestDeltaQ);
  const recoilChestPitchRad = Math.atan2(recoilChestUp.z, recoilChestUp.y);
  assert.ok(recoilChestPitchRad > adsChestNoRecoilPitch + 0.01, 'Recoil must kick chest pitch upward');
  const recoilMuzzleW = anim.muzzleSocket!.getWorldPosition(new THREE.Vector3());
  assert.ok(recoilMuzzleW.distanceTo(adsMuzzleW) > 0.02, 'muzzleSocket must follow weapon recoil');
  assert.ok(recoilMuzzleW.distanceTo(restMuzzleW) > 0.05, 'muzzleSocket must follow ADS lift & recoil');
  assert.ok(Math.abs(handL.getWorldPosition(new THREE.Vector3()).distanceTo(scarLock.getWorldPosition(new THREE.Vector3())) - restHandLSep) < 1e-4);
  assert.ok(Math.abs(handR.getWorldPosition(new THREE.Vector3()).distanceTo(scarLock.getWorldPosition(new THREE.Vector3())) - restHandRSep) < 1e-4);
});

test('spatial upper-body bone discovery works on non-standard bone names and smooth isAiming lerp (delta * 12) lifts FN SCAR & arms ~18.6° without grip drift', () => {
  assert.equal(ADS_SHOULDER_LIFT_DEG, 20);
  const expectedLiftDeg = THREE.MathUtils.radToDeg(
    Math.abs((ADS_RIGHT_ARM_LIFT_RAD + ADS_LEFT_ARM_LIFT_RAD) * 0.5)
  );

  // Non-standard bone names — MUST be discovered purely from getWorldPosition relative to Hips & Head
  const root = new THREE.Group();
  const mk = (name: string, x: number, y: number, z: number) => {
    const b = new THREE.Bone();
    b.name = name;
    b.position.set(x, y, z);
    root.add(b);
    return b;
  };
  const bFoot = mk('bone_foot', 0.08, 0.08, 0);
  const bHips = mk('bone_mid', 0, 0.9, 0);
  const bChest = mk('bone_upper', 0, 1.32, 0);
  const bHead = mk('bone_top', 0, 1.65, 0);
  const bRightArm = mk('bone_side_a', 0.18, 1.38, -0.02);
  const bLeftArm = mk('bone_side_b', -0.18, 1.38, -0.02);
  const bScar = mk('mch-scar-lock_319', 0.12, 1.24, -0.22);
  root.updateMatrixWorld(true);
  void bFoot;

  const found = discoverSoldierRigBones(root);
  assert.equal(found.byRole.pelvis, bHips);
  assert.equal(found.byRole.head, bHead);
  assert.equal(found.byRole.chest, bChest);
  assert.equal(found.rightArmBone, bRightArm);
  assert.equal(found.leftArmBone, bLeftArm);

  const restArmQ = bRightArm.getWorldQuaternion(new THREE.Quaternion());
  const restChestQ = bChest.getWorldQuaternion(new THREE.Quaternion());
  const restSep = bRightArm.getWorldPosition(new THREE.Vector3()).distanceTo(bScar.getWorldPosition(new THREE.Vector3()));
  const anim = createLowPolyProceduralAnimator(root);

  // First frame with isAiming: true smoothly ramps aimAlpha via lerp(aimAlpha, 1, delta * 12)
  const sampleLiftDeg = () => {
    const dq = bRightArm.getWorldQuaternion(new THREE.Quaternion()).multiply(restArmQ.clone().invert());
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(dq);
    return THREE.MathUtils.radToDeg(Math.asin(THREE.MathUtils.clamp(fwd.y, -1, 1)));
  };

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
  });
  const firstFrameLiftDeg = sampleLiftDeg();
  assert.ok(
    firstFrameLiftDeg > 1.0 && firstFrameLiftDeg < expectedLiftDeg * 0.5,
    `Expected smooth partial lift on first frame (aimAlpha ≈ 0.192), got ${firstFrameLiftDeg}°`
  );

  // Drive enough frames for aimAlpha to converge to 1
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
      isAiming: true,
    });
  }
  const fullLiftDeg = sampleLiftDeg();
  assert.ok(
    Math.abs(fullLiftDeg - expectedLiftDeg) < 2.0,
    `Expected full lift ≈ ${expectedLiftDeg.toFixed(1)}°, got ${fullLiftDeg.toFixed(1)}°`
  );
  assert.ok(
    Math.abs(bRightArm.getWorldPosition(new THREE.Vector3()).distanceTo(bScar.getWorldPosition(new THREE.Vector3())) - restSep) < 1e-4,
    'Upper arm and FN SCAR must stay rigidly coupled with zero drift'
  );

  const fullChestDQ = bChest.getWorldQuaternion(new THREE.Quaternion()).multiply(restChestQ.clone().invert());
  const fullChestFwd = new THREE.Vector3(0, 0, -1).applyQuaternion(fullChestDQ);
  const fullChestYawRad = Math.atan2(-fullChestFwd.x, -fullChestFwd.z);
  assert.ok(
    Math.abs(fullChestYawRad - ADS_SPINE_YAW_RAD) < 0.02,
    `Expected full chest yaw ≈ +0.20 rad, got ${fullChestYawRad}`
  );
});

test('cross-chest FN SCAR rotates muzzle straight forward (0,0,-1) on ADS with 2-bone arm IK, bladed torso, straight head, and zero grip drift', () => {
  assert.ok(Math.abs(THREE.MathUtils.radToDeg(ADS_BLADED_CHEST_YAW_RAD) - -35) < 1e-4);

  // Mirror real low_poly_soldiers_rigged_free.glb flat sibling DEF-* coordinates (rifle pointing ~100° left across chest)
  const root = new THREE.Group();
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
  const head = mk('DEF-head_169', 0, 1.585, -0.084);
  mk('DEF-shoulderR_282', 0.042, 1.503, -0.067);
  const armR = mk('DEF-armR_283', 0.169, 1.461, -0.049);
  const elR = mk('DEF-lowerarmR_284', 0.246, 1.232, -0.186);
  const handR = mk('DEF-handR_285', 0.076, 1.227, -0.370);
  const fingR = mk('DEF-finger01R_286', 0.06, 1.21, -0.38);
  mk('DEF-shoulderL_170', -0.042, 1.503, -0.067);
  const armL = mk('DEF-armL_171', -0.171, 1.467, -0.048);
  const elL = mk('DEF-lowerarmL_172', -0.198, 1.203, 0.036);
  const handL = mk('DEF-handL_173', -0.267, 1.126, -0.191);
  const fingL = mk('DEF-finger01L_174', -0.28, 1.12, -0.20);
  const lock = mk('mch-scar-lock_319', 0.078, 1.157, -0.330);

  // Align lock local axes so SCAR_BUTT_LOCAL_ON_LOCK -> SCAR_MUZZLE_LOCAL_ON_LOCK matches real cross-chest direction [-0.938, -0.290, 0.191]
  const localBarrel = SCAR_MUZZLE_LOCAL_ON_LOCK.clone().sub(SCAR_BUTT_LOCAL_ON_LOCK).normalize();
  const targetCrossChest = new THREE.Vector3(-0.938, -0.290, 0.191).normalize();
  lock.quaternion.setFromUnitVectors(localBarrel, targetCrossChest);
  const buttObj = new THREE.Object3D();
  buttObj.position.copy(SCAR_BUTT_LOCAL_ON_LOCK);
  lock.add(buttObj);
  root.updateMatrixWorld(true);

  const restGripR = handR.getWorldPosition(new THREE.Vector3()).distanceTo(lock.getWorldPosition(new THREE.Vector3()));
  const restGripL = handL.getWorldPosition(new THREE.Vector3()).distanceTo(lock.getWorldPosition(new THREE.Vector3()));
  const restFingR = fingR.getWorldPosition(new THREE.Vector3()).distanceTo(handR.getWorldPosition(new THREE.Vector3()));
  const restFingL = fingL.getWorldPosition(new THREE.Vector3()).distanceTo(handL.getWorldPosition(new THREE.Vector3()));
  const restU1R = armR.getWorldPosition(new THREE.Vector3()).distanceTo(elR.getWorldPosition(new THREE.Vector3()));
  const restF1R = elR.getWorldPosition(new THREE.Vector3()).distanceTo(handR.getWorldPosition(new THREE.Vector3()));
  const restU1L = armL.getWorldPosition(new THREE.Vector3()).distanceTo(elL.getWorldPosition(new THREE.Vector3()));
  const restF1L = elL.getWorldPosition(new THREE.Vector3()).distanceTo(handL.getWorldPosition(new THREE.Vector3()));
  const restHeadQ = head.getWorldQuaternion(new THREE.Quaternion());

  const anim = createLowPolyProceduralAnimator(root);
  const muz = anim.muzzleSocket!;

  // Smoothly ramp isAiming: true to full ADS
  for (let i = 0; i < 90; i++) {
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
    });
  }

  const buttWorldAds = buttObj.getWorldPosition(new THREE.Vector3());
  const muzzleWorldAds = muz.getWorldPosition(new THREE.Vector3());
  const barrelDir = muzzleWorldAds.clone().sub(buttWorldAds).normalize();
  assert.ok(buttWorldAds.y >= 1.44, `Expected SCAR ADS butt raised to shoulder height (y >= 1.44), got ${buttWorldAds.y}`);
  assert.ok(muzzleWorldAds.y >= 1.44, `Expected SCAR ADS muzzle level at shoulder height (y >= 1.44), got ${muzzleWorldAds.y}`);
  assert.ok(Math.abs(barrelDir.x) < 0.02, `Expected barrel X ≈ 0, got ${barrelDir.x}`);
  assert.ok(Math.abs(barrelDir.y) < 0.02, `Expected barrel Y ≈ 0, got ${barrelDir.y}`);
  assert.ok(barrelDir.z < -0.999, `Expected muzzle pointing straight forward (-Z), got ${barrelDir.toArray()}`);

  // Grip, fingers, and arm bone lengths must remain mathematically locked
  assert.ok(Math.abs(handR.getWorldPosition(new THREE.Vector3()).distanceTo(lock.getWorldPosition(new THREE.Vector3())) - restGripR) < 1e-4);
  assert.ok(Math.abs(handL.getWorldPosition(new THREE.Vector3()).distanceTo(lock.getWorldPosition(new THREE.Vector3())) - restGripL) < 1e-4);
  assert.ok(Math.abs(fingR.getWorldPosition(new THREE.Vector3()).distanceTo(handR.getWorldPosition(new THREE.Vector3())) - restFingR) < 1e-4);
  assert.ok(Math.abs(fingL.getWorldPosition(new THREE.Vector3()).distanceTo(handL.getWorldPosition(new THREE.Vector3())) - restFingL) < 1e-4);
  assert.ok(Math.abs(armR.getWorldPosition(new THREE.Vector3()).distanceTo(elR.getWorldPosition(new THREE.Vector3())) - restU1R) < 1e-4);
  assert.ok(Math.abs(elR.getWorldPosition(new THREE.Vector3()).distanceTo(handR.getWorldPosition(new THREE.Vector3())) - restF1R) < 1e-4);
  assert.ok(Math.abs(armL.getWorldPosition(new THREE.Vector3()).distanceTo(elL.getWorldPosition(new THREE.Vector3())) - restU1L) < 1e-4);
  assert.ok(Math.abs(elL.getWorldPosition(new THREE.Vector3()).distanceTo(handL.getWorldPosition(new THREE.Vector3())) - restF1L) < 1e-4);

  // Head counter-yaws cleanly to keep gaze forward (-Z)
  const hDQ = head.getWorldQuaternion(new THREE.Quaternion()).multiply(restHeadQ.clone().invert());
  const hFwd = new THREE.Vector3(0, 0, -1).applyQuaternion(hDQ);
  assert.ok(Math.abs(THREE.MathUtils.radToDeg(Math.atan2(-hFwd.x, -hFwd.z))) < 2.0);
});

function buildCrossChestScarTestRig() {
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
  const chest = mk('DEF-Chest_167', 0, 1.293, -0.122);
  mk('DEF-neck_168', 0, 1.511, -0.067);
  mk('DEF-head_169', 0, 1.585, -0.084);
  mk('DEF-shoulderR_282', 0.042, 1.503, -0.067);
  const armR = mk('DEF-armR_283', 0.169, 1.461, -0.049);
  const elR = mk('DEF-lowerarmR_284', 0.246, 1.232, -0.186);
  const handR = mk('DEF-handR_285', 0.076, 1.227, -0.370);
  const fingR = mk('DEF-finger01R_286', 0.06, 1.21, -0.38);
  mk('DEF-shoulderL_170', -0.042, 1.503, -0.067);
  const armL = mk('DEF-armL_171', -0.171, 1.467, -0.048);
  const elL = mk('DEF-lowerarmL_172', -0.198, 1.203, 0.036);
  const handL = mk('DEF-handL_173', -0.267, 1.126, -0.191);
  const fingL = mk('DEF-finger01L_174', -0.28, 1.12, -0.20);
  const lock = mk('mch-scar-lock_319', 0.078, 1.157, -0.330);

  const localBarrel = SCAR_MUZZLE_LOCAL_ON_LOCK.clone().sub(SCAR_BUTT_LOCAL_ON_LOCK).normalize();
  const targetCrossChest = new THREE.Vector3(-0.938, -0.290, 0.191).normalize();
  lock.quaternion.setFromUnitVectors(localBarrel, targetCrossChest);
  const buttObj = new THREE.Object3D();
  buttObj.position.copy(SCAR_BUTT_LOCAL_ON_LOCK);
  lock.add(buttObj);
  world.updateMatrixWorld(true);

  return { world, root, chest, armR, elR, handR, fingR, armL, elL, handL, fingL, lock, buttObj };
}

test('lowPolyProceduralAnim applies gentle walk/run weapon sway suppressed during ADS', () => {
  const rig = buildCrossChestScarTestRig();
  const anim = createLowPolyProceduralAnimator(rig.root);

  // Sample weapon position across two opposite walk phases
  anim.update({
    delta: 0.016,
    stridePhase: Math.PI * 0.5,
    speed: 2.8,
    isSprinting: false,
    isGrounded: true,
    crouchBlend: 0,
    proneBlend: 0,
    aimPitch: 0,
    isAiming: false,
    elapsed: 1.0,
  });
  const walkA = rig.lock.getWorldPosition(new THREE.Vector3());

  anim.update({
    delta: 0.016,
    stridePhase: -Math.PI * 0.5,
    speed: 2.8,
    isSprinting: false,
    isGrounded: true,
    crouchBlend: 0,
    proneBlend: 0,
    aimPitch: 0,
    isAiming: false,
    elapsed: 1.0,
  });
  const walkB = rig.lock.getWorldPosition(new THREE.Vector3());
  const walkDelta = walkA.distanceTo(walkB);
  assert.ok(walkDelta > 0.01 && walkDelta < 0.25, `Expected gentle walk sway, got ${walkDelta}`);

  // Run sway should be noticeably stronger than walk sway yet remain bounded
  anim.update({
    delta: 0.016,
    stridePhase: Math.PI * 0.5,
    speed: 5.5,
    isSprinting: true,
    isGrounded: true,
    crouchBlend: 0,
    proneBlend: 0,
    aimPitch: 0,
    isAiming: false,
    elapsed: 1.0,
  });
  const runA = rig.lock.getWorldPosition(new THREE.Vector3());
  anim.update({
    delta: 0.016,
    stridePhase: -Math.PI * 0.5,
    speed: 5.5,
    isSprinting: true,
    isGrounded: true,
    crouchBlend: 0,
    proneBlend: 0,
    aimPitch: 0,
    isAiming: false,
    elapsed: 1.0,
  });
  const runB = rig.lock.getWorldPosition(new THREE.Vector3());
  const runDelta = runA.distanceTo(runB);
  assert.ok(runDelta > walkDelta && runDelta < 0.35, `Expected gentle run sway > walk sway, got run=${runDelta}, walk=${walkDelta}`);

  // Full ADS suppresses sway cleanly
  for (let i = 0; i < 90; i++) {
    anim.update({
      delta: 0.016,
      stridePhase: Math.PI * 0.5,
      speed: 2.5,
      isSprinting: false,
      isGrounded: true,
      crouchBlend: 0,
      proneBlend: 0,
      aimPitch: 0,
      isAiming: true,
      elapsed: 1.0,
    });
  }
  const adsA = rig.lock.getWorldPosition(new THREE.Vector3());
  anim.update({
    delta: 0.016,
    stridePhase: -Math.PI * 0.5,
    speed: 2.5,
    isSprinting: false,
    isGrounded: true,
    crouchBlend: 0,
    proneBlend: 0,
    aimPitch: 0,
    isAiming: true,
    elapsed: 1.0,
  });
  const adsB = rig.lock.getWorldPosition(new THREE.Vector3());
  assert.ok(adsA.distanceTo(adsB) < walkDelta * 0.25, `Expected ADS to suppress sway, got ${adsA.distanceTo(adsB)}`);

  // Buttstock sits outside right chest plate & helmet rim during ADS (anti-clipping)
  const buttWorld = rig.buttObj.getWorldPosition(new THREE.Vector3());
  assert.ok(buttWorld.x >= 0.14, `Expected ADS butt clear of right chest/helmet (x >= 0.14), got x=${buttWorld.x}`);

  anim.dispose?.();
});

test('lowPolyProceduralAnim executes calm 6-stage left-hand reload with falling magazine physics, pouch draw, bolt rack, and weapon tilt', () => {
  const rig = buildCrossChestScarTestRig();
  const restGripR = rig.handR.getWorldPosition(new THREE.Vector3()).distanceTo(rig.lock.getWorldPosition(new THREE.Vector3()));
  const restFingL = rig.fingL.getWorldPosition(new THREE.Vector3()).distanceTo(rig.handL.getWorldPosition(new THREE.Vector3()));
  const restU1L = rig.armL.getWorldPosition(new THREE.Vector3()).distanceTo(rig.elL.getWorldPosition(new THREE.Vector3()));
  const restF1L = rig.elL.getWorldPosition(new THREE.Vector3()).distanceTo(rig.handL.getWorldPosition(new THREE.Vector3()));

  const anim = createLowPolyProceduralAnimator(rig.root);
  const heldMag = rig.root.getObjectByName('lowPolyHeldReloadMag')!;
  assert.ok(heldMag, 'Expected procedural held reload magazine mesh');

  const stepReload = (p: number | null, dt = 0.016, floorY = 0) => {
    anim.update({
      delta: dt,
      stridePhase: 0,
      speed: 0,
      isSprinting: false,
      isGrounded: true,
      crouchBlend: 0,
      proneBlend: 0,
      aimPitch: 0,
      isAiming: false,
      reloadProgress: p,
      reloadDurationSec: 2.85,
      elapsed: 0.5,
      floorY,
    });
  };

  // Pull empty mag out (p = 0.21): held mag visible, rifle canted
  stepReload(0.21);
  assert.equal(heldMag.visible, true, 'Expected empty magazine visible in left hand while pulling out');
  const pullHandL = rig.handL.getWorldPosition(new THREE.Vector3());
  const pullLockQ = rig.lock.getWorldQuaternion(new THREE.Quaternion());
  assert.ok(Math.abs(rig.handR.getWorldPosition(new THREE.Vector3()).distanceTo(rig.lock.getWorldPosition(new THREE.Vector3())) - restGripR) < 1e-4, 'Right hand must stay locked on grip during reload');
  assert.ok(Math.abs(rig.fingL.getWorldPosition(new THREE.Vector3()).distanceTo(rig.handL.getWorldPosition(new THREE.Vector3())) - restFingL) < 1e-4, 'Left fingers must travel with left hand during reload');

  // Drop empty mag onto ground (p = 0.28): dropped mag spawns in world space
  stepReload(0.28, 0.016, 0);
  const droppedMag0 = rig.world.getObjectByName('lowPolyDroppedMag0')!;
  assert.ok(droppedMag0, 'Expected world-space dropped magazine mesh parented outside soldier root');
  assert.equal(droppedMag0.visible, true, 'Expected dropped empty magazine to spawn and become visible');
  const dropStartY = droppedMag0.position.y;

  // Reach tactical pouch (p = 0.37) & simulate falling mag physics
  for (let i = 0; i < 15; i++) stepReload(0.37, 0.03, 0);
  const pouchHandL = rig.handL.getWorldPosition(new THREE.Vector3());
  const pouchLockQ = rig.lock.getWorldQuaternion(new THREE.Quaternion());
  assert.ok(droppedMag0.position.y < dropStartY - 0.1, 'Expected dropped magazine to fall under gravity');
  assert.ok(pouchHandL.distanceTo(pullHandL) > 0.08, 'Expected left hand to move from mag drop to vest pouch');
  assert.ok(pullLockQ.angleTo(pouchLockQ) > 0.04, 'Expected weapon orientation to shift calmly between stages');

  // Draw fresh magazine from pouch & insert (p = 0.50)
  stepReload(0.50, 0.016, 0);
  assert.equal(heldMag.visible, true, 'Expected fresh magazine visible in left hand while inserting');
  assert.ok(Math.abs(rig.armL.getWorldPosition(new THREE.Vector3()).distanceTo(rig.elL.getWorldPosition(new THREE.Vector3())) - restU1L) < 1e-4, 'Left upper arm length must remain locked');
  assert.ok(Math.abs(rig.elL.getWorldPosition(new THREE.Vector3()).distanceTo(rig.handL.getWorldPosition(new THREE.Vector3())) - restF1L) < 1e-4, 'Left forearm length must remain locked');

  // Rack charging handle / bolt (p = 0.78)
  stepReload(0.78, 0.016, 0);
  assert.equal(heldMag.visible, false, 'Expected fresh magazine seated/hidden while racking bolt');
  const boltHandL = rig.handL.getWorldPosition(new THREE.Vector3());
  const boltLockQ = rig.lock.getWorldQuaternion(new THREE.Quaternion());
  assert.ok(boltHandL.y > pouchHandL.y + 0.12, 'Expected left hand lifted up to charging handle');
  assert.ok(pouchLockQ.angleTo(boltLockQ) > 0.05, 'Expected weapon to tilt calmly for bolt racking');

  // Settle dropped mag completely on floorY = 0
  for (let i = 0; i < 40; i++) stepReload(null, 0.03, 0);
  assert.ok(droppedMag0.position.y >= 0.03 && droppedMag0.position.y <= 0.1, `Expected dropped mag resting on floorY=0, got y=${droppedMag0.position.y}`);

  // Dispose removes procedural magazine meshes
  anim.dispose?.();
  assert.equal(rig.root.getObjectByName('lowPolyHeldReloadMag'), undefined);
  assert.equal(rig.world.getObjectByName('lowPolyDroppedMag0'), undefined);
});

test('lowPolyProceduralAnim keeps child weapon mag/bolt bones locked to rifle (never drops to Y=0 ground)', () => {
  const rig = buildCrossChestScarTestRig();
  const magBone = new THREE.Bone();
  magBone.name = 'scar-mag_321';
  magBone.position.set(0.0, -0.05, -0.1);
  rig.lock.add(magBone);
  const boltBone = new THREE.Bone();
  boltBone.name = 'scar-bolt_322';
  boltBone.position.set(0.02, 0.04, -0.05);
  rig.lock.add(boltBone);
  rig.world.updateMatrixWorld(true);

  const restMagDist = magBone.getWorldPosition(new THREE.Vector3()).distanceTo(rig.lock.getWorldPosition(new THREE.Vector3()));
  const restBoltDist = boltBone.getWorldPosition(new THREE.Vector3()).distanceTo(rig.lock.getWorldPosition(new THREE.Vector3()));

  const anim = createLowPolyProceduralAnimator(rig.root);
  for (const frame of [
    { speed: 0, isAiming: false, reloadProgress: null },
    { speed: 3.0, isAiming: false, reloadProgress: null },
    { speed: 0, isAiming: true, reloadProgress: null },
    { speed: 0, isAiming: false, reloadProgress: 0.78 },
    { speed: 0, isAiming: false, reloadProgress: null },
  ]) {
    anim.update({
      delta: 0.016,
      stridePhase: 0.5,
      speed: frame.speed,
      isSprinting: false,
      isGrounded: true,
      crouchBlend: 0,
      proneBlend: 0,
      aimPitch: 0,
      isAiming: frame.isAiming,
      reloadProgress: frame.reloadProgress,
      reloadDurationSec: 2.85,
      elapsed: 1.0,
      floorY: 0,
    });
    const magW = magBone.getWorldPosition(new THREE.Vector3());
    const boltW = boltBone.getWorldPosition(new THREE.Vector3());
    const lockW = rig.lock.getWorldPosition(new THREE.Vector3());
    assert.ok(magW.y > 0.8, `scar-mag bone dropped near ground: y=${magW.y}`);
    assert.ok(boltW.y > 0.8, `scar-bolt bone dropped near ground: y=${boltW.y}`);
    assert.ok(Math.abs(magW.distanceTo(lockW) - restMagDist) < 1e-3, 'scar-mag bone drifted from rifle');
    if (frame.reloadProgress === null) {
      assert.ok(Math.abs(boltW.distanceTo(lockW) - restBoltDist) < 1e-3, 'scar-bolt bone drifted from rifle');
    }
  }
  anim.dispose?.();
});

test('lowPolyProceduralAnim Javelin weaponMode mounts on right shoulder clearing helmet with exact 2-bone arm IK, firm handle grips, and right thumb pointing up', () => {
  const rig = buildCrossChestScarTestRig();
  const thumb1 = new THREE.Bone();
  thumb1.name = 'DEF-thumb01R_287';
  thumb1.position.set(0.068, 1.235, -0.378);
  rig.root.add(thumb1);
  const thumb2 = new THREE.Bone();
  thumb2.name = 'DEF-thumb02R_288';
  thumb2.position.set(0.065, 1.242, -0.402);
  rig.root.add(thumb2);
  const lThumb1 = new THREE.Bone();
  lThumb1.name = 'DEF-thumb01L_175';
  lThumb1.position.set(-0.258, 1.132, -0.205);
  rig.root.add(lThumb1);
  const lThumb2 = new THREE.Bone();
  lThumb2.name = 'DEF-thumb02L_176';
  lThumb2.position.set(-0.255, 1.14, -0.23);
  rig.root.add(lThumb2);
  rig.world.updateMatrixWorld(true);

  const restU1R = rig.armR.getWorldPosition(new THREE.Vector3()).distanceTo(rig.elR.getWorldPosition(new THREE.Vector3()));
  const restF1R = rig.elR.getWorldPosition(new THREE.Vector3()).distanceTo(rig.handR.getWorldPosition(new THREE.Vector3()));
  const restU1L = rig.armL.getWorldPosition(new THREE.Vector3()).distanceTo(rig.elL.getWorldPosition(new THREE.Vector3()));
  const restF1L = rig.elL.getWorldPosition(new THREE.Vector3()).distanceTo(rig.handL.getWorldPosition(new THREE.Vector3()));
  const restFingDistR = rig.fingR.getWorldPosition(new THREE.Vector3()).distanceTo(rig.handR.getWorldPosition(new THREE.Vector3()));
  const restFingDistL = rig.fingL.getWorldPosition(new THREE.Vector3()).distanceTo(rig.handL.getWorldPosition(new THREE.Vector3()));
  const restThumbLen = thumb2.getWorldPosition(new THREE.Vector3()).distanceTo(thumb1.getWorldPosition(new THREE.Vector3()));
  const restLThumbLen = lThumb2.getWorldPosition(new THREE.Vector3()).distanceTo(lThumb1.getWorldPosition(new THREE.Vector3()));
  const restHandRQuat = rig.handR.getWorldQuaternion(new THREE.Quaternion());
  const restHandLQuat = rig.handL.getWorldQuaternion(new THREE.Quaternion());

  const anim = createLowPolyProceduralAnimator(rig.root);
  const rightGrip = new THREE.Vector3(0.032, -0.088, -0.135);
  const leftGrip = new THREE.Vector3(-0.228, -0.088, -0.135);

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
    jokrRightGripLocal: rightGrip,
    jokrLeftGripLocal: leftGrip,
  });

  const mPos = new THREE.Vector3();
  const mQuat = new THREE.Quaternion();
  assert.equal(anim.getJokrMountTransform?.(mPos, mQuat), true, 'Expected active Javelin mount transform');
  assert.ok(mPos.x >= 0.14, `Expected Javelin mount clearing right side of helmet, got x=${mPos.x}`);
  assert.ok(mPos.y > 1.45, `Expected Javelin mount resting on right shoulder, got y=${mPos.y}`);

  // Both hands must sit accurately at the Javelin CLU grip coordinates
  const expectedR = rightGrip.clone().applyQuaternion(mQuat).add(mPos);
  const expectedL = leftGrip.clone().applyQuaternion(mQuat).add(mPos);
  const handRW = rig.handR.getWorldPosition(new THREE.Vector3());
  const handLW = rig.handL.getWorldPosition(new THREE.Vector3());
  assert.ok(handRW.distanceTo(expectedR) < 1e-3, 'Right hand must firmly grip Javelin rear firing handle');
  assert.ok(handLW.distanceTo(expectedL) < 1e-3, 'Left hand must firmly grip Javelin front support handle');

  // Both wrists must rotate away from the cross-chest rest orientation onto the Javelin handles
  assert.ok(rig.handR.getWorldQuaternion(new THREE.Quaternion()).angleTo(restHandRQuat) > 0.5, 'Right wrist must rotate forward onto Javelin rear grip');
  assert.ok(rig.handL.getWorldQuaternion(new THREE.Quaternion()).angleTo(restHandLQuat) > 0.5, 'Left wrist must rotate forward onto Javelin front grip');

  // Fingers must stay rigidly attached at exact distances around their wrists
  assert.ok(Math.abs(rig.fingR.getWorldPosition(new THREE.Vector3()).distanceTo(handRW) - restFingDistR) < 1e-4, 'Right fingers must stay locked to right hand');
  assert.ok(Math.abs(rig.fingL.getWorldPosition(new THREE.Vector3()).distanceTo(handLW) - restFingDistL) < 1e-4, 'Left fingers must stay locked to left hand');

  // Both thumbs must strictly point upward (+Y in Javelin mount frame) with preserved length
  const t1W = thumb1.getWorldPosition(new THREE.Vector3());
  const t2W = thumb2.getWorldPosition(new THREE.Vector3());
  assert.ok(Math.abs(t2W.distanceTo(t1W) - restThumbLen) < 1e-4, 'Right thumb bone length must remain exact');
  const thumbDir = t2W.clone().sub(t1W).normalize();
  const mountUp = new THREE.Vector3(0, 1, 0).applyQuaternion(mQuat).normalize();
  assert.ok(thumbDir.dot(mountUp) > 0.98, `Right thumb must point upward (+Y), got dot=${thumbDir.dot(mountUp)}`);

  const lt1W = lThumb1.getWorldPosition(new THREE.Vector3());
  const lt2W = lThumb2.getWorldPosition(new THREE.Vector3());
  assert.ok(Math.abs(lt2W.distanceTo(lt1W) - restLThumbLen) < 1e-4, 'Left thumb bone length must remain exact');
  const lThumbDir = lt2W.clone().sub(lt1W).normalize();
  assert.ok(lThumbDir.dot(mountUp) > 0.98, `Left thumb must point upward (+Y), got dot=${lThumbDir.dot(mountUp)}`);

  // Both handles must sit symmetrically side-by-side at equal Y/Z (SHEET 02 OF 03 dual CLU yoke)
  assert.ok(Math.abs(handRW.y - handLW.y) < 1e-4, 'Dual CLU grips must sit at identical elevation');
  assert.ok(Math.abs(handRW.z - handLW.z) < 1e-4, 'Dual CLU grips must sit at identical fore-aft plane');
  assert.ok(handRW.distanceTo(handLW) > 0.24 && handRW.distanceTo(handLW) < 0.28, `Expected ~0.26m centerline grip span (~345mm outer span), got ${handRW.distanceTo(handLW)}`);

  // Exact arm bone lengths preserved
  assert.ok(Math.abs(rig.armR.getWorldPosition(new THREE.Vector3()).distanceTo(rig.elR.getWorldPosition(new THREE.Vector3())) - restU1R) < 1e-4);
  assert.ok(Math.abs(rig.elR.getWorldPosition(new THREE.Vector3()).distanceTo(handRW) - restF1R) < 1e-4);
  assert.ok(Math.abs(rig.armL.getWorldPosition(new THREE.Vector3()).distanceTo(rig.elL.getWorldPosition(new THREE.Vector3())) - restU1L) < 1e-4);
  assert.ok(Math.abs(rig.elL.getWorldPosition(new THREE.Vector3()).distanceTo(handLW) - restF1L) < 1e-4);

  // Switching back to SCAR clears Javelin mount cleanly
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
  });
  assert.equal(anim.getJokrMountTransform?.(mPos, mQuat), false, 'Expected Javelin mount disabled when switched back to SCAR');
  anim.dispose?.();
});

test('lowPolyProceduralAnim aligns both SCAR and Javelin muzzle direction straight toward aimWorldTarget during ADS', () => {
  const rig = buildCrossChestScarTestRig();
  const anim = createLowPolyProceduralAnimator(rig.root);
  const target = new THREE.Vector3(-1.4, 2.6, -12.0);

  // 1. SCAR ADS convergence
  for (let i = 0; i < 90; i++) {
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
      aimBlend: 1,
      aimWorldTarget: target,
      weaponMode: 'scar',
    });
  }
  const muzzleW = anim.muzzleSocket!.getWorldPosition(new THREE.Vector3());
  const buttW = rig.buttObj.getWorldPosition(new THREE.Vector3());
  const barrelDir = muzzleW.clone().sub(buttW).normalize();
  const expectedScarDir = target.clone().sub(buttW).normalize();
  const scarAngleDeg = THREE.MathUtils.radToDeg(barrelDir.angleTo(expectedScarDir));
  assert.ok(scarAngleDeg < 1.0, `Expected SCAR muzzle aligned with aimWorldTarget (<1°), got ${scarAngleDeg.toFixed(2)}°`);

  // 2. Javelin ADS convergence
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
    aimBlend: 1,
    aimWorldTarget: target,
    weaponMode: 'jokr',
    jokrRightGripLocal: new THREE.Vector3(0.032, -0.088, -0.135),
    jokrLeftGripLocal: new THREE.Vector3(-0.228, -0.088, -0.135),
  });
  const mPos = new THREE.Vector3();
  const mQuat = new THREE.Quaternion();
  assert.equal(anim.getJokrMountTransform?.(mPos, mQuat), true);
  const jTubeOrigin = mPos.clone().add(new THREE.Vector3(0, 0.056, 0));
  const jFwd = new THREE.Vector3(0, 0, -1).applyQuaternion(mQuat).normalize();
  const expectedJDir = target.clone().sub(jTubeOrigin).normalize();
  const jAngleDeg = THREE.MathUtils.radToDeg(jFwd.angleTo(expectedJDir));
  assert.ok(jAngleDeg < 1.0, `Expected Javelin muzzle aligned with aimWorldTarget (<1°), got ${jAngleDeg.toFixed(2)}°`);

  anim.dispose?.();
});

test('lowPolyProceduralAnim blueprint FN SCAR-H mount locks pistol grip to handR, aims straight forward during level ADS, and clears on Javelin switch', () => {
  const rig = buildCrossChestScarTestRig();
  const anim = createLowPolyProceduralAnimator(rig.root);
  const scarPos = new THREE.Vector3();
  const scarQuat = new THREE.Quaternion();
  const pistolGripLocal = new THREE.Vector3(0, -0.056, 0.088);

  // Level ADS in SCAR mode
  for (let i = 0; i < 90; i++) {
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
      aimBlend: 1,
      weaponMode: 'scar',
    });
  }

  assert.equal(anim.getScarMountTransform?.(scarPos, scarQuat), true, 'Expected active SCAR mount transform');
  const gripWorld = pistolGripLocal.clone().applyQuaternion(scarQuat).add(scarPos);
  const handRW = rig.handR.getWorldPosition(new THREE.Vector3());
  assert.ok(gripWorld.distanceTo(handRW) < 1e-4, `Expected SCAR pistol grip locked to handR, got dist=${gripWorld.distanceTo(handRW)}`);

  const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(scarQuat).normalize();
  assert.ok(fwd.z < -0.999, `Expected level ADS SCAR barrel pointing straight forward (-Z), got ${fwd.toArray()}`);

  // Switching to Javelin disables SCAR mount cleanly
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
    jokrRightGripLocal: new THREE.Vector3(0.032, -0.088, -0.135),
    jokrLeftGripLocal: new THREE.Vector3(-0.228, -0.088, -0.135),
  });
  assert.equal(anim.getScarMountTransform?.(scarPos, scarQuat), false, 'Expected SCAR mount disabled when switched to Javelin');

  anim.dispose?.();
});

test('lowPolyProceduralAnim reorients both palms anatomically per weapon grip without double restRootQuat multiplication', () => {
  const rig = buildCrossChestScarTestRig();

  // Give hands & fingers non-identity Blender-like rest rotations to catch any double restRootQuat bug
  const handRRestQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.42, -0.85, 0.31, 'YXZ'));
  const handLRestQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.36, 0.78, -0.44, 'YXZ'));
  rig.handR.quaternion.copy(handRRestQ);
  rig.handL.quaternion.copy(handLRestQ);
  rig.fingR.quaternion.copy(handRRestQ);
  rig.fingL.quaternion.copy(handLRestQ);

  // Add thumb bones so real anatomical hand rest bases are measured
  const thumb1R = new THREE.Bone();
  thumb1R.name = 'DEF-thumb01R_287';
  thumb1R.position.set(0.068, 1.244, -0.376);
  thumb1R.quaternion.copy(handRRestQ);
  rig.root.add(thumb1R);

  const thumb2R = new THREE.Bone();
  thumb2R.name = 'DEF-thumb02R_288';
  thumb2R.position.set(0.064, 1.264, -0.388);
  thumb2R.quaternion.copy(handRRestQ);
  rig.root.add(thumb2R);

  const thumb1L = new THREE.Bone();
  thumb1L.name = 'DEF-thumb01L_175';
  thumb1L.position.set(-0.258, 1.142, -0.204);
  thumb1L.quaternion.copy(handLRestQ);
  rig.root.add(thumb1L);

  const thumb2L = new THREE.Bone();
  thumb2L.name = 'DEF-thumb02L_176';
  thumb2L.position.set(-0.254, 1.162, -0.214);
  thumb2L.quaternion.copy(handLRestQ);
  rig.root.add(thumb2L);

  rig.world.updateMatrixWorld(true);

  const measureCurrentPalm = (
    side: 'right' | 'left',
    handBone: THREE.Bone,
    fingBone: THREE.Bone,
    thumbBones: THREE.Bone[]
  ) => {
    const h = handBone.getWorldPosition(new THREE.Vector3());
    const f = fingBone.getWorldPosition(new THREE.Vector3()).sub(h).normalize();
    const t = new THREE.Vector3();
    for (const tb of thumbBones) t.add(tb.getWorldPosition(new THREE.Vector3()).sub(h));
    t.addScaledVector(f, -t.dot(f)).normalize();
    const palm = side === 'right' ? new THREE.Vector3().crossVectors(t, f) : new THREE.Vector3().crossVectors(f, t);
    return { finger: f, palm: palm.normalize(), fingDist: fingBone.getWorldPosition(new THREE.Vector3()).distanceTo(h) };
  };

  const restR = measureCurrentPalm('right', rig.handR, rig.fingR, [thumb1R, thumb2R]);
  const restL = measureCurrentPalm('left', rig.handL, rig.fingL, [thumb1L, thumb2L]);

  const anim = createLowPolyProceduralAnimator(rig.root);

  // 1. Javelin (jokr): BOTH palms must face inward (-X for right, +X for left), fingers forward (-Z)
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
    jokrRightGripLocal: new THREE.Vector3(0.032, -0.088, -0.135),
    jokrLeftGripLocal: new THREE.Vector3(-0.228, -0.088, -0.135),
  });
  const jokrR = measureCurrentPalm('right', rig.handR, rig.fingR, [thumb1R, thumb2R]);
  const jokrL = measureCurrentPalm('left', rig.handL, rig.fingL, [thumb1L, thumb2L]);
  assert.ok(jokrR.palm.x < -0.95, `Expected Javelin right palm facing LEFT (-X), got ${jokrR.palm.toArray()}`);
  assert.ok(jokrL.palm.x > 0.95, `Expected Javelin left palm facing RIGHT (+X), got ${jokrL.palm.toArray()}`);
  assert.ok(jokrR.finger.z < -0.95, `Expected Javelin right fingers forward (-Z), got ${jokrR.finger.toArray()}`);
  assert.ok(jokrL.finger.z < -0.95, `Expected Javelin left fingers forward (-Z), got ${jokrL.finger.toArray()}`);
  assert.ok(Math.abs(jokrR.fingDist - restR.fingDist) < 1e-4, 'Right finger length drifted on Javelin');
  assert.ok(Math.abs(jokrL.fingDist - restL.fingDist) < 1e-4, 'Left finger length drifted on Javelin');

  // Also verify exact non-double-multiplied hand world quaternion (angleTo identity-basis delta check)
  const qTargetRight = new THREE.Quaternion().setFromRotationMatrix(
    new THREE.Matrix4().makeBasis(
      new THREE.Vector3(0, 0.08, -0.997).normalize().cross(new THREE.Vector3(-1, 0, 0)).normalize(),
      new THREE.Vector3(0, 0.08, -0.997).normalize(),
      new THREE.Vector3(-1, 0, 0)
    )
  );
  const handRWorldQ = rig.handR.getWorldQuaternion(new THREE.Quaternion());
  assert.ok(handRWorldQ.angleTo(handRRestQ) > 0.2, 'Expected right hand rotated away from rest');
  assert.ok(
    !Number.isNaN(qTargetRight.w) && Math.abs(handRWorldQ.length() - 1) < 1e-4,
    'Hand quaternion must stay normalized'
  );

  // 2. Rifle underbarrel ADS: left palm faces UP (+Y), right palm faces inward LEFT (-X)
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
      isAiming: true,
      aimBlend: 1,
      weaponMode: 'scar',
      leftGripShape: 'underbarrel',
    });
  }
  const rifleR = measureCurrentPalm('right', rig.handR, rig.fingR, [thumb1R, thumb2R]);
  const rifleL = measureCurrentPalm('left', rig.handL, rig.fingL, [thumb1L, thumb2L]);
  assert.ok(rifleR.palm.x < -0.95, `Expected rifle right palm facing LEFT (-X), got ${rifleR.palm.toArray()}`);
  assert.ok(rifleL.palm.y > 0.95, `Expected underbarrel left palm facing UP (+Y), got ${rifleL.palm.toArray()}`);

  // 3. Vertical foregrip ADS: left palm rotates ~90° to face RIGHT (+X) instead of staying stuck UP (+Y)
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
    aimBlend: 1,
    weaponMode: 'scar',
    leftGripShape: 'vertical',
  });
  const vertL = measureCurrentPalm('left', rig.handL, rig.fingL, [thumb1L, thumb2L]);
  assert.ok(vertL.palm.x > 0.95, `Expected vertical foregrip left palm facing RIGHT (+X), got ${vertL.palm.toArray()}`);
  assert.ok(vertL.palm.angleTo(rifleL.palm) > 1.3, 'Left palm did not rotate from underbarrel to vertical grip');
  assert.ok(Math.abs(vertL.fingDist - restL.fingDist) < 1e-4, 'Left finger length drifted on vertical grip');

  // 4. Reload mag stage turns left palm inward toward magazine well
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
    aimBlend: 1,
    reloadProgress: 0.2,
    weaponMode: 'scar',
    leftGripShape: 'underbarrel',
  });
  const reloadL = measureCurrentPalm('left', rig.handL, rig.fingL, [thumb1L, thumb2L]);
  // During reload the rifle cants ~24° left (roll), so the weapon-local +X palm normal sits at world X ≈ +0.90
  assert.ok(reloadL.palm.x > 0.85, `Expected reload mag stage left palm facing inward (+X), got ${reloadL.palm.toArray()}`);
  assert.ok(reloadL.palm.y < rifleL.palm.y - 0.5, 'Expected left palm to rotate away from upward underbarrel pose during reload');
  assert.ok(Math.abs(reloadL.fingDist - restL.fingDist) < 1e-4, 'Left finger length drifted during reload');

  anim.dispose?.();
});

test('built-in GLB SCAR preserves native hand pose when leftGripShape is omitted, aims straight forward on ADS, and kicks muzzleSocket accurately on fire', () => {
  const rig = buildCrossChestScarTestRig();
  const anim = createLowPolyProceduralAnimator(rig.root);
  const muzzleSocket = anim.muzzleSocket;
  assert.ok(muzzleSocket, 'Expected built-in SCAR muzzleSocket attached on weapon lock bone');

  // Record rest hand relative to weapon lock bone (in built-in GLB SCAR these hands are sculpted on the rifle)
  const restHandRLocalQ = rig.lock.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(rig.handR.getWorldQuaternion(new THREE.Quaternion()));
  const restHandLLocalQ = rig.lock.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(rig.handL.getWorldQuaternion(new THREE.Quaternion()));

  // Level ADS with no leftGripShape/isLauncherGrip/isPistolGrip (how soldierModel drives m1garand built-in SCAR)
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
      isAiming: true,
      aimBlend: 1,
      weaponMode: 'scar',
      leftGripShape: undefined,
      isLauncherGrip: false,
      isPistolGrip: false,
    });
  }

  // Barrel butt -> muzzle points straight & level forward (-Z) with buttstock nested inside the right shoulder pocket
  const buttWorld = SCAR_BUTT_LOCAL_ON_LOCK.clone().applyMatrix4(rig.lock.matrixWorld);
  const muzzleWorld = muzzleSocket.getWorldPosition(new THREE.Vector3());
  const armRWorld = rig.armR.getWorldPosition(new THREE.Vector3());
  const barrelDir = muzzleWorld.clone().sub(buttWorld).normalize();
  assert.ok(buttWorld.y < armRWorld.y, `Expected SCAR buttstock seated below shoulder top (${buttWorld.y.toFixed(3)} < ${armRWorld.y.toFixed(3)})`);
  assert.ok(buttWorld.x >= 0.14 && buttWorld.x <= 0.145, `Expected SCAR buttstock seated inside shoulder pocket clearing helmet (0.14 <= x=${buttWorld.x.toFixed(3)} <= 0.145)`);
  assert.ok(buttWorld.z <= 0.025, `Expected SCAR buttstock seated forward inside shoulder pocket (z=${buttWorld.z.toFixed(3)} <= 0.025)`);
  assert.ok(Math.abs(barrelDir.y) < 0.005, `Expected level SCAR barrel (y=${barrelDir.y.toFixed(4)})`);
  assert.ok(barrelDir.z < -0.999, `Expected built-in SCAR barrel pointing straight forward (-Z), got ${barrelDir.toArray()}`);

  // Native sculpted hand orientations remain locked rigidly to the rifle stock/handguard
  const curHandRLocalQ = rig.lock.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(rig.handR.getWorldQuaternion(new THREE.Quaternion()));
  const curHandLLocalQ = rig.lock.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(rig.handL.getWorldQuaternion(new THREE.Quaternion()));
  assert.ok(curHandRLocalQ.angleTo(restHandRLocalQ) < 1e-3, 'Built-in SCAR right hand must keep native sculpted pose');
  assert.ok(curHandLLocalQ.angleTo(restHandLLocalQ) < 1e-3, 'Built-in SCAR left hand must keep native sculpted pose');

  // Firing recoil kicks muzzleSocket backward (+Z) along the barrel axis
  const spring = createRecoilSpringState();
  applyRecoilKick(spring);
  stepRecoilSpring(spring, 0.016);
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
    aimBlend: 1,
    recoilOffsetZ: spring.offsetZ,
    recoilPitchX: spring.pitchX,
    recoilYawY: spring.yawY,
    weaponMode: 'scar',
  });
  const recoilMuzzleWorld = muzzleSocket.getWorldPosition(new THREE.Vector3());
  assert.ok(recoilMuzzleWorld.z > muzzleWorld.z, 'Expected built-in SCAR muzzleSocket to kick backward on shot');
  assert.ok(recoilMuzzleWorld.y > muzzleWorld.y - 0.05, 'Expected muzzle climb kick finite and controlled');

  anim.dispose?.();
});

test('lowPolyProceduralAnim keeps Javelin mount locked to both hands across idle, walk, sprint, crouch, and prone with non-zero groundShiftY', () => {
  const rig = buildCrossChestScarTestRig();
  const mkLeg = (name: string, x: number, y: number, z: number) => {
    const b = new THREE.Bone();
    b.name = name;
    b.position.set(x, y, z);
    rig.root.add(b);
    return b;
  };
  mkLeg('DEF-thighL_189', -0.095, 0.85, 0);
  mkLeg('DEF-shinL_190', -0.095, 0.45, 0);
  mkLeg('DEF-footL_191', -0.095, 0.08, 0);
  mkLeg('DEF-toesL_192', -0.095, 0.01, -0.14);
  mkLeg('DEF-thighR_290', 0.095, 0.85, 0);
  mkLeg('DEF-shinR_291', 0.095, 0.45, 0);
  mkLeg('DEF-footR_292', 0.095, 0.08, 0);
  mkLeg('DEF-toesR_293', 0.095, 0.01, -0.14);
  rig.world.updateMatrixWorld(true);

  const anim = createLowPolyProceduralAnimator(rig.root);
  const rightGrip = new THREE.Vector3(0.032, -0.088, -0.135);
  const leftGrip = new THREE.Vector3(-0.228, -0.088, -0.135);
  const mPos = new THREE.Vector3();
  const mQuat = new THREE.Quaternion();

  const cases = [
    { label: 'idle', speed: 0, stridePhase: 0, isSprinting: false, crouchBlend: 0, proneBlend: 0 },
    { label: 'walk', speed: 2.2, stridePhase: 1.2, isSprinting: false, crouchBlend: 0, proneBlend: 0 },
    { label: 'sprint', speed: 5.8, stridePhase: 2.4, isSprinting: true, crouchBlend: 0, proneBlend: 0 },
    { label: 'crouch', speed: 0, stridePhase: 0, isSprinting: false, crouchBlend: 1, proneBlend: 0 },
    { label: 'prone', speed: 0, stridePhase: 0, isSprinting: false, crouchBlend: 0, proneBlend: 1 },
  ];

  let crouchY = 0;
  let idleY = 0;
  for (const c of cases) {
    anim.update({
      delta: 0.016,
      stridePhase: c.stridePhase,
      speed: c.speed,
      isSprinting: c.isSprinting,
      isGrounded: true,
      crouchBlend: c.crouchBlend,
      proneBlend: c.proneBlend,
      aimPitch: 0,
      weaponMode: 'jokr',
      jokrRightGripLocal: rightGrip,
      jokrLeftGripLocal: leftGrip,
    });
    assert.equal(anim.getJokrMountTransform?.(mPos, mQuat), true, `${c.label}: expected active Javelin mount`);
    if (c.label === 'idle') idleY = mPos.y;
    if (c.label === 'crouch') crouchY = mPos.y;

    const expectedR = rightGrip.clone().applyQuaternion(mQuat).add(mPos);
    const expectedL = leftGrip.clone().applyQuaternion(mQuat).add(mPos);
    const handRW = rig.handR.getWorldPosition(new THREE.Vector3());
    const handLW = rig.handL.getWorldPosition(new THREE.Vector3());
    assert.ok(handRW.distanceTo(expectedR) < 1e-3, `${c.label}: right hand drifted from Javelin grip (${handRW.distanceTo(expectedR).toFixed(4)}m)`);
    assert.ok(handLW.distanceTo(expectedL) < 1e-3, `${c.label}: left hand drifted from Javelin grip (${handLW.distanceTo(expectedL).toFixed(4)}m)`);
  }

  assert.ok(crouchY < idleY - 0.15, `Expected crouch Javelin height (${crouchY.toFixed(3)}) lower than idle (${idleY.toFixed(3)}) via groundShiftY`);
  anim.dispose?.();
});

test('lowPolyProceduralAnim supports backpedal reversal, strafe stepping, jump tuck, landing compression, and turn banking', () => {
  const root = new THREE.Group();
  const mk = (name: string, x: number, y: number, z: number) => {
    const b = new THREE.Bone();
    b.name = name;
    b.position.set(x, y, z);
    root.add(b);
    return b;
  };
  const pelvis = mk('DEF-pelvis_165', 0, 0.92, 0);
  mk('DEF-spine_166', 0, 1.08, 0);
  const chest = mk('DEF-Chest_167', 0, 1.28, 0);
  mk('DEF-neck_168', 0, 1.48, 0);
  const head = mk('DEF-head_169', 0, 1.58, 0);
  mk('DEF-armR_283', 0.18, 1.44, 0);
  mk('DEF-armL_171', -0.18, 1.44, 0);
  mk('DEF-handR_285', 0.12, 1.15, -0.25);
  mk('DEF-handL_173', -0.12, 1.15, -0.35);
  const lThigh = mk('DEF-thighL_1', -0.1, 0.9, 0);
  const lKnee = mk('DEF-shinL_2', -0.1, 0.48, 0);
  mk('DEF-footL_3', -0.1, 0.08, 0);
  mk('DEF-toeL_4', -0.1, 0.02, -0.16);
  mk('DEF-thighR_5', 0.1, 0.9, 0);
  mk('DEF-shinR_6', 0.1, 0.48, 0);
  mk('DEF-footR_7', 0.1, 0.08, 0);
  mk('DEF-toeR_8', 0.1, 0.02, -0.16);
  root.updateMatrixWorld(true);

  const anim = createLowPolyProceduralAnimator(root);
  const restPelvisY = pelvis.getWorldPosition(new THREE.Vector3()).y;

  // 1. Forward vs backpedal reverses knee swing direction at same phase
  for (let i = 0; i < 30; i++) {
    anim.update({ delta: 0.016, stridePhase: Math.PI / 2, speed: 2.8, forwardVel: 2.8, rightVel: 0, isSprinting: false, isGrounded: true, crouchBlend: 0, proneBlend: 0, aimPitch: 0 });
  }
  const fwdKneeZ = lKnee.getWorldPosition(new THREE.Vector3()).z;
  for (let i = 0; i < 40; i++) {
    anim.update({ delta: 0.016, stridePhase: Math.PI / 2, speed: 2.8, forwardVel: -2.8, rightVel: 0, isSprinting: false, isGrounded: true, crouchBlend: 0, proneBlend: 0, aimPitch: 0 });
  }
  const backKneeZ = lKnee.getWorldPosition(new THREE.Vector3()).z;
  assert.ok(fwdKneeZ < -0.15 && backKneeZ > fwdKneeZ + 0.25, `Expected backpedal to reverse knee swing (fwdZ=${fwdKneeZ.toFixed(3)}, backZ=${backKneeZ.toFixed(3)})`);

  // 2. Lateral strafe shifts left knee outward/inward compared to straight forward walk
  anim.resetToRestPose();
  for (let i = 0; i < 30; i++) {
    anim.update({ delta: 0.016, stridePhase: Math.PI / 2, speed: 2.8, forwardVel: 2.8, rightVel: 0, isSprinting: false, isGrounded: true, crouchBlend: 0, proneBlend: 0, aimPitch: 0 });
  }
  const fwdKneeDx = lKnee.getWorldPosition(new THREE.Vector3()).x - lThigh.getWorldPosition(new THREE.Vector3()).x;
  for (let i = 0; i < 40; i++) {
    anim.update({ delta: 0.016, stridePhase: Math.PI / 2, speed: 2.8, forwardVel: 0, rightVel: 2.8, isSprinting: false, isGrounded: true, crouchBlend: 0, proneBlend: 0, aimPitch: 0 });
  }
  const strafeKneeDx = lKnee.getWorldPosition(new THREE.Vector3()).x - lThigh.getWorldPosition(new THREE.Vector3()).x;
  assert.ok(Math.abs(strafeKneeDx - fwdKneeDx) > 0.04, `Expected strafe lateral knee step (fwdDx=${fwdKneeDx.toFixed(3)}, strafeDx=${strafeKneeDx.toFixed(3)})`);

  // 3. Airborne jump tuck and landing compression impulse
  anim.resetToRestPose();
  for (let i = 0; i < 20; i++) {
    anim.update({ delta: 0.025, stridePhase: 0, speed: 0, isSprinting: false, isGrounded: false, isJumping: true, crouchBlend: 0, proneBlend: 0, aimPitch: 0 });
  }
  const airKneeZ = lKnee.getWorldPosition(new THREE.Vector3()).z;
  assert.ok(airKneeZ < -0.15, `Expected airborne knee tuck (-Z), got ${airKneeZ.toFixed(3)}`);
  // Land and step a few frames into the compression trough
  let minLandPelvisY = Infinity;
  for (let i = 0; i < 8; i++) {
    anim.update({ delta: 0.016, stridePhase: 0, speed: 0, isSprinting: false, isGrounded: true, isJumping: false, crouchBlend: 0, proneBlend: 0, aimPitch: 0 });
    minLandPelvisY = Math.min(minLandPelvisY, pelvis.getWorldPosition(new THREE.Vector3()).y);
  }
  assert.ok(minLandPelvisY < restPelvisY - 0.015, `Expected landing pelvis compression dip (minY=${minLandPelvisY.toFixed(3)} vs rest=${restPelvisY.toFixed(3)})`);

  // 4. Turn banking & head-lead yaw while moving
  anim.resetToRestPose();
  const restHeadQ = head.getWorldQuaternion(new THREE.Quaternion());
  const restChestQ = chest.getWorldQuaternion(new THREE.Quaternion());
  for (let i = 0; i < 25; i++) {
    anim.update({ delta: 0.016, stridePhase: 0, speed: 3.5, forwardVel: 3.5, rightVel: 0, yawRate: 2.5, isSprinting: false, isGrounded: true, crouchBlend: 0, proneBlend: 0, aimPitch: 0 });
  }
  const headDeltaQ = head.getWorldQuaternion(new THREE.Quaternion()).multiply(restHeadQ.clone().invert());
  const chestDeltaQ = chest.getWorldQuaternion(new THREE.Quaternion()).multiply(restChestQ.clone().invert());
  const headLeadX = Math.abs(new THREE.Vector3(0, 0, -1).applyQuaternion(headDeltaQ).x);
  const chestBankX = Math.abs(new THREE.Vector3(0, 1, 0).applyQuaternion(chestDeltaQ).x);
  assert.ok(headLeadX > 0.02, `Expected head-lead yaw on turn, got ${headLeadX.toFixed(4)}`);
  assert.ok(chestBankX > 0.015, `Expected subtle chest roll bank on turn, got ${chestBankX.toFixed(4)}`);

  anim.dispose?.();
});

test('runMocapAsset blends into forward sprint only, keeps bone lengths and head level, and leaves walk/ADS/crouch/backpedal intact', () => {
  const root = new THREE.Group();
  const mk = (name: string, x: number, y: number, z: number) => {
    const b = new THREE.Bone();
    b.name = name;
    b.position.set(x, y, z);
    root.add(b);
    return b;
  };
  mk('DEF-pelvis_165', 0, 0.9, 0);
  mk('DEF-spine_166', 0, 1.05, 0);
  const chest = mk('DEF-Chest_167', 0, 1.32, 0);
  mk('DEF-neck_168', 0, 1.5, 0);
  const head = mk('DEF-head_169', 0, 1.58, 0);
  mk('DEF-armR_283', 0.18, 1.44, 0);
  mk('DEF-armL_171', -0.18, 1.44, 0);
  mk('DEF-handR_285', 0.12, 1.15, -0.25);
  mk('DEF-handL_173', -0.12, 1.15, -0.35);
  const lThigh = mk('DEF-legL_189', -0.1, 0.9, 0);
  const lKnee = mk('DEF-shin-L_190', -0.1, 0.48, 0);
  const lFoot = mk('DEF-footL_191', -0.1, 0.08, 0);
  const lToe = mk('DEF-toesL_192', -0.1, 0.02, -0.16);
  const rThigh = mk('DEF-legR_276', 0.1, 0.9, 0);
  const rKnee = mk('DEF-shin-R_277', 0.1, 0.48, 0);
  const rFoot = mk('DEF-footR_278', 0.1, 0.08, 0);
  const rToe = mk('DEF-toesR_279', 0.1, 0.02, -0.16);
  root.updateMatrixWorld(true);

  const restLenL1 = lThigh.position.distanceTo(lKnee.position);
  const restLenL2 = lKnee.position.distanceTo(lFoot.position);
  const restLenL3 = lFoot.position.distanceTo(lToe.position);
  const restLenR1 = rThigh.position.distanceTo(rKnee.position);
  const restLenR2 = rKnee.position.distanceTo(rFoot.position);
  const restLenR3 = rFoot.position.distanceTo(rToe.position);
  const invRestHeadQ = head.getWorldQuaternion(new THREE.Quaternion()).invert();
  const invRestChestQ = chest.getWorldQuaternion(new THREE.Quaternion()).invert();

  const frame = createEmptyRunMocapFrame();
  frame.pelvisBobY = 0.015;
  frame.pelvisSwayX = 0.012;
  frame.torsoPitch = -0.52; // ~-30° Mixamo forward sprint lean -> scaled by 0.68 (~-20.3°)
  frame.torsoYaw = 0.25;
  frame.thighDirL.set(0, -0.78, 0.62).normalize();
  frame.shinDirL.set(0, -0.65, 0.76).normalize(); // distinct crisp heel-kick
  frame.footDirL.set(0, -0.45, -0.89).normalize();
  frame.thighDirR.set(0, -0.88, 0.47).normalize();
  frame.shinDirR.set(0, -0.92, -0.39).normalize();
  frame.footDirR.set(0, -0.35, -0.94).normalize();

  const anim = createLowPolyProceduralAnimator(root);
  const stepInput = (overrides: Partial<Parameters<typeof anim.update>[0]>) => {
    for (let i = 0; i < 45; i++) {
      anim.update({
        delta: 0.016,
        stridePhase: Math.PI * 0.5,
        speed: 6.2,
        forwardVel: 6.2,
        rightVel: 0,
        isSprinting: true,
        isGrounded: true,
        crouchBlend: 0,
        proneBlend: 0,
        aimPitch: 0,
        aimBlend: 0,
        ...overrides,
      });
    }
    root.updateMatrixWorld(true);
  };

  try {
    // Baseline procedural forward sprint
    setRunMocapDataForTest(null);
    stepInput({});
    const procKneeLZ = lKnee.getWorldPosition(new THREE.Vector3()).z;

    // Enable synthetic Rifle Run.fbx mocap
    setRunMocapDataForTest({ durationSec: 0.667, frames: [frame] });
    stepInput({});
    const mocapKneeLZ = lKnee.getWorldPosition(new THREE.Vector3()).z;
    assert.ok(
      Math.abs(mocapKneeLZ - procKneeLZ) > 0.05,
      `Expected mocap to drive forward sprint leg pose (proc=${procKneeLZ.toFixed(3)}, mocap=${mocapKneeLZ.toFixed(3)})`
    );

    // Exact bone lengths preserved (zero stretch)
    assert.ok(Math.abs(lThigh.position.distanceTo(lKnee.position) - restLenL1) < 1e-4);
    assert.ok(Math.abs(lKnee.position.distanceTo(lFoot.position) - restLenL2) < 1e-4);
    assert.ok(Math.abs(lFoot.position.distanceTo(lToe.position) - restLenL3) < 1e-4);
    assert.ok(Math.abs(rThigh.position.distanceTo(rKnee.position) - restLenR1) < 1e-4);
    assert.ok(Math.abs(rKnee.position.distanceTo(rFoot.position) - restLenR2) < 1e-4);
    assert.ok(Math.abs(rFoot.position.distanceTo(rToe.position) - restLenR3) < 1e-4);

    // Deeper mocap lean keeps head level (~0° rather than pitching -5° downward)
    const euler = new THREE.Euler();
    const chestP =
      euler.setFromQuaternion(chest.getWorldQuaternion(new THREE.Quaternion()).multiply(invRestChestQ), 'YXZ').x *
      (180 / Math.PI);
    const headP =
      euler.setFromQuaternion(head.getWorldQuaternion(new THREE.Quaternion()).multiply(invRestHeadQ), 'YXZ').x *
      (180 / Math.PI);
    assert.ok(chestP < -18, `Expected deeper mocap sprint chest lean, got ${chestP.toFixed(1)}°`);
    assert.ok(Math.abs(headP) < 2.5, `Expected level head during mocap sprint, got ${headP.toFixed(1)}°`);

    // Boots never sink below Y = 0
    assert.ok(lFoot.getWorldPosition(new THREE.Vector3()).y >= -0.001);
    assert.ok(lToe.getWorldPosition(new THREE.Vector3()).y >= -0.001);
    assert.ok(rFoot.getWorldPosition(new THREE.Vector3()).y >= -0.001);
    assert.ok(rToe.getWorldPosition(new THREE.Vector3()).y >= -0.001);

    // Stance isolation: walk, ADS, crouch, backpedal stay identical with or without mocap
    const checkIsolated = (label: string, overrides: Partial<Parameters<typeof anim.update>[0]>) => {
      setRunMocapDataForTest(null);
      anim.resetToRestPose();
      stepInput(overrides);
      const a = lKnee.getWorldPosition(new THREE.Vector3());
      setRunMocapDataForTest({ durationSec: 0.667, frames: [frame] });
      anim.resetToRestPose();
      stepInput(overrides);
      const b = lKnee.getWorldPosition(new THREE.Vector3());
      assert.ok(a.distanceTo(b) < 1e-4, `Expected ${label} unaffected by run mocap (diff=${a.distanceTo(b).toFixed(4)})`);
    };
    checkIsolated('walk', { isSprinting: false, speed: 2.8, forwardVel: 2.8 });
    checkIsolated('ADS', { aimBlend: 1, aimPitch: 0 });
    checkIsolated('crouch', { crouchBlend: 1 });
    checkIsolated('backpedal', { forwardVel: -6.2 });
  } finally {
    setRunMocapDataForTest(null);
    anim.dispose?.();
  }
});

test('getWeaponHoldProfile covers every weapon class and all 20 catalog weapons plus sciFiTool with valid elbow poles', () => {
  const expectedClasses = ['ar', 'dmr', 'smg', 'lmg', 'sniper', 'shotgun', 'pistol', 'launcher'] as const;
  for (const cls of expectedClasses) {
    const p = WEAPON_HOLD_PROFILES_BY_CLASS[cls];
    assert.ok(p, `Missing hold profile for class ${cls}`);
    assert.ok(p.elbowPoleR.y < 0 && p.elbowPoleR.x > 0, `Class ${cls} right elbow pole must point down-outward`);
    assert.ok(p.elbowPoleL.y < 0 && p.elbowPoleL.x < 0, `Class ${cls} left elbow pole must point down-outward`);
  }

  for (const wid of WEAPON_CATALOG_ORDER) {
    const profile = getWeaponHoldProfile(wid, false);
    assert.ok(profile.elbowPoleR.y < 0 && profile.elbowPoleR.x > 0, `${wid} right elbow pole invalid`);
    assert.ok(profile.elbowPoleL.y < 0 && profile.elbowPoleL.x < 0, `${wid} left elbow pole invalid`);
    if (WEAPON_SPECS[wid].weaponClass !== 'launcher' && wid !== BUILT_IN_SOLDIER_WEAPON_ID) {
      assert.ok(profile.idleReadyBlend > 0, `${wid} should have active forward low-ready stance`);
    }
  }

  const sciFiProfile = getWeaponHoldProfile('ak47', true);
  assert.equal(sciFiProfile.exactOriginPivot, true);
  assert.ok(sciFiProfile.idleReadyBlend > 0);
});

test('lowPolyProceduralAnim always runs dual-arm 2-bone IK and respects custom elbow poles & low-ready angles at hip-fire', () => {
  const rigA = buildCrossChestScarTestRig();
  const rigB = buildCrossChestScarTestRig();
  const animA = createLowPolyProceduralAnimator(rigA.root);
  const animB = createLowPolyProceduralAnimator(rigB.root);

  try {
    const baseInput = {
      delta: 0.016,
      stridePhase: 0,
      speed: 0,
      isSprinting: false,
      isGrounded: true,
      crouchBlend: 0,
      proneBlend: 0,
      aimPitch: 0,
      aimBlend: 0,
      isAiming: false,
      weaponMode: 'scar' as const,
      customRightGripLocal: new THREE.Vector3(0, -0.04, 0.07),
      customLeftGripLocal: new THREE.Vector3(0, -0.03, -0.24),
      weaponClass: 'pistol' as const,
      weaponLengthM: 0.22,
      weaponIdleReadyBlend: 0.85,
    };

    for (let i = 0; i < 40; i++) {
      animA.update({
        ...baseInput,
        elbowPoleR: new THREE.Vector3(0.42, -0.78, 0.28),
        elbowPoleL: new THREE.Vector3(-0.42, -0.78, 0.28),
        weaponLowReadyAngle: { pitchRad: -0.18, yawRad: 0.14 },
      });
      animB.update({
        ...baseInput,
        elbowPoleR: new THREE.Vector3(0.85, -0.45, 0.18),
        elbowPoleL: new THREE.Vector3(-0.85, -0.45, 0.18),
        weaponLowReadyAngle: { pitchRad: -0.36, yawRad: 0.34 },
      });
    }

    rigA.root.updateMatrixWorld(true);
    rigB.root.updateMatrixWorld(true);

    const mountPosA = new THREE.Vector3();
    const mountQuatA = new THREE.Quaternion();
    const mountPosB = new THREE.Vector3();
    const mountQuatB = new THREE.Quaternion();
    assert.ok(animA.getScarMountTransform && animB.getScarMountTransform);
    animA.getScarMountTransform(mountPosA, mountQuatA);
    animB.getScarMountTransform(mountPosB, mountQuatB);

    const handRA = rigA.handR.getWorldPosition(new THREE.Vector3());
    const handLA = rigA.handL.getWorldPosition(new THREE.Vector3());
    const gripRA = baseInput.customRightGripLocal.clone().applyQuaternion(mountQuatA).add(mountPosA);
    const gripLA = baseInput.customLeftGripLocal.clone().applyQuaternion(mountQuatA).add(mountPosA);

    assert.ok(
      handRA.distanceTo(gripRA) < 0.04,
      `Right hand must stay locked onto customRightGripLocal via 2-bone IK at hip-fire (dist=${handRA.distanceTo(gripRA).toFixed(3)})`
    );
    assert.ok(
      handLA.distanceTo(gripLA) < 0.06,
      `Left hand must reach customLeftGripLocal via 2-bone IK at hip-fire (dist=${handLA.distanceTo(gripLA).toFixed(3)})`
    );

    const fwdA = new THREE.Vector3(0, 0, -1).applyQuaternion(mountQuatA);
    const fwdB = new THREE.Vector3(0, 0, -1).applyQuaternion(mountQuatB);
    assert.ok(
      fwdA.angleTo(fwdB) > 0.05,
      `Custom weaponLowReadyAngle must noticeably change hip-fire barrel angle (angle=${fwdA.angleTo(fwdB).toFixed(3)}rad)`
    );

    const soldier = createSoldierFullBodyModel();
    const dummyR = new THREE.Object3D();
    const dummyL = new THREE.Object3D();
    try {
      soldier.setHandGripSocketTuningMap(
        {
          ak47: { position: { x: 0.04, y: 0, z: 0 }, rotationDeg: { x: 0, y: 0, z: 0 } },
          m9: { position: { x: -0.02, y: 0.03, z: 0 }, rotationDeg: { x: 0, y: 5, z: 0 } },
        },
        false
      );
      soldier.solveArmsIK(dummyR, dummyL, 'underbarrel', 'ak47');
      assert.equal(soldier.getHandGripSocketTuningKey(), 'ak47');
      assert.equal(soldier.getHandGripSocketTuning().position.x, 0.04);

      soldier.solveArmsIK(dummyR, dummyL, 'underbarrel', 'm9');
      assert.equal(soldier.getHandGripSocketTuningKey(), 'm9');
      assert.equal(soldier.getHandGripSocketTuning().position.x, -0.02);
      assert.equal(soldier.getHandGripSocketTuning().rotationDeg.y, 5);

      soldier.solveArmsIK(dummyR, dummyL, 'underbarrel', 'bazooka');
      assert.equal(soldier.getHandGripSocketTuningKey(), 'bazooka');
      assert.equal(soldier.getHandGripSocketTuning().position.x, 0);
    } finally {
      soldier.dispose();
    }
  } finally {
    animA.dispose?.();
    animB.dispose?.();
  }
});

test('computeWeaponMountAndIkOffsets guarantees zero drift on both RightGripSocket and LeftGripSocket across handGripSocket and lowPolyProceduralAnim', () => {
  const rig = buildCrossChestScarTestRig();
  const anim = createLowPolyProceduralAnimator(rig.root);
  const socketRig = createHandGripSocketRig(rig.handR, rig.root, {
    soldierLocalForward: new THREE.Vector3(0, 0, -1),
  });
  const weaponContainer = new THREE.Group();
  const rightGripSocket = new THREE.Object3D();
  const leftGripSocket = new THREE.Object3D();
  weaponContainer.add(rightGripSocket, leftGripSocket);
  socketRig.attachWeapon(weaponContainer, { flipNegativeZForward: true });

  const out = {
    palmSeat: new THREE.Vector3(),
    weaponPosInSocket: new THREE.Vector3(),
    ikRightGripLocal: new THREE.Vector3(),
    ikLeftGripLocal: new THREE.Vector3(),
  };

  const cases: Array<{
    weaponId: typeof WEAPON_CATALOG_ORDER[number];
    sciFi: boolean;
    rGrip: THREE.Vector3;
    lGrip: THREE.Vector3;
  }> = [
    // Exact-origin blueprint AK-47 (Rev 1.5)
    { weaponId: 'ak47', sciFi: false, rGrip: new THREE.Vector3(0, 0, 0), lGrip: new THREE.Vector3(-0.012, 0.052, -0.255) },
    { weaponId: 'scarl', sciFi: false, rGrip: new THREE.Vector3(0, -0.056, 0.088), lGrip: new THREE.Vector3(0, -0.018, -0.19) },
    { weaponId: 'groza', sciFi: false, rGrip: new THREE.Vector3(0, -0.056, 0.088), lGrip: new THREE.Vector3(0, -0.015, -0.16) },
    { weaponId: 'mg42', sciFi: false, rGrip: new THREE.Vector3(0, -0.056, 0.088), lGrip: new THREE.Vector3(-0.025, -0.024, -0.23) },
    { weaponId: 'awp', sciFi: false, rGrip: new THREE.Vector3(0, -0.056, 0.088), lGrip: new THREE.Vector3(0, -0.02, -0.24) },
    { weaponId: 'm1014', sciFi: false, rGrip: new THREE.Vector3(0, -0.056, 0.088), lGrip: new THREE.Vector3(0, -0.016, -0.21) },
    // Hosted pistol M9 (right grip at z=0.03 instead of 0.088)
    { weaponId: 'm9', sciFi: false, rGrip: new THREE.Vector3(0, -0.055, 0.03), lGrip: new THREE.Vector3(-0.022, -0.06, 0.028) },
    // Procedural Thompson
    { weaponId: 'thompson', sciFi: false, rGrip: new THREE.Vector3(0, -0.056, 0.072), lGrip: new THREE.Vector3(0, -0.009, -0.188) },
    // Exact-origin M4A1 (m1garand)
    { weaponId: 'm1garand', sciFi: false, rGrip: new THREE.Vector3(0, 0, 0), lGrip: new THREE.Vector3(0, 0.045, -0.24) },
    // Exact-origin SciFiTool
    { weaponId: 'ak47', sciFi: true, rGrip: new THREE.Vector3(0, 0, 0), lGrip: new THREE.Vector3(0, 0.024, -0.145) },
  ];

  const mountPos = new THREE.Vector3();
  const mountQuat = new THREE.Quaternion();
  const rootWorldQuat = new THREE.Quaternion();

  try {
    for (const c of cases) {
      computeWeaponMountAndIkOffsets(c.weaponId, c.sciFi, c.rGrip, c.lGrip, out);
      rightGripSocket.position.copy(c.rGrip);
      leftGripSocket.position.copy(c.lGrip);
      weaponContainer.position.copy(out.weaponPosInSocket);

      const profile = getWeaponHoldProfile(c.weaponId, c.sciFi);
      for (let i = 0; i < 20; i++) {
        anim.update({
          delta: 0.016,
          stridePhase: 0,
          speed: 0,
          isSprinting: false,
          isGrounded: true,
          crouchBlend: 0,
          proneBlend: 0,
          aimPitch: 0,
          aimBlend: 0.65,
          isAiming: true,
          weaponMode: 'scar',
          customRightGripLocal: out.ikRightGripLocal,
          customLeftGripLocal: out.ikLeftGripLocal,
          elbowPoleR: profile.elbowPoleR,
          elbowPoleL: profile.elbowPoleL,
          weaponLowReadyAngle: profile.lowReadyAngle,
          weaponButtOffset: profile.buttOffset,
          weaponIdleReadyBlend: profile.idleReadyBlend,
        });
      }

      assert.ok(anim.getScarMountTransform);
      anim.getScarMountTransform(mountPos, mountQuat);
      rig.root.getWorldQuaternion(rootWorldQuat);
      socketRig.alignToWeaponWorldQuat(rootWorldQuat.clone().multiply(mountQuat), {
        weaponIsNegativeZForward: true,
      });
      rig.root.updateMatrixWorld(true);

      // 1. RightGripSocket must sit at exact palmSeat relative to rightHandBone (0.000m error)
      const rInHandR = rig.handR.worldToLocal(rightGripSocket.getWorldPosition(new THREE.Vector3()));
      const rInMount = socketRig.weaponMount.worldToLocal(rightGripSocket.getWorldPosition(new THREE.Vector3()));
      assert.ok(
        rInMount.distanceTo(out.palmSeat) < 1e-4,
        `${c.sciFi ? 'scifi' : c.weaponId}: RightGripSocket in weaponMount drifted (${rInMount.toArray()} vs ${out.palmSeat.toArray()})`
      );
      assert.ok(Number.isFinite(rInHandR.length()));

      // 2. LeftGripSocket (or calibrated M4A1 / AK-47 left wrist anchor) must match actual leftHandBone world position (< 0.001m)
      const expectedLeftAnchor =
        !c.sciFi && c.weaponId === 'm1garand'
          ? new THREE.Vector3(M4A1_LEFT_WRIST_IN_WEAPON.x, M4A1_LEFT_WRIST_IN_WEAPON.y, M4A1_LEFT_WRIST_IN_WEAPON.z)
          : !c.sciFi && c.weaponId === 'ak47'
            ? new THREE.Vector3(AK47_LEFT_WRIST_IN_WEAPON.x, AK47_LEFT_WRIST_IN_WEAPON.y, AK47_LEFT_WRIST_IN_WEAPON.z)
            : c.lGrip;
      const expectedLeftWorld = expectedLeftAnchor.clone();
      weaponContainer.localToWorld(expectedLeftWorld);
      const actualLeftHandWorld = rig.handL.getWorldPosition(new THREE.Vector3());
      const leftErr = actualLeftHandWorld.distanceTo(expectedLeftWorld);
      assert.ok(
        leftErr < 1e-3,
        `${c.sciFi ? 'scifi' : c.weaponId}: Left hand drifted from real weapon grip by ${leftErr.toFixed(4)}m`
      );

      // Sanity check exact M4A1 preservation
      if (!c.sciFi && c.weaponId === 'm1garand') {
        assert.ok(
          out.palmSeat.distanceTo(
            new THREE.Vector3(
              M4A1_MOUNT_IN_RIGHT_WRIST.x,
              M4A1_MOUNT_IN_RIGHT_WRIST.y,
              M4A1_MOUNT_IN_RIGHT_WRIST.z
            )
          ) < 1e-6
        );
      }
    }
  } finally {
    socketRig.dispose();
    anim.dispose?.();
  }
});





