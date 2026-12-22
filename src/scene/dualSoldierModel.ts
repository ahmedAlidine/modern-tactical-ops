import * as THREE from 'three';
import {
  SoldierAnimState,
  SoldierCharacterId,
  UniformColorId,
  WeaponId,
} from '../types/controls';
import type {
  SoldierAnimInput,
  SoldierFullBodyModel,
} from './soldierModel';
import type { WeaponReloadPose } from './weaponsModel';
import {
  AutoCalibratedWeaponResult,
  WeaponAutoCalibrationOptions,
  autoCalibrateWeaponModel,
} from './hostedWeapons';
import {
  HandGripSocketTuning,
  HandGripSocketTuningKey,
  PerWeaponHandGripSocketTuningMap,
  cloneHandGripSocketTuning,
  loadPerWeaponHandGripSocketTuning,
  resolveWeaponHandGripTuning,
  savePerWeaponHandGripSocketTuning,
} from './handGripSocket';
import {
  SciFiTargetingToolModel,
  createSciFiTargetingTool,
} from './sciFiTargetingTool';
import {
  InstantiatedSoldierRig,
  SOLDIER_CHARACTER_SPECS,
  SoldierCharacterTemplate,
  getCachedSoldierAnimLibrary,
  getCachedSoldierCharacterTemplate,
  instantiateSoldierCharacterRig,
  preloadAllSoldierAssets,
  preloadSoldierCharacterTemplate,
  subscribeSoldierAnimLibraryReady,
  subscribeSoldierCharacterReady,
} from './dualSoldierRig';
import { SoldierAnimClipKey } from './soldierAnimLibrary';
import {
  evaluateWeaponHoldMount,
  getWeaponHoldProfile,
} from './weaponHoldProfiles';

export interface DualSoldierFullBodyModel extends SoldierFullBodyModel {
  setCharacter: (id: SoldierCharacterId) => void;
  getCharacterId: () => SoldierCharacterId;
  getActiveClipKey: () => SoldierAnimClipKey;
  getCharacterLabelAr: () => string;
}

const MUZZLE_FLASH_DURATION_SEC = 0.055;

const WEAPON_MUZZLE_LOCAL_POS: Readonly<Record<'ak47' | 'at4' | 'jokr' | 'bazooka' | 'm1garand', readonly [number, number, number]>> = {
  ak47: [0, 0.086, -0.615],
  at4: [0, 0.048, -0.50],
  jokr: [0, 0.056, -0.60],
  bazooka: [0, 0.046, -0.675],
  m1garand: [0, 0.086, -0.615],
};

function isCoreCalibratedWeapon(weaponId: WeaponId): boolean {
  return weaponId === 'ak47' || weaponId === 'at4' || weaponId === 'jokr';
}

function createMuzzleFlashStar(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'DualSoldierMuzzleFlash';
  group.visible = false;
  group.userData.ignoreRaycast = true;
  const coreMat = new THREE.MeshBasicMaterial({
    color: 0xfff2a8,
    transparent: true,
    opacity: 0.96,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const spikeMat = new THREE.MeshBasicMaterial({
    color: 0xff9b24,
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const spikeGeo = new THREE.ConeGeometry(0.04, 0.22, 4);
  for (let i = 0; i < 6; i++) {
    const angle = (i / 6) * Math.PI * 2;
    const spike = new THREE.Mesh(spikeGeo, spikeMat);
    spike.position.set(Math.cos(angle) * 0.07, Math.sin(angle) * 0.07, 0);
    spike.rotation.z = angle - Math.PI * 0.5;
    group.add(spike);
  }
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 8), coreMat);
  group.add(core);
  return group;
}

/**
 * Full-body soldier controller powered by the Ukrainian GLB character
 * (`ukrainian_soldier.glb`) and the 38-clip real Mixamo animation library,
 * with live shoulder-pocket weapon mounting & analytical two-bone arm IK for
 * AK-47, AT4, and FGM-148 Javelin (JOKR).
 */
export function createDualSoldierFullBodyModel(
  initialCharacterId: SoldierCharacterId = 'ukrainian'
): DualSoldierFullBodyModel {
  const root = new THREE.Group();
  root.name = 'DualSoldierRoot';
  root.userData.ignoreRaycast = true;

  let activeCharacterId: SoldierCharacterId = initialCharacterId;
  let activeRig: InstantiatedSoldierRig | null = null;
  let animLib = getCachedSoldierAnimLibrary();
  let weaponMountGroup = new THREE.Group();
  weaponMountGroup.name = 'DualSoldierWeaponMount';
  weaponMountGroup.userData.ignoreRaycast = true;
  root.add(weaponMountGroup);

  const muzzleSocket = new THREE.Object3D();
  muzzleSocket.name = 'DualSoldierMuzzleSocket';
  muzzleSocket.position.set(0, 0.05, -0.72);
  weaponMountGroup.add(muzzleSocket);

  const muzzleFlash = createMuzzleFlashStar();
  muzzleSocket.add(muzzleFlash);

  let attachedWeapon: THREE.Object3D | null = null;
  let sciFiTool: SciFiTargetingToolModel | null = null;
  let sciFiToolEquipped = false;
  let weaponVisible = true;
  let firstPersonAdsHide = false;
  let lastWeaponId: WeaponId = 'ak47';
  let perWeaponTuningMap: PerWeaponHandGripSocketTuningMap =
    loadPerWeaponHandGripSocketTuning();
  let currentTuning: HandGripSocketTuning = resolveWeaponHandGripTuning(
    perWeaponTuningMap,
    lastWeaponId
  );

  let animState: SoldierAnimState = 'idle';
  let muzzleFlashTimer = 0;
  let fireAnimTimer = 0;
  let recoilOffset = 0;
  let recoilVel = 0;
  let torsoRecoilKick = 0;
  let aimBlendSmooth = 0;
  let sprintBlendSmooth = 0;
  let leftIkWeightSmooth = 1;
  let disposed = false;
  let fallbackStridePhase = 0;

  const _rightGripLocal = new THREE.Vector3();
  const _leftGripLocal = new THREE.Vector3();
  let hasCustomGripOffsets = false;
  const _holdOffset = new THREE.Vector3();
  const _holdEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  const _holdQuat = new THREE.Quaternion();
  const _aimPitchQuat = new THREE.Quaternion();
  const _tuningQuat = new THREE.Quaternion();
  const _tuningEuler = new THREE.Euler(0, 0, 0, 'XYZ');
  const _xAxis = new THREE.Vector3(1, 0, 0);
  const _shoulderWorld = new THREE.Vector3();
  const _shoulderLocal = new THREE.Vector3();
  const _rightGripWorld = new THREE.Vector3();
  const _leftGripWorld = new THREE.Vector3();
  const _rightPolePlayer = new THREE.Vector3();
  const _leftPolePlayer = new THREE.Vector3();
  const _weaponWorldQuat = new THREE.Quaternion();
  const _torsoFollowQ = new THREE.Quaternion();
  const _mountFrameQuat = new THREE.Quaternion();
  const _reloadWeaponOffset = new THREE.Vector3();
  const _reloadWeaponEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  const _reloadWeaponQuat = new THREE.Quaternion();
  const _identityQuat = new THREE.Quaternion();
  const _reloadPouchLocal = new THREE.Vector3();
  const _reloadPouchWorld = new THREE.Vector3();
  let reloadPoseActive = false;
  let reloadPouchBlend = 0;
  let reloadFlatBlend = 0;

  let unsubChar: (() => void) | null = null;
  let unsubAnim: (() => void) | null = subscribeSoldierAnimLibraryReady((lib) => {
    animLib = lib;
  });

  const syncMuzzleSocket = () => {
    const profile = getWeaponHoldProfile(lastWeaponId);
    if (!isCoreCalibratedWeapon(lastWeaponId) && attachedWeapon) {
      const hostedNode = attachedWeapon.getObjectByName(`HostedWeapon_${lastWeaponId}`);
      const socket = hostedNode?.getObjectByName('MuzzleSocket');
      if (socket) {
        muzzleSocket.position.copy(socket.position);
        return;
      }
    }
    const mp = WEAPON_MUZZLE_LOCAL_POS[profile.id];
    muzzleSocket.position.set(mp[0], mp[1], mp[2]);
  };

  const applyShoulderMountedWeaponPose = (
    aimBlend: number,
    sprintBlend: number,
    aimPitch: number,
    isReloading: boolean,
    isDead: boolean,
    dt: number
  ) => {
    if (!activeRig) return;

    const profile = getWeaponHoldProfile(lastWeaponId);
    if (weaponMountGroup.parent !== root) {
      root.add(weaponMountGroup);
    }
    weaponMountGroup.scale.setScalar(1);

    evaluateWeaponHoldMount(
      profile,
      aimBlend,
      sprintBlend,
      _holdOffset,
      _holdEuler
    );

    if (activeRig.getRightShoulderAnchorWorld(_shoulderWorld)) {
      root.updateMatrixWorld(true);
      _shoulderLocal.copy(_shoulderWorld);
      root.worldToLocal(_shoulderLocal);
    } else {
      _shoulderLocal.set(0.18, 1.44, 0);
    }

    // Follow Spine2's live dynamic twist/roll/bounce as one unified upper-body mass
    // (zero independent procedural sine-wave sway during sprint; damped during ADS for steady aim).
    const torsoFollowWeight = isDead ? 0 : THREE.MathUtils.lerp(1.0, 0.18, aimBlend);
    activeRig.getTorsoFollowDelta(_torsoFollowQ);
    if (torsoFollowWeight < 0.999) {
      _torsoFollowQ.slerp(_identityQuat, 1 - torsoFollowWeight);
    }

    const pitchClamped = THREE.MathUtils.clamp(aimPitch, -0.55, 0.55);
    _aimPitchQuat.setFromAxisAngle(_xAxis, pitchClamped * profile.aimPitchFactor);
    _mountFrameQuat.copy(_aimPitchQuat).multiply(_torsoFollowQ);
    _holdQuat.setFromEuler(_holdEuler);
    _tuningEuler.set(
      THREE.MathUtils.degToRad(currentTuning.rotationDeg.x),
      THREE.MathUtils.degToRad(currentTuning.rotationDeg.y),
      THREE.MathUtils.degToRad(currentTuning.rotationDeg.z)
    );
    _tuningQuat.setFromEuler(_tuningEuler);

    const isCore = isCoreCalibratedWeapon(lastWeaponId);
    const useCustomGrips = !isCore && hasCustomGripOffsets;
    const effectiveRightGripX = useCustomGrips ? _rightGripLocal.x : profile.rightGripLocal.x;
    const effectiveRightGripY = useCustomGrips ? _rightGripLocal.y : profile.rightGripLocal.y;
    const effectiveRightGripZ = useCustomGrips ? _rightGripLocal.z : profile.rightGripLocal.z;
    const effectiveLeftGripX = useCustomGrips ? _leftGripLocal.x : profile.leftGripLocal.x;
    const effectiveLeftGripY = useCustomGrips ? _leftGripLocal.y : profile.leftGripLocal.y;
    const effectiveLeftGripZ = useCustomGrips ? _leftGripLocal.z : profile.leftGripLocal.z;

    // Align hosted pack firearms' measured pistol grip into the same shoulder pocket as AK-47.
    if (!isCore && lastWeaponId !== 'bazooka' && useCustomGrips) {
      _holdOffset.x -= effectiveRightGripX;
      _holdOffset.y -= effectiveRightGripY;
      _holdOffset.z -= effectiveRightGripZ;
    }

    // Rotate the mount offset by aimPitch + live Spine2 chest delta around the shoulder pivot
    // so the buttstock, both shoulders, both arms, and left handgrip move as one rigid unit.
    _holdOffset.applyQuaternion(_mountFrameQuat);
    _holdOffset.x += currentTuning.position.x;
    _holdOffset.y += currentTuning.position.y;
    _holdOffset.z += currentTuning.position.z + recoilOffset;

    const useReloadPose = isReloading && reloadPoseActive && !isDead;
    if (useReloadPose) {
      _holdOffset.addScaledVector(_reloadWeaponOffset, 0.35);
      _reloadWeaponQuat.setFromEuler(_reloadWeaponEuler);
      _reloadWeaponQuat.slerp(_identityQuat, 0.55);
    } else {
      _reloadWeaponQuat.identity();
    }

    weaponMountGroup.position.copy(_shoulderLocal).add(_holdOffset);
    weaponMountGroup.quaternion
      .copy(_mountFrameQuat)
      .multiply(_holdQuat)
      .multiply(_reloadWeaponQuat)
      .multiply(_tuningQuat);

    if (attachedWeapon) {
      attachedWeapon.position.set(0, 0, 0);
      attachedWeapon.rotation.set(0, 0, 0);
      attachedWeapon.scale.setScalar(1);
    }

    syncMuzzleSocket();
    weaponMountGroup.updateMatrixWorld(true);
    weaponMountGroup.getWorldQuaternion(_weaponWorldQuat);

    const activeReloadBlend = useReloadPose
      ? Math.max(reloadPouchBlend, reloadFlatBlend)
      : 0;
    const targetLeftIk = isDead
      ? 0
      : isReloading
        ? THREE.MathUtils.lerp(0.32, 0.88, activeReloadBlend)
        : 1.0;
    const ikRate = dt > 0 ? 1 - Math.exp(-12 * dt) : 1;
    leftIkWeightSmooth += (targetLeftIk - leftIkWeightSmooth) * ikRate;
    const rightIkWeight = isDead ? 0 : 1.0;

    if (!isDead) {
      const rHandOffsetZ = (profile.rightHandZ ?? 0) + (currentTuning.rightHandZ ?? 0);
      const lHandOffsetZ = (profile.leftHandZ ?? 0) + (currentTuning.leftHandZ ?? 0);
      _rightGripWorld
        .set(
          effectiveRightGripX,
          effectiveRightGripY,
          effectiveRightGripZ + rHandOffsetZ
        )
        .applyMatrix4(weaponMountGroup.matrixWorld);
      _leftGripWorld
        .set(
          effectiveLeftGripX,
          effectiveLeftGripY,
          effectiveLeftGripZ + lHandOffsetZ
        )
        .applyMatrix4(weaponMountGroup.matrixWorld);

      if (useReloadPose && reloadPouchBlend > 0.01) {
        _reloadPouchWorld
          .copy(_reloadPouchLocal)
          .applyMatrix4(weaponMountGroup.matrixWorld);
        _leftGripWorld.lerp(_reloadPouchWorld, THREE.MathUtils.clamp(reloadPouchBlend, 0, 1));
      }

      _rightPolePlayer
        .set(
          profile.rightElbowPole.x,
          profile.rightElbowPole.y,
          profile.rightElbowPole.z
        )
        .applyQuaternion(_torsoFollowQ);
      _leftPolePlayer
        .set(
          profile.leftElbowPole.x,
          profile.leftElbowPole.y,
          profile.leftElbowPole.z
        )
        .applyQuaternion(_torsoFollowQ);

      activeRig.applyWeaponHoldIK(
        _rightGripWorld,
        _leftGripWorld,
        _rightPolePlayer,
        _leftPolePlayer,
        rightIkWeight,
        leftIkWeightSmooth,
        {
          weaponWorldQuat: _weaponWorldQuat,
          rightHandFrame: profile.rightHandFrame,
          leftHandFrame: profile.leftHandFrame,
          rightFingerScale: 1.0,
          leftFingerScale: useReloadPose
            ? Math.max(0.2, 1.0 - reloadFlatBlend * 0.7)
            : 1.0,
        }
      );
    }
  };

  const syncWeaponMountToRig = () => {
    if (weaponMountGroup.parent !== root) {
      root.add(weaponMountGroup);
    }
    weaponMountGroup.scale.setScalar(1);
    syncMuzzleSocket();
    if (attachedWeapon) {
      attachedWeapon.position.set(0, 0, 0);
      attachedWeapon.rotation.set(0, 0, 0);
      attachedWeapon.scale.setScalar(1);
    }
    if (activeRig) {
      applyShoulderMountedWeaponPose(
        aimBlendSmooth,
        sprintBlendSmooth,
        0,
        false,
        false,
        0
      );
    }
    weaponMountGroup.visible = weaponVisible && !firstPersonAdsHide;
  };

  const mountTemplate = (tpl: SoldierCharacterTemplate) => {
    if (disposed || tpl.id !== activeCharacterId) return;
    if (activeRig) {
      if (weaponMountGroup.parent === activeRig.rightHandBone) {
        root.add(weaponMountGroup);
      }
      activeRig.dispose();
      activeRig = null;
    }
    const rig = instantiateSoldierCharacterRig(tpl);
    rig.wrapper.visible = !firstPersonAdsHide;
    root.add(rig.wrapper);
    activeRig = rig;
    syncWeaponMountToRig();

    // Immediately pose frame 0 in Mixamo idle + shoulder-mounted weapon hold so there's zero T-pose flash!
    if (animLib) {
      rig.applyPose(
        {
          delta: 0,
          forwardVel: 0,
          rightVel: 0,
          isGrounded: true,
          isJumping: false,
          isSprinting: false,
          crouchBlend: 0,
          proneBlend: 0,
          aimBlend: 0,
          aimPitch: 0,
          isFiring: false,
          isReloading: false,
          isDead: false,
        },
        animLib
      );
      applyShoulderMountedWeaponPose(0, 0, 0, false, false, 0);
    }
  };

  const loadCharacter = (id: SoldierCharacterId) => {
    activeCharacterId = id;
    if (unsubChar) {
      unsubChar();
      unsubChar = null;
    }
    const cached = getCachedSoldierCharacterTemplate(id);
    if (cached) {
      mountTemplate(cached);
    } else {
      unsubChar = subscribeSoldierCharacterReady(id, (tpl) => {
        mountTemplate(tpl);
      });
      void preloadSoldierCharacterTemplate(id);
    }
  };

  // Start loading both soldiers + animation library immediately so switching is instant!
  void preloadAllSoldierAssets();
  loadCharacter(initialCharacterId);

  const setCharacter = (id: SoldierCharacterId) => {
    if (id === activeCharacterId && activeRig) return;
    loadCharacter(id);
  };

  const attachWeapon = (
    weaponRoot: THREE.Object3D,
    rightGripLocalOffset?: THREE.Vector3,
    leftGripLocalOffset?: THREE.Vector3,
    weaponId?: WeaponId
  ) => {
    if (weaponId && weaponId !== lastWeaponId) {
      lastWeaponId = weaponId;
      currentTuning = resolveWeaponHandGripTuning(perWeaponTuningMap, lastWeaponId);
    }
    if (attachedWeapon && attachedWeapon.parent === weaponMountGroup) {
      weaponMountGroup.remove(attachedWeapon);
    }
    attachedWeapon = weaponRoot;
    if (rightGripLocalOffset) {
      _rightGripLocal.copy(rightGripLocalOffset);
      if (leftGripLocalOffset) _leftGripLocal.copy(leftGripLocalOffset);
      else _leftGripLocal.set(0, 0, -0.25);
      hasCustomGripOffsets = true;
    } else {
      _rightGripLocal.set(0, 0, 0);
      _leftGripLocal.set(0, 0, -0.25);
      hasCustomGripOffsets = false;
    }

    weaponMountGroup.add(weaponRoot);
    syncWeaponMountToRig();
  };

  const attachExternalWeaponToRightHand = (
    weaponRoot: THREE.Object3D,
    options: Omit<WeaponAutoCalibrationOptions, 'rightHandBone'> = {}
  ): AutoCalibratedWeaponResult => {
    const calibrated = autoCalibrateWeaponModel(weaponRoot, {
      weaponId: lastWeaponId,
      ...options,
    });
    attachWeapon(calibrated.pivotGroup, undefined, undefined, lastWeaponId);
    return calibrated;
  };

  const update = (input: SoldierAnimInput) => {
    if (disposed) return;
    const dt = Math.min(0.05, Math.max(0, input.delta || 0));

    // Step recoil spring & torso kick impulse
    const force = -180 * recoilOffset - 24 * recoilVel;
    recoilVel += force * dt;
    recoilOffset += recoilVel * dt;
    torsoRecoilKick *= dt > 0 ? Math.exp(-10 * dt) : 1;

    if (muzzleFlashTimer > 0) {
      muzzleFlashTimer = Math.max(0, muzzleFlashTimer - dt);
      muzzleFlash.visible = muzzleFlashTimer > 0 && weaponVisible && !firstPersonAdsHide;
      if (muzzleFlash.visible) {
        muzzleFlash.rotation.z += dt * 45;
        const s = 0.85 + Math.random() * 0.4;
        muzzleFlash.scale.setScalar(s);
      }
    } else {
      muzzleFlash.visible = false;
    }

    if (fireAnimTimer > 0) {
      fireAnimTimer = Math.max(0, fireAnimTimer - dt);
    }

    const speed = Math.hypot(input.forwardVel || 0, input.rightVel || 0);
    const crouching = (input.crouchBlend || 0) > 0.45;
    const prone = (input.proneBlend || 0) > 0.45;

    if (input.isDead) {
      animState = 'death';
    } else if (!input.isGrounded) {
      animState = 'jump';
    } else if (input.reloadProgress !== null && input.reloadProgress >= 0) {
      animState = 'reload';
    } else if (prone || crouching) {
      animState =
        speed > 0.25
          ? 'crouch_walk'
          : (input.aimBlend || 0) > 0.25
            ? 'crouch_aim'
            : 'crouch';
    } else if (speed > 3.1 || input.isSprinting) {
      animState = 'run';
    } else if (speed > 0.25) {
      animState = 'walk';
    } else if ((input.aimBlend || 0) > 0.25) {
      animState = 'aim';
    } else {
      animState = 'idle';
    }

    if (activeRig) {
      const targetAim = THREE.MathUtils.clamp(input.aimBlend || 0, 0, 1);
      const targetSprint = input.isSprinting && speed > 1.8 && !crouching ? 1 : 0;
      const blendRate = dt > 0 ? 1 - Math.exp(-10 * dt) : 1;
      const sprintRate = dt > 0 ? 1 - Math.exp(-8 * dt) : 1;
      aimBlendSmooth += (targetAim - aimBlendSmooth) * blendRate;
      sprintBlendSmooth += (targetSprint - sprintBlendSmooth) * sprintRate;
      const isReloadingNow = input.reloadProgress !== null && input.reloadProgress >= 0;
      if (!isReloadingNow) {
        reloadPoseActive = false;
        reloadPouchBlend = 0;
        reloadFlatBlend = 0;
      }

      activeRig.wrapper.visible = !firstPersonAdsHide;
      activeRig.applyPose(
        {
          delta: dt,
          forwardVel: input.forwardVel || 0,
          rightVel: input.rightVel || 0,
          isGrounded: input.isGrounded,
          isJumping: Boolean(input.isJumping),
          isSprinting: Boolean(input.isSprinting),
          crouchBlend: input.crouchBlend || 0,
          proneBlend: input.proneBlend || 0,
          aimBlend: input.aimBlend || 0,
          aimPitch: input.aimPitch || 0,
          isFiring: fireAnimTimer > 0,
          isReloading: isReloadingNow,
          isDead: Boolean(input.isDead),
          recoilKick: torsoRecoilKick,
          sprintBlend: sprintBlendSmooth,
        },
        animLib
      );
      applyShoulderMountedWeaponPose(
        aimBlendSmooth,
        sprintBlendSmooth,
        input.aimPitch || 0,
        isReloadingNow,
        Boolean(input.isDead),
        dt
      );
      weaponMountGroup.visible = weaponVisible && !firstPersonAdsHide && !input.isDead;
    } else if (input.isGrounded && !input.isDead && speed > 0.25 && dt > 0) {
      // Keep weapon walk/run bob responsive from frame 1 on mobile while the GLB finishes loading
      const strideRate = input.isSprinting || speed > 3.1 ? 10.5 : crouching || prone ? 5.2 : 7.4;
      fallbackStridePhase += dt * strideRate * Math.min(1.6, Math.max(0.55, speed / 3.5));
    }

  };

  return {
    root,
    update,
    attachWeapon,
    attachExternalWeaponToRightHand,
    setCharacter,
    getCharacterId: () => activeCharacterId,
    getActiveClipKey: () => activeRig?.activeClip ?? 'idle',
    getCharacterLabelAr: () => SOLDIER_CHARACTER_SPECS[activeCharacterId].labelAr,
    setSciFiTargetingToolEquipped: (equipped: boolean) => {
      sciFiToolEquipped = Boolean(equipped);
      if (sciFiToolEquipped && !sciFiTool) {
        sciFiTool = createSciFiTargetingTool();
        weaponMountGroup.add(sciFiTool.root);
      }
      if (sciFiTool) sciFiTool.root.visible = sciFiToolEquipped && !firstPersonAdsHide;
    },
    getSciFiTargetingTool: () => sciFiTool,
    getHandGripSocket: () => weaponMountGroup,
    getHandGripSocketTuning: () => cloneHandGripSocketTuning(currentTuning),
    getHandGripSocketTuningKey: (): HandGripSocketTuningKey =>
      sciFiToolEquipped ? 'scifi_tool' : lastWeaponId,
    getHandGripSocketTuningMap: () => perWeaponTuningMap,
    setHandGripSocketTuning: (tuning: HandGripSocketTuning, persist = true) => {
      currentTuning = cloneHandGripSocketTuning(tuning);
      const key: HandGripSocketTuningKey = sciFiToolEquipped ? 'scifi_tool' : lastWeaponId;
      perWeaponTuningMap = { ...perWeaponTuningMap, [key]: currentTuning };
      if (persist) savePerWeaponHandGripSocketTuning(perWeaponTuningMap);
      syncWeaponMountToRig();
    },
    setHandGripSocketTuningMap: (map: PerWeaponHandGripSocketTuningMap, persist = true) => {
      perWeaponTuningMap = { ...map };
      const key: HandGripSocketTuningKey = sciFiToolEquipped ? 'scifi_tool' : lastWeaponId;
      currentTuning = resolveWeaponHandGripTuning(perWeaponTuningMap, key);
      if (persist) savePerWeaponHandGripSocketTuning(perWeaponTuningMap);
      syncWeaponMountToRig();
    },
    recalibrateHandGripSocket: () => {
      syncWeaponMountToRig();
    },
    updateWeaponGripOffset: (
      rightGripLocalOffset: THREE.Vector3,
      leftGripLocalOffset?: THREE.Vector3,
      weaponId?: WeaponId
    ) => {
      if (weaponId && weaponId !== lastWeaponId) {
        lastWeaponId = weaponId;
        const key: HandGripSocketTuningKey = sciFiToolEquipped ? 'scifi_tool' : lastWeaponId;
        currentTuning = resolveWeaponHandGripTuning(perWeaponTuningMap, key);
      }
      _rightGripLocal.copy(rightGripLocalOffset);
      if (leftGripLocalOffset) _leftGripLocal.copy(leftGripLocalOffset);
      hasCustomGripOffsets = true;
      syncWeaponMountToRig();
    },
    setWeaponVisible: (visible: boolean) => {
      weaponVisible = visible;
      weaponMountGroup.visible = visible && !firstPersonAdsHide;
    },
    isGlbReady: () => activeRig !== null,
    getAnimState: () => animState,
    triggerRecoil: () => {
      recoilVel += 0.35;
      torsoRecoilKick = Math.min(1.0, torsoRecoilKick + 0.55);
      fireAnimTimer = 0.24;
    },
    triggerMuzzleFlash: () => {
      muzzleFlashTimer = MUZZLE_FLASH_DURATION_SEC;
      muzzleFlash.visible = weaponVisible && !firstPersonAdsHide;
    },
    getMuzzleSocket: () => muzzleSocket,
    getMuzzleWorldPosition: (out: THREE.Vector3) => {
      muzzleSocket.updateMatrixWorld(true);
      muzzleSocket.getWorldPosition(out);
      return true;
    },
    getStridePhase: () => (activeRig ? activeRig.stridePhase : fallbackStridePhase),
    setFirstPersonAdsHide: (hide: boolean) => {
      firstPersonAdsHide = hide;
      if (activeRig) activeRig.wrapper.visible = !hide;
      weaponMountGroup.visible = weaponVisible && !hide;
      if (sciFiTool) sciFiTool.root.visible = sciFiToolEquipped && !hide;
    },
    setUniformColor: (_colorId: UniformColorId) => {
      // Preserve authentic embedded PBR textures of Ukrainian & Sand soldiers
    },
    setEquipment: (_hasArmor: boolean, _hasBackpack: boolean) => {
      // Authentic tactical gear is baked directly into both GLBs
    },
    solveArmsIK: (
      _r: THREE.Object3D,
      _l: THREE.Object3D,
      _mode?: 'vertical' | 'underbarrel',
      weaponId?: WeaponId,
      _aimWorldTarget?: THREE.Vector3 | null,
      _muzzlePointObj?: THREE.Object3D | null,
      reloadPose?: WeaponReloadPose | null
    ) => {
      if (reloadPose && reloadPose.active) {
        reloadPoseActive = true;
        _reloadWeaponOffset.copy(reloadPose.weaponOffset);
        _reloadWeaponEuler.copy(reloadPose.weaponRotOffset);
        _reloadPouchLocal.copy(reloadPose.pouchLocalOffset);
        reloadPouchBlend = reloadPose.pouchPullBlend;
        reloadFlatBlend = reloadPose.leftGripFlatBlend;
      } else {
        reloadPoseActive = false;
        reloadPouchBlend = 0;
        reloadFlatBlend = 0;
      }
      if (weaponId && weaponId !== lastWeaponId) {
        lastWeaponId = weaponId;
        currentTuning = resolveWeaponHandGripTuning(perWeaponTuningMap, lastWeaponId);
        syncWeaponMountToRig();
      }
    },
    dispose: () => {
      if (disposed) return;
      disposed = true;
      unsubChar?.();
      unsubChar = null;
      unsubAnim?.();
      unsubAnim = null;
      if (attachedWeapon && attachedWeapon.parent === weaponMountGroup) {
        weaponMountGroup.remove(attachedWeapon);
      }
      attachedWeapon = null;
      sciFiTool?.dispose();
      sciFiTool = null;
      activeRig?.dispose();
      activeRig = null;
      root.remove(weaponMountGroup);
    },
  };
}
