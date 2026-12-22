import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { WeaponClassId, WeaponId } from '../types/controls';
import { fetchAssetBufferSmart } from '../utils/offlineAssetCache';
import { registerSafeGlbTexturePlugin } from './gltfTexturePlugin';
import {
  AutoCalibratedWeaponResult,
  LoadExternalWeaponOptions,
  STANDARD_WEAPON_LENGTH_M,
  WEAPON_AUTO_CALIBRATION_DEFAULTS,
  WeaponAutoCalibrationOptions,
  attachAutoCalibratedWeaponToRightHand,
  autoCalibrateWeaponModel,
  findSoldierRightHandBone,
  loadAndAutoCalibrateWeapon,
} from './weaponAutoCalibration';

export {
  STANDARD_WEAPON_LENGTH_M,
  WEAPON_AUTO_CALIBRATION_DEFAULTS,
  attachAutoCalibratedWeaponToRightHand,
  autoCalibrateWeaponModel,
  findSoldierRightHandBone,
  loadAndAutoCalibrateWeapon,
};
export type {
  AutoCalibratedWeaponResult,
  LoadExternalWeaponOptions,
  WeaponAutoCalibrationOptions,
};

export interface PackWeaponArticulatedParts {
  rpgWarheadGroup: THREE.Group | null;
  magGroup: THREE.Group | null;
}

export interface NormalizedWeaponTemplate {
  lengthM: number;
  muzzlePos: THREE.Vector3;
  ejectionPos: THREE.Vector3;
  topRailY: number;
  topRailZ: number;
  rightGripPos: THREE.Vector3;
  leftGripPos: THREE.Vector3;
}

export interface HostedWeaponInstance {
  container: THREE.Group;
  template: NormalizedWeaponTemplate;
  parts: PackWeaponArticulatedParts;
}

interface HostedWeaponProto {
  weaponId: WeaponId;
  root: THREE.Group;
  template: NormalizedWeaponTemplate;
  warheadNames: readonly string[];
}

export const EXCLUDED_HOSTED_PACK_NODE_NAMES: readonly string[] = [
  // Melee / manual weapons
  'ThirdPersonBaseballBat',
  'ThirdPersonFireAxe',
  'ThirdPersonHammer_01',
  'ThirdPersonKatana_01',
  'ThirdPersonKnife_01',
  'ThirdPersonKnife_02',
  'ThirdPersonKnife_03',
  'ThirdPersonPan',
  'ThirdPersonPickAxe',
  'ThirdPersonPoliceBaton_02',
  'ThirdPersonShovel',
  // Pistols
  'ThirdPersonDesertEagle',
  'ThirdPersonG18',
  'ThirdPersonM1917',
  'ThirdPersonM9',
  // Uzi
  'ThirdPersonMiniUzi',
];

export const HOSTED_WEAPON_PACK_NODE_MAP: Partial<Record<WeaponId, string>> = {
  m1garand: 'ThirdPersonM4A1',
  ak47: 'ThirdPersonAK47',
  scarl: 'ThirdPersonSCARL',
  an94: 'AN94',
  g36: 'G36',
  groza: 'ThirdPersonGROZA',
  m14: 'ThirdPersonM14',
  mg42: 'M249',
  kar98k: 'ThirdPersonM82B',
  awp: 'ThirdPersonAWP',
  m24: 'ThirdPersonM24',
  kar98_bolt: 'ThirdPersonKAR98K',
  m1014: 'ThirdPersonM1014',
  m1873: 'ThirdPersonM1873',
};

const WEAPON_CLASS_BY_ID: Record<WeaponId, WeaponClassId> = {
  m1garand: 'ar',
  ak47: 'ar',
  scarl: 'ar',
  an94: 'ar',
  g36: 'ar',
  groza: 'ar',
  m14: 'dmr',
  thompson: 'smg',
  mini_uzi: 'smg',
  mg42: 'lmg',
  kar98k: 'sniper',
  awp: 'sniper',
  m24: 'sniper',
  kar98_bolt: 'sniper',
  m1014: 'shotgun',
  m1873: 'shotgun',
  m9: 'pistol',
  bazooka: 'launcher',
  at4: 'launcher',
  jokr: 'launcher',
};

const TARGET_WEAPON_LENGTH_M: Readonly<Record<WeaponId, number>> =
  STANDARD_WEAPON_LENGTH_M;

interface MeasuredGripProfile {
  /** Z fraction from muzzle (0) to stock/rear (1) for right trigger-hand grip. */
  rightZFrac: number;
  /** Y fraction from bottom (0) to top (1) for right trigger-hand grip. */
  rightYFrac: number;
  /** Z fraction from muzzle (0) to stock/rear (1) for left support-hand grip. */
  leftZFrac: number;
  /** Y fraction from bottom (0) to top (1) for left support-hand grip. */
  leftYFrac: number;
  /** Optional lateral X offset (meters) for left hand (e.g. pistol cup or wide LMG drum). */
  leftX?: number;
  /** Z fraction for optic/rail center. */
  topRailZFrac: number;
}

/**
 * Per-weapon hand anchor coordinates measured directly from the 3D vertex silhouettes
 * of weapons_pack_lowpoly_pro.glb (after -90° Y rotation so muzzle points along -Z).
 */
const HOSTED_WEAPON_GRIP_PROFILE: Partial<Record<WeaponId, MeasuredGripProfile>> = {
  // Standard ARs / DMR
  m1garand: { rightZFrac: 0.72, rightYFrac: 0.35, leftZFrac: 0.39, leftYFrac: 0.60, topRailZFrac: 0.57 },
  ak47: { rightZFrac: 0.715, rightYFrac: 0.37, leftZFrac: 0.37, leftYFrac: 0.72, topRailZFrac: 0.56 },
  scarl: { rightZFrac: 0.625, rightYFrac: 0.34, leftZFrac: 0.38, leftYFrac: 0.60, topRailZFrac: 0.55 },
  an94: { rightZFrac: 0.705, rightYFrac: 0.36, leftZFrac: 0.36, leftYFrac: 0.68, topRailZFrac: 0.56 },
  g36: { rightZFrac: 0.635, rightYFrac: 0.36, leftZFrac: 0.36, leftYFrac: 0.58, topRailZFrac: 0.54 },
  // Bullpup: pistol grip is forward of magazine!
  groza: { rightZFrac: 0.51, rightYFrac: 0.33, leftZFrac: 0.25, leftYFrac: 0.60, topRailZFrac: 0.52 },
  m14: { rightZFrac: 0.693, rightYFrac: 0.36, leftZFrac: 0.36, leftYFrac: 0.62, topRailZFrac: 0.54 },
  // Compact SMG (tall extended magazine below grip)
  mini_uzi: { rightZFrac: 0.715, rightYFrac: 0.45, leftZFrac: 0.36, leftYFrac: 0.68, topRailZFrac: 0.52 },
  // LMG (wider drum box mag)
  mg42: { rightZFrac: 0.63, rightYFrac: 0.36, leftZFrac: 0.35, leftYFrac: 0.48, leftX: -0.025, topRailZFrac: 0.54 },
  // Snipers
  kar98k: { rightZFrac: 0.725, rightYFrac: 0.33, leftZFrac: 0.42, leftYFrac: 0.58, topRailZFrac: 0.58 },
  awp: { rightZFrac: 0.775, rightYFrac: 0.34, leftZFrac: 0.46, leftYFrac: 0.48, topRailZFrac: 0.62 },
  m24: { rightZFrac: 0.74, rightYFrac: 0.24, leftZFrac: 0.44, leftYFrac: 0.34, topRailZFrac: 0.60 },
  kar98_bolt: { rightZFrac: 0.766, rightYFrac: 0.40, leftZFrac: 0.44, leftYFrac: 0.68, topRailZFrac: 0.60 },
  // Shotguns (m1014 has angled stock grip; m1873 is a compact sawed-off model)
  m1014: { rightZFrac: 0.668, rightYFrac: 0.44, leftZFrac: 0.36, leftYFrac: 0.56, topRailZFrac: 0.54 },
  m1873: { rightZFrac: 0.80, rightYFrac: 0.43, leftZFrac: 0.36, leftYFrac: 0.62, topRailZFrac: 0.55 },
  // Pistol (Beretta M9 - two-handed Weaver/Isosceles support cup)
  m9: { rightZFrac: 0.734, rightYFrac: 0.38, leftZFrac: 0.71, leftYFrac: 0.35, leftX: -0.022, topRailZFrac: 0.48 },
};

const PACK_LOCAL = './assets/models/weapons_pack_lowpoly_pro.glb';
const PACK_PRIMARY =
  'https://cdn.jsdelivr.net/gh/ahmedAlidine/game-assets@main/weapons_pack_lowpoly_pro.glb';
const PACK_FALLBACKS = [
  'https://raw.githubusercontent.com/ahmedAlidine/game-assets/main/weapons_pack_lowpoly_pro.glb',
] as const;

const RPG_LOCAL = './assets/models/low-poly_rpg-7.glb';
const RPG_PRIMARY =
  'https://cdn.jsdelivr.net/gh/ahmedAlidine/game-assets@main/low-poly_rpg-7.glb';
const RPG_FALLBACKS = [
  'https://raw.githubusercontent.com/ahmedAlidine/game-assets/main/low-poly_rpg-7.glb',
] as const;

const TOTAL_HOSTED_WEAPONS =
  Object.keys(HOSTED_WEAPON_PACK_NODE_MAP).length + 1; // pack firearms (excluding melee, pistols, Uzi) + RPG-7

const protoRegistry = new Map<WeaponId, HostedWeaponProto>();
const readyListeners = new Set<() => void>();

let packLoaded = false;
let rpgLoaded = false;
let preloadPromise: Promise<void> | null = null;

function notifyReady(): void {
  readyListeners.forEach((cb) => {
    try {
      cb();
    } catch (err) {
      console.warn('[HostedWeapons] ready listener error:', err);
    }
  });
}

/**
 * Registers a minimal KHR_materials_pbrSpecularGlossiness fallback plugin so
 * legacy Sketchfab GLBs (such as low-poly_rpg-7.glb) preserve their diffuse
 * colors under modern Three.js r152+ GLTFLoader.
 */
function registerSpecGlossFallbackPlugin(loader: GLTFLoader): GLTFLoader {
  loader.register((rawParser) => {
    const parser = rawParser as unknown as {
      json: {
        materials?: Array<{
          extensions?: {
            KHR_materials_pbrSpecularGlossiness?: {
              diffuseFactor?: number[];
              glossinessFactor?: number;
            };
          };
        }>;
      };
    };

    return {
      name: 'KHR_materials_pbrSpecularGlossiness',
      extendMaterialParams(materialIndex: number, params: Record<string, unknown>) {
        const ext =
          parser.json.materials?.[materialIndex]?.extensions
            ?.KHR_materials_pbrSpecularGlossiness;
        if (!ext) return Promise.resolve();
        if (Array.isArray(ext.diffuseFactor) && ext.diffuseFactor.length >= 3) {
          const [r, g, b, a = 1] = ext.diffuseFactor;
          params.color = new THREE.Color(r, g, b);
          if (a < 0.999) {
            params.opacity = a;
            params.transparent = true;
          }
        }
        const gloss =
          typeof ext.glossinessFactor === 'number' ? ext.glossinessFactor : 0.25;
        params.roughness = THREE.MathUtils.clamp(1 - gloss * 0.75, 0.38, 0.88);
        params.metalness = 0.22;
        return Promise.resolve();
      },
    };
  });
  return loader;
}

function createWeaponGltfLoader(): GLTFLoader {
  const loader = new GLTFLoader();
  registerSafeGlbTexturePlugin(loader);
  registerSpecGlossFallbackPlugin(loader);
  return loader;
}

function parseGlbBuffer(buffer: ArrayBuffer): Promise<THREE.Group> {
  return new Promise((resolve, reject) => {
    const loader = createWeaponGltfLoader();
    loader.parse(
      buffer,
      '',
      (gltf) => resolve(gltf.scene),
      (err) => reject(err)
    );
  });
}

function polishWeaponMaterials(root: THREE.Object3D): void {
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
        if (m.roughness > 0.92) m.roughness = 0.72;
        if (m.roughness < 0.28) m.roughness = 0.42;
        if (m.metalness > 0.75) m.metalness = 0.55;
        m.envMapIntensity = 1.0;
        m.needsUpdate = true;
      }
    }
  });
}

function measureFrontBarrelY(root: THREE.Object3D, box: THREE.Box3): number {
  const len = Math.max(0.05, box.max.z - box.min.z);
  const frontLimitZ = box.min.z + len * 0.12;
  const v = new THREE.Vector3();
  let sumY = 0;
  let count = 0;
  root.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    const pos = mesh.geometry?.getAttribute?.('position');
    if (!pos) return;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
      if (v.z <= frontLimitZ) {
        sumY += v.y;
        count++;
      }
    }
  });
  if (count > 0) return sumY / count;
  return box.min.y + (box.max.y - box.min.y) * 0.68;
}

function attachWeaponSockets(
  wrapper: THREE.Group,
  rightGripPos: THREE.Vector3,
  leftGripPos: THREE.Vector3,
  muzzlePos: THREE.Vector3,
  rearAnchorPos: THREE.Vector3
): void {
  const ensureSocket = (name: string, pos: THREE.Vector3) => {
    const existing = wrapper.getObjectByName(name);
    if (existing) {
      existing.position.copy(pos);
      return;
    }
    const node = new THREE.Object3D();
    node.name = name;
    node.position.copy(pos);
    wrapper.add(node);
  };
  ensureSocket('RightGripSocket', rightGripPos);
  ensureSocket('LeftGripSocket', leftGripPos);
  ensureSocket('MuzzleSocket', muzzlePos);
  ensureSocket('StockAnchorSocket', rearAnchorPos);
}

/**
 * Measures the real lowest solid geometry surface (handguard bottom / underbarrel rail / pistol frame)
 * in a Z cross-section around `targetZ`, avoiding tall scopes, bipods, or extended magazines far below.
 */
function measureHandguardSurfaceY(
  root: THREE.Object3D,
  targetZ: number,
  box: THREE.Box3,
  fallbackY: number,
  halfBandZ = 0.045,
  isPistol = false
): number {
  const v = new THREE.Vector3();
  const h = Math.max(0.05, box.max.y - box.min.y);
  const ys: number[] = [];
  root.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    const pos = mesh.geometry?.getAttribute?.('position');
    if (!pos) return;
    const step = pos.count > 3000 ? Math.ceil(pos.count / 1500) : 1;
    for (let i = 0; i < pos.count; i += step) {
      v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
      if (Math.abs(v.z - targetZ) <= halfBandZ) {
        // Ignore vertices high up on scopes/iron sights (> 82% of box height)
        if (!isPistol && v.y > box.min.y + h * 0.82) continue;
        ys.push(v.y);
      }
    }
  });
  if (ys.length < 4) return fallbackY;
  ys.sort((a, b) => a - b);
  // Use 15th percentile so stray bipod tips or magazine hooks don't drag the palm into empty air
  const idx = Math.floor(ys.length * (isPistol ? 0.25 : 0.15));
  const surfaceY = ys[Math.max(0, Math.min(ys.length - 1, idx))];
  // Blend conservatively with fallback profile so handguard contact sits flush without extreme jumps
  return THREE.MathUtils.clamp(
    THREE.MathUtils.lerp(fallbackY, surfaceY, 0.55),
    box.min.y + h * 0.22,
    box.max.y - h * 0.18
  );
}

/**
 * Measures the actual lower rear pistol-grip center (X, Y, Z) from mesh vertices in the grip band.
 */
function measureRearGripCenter(
  root: THREE.Object3D,
  targetY: number,
  targetZ: number,
  box: THREE.Box3
): { x: number; y: number; z: number } {
  const tmpV = new THREE.Vector3();
  const h = Math.max(0.05, box.max.y - box.min.y);
  const len = Math.max(0.05, box.max.z - box.min.z);
  const bandY = Math.max(0.022, h * 0.10);
  const bandZ = Math.max(0.045, len * 0.08);
  let minGX = Infinity;
  let maxGX = -Infinity;
  let sumZ = 0;
  let countZ = 0;
  root.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    const pos = mesh.geometry?.getAttribute?.('position');
    if (!pos) return;
    const step = pos.count > 3000 ? Math.ceil(pos.count / 1500) : 1;
    for (let i = 0; i < pos.count; i += step) {
      tmpV.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
      if (Math.abs(tmpV.y - targetY) <= bandY && Math.abs(tmpV.z - targetZ) <= bandZ) {
        if (tmpV.x < minGX) minGX = tmpV.x;
        if (tmpV.x > maxGX) maxGX = tmpV.x;
        sumZ += tmpV.z;
        countZ++;
      }
    }
  });
  const cx =
    Number.isFinite(minGX) && Number.isFinite(maxGX) && maxGX - minGX < 0.075
      ? THREE.MathUtils.clamp((minGX + maxGX) * 0.5, -0.03, 0.03)
      : 0;
  const cz =
    countZ >= 4
      ? THREE.MathUtils.clamp(THREE.MathUtils.lerp(targetZ, sumZ / countZ, 0.35), targetZ - 0.025, targetZ + 0.025)
      : targetZ;
  return { x: cx, y: targetY, z: cz };
}

function buildNormalizedFirearmProto(
  weaponId: WeaponId,
  sourceNode: THREE.Object3D
): HostedWeaponProto {
  const modelClone = sourceNode.clone(true);
  polishWeaponMaterials(modelClone);

  const cls = WEAPON_CLASS_BY_ID[weaponId];
  const targetLen = TARGET_WEAPON_LENGTH_M[weaponId] ?? 0.85;
  const desiredYCenter =
    cls === 'pistol'
      ? -0.008
      : cls === 'sniper'
        ? 0.014
        : cls === 'lmg'
          ? 0.012
          : 0.004;

  // Auto-calibrate every pack firearm: Pivot Group + Auto-Orient (-Z) + Auto-Scale (max Box3 side) + Auto-Center (+ 1/4 grip offset)
  const calibrated = autoCalibrateWeaponModel(modelClone, {
    weaponId,
    targetLengthM: targetLen,
    forwardAxis: '-z',
    sourceForwardAxis: '-x',
    centerOffsetY: desiredYCenter,
    gripBackOffsetFraction: WEAPON_AUTO_CALIBRATION_DEFAULTS.gripBackOffsetFraction,
    label: weaponId,
  });

  const wrapper = calibrated.pivotGroup;
  wrapper.name = `HostedWeapon_${weaponId}`;
  const alignPivot = calibrated.modelGroup;

  const finalBox = calibrated.calibratedBox;
  const muzzleY = measureFrontBarrelY(alignPivot, finalBox);
  const len = Math.max(0.05, finalBox.max.z - finalBox.min.z);
  const h = Math.max(0.05, finalBox.max.y - finalBox.min.y);

  const profile = HOSTED_WEAPON_GRIP_PROFILE[weaponId];
  let rightGripPos: THREE.Vector3;
  let leftGripPos: THREE.Vector3;
  let topRailY: number;
  let topRailZ: number;
  let ejectionPos: THREE.Vector3;

  if (profile) {
    const rawRightY = finalBox.min.y + h * profile.rightYFrac;
    const rawRightZ = finalBox.min.z + len * profile.rightZFrac;
    const measuredRight = measureRearGripCenter(alignPivot, rawRightY, rawRightZ, finalBox);
    rightGripPos = new THREE.Vector3(measuredRight.x, measuredRight.y, measuredRight.z);

    const rawLeftZ = finalBox.min.z + len * profile.leftZFrac;
    const fallbackLeftY = finalBox.min.y + h * profile.leftYFrac;
    const measuredLeftY = measureHandguardSurfaceY(
      alignPivot,
      rawLeftZ,
      finalBox,
      fallbackLeftY,
      Math.max(0.032, len * 0.055),
      cls === 'pistol'
    );
    leftGripPos = new THREE.Vector3(
      profile.leftX ?? 0,
      measuredLeftY,
      rawLeftZ
    );
    topRailY = finalBox.max.y - (weaponId === 'groza' ? 0.012 : 0.004);
    topRailZ = finalBox.min.z + len * profile.topRailZFrac;
    ejectionPos = new THREE.Vector3(
      cls === 'pistol' ? 0.02 : cls === 'lmg' ? 0.038 : 0.026,
      muzzleY + 0.006,
      finalBox.min.z + len * Math.max(0.45, profile.rightZFrac - 0.12)
    );
  } else {
    rightGripPos = new THREE.Vector3(0, finalBox.min.y + h * 0.3, finalBox.max.z - len * 0.37);
    leftGripPos = new THREE.Vector3(0, finalBox.min.y + h * 0.52, finalBox.min.z + len * 0.32);
    topRailY = finalBox.max.y - 0.004;
    topRailZ = finalBox.max.z - len * 0.45;
    ejectionPos = new THREE.Vector3(0.024, muzzleY + 0.006, finalBox.max.z - len * 0.44);
  }

  // Fine-tune pistol grip alignment when a measured vertex profile exists;
  // otherwise keep the automatic quarter-length grip offset centered at (0, 0, 0).
  let shiftX = 0;
  let shiftY = 0;
  let shiftZ = 0;
  if (profile) {
    const targetGripY = cls === 'pistol' ? -0.055 : -0.056;
    const targetGripZ = cls === 'pistol' ? 0.03 : 0.088;
    shiftX = -rightGripPos.x;
    shiftY = targetGripY - rightGripPos.y;
    shiftZ = targetGripZ - rightGripPos.z;
    alignPivot.position.x += shiftX;
    alignPivot.position.y += shiftY;
    alignPivot.position.z += shiftZ;
    wrapper.updateMatrixWorld(true);
  }

  const muzzlePos = new THREE.Vector3(shiftX, muzzleY + shiftY, finalBox.min.z + shiftZ);
  const rearAnchorPos = new THREE.Vector3(shiftX, muzzleY + shiftY - 0.01, finalBox.max.z + shiftZ);
  rightGripPos.x = profile ? rightGripPos.x + shiftX : 0;
  rightGripPos.y = profile ? rightGripPos.y + shiftY : 0;
  rightGripPos.z = profile ? rightGripPos.z + shiftZ : 0;
  leftGripPos.x += shiftX;
  leftGripPos.y += shiftY;
  leftGripPos.z += shiftZ;
  ejectionPos.x += shiftX;
  ejectionPos.y += shiftY;
  ejectionPos.z += shiftZ;
  topRailY += shiftY;
  topRailZ += shiftZ;

  // Stamp real named 3D sockets onto every weapon prototype so IK/VFX/tuner share one source of truth
  attachWeaponSockets(wrapper, rightGripPos, leftGripPos, muzzlePos, rearAnchorPos);

  return {
    weaponId,
    root: wrapper,
    template: {
      lengthM: targetLen,
      muzzlePos,
      ejectionPos,
      topRailY,
      topRailZ,
      rightGripPos,
      leftGripPos,
    },
    warheadNames: [],
  };
}

function buildNormalizedRpgProto(rawScene: THREE.Group): HostedWeaponProto {
  const model = rawScene.clone(true);
  polishWeaponMaterials(model);

  const targetLen = TARGET_WEAPON_LENGTH_M.bazooka;
  // Auto-calibrate RPG-7 using Pivot Group + Auto-Orient (-X -> -Z) + Auto-Scale + Auto-Center (keep tube centered at 0 for shoulder mount)
  const calibrated = autoCalibrateWeaponModel(model, {
    weaponId: 'bazooka',
    targetLengthM: targetLen,
    forwardAxis: '-z',
    sourceForwardAxis: '-x',
    centerOffsetY: 0.046,
    gripBackOffsetFraction: 0,
    stripLightsAndCameras: true,
    label: 'bazooka',
  });

  const wrapper = calibrated.pivotGroup;
  wrapper.name = 'HostedWeapon_bazooka';
  const finalBox = calibrated.calibratedBox;
  const muzzlePos = new THREE.Vector3(0, 0.046, finalBox.min.z);
  const ejectionPos = new THREE.Vector3(0, 0.046, finalBox.max.z);
  // Measured directly from low-poly_rpg-7.glb Cube_0 trigger grip & forward support grip
  const rightGripPos = new THREE.Vector3(0, -0.068, 0.12);
  const leftGripPos = new THREE.Vector3(0, -0.062, -0.10);

  attachWeaponSockets(wrapper, rightGripPos, leftGripPos, muzzlePos, ejectionPos);

  return {
    weaponId: 'bazooka',
    root: wrapper,
    template: {
      lengthM: targetLen,
      muzzlePos,
      ejectionPos,
      topRailY: finalBox.max.y,
      topRailZ: 0,
      rightGripPos,
      leftGripPos,
    },
    warheadNames: [],
  };
}

export function instantiateHostedWeapon(
  weaponId: WeaponId
): HostedWeaponInstance | null {
  if (weaponId === 'jokr' || weaponId === 'm9' || weaponId === 'mini_uzi') return null;
  const proto = protoRegistry.get(weaponId);
  if (!proto) return null;
  const container = proto.root.clone(true);
  container.visible = false;

  const parts: PackWeaponArticulatedParts = {
    rpgWarheadGroup: null,
    magGroup: null,
  };

  return {
    container,
    template: {
      lengthM: proto.template.lengthM,
      muzzlePos: proto.template.muzzlePos.clone(),
      ejectionPos: proto.template.ejectionPos.clone(),
      topRailY: proto.template.topRailY,
      topRailZ: proto.template.topRailZ,
      rightGripPos: proto.template.rightGripPos.clone(),
      leftGripPos: proto.template.leftGripPos.clone(),
    },
    parts,
  };
}

export function hasHostedWeaponLoaded(weaponId: WeaponId): boolean {
  return protoRegistry.has(weaponId);
}

export function subscribeHostedWeaponsReady(cb: () => void): () => void {
  readyListeners.add(cb);
  return () => {
    readyListeners.delete(cb);
  };
}

export function getHostedWeaponsLoadState(): {
  packLoaded: boolean;
  rpgLoaded: boolean;
  count: number;
  totalExpected: number;
} {
  return {
    packLoaded,
    rpgLoaded,
    count: protoRegistry.size,
    totalExpected: TOTAL_HOSTED_WEAPONS,
  };
}

async function loadWeaponsPack(): Promise<void> {
  if (packLoaded) return;
  try {
    const buffer = await fetchAssetBufferSmart(PACK_LOCAL, PACK_PRIMARY, {
      fallbackUrls: PACK_FALLBACKS,
      kind: 'glb',
      mimeType: 'model/gltf-binary',
      timeoutMs: 35000,
    });
    if (!buffer || buffer.byteLength < 100) return;
    const scene = await parseGlbBuffer(buffer);
    const entries = Object.entries(HOSTED_WEAPON_PACK_NODE_MAP) as Array<
      [WeaponId, string]
    >;
    let added = 0;
    for (const [wid, nodeName] of entries) {
      if (protoRegistry.has(wid)) continue;
      const node = scene.getObjectByName(nodeName);
      if (!node) continue;
      protoRegistry.set(wid, buildNormalizedFirearmProto(wid, node));
      added++;
    }
    packLoaded = added > 0;
    if (added > 0) notifyReady();
  } catch (err) {
    console.warn('[HostedWeapons] Failed to load weapons_pack_lowpoly_pro.glb:', err);
  }
}

async function loadRpg7(): Promise<void> {
  if (rpgLoaded) return;
  try {
    const buffer = await fetchAssetBufferSmart(RPG_LOCAL, RPG_PRIMARY, {
      fallbackUrls: RPG_FALLBACKS,
      kind: 'glb',
      mimeType: 'model/gltf-binary',
      timeoutMs: 22000,
    });
    if (!buffer || buffer.byteLength < 100) return;
    const scene = await parseGlbBuffer(buffer);
    protoRegistry.set('bazooka', buildNormalizedRpgProto(scene));
    rpgLoaded = true;
    notifyReady();
  } catch (err) {
    console.warn('[HostedWeapons] Failed to load low-poly_rpg-7.glb:', err);
  }
}

export function preloadHostedWeapons(): Promise<void> {
  if (typeof window === 'undefined' || typeof fetch === 'undefined') {
    return Promise.resolve();
  }
  if (!preloadPromise) {
    preloadPromise = Promise.all([
      loadWeaponsPack(),
      loadRpg7(),
    ]).then(() => undefined);
  }
  return preloadPromise;
}
