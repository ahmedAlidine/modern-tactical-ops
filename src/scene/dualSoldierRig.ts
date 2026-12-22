import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { registerSafeGlbTexturePlugin } from './gltfTexturePlugin';
import { fetchAssetBufferSmart } from '../utils/offlineAssetCache';
import { SoldierCharacterId } from '../types/controls';
import {
  BakedClipData,
  BakedSoldierAnimLibrary,
  SoldierAnimClipKey,
  getCachedSoldierAnimLibrary,
  preloadSoldierAnimLibrary,
  sampleClipBoneDelta,
  sampleClipHipsOffset,
  selectSoldierAnimClipKey,
  subscribeSoldierAnimLibraryReady,
} from './soldierAnimLibrary';
import {
  HandGripFrame,
  computeCanonicalHandBasisQuat,
  enforceTorsoElbowClearance,
  solveTwoBoneArmIK,
} from './weaponHoldProfiles';

/**
 * Character loader & Mixamo retargeter for the game soldier:
 *   `ukrainian` — `ukrainian_soldier.glb` (Mixamo T-pose `mixamorig:*` skeleton)
 *
 * Uses the exact 38-clip real Mixamo animation library baked from:
 *   - Idle.fbx
 *   - Rifle Run (1).fbx
 *   - Basic Shooter Pack.zip
 *   - Rifle 8-Way Locomotion Pack.zip
 */

export const SOLDIER_REFERENCE_HEIGHT_M = 1.85;
export const SOLDIER_CROSSFADE_SEC = 0.18;

export interface SoldierCharacterSpec {
  id: SoldierCharacterId;
  labelAr: string;
  shortLabelAr: string;
  localPath: string;
  primaryUrl: string;
  fallbackUrl: string;
  estimatedBytes: number;
  accentHex: string;
}

export const SOLDIER_CHARACTER_SPECS: Readonly<
  Record<SoldierCharacterId, SoldierCharacterSpec>
> = {
  ukrainian: {
    id: 'ukrainian',
    labelAr: 'الجندي الأوكراني',
    shortLabelAr: 'الأوكراني',
    localPath: './assets/models/ukrainian_soldier.glb',
    primaryUrl:
      'https://cdn.jsdelivr.net/gh/ahmedAlidine/game-assets@main/ukrainian_soldier.glb',
    fallbackUrl:
      'https://raw.githubusercontent.com/ahmedAlidine/game-assets/main/ukrainian_soldier.glb',
    estimatedBytes: 9_394_296,
    accentHex: '#38bdf8',
  },
};

export const SOLDIER_CHARACTER_ORDER: readonly SoldierCharacterId[] = [
  'ukrainian',
];

export function getNextSoldierCharacterId(
  _current: SoldierCharacterId
): SoldierCharacterId {
  return 'ukrainian';
}

/**
 * Exact canonical-bone -> target-bone-matcher for both GLB rigs.
 * Topological order guarantees parents are always updated before children.
 */
const CANONICAL_TOPOLOGICAL_ORDER: readonly string[] = [
  'Hips',
  'Spine',
  'Spine1',
  'Spine2',
  'Neck',
  'Head',
  'LeftShoulder',
  'LeftArm',
  'LeftForeArm',
  'LeftHand',
  'LeftHandThumb1',
  'LeftHandThumb2',
  'LeftHandThumb3',
  'LeftHandIndex1',
  'LeftHandIndex2',
  'LeftHandIndex3',
  'RightShoulder',
  'RightArm',
  'RightForeArm',
  'RightHand',
  'RightHandThumb1',
  'RightHandThumb2',
  'RightHandThumb3',
  'RightHandIndex1',
  'RightHandIndex2',
  'RightHandIndex3',
  'LeftUpLeg',
  'LeftLeg',
  'LeftFoot',
  'LeftToeBase',
  'RightUpLeg',
  'RightLeg',
  'RightFoot',
  'RightToeBase',
];

/** Direction child used to compute exact rest-pose -> T-pose alignment */
const ALIGN_CHILD_MAP: Readonly<Record<string, string>> = {
  Spine: 'Spine1',
  Spine1: 'Spine2',
  Spine2: 'Head',
  Neck: 'Head',
  LeftArm: 'LeftForeArm',
  LeftForeArm: 'LeftHand',
  RightArm: 'RightForeArm',
  RightForeArm: 'RightHand',
  LeftUpLeg: 'LeftLeg',
  LeftLeg: 'LeftFoot',
  RightUpLeg: 'RightLeg',
  RightLeg: 'RightFoot',
};

/** Mixamo T-pose target bone directions in game space (-Z forward, +Y up, +X right) */
const MIXAMO_TPOSE_DIR_IN_GAME_SPACE: Readonly<Record<string, readonly [number, number, number]>> = {
  Spine: [0, 1, 0],
  Spine1: [0, 1, 0],
  Spine2: [0, 1, 0],
  Neck: [0, 1, 0],
  LeftArm: [-1, 0, 0],
  LeftForeArm: [-1, 0, 0],
  RightArm: [1, 0, 0],
  RightForeArm: [1, 0, 0],
  LeftUpLeg: [0, -1, 0],
  LeftLeg: [0, -1, 0],
  RightUpLeg: [0, -1, 0],
  RightLeg: [0, -1, 0],
};

function findRigBoneForCanonical(
  _characterId: SoldierCharacterId,
  bonesByName: ReadonlyMap<string, THREE.Object3D>,
  canonical: string
): THREE.Object3D | null {
  const targetLower = canonical.toLowerCase();
  for (const [name, obj] of bonesByName) {
    const stripped = name
      .replace(/^mixamorig\d*[:|._-]?/i, '')
      .replace(/_\d+$/, '')
      .toLowerCase();
    if (stripped === targetLower) return obj;
  }
  return null;
}

export interface CharacterBoneCalibration {
  canonical: string;
  boneName: string;
  /** World quaternion of the bone in the normalized wrapper's rest pose */
  restWorldQuat: THREE.Quaternion;
  /** Local quaternion of the bone relative to its parent in the rest pose */
  restLocalQuat: THREE.Quaternion;
  /** Rotation aligning this bone's rest direction onto Mixamo T-pose in wrapper space */
  alignToTPoseQuat: THREE.Quaternion;
  /** True for bones whose parent is calibrated in our ordered list */
  hasParentInChain: boolean;
}

export interface SoldierCharacterTemplate {
  id: SoldierCharacterId;
  scene: THREE.Group;
  modelRoot: THREE.Group;
  soldierHeightM: number;
  hipsRestPosLocal: THREE.Vector3;
  hipsWorldToLocalScale: number;
  hipsRestYWorldM: number;
  rightHandBoneName: string;
  leftHandBoneName: string;
  headBoneName: string;
  spine2BoneName: string;
  rightShoulderBoneName: string;
  rightArmBoneName: string;
  rightForeArmBoneName: string;
  leftShoulderBoneName: string;
  leftArmBoneName: string;
  leftForeArmBoneName: string;
  rightUpperArmLenM: number;
  rightForeArmLenM: number;
  leftUpperArmLenM: number;
  leftForeArmLenM: number;
  rightPalmOffsetM: number;
  leftPalmOffsetM: number;
  rightHandBasisOffsetQ: THREE.Quaternion;
  leftHandBasisOffsetQ: THREE.Quaternion;
  boneCalibrations: readonly CharacterBoneCalibration[];
  /** Foot joint height above ground Y=0 in rest pose (meters) for exact boot grounding */
  restFootJointHeightM: number;
  /** Foot lowest rest Y offset relative to wrapper Y=0 for crisp grounding */
  hipsOffsetYToGroundM: number;
}

function normalizeAndCalibrateSoldier(
  id: SoldierCharacterId,
  rawScene: THREE.Group
): SoldierCharacterTemplate {
  rawScene.updateMatrixWorld(true);

  const wrapper = new THREE.Group();
  wrapper.name = `soldierCharacter_${id}`;
  wrapper.userData.ignoreRaycast = true;

  const modelRoot = new THREE.Group();
  modelRoot.name = 'soldierModel';
  // Both raw GLBs face +Z; rotate 180 deg around +Y to face game -Z forward
  modelRoot.rotation.y = Math.PI;
  modelRoot.add(rawScene);
  wrapper.add(modelRoot);

  // Configure PBR materials safely (preserve embedded textures, fix opaque sorting & dark visor)
  rawScene.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.frustumCulled = false;
    mesh.userData.ignoreRaycast = true;
    mesh.visible = true;

    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const rawMat of mats) {
      const m = rawMat as THREE.MeshStandardMaterial;
      if (!m || !m.isMeshStandardMaterial) continue;
      if (m.map) {
        m.map.colorSpace = THREE.SRGBColorSpace;
        m.map.needsUpdate = true;
      }
      // Ukrainian GLB uses alphaMode=BLEND with packed RGBA sheets; alphaTest avoids inside-out sorting
      m.transparent = false;
      m.alphaTest = 0.4;
      m.depthWrite = true;
      m.side = THREE.DoubleSide;
      m.roughness = THREE.MathUtils.clamp(m.roughness, 0.58, 0.92);
      m.metalness = THREE.MathUtils.clamp(m.metalness, 0.02, 0.14);
      m.envMapIntensity = 0.45;
      m.needsUpdate = true;
    }
  });

  // Collect all bone/node names
  const bonesByName = new Map<string, THREE.Object3D>();
  rawScene.traverse((obj) => {
    if (obj.name && !bonesByName.has(obj.name)) {
      bonesByName.set(obj.name, obj);
    }
  });

  // Measure raw bounds from actual mesh vertices (robust across Mixamo cm scale & Sketchfab transforms)
  wrapper.updateMatrixWorld(true);
  const rawBox = new THREE.Box3().setFromObject(wrapper);
  const rawSize = new THREE.Vector3();
  rawBox.getSize(rawSize);
  const rawHeight = rawSize.y > 0.05 ? rawSize.y : SOLDIER_REFERENCE_HEIGHT_M;
  const uniformScale = SOLDIER_REFERENCE_HEIGHT_M / rawHeight;
  wrapper.scale.setScalar(uniformScale);
  wrapper.updateMatrixWorld(true);

  // Center X/Z around pelvis (or box center) and seat boots strictly at Y = 0.000m
  const scaledBox = new THREE.Box3().setFromObject(wrapper);
  const scaledCenter = new THREE.Vector3();
  scaledBox.getCenter(scaledCenter);
  const hipsNode = findRigBoneForCanonical(id, bonesByName, 'Hips');
  let cx = scaledCenter.x;
  let cz = scaledCenter.z;
  if (hipsNode) {
    const hw = hipsNode.getWorldPosition(new THREE.Vector3());
    cx = hw.x;
    cz = hw.z;
  }
  modelRoot.position.set(
    modelRoot.position.x - cx / uniformScale,
    modelRoot.position.y - scaledBox.min.y / uniformScale,
    modelRoot.position.z - cz / uniformScale
  );
  wrapper.updateMatrixWorld(true);

  // Measurehips world height and scale factor for translating meter bob offsets into local bone space
  const hipsRestPosLocal = hipsNode ? hipsNode.position.clone() : new THREE.Vector3();
  const hipsWorldPos = hipsNode
    ? hipsNode.getWorldPosition(new THREE.Vector3())
    : new THREE.Vector3(0, 0.96, 0);
  let hipsWorldToLocalScale = 1.0;
  if (hipsNode && hipsNode.parent) {
    const pScale = hipsNode.parent.getWorldScale(new THREE.Vector3());
    const avg = (Math.abs(pScale.x) + Math.abs(pScale.y) + Math.abs(pScale.z)) / 3;
    hipsWorldToLocalScale = avg > 1e-5 ? 1.0 / avg : 1.0;
  }

  // Calibrate every canonical bone in topological order (parents before children)
  const boneMapByCanonical = new Map<string, THREE.Object3D>();
  const worldPosByCanonical = new Map<string, THREE.Vector3>();
  for (const canonical of CANONICAL_TOPOLOGICAL_ORDER) {
    const bone = findRigBoneForCanonical(id, bonesByName, canonical);
    if (bone) {
      boneMapByCanonical.set(canonical, bone);
      worldPosByCanonical.set(canonical, bone.getWorldPosition(new THREE.Vector3()));
    }
  }

  const calibrations: CharacterBoneCalibration[] = [];
  const calByCanonical = new Map<string, CharacterBoneCalibration>();
  const _dirA = new THREE.Vector3();
  const _dirB = new THREE.Vector3();

  for (const canonical of CANONICAL_TOPOLOGICAL_ORDER) {
    const bone = boneMapByCanonical.get(canonical);
    if (!bone) continue;
    const restWorldQuat = bone.getWorldQuaternion(new THREE.Quaternion());
    const alignToTPoseQuat = new THREE.Quaternion();

    const childKey = ALIGN_CHILD_MAP[canonical];
    const targetDirArr = MIXAMO_TPOSE_DIR_IN_GAME_SPACE[canonical];
    if (childKey && targetDirArr) {
      const pPos = worldPosByCanonical.get(canonical);
      const cPos = worldPosByCanonical.get(childKey);
      if (pPos && cPos) {
        _dirA.subVectors(cPos, pPos);
        if (_dirA.lengthSq() > 1e-6) {
          _dirA.normalize();
          _dirB.set(targetDirArr[0], targetDirArr[1], targetDirArr[2]).normalize();
          alignToTPoseQuat.setFromUnitVectors(_dirA, _dirB);
        }
      }
    } else if (canonical === 'LeftHand') {
      const armCal = calByCanonical.get('LeftForeArm');
      if (armCal) alignToTPoseQuat.copy(armCal.alignToTPoseQuat);
    } else if (canonical === 'RightHand') {
      const armCal = calByCanonical.get('RightForeArm');
      if (armCal) alignToTPoseQuat.copy(armCal.alignToTPoseQuat);
    }

    const cal: CharacterBoneCalibration = {
      canonical,
      boneName: bone.name,
      restWorldQuat,
      restLocalQuat: bone.quaternion.clone().normalize(),
      alignToTPoseQuat,
      hasParentInChain: canonical !== 'Hips',
    };
    calibrations.push(cal);
    calByCanonical.set(canonical, cal);
  }

  const rightHandBone = boneMapByCanonical.get('RightHand');
  const leftHandBone = boneMapByCanonical.get('LeftHand');
  const headBone = boneMapByCanonical.get('Head');
  const spine2Bone = boneMapByCanonical.get('Spine2') ?? boneMapByCanonical.get('Spine1');
  const rightShoulderBone = boneMapByCanonical.get('RightShoulder');
  const rightArmBone = boneMapByCanonical.get('RightArm');
  const rightForeArmBone = boneMapByCanonical.get('RightForeArm');
  const leftShoulderBone = boneMapByCanonical.get('LeftShoulder');
  const leftArmBone = boneMapByCanonical.get('LeftArm');
  const leftForeArmBone = boneMapByCanonical.get('LeftForeArm');

  const measureSeg = (a: string, b: string, fallback: number): number => {
    const pa = worldPosByCanonical.get(a);
    const pb = worldPosByCanonical.get(b);
    if (!pa || !pb) return fallback;
    const d = pa.distanceTo(pb);
    return Number.isFinite(d) && d > 0.04 ? THREE.MathUtils.clamp(d, 0.16, 0.44) : fallback;
  };
  const measurePalm = (hand: string, idx1: string, fallback: number): number => {
    const pa = worldPosByCanonical.get(hand);
    const pb = worldPosByCanonical.get(idx1);
    if (!pa || !pb) return fallback;
    const d = pa.distanceTo(pb) * 0.65;
    return Number.isFinite(d) && d > 0.025 ? THREE.MathUtils.clamp(d, 0.04, 0.08) : fallback;
  };

  const measureHandBasisOffsetQ = (
    handKey: string,
    idx1Key: string,
    thumb1Key: string,
    isRight: boolean
  ): THREE.Quaternion => {
    const handCal = calByCanonical.get(handKey);
    const pHand = worldPosByCanonical.get(handKey);
    const pIdx = worldPosByCanonical.get(idx1Key);
    const pThumb = worldPosByCanonical.get(thumb1Key);
    if (!handCal || !pHand || !pIdx || !pThumb) return new THREE.Quaternion();
    const distal = pIdx.clone().sub(pHand).normalize();
    const thumb = pThumb.clone().sub(pHand).normalize();
    // Cross product sign matches right-handed outward palm normal on both hands
    const palm = isRight
      ? new THREE.Vector3().crossVectors(thumb, distal)
      : new THREE.Vector3().crossVectors(distal, thumb);
    if (palm.lengthSq() < 1e-6) return new THREE.Quaternion();
    palm.normalize();
    const basisRestQ = computeCanonicalHandBasisQuat(distal, palm, new THREE.Quaternion());
    // Satisfies: basisRestQ * offsetQ = handCal.restWorldQuat
    return basisRestQ.invert().multiply(handCal.restWorldQuat).normalize();
  };

  const rightHandBasisOffsetQ = measureHandBasisOffsetQ(
    'RightHand',
    'RightHandIndex1',
    'RightHandThumb1',
    true
  );
  const leftHandBasisOffsetQ = measureHandBasisOffsetQ(
    'LeftHand',
    'LeftHandIndex1',
    'LeftHandThumb1',
    false
  );

  const leftFootPos = worldPosByCanonical.get('LeftFoot');
  const rightFootPos = worldPosByCanonical.get('RightFoot');
  const restFootJointHeightM =
    leftFootPos && rightFootPos
      ? THREE.MathUtils.clamp(Math.min(leftFootPos.y, rightFootPos.y), 0.04, 0.22)
      : 0.095;

  return {
    id,
    scene: wrapper,
    modelRoot,
    soldierHeightM: SOLDIER_REFERENCE_HEIGHT_M,
    hipsRestPosLocal,
    hipsWorldToLocalScale,
    hipsRestYWorldM: hipsWorldPos.y,
    rightHandBoneName: rightHandBone?.name ?? '',
    leftHandBoneName: leftHandBone?.name ?? '',
    headBoneName: headBone?.name ?? '',
    spine2BoneName: spine2Bone?.name ?? '',
    rightShoulderBoneName: rightShoulderBone?.name ?? '',
    rightArmBoneName: rightArmBone?.name ?? '',
    rightForeArmBoneName: rightForeArmBone?.name ?? '',
    leftShoulderBoneName: leftShoulderBone?.name ?? '',
    leftArmBoneName: leftArmBone?.name ?? '',
    leftForeArmBoneName: leftForeArmBone?.name ?? '',
    rightUpperArmLenM: measureSeg('RightArm', 'RightForeArm', 0.28),
    rightForeArmLenM: measureSeg('RightForeArm', 'RightHand', 0.26),
    leftUpperArmLenM: measureSeg('LeftArm', 'LeftForeArm', 0.28),
    leftForeArmLenM: measureSeg('LeftForeArm', 'LeftHand', 0.26),
    rightPalmOffsetM: measurePalm('RightHand', 'RightHandIndex1', 0.055),
    leftPalmOffsetM: measurePalm('LeftHand', 'LeftHandIndex1', 0.055),
    rightHandBasisOffsetQ,
    leftHandBasisOffsetQ,
    boneCalibrations: calibrations,
    restFootJointHeightM,
    hipsOffsetYToGroundM: 0,
  };
}

// Per-character cache
const templateCache = new Map<SoldierCharacterId, SoldierCharacterTemplate>();
const loadPromiseCache = new Map<SoldierCharacterId, Promise<SoldierCharacterTemplate | null>>();
const readyListeners = new Map<
  SoldierCharacterId,
  Set<(tpl: SoldierCharacterTemplate) => void>
>();

export function getCachedSoldierCharacterTemplate(
  id: SoldierCharacterId
): SoldierCharacterTemplate | null {
  return templateCache.get(id) ?? null;
}

export function subscribeSoldierCharacterReady(
  id: SoldierCharacterId,
  cb: (tpl: SoldierCharacterTemplate) => void
): () => void {
  const existing = templateCache.get(id);
  if (existing) {
    cb(existing);
    return () => undefined;
  }
  let set = readyListeners.get(id);
  if (!set) {
    set = new Set();
    readyListeners.set(id, set);
  }
  set.add(cb);
  return () => {
    set?.delete(cb);
  };
}

export function preloadSoldierCharacterTemplate(
  id: SoldierCharacterId
): Promise<SoldierCharacterTemplate | null> {
  const cached = templateCache.get(id);
  if (cached) return Promise.resolve(cached);
  const inflight = loadPromiseCache.get(id);
  if (inflight) return inflight;

  const spec = SOLDIER_CHARACTER_SPECS[id];
  const promise = (async (): Promise<SoldierCharacterTemplate | null> => {
    try {
      const glbBuf = await fetchAssetBufferSmart(spec.localPath, spec.primaryUrl, {
        fallbackUrls: [spec.fallbackUrl],
        kind: 'glb',
        mimeType: 'model/gltf-binary',
        timeoutMs: 60000,
      });
      if (!glbBuf) {
        loadPromiseCache.delete(id);
        return null;
      }

      const gltfLoader = new GLTFLoader();
      registerSafeGlbTexturePlugin(gltfLoader);
      const gltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) => {
        gltfLoader.parse(glbBuf, '', resolve, reject);
      });

      const tpl = normalizeAndCalibrateSoldier(id, gltf.scene);
      templateCache.set(id, tpl);
      const listeners = readyListeners.get(id);
      if (listeners) {
        for (const fn of listeners) {
          try {
            fn(tpl);
          } catch {
            // isolate individual listener errors
          }
        }
        listeners.clear();
      }
      return tpl;
    } catch (err) {
      console.warn(`[DualSoldierRig] Failed to load ${id} soldier GLB:`, err);
      loadPromiseCache.delete(id);
      return null;
    }
  })();

  loadPromiseCache.set(id, promise);
  return promise;
}

export function preloadAllSoldierAssets(): Promise<void> {
  return Promise.all([
    preloadSoldierAnimLibrary(),
    preloadSoldierCharacterTemplate('ukrainian'),
  ]).then(() => undefined);
}

// Zero-GC scratch objects for real-time retargeting
const _deltaCurr = new THREE.Quaternion();
const _deltaPrev = new THREE.Quaternion();
const _deltaBlend = new THREE.Quaternion();
const _targetWorldQ = new THREE.Quaternion();
const _parentWorldQ = new THREE.Quaternion();
const _parentInvQ = new THREE.Quaternion();
const _rootWorldQ = new THREE.Quaternion();
const _rootInvQ = new THREE.Quaternion();
const _localQ = new THREE.Quaternion();
const _pitchDeltaQ = new THREE.Quaternion();
const _pitchAxis = new THREE.Vector3(1, 0, 0);
const _hipsOffCurr = new THREE.Vector3();
const _hipsOffPrev = new THREE.Vector3();
const _hipsOffBlend = new THREE.Vector3();
const _hipsLocalDelta = new THREE.Vector3();

const _ikShoulderW = new THREE.Vector3();
const _ikWristTargetW = new THREE.Vector3();
const _ikClampedTargetW = new THREE.Vector3();
const _ikElbowW = new THREE.Vector3();
const _ikPoleW = new THREE.Vector3();
const _ikBaseDirW = new THREE.Vector3();
const _ikDesiredDirW = new THREE.Vector3();
const _ikAlignW = new THREE.Quaternion();
const _ikCurrWQ = new THREE.Quaternion();
const _ikHandPullDir = new THREE.Vector3();
const _ikChildW = new THREE.Vector3();
const _ikBonePosW = new THREE.Vector3();
const _ikSwingQ = new THREE.Quaternion();
const _ikSavedHandWQ = new THREE.Quaternion();
const _ikFingerDirW = new THREE.Vector3();
const _ikPalmNormalW = new THREE.Vector3();
const _ikBasisQ = new THREE.Quaternion();
const _ikCurlQ = new THREE.Quaternion();
const _ikFingerTargetQ = new THREE.Quaternion();
const _yawAxis = new THREE.Vector3(0, 1, 0);
const _rollAxis = new THREE.Vector3(0, 0, 1);
const _torsoYawQ = new THREE.Quaternion();
const _torsoRollQ = new THREE.Quaternion();
const _ikElbowLocal = new THREE.Vector3();
const _ikShoulderLocal = new THREE.Vector3();
const _footLW = new THREE.Vector3();
const _footRW = new THREE.Vector3();
const _footLocalL = new THREE.Vector3();
const _footLocalR = new THREE.Vector3();
const _refCurrQ = new THREE.Quaternion();
const _refPrevQ = new THREE.Quaternion();
const _refBlendQ = new THREE.Quaternion();
const _refInvQ = new THREE.Quaternion();
const _oscQ = new THREE.Quaternion();
const _oscClampedQ = new THREE.Quaternion();
const _procTorsoDynQ = new THREE.Quaternion();
const _identityQ = new THREE.Quaternion();

/**
 * Maximum soft-clamped angular deviation (radians) allowed for upper-spine
 * baked clip oscillation relative to each clip's mean posture.
 * Keeps `idle_aim` / `walk_f` / `run_f` virtually 1:1 while taming unarmed-style
 * extreme whip in `sprint_f` (~70° yaw / ~35° roll -> smooth ~±10° tactical twist).
 */
export const SPINE1_MAX_DYN_ANGLE_RAD = 0.14;
export const SPINE2_MAX_DYN_ANGLE_RAD = 0.175;

const _clipMeanBoneCache = new WeakMap<BakedClipData, Map<string, THREE.Quaternion>>();

/**
 * Computes the normalized hemisphere-aligned mean delta quaternion for a bone
 * across all frames of a baked animation clip. Cached per clip.
 */
export function computeClipMeanBoneDelta(
  clip: BakedClipData,
  lib: BakedSoldierAnimLibrary,
  boneName: string,
  outQuat: THREE.Quaternion = new THREE.Quaternion()
): THREE.Quaternion {
  let perBone = _clipMeanBoneCache.get(clip);
  if (!perBone) {
    perBone = new Map();
    _clipMeanBoneCache.set(clip, perBone);
  }
  const existing = perBone.get(boneName);
  if (existing) {
    return outQuat.copy(existing);
  }

  const boneIdx = lib.boneIndexByName.get(boneName);
  if (boneIdx === undefined || clip.nFrames <= 0) {
    const id = new THREE.Quaternion();
    perBone.set(boneName, id);
    return outQuat.copy(id);
  }

  const nBones = lib.bones.length;
  const invScale = 1 / 32767;
  const q = clip.quats;
  const o0 = boneIdx * 4;
  const refX = q[o0] * invScale;
  const refY = q[o0 + 1] * invScale;
  const refZ = q[o0 + 2] * invScale;
  const refW = q[o0 + 3] * invScale;

  let sx = 0;
  let sy = 0;
  let sz = 0;
  let sw = 0;
  for (let f = 0; f < clip.nFrames; f++) {
    const o = (f * nBones + boneIdx) * 4;
    let qx = q[o] * invScale;
    let qy = q[o + 1] * invScale;
    let qz = q[o + 2] * invScale;
    let qw = q[o + 3] * invScale;
    if (refX * qx + refY * qy + refZ * qz + refW * qw < 0) {
      qx = -qx;
      qy = -qy;
      qz = -qz;
      qw = -qw;
    }
    sx += qx;
    sy += qy;
    sz += qz;
    sw += qw;
  }

  const mean = new THREE.Quaternion(sx, sy, sz, sw);
  if (mean.lengthSq() < 1e-8) {
    mean.identity();
  } else {
    mean.normalize();
  }
  perBone.set(boneName, mean);
  return outQuat.copy(mean);
}

/**
 * Smoothly soft-clamps a bone's dynamic oscillation `currDelta * inv(refDelta)`
 * using `maxAngleRad * tanh(angle / maxAngleRad)` so small natural motions stay
 * ~1:1 while extreme clip whip saturates smoothly without any kink or snap.
 * Writes the soft-clamped pure dynamic delta into `outDynOsc` and recomposed
 * target bone delta `outDynOsc * refDelta` into `outClampedDelta`. Zero-GC.
 */
export function softClampQuatDeltaAroundRef(
  currDelta: THREE.Quaternion,
  refDelta: THREE.Quaternion,
  maxAngleRad: number,
  outClampedDelta: THREE.Quaternion,
  outDynOsc: THREE.Quaternion = _oscClampedQ
): THREE.Quaternion {
  _refInvQ.copy(refDelta).conjugate();
  _oscQ.copy(currDelta).multiply(_refInvQ).normalize();
  // Ensure shortest-arc hemisphere (w >= 0) so angle lies in [0, pi]
  if (_oscQ.w < 0) {
    _oscQ.set(-_oscQ.x, -_oscQ.y, -_oscQ.z, -_oscQ.w);
  }
  const wClamped = THREE.MathUtils.clamp(_oscQ.w, -1, 1);
  const angle = 2 * Math.acos(wClamped);
  if (angle > 1e-4 && maxAngleRad > 1e-4) {
    const softAngle = maxAngleRad * Math.tanh(angle / maxAngleRad);
    const scale = Math.min(1, softAngle / angle);
    outDynOsc.copy(_identityQ).slerp(_oscQ, scale).normalize();
  } else {
    outDynOsc.copy(_oscQ);
  }
  return outClampedDelta.copy(outDynOsc).multiply(refDelta).normalize();
}

export interface WeaponHoldIKOptions {
  weaponWorldQuat?: THREE.Quaternion;
  rightHandFrame?: HandGripFrame;
  leftHandFrame?: HandGripFrame;
  rightFingerScale?: number;
  leftFingerScale?: number;
}

export interface RigPoseUpdateInput {
  delta: number;
  forwardVel: number;
  rightVel: number;
  isGrounded: boolean;
  isJumping: boolean;
  isSprinting: boolean;
  crouchBlend: number;
  proneBlend: number;
  aimBlend: number;
  aimPitch: number;
  isFiring: boolean;
  isReloading: boolean;
  isDead: boolean;
  /** Optional smooth recoil kick [0..1+] applied to upper torso backward pitch. */
  recoilKick?: number;
  /** Optional smoothed sprint blend [0..1] for Low-Ready torso lean/twist. */
  sprintBlend?: number;
}

export interface InstantiatedSoldierRig {
  characterId: SoldierCharacterId;
  template: SoldierCharacterTemplate;
  wrapper: THREE.Group;
  bones: (THREE.Object3D | null)[];
  hipsBone: THREE.Object3D | null;
  rightHandBone: THREE.Object3D | null;
  leftHandBone: THREE.Object3D | null;
  headBone: THREE.Object3D | null;
  spine2Bone: THREE.Object3D | null;
  rightShoulderBone: THREE.Object3D | null;
  rightArmBone: THREE.Object3D | null;
  rightForeArmBone: THREE.Object3D | null;
  leftShoulderBone: THREE.Object3D | null;
  leftArmBone: THREE.Object3D | null;
  leftForeArmBone: THREE.Object3D | null;
  boneCalByCanonical: ReadonlyMap<string, CharacterBoneCalibration>;
  activeClip: SoldierAnimClipKey;
  prevClip: SoldierAnimClipKey;
  clipTime: number;
  prevClipTime: number;
  crossfadeAlpha: number;
  /** Latest computed world ground offset for the feet */
  stridePhase: number;
  /** Latest unified dynamic chest/torso rotation delta in player space (excludes static aim blade & aimPitch). */
  torsoFollowDeltaQ: THREE.Quaternion;
  getRightShoulderAnchorWorld: (out: THREE.Vector3) => boolean;
  /** Copies the live Spine2 dynamic torso delta quaternion in player space for cohesive weapon & arm tracking. */
  getTorsoFollowDelta: (out: THREE.Quaternion) => THREE.Quaternion;
  applyWeaponHoldIK: (
    rightGripWorld: THREE.Vector3,
    leftGripWorld: THREE.Vector3,
    rightPolePlayer: THREE.Vector3,
    leftPolePlayer: THREE.Vector3,
    rightWeight: number,
    leftWeight: number,
    opts?: WeaponHoldIKOptions
  ) => void;
  applyPose: (input: RigPoseUpdateInput, lib: BakedSoldierAnimLibrary | null) => void;
  dispose: () => void;
}

/**
 * Clones a calibrated soldier template using SkeletonUtils and wires its zero-GC
 * Mixamo animation retargeter (supports both T-pose Mixamo & A-pose Blender rigs!).
 */
export function instantiateSoldierCharacterRig(
  template: SoldierCharacterTemplate
): InstantiatedSoldierRig {
  const wrapper = SkeletonUtils.clone(template.scene) as THREE.Group;
  wrapper.userData.ignoreRaycast = true;
  wrapper.traverse((obj) => {
    const m = obj as THREE.Mesh;
    if (m.isMesh) {
      m.castShadow = false;
      m.receiveShadow = false;
      m.frustumCulled = false;
      m.userData.ignoreRaycast = true;
    }
  });

  const nameMap = new Map<string, THREE.Object3D>();
  wrapper.traverse((obj) => {
    if (obj.name && !nameMap.has(obj.name)) {
      nameMap.set(obj.name, obj);
    }
  });

  const bones = template.boneCalibrations.map((c) => nameMap.get(c.boneName) ?? null);
  const hipsBone = nameMap.get(
    template.boneCalibrations.find((c) => c.canonical === 'Hips')?.boneName ?? ''
  ) ?? null;
  const rightHandBone = nameMap.get(template.rightHandBoneName) ?? null;
  const leftHandBone = nameMap.get(template.leftHandBoneName) ?? null;
  const headBone = nameMap.get(template.headBoneName) ?? null;
  const spine2Bone = nameMap.get(template.spine2BoneName) ?? null;
  const rightShoulderBone = nameMap.get(template.rightShoulderBoneName) ?? null;
  const rightArmBone = nameMap.get(template.rightArmBoneName) ?? null;
  const rightForeArmBone = nameMap.get(template.rightForeArmBoneName) ?? null;
  const leftShoulderBone = nameMap.get(template.leftShoulderBoneName) ?? null;
  const leftArmBone = nameMap.get(template.leftArmBoneName) ?? null;
  const leftForeArmBone = nameMap.get(template.leftForeArmBoneName) ?? null;
  const leftFootBone = nameMap.get(
    template.boneCalibrations.find((c) => c.canonical === 'LeftFoot')?.boneName ?? ''
  ) ?? null;
  const rightFootBone = nameMap.get(
    template.boneCalibrations.find((c) => c.canonical === 'RightFoot')?.boneName ?? ''
  ) ?? null;

  const boneCalByCanonical = new Map<string, CharacterBoneCalibration>();
  for (const cal of template.boneCalibrations) {
    boneCalByCanonical.set(cal.canonical, cal);
  }

  interface FingerBoneEntry {
    bone: THREE.Object3D | null;
    restLocalQ: THREE.Quaternion;
  }
  const collectFingerSet = (prefix: string): FingerBoneEntry[] =>
    [1, 2, 3].map((idx) => {
      const boneName = boneCalByCanonical.get(`${prefix}${idx}`)?.boneName ?? '';
      const bone = boneName ? (nameMap.get(boneName) ?? null) : null;
      return {
        bone,
        restLocalQ: bone ? bone.quaternion.clone() : new THREE.Quaternion(),
      };
    });
  const rightIndexFingers = collectFingerSet('RightHandIndex');
  const rightThumbFingers = collectFingerSet('RightHandThumb');
  const leftIndexFingers = collectFingerSet('LeftHandIndex');
  const leftThumbFingers = collectFingerSet('LeftHandThumb');

  /**
   * Minimal-swing bone aim that preserves 100% of the live Mixamo forearm/wrist roll
   * so hands and elbows NEVER flip upside down or twist sideways.
   */
  const swingBoneTowardWorldDir = (
    bone: THREE.Object3D,
    childBone: THREE.Object3D,
    desiredDirWorld: THREE.Vector3,
    weight: number
  ) => {
    if (weight <= 0.001 || desiredDirWorld.lengthSq() < 1e-6) return;
    bone.getWorldPosition(_ikBonePosW);
    childBone.getWorldPosition(_ikChildW);
    _ikBaseDirW.subVectors(_ikChildW, _ikBonePosW);
    if (_ikBaseDirW.lengthSq() < 1e-6) return;
    _ikBaseDirW.normalize();
    _ikDesiredDirW.copy(desiredDirWorld).normalize();

    _ikSwingQ.setFromUnitVectors(_ikBaseDirW, _ikDesiredDirW);
    bone.getWorldQuaternion(_ikCurrWQ);
    _targetWorldQ.copy(_ikSwingQ).multiply(_ikCurrWQ).normalize();

    if (weight < 0.999) {
      if (_ikCurrWQ.dot(_targetWorldQ) < 0) {
        _ikCurrWQ.set(-_ikCurrWQ.x, -_ikCurrWQ.y, -_ikCurrWQ.z, -_ikCurrWQ.w);
      }
      _targetWorldQ.copy(_ikCurrWQ).slerp(_targetWorldQ, weight).normalize();
    }

    if (bone.parent) {
      bone.parent.getWorldQuaternion(_parentWorldQ);
      _localQ.copy(_parentWorldQ).invert().multiply(_targetWorldQ);
    } else {
      _localQ.copy(_targetWorldQ);
    }
    bone.quaternion.copy(_localQ).normalize();
    bone.updateMatrixWorld(true);
  };

  const rig: InstantiatedSoldierRig = {
    characterId: template.id,
    template,
    wrapper,
    bones,
    hipsBone,
    rightHandBone,
    leftHandBone,
    headBone,
    spine2Bone,
    rightShoulderBone,
    rightArmBone,
    rightForeArmBone,
    leftShoulderBone,
    leftArmBone,
    leftForeArmBone,
    boneCalByCanonical,
    activeClip: 'idle',
    prevClip: 'idle',
    clipTime: 0,
    prevClipTime: 0,
    crossfadeAlpha: 1,
    stridePhase: 0,
    torsoFollowDeltaQ: new THREE.Quaternion(),
    getRightShoulderAnchorWorld(out: THREE.Vector3): boolean {
      if (rig.rightArmBone) {
        rig.rightArmBone.getWorldPosition(out);
        return true;
      }
      if (rig.spine2Bone) {
        rig.spine2Bone.getWorldPosition(out);
        out.y += 0.14;
        return true;
      }
      return false;
    },
    getTorsoFollowDelta(out: THREE.Quaternion): THREE.Quaternion {
      return out.copy(rig.torsoFollowDeltaQ);
    },
    applyWeaponHoldIK(
      rightGripWorld: THREE.Vector3,
      leftGripWorld: THREE.Vector3,
      rightPolePlayer: THREE.Vector3,
      leftPolePlayer: THREE.Vector3,
      rightWeight: number,
      leftWeight: number,
      opts?: WeaponHoldIKOptions
    ) {
      const parentOfWrapper = rig.wrapper.parent;
      if (parentOfWrapper) {
        parentOfWrapper.getWorldQuaternion(_rootWorldQ);
      } else {
        _rootWorldQ.identity();
      }

      const applyFingerCurl = (
        entries: FingerBoneEntry[],
        curls: readonly [number, number, number],
        weight: number,
        fingerScale: number
      ) => {
        const w = THREE.MathUtils.clamp(weight, 0, 1);
        if (w <= 0.01) return;
        for (let i = 0; i < entries.length; i++) {
          const entry = entries[i];
          if (!entry.bone) continue;
          _ikCurlQ.setFromAxisAngle(_pitchAxis, curls[i] * fingerScale);
          _ikFingerTargetQ.copy(entry.restLocalQ).multiply(_ikCurlQ).normalize();
          entry.bone.quaternion.slerp(_ikFingerTargetQ, w).normalize();
          entry.bone.updateMatrixWorld(false);
        }
      };

      const solveOneArm = (
        upperBone: THREE.Object3D | null,
        foreBone: THREE.Object3D | null,
        handBone: THREE.Object3D | null,
        upperLen: number,
        foreLen: number,
        palmOffset: number,
        handBasisOffsetQ: THREE.Quaternion,
        indexFingers: FingerBoneEntry[],
        thumbFingers: FingerBoneEntry[],
        gripWorld: THREE.Vector3,
        polePlayer: THREE.Vector3,
        weight: number,
        sideSign: 1 | -1,
        handFrame?: HandGripFrame,
        fingerScale = 1.0
      ) => {
        if (!upperBone || !foreBone || !handBone || weight <= 0.01) return;

        // Preserve Mixamo wrist pose only as fallback when no per-weapon handFrame is supplied
        handBone.getWorldQuaternion(_ikSavedHandWQ);
        upperBone.getWorldPosition(_ikShoulderW);

        const useFrame = Boolean(opts?.weaponWorldQuat && handFrame);
        if (useFrame && opts?.weaponWorldQuat && handFrame) {
          _ikFingerDirW
            .set(handFrame.fingerDir.x, handFrame.fingerDir.y, handFrame.fingerDir.z)
            .applyQuaternion(opts.weaponWorldQuat)
            .normalize();
          _ikPalmNormalW
            .set(handFrame.palmNormal.x, handFrame.palmNormal.y, handFrame.palmNormal.z)
            .applyQuaternion(opts.weaponWorldQuat)
            .normalize();
          // Anatomical wrist placement: back along -fingerDir by palmOffset AND off the grip centerline by -palmThickness
          _ikWristTargetW
            .copy(gripWorld)
            .addScaledVector(_ikFingerDirW, -palmOffset)
            .addScaledVector(_ikPalmNormalW, -handFrame.palmThicknessM);
        } else {
          // Fallback: pull slightly back toward shoulder
          _ikHandPullDir.subVectors(gripWorld, _ikShoulderW);
          if (_ikHandPullDir.lengthSq() > 1e-5) {
            _ikHandPullDir.normalize();
            _ikWristTargetW.copy(gripWorld).addScaledVector(_ikHandPullDir, -palmOffset);
          } else {
            _ikWristTargetW.copy(gripWorld);
          }
        }

        _ikPoleW.copy(polePlayer).applyQuaternion(_rootWorldQ).normalize();
        solveTwoBoneArmIK(
          _ikShoulderW,
          _ikWristTargetW,
          upperLen,
          foreLen,
          _ikPoleW,
          _ikElbowW,
          _ikClampedTargetW
        );

        // Enforce anatomical torso/plate-carrier clearance in player-local space so
        // left and right elbows NEVER clip inside the soldier's chest or ribs
        if (parentOfWrapper) {
          _ikElbowLocal.copy(_ikElbowW);
          _ikShoulderLocal.copy(_ikShoulderW);
          parentOfWrapper.worldToLocal(_ikElbowLocal);
          parentOfWrapper.worldToLocal(_ikShoulderLocal);
          if (
            enforceTorsoElbowClearance(
              _ikElbowLocal,
              _ikShoulderLocal,
              upperLen,
              sideSign
            )
          ) {
            parentOfWrapper.localToWorld(_ikElbowLocal);
            _ikElbowW.copy(_ikElbowLocal);
          }
        }

        _ikDesiredDirW.subVectors(_ikElbowW, _ikShoulderW);
        swingBoneTowardWorldDir(upperBone, foreBone, _ikDesiredDirW, weight);

        foreBone.getWorldPosition(_ikElbowW);
        _ikDesiredDirW.subVectors(_ikClampedTargetW, _ikElbowW);
        swingBoneTowardWorldDir(foreBone, handBone, _ikDesiredDirW, weight);

        if (useFrame && handFrame) {
          computeCanonicalHandBasisQuat(_ikFingerDirW, _ikPalmNormalW, _ikBasisQ);
          _ikSavedHandWQ.copy(_ikBasisQ).multiply(handBasisOffsetQ).normalize();
        }

        handBone.getWorldQuaternion(_ikCurrWQ);
        if (_ikCurrWQ.dot(_ikSavedHandWQ) < 0) {
          _ikCurrWQ.set(-_ikCurrWQ.x, -_ikCurrWQ.y, -_ikCurrWQ.z, -_ikCurrWQ.w);
        }
        _targetWorldQ.copy(_ikCurrWQ).slerp(_ikSavedHandWQ, weight).normalize();
        if (handBone.parent) {
          handBone.parent.getWorldQuaternion(_parentWorldQ);
          _localQ.copy(_parentWorldQ).invert().multiply(_targetWorldQ);
        } else {
          _localQ.copy(_targetWorldQ);
        }
        handBone.quaternion.copy(_localQ).normalize();
        handBone.updateMatrixWorld(true);

        if (handFrame) {
          applyFingerCurl(indexFingers, handFrame.indexCurlRad, weight, fingerScale);
          applyFingerCurl(thumbFingers, handFrame.thumbCurlRad, weight, fingerScale);
        }
      };

      solveOneArm(
        rig.rightArmBone,
        rig.rightForeArmBone,
        rig.rightHandBone,
        rig.template.rightUpperArmLenM,
        rig.template.rightForeArmLenM,
        rig.template.rightPalmOffsetM,
        rig.template.rightHandBasisOffsetQ,
        rightIndexFingers,
        rightThumbFingers,
        rightGripWorld,
        rightPolePlayer,
        THREE.MathUtils.clamp(rightWeight, 0, 1),
        1,
        opts?.rightHandFrame,
        opts?.rightFingerScale ?? 1.0
      );
      solveOneArm(
        rig.leftArmBone,
        rig.leftForeArmBone,
        rig.leftHandBone,
        rig.template.leftUpperArmLenM,
        rig.template.leftForeArmLenM,
        rig.template.leftPalmOffsetM,
        rig.template.leftHandBasisOffsetQ,
        leftIndexFingers,
        leftThumbFingers,
        leftGripWorld,
        leftPolePlayer,
        THREE.MathUtils.clamp(leftWeight, 0, 1),
        -1,
        opts?.leftHandFrame,
        opts?.leftFingerScale ?? 1.0
      );

      rig.wrapper.updateMatrixWorld(true);
    },
    applyPose(input, lib) {
      if (!lib) return;
      const desiredKey = selectSoldierAnimClipKey({
        forwardVel: input.forwardVel,
        rightVel: input.rightVel,
        isGrounded: input.isGrounded,
        isJumping: input.isJumping,
        isSprinting: input.isSprinting,
        isCrouching: input.crouchBlend > 0.45,
        isAiming: input.aimBlend > 0.25,
        isFiring: input.isFiring,
        isReloading: input.isReloading,
        isDead: input.isDead,
      });

      if (desiredKey !== rig.activeClip) {
        rig.prevClip = rig.activeClip;
        rig.prevClipTime = rig.clipTime;
        rig.activeClip = desiredKey;
        rig.clipTime = 0;
        rig.crossfadeAlpha = 0;
      }

      const dt = Math.min(0.05, Math.max(0, input.delta));
      const speed = Math.hypot(input.forwardVel, input.rightVel);
      let timeScale = 1.0;
      if (desiredKey.startsWith('walk_')) {
        timeScale = THREE.MathUtils.clamp(speed / 2.2, 0.72, 1.35);
      } else if (desiredKey.startsWith('run_')) {
        timeScale = THREE.MathUtils.clamp(speed / 4.4, 0.78, 1.35);
      } else if (desiredKey.startsWith('sprint_')) {
        timeScale = THREE.MathUtils.clamp(speed / 6.0, 0.85, 1.35);
      } else if (desiredKey.startsWith('crouch_walk_')) {
        timeScale = THREE.MathUtils.clamp(speed / 1.8, 0.72, 1.3);
      }

      rig.clipTime += dt * timeScale;
      rig.prevClipTime += dt;
      rig.crossfadeAlpha = Math.min(1, rig.crossfadeAlpha + dt / SOLDIER_CROSSFADE_SEC);

      const currClip: BakedClipData | undefined = lib.clips.get(rig.activeClip) ?? lib.clips.get('idle');
      if (!currClip) return;
      const prevClip: BakedClipData | undefined = lib.clips.get(rig.prevClip) ?? currClip;
      const blendT = rig.crossfadeAlpha;
      const nBones = lib.bones.length;

      rig.stridePhase = currClip.duration > 0 ? (rig.clipTime / currClip.duration) % 1 : 0;

      // Capture wrapper's world rotation (player yaw) so all delta quaternions stay strictly in player frame!
      const parentOfWrapper = rig.wrapper.parent;
      if (parentOfWrapper) {
        parentOfWrapper.getWorldQuaternion(_rootWorldQ);
      } else {
        _rootWorldQ.identity();
      }
      _rootInvQ.copy(_rootWorldQ).invert();

      // 1. Update Hips vertical bob / crouch drop / death drop (X/Z root motion stripped!)
      if (rig.hipsBone) {
        sampleClipHipsOffset(currClip, rig.clipTime, _hipsOffCurr);
        if (blendT < 0.999 && prevClip) {
          sampleClipHipsOffset(prevClip, rig.prevClipTime, _hipsOffPrev);
          _hipsOffBlend.lerpVectors(_hipsOffPrev, _hipsOffCurr, blendT);
        } else {
          _hipsOffBlend.copy(_hipsOffCurr);
        }

        // Convert world-wrapper offset (meters) into hipsBone's parent local frame
        _hipsLocalDelta.set(_hipsOffBlend.x, _hipsOffBlend.y, _hipsOffBlend.z);
        // Scale to raw local bone units
        _hipsLocalDelta.multiplyScalar(rig.template.hipsWorldToLocalScale);
        if (rig.hipsBone.parent) {
          const pwq = rig.hipsBone.parent.getWorldQuaternion(_parentWorldQ);
          _parentInvQ.copy(pwq).invert().multiply(_rootWorldQ);
          _hipsLocalDelta.applyQuaternion(_parentInvQ);
        }
        rig.hipsBone.position
          .copy(rig.template.hipsRestPosLocal)
          .add(_hipsLocalDelta);
      }

      // 2. Apply every calibrated bone in strict topological order (parents before children)
      const aimPitchClamped = THREE.MathUtils.clamp(input.aimPitch, -0.55, 0.55);
      const applyPitch = !input.isDead && Math.abs(aimPitchClamped) > 0.005;
      rig.torsoFollowDeltaQ.identity();

      for (let i = 0; i < rig.template.boneCalibrations.length; i++) {
        const bone = rig.bones[i];
        if (!bone) continue;
        const cal = rig.template.boneCalibrations[i];

        // Lock both clavicles rigidly to Spine2 (Chest) during live armed locomotion so
        // LeftShoulder & RightShoulder NEVER swing, shrug, or tilt independently of the torso.
        if (
          !input.isDead &&
          (cal.canonical === 'LeftShoulder' || cal.canonical === 'RightShoulder')
        ) {
          bone.quaternion.copy(cal.restLocalQuat);
          bone.updateMatrixWorld(false);
          continue;
        }

        const libBoneIdx = lib.boneIndexByName.get(cal.canonical);
        if (libBoneIdx === undefined) continue;

        sampleClipBoneDelta(currClip, libBoneIdx, nBones, rig.clipTime, _deltaCurr);
        if (blendT < 0.999 && prevClip) {
          sampleClipBoneDelta(prevClip, libBoneIdx, nBones, rig.prevClipTime, _deltaPrev);
          if (_deltaPrev.dot(_deltaCurr) < 0) {
            _deltaPrev.set(-_deltaPrev.x, -_deltaPrev.y, -_deltaPrev.z, -_deltaPrev.w);
          }
          _deltaBlend.copy(_deltaPrev).slerp(_deltaCurr, blendT).normalize();
        } else {
          _deltaBlend.copy(_deltaCurr);
        }

        // Full organic torso motion (Spine, Spine1, Spine2/Chest):
        //  - Soft-clamps excessive baked clip whip (e.g. sprint_f 70° yaw / 35° roll)
        //    so the upper body moves as one grounded, cohesive tactical block.
        //  - Counters idle_aim's harsh -40° blade so the left arm reaches grips outside the chest.
        //  - Slight forward lean (-X pitch) scaled by movement speed & sprint.
        //  - Subtle left/right twist (Y yaw) & roll (Z) synced to the leg stride phase.
        //  - Double-frequency stride nod/bounce + firing recoil kick (+X backward).
        if (!input.isDead) {
          let hasClipDynOsc = false;
          if (cal.canonical === 'Spine1' || cal.canonical === 'Spine2') {
            computeClipMeanBoneDelta(currClip, lib, cal.canonical, _refCurrQ);
            if (blendT < 0.999 && prevClip) {
              computeClipMeanBoneDelta(prevClip, lib, cal.canonical, _refPrevQ);
              if (_refPrevQ.dot(_refCurrQ) < 0) {
                _refPrevQ.set(-_refPrevQ.x, -_refPrevQ.y, -_refPrevQ.z, -_refPrevQ.w);
              }
              _refBlendQ.copy(_refPrevQ).slerp(_refCurrQ, blendT).normalize();
            } else {
              _refBlendQ.copy(_refCurrQ);
            }
            const maxDynRad =
              cal.canonical === 'Spine2'
                ? SPINE2_MAX_DYN_ANGLE_RAD
                : SPINE1_MAX_DYN_ANGLE_RAD;
            softClampQuatDeltaAroundRef(
              _deltaBlend,
              _refBlendQ,
              maxDynRad,
              _deltaBlend,
              _oscClampedQ
            );
            hasClipDynOsc = true;
          }

          const phase = rig.stridePhase * Math.PI * 2;
          const speedNorm = THREE.MathUtils.clamp(speed / 4.8, 0, 1);
          const sprintAmt =
            typeof input.sprintBlend === 'number'
              ? THREE.MathUtils.clamp(input.sprintBlend, 0, 1)
              : input.isSprinting && speed > 1.8
                ? 1
                : 0;
          const moveTwistAmp = (0.030 * speedNorm + 0.036 * sprintAmt) * (1 - input.aimBlend * 0.55);
          const moveRollAmp = 0.014 * speedNorm + 0.018 * sprintAmt;
          const strideBounce = Math.sin(phase * 2) * (0.015 * speedNorm + 0.020 * sprintAmt);
          const breathPitch =
            speed < 0.25 ? Math.sin(rig.clipTime * 1.9) * 0.012 : 0;
          const staticLean = -(0.028 + 0.065 * speedNorm + 0.095 * sprintAmt);
          const dynamicLean = strideBounce + breathPitch + (input.recoilKick ?? 0) * 0.16;
          const forwardLean = staticLean + dynamicLean;
          const strideTwist = Math.sin(phase) * moveTwistAmp;
          const strideRoll = Math.cos(phase) * moveRollAmp;

          // Strong torso squaring when aiming/standing so left shoulder faces weapon naturally
          const squareBlend =
            (1 - sprintAmt) * THREE.MathUtils.clamp(0.75 + input.aimBlend * 0.25, 0, 1);

          if (
            cal.canonical === 'Spine' ||
            cal.canonical === 'Spine1' ||
            cal.canonical === 'Spine2'
          ) {
            const wLean = cal.canonical === 'Spine' ? 0.28 : cal.canonical === 'Spine1' ? 0.34 : 0.38;
            const wTwist = cal.canonical === 'Spine' ? 0.22 : cal.canonical === 'Spine1' ? 0.36 : 0.42;
            const wSquare =
              cal.canonical === 'Spine' ? 0.10 : cal.canonical === 'Spine1' ? 0.14 : 0.18;

            _torsoYawQ.setFromAxisAngle(
              _yawAxis,
              wSquare * squareBlend + strideTwist * wTwist
            );
            _deltaBlend.premultiply(_torsoYawQ);

            _pitchDeltaQ.setFromAxisAngle(_pitchAxis, forwardLean * wLean);
            _deltaBlend.premultiply(_pitchDeltaQ);

            if (Math.abs(strideRoll) > 0.0005) {
              _torsoRollQ.setFromAxisAngle(_rollAxis, strideRoll * wTwist);
              _deltaBlend.premultiply(_torsoRollQ);
            }

            // Capture Spine2's unified dynamic motion (excluding static aim blade & aimPitch)
            // so the weapon mount and elbow poles follow the exact same chest rotation.
            if (cal.canonical === 'Spine2') {
              _procTorsoDynQ.setFromAxisAngle(_yawAxis, strideTwist * wTwist);
              _pitchDeltaQ.setFromAxisAngle(_pitchAxis, dynamicLean * wLean);
              _procTorsoDynQ.premultiply(_pitchDeltaQ);
              if (Math.abs(strideRoll) > 0.0005) {
                _torsoRollQ.setFromAxisAngle(_rollAxis, strideRoll * wTwist);
                _procTorsoDynQ.premultiply(_torsoRollQ);
              }
              if (hasClipDynOsc) {
                rig.torsoFollowDeltaQ.copy(_procTorsoDynQ).multiply(_oscClampedQ).normalize();
              } else {
                rig.torsoFollowDeltaQ.copy(_procTorsoDynQ).normalize();
              }
            }
          }

          if (applyPitch) {
            if (cal.canonical === 'Spine2') {
              _pitchDeltaQ.setFromAxisAngle(_pitchAxis, aimPitchClamped * 0.45);
              _deltaBlend.premultiply(_pitchDeltaQ);
            } else if (cal.canonical === 'Head') {
              _pitchDeltaQ.setFromAxisAngle(_pitchAxis, aimPitchClamped * 0.55);
              _deltaBlend.premultiply(_pitchDeltaQ);
            }
          }
        }

        // Target world orientation in player space:
        // Q_local_player = delta(t) * alignToTPose * restWorldQuat
        // Q_world = rootWorldQ * Q_local_player
        _targetWorldQ
          .copy(_deltaBlend)
          .multiply(cal.alignToTPoseQuat)
          .multiply(cal.restWorldQuat);
        _targetWorldQ.premultiply(_rootWorldQ);

        // Convert world quaternion into bone.parent's local space
        if (bone.parent) {
          bone.parent.getWorldQuaternion(_parentWorldQ);
          _localQ.copy(_parentWorldQ).invert().multiply(_targetWorldQ);
        } else {
          _localQ.copy(_targetWorldQ);
        }
        bone.quaternion.copy(_localQ).normalize();
        bone.updateMatrixWorld(false);
      }

      // Gentle prone tilt when player is prone; otherwise ground-clamp lowest boot flush at Y=0
      if (input.proneBlend > 0.02 && !input.isDead) {
        rig.wrapper.rotation.x = input.proneBlend * -Math.PI * 0.46;
        rig.wrapper.position.y = input.proneBlend * 0.16;
      } else {
        rig.wrapper.rotation.x = 0;
        rig.wrapper.position.y = 0;
        rig.wrapper.updateMatrixWorld(true);
        if (input.isGrounded && !input.isDead && leftFootBone && rightFootBone) {
          leftFootBone.getWorldPosition(_footLW);
          rightFootBone.getWorldPosition(_footRW);
          _footLocalL.copy(_footLW);
          _footLocalR.copy(_footRW);
          rig.wrapper.worldToLocal(_footLocalL);
          rig.wrapper.worldToLocal(_footLocalR);
          const minFootY = Math.min(_footLocalL.y, _footLocalR.y);
          const groundLift = THREE.MathUtils.clamp(
            rig.template.restFootJointHeightM - minFootY,
            -0.35,
            0.65
          );
          rig.wrapper.position.y = groundLift;
        }
      }

      // Ground-sync safety: update world matrices on the root
      rig.wrapper.updateMatrixWorld(true);
    },
    dispose() {
      // Shared geometry/textures remain cached on the template; only detach children
      wrapper.removeFromParent();
    },
  };

  return rig;
}

export {
  getCachedSoldierAnimLibrary,
  preloadSoldierAnimLibrary,
  subscribeSoldierAnimLibraryReady,
};
