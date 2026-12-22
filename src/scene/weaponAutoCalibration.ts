import * as THREE from 'three';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { WeaponId } from '../types/controls';
import { registerSafeGlbTexturePlugin } from './gltfTexturePlugin';

export type WeaponAxis = 'x' | 'y' | 'z';
export type SignedWeaponAxis = '+x' | '-x' | '+y' | '-y' | '+z' | '-z';
export type WeaponForwardAxis = '-z' | '+z';
export type ExternalWeaponFormat = 'glb' | 'gltf' | 'fbx';

/**
 * Target lengths (meters) matching the in-game standardized weapon catalog.
 */
export const STANDARD_WEAPON_LENGTH_M: Readonly<Record<WeaponId, number>> = {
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
  m1873: 0.52,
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

export const WEAPON_AUTO_CALIBRATION_DEFAULTS = {
  /** Game aiming forward axis (soldier & cameras aim along -Z). */
  forwardAxis: '-z' as WeaponForwardAxis,
  /**
   * Rear grip offset as a fraction of calibrated weapon length (0.25 = quarter length).
   * Shifting the weapon model forward by 0.25 * length relative to its centered box puts
   * the pistol grip right at the RightHand pivot origin instead of the middle of the barrel.
   */
  gripBackOffsetFraction: 0.25,
  /** Default rifle length used when neither weaponId nor targetLengthM is supplied. */
  standardLengthM: 0.85,
} as const;

export interface WeaponAutoCalibrationOptions {
  /** Optional game weaponId used to look up the standard target length in meters. */
  weaponId?: WeaponId;
  /** Explicit target length in meters (overrides weaponId lookup). */
  targetLengthM?: number;
  /**
   * Forward aiming axis of the soldier/hand socket in this scene.
   * Defaults to '-z' matching the game's standard coordinate convention.
   */
  forwardAxis?: WeaponForwardAxis;
  /**
   * Optional known muzzle direction of the raw loaded model (e.g. '-x' for weapons_pack_lowpoly_pro.glb).
   * When omitted, the longest axis and muzzle end are detected automatically from the mesh silhouette.
   */
  sourceForwardAxis?: SignedWeaponAxis;
  /**
   * Optional pitch correction (radians) applied around the X axis after orientation
   * to level tilted weapons (e.g. shoulder-launched tubes).
   */
  levelPitchRad?: number;
  /**
   * Optional vertical offset applied to the model after centering (meters).
   */
  centerOffsetY?: number;
  /**
   * Fraction of weapon length shifted so the rear grip sits in the palm (default: 0.25 = quarter length).
   */
  gripBackOffsetFraction?: number;
  /**
   * Optional soldier RightHand bone (or socket Object3D). When provided, the created Pivot Group
   * is attached directly as a child of this bone.
   */
  rightHandBone?: THREE.Object3D | null;
  /**
   * Optional name suffix for the generated Pivot Group.
   */
  label?: string;
  /**
   * If true, resets local position/rotation/scale on weaponModel before calibrating.
   * Defaults to true.
   */
  resetModelTransform?: boolean;
  /**
   * If true, strips imported cameras/lights before computing bounding boxes.
   * Defaults to true.
   */
  stripLightsAndCameras?: boolean;
  /**
   * If true, attaches the pivot at origin (0,0,0) of rightHandBone and clears previous
   * auto-calibrated pivot children on that bone. Defaults to false.
   */
  replaceExistingPivotOnBone?: boolean;
}

export interface AutoCalibratedWeaponResult {
  /** Outer THREE.Group container attached to RightHand (or ready to be parented). */
  pivotGroup: THREE.Group;
  /** Inner orientation/scale/centering group wrapping the raw weapon model. */
  modelGroup: THREE.Group;
  /** Uniform scale multiplier applied (`targetLengthM / longestRawSide`). */
  scaleFactor: number;
  /** Axis that carried the weapon's longest dimension before orientation. */
  longestSourceAxis: WeaponAxis;
  /** Detected or configured sign (+1 or -1) pointing toward the muzzle along longestSourceAxis. */
  muzzleSign: 1 | -1;
  /** Final aiming axis in pivot local space ('-z' or '+z'). */
  forwardAxis: WeaponForwardAxis;
  /** Raw unscaled bounding box size prior to calibration. */
  rawSize: THREE.Vector3;
  /** Longest raw side length used as the divisor for auto-scaling. */
  longestRawSide: number;
  /** Calibrated final weapon bounding box size (meters). */
  calibratedSize: THREE.Vector3;
  /** Calibrated final weapon bounding box center relative to pivotGroup origin. */
  calibratedCenter: THREE.Vector3;
  /** Final bounding box inside pivotGroup local space. */
  calibratedBox: THREE.Box3;
  /** Target length requested (meters). */
  targetLengthM: number;
  /** Rear grip shift magnitude applied (meters) = length * gripBackOffsetFraction. */
  gripBackOffsetM: number;
  /** Approximate muzzle tip position in pivotGroup local space. */
  muzzleLocalPos: THREE.Vector3;
  /** Approximate rear butt/venturi position in pivotGroup local space. */
  rearLocalPos: THREE.Vector3;
}

export interface LoadExternalWeaponOptions extends WeaponAutoCalibrationOptions {
  /** Override format detection if URL does not end with .glb/.gltf/.fbx. */
  format?: ExternalWeaponFormat;
  /** Optional soldier root to automatically locate RightHand bone on. */
  soldierRoot?: THREE.Object3D | null;
  /** Optional AbortSignal for canceling network load. */
  signal?: AbortSignal;
}

const _tmpVec = new THREE.Vector3();
const _tmpAxis = new THREE.Vector3();
const _tmpBox = new THREE.Box3();
const _tmpMat = new THREE.Matrix4();

function normalizeBoneToken(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/**
 * Strips any imported lights or cameras from an external GLTF/GLB/FBX model
 * so they cannot distort Box3 dimensions or interfere with scene lighting.
 */
export function stripImportedLightsAndCameras(root: THREE.Object3D): number {
  const toRemove: THREE.Object3D[] = [];
  root.traverse((obj) => {
    if (
      (obj as THREE.Light).isLight ||
      (obj as THREE.Camera).isCamera ||
      /^(lamp|light|camera)\b/i.test(obj.name)
    ) {
      toRemove.push(obj);
    }
  });
  for (const node of toRemove) {
    node.parent?.remove(node);
  }
  return toRemove.length;
}

/**
 * Finds the soldier's RightHand bone across Mixamo, Rigify/Blender, Unreal, and custom rigs.
 * Excludes finger bones (Index, Thumb, Middle, Ring, Pinky) and forearm bones.
 */
export function findSoldierRightHandBone(root: THREE.Object3D): THREE.Object3D | null {
  const bones: THREE.Bone[] = [];
  const allNamed: THREE.Object3D[] = [];
  const seenBones = new Set<THREE.Bone>();
  root.traverse((obj) => {
    const skinned = obj as THREE.SkinnedMesh;
    if (skinned.isSkinnedMesh && skinned.skeleton?.bones) {
      for (const b of skinned.skeleton.bones) {
        if (b && !seenBones.has(b)) {
          seenBones.add(b);
          bones.push(b);
        }
      }
    }
    if ((obj as THREE.Bone).isBone && !seenBones.has(obj as THREE.Bone)) {
      seenBones.add(obj as THREE.Bone);
      bones.push(obj as THREE.Bone);
    }
    if (obj.name) {
      allNamed.push(obj);
    }
  });

  const stripTrailingNodeSuffix = (name: string): string =>
    name.replace(/_\d+$/, '');

  const isHelperControlBone = (rawName: string): boolean =>
    /^(tgt|ctrl|mch|ik|fk|org|mech)[-_]/i.test(rawName) ||
    /(^|[-_.:])(tgt|ctrl|mch)[-_.:]/i.test(rawName);

  const exactPriority = [
    'righthand',
    'mixamorigrighthand',
    'mixamorig9righthand',
    'defhandr',
    'handr',
    'bhandr',
    'wristr',
  ];

  const isExcludedFingerOrArm = (norm: string): boolean =>
    norm.includes('forearm') ||
    norm.includes('lowerarm') ||
    norm.includes('upperarm') ||
    norm.includes('thumb') ||
    norm.includes('index') ||
    norm.includes('middle') ||
    norm.includes('ring') ||
    norm.includes('pinky') ||
    norm.includes('finger') ||
    norm.includes('metatarsal') ||
    norm.includes('grip') ||
    norm.includes('weapon');

  const isRightSide = (norm: string): boolean =>
    norm.includes('right') ||
    norm.endsWith('handr') ||
    norm.endsWith('wristr') ||
    norm.endsWith('hr') ||
    /(^|_)r($|_)/.test(norm);

  const matchInList = <T extends THREE.Object3D>(list: T[]): T | null => {
    const deformFirst = [
      ...list.filter((o) => !isHelperControlBone(o.name)),
      ...list.filter((o) => isHelperControlBone(o.name)),
    ];
    for (const key of exactPriority) {
      const match = deformFirst.find(
        (o) => normalizeBoneToken(stripTrailingNodeSuffix(o.name)) === key
      );
      if (match) return match;
    }
    return (
      deformFirst.find((o) => {
        const norm = normalizeBoneToken(stripTrailingNodeSuffix(o.name));
        if (isExcludedFingerOrArm(norm)) return false;
        return isRightSide(norm) && (norm.includes('hand') || norm.includes('wrist'));
      }) ?? null
    );
  };

  return matchInList(bones) ?? matchInList(allNamed);
}

/**
 * Returns the axis ('x' | 'y' | 'z') with the largest dimension.
 */
export function detectLongestAxis(size: THREE.Vector3): WeaponAxis {
  if (size.x >= size.y && size.x >= size.z) return 'x';
  if (size.y >= size.x && size.y >= size.z) return 'y';
  return 'z';
}

function getAxisComponent(v: THREE.Vector3, axis: WeaponAxis): number {
  return axis === 'x' ? v.x : axis === 'y' ? v.y : v.z;
}

/**
 * Automatically detects which end (+1 or -1) along the weapon's longest axis is the muzzle/barrel.
 * Heuristic: Firearms almost universally have a taller, heavier rear half (buttstock + pistol grip + mag)
 * and a slimmer, narrower front half (barrel). The end with smaller vertical span (height) is chosen as the muzzle.
 */
export function detectBarrelSignAlongAxis(
  root: THREE.Object3D,
  box: THREE.Box3,
  axis: WeaponAxis
): 1 | -1 {
  const minA = getAxisComponent(box.min, axis);
  const maxA = getAxisComponent(box.max, axis);
  const span = Math.max(1e-5, maxA - minA);
  const band = span * 0.25;
  const negLimit = minA + band;
  const posLimit = maxA - band;

  // Vertical/secondary axis used to distinguish slim barrel from tall stock/grip
  const heightAxis: WeaponAxis = axis === 'y' ? 'z' : 'y';

  let negMinH = Infinity;
  let negMaxH = -Infinity;
  let posMinH = Infinity;
  let posMaxH = -Infinity;
  let negCount = 0;
  let posCount = 0;

  let negSumH = 0;
  let posSumH = 0;

  root.updateMatrixWorld(true);
  root.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    const pos = mesh.geometry?.getAttribute?.('position');
    if (!pos) return;
    // Subsample very dense meshes for instant calibration
    const step = pos.count > 4000 ? Math.ceil(pos.count / 2000) : 1;
    for (let i = 0; i < pos.count; i += step) {
      _tmpVec.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
      const a = getAxisComponent(_tmpVec, axis);
      const h = getAxisComponent(_tmpVec, heightAxis);
      if (a <= negLimit) {
        if (h < negMinH) negMinH = h;
        if (h > negMaxH) negMaxH = h;
        negSumH += h;
        negCount++;
      } else if (a >= posLimit) {
        if (h < posMinH) posMinH = h;
        if (h > posMaxH) posMaxH = h;
        posSumH += h;
        posCount++;
      }
    }
  });

  if (negCount === 0 || posCount === 0) {
    // Default convention: negative axis if horizontal X/Z, positive if vertical Y
    return axis === 'y' ? 1 : -1;
  }

  const negHeight = negMaxH - negMinH;
  const posHeight = posMaxH - posMinH;

  // Noticeable height difference -> thinner end is the barrel/muzzle
  if (Math.abs(negHeight - posHeight) > Math.max(0.01, span * 0.04)) {
    return negHeight < posHeight ? -1 : 1;
  }

  // Secondary tiebreaker: muzzle sits slightly higher than grip/stock average height
  const negMeanH = negSumH / negCount;
  const posMeanH = posSumH / posCount;
  if (Math.abs(negMeanH - posMeanH) > 1e-4) {
    return negMeanH > posMeanH ? -1 : 1;
  }

  // Final tiebreaker: slimmer vertex count end is usually the bare barrel
  return negCount < posCount ? -1 : 1;
}

/**
 * Parses a SignedWeaponAxis string (e.g. '-x', '+z') into axis and sign.
 */
export function parseSignedAxis(signed: SignedWeaponAxis): {
  axis: WeaponAxis;
  sign: 1 | -1;
} {
  const sign: 1 | -1 = signed[0] === '-' ? -1 : 1;
  const axis = signed[1] as WeaponAxis;
  return { axis, sign };
}

/**
 * Computes a clean, upright quaternion that rotates `sourceAxis * sourceSign`
 * straight onto `targetForwardAxis` (`'-z'` or `'+z'`).
 * - Horizontal weapons along X or Z rotate strictly around +Y so sights stay on top.
 * - Vertical weapons along Y pitch around +X so they point forward horizontally.
 */
export function computeAxisAlignmentQuaternion(
  sourceAxis: WeaponAxis,
  sourceSign: 1 | -1,
  targetForwardAxis: WeaponForwardAxis = '-z'
): THREE.Quaternion {
  const q = new THREE.Quaternion();
  const targetSign = targetForwardAxis === '-z' ? -1 : 1;

  if (sourceAxis === 'z') {
    if (sourceSign === targetSign) {
      return q.identity();
    }
    return q.setFromAxisAngle(_tmpAxis.set(0, 1, 0), Math.PI);
  }

  if (sourceAxis === 'x') {
    // Rotating around +Y:
    // +angle maps +Z -> +X, +X -> -Z, -X -> +Z
    // So +X -> -Z is +Math.PI/2; -X -> -Z is -Math.PI/2
    const angleY =
      targetSign === -1
        ? sourceSign === 1
          ? Math.PI / 2
          : -Math.PI / 2
        : sourceSign === 1
          ? -Math.PI / 2
          : Math.PI / 2;
    return q.setFromAxisAngle(_tmpAxis.set(0, 1, 0), angleY);
  }

  // sourceAxis === 'y': pitch around +X so barrel faces targetForwardAxis
  // +angleX maps +Y -> +Z, -angleX maps +Y -> -Z
  const angleX =
    targetSign === -1
      ? sourceSign === 1
        ? -Math.PI / 2
        : Math.PI / 2
      : sourceSign === 1
        ? Math.PI / 2
        : -Math.PI / 2;
  return q.setFromAxisAngle(_tmpAxis.set(1, 0, 0), angleX);
}

/**
 * Computes exact weapon target length in meters from options or standard catalog.
 */
export function resolveTargetWeaponLengthM(
  options?: Pick<WeaponAutoCalibrationOptions, 'weaponId' | 'targetLengthM'>
): number {
  if (
    typeof options?.targetLengthM === 'number' &&
    Number.isFinite(options.targetLengthM) &&
    options.targetLengthM > 0.01
  ) {
    return options.targetLengthM;
  }
  if (options?.weaponId && STANDARD_WEAPON_LENGTH_M[options.weaponId]) {
    return STANDARD_WEAPON_LENGTH_M[options.weaponId];
  }
  return WEAPON_AUTO_CALIBRATION_DEFAULTS.standardLengthM;
}

/**
 * Auto-calibrates ANY external weapon model (GLTF/GLB/FBX) to match the game's
 * in-hand weapons automatically with zero manual tweaking:
 *   1. Pivot Group: wraps weaponModel inside a THREE.Group (optionally attached to RightHand).
 *   2. Auto-Orient: rotates the longest axis forward along the soldier's aiming axis (-Z or +Z).
 *   3. Auto-Scale: measures Box3 and scales uniformly by `targetLengthM / longestSide`.
 *   4. Auto-Center + Quarter-Length Grip Offset: subtracts `box.getCenter(center)` and shifts
 *      the weapon forward by `0.25 * targetLengthM` so the pistol grip sits inside the palm
 *      rather than at the middle of the barrel.
 */
export function autoCalibrateWeaponModel(
  weaponModel: THREE.Object3D,
  options: WeaponAutoCalibrationOptions = {}
): AutoCalibratedWeaponResult {
  const {
    weaponId,
    forwardAxis = WEAPON_AUTO_CALIBRATION_DEFAULTS.forwardAxis,
    sourceForwardAxis,
    levelPitchRad = 0,
    centerOffsetY = 0,
    gripBackOffsetFraction = WEAPON_AUTO_CALIBRATION_DEFAULTS.gripBackOffsetFraction,
    rightHandBone = null,
    label,
    resetModelTransform = true,
    stripLightsAndCameras = true,
    replaceExistingPivotOnBone = false,
  } = options;

  const targetLengthM = resolveTargetWeaponLengthM({
    weaponId,
    targetLengthM: options.targetLengthM,
  });

  if (stripLightsAndCameras) {
    stripImportedLightsAndCameras(weaponModel);
  }

  // 1. Create Pivot Group (attached to RightHand bone when provided)
  const pivotName = `WeaponAutoCalibPivot_${label ?? weaponId ?? 'external'}`;
  if (rightHandBone && replaceExistingPivotOnBone) {
    const prevPivots = rightHandBone.children.filter(
      (ch) => ch.userData?.isAutoCalibratedWeaponPivot
    );
    for (const prev of prevPivots) {
      rightHandBone.remove(prev);
    }
  }

  const pivotGroup = new THREE.Group();
  pivotGroup.name = pivotName;
  pivotGroup.userData.isAutoCalibratedWeaponPivot = true;

  const modelGroup = new THREE.Group();
  modelGroup.name = `WeaponAutoCalibModel_${label ?? weaponId ?? 'external'}`;
  pivotGroup.add(modelGroup);

  if (resetModelTransform) {
    weaponModel.position.set(0, 0, 0);
    weaponModel.rotation.set(0, 0, 0);
    weaponModel.scale.set(1, 1, 1);
  }
  modelGroup.add(weaponModel);

  // Measure raw bounds in isolated local space (independent of any parent bone rotation/scale)
  pivotGroup.updateMatrixWorld(true);
  const rawBox = new THREE.Box3().setFromObject(weaponModel);
  const rawSize = new THREE.Vector3();
  if (!rawBox.isEmpty()) {
    rawBox.getSize(rawSize);
  } else {
    rawSize.set(0, 0, targetLengthM);
  }

  // 2. Auto-Orient: align longest axis straight forward along soldier's aiming axis (-Z or +Z)
  let longestSourceAxis: WeaponAxis;
  let muzzleSign: 1 | -1;
  if (sourceForwardAxis) {
    const parsed = parseSignedAxis(sourceForwardAxis);
    longestSourceAxis = parsed.axis;
    muzzleSign = parsed.sign;
  } else {
    longestSourceAxis = detectLongestAxis(rawSize);
    muzzleSign = rawBox.isEmpty()
      ? longestSourceAxis === 'y'
        ? 1
        : -1
      : detectBarrelSignAlongAxis(weaponModel, rawBox, longestSourceAxis);
  }

  const alignQuat = computeAxisAlignmentQuaternion(
    longestSourceAxis,
    muzzleSign,
    forwardAxis
  );
  if (Math.abs(levelPitchRad) > 1e-6) {
    const pitchQuat = new THREE.Quaternion().setFromAxisAngle(
      _tmpAxis.set(1, 0, 0),
      levelPitchRad
    );
    alignQuat.premultiply(pitchQuat);
  }
  modelGroup.quaternion.copy(alignQuat);
  pivotGroup.updateMatrixWorld(true);

  // 3. Auto-Scale: measure Box3 and divide targetLengthM by the longest side
  const orientedBox = new THREE.Box3().setFromObject(modelGroup);
  const orientedSize = new THREE.Vector3();
  if (!orientedBox.isEmpty()) {
    orientedBox.getSize(orientedSize);
  }
  const longestRawSide = Math.max(orientedSize.x, orientedSize.y, orientedSize.z);
  const scaleFactor =
    longestRawSide > 1e-5 ? targetLengthM / longestRawSide : 1.0;

  modelGroup.scale.setScalar(scaleFactor);
  pivotGroup.updateMatrixWorld(true);

  // 4. Auto-Center + Quarter-Length Rear Grip Offset:
  // Subtract box center, then shift weapon forward by (length * 0.25) so the pistol grip
  // rests squarely at the pivot origin (center of soldier's RightHand palm).
  const scaledBox = new THREE.Box3().setFromObject(modelGroup);
  const scaledCenter = new THREE.Vector3();
  const scaledSize = new THREE.Vector3();
  if (!scaledBox.isEmpty()) {
    scaledBox.getCenter(scaledCenter);
    scaledBox.getSize(scaledSize);
  } else {
    scaledSize.set(0, 0, targetLengthM);
  }

  const calibratedLengthZ =
    scaledSize.z > 1e-5 ? scaledSize.z : targetLengthM;
  const forwardSign = forwardAxis === '-z' ? -1 : 1;
  const clampedGripFrac = THREE.MathUtils.clamp(gripBackOffsetFraction, -0.5, 0.5);
  const gripBackOffsetM = calibratedLengthZ * clampedGripFrac;

  modelGroup.position.set(
    -scaledCenter.x,
    centerOffsetY - scaledCenter.y,
    -scaledCenter.z + forwardSign * gripBackOffsetM
  );
  pivotGroup.updateMatrixWorld(true);

  // Measure final calibrated box inside pivotGroup local space
  const calibratedBox = new THREE.Box3().setFromObject(modelGroup);
  const calibratedSize = new THREE.Vector3();
  const calibratedCenter = new THREE.Vector3();
  if (!calibratedBox.isEmpty()) {
    calibratedBox.getSize(calibratedSize);
    calibratedBox.getCenter(calibratedCenter);
  }

  const muzzleZ = forwardAxis === '-z' ? calibratedBox.min.z : calibratedBox.max.z;
  const rearZ = forwardAxis === '-z' ? calibratedBox.max.z : calibratedBox.min.z;
  const muzzleLocalPos = new THREE.Vector3(
    calibratedCenter.x,
    calibratedCenter.y + calibratedSize.y * 0.16,
    muzzleZ
  );
  const rearLocalPos = new THREE.Vector3(
    calibratedCenter.x,
    calibratedCenter.y,
    rearZ
  );

  // Store metadata on pivotGroup for inspection/debugging
  pivotGroup.userData.weaponAutoCalibration = {
    weaponId: weaponId ?? null,
    targetLengthM,
    scaleFactor,
    longestSourceAxis,
    muzzleSign,
    forwardAxis,
    gripBackOffsetM,
  };

  // Attach pivotGroup to the soldier's RightHand bone AFTER local calibration
  // so parent bone world rotation/scale never pollutes Box3 measurements!
  if (rightHandBone) {
    rightHandBone.add(pivotGroup);
    pivotGroup.updateMatrixWorld(true);
  }

  return {
    pivotGroup,
    modelGroup,
    scaleFactor,
    longestSourceAxis,
    muzzleSign,
    forwardAxis,
    rawSize,
    longestRawSide,
    calibratedSize,
    calibratedCenter,
    calibratedBox,
    targetLengthM,
    gripBackOffsetM,
    muzzleLocalPos,
    rearLocalPos,
  };
}

/**
 * Convenience helper: locates the RightHand bone on `soldierRoot`, creates a Pivot Group
 * attached to that bone, and auto-calibrates `weaponModel` to fit the soldier's palm.
 */
export function attachAutoCalibratedWeaponToRightHand(
  soldierRoot: THREE.Object3D,
  weaponModel: THREE.Object3D,
  options: Omit<WeaponAutoCalibrationOptions, 'rightHandBone'> = {}
): AutoCalibratedWeaponResult {
  const rightHandBone = findSoldierRightHandBone(soldierRoot);
  if (!rightHandBone) {
    console.warn(
      '[WeaponAutoCalibration] RightHand bone not found on soldier; returning unparented pivot group.'
    );
  }
  return autoCalibrateWeaponModel(weaponModel, {
    ...options,
    rightHandBone: rightHandBone ?? null,
  });
}

function detectExternalFormat(
  url: string,
  explicit?: ExternalWeaponFormat
): ExternalWeaponFormat {
  if (explicit) return explicit;
  const clean = url.split('?')[0].split('#')[0].toLowerCase();
  if (clean.endsWith('.fbx')) return 'fbx';
  if (clean.endsWith('.gltf')) return 'gltf';
  return 'glb';
}

function applySafeShadowsAndDoubleSide(root: THREE.Object3D): void {
  const visited = new Set<THREE.Material>();
  root.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.userData.ignoreRaycast = true;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mats) {
      if (!m || visited.has(m)) continue;
      visited.add(m);
      m.side = THREE.DoubleSide;
      if (m instanceof THREE.MeshStandardMaterial) {
        if (m.map) {
          m.map.colorSpace = THREE.SRGBColorSpace;
          m.map.needsUpdate = true;
        }
        m.needsUpdate = true;
      }
    }
  });
}

/**
 * Loads ANY external GLTF, GLB, or FBX weapon asset from a URL and immediately
 * auto-calibrates its size, pivot/grip center, and forward orientation.
 * Optionally parents the Pivot Group directly to a soldier's RightHand bone.
 */
export async function loadAndAutoCalibrateWeapon(
  url: string,
  options: LoadExternalWeaponOptions = {}
): Promise<AutoCalibratedWeaponResult> {
  const format = detectExternalFormat(url, options.format);
  let loadedRoot: THREE.Object3D;

  if (format === 'fbx') {
    const fbxLoader = new FBXLoader();
    loadedRoot = await fbxLoader.loadAsync(url);
  } else {
    const gltfLoader = new GLTFLoader();
    registerSafeGlbTexturePlugin(gltfLoader);
    const gltf = await gltfLoader.loadAsync(url);
    loadedRoot = gltf.scene;
  }

  applySafeShadowsAndDoubleSide(loadedRoot);

  const rightHandBone =
    options.rightHandBone ??
    (options.soldierRoot ? findSoldierRightHandBone(options.soldierRoot) : null);

  return autoCalibrateWeaponModel(loadedRoot, {
    ...options,
    rightHandBone,
  });
}

/**
 * Measures the exact local Box3 bounds of an object even when it already lives inside
 * a rotated/scaled parent hierarchy (safe for runtime inspection & tests).
 */
export function measureLocalObjectBounds(target: THREE.Object3D): THREE.Box3 {
  _tmpBox.makeEmpty();
  const invRoot = _tmpMat.copy(target.matrixWorld).invert();
  const localVec = new THREE.Vector3();
  target.updateMatrixWorld(true);
  target.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    const pos = mesh.geometry?.getAttribute?.('position');
    if (!pos) return;
    for (let i = 0; i < pos.count; i++) {
      localVec.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld).applyMatrix4(invRoot);
      _tmpBox.expandByPoint(localVec);
    }
  });
  return _tmpBox.clone();
}
