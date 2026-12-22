import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { registerSafeGlbTexturePlugin } from './gltfTexturePlugin';
import { UNIFORM_COLORS, normalizeUniformColorId } from '../multiplayer/roomLogic';
import { SoldierAnimState, UniformColorId, WeaponId } from '../types/controls';
import type { WeaponReloadPose } from './weaponsModel';
import { WEAPON_SPECS } from './weaponsModel';
import {
  AutoCalibratedWeaponResult,
  WeaponAutoCalibrationOptions,
  attachAutoCalibratedWeaponToRightHand,
  autoCalibrateWeaponModel,
  findSoldierRightHandBone,
  subscribeHostedWeaponsReady,
} from './hostedWeapons';
import {
  HandGripSocketRig,
  HandGripSocketTuning,
  HandGripSocketTuningKey,
  PerWeaponHandGripSocketTuningMap,
  cloneHandGripSocketTuning,
  createHandGripSocketRig,
  loadPerWeaponHandGripSocketTuning,
  resolveWeaponHandGripTuning,
  savePerWeaponHandGripSocketTuning,
} from './handGripSocket';
import {
  WeaponMountChannel,
  computeOffsetsForGripProgram,
  createWeaponGripOffsetStore,
  getWeaponGripProgramForLoadout,
  resolveWeaponGripProgramKey,
} from './weaponGripPrograms';
import {
  SciFiTargetingToolModel,
  createSciFiTargetingTool,
} from './sciFiTargetingTool';
import { fetchAssetBufferSmart, purgeLegacySoldierCache } from '../utils/offlineAssetCache';
import {
  PROCEDURAL_PALM_CENTER_DIST_M,
  createProceduralSoldierRig,
} from './proceduralSoldierRig';
import {
  LOW_POLY_SOLDIER_GLB_URL,
  SOLDIER_NATIVE_CROSSFADE_SEC,
  LowPolySoldierTemplate,
  NativeSoldierClipIntent,
  applyUniformColorToClonedSoldier,
  findNativeSoldierClip,
  getCachedLowPolySoldierTemplate,
  getLoadedSoldierAnimationNames,
  isFirstSoldierBuiltInWeaponNodeName,
  preloadLowPolySoldierAssets,
  subscribeLowPolySoldierReady,
} from './riggedSoldierAsset';
import {
  LowPolyProceduralAnimator,
  MUZZLE_FLASH_DURATION_SEC,
  applyRecoilKick,
  createLowPolyProceduralAnimator,
  createRecoilSpringState,
  stepRecoilSpring,
} from './lowPolyProceduralAnim';
import { preloadAllSoldierMocapAssets } from './runMocapAsset';
import { createDualSoldierFullBodyModel } from './dualSoldierModel';
import { preloadAllSoldierAssets } from './dualSoldierRig';

/** Local real-world weapon lengths (meters) for fallback rig config */
const REAL_WORLD_WEAPON_LENGTH_M: Readonly<Record<WeaponId, number>> = {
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

/** Primary assault rifle that displays Soldier 1's original built-in GLB weapon mesh */
export const BUILT_IN_SOLDIER_WEAPON_ID: WeaponId = 'm1garand';

export const TACTICAL_SOLDIER_GLB_URL = LOW_POLY_SOLDIER_GLB_URL;
const TACTICAL_SOLDIER_LOCAL_PATH =
  './assets/models/low_poly_soldiers_rigged_free.glb';

export const SOLDIER_GLB_ASSETS: readonly string[] = [LOW_POLY_SOLDIER_GLB_URL];

export const TARGET_SOLDIER_HEIGHT_M = 1.85;
export const SOLDIER_REFERENCE_PROPORTIONS = Object.freeze({
  totalHeightM: 1.85,
  kneeHeightM: 0.5,
  waistBeltHeightM: 1.0,
  shoulderHeightM: 1.5,
});
export const SOLDIER_ANIM_CROSSFADE_SEC = 0.2;

export type TacticalClipKey =
  | 'standing_firing'
  | 'walking_firing'
  | 'crouch_firing'
  | 'prone_firing'
  | 'jump_up'
  | 'throwing_nade'
  | 'dying'
  | 'crouch_death'
  | 'prone_death'
  | 'death_from_front_headshot';

export const TACTICAL_CLIP_KEYS: readonly TacticalClipKey[] = [
  'standing_firing',
  'walking_firing',
  'crouch_firing',
  'prone_firing',
  'jump_up',
  'throwing_nade',
  'dying',
  'crouch_death',
  'prone_death',
  'death_from_front_headshot',
];

export type WeaponGripClassKey =
  | 'ar_smg'
  | 'pistol'
  | 'rpg7'
  | 'javelin'
  | 'sniper'
  | 'lmg'
  | 'shotgun';

export interface WeaponGripConfig {
  /** Fine local position offset inside WeaponSocket (meters) */
  position: [number, number, number];
  /** Fine local rotation offset inside WeaponSocket (radians, Euler YXZ) */
  rotation: [number, number, number];
  /** Uniform scale multiplier for mounted weapon */
  scale: number;
  /** Standing/crouch shoulder-pocket hold in torso-local space (+X right, +Y up, -Z forward) */
  hipHold: { pos: [number, number, number]; rot: [number, number, number] };
  /** Aim-Down-Sights (ADS) eye-line hold in torso-local space */
  adsHold: { pos: [number, number, number]; rot: [number, number, number] };
  /** Whether left arm & forearm cup the right pistol grip */
  leftHandCupPistol: boolean;
}

export interface WeaponRigEntry {
  lengthMeters: number;
  /** Mount offset relative to torso/right shoulder (+X right, +Y up, -Z forward in soldier space) */
  mountOffset: { x: number; y: number; z: number };
  /** Left-hand foregrip target relative to weapon pistol grip (+Z forward toward muzzle, +Y up, +X right) */
  foregripTarget: { x: number; y: number; z: number };
  /** True for pistols where left hand wraps & cups the right pistol grip */
  twoHandedPistolGrip: boolean;
}

/** Calibrated real-world rig config for all 22 weapons relative to a 1.80m soldier */
export const WEAPON_RIG_CONFIG: Record<WeaponId, WeaponRigEntry> = {
  // 1. Heavy Launchers (Over-the-Shoulder Mount clears helmet completely)
  bazooka: {
    lengthMeters: REAL_WORLD_WEAPON_LENGTH_M.bazooka, // 1.35m (RPG-7)
    mountOffset: { x: 0.16, y: 0.19, z: -0.25 },
    foregripTarget: { x: 0, y: 0, z: 0.32 },
    twoHandedPistolGrip: false,
  },
  at4: {
    lengthMeters: REAL_WORLD_WEAPON_LENGTH_M.at4, // 1.02m (M136 AT4)
    mountOffset: { x: 0.16, y: 0.195, z: -0.23 },
    foregripTarget: { x: 0, y: 0, z: 0.24 },
    twoHandedPistolGrip: false,
  },
  jokr: {
    lengthMeters: REAL_WORLD_WEAPON_LENGTH_M.jokr, // 1.20m (FGM-148 Javelin)
    mountOffset: { x: 0.16, y: 0.19, z: -0.25 },
    foregripTarget: { x: 0, y: 0, z: 0.32 },
    twoHandedPistolGrip: false,
  },
  // 2. Heavy & Medium Snipers (safe shoulder distance + extended foregrip reach)
  kar98k: {
    lengthMeters: REAL_WORLD_WEAPON_LENGTH_M.kar98k, // 1.45m (Barrett M82)
    mountOffset: { x: 0.08, y: 0.07, z: -0.18 },
    foregripTarget: { x: 0, y: 0, z: 0.38 },
    twoHandedPistolGrip: false,
  },
  awp: {
    lengthMeters: REAL_WORLD_WEAPON_LENGTH_M.awp, // 1.18m
    mountOffset: { x: 0.08, y: 0.07, z: -0.18 },
    foregripTarget: { x: 0, y: 0, z: 0.38 },
    twoHandedPistolGrip: false,
  },
  m24: {
    lengthMeters: REAL_WORLD_WEAPON_LENGTH_M.m24, // 1.09m
    mountOffset: { x: 0.08, y: 0.07, z: -0.18 },
    foregripTarget: { x: 0, y: 0, z: 0.38 },
    twoHandedPistolGrip: false,
  },
  kar98_bolt: {
    lengthMeters: REAL_WORLD_WEAPON_LENGTH_M.kar98_bolt, // 1.11m
    mountOffset: { x: 0.08, y: 0.07, z: -0.18 },
    foregripTarget: { x: 0, y: 0, z: 0.38 },
    twoHandedPistolGrip: false,
  },
  // 3. Heavy LMG (low hip/chest mount prevents ammo box clipping vest)
  mg42: {
    lengthMeters: REAL_WORLD_WEAPON_LENGTH_M.mg42, // 1.04m (M249 SAW)
    mountOffset: { x: 0.1, y: -0.05, z: -0.16 },
    foregripTarget: { x: 0, y: 0, z: 0.34 },
    twoHandedPistolGrip: false,
  },
  // 4. Assault Rifles, SMGs, Shotguns
  m1garand: {
    lengthMeters: REAL_WORLD_WEAPON_LENGTH_M.m1garand, // 0.84m (M4A1)
    mountOffset: { x: 0.07, y: 0.03, z: -0.16 },
    foregripTarget: { x: 0, y: 0, z: 0.26 },
    twoHandedPistolGrip: false,
  },
  ak47: {
    lengthMeters: REAL_WORLD_WEAPON_LENGTH_M.ak47, // 0.88m
    mountOffset: { x: 0.07, y: 0.03, z: -0.16 },
    foregripTarget: { x: 0, y: 0, z: 0.26 },
    twoHandedPistolGrip: false,
  },
  scarl: {
    lengthMeters: REAL_WORLD_WEAPON_LENGTH_M.scarl, // 0.85m
    mountOffset: { x: 0.07, y: 0.03, z: -0.16 },
    foregripTarget: { x: 0, y: 0, z: 0.26 },
    twoHandedPistolGrip: false,
  },
  an94: {
    lengthMeters: REAL_WORLD_WEAPON_LENGTH_M.an94, // 0.94m
    mountOffset: { x: 0.07, y: 0.03, z: -0.16 },
    foregripTarget: { x: 0, y: 0, z: 0.26 },
    twoHandedPistolGrip: false,
  },
  g36: {
    lengthMeters: REAL_WORLD_WEAPON_LENGTH_M.g36, // 0.72m
    mountOffset: { x: 0.07, y: 0.03, z: -0.16 },
    foregripTarget: { x: 0, y: 0, z: 0.26 },
    twoHandedPistolGrip: false,
  },
  groza: {
    lengthMeters: REAL_WORLD_WEAPON_LENGTH_M.groza, // 0.72m (compact bullpup)
    mountOffset: { x: 0.07, y: 0.03, z: -0.16 },
    foregripTarget: { x: 0, y: 0, z: 0.16 },
    twoHandedPistolGrip: false,
  },
  m14: {
    lengthMeters: REAL_WORLD_WEAPON_LENGTH_M.m14, // 1.12m
    mountOffset: { x: 0.07, y: 0.03, z: -0.16 },
    foregripTarget: { x: 0, y: 0, z: 0.26 },
    twoHandedPistolGrip: false,
  },
  thompson: {
    lengthMeters: REAL_WORLD_WEAPON_LENGTH_M.thompson, // 0.68m (MP5 SD)
    mountOffset: { x: 0.07, y: 0.03, z: -0.16 },
    foregripTarget: { x: 0, y: 0, z: 0.26 },
    twoHandedPistolGrip: false,
  },
  mini_uzi: {
    lengthMeters: REAL_WORLD_WEAPON_LENGTH_M.mini_uzi, // 0.47m (compact SMG)
    mountOffset: { x: 0.07, y: 0.03, z: -0.16 },
    foregripTarget: { x: 0, y: 0, z: 0.16 },
    twoHandedPistolGrip: false,
  },
  m1014: {
    lengthMeters: REAL_WORLD_WEAPON_LENGTH_M.m1014, // 1.01m
    mountOffset: { x: 0.07, y: 0.03, z: -0.16 },
    foregripTarget: { x: 0, y: 0, z: 0.26 },
    twoHandedPistolGrip: false,
  },
  m1873: {
    lengthMeters: REAL_WORLD_WEAPON_LENGTH_M.m1873, // 0.95m
    mountOffset: { x: 0.07, y: 0.03, z: -0.16 },
    foregripTarget: { x: 0, y: 0, z: 0.26 },
    twoHandedPistolGrip: false,
  },
  // 5. Pistol (Beretta M9 - Two-Handed Tactical Pistol Grip)
  m9: {
    lengthMeters: REAL_WORLD_WEAPON_LENGTH_M.m9, // 0.22m
    mountOffset: { x: 0.05, y: 0.06, z: -0.22 },
    foregripTarget: { x: 0, y: -0.03, z: 0.02 },
    twoHandedPistolGrip: true,
  },
};

export const WEAPON_SOCKET_FORWARD_OFFSET_M = 0.18;
export const WEAPON_SOCKET_OUTWARD_OFFSET_M = 0.06;
export const HEAD_UPRIGHT_LIFT_RAD = THREE.MathUtils.degToRad(15);
export const WEAPON_WALL_PROBE_LEN_M = 1.1;
export const SOLDIER_PITCH_CLAMP_RAD = 0.45;
export const SOLDIER_IDLE_VELOCITY_EPS = 0.05;
export const SOLDIER_ADS_EXP_DAMP_K = 12.0;
export const SOLDIER_ADS_ALPHA_DAMP_K = 15.0;
export const SOLDIER_SPRINT_SWAY_FREQ = 8.0;
export const SOLDIER_SPRINT_SWAY_AMP = 0.03;
export const SOLDIER_IDLE_SPINE2_UPRIGHT_RAD = -0.08;
export const SOLDIER_IDLE_HEAD_UPRIGHT_RAD = -0.07;
export const SOLDIER_ADS_HEAD_TILT_RAD = 0.06;

/** Exact anatomical distance from wrist bone (RightHand / LeftHand) to center of palm for zero-gap IK contact */
export const WEAPON_PALM_OFFSET_M = 0.075;
export const RPG7_FINGER_CURL_RAD = 1.1;
export const RPG7_LEFT_SHOULDER_ROT_BLEND = 0.35;

export type ExactLeftGripShape =
  | 'underbarrel'
  | 'underbarrel_wide'
  | 'vertical'
  | 'launcher_left_inward'
  | 'rpg_rear_grip'
  | 'pistol_cup';

export interface ExactHandPoseVectors {
  /** Desired palm-outward normal in WeaponAnchor space (+X right, +Y up, -Z forward) */
  palm: { x: number; y: number; z: number };
  /** Desired wrist-to-knuckles finger direction in WeaponAnchor space (+X right, +Y up, -Z forward) */
  finger: { x: number; y: number; z: number };
}

export interface ExactElbowPoleVectors {
  right: { x: number; y: number; z: number };
  left: { x: number; y: number; z: number };
}

/**
 * Exact anatomical palm normals & finger directions in WeaponAnchor space (+X right, +Y up, -Z forward).
 * All elbow poles strictly point downward (-Y) and naturally outward (±X).
 */
export const ANATOMICAL_HAND_POSES = {
  rightStandard: {
    palm: { x: -1, y: 0, z: 0 },
    finger: { x: 0, y: -0.18, z: -0.98 },
  } as ExactHandPoseVectors,
  rightLauncher: {
    palm: { x: -1, y: 0, z: 0 },
    finger: { x: 0, y: 0.08, z: -0.997 },
  } as ExactHandPoseVectors,
  left: {
    underbarrel: {
      palm: { x: 0, y: 1, z: 0 },
      finger: { x: 0.88, y: 0, z: -0.475 },
    },
    underbarrel_wide: {
      palm: { x: 0.47, y: 0.88, z: 0 },
      finger: { x: 0.78, y: -0.41, z: -0.47 },
    },
    vertical: {
      palm: { x: 1, y: 0, z: 0 },
      finger: { x: 0, y: -0.1, z: -0.995 },
    },
    launcher_left_inward: {
      palm: { x: -0.96, y: 0.28, z: 0 },
      finger: { x: 0.05, y: 0.16, z: -0.985 },
    },
    rpg_rear_grip: {
      // Real RPG-7 rear stabilizing grip: left hand reaches across chest, palm faces RIGHT (+X) flush on left face
      palm: { x: 1, y: 0, z: 0 },
      finger: { x: 0.28, y: 0.06, z: -0.958 },
    },
    pistol_cup: {
      palm: { x: 0.94, y: 0.34, z: 0 },
      finger: { x: 0.18, y: -0.49, z: -0.85 },
    },
  } as Record<ExactLeftGripShape, ExactHandPoseVectors>,
  elbowPoles: {
    rifle: {
      right: { x: 0.55, y: -0.8, z: 0.24 },
      left: { x: -0.55, y: -0.8, z: 0.24 },
    },
    pistol: {
      right: { x: 0.48, y: -0.84, z: 0.22 },
      left: { x: -0.48, y: -0.84, z: 0.22 },
    },
    bazooka: {
      // Natural downward-outward elbow poles keeping both arms comfortable beside the body
      right: { x: 0.58, y: -0.78, z: 0.2 },
      left: { x: -0.48, y: -0.82, z: 0.22 },
    },
    jokr: {
      right: { x: 0.6, y: -0.77, z: 0.2 },
      left: { x: -0.6, y: -0.77, z: 0.2 },
    },
  } as Record<'rifle' | 'pistol' | 'bazooka' | 'jokr', ExactElbowPoleVectors>,
} as const;

export interface PerWeaponExactGripEntry {
  /** Real-world calibrated weapon length in meters */
  lengthMeters: number;
  /**
   * WeaponAnchor offset relative to Spine2 chest bone in normalized soldier space
   * (+X right, +Y up, -Z forward). Prompt +Z-forward coordinates map via (-x, y, -z).
   */
  weaponPos: { x: number; y: number; z: number };
  /** Exact RightGrip palm-contact offset relative to WeaponAnchor (+X right, +Y up, -Z forward) */
  rightGrip: { x: number; y: number; z: number };
  /** Exact LeftGrip palm-contact offset relative to WeaponAnchor (+X right, +Y up, -Z forward) */
  leftGrip: { x: number; y: number; z: number };
  /** Left palm anatomical pose matching weapon class & grip geometry */
  leftGripShape: ExactLeftGripShape;
  /** Optional small inward/upward ADS shift applied when aiming down sights */
  adsOffset: { x: number; y: number; z: number };
}

/**
 * Per-weapon engineering table for all 22 weapons attached to horizontal World-Forward WeaponAnchor on Spine2.
 * All coordinates are in the soldier's normalized -Z-forward space (+X right, +Y up, -Z forward),
 * converted strictly via (-promptX, promptY, -promptZ).
 */
export const PER_WEAPON_GRIP_TABLE: Record<WeaponId, PerWeaponExactGripEntry> = {
  // 1. Assault Rifles (7 weapons - tactical shouldered two-handed grip)
  m1garand: {
    // M4A1 (0.84m): weapon [-0.14, 0.14, 0.22], R [0,0,0], L [0, -0.015, +0.25]
    lengthMeters: 0.84,
    weaponPos: { x: 0.14, y: 0.14, z: -0.22 },
    rightGrip: { x: 0, y: 0, z: 0 },
    leftGrip: { x: 0, y: -0.015, z: -0.25 },
    leftGripShape: 'underbarrel',
    adsOffset: { x: -0.04, y: 0.03, z: -0.02 },
  },
  ak47: {
    // AK-47 Rev 1.5 Blueprint (0.88m): RightGrip pivot (0,0,0), LeftGrip wooden handguard 520mm from rear (-0.255m)
    lengthMeters: 0.88,
    weaponPos: { x: 0.14, y: 0.14, z: -0.22 },
    rightGrip: { x: 0, y: 0, z: 0 },
    leftGrip: { x: -0.012, y: 0.052, z: -0.255 },
    leftGripShape: 'underbarrel',
    adsOffset: { x: -0.04, y: 0.03, z: -0.02 },
  },
  scarl: {
    // SCAR-L (0.85m): weapon [-0.14, 0.15, 0.22], R [0,0,0], L [0, -0.015, +0.26]
    lengthMeters: 0.85,
    weaponPos: { x: 0.14, y: 0.15, z: -0.22 },
    rightGrip: { x: 0, y: 0, z: 0 },
    leftGrip: { x: 0, y: -0.015, z: -0.26 },
    leftGripShape: 'underbarrel',
    adsOffset: { x: -0.04, y: 0.025, z: -0.02 },
  },
  an94: {
    // AN-94 (0.94m): weapon [-0.14, 0.14, 0.23], R [0,0,0], L [0, -0.015, +0.29]
    lengthMeters: 0.94,
    weaponPos: { x: 0.14, y: 0.14, z: -0.23 },
    rightGrip: { x: 0, y: 0, z: 0 },
    leftGrip: { x: 0, y: -0.015, z: -0.29 },
    leftGripShape: 'underbarrel',
    adsOffset: { x: -0.04, y: 0.03, z: -0.02 },
  },
  g36: {
    // G36C (0.72m): weapon [-0.13, 0.15, 0.20], R [0,0,0], L [0, -0.015, +0.21]
    lengthMeters: 0.72,
    weaponPos: { x: 0.13, y: 0.15, z: -0.2 },
    rightGrip: { x: 0, y: 0, z: 0 },
    leftGrip: { x: 0, y: -0.015, z: -0.21 },
    leftGripShape: 'underbarrel',
    adsOffset: { x: -0.035, y: 0.025, z: -0.02 },
  },
  groza: {
    // OTs-14 Groza (0.72m bullpup): weapon [-0.14, 0.15, 0.18], R [0,0,+0.08], L [0, -0.045, +0.22]
    lengthMeters: 0.72,
    weaponPos: { x: 0.14, y: 0.15, z: -0.18 },
    rightGrip: { x: 0, y: 0, z: -0.08 },
    leftGrip: { x: 0, y: -0.045, z: -0.22 },
    leftGripShape: 'vertical',
    adsOffset: { x: -0.04, y: 0.025, z: -0.02 },
  },
  m14: {
    // M14 EBR (1.12m): weapon [-0.15, 0.14, 0.25], R [0,0,0], L [0, -0.015, +0.34]
    lengthMeters: 1.12,
    weaponPos: { x: 0.15, y: 0.14, z: -0.25 },
    rightGrip: { x: 0, y: 0, z: 0 },
    leftGrip: { x: 0, y: -0.015, z: -0.34 },
    leftGripShape: 'underbarrel',
    adsOffset: { x: -0.045, y: 0.03, z: -0.01 },
  },
  // 2. SMGs & LMG (3 weapons)
  thompson: {
    // MP5 SD (0.68m): weapon [-0.13, 0.14, 0.20], R [0,0,0], L [0, -0.01, +0.20]
    lengthMeters: 0.68,
    weaponPos: { x: 0.13, y: 0.14, z: -0.2 },
    rightGrip: { x: 0, y: 0, z: 0 },
    leftGrip: { x: 0, y: -0.01, z: -0.2 },
    leftGripShape: 'underbarrel',
    adsOffset: { x: -0.035, y: 0.03, z: -0.02 },
  },
  mini_uzi: {
    // Mini Uzi (0.47m): weapon [-0.12, 0.14, 0.26], R [0,0,0], L [0, -0.015, +0.13]
    lengthMeters: 0.47,
    weaponPos: { x: 0.12, y: 0.14, z: -0.26 },
    rightGrip: { x: 0, y: 0, z: 0 },
    leftGrip: { x: 0, y: -0.015, z: -0.13 },
    leftGripShape: 'underbarrel',
    adsOffset: { x: -0.03, y: 0.03, z: -0.02 },
  },
  mg42: {
    // M249 SAW (1.04m): weapon [-0.17, 0.06, 0.24], R [0,0,0], L [+0.015, -0.025, +0.33]
    lengthMeters: 1.04,
    weaponPos: { x: 0.17, y: 0.06, z: -0.24 },
    rightGrip: { x: 0, y: 0, z: 0 },
    leftGrip: { x: -0.015, y: -0.025, z: -0.33 },
    leftGripShape: 'underbarrel_wide',
    adsOffset: { x: -0.045, y: 0.055, z: -0.01 },
  },
  // 3. Sniper Rifles (4 weapons)
  kar98k: {
    // Barrett M82 .50 BMG (1.45m): weapon [-0.16, 0.14, 0.28], R [0,0,0], L [0, -0.025, +0.42]
    lengthMeters: 1.45,
    weaponPos: { x: 0.16, y: 0.14, z: -0.28 },
    rightGrip: { x: 0, y: 0, z: 0 },
    leftGrip: { x: 0, y: -0.025, z: -0.42 },
    leftGripShape: 'underbarrel',
    adsOffset: { x: -0.05, y: 0.03, z: 0 },
  },
  awp: {
    // AWP .338 (1.18m): weapon [-0.15, 0.14, 0.25], R [0,0,0], L [0, -0.015, +0.36]
    lengthMeters: 1.18,
    weaponPos: { x: 0.15, y: 0.14, z: -0.25 },
    rightGrip: { x: 0, y: 0, z: 0 },
    leftGrip: { x: 0, y: -0.015, z: -0.36 },
    leftGripShape: 'underbarrel',
    adsOffset: { x: -0.045, y: 0.03, z: 0 },
  },
  m24: {
    // M24 SWS (1.09m): weapon [-0.15, 0.14, 0.24], R [0,0,0], L [0, -0.015, +0.34]
    lengthMeters: 1.09,
    weaponPos: { x: 0.15, y: 0.14, z: -0.24 },
    rightGrip: { x: 0, y: 0, z: 0 },
    leftGrip: { x: 0, y: -0.015, z: -0.34 },
    leftGripShape: 'underbarrel',
    adsOffset: { x: -0.045, y: 0.03, z: 0 },
  },
  kar98_bolt: {
    // Kar98k (1.11m): weapon [-0.15, 0.14, 0.24], R [0,0,0], L [0, -0.01, +0.35]
    lengthMeters: 1.11,
    weaponPos: { x: 0.15, y: 0.14, z: -0.24 },
    rightGrip: { x: 0, y: 0, z: 0 },
    leftGrip: { x: 0, y: -0.01, z: -0.35 },
    leftGripShape: 'underbarrel',
    adsOffset: { x: -0.045, y: 0.03, z: 0 },
  },
  // 4. Shotguns (2 weapons)
  m1014: {
    // M1014 (1.01m): weapon [-0.14, 0.14, 0.23], R [0,0,0], L [0, -0.015, +0.31]
    lengthMeters: 1.01,
    weaponPos: { x: 0.14, y: 0.14, z: -0.23 },
    rightGrip: { x: 0, y: 0, z: 0 },
    leftGrip: { x: 0, y: -0.015, z: -0.31 },
    leftGripShape: 'underbarrel',
    adsOffset: { x: -0.04, y: 0.03, z: -0.01 },
  },
  m1873: {
    // M1873 (0.95m): weapon [-0.14, 0.14, 0.23], R [0,0,0], L [0, -0.01, +0.29]
    lengthMeters: 0.95,
    weaponPos: { x: 0.14, y: 0.14, z: -0.23 },
    rightGrip: { x: 0, y: 0, z: 0 },
    leftGrip: { x: 0, y: -0.01, z: -0.29 },
    leftGripShape: 'underbarrel',
    adsOffset: { x: -0.04, y: 0.03, z: -0.01 },
  },
  // 5. Pistol (1 weapon - Beretta M9 centered in front of sightline, two-handed forward extended grip)
  m9: {
    // Beretta M9 (0.22m)
    lengthMeters: 0.22,
    weaponPos: { x: 0.04, y: 0.15, z: -0.36 },
    rightGrip: { x: 0, y: 0, z: 0 },
    leftGrip: { x: -0.015, y: -0.025, z: 0.01 },
    leftGripShape: 'pistol_cup',
    adsOffset: { x: -0.02, y: 0.025, z: -0.05 },
  },
  // 6. Launchers (2 weapons - horizontal over right shoulder clearing helmet)
  bazooka: {
    // RPG-7 (1.35m) exact user mount: prompt (X: -0.17, Y: 0.21, Z: 0.16) -> scene (+0.17, +0.21, -0.16)
    // Right grip prompt Z: +0.14 -> -0.14 | Left grip prompt Z: +0.30 -> -0.30
    lengthMeters: 1.35,
    weaponPos: { x: 0.17, y: 0.21, z: -0.16 },
    rightGrip: { x: 0, y: -0.055, z: -0.14 },
    leftGrip: { x: 0, y: -0.055, z: -0.3 },
    leftGripShape: 'rpg_rear_grip',
    adsOffset: { x: -0.025, y: 0.01, z: -0.01 },
  },
  at4: {
    // M136 AT4 (1.02m) seated completely on top of right shoulder flush against the head
    lengthMeters: 1.02,
    weaponPos: { x: 0.130, y: 0.242, z: -0.140 },
    rightGrip: { x: 0, y: -0.042, z: -0.015 },
    leftGrip: { x: 0, y: -0.038, z: -0.235 },
    leftGripShape: 'vertical',
    adsOffset: { x: -0.022, y: 0.01, z: -0.01 },
  },
  jokr: {
    // JOKR / FGM-148 Javelin (1.20m mirrored X): weapon [-0.18, 0.25, 0.20], R [-0.04, -0.055, +0.16], L [+0.06, -0.055, +0.18]
    lengthMeters: 1.2,
    weaponPos: { x: 0.18, y: 0.25, z: -0.2 },
    rightGrip: { x: 0.04, y: -0.055, z: -0.16 },
    leftGrip: { x: -0.06, y: -0.055, z: -0.18 },
    leftGripShape: 'vertical',
    adsOffset: { x: -0.03, y: 0.01, z: -0.01 },
  },
};

export interface WeaponHoldProfile {
  /** Forward tactical low-ready blend [0..1] for non-ADS idle/movement (replaces SCAR cross-chest pose). */
  idleReadyBlend: number;
  /** Low-ready carry pitch/yaw in radians relative to -Z forward. */
  lowReadyAngle: { pitchRad: number; yawRad: number };
  /** Buttstock/shoulder pocket offset in meters. */
  buttOffset: { x: number; y: number; z: number };
  /** Right elbow pole vector in chest space (+X right, +Y up, -Z forward). */
  elbowPoleR: { x: number; y: number; z: number };
  /** Left elbow pole vector in chest space (+X right, +Y up, -Z forward). */
  elbowPoleL: { x: number; y: number; z: number };
  /** Forward shift (meters) seating the weapon's grip flush inside the closed right palm. */
  palmSeatZ: number;
  /** True when the weapon's raw local origin (0,0,0) IS its right-hand pistol grip pivot. */
  exactOriginPivot: boolean;
}

/**
 * Single authoritative ergonomic hold profile per weapon class/id so every weapon in the game
 * shares natural shoulder seating, downward-outward elbow poles, and forward low-ready stance.
 */
export const WEAPON_HOLD_PROFILES_BY_CLASS: Readonly<
  Record<
    'ar' | 'dmr' | 'smg' | 'lmg' | 'sniper' | 'shotgun' | 'pistol' | 'launcher',
    Omit<WeaponHoldProfile, 'exactOriginPivot'>
  >
> = {
  ar: {
    idleReadyBlend: 0.92,
    lowReadyAngle: { pitchRad: -0.28, yawRad: 0.30 },
    buttOffset: { x: 0.002, y: -0.062, z: -0.020 },
    elbowPoleR: { x: 0.62, y: -0.76, z: 0.16 },
    elbowPoleL: { x: -0.42, y: -0.88, z: 0.06 },
    palmSeatZ: 0.074,
  },
  dmr: {
    idleReadyBlend: 0.90,
    lowReadyAngle: { pitchRad: -0.24, yawRad: 0.26 },
    buttOffset: { x: 0.006, y: -0.056, z: -0.018 },
    elbowPoleR: { x: 0.60, y: -0.78, z: 0.18 },
    elbowPoleL: { x: -0.40, y: -0.89, z: 0.04 },
    palmSeatZ: 0.074,
  },
  smg: {
    idleReadyBlend: 0.94,
    lowReadyAngle: { pitchRad: -0.22, yawRad: 0.24 },
    buttOffset: { x: -0.004, y: -0.052, z: -0.032 },
    elbowPoleR: { x: 0.56, y: -0.80, z: 0.18 },
    elbowPoleL: { x: -0.48, y: -0.84, z: 0.10 },
    palmSeatZ: 0.070,
  },
  lmg: {
    idleReadyBlend: 0.88,
    lowReadyAngle: { pitchRad: -0.18, yawRad: 0.22 },
    buttOffset: { x: 0.024, y: -0.105, z: -0.010 },
    elbowPoleR: { x: 0.68, y: -0.70, z: 0.20 },
    elbowPoleL: { x: -0.52, y: -0.82, z: 0.14 },
    palmSeatZ: 0.074,
  },
  sniper: {
    idleReadyBlend: 0.88,
    lowReadyAngle: { pitchRad: -0.20, yawRad: 0.24 },
    buttOffset: { x: 0.010, y: -0.050, z: -0.014 },
    elbowPoleR: { x: 0.62, y: -0.76, z: 0.18 },
    elbowPoleL: { x: -0.36, y: -0.90, z: 0.02 },
    palmSeatZ: 0.074,
  },
  shotgun: {
    idleReadyBlend: 0.92,
    lowReadyAngle: { pitchRad: -0.24, yawRad: 0.26 },
    buttOffset: { x: 0.004, y: -0.060, z: -0.020 },
    elbowPoleR: { x: 0.60, y: -0.78, z: 0.16 },
    elbowPoleL: { x: -0.46, y: -0.86, z: 0.08 },
    palmSeatZ: 0.074,
  },
  pistol: {
    idleReadyBlend: 0.96,
    lowReadyAngle: { pitchRad: -0.16, yawRad: 0.08 },
    buttOffset: { x: -0.018, y: -0.040, z: -0.060 },
    elbowPoleR: { x: 0.48, y: -0.84, z: 0.22 },
    elbowPoleL: { x: -0.48, y: -0.84, z: 0.22 },
    palmSeatZ: 0.056,
  },
  launcher: {
    idleReadyBlend: 0,
    lowReadyAngle: { pitchRad: 0, yawRad: 0 },
    buttOffset: { x: 0, y: 0, z: 0 },
    elbowPoleR: { x: 0.58, y: -0.78, z: 0.20 },
    elbowPoleL: { x: -0.48, y: -0.82, z: 0.22 },
    palmSeatZ: 0,
  },
};

export function getWeaponHoldProfile(
  weaponId: WeaponId,
  sciFiEquipped = false
): WeaponHoldProfile {
  const program = getWeaponGripProgramForLoadout(weaponId, sciFiEquipped);
  return {
    idleReadyBlend: program.idleReadyBlend,
    lowReadyAngle: {
      pitchRad: program.lowReadyAngle.pitchRad,
      yawRad: program.lowReadyAngle.yawRad,
    },
    buttOffset: {
      x: program.buttOffset.x,
      y: program.buttOffset.y,
      z: program.buttOffset.z,
    },
    elbowPoleR: {
      x: program.elbowPoleR.x,
      y: program.elbowPoleR.y,
      z: program.elbowPoleR.z,
    },
    elbowPoleL: {
      x: program.elbowPoleL.x,
      y: program.elbowPoleL.y,
      z: program.elbowPoleL.z,
    },
    palmSeatZ: Math.max(0, -program.palmSeat.z),
    exactOriginPivot: program.exactOriginPivot,
  };
}

/** Calibrated M4A1 wrist-to-palm seating on low_poly_soldiers_rigged_free.glb (DEF-handR_285 & DEF-handL_173). */
export const M4A1_MOUNT_IN_RIGHT_WRIST = { x: -0.012, y: -0.002, z: -0.056 } as const;
export const M4A1_LEFT_WRIST_IN_WEAPON = { x: -0.058, y: 0.048, z: -0.205 } as const;

/** Calibrated AK-47 Rev 1.5 Panel B wrist-to-palm seating on low_poly_soldiers_rigged_free.glb (DEF-handR_285 & DEF-handL_173). */
export const AK47_MOUNT_IN_RIGHT_WRIST = { x: -0.014, y: 0.016, z: -0.056 } as const;
export const AK47_LEFT_WRIST_IN_WEAPON = { x: -0.046, y: 0.042, z: -0.195 } as const;

/**
 * Single authoritative math mapping a weapon's local grip coordinates (RightGripSocket / LeftGripSocket)
 * into:
 *   - `palmSeat`: where the right grip sits relative to rightHandBone in weaponMount space (+X right, +Y up, -Z forward)
 *   - `weaponPosInSocket`: attachedWeapon.position inside handGripSocket.weaponMount (= palmSeat - rightGrip)
 *   - `ikRightGripLocal`: passed as customRightGripLocal to lowPolyProceduralAnim (= rightGrip - palmSeat)
 *   - `ikLeftGripLocal`: passed as customLeftGripLocal to lowPolyProceduralAnim
 * Invariant guaranteed for EVERY weapon:
 *   weaponPosInSocket + rightGrip === palmSeat
 *   (ikLeftGripLocal - ikRightGripLocal) === weaponPosInSocket + leftGrip (0.000m error on both hands!)
 */
export function computeWeaponMountAndIkOffsets(
  weaponId: WeaponId,
  sciFiEquipped: boolean,
  rightGrip: THREE.Vector3,
  leftGrip: THREE.Vector3,
  out: {
    palmSeat: THREE.Vector3;
    weaponPosInSocket: THREE.Vector3;
    ikRightGripLocal: THREE.Vector3;
    ikLeftGripLocal: THREE.Vector3;
  }
): void {
  const program = getWeaponGripProgramForLoadout(weaponId, sciFiEquipped);
  computeOffsetsForGripProgram(program, rightGrip, leftGrip, out);
}

// Right-shoulder pocket origin in chest-bone space (+X right, +Y up, -Z forward)
const RIFLE_POCKET_X = 0.12;
const RIFLE_POCKET_Y = 0.04;
const RIFLE_POCKET_Z = -0.18;
const PISTOL_ORIGIN_X = 0.06;
const PISTOL_ORIGIN_Y = 0.08;
const PISTOL_ORIGIN_Z = -0.18;

export const WeaponGripConfigs: Record<WeaponGripClassKey, WeaponGripConfig> = {
  ar_smg: {
    position: [0, 0, 0],
    rotation: [0, 0, 0],
    scale: 1.0,
    // Hip-Fire: [0.08, -0.02, 0.16] relative to right-shoulder pocket, barrel straight forward
    hipHold: {
      pos: [
        RIFLE_POCKET_X + 0.08,
        RIFLE_POCKET_Y - 0.02,
        RIFLE_POCKET_Z - 0.16,
      ],
      rot: [0, 0.0, 0],
    },
    // ADS: [0.02, 0.05, 0.18] relative to right-shoulder pocket, optic aligned with right eye
    adsHold: {
      pos: [
        RIFLE_POCKET_X + 0.02,
        RIFLE_POCKET_Y + 0.05,
        RIFLE_POCKET_Z - 0.18,
      ],
      rot: [0, 0.0, 0],
    },
    leftHandCupPistol: false,
  },
  pistol: {
    position: [0, 0, 0],
    rotation: [0, 0, 0],
    scale: 1.0,
    // Hip-Fire: two-handed chest-front (Y -0.04, Z +0.20)
    hipHold: {
      pos: [
        PISTOL_ORIGIN_X + 0.06,
        PISTOL_ORIGIN_Y - 0.04,
        PISTOL_ORIGIN_Z - 0.2,
      ],
      rot: [0, 0.02, 0],
    },
    // ADS: arms extended forward to eye level (Y +0.04, Z +0.28)
    adsHold: {
      pos: [
        PISTOL_ORIGIN_X + 0.02,
        PISTOL_ORIGIN_Y + 0.04,
        PISTOL_ORIGIN_Z - 0.28,
      ],
      rot: [0, 0.0, 0],
    },
    leftHandCupPistol: true,
  },
  rpg7: {
    // Over-the-shoulder mount clears helmet completely (Y +0.19, X +0.16, Z +0.25)
    position: [0, 0, 0],
    rotation: [0, 0, 0],
    scale: 1.0,
    hipHold: {
      pos: [
        WEAPON_RIG_CONFIG.bazooka.mountOffset.x + WEAPON_SOCKET_OUTWARD_OFFSET_M,
        WEAPON_RIG_CONFIG.bazooka.mountOffset.y,
        WEAPON_RIG_CONFIG.bazooka.mountOffset.z - WEAPON_SOCKET_FORWARD_OFFSET_M * 0.65,
      ],
      rot: [0, 0.015, 0],
    },
    // ADS shifts slightly inward to align RPG optic with right eye
    adsHold: {
      pos: [
        WEAPON_RIG_CONFIG.bazooka.mountOffset.x + 0.025,
        WEAPON_RIG_CONFIG.bazooka.mountOffset.y + 0.01,
        WEAPON_RIG_CONFIG.bazooka.mountOffset.z - WEAPON_SOCKET_FORWARD_OFFSET_M * 0.65,
      ],
      rot: [0, 0.0, 0],
    },
    leftHandCupPistol: false,
  },
  javelin: {
    // Over-the-shoulder mount clears helmet completely; mirrored GLB puts CLU on left side facing eye
    position: [0, 0, 0],
    rotation: [0, 0, 0],
    scale: 1.0,
    hipHold: {
      pos: [
        WEAPON_RIG_CONFIG.jokr.mountOffset.x + WEAPON_SOCKET_OUTWARD_OFFSET_M,
        WEAPON_RIG_CONFIG.jokr.mountOffset.y,
        WEAPON_RIG_CONFIG.jokr.mountOffset.z - WEAPON_SOCKET_FORWARD_OFFSET_M * 0.65,
      ],
      rot: [0, 0.015, 0],
    },
    // ADS shifts inward to align mirrored left-mounted CLU eyepiece/screen with right eye
    adsHold: {
      pos: [
        WEAPON_RIG_CONFIG.jokr.mountOffset.x + 0.015,
        WEAPON_RIG_CONFIG.jokr.mountOffset.y + 0.01,
        WEAPON_RIG_CONFIG.jokr.mountOffset.z - WEAPON_SOCKET_FORWARD_OFFSET_M * 0.65,
      ],
      rot: [0, 0.0, 0],
    },
    leftHandCupPistol: false,
  },
  sniper: {
    position: [0, 0, 0],
    rotation: [0, 0, 0],
    scale: 1.0,
    // Safe clearance from chest/vest (X +0.10, Z +0.18)
    hipHold: {
      pos: [
        RIFLE_POCKET_X + 0.1,
        RIFLE_POCKET_Y + 0.01,
        RIFLE_POCKET_Z - 0.18,
      ],
      rot: [0, 0.02, 0],
    },
    // Stock seated firmly in right shoulder pocket, optic aligned straight ahead
    adsHold: {
      pos: [
        RIFLE_POCKET_X + 0.02,
        RIFLE_POCKET_Y + 0.07,
        RIFLE_POCKET_Z - 0.18,
      ],
      rot: [0, 0.0, 0],
    },
    leftHandCupPistol: false,
  },
  lmg: {
    position: [0, 0, 0],
    rotation: [0, 0, 0],
    scale: 1.0,
    // Safe waist/chest clearance for ammo box (X +0.10, Z +0.18)
    hipHold: {
      pos: [
        RIFLE_POCKET_X + 0.1,
        WEAPON_RIG_CONFIG.mg42.mountOffset.y,
        RIFLE_POCKET_Z - 0.18,
      ],
      rot: [0, 0.025, 0],
    },
    adsHold: {
      pos: [
        RIFLE_POCKET_X + 0.03,
        RIFLE_POCKET_Y + 0.02,
        RIFLE_POCKET_Z - 0.18,
      ],
      rot: [0, 0.0, 0],
    },
    leftHandCupPistol: false,
  },
  shotgun: {
    position: [0, 0, 0],
    rotation: [0, 0, 0],
    scale: 1.0,
    // Unified with AR/SMG: Hip [0.08, -0.02, 0.16], ADS [0.02, 0.05, 0.18]
    hipHold: {
      pos: [
        RIFLE_POCKET_X + 0.08,
        RIFLE_POCKET_Y - 0.02,
        RIFLE_POCKET_Z - 0.16,
      ],
      rot: [0, 0.0, 0],
    },
    adsHold: {
      pos: [
        RIFLE_POCKET_X + 0.02,
        RIFLE_POCKET_Y + 0.05,
        RIFLE_POCKET_Z - 0.18,
      ],
      rot: [0, 0.0, 0],
    },
    leftHandCupPistol: false,
  },
};

export function getWeaponGripConfig(weaponId: WeaponId): WeaponGripConfig {
  if (weaponId === 'bazooka' || weaponId === 'at4') return WeaponGripConfigs.rpg7;
  if (weaponId === 'jokr') return WeaponGripConfigs.javelin;
  const cls = WEAPON_SPECS[weaponId]?.weaponClass;
  if (cls === 'pistol') return WeaponGripConfigs.pistol;
  if (cls === 'sniper') return WeaponGripConfigs.sniper;
  if (cls === 'lmg') return WeaponGripConfigs.lmg;
  if (cls === 'shotgun') return WeaponGripConfigs.shotgun;
  return WeaponGripConfigs.ar_smg;
}

export interface SoldierAnimInput {
  delta: number;
  elapsed: number;
  forwardVel: number;
  rightVel: number;
  yawRate: number;
  isGrounded: boolean;
  isJumping?: boolean;
  isSprinting: boolean;
  crouchBlend: number;
  proneBlend?: number;
  aimPitch: number;
  aimBlend: number;
  combatBlend: number;
  reloadProgress: number | null;
  reloadDurationSec?: number;
  isDead?: boolean;
  forcedAnimState?: SoldierAnimState;
  leanRad?: number;
  /** Optional zero-GC ground/stair height sampler for Foot Placement IK */
  footGroundSampler?: (worldX: number, worldZ: number, refY: number) => number | null;
  /** Optional chest-forward obstacle distance in meters (<= 1.1m triggers Weapon Wall-Pullback IK) */
  wallPullbackDistance?: number | null;
  /** Optional world-space crosshair hit point for V_target shoulder-aim alignment. */
  aimWorldTarget?: THREE.Vector3 | null;
  /** Whether the player is currently holding/toggling ADS. */
  isAiming?: boolean;
  /** World-space ground Y directly under the soldier for dropped magazine physics. */
  floorY?: number;
}

export type GripPostureClass = 'rifle' | 'launcher' | 'pistol';

export function getWeaponGripPostureClass(weaponId: WeaponId): GripPostureClass {
  const cls = WEAPON_SPECS[weaponId]?.weaponClass ?? 'ar';
  if (cls === 'launcher') return 'launcher';
  if (cls === 'pistol') return 'pistol';
  return 'rifle';
}

export interface WeaponGripFitResult {
  scale: number;
  position: THREE.Vector3;
  pitchRad: number;
  rotXRad: number;
  rotYRad: number;
  rotZRad: number;
}

const _fitEulerTmp = new THREE.Euler(0, 0, 0, 'YXZ');
const _fitVecTmp = new THREE.Vector3();

/**
 * Computes exact uniform weapon scale, Euler rotation correction, and right-palm anchor position
 * so a weapon's pistol grip seats cleanly in the rigged soldier's right hand while its
 * foregrip meets the soldier's left hand at actual handSpanM (without distorting pistols
 * or letting launchers clip into the helmet/face), plus optional user calibration override.
 */
export function computeWeaponGripFit(
  weaponId: WeaponId,
  rightGripLocalOffset: THREE.Vector3,
  leftGripLocalOffset: THREE.Vector3 | null,
  handSpanM = 0.27,
  _handElevRad = 0,
  out?: WeaponGripFitResult
): WeaponGripFitResult {
  const target: WeaponGripFitResult = out ?? {
    scale: 1,
    position: new THREE.Vector3(),
    pitchRad: 0,
    rotXRad: 0,
    rotYRad: 0,
    rotZRad: 0,
  };
  const cls = WEAPON_SPECS[weaponId]?.weaponClass ?? 'ar';
  const safeSpan = Number.isFinite(handSpanM) ? THREE.MathUtils.clamp(handSpanM, 0.18, 0.42) : 0.27;

  let scale = 1.0;
  let pitchRad = 0.0;
  let extraX = 0.0;
  let extraY = 0.0;
  let extraZ = 0.0;

  if (cls === 'pistol') {
    // Keep handguns realistically compact in the palm rather than stretching to rifle span
    scale = 1.12;
    pitchRad = 0.0;
  } else if (weaponId === 'bazooka' || weaponId === 'at4') {
    // Seat RPG-7 / M136 AT4 cleanly above/beside the right shoulder clearing the head
    scale = weaponId === 'at4' ? 1.0 : 0.94;
    pitchRad = 0.0;
    extraX = 0.045;
    extraY = weaponId === 'at4' ? 0.1 : 0.095;
    extraZ = 0.02;
  } else if (weaponId === 'jokr') {
    // Seat Javelin tube & CLU cleanly on right shoulder clearing the helmet
    scale = 0.96;
    pitchRad = 0.0;
    extraX = 0.055;
    extraY = 0.105;
    extraZ = 0.01;
  } else if (leftGripLocalOffset) {
    const gripDz = rightGripLocalOffset.z - leftGripLocalOffset.z;
    const gripDy = leftGripLocalOffset.y - rightGripLocalOffset.y;
    const gripSpan = Math.hypot(gripDz, gripDy * 0.5);
    if (gripDz > 0.06 && gripSpan > 0.06) {
      const rawScale = safeSpan / gripSpan;
      if (weaponId === 'mini_uzi' || weaponId === 'groza') {
        scale = THREE.MathUtils.clamp(rawScale, 0.95, 1.32);
      } else if (weaponId === 'kar98k') {
        // Keep Barrett M82 (.50 BMG) balanced without exaggerating its 1.45m length
        scale = THREE.MathUtils.clamp(rawScale, 0.84, 1.04);
      } else {
        scale = THREE.MathUtils.clamp(rawScale, 0.84, 1.24);
      }
      const weaponSlope = Math.atan2(gripDy, gripDz);
      // Cancel handguard-vs-pistol-grip vertical offset so both palms touch and barrel sits level
      pitchRad = THREE.MathUtils.clamp(-weaponSlope, -0.22, 0.14);
    }
  }

  const finalScale = scale;
  const rotXRad = pitchRad;
  const rotYRad = 0;
  const rotZRad = 0;

  // Rotate scaled rightGrip offset by full YXZ Euler so weapon always pivots around the right palm
  _fitEulerTmp.set(rotXRad, rotYRad, rotZRad, 'YXZ');
  _fitVecTmp
    .set(
      rightGripLocalOffset.x * finalScale,
      rightGripLocalOffset.y * finalScale,
      rightGripLocalOffset.z * finalScale
    )
    .applyEuler(_fitEulerTmp);

  target.scale = finalScale;
  target.pitchRad = pitchRad;
  target.rotXRad = rotXRad;
  target.rotYRad = rotYRad;
  target.rotZRad = rotZRad;
  target.position.set(
    extraX - _fitVecTmp.x,
    extraY - _fitVecTmp.y,
    extraZ - _fitVecTmp.z
  );
  return target;
}

export interface SoldierFullBodyModel {
  root: THREE.Group;
  update: (input: SoldierAnimInput) => void;
  attachWeapon: (
    weaponRoot: THREE.Object3D,
    rightGripLocalOffset?: THREE.Vector3,
    leftGripLocalOffset?: THREE.Vector3,
    weaponId?: WeaponId
  ) => void;
  attachExternalWeaponToRightHand: (
    weaponRoot: THREE.Object3D,
    options?: Omit<WeaponAutoCalibrationOptions, 'rightHandBone'>
  ) => AutoCalibratedWeaponResult;
  setSciFiTargetingToolEquipped: (equipped: boolean) => void;
  getSciFiTargetingTool: () => SciFiTargetingToolModel | null;
  getHandGripSocket: () => THREE.Group | null;
  getHandGripSocketTuning: () => HandGripSocketTuning;
  getHandGripSocketTuningKey: () => HandGripSocketTuningKey;
  getHandGripSocketTuningMap: () => PerWeaponHandGripSocketTuningMap;
  setHandGripSocketTuning: (tuning: HandGripSocketTuning, persist?: boolean) => void;
  setHandGripSocketTuningMap: (
    map: PerWeaponHandGripSocketTuningMap,
    persist?: boolean
  ) => void;
  recalibrateHandGripSocket: () => void;
  updateWeaponGripOffset: (
    rightGripLocalOffset: THREE.Vector3,
    leftGripLocalOffset?: THREE.Vector3,
    weaponId?: WeaponId
  ) => void;
  setWeaponVisible: (visible: boolean) => void;
  isGlbReady: () => boolean;
  getAnimState: () => SoldierAnimState;
  triggerRecoil: () => void;
  triggerMuzzleFlash: () => void;
  getMuzzleSocket: () => THREE.Object3D | null;
  getMuzzleWorldPosition: (out: THREE.Vector3) => boolean;
  getStridePhase: () => number;
  setFirstPersonAdsHide: (hide: boolean) => void;
  setUniformColor: (colorId: UniformColorId) => void;
  setEquipment: (hasArmor: boolean, hasBackpack: boolean) => void;
  solveArmsIK: (
    rightGripTarget: THREE.Object3D,
    leftGripTarget: THREE.Object3D,
    leftGripMode?: 'vertical' | 'underbarrel',
    weaponId?: WeaponId,
    aimWorldTarget?: THREE.Vector3 | null,
    muzzlePointObj?: THREE.Object3D | null,
    reloadPose?: WeaponReloadPose | null
  ) => void;
  dispose: () => void;
}

type SoldierMeshRole = 'suit' | 'helmet' | 'gear' | 'boots' | 'preserve';

interface ClonedMaterialEntry {
  mesh: THREE.Mesh;
  matIndex: number;
  material: THREE.MeshStandardMaterial;
  standardMaterial?: THREE.MeshStandardMaterial;
  role: SoldierMeshRole;
  originalMap: THREE.Texture | null;
}

interface FingerCurlBoneTemplate {
  boneName: string;
  curlAxisLocal: THREE.Vector3;
  baseLocalQuat: THREE.Quaternion;
  weight: number;
  isThumb: boolean;
}

interface NormalizedSoldierTemplate {
  scene: THREE.Group;
  clips: THREE.AnimationClip[];
  clipMap: Partial<Record<TacticalClipKey, THREE.AnimationClip>>;
  clipGroundOffsetY: Partial<Record<TacticalClipKey, number>>;
  idleClip: THREE.AnimationClip;
  runClip: THREE.AnimationClip;
  hasRealRunClip: boolean;
  hasNativeGlbClips: boolean;
  clipNames: string[];
  clothUvMask: Uint8Array | null;
  clothUvMaskSize: number;
  rightArmBoneName: string;
  rightForeArmBoneName: string;
  rightHandBoneName: string;
  leftArmBoneName: string;
  leftForeArmBoneName: string;
  leftHandBoneName: string;
  palmOffsetLocal: THREE.Vector3;
  rightPalmInwardLocal: THREE.Vector3;
  rightHandBasisToBoneQuat: THREE.Quaternion;
  socketQuat: THREE.Quaternion;
  socketScale: THREE.Vector3;
  leftPalmOffsetLocal: THREE.Vector3;
  leftPalmInwardLocal: THREE.Vector3;
  leftHandBasisToBoneQuat: THREE.Quaternion;
  leftSocketQuat: THREE.Quaternion;
  leftSocketScale: THREE.Vector3;
  rightFingerTemplates: FingerCurlBoneTemplate[];
  leftFingerTemplates: FingerCurlBoneTemplate[];
  chestBoneName: string;
  chestOffsetLocal: THREE.Vector3;
  chestSocketQuat: THREE.Quaternion;
  chestSocketScale: THREE.Vector3;
  hipsBoneName: string;
  hipsVerticalAxis: LocalAxis;
  uprightHipsY: number;
  hipsLocalPerMeter: number;
  uprightHipsQuat: THREE.Quaternion;
  spineBoneNames: string[];
  uprightSpineQuats: THREE.Quaternion[];
  spine1BoneName: string;
  spine2BoneName: string;
  neckBoneName: string;
  headBoneName: string;
  leftShoulderBoneName: string;
  rightShoulderBoneName: string;
  leftUpLegBoneName: string;
  rightUpLegBoneName: string;
  leftLegBoneName: string;
  rightLegBoneName: string;
  leftFootBoneName: string;
  rightFootBoneName: string;
  bindSpine2Quat: THREE.Quaternion | null;
  bindNeckQuat: THREE.Quaternion | null;
  bindHeadQuat: THREE.Quaternion | null;
  bindLeftShoulderQuat: THREE.Quaternion | null;
  bindRightShoulderQuat: THREE.Quaternion | null;
}

let cachedTemplate: NormalizedSoldierTemplate | null = null;
let cachedTemplatePromise: Promise<NormalizedSoldierTemplate | null> | null = null;

// Zero-GC scratch objects shared across update & solveArmsIK
const _vTmp = new THREE.Vector3();
const _vTmp2 = new THREE.Vector3();
const _qTmp = new THREE.Quaternion();
const _sTmp = new THREE.Vector3();

const _ikRootQuat = new THREE.Quaternion();
const _ikChestPos = new THREE.Vector3();
const _ikRightTarget = new THREE.Vector3();
const _ikLeftTarget = new THREE.Vector3();
const _ikRightPole = new THREE.Vector3();
const _ikLeftPole = new THREE.Vector3();
const _ikShoulderPos = new THREE.Vector3();
const _ikElbowPos = new THREE.Vector3();
const _ikWristPos = new THREE.Vector3();
const _ikElbowTarget = new THREE.Vector3();
const _ikDirST = new THREE.Vector3();
const _ikBendNormal = new THREE.Vector3();
const _ikPoleDir = new THREE.Vector3();
const _ikCurDir = new THREE.Vector3();
const _ikNewDir = new THREE.Vector3();
const _ikDeltaQuat = new THREE.Quaternion();
const _ikParentQuat = new THREE.Quaternion();
const _ikBoneWorldQuat = new THREE.Quaternion();
const _ikWeaponLocalQuat = new THREE.Quaternion();
const _ikWeaponWorldQuat = new THREE.Quaternion();
const _ikWeaponEuler = new THREE.Euler(0, 0, 0, 'YXZ');
const _ikHandWorldQuat = new THREE.Quaternion();
const _ikLeftHandWorldQuat = new THREE.Quaternion();
const _ikWristOffsetQuat = new THREE.Quaternion();
const _ikLeftOffsetQuat = new THREE.Quaternion();
const _ikPalmOffsetWorld = new THREE.Vector3();
const _ikLeftPalmWorld = new THREE.Vector3();
const _ikHandWorldScale = new THREE.Vector3();
const _ikCurlQuat = new THREE.Quaternion();
const _ikEulerScratch = new THREE.Euler(0, 0, 0, 'YXZ');
const _rootRightWorld = new THREE.Vector3();
const _rootForwardWorld = new THREE.Vector3();
const _spineDeltaQuat = new THREE.Quaternion();
const _spineWorldQuat = new THREE.Quaternion();
const _spineParentQuat = new THREE.Quaternion();
const _ikAimBasePos = new THREE.Vector3();
const _ikTorsoQuat = new THREE.Quaternion();
const _ikPouchTarget = new THREE.Vector3();
const _ikLeftTargetQuat = new THREE.Quaternion();
const _legProneTargetQuat = new THREE.Quaternion();
const _ikTargetQuatScratch = new THREE.Quaternion();
const _ikBaseWorldQuat = new THREE.Quaternion();
const _ikRightGripWorld = new THREE.Vector3();
const _ikAnchorLocalPos = new THREE.Vector3();
const _ikAnchorParentScale = new THREE.Vector3();
const _ikPalmDirScratch = new THREE.Vector3();
const _ikBasisX = new THREE.Vector3();
const _ikBasisY = new THREE.Vector3();
const _ikBasisZ = new THREE.Vector3();
const _ikBasisMat = new THREE.Matrix4();
const _ikTargetBasisQuat = new THREE.Quaternion();

const ANIM_BLEND_DURATION_SEC = SOLDIER_ANIM_CROSSFADE_SEC;
const AIM_MICRO_JITTER_DEADZONE_RAD = 0.0005;
const RECOIL_SPRING_K = 180.0;
const RECOIL_DAMPER_C = 24.0;
const RECOIL_Z_IMPULSE_M = -0.025;
const RECOIL_PITCH_IMPULSE_RAD = 0.04;

function normalizeClipLabel(name: string): string {
  return name
    .replace(/^mixamorig[:|._-]?/i, '')
    .replace(/^armature[:|._-]?/i, '')
    .replace(/_\d+$/, '')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/[_\-./|]+/g, ' ')
    .toLowerCase()
    .trim();
}

function remapClipBoneTracksToHierarchy(
  clip: THREE.AnimationClip,
  targetRoot: THREE.Object3D
): THREE.AnimationClip {
  const exactNames = new Set<string>();
  const normToExact = new Map<string, string>();
  targetRoot.traverse((obj) => {
    if (!obj.name) return;
    exactNames.add(obj.name);
    const norm = normalizeClipLabel(obj.name);
    if (norm && !normToExact.has(norm)) {
      normToExact.set(norm, obj.name);
    }
  });

  const cloned = clip.clone();
  for (let i = 0; i < cloned.tracks.length; i++) {
    const track = cloned.tracks[i];
    const dotIdx = track.name.indexOf('.');
    if (dotIdx <= 0) continue;
    const nodeName = track.name.slice(0, dotIdx);
    const propSuffix = track.name.slice(dotIdx);
    if (exactNames.has(nodeName)) continue;
    const mapped = normToExact.get(normalizeClipLabel(nodeName));
    if (mapped) {
      track.name = `${mapped}${propSuffix}`;
    }
  }
  return cloned;
}

type LocalAxis = 'x' | 'y' | 'z';

function detectBoneLocalVerticalAxis(bone: THREE.Object3D | null): LocalAxis {
  if (!bone?.parent) return 'y';
  bone.parent.getWorldQuaternion(_qTmp);
  const upInParent = _vTmp.set(0, 1, 0).applyQuaternion(_qTmp.invert());
  const ax = Math.abs(upInParent.x);
  const ay = Math.abs(upInParent.y);
  const az = Math.abs(upInParent.z);
  if (ax >= ay && ax >= az) return 'x';
  if (az >= ax && az >= ay) return 'z';
  return 'y';
}

function lockHorizontalRootMotion(
  clip: THREE.AnimationClip,
  preserveVertical = true,
  verticalAxis: LocalAxis = 'y'
): THREE.AnimationClip {
  const cloned = clip.clone();
  for (let i = 0; i < cloned.tracks.length; i++) {
    const track = cloned.tracks[i];
    if (!track.name.endsWith('.position')) continue;
    const nodeName = track.name.slice(0, track.name.indexOf('.')).toLowerCase();
    const isRootBone =
      nodeName.includes('hips') ||
      nodeName.includes('pelvis') ||
      nodeName.includes('root') ||
      nodeName === 'bip01';
    if (!isRootBone) continue;
    const values = track.values;
    if (values.length < 3) continue;
    const baseVertical =
      verticalAxis === 'x' ? values[0] : verticalAxis === 'z' ? values[2] : values[1];
    for (let k = 0; k < values.length; k += 3) {
      if (verticalAxis === 'x') {
        if (!preserveVertical) values[k] = baseVertical;
        values[k + 1] = 0;
        values[k + 2] = 0;
      } else if (verticalAxis === 'z') {
        values[k] = 0;
        values[k + 1] = 0;
        if (!preserveVertical) values[k + 2] = baseVertical;
      } else {
        values[k] = 0;
        if (!preserveVertical) values[k + 1] = baseVertical;
        values[k + 2] = 0;
      }
    }
  }
  cloned.optimize();
  return cloned;
}

function classifySoldierMeshRole(
  obj: THREE.Object3D,
  explicitMatName?: string
): SoldierMeshRole {
  const name = obj.name.toLowerCase();
  const matName =
    explicitMatName !== undefined
      ? explicitMatName.toLowerCase()
      : (obj as THREE.Mesh).material && !Array.isArray((obj as THREE.Mesh).material)
        ? ((obj as THREE.Mesh).material as THREE.Material).name.toLowerCase()
        : '';

  if (
    name === 'object_8' ||
    name === 'object_6' ||
    name === 'object_3' ||
    name === 'object_9' ||
    name === 'object_18' ||
    matName.includes('265') ||
    matName.includes('261') ||
    matName.includes('250') ||
    matName.includes('267') ||
    matName.includes('262') ||
    name.includes('skin') ||
    name.includes('head') ||
    name.includes('face') ||
    name.includes('hand') ||
    name.includes('palm') ||
    name.includes('glove') ||
    name.includes('neck') ||
    name.includes('eye') ||
    name.includes('goggle') ||
    name.includes('headset') ||
    name.includes('teeth') ||
    name.includes('lash') ||
    name.includes('hair') ||
    matName.includes('skin') ||
    matName.includes('head') ||
    matName.includes('face') ||
    matName.includes('hand') ||
    matName.includes('palm') ||
    matName.includes('glove') ||
    matName.includes('eye') ||
    matName.includes('hair')
  ) {
    return 'preserve';
  }
  if (
    name === 'object_19' ||
    name === 'object_7' ||
    name === 'object_20' ||
    matName.includes('264') ||
    matName.includes('263') ||
    matName.includes('266') ||
    name.includes('helmet') ||
    name.includes('hat') ||
    name.includes('cap') ||
    matName.includes('helmet')
  ) {
    return 'helmet';
  }
  if (
    name === 'object_1' ||
    matName.includes('248') ||
    name.includes('boot') ||
    name.includes('shoe') ||
    matName.includes('shoe')
  ) {
    return 'boots';
  }
  if (
    name === 'object_0' ||
    name === 'object_2' ||
    name === 'object_10' ||
    matName.includes('247') ||
    matName.includes('249') ||
    matName.includes('251') ||
    name.includes('body') ||
    name.includes('torso') ||
    name.includes('pants') ||
    name.includes('trouser') ||
    name.includes('shirt') ||
    name.includes('jacket') ||
    name.includes('uniform') ||
    name.includes('top') ||
    name.includes('bottom') ||
    matName.includes('uniform') ||
    matName.includes('cloth')
  ) {
    return 'suit';
  }
  // If generic Mixamo character mesh (e.g., Alpha_Surface, Ch15, Vanguard_Body), treat primary body as 'suit'
  if (name.includes('surface') || name.includes('character') || name.includes('soldier') || name.includes('mesh')) {
    return 'suit';
  }
  return 'gear';
}

const SOLDIER_LOWPOLY_ROUGHNESS = 0.88;
const SOLDIER_LOWPOLY_METALNESS = 0.05;
const SOLDIER_LOWPOLY_ENV_INTENSITY = 0.3;
const SOLDIER_DESERT_TINT_HEX = 0xefe3d0;

function convertToSoldierPbrMaterial(
  mat: THREE.Material,
  _role: SoldierMeshRole
): THREE.MeshStandardMaterial {
  // Harmonize tactical_soldier_game_ready_low_poly.glb with Low-Poly matte desert palette
  if (mat instanceof THREE.MeshStandardMaterial) {
    mat.transparent = false;
    mat.opacity = 1;
    mat.depthWrite = true;
    mat.depthTest = true;
    mat.side = THREE.DoubleSide;
    mat.roughness = SOLDIER_LOWPOLY_ROUGHNESS;
    mat.metalness = SOLDIER_LOWPOLY_METALNESS;
    mat.envMapIntensity = SOLDIER_LOWPOLY_ENV_INTENSITY;
    mat.normalMap = null;
    mat.bumpMap = null;
    mat.color.setHex(SOLDIER_DESERT_TINT_HEX);
    if (mat.userData.originalMap === undefined) {
      mat.userData.originalMap = mat.map ?? null;
    }
    mat.needsUpdate = true;
    return mat;
  }
  const src = mat as THREE.MeshStandardMaterial & {
    map?: THREE.Texture | null;
    emissive?: THREE.Color;
    emissiveMap?: THREE.Texture | null;
    emissiveIntensity?: number;
  };
  const pbrMat = new THREE.MeshStandardMaterial({
    name: mat.name,
    color: new THREE.Color(SOLDIER_DESERT_TINT_HEX),
    map: src.map ?? null,
    emissive: src.emissive ? src.emissive.clone() : new THREE.Color(0x000000),
    emissiveMap: src.emissiveMap ?? null,
    emissiveIntensity: src.emissiveIntensity ?? 1,
    roughness: SOLDIER_LOWPOLY_ROUGHNESS,
    metalness: SOLDIER_LOWPOLY_METALNESS,
    envMapIntensity: SOLDIER_LOWPOLY_ENV_INTENSITY,
    normalMap: null,
    bumpMap: null,
    alphaTest: mat.alphaTest ?? 0,
    transparent: false,
    opacity: 1,
    depthWrite: true,
    depthTest: true,
    side: THREE.DoubleSide,
    vertexColors: Boolean(mat.vertexColors),
  });
  pbrMat.userData.baseColorHex = SOLDIER_DESERT_TINT_HEX;
  pbrMat.userData.originalMap = src.map ?? null;
  mat.dispose();
  return pbrMat;
}

function collectAllBones(root: THREE.Object3D): THREE.Bone[] {
  const boneSet = new Set<THREE.Bone>();
  root.traverse((obj) => {
    const skinned = obj as THREE.SkinnedMesh;
    if (skinned.isSkinnedMesh && skinned.skeleton?.bones) {
      for (const b of skinned.skeleton.bones) {
        if (b) boneSet.add(b);
      }
    }
    if ((obj as THREE.Bone).isBone) {
      boneSet.add(obj as THREE.Bone);
    }
  });
  return Array.from(boneSet);
}

function findExactOrNormalizedBone(
  bones: THREE.Bone[],
  exactNames: string[],
  fuzzyPredicate?: (norm: string) => boolean
): THREE.Bone | null {
  for (const cand of exactNames) {
    const low = cand.toLowerCase();
    const hit = bones.find(
      (b) => b.name.toLowerCase() === low || b.name.toLowerCase().startsWith(`${low}_`)
    );
    if (hit) return hit;
  }
  if (fuzzyPredicate) {
    const hit = bones.find((b) => fuzzyPredicate(normalizeClipLabel(b.name)));
    if (hit) return hit;
  }
  return null;
}

function findBoneBySideAndPart(
  root: THREE.Object3D,
  side: 'left' | 'right',
  part: 'arm' | 'forearm' | 'hand'
): THREE.Bone | null {
  const bones = collectAllBones(root);
  if (bones.length === 0) return null;

  const sideCap = side === 'left' ? 'Left' : 'Right';
  const sideShort = side === 'left' ? 'L' : 'R';
  const partCap = part === 'arm' ? 'Arm' : part === 'forearm' ? 'ForeArm' : 'Hand';
  const exactCandidates = [
    `mixamorig${sideCap}${partCap}`,
    `mixamorig:${sideCap}${partCap}`,
    `${sideCap}${partCap}`,
    `${partCap}_${sideShort}`,
    `${part}_${sideShort}`.toLowerCase(),
    `Bip01 ${sideShort} ${partCap}`,
    `Bip01_${sideShort}_${partCap}`,
  ];
  return findExactOrNormalizedBone(bones, exactCandidates, (n) => {
    const matchesSide =
      side === 'left'
        ? n.includes('left') || /\bl\b/.test(n) || n.endsWith(' l')
        : n.includes('right') || /\br\b/.test(n) || n.endsWith(' r');
    if (!matchesSide) return false;
    if (part === 'forearm') return n.includes('forearm') || n.includes('lowerarm');
    if (part === 'arm') {
      return (
        (n.includes('arm') || n.includes('upperarm')) &&
        !n.includes('forearm') &&
        !n.includes('shoulder')
      );
    }
    return (
      n.includes('hand') &&
      !n.includes('thumb') &&
      !n.includes('index') &&
      !n.includes('middle') &&
      !n.includes('ring') &&
      !n.includes('pinky')
    );
  });
}

function findRightHandBone(root: THREE.Object3D): THREE.Bone | null {
  return findBoneBySideAndPart(root, 'right', 'hand');
}

function findChestSpineBone(root: THREE.Object3D): THREE.Bone | null {
  const bones = collectAllBones(root);
  if (bones.length === 0) return null;

  const priorityGroups: string[][] = [
    ['spine2', 'spine_2', 'spine 2'],
    ['upperchest', 'upper_chest', 'chest'],
    ['spine1', 'spine_1', 'spine 1'],
    ['spine'],
  ];

  for (const keywords of priorityGroups) {
    const found = bones.find((b) => {
      const n = b.name.toLowerCase();
      return keywords.some((kw) => n.includes(kw));
    });
    if (found) return found;
  }
  return bones[0];
}

function findSkeletonHierarchyBones(root: THREE.Object3D) {
  const bones = collectAllBones(root);
  const hips = findExactOrNormalizedBone(
    bones,
    ['mixamorigHips', 'mixamorig:Hips', 'Hips', 'Pelvis'],
    (n) => n === 'hips' || n === 'pelvis' || n.endsWith(' hips')
  );

  const spine0 = findExactOrNormalizedBone(
    bones,
    ['mixamorigSpine', 'mixamorig:Spine', 'Spine'],
    (n) => n === 'spine' || n === 'spine 0' || n === 'spine0'
  );
  const spine1 =
    findExactOrNormalizedBone(
      bones,
      ['mixamorigSpine1', 'mixamorig:Spine1', 'Spine1'],
      (n) => n === 'spine1' || n === 'spine 1' || n.endsWith(' spine 1')
    ) ?? spine0;
  const spine2 =
    findExactOrNormalizedBone(
      bones,
      ['mixamorigSpine2', 'mixamorig:Spine2', 'Spine2', 'Chest', 'UpperChest'],
      (n) =>
        n === 'spine2' ||
        n === 'spine 2' ||
        n.endsWith(' spine 2') ||
        n === 'upperchest' ||
        n === 'chest'
    ) ?? spine1;

  const spines: THREE.Bone[] = [];
  for (const b of [spine0, spine1, spine2]) {
    if (b && !spines.includes(b)) spines.push(b);
  }

  const neck = findExactOrNormalizedBone(
    bones,
    ['mixamorigNeck', 'mixamorig:Neck', 'Neck'],
    (n) => n === 'neck' || n.endsWith(' neck')
  );
  const head = findExactOrNormalizedBone(
    bones,
    ['mixamorigHead', 'mixamorig:Head', 'Head'],
    (n) => (n === 'head' || n.endsWith(' head')) && !n.includes('top')
  );
  const leftShoulder = findExactOrNormalizedBone(
    bones,
    ['mixamorigLeftShoulder', 'mixamorig:LeftShoulder', 'LeftShoulder'],
    (n) =>
      (n.includes('left') || n.endsWith(' l') || /\bl\b/.test(n)) &&
      (n.includes('shoulder') || n.includes('clavicle'))
  );
  const rightShoulder = findExactOrNormalizedBone(
    bones,
    ['mixamorigRightShoulder', 'mixamorig:RightShoulder', 'RightShoulder'],
    (n) =>
      (n.includes('right') || n.endsWith(' r') || /\br\b/.test(n)) &&
      (n.includes('shoulder') || n.includes('clavicle'))
  );

  const leftUpLeg = findExactOrNormalizedBone(
    bones,
    ['mixamorigLeftUpLeg', 'mixamorig:LeftUpLeg', 'LeftUpLeg', 'LeftThigh'],
    (n) => (n.includes('left') || /\bl\b/.test(n)) && (n.includes('upleg') || n.includes('thigh'))
  );
  const rightUpLeg = findExactOrNormalizedBone(
    bones,
    ['mixamorigRightUpLeg', 'mixamorig:RightUpLeg', 'RightUpLeg', 'RightThigh'],
    (n) => (n.includes('right') || /\br\b/.test(n)) && (n.includes('upleg') || n.includes('thigh'))
  );
  const leftLeg = findExactOrNormalizedBone(
    bones,
    ['mixamorigLeftLeg', 'mixamorig:LeftLeg', 'LeftLeg', 'LeftCalf', 'LeftShin'],
    (n) =>
      (n.includes('left') || /\bl\b/.test(n)) &&
      (n === 'left leg' || n.endsWith(' leg') || n.includes('calf') || n.includes('shin')) &&
      !n.includes('up')
  );
  const rightLeg = findExactOrNormalizedBone(
    bones,
    ['mixamorigRightLeg', 'mixamorig:RightLeg', 'RightLeg', 'RightCalf', 'RightShin'],
    (n) =>
      (n.includes('right') || /\br\b/.test(n)) &&
      (n === 'right leg' || n.endsWith(' leg') || n.includes('calf') || n.includes('shin')) &&
      !n.includes('up')
  );
  const leftFoot = findExactOrNormalizedBone(
    bones,
    ['mixamorigLeftFoot', 'mixamorig:LeftFoot', 'LeftFoot'],
    (n) => (n.includes('left') || /\bl\b/.test(n)) && n.includes('foot') && !n.includes('toe')
  );
  const rightFoot = findExactOrNormalizedBone(
    bones,
    ['mixamorigRightFoot', 'mixamorig:RightFoot', 'RightFoot'],
    (n) => (n.includes('right') || /\br\b/.test(n)) && n.includes('foot') && !n.includes('toe')
  );

  return {
    hips,
    spines,
    spine1,
    spine2,
    neck,
    head,
    leftShoulder,
    rightShoulder,
    leftUpLeg,
    rightUpLeg,
    leftLeg,
    rightLeg,
    leftFoot,
    rightFoot,
  };
}

function collectFingerCurlTemplates(
  handBone: THREE.Bone | null,
  inwardWorldNormal: THREE.Vector3
): FingerCurlBoneTemplate[] {
  if (!handBone) return [];
  const results: FingerCurlBoneTemplate[] = [];
  const handWorldPos = new THREE.Vector3();
  const childWorldPos = new THREE.Vector3();
  const fingerDirWorld = new THREE.Vector3();
  const curlAxisWorld = new THREE.Vector3();
  const boneWorldQuat = new THREE.Quaternion();
  const invBoneQuat = new THREE.Quaternion();

  handBone.getWorldPosition(handWorldPos);

  const traverseFingers = (bone: THREE.Object3D, depth: number) => {
    if (depth > 4) return;
    for (const ch of bone.children) {
      if (!(ch as THREE.Bone).isBone) continue;
      const n = ch.name.toLowerCase();
      const isThumb = n.includes('thumb');
      const isFinger =
        isThumb ||
        n.includes('index') ||
        n.includes('middle') ||
        n.includes('ring') ||
        n.includes('pinky') ||
        n.includes('little');

      if (isFinger) {
        const fingerBone = ch as THREE.Bone;
        const tipChild = fingerBone.children.find((g) => (g as THREE.Bone).isBone) as
          | THREE.Bone
          | undefined;
        if (tipChild) {
          fingerBone.getWorldPosition(_vTmp);
          tipChild.getWorldPosition(childWorldPos);
          fingerDirWorld.subVectors(childWorldPos, _vTmp);
        } else {
          fingerBone.getWorldPosition(_vTmp);
          fingerDirWorld.subVectors(_vTmp, handWorldPos);
        }
        if (fingerDirWorld.lengthSq() > 1e-6) {
          fingerDirWorld.normalize();
          curlAxisWorld.crossVectors(fingerDirWorld, inwardWorldNormal);
          if (curlAxisWorld.lengthSq() > 1e-5) {
            curlAxisWorld.normalize();
            fingerBone.getWorldQuaternion(boneWorldQuat);
            invBoneQuat.copy(boneWorldQuat).invert();
            const axisLocal = curlAxisWorld.clone().applyQuaternion(invBoneQuat).normalize();
            const weight = isThumb
              ? depth === 1
                ? 0.52
                : 0.48
              : depth === 1
                ? 0.85
                : depth === 2
                  ? 1.05
                  : 0.65;
            results.push({
              boneName: fingerBone.name,
              curlAxisLocal: axisLocal,
              baseLocalQuat: fingerBone.quaternion.clone(),
              weight,
              isThumb,
            });
          }
        }
        traverseFingers(ch, depth + 1);
      }
    }
  };
  traverseFingers(handBone, 1);
  return results;
}

function computeSkinnedBounds(
  root: THREE.Object3D,
  outBox: THREE.Box3
): void {
  outBox.makeEmpty();
  root.updateMatrixWorld(true);
  root.traverse((obj) => {
    const skinned = obj as THREE.SkinnedMesh;
    if (skinned.isSkinnedMesh && skinned.geometry) {
      skinned.skeleton?.update();
      const pos = skinned.geometry.getAttribute('position');
      if (!pos) return;
      const step = Math.max(1, Math.floor(pos.count / 900));
      for (let i = 0; i < pos.count; i += step) {
        skinned.getVertexPosition(i, _vTmp);
        _vTmp.applyMatrix4(skinned.matrixWorld);
        outBox.expandByPoint(_vTmp);
      }
      return;
    }
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh && mesh.geometry) {
      const pos = mesh.geometry.getAttribute('position');
      if (!pos) return;
      const step = Math.max(1, Math.floor(pos.count / 450));
      for (let i = 0; i < pos.count; i += step) {
        _vTmp.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
        outBox.expandByPoint(_vTmp);
      }
    }
  });
}

function detectForwardFacingPositiveZ(root: THREE.Object3D): boolean {
  let toeZSum = 0;
  let toeCount = 0;
  let footZSum = 0;
  let footCount = 0;
  let leftXSum = 0;
  let leftCount = 0;
  let rightXSum = 0;
  let rightCount = 0;
  let frontZSum = 0;
  let frontCount = 0;
  let backZSum = 0;
  let backCount = 0;

  root.traverse((obj) => {
    if (!(obj as THREE.Bone).isBone) return;
    const n = normalizeClipLabel(obj.name);
    obj.getWorldPosition(_vTmp);

    if (n.includes('toe')) {
      toeZSum += _vTmp.z;
      toeCount++;
    } else if (n.includes('foot')) {
      footZSum += _vTmp.z;
      footCount++;
    }

    if (n.includes('shoulder') || n.includes('upleg') || n.includes('thigh') || n.includes('foot')) {
      if (n.includes('left')) {
        leftXSum += _vTmp.x;
        leftCount++;
      } else if (n.includes('right')) {
        rightXSum += _vTmp.x;
        rightCount++;
      }
    }

    if (n.includes('toe') || n.includes('hand') || n.includes('finger')) {
      frontZSum += _vTmp.z;
      frontCount++;
    } else if (
      n.includes('hips') ||
      n.includes('pelvis') ||
      n.includes('spine') ||
      n.includes('foot')
    ) {
      backZSum += _vTmp.z;
      backCount++;
    }
  });

  // 1. Anatomically unambiguous in any upright/T-pose/A-pose: toes sit forward of ankles
  if (toeCount > 0 && footCount > 0) {
    const toeDiff = toeZSum / toeCount - footZSum / footCount;
    if (Math.abs(toeDiff) > 0.01) {
      return toeDiff > 0;
    }
  }
  // 2. Right-handed Y-up handedness: facing +Z places left shoulder/leg at +X and right at -X
  if (leftCount > 0 && rightCount > 0) {
    const sideDiff = leftXSum / leftCount - rightXSum / rightCount;
    if (Math.abs(sideDiff) > 0.01) {
      return sideDiff > 0;
    }
  }
  // 3. Fallback for minimal test skeletons without toes or paired limbs
  if (frontCount > 0 && backCount > 0) {
    return frontZSum / frontCount > backZSum / backCount;
  }
  return true;
}

function disposeTempObject3D(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh) {
      mesh.geometry?.dispose();
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      mats.forEach((m) => m?.dispose());
    }
  });
}

async function fetchTacticalSoldierGlbBuffer(): Promise<ArrayBuffer | null> {
  return await fetchAssetBufferSmart(
    TACTICAL_SOLDIER_LOCAL_PATH,
    TACTICAL_SOLDIER_GLB_URL,
    {
      fallbackUrls: [],
      kind: 'glb',
      mimeType: 'model/gltf-binary',
      timeoutMs: 180000,
    }
  );
}

function matchTacticalClipKey(rawName: string): TacticalClipKey | null {
  const key = rawName.toLowerCase().trim().replace(/[\s-]+/g, '_');
  for (let i = 0; i < TACTICAL_CLIP_KEYS.length; i++) {
    const k = TACTICAL_CLIP_KEYS[i];
    if (key === k || key.endsWith(`|${k}`) || key.includes(k)) {
      return k;
    }
  }
  return null;
}

function isPreserveSkinBoneName(boneName: string): boolean {
  const n = normalizeClipLabel(boneName);
  return (
    n.includes('head') ||
    n.includes('neck') ||
    n.includes('jaw') ||
    n.includes('eye') ||
    n.includes('hand') ||
    n.includes('thumb') ||
    n.includes('index') ||
    n.includes('middle') ||
    n.includes('ring') ||
    n.includes('pinky') ||
    n.includes('little') ||
    n.includes('finger') ||
    n.includes('foot') ||
    n.includes('toe')
  );
}

const CLOTH_UV_MASK_SIZE = 256;

function buildSoldierClothUvMask(root: THREE.Object3D): Uint8Array | null {
  const size = CLOTH_UV_MASK_SIZE;
  const clothAccum = new Float32Array(size * size);
  const weightAccum = new Float32Array(size * size);
  let hasSkinnedData = false;

  root.traverse((obj) => {
    const skinned = obj as THREE.SkinnedMesh;
    if (!skinned.isSkinnedMesh || !skinned.geometry || !skinned.skeleton) return;
    const uv = skinned.geometry.getAttribute('uv');
    const skinIdx = skinned.geometry.getAttribute('skinIndex');
    const skinW = skinned.geometry.getAttribute('skinWeight');
    if (!uv || !skinIdx || !skinW) return;

    const bones = skinned.skeleton.bones;
    const boneIsPreserve = new Uint8Array(bones.length);
    for (let b = 0; b < bones.length; b++) {
      boneIsPreserve[b] = bones[b] && isPreserveSkinBoneName(bones[b].name) ? 1 : 0;
    }

    const vertCloth = new Float32Array(uv.count);
    for (let i = 0; i < uv.count; i++) {
      let preserveSum = 0;
      let totalW = 0;
      for (let k = 0; k < 4; k++) {
        const w =
          k === 0
            ? skinW.getX(i)
            : k === 1
              ? skinW.getY(i)
              : k === 2
                ? skinW.getZ(i)
                : skinW.getW(i);
        if (w <= 0) continue;
        const bIdx =
          k === 0
            ? Math.round(skinIdx.getX(i))
            : k === 1
              ? Math.round(skinIdx.getY(i))
              : k === 2
                ? Math.round(skinIdx.getZ(i))
                : Math.round(skinIdx.getW(i));
        totalW += w;
        if (bIdx >= 0 && bIdx < boneIsPreserve.length && boneIsPreserve[bIdx]) {
          preserveSum += w;
        }
      }
      vertCloth[i] = totalW > 1e-4 ? 1 - preserveSum / totalW : 1;
    }

    const index = skinned.geometry.getIndex();
    const triCount = index ? Math.floor(index.count / 3) : Math.floor(uv.count / 3);
    hasSkinnedData = true;

    for (let t = 0; t < triCount; t++) {
      const i0 = index ? index.getX(t * 3) : t * 3;
      const i1 = index ? index.getX(t * 3 + 1) : t * 3 + 1;
      const i2 = index ? index.getX(t * 3 + 2) : t * 3 + 2;

      const u0 = ((uv.getX(i0) % 1) + 1) % 1;
      const v0 = ((1 - (uv.getY(i0) % 1)) + 1) % 1;
      const u1 = ((uv.getX(i1) % 1) + 1) % 1;
      const v1 = ((1 - (uv.getY(i1) % 1)) + 1) % 1;
      const u2 = ((uv.getX(i2) % 1) + 1) % 1;
      const v2 = ((1 - (uv.getY(i2) % 1)) + 1) % 1;

      const cTri = (vertCloth[i0] + vertCloth[i1] + vertCloth[i2]) / 3;
      const minX = Math.max(0, Math.floor(Math.min(u0, u1, u2) * (size - 1)));
      const maxX = Math.min(size - 1, Math.ceil(Math.max(u0, u1, u2) * (size - 1)));
      const minY = Math.max(0, Math.floor(Math.min(v0, v1, v2) * (size - 1)));
      const maxY = Math.min(size - 1, Math.ceil(Math.max(v0, v1, v2) * (size - 1)));

      const x0 = u0 * (size - 1);
      const y0 = v0 * (size - 1);
      const x1 = u1 * (size - 1);
      const y1 = v1 * (size - 1);
      const x2 = u2 * (size - 1);
      const y2 = v2 * (size - 1);
      const area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);

      for (let py = minY; py <= maxY; py++) {
        for (let px = minX; px <= maxX; px++) {
          let inside = false;
          if (Math.abs(area) < 1e-4) {
            inside = true;
          } else {
            const sign = area > 0 ? 1 : -1;
            const e0 = ((x1 - x0) * (py - y0) - (y1 - y0) * (px - x0)) * sign;
            const e1 = ((x2 - x1) * (py - y1) - (y2 - y1) * (px - x1)) * sign;
            const e2 = ((x0 - x2) * (py - y2) - (y0 - y2) * (px - x2)) * sign;
            inside = e0 >= -0.75 && e1 >= -0.75 && e2 >= -0.75;
          }
          if (inside) {
            const idx = py * size + px;
            clothAccum[idx] += cTri;
            weightAccum[idx] += 1;
          }
        }
      }
    }
  });

  if (!hasSkinnedData) return null;
  const out = new Uint8Array(size * size);
  for (let i = 0; i < out.length; i++) {
    const val = weightAccum[i] > 0 ? clothAccum[i] / weightAccum[i] : 1;
    out[i] = Math.round(THREE.MathUtils.clamp(val, 0, 1) * 255);
  }
  return out;
}

export function normalizeTacticalSoldierGlbScene(
  glbScene: THREE.Group,
  rawAnimations: readonly THREE.AnimationClip[]
): NormalizedSoldierTemplate {
  const soldierMeshContainer = new THREE.Group();
  soldierMeshContainer.name = 'soldierMeshContainer';
  const wrapper = new THREE.Group();
  wrapper.name = 'soldierModel';
  wrapper.add(glbScene);
  soldierMeshContainer.add(wrapper);
  const templateRoot = soldierMeshContainer;

  // 1. Preserve original tactical material.map textures with roughness=0.85, metalness=0.08 & enable shadows
  wrapper.traverse((obj) => {
    obj.frustumCulled = false;
    obj.userData.ignoreRaycast = true;
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh) {
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      const role = classifySoldierMeshRole(mesh);
      mesh.userData.uniformRole = role;
      if (Array.isArray(mesh.material)) {
        mesh.material = mesh.material.map((m) => convertToSoldierPbrMaterial(m, role));
      } else if (mesh.material) {
        mesh.material = convertToSoldierPbrMaterial(mesh.material, role);
      }
    }
  });

  // Skip destructive UV masking on multi-material tactical GLB so all 7 original PBR textures stay crisp
  const clothUvMask: Uint8Array | null = null;

  // 2. Detect the hips bone's true local vertical axis (e.g. rotated Armature_72 maps world +Y to local -Z)
  templateRoot.updateMatrixWorld(true);
  const preHierBones = findSkeletonHierarchyBones(wrapper);
  const preHipsBone = preHierBones.hips;
  const hipsVerticalAxis = detectBoneLocalVerticalAxis(preHipsBone);

  // Snapshot the GLB's clean, straight, symmetrical, planted-feet BIND pose BEFORE any animation clip mutates it!
  // (tactical_soldier_game_ready_low_poly.glb's standing_firing clip is actually a 3.28s marching loop with 70cm foot swing
  // and 47° torso twist — using the clean bind pose as stationary idle eliminates foot sliding and neck/head distortion.)
  const bindSpine2Quat = preHierBones.spine2 ? preHierBones.spine2.quaternion.clone() : null;
  const bindNeckQuat = preHierBones.neck ? preHierBones.neck.quaternion.clone() : null;
  const bindHeadQuat = preHierBones.head ? preHierBones.head.quaternion.clone() : null;
  const bindLeftShoulderQuat = preHierBones.leftShoulder
    ? preHierBones.leftShoulder.quaternion.clone()
    : null;
  const bindRightShoulderQuat = preHierBones.rightShoulder
    ? preHierBones.rightShoulder.quaternion.clone()
    : null;

  const bindIdleTracks: THREE.KeyframeTrack[] = [];
  wrapper.traverse((obj) => {
    if (!(obj as THREE.Bone).isBone) return;
    if (!obj.name) return;
    const lowerName = obj.name.toLowerCase();
    const isHips =
      obj === preHipsBone ||
      lowerName.includes('hips') ||
      lowerName.includes('pelvis');
    if (isHips) {
      const hx = hipsVerticalAxis === 'x' ? obj.position.x : 0;
      const hy = hipsVerticalAxis === 'y' ? obj.position.y : 0;
      const hz = hipsVerticalAxis === 'z' ? obj.position.z : 0;
      bindIdleTracks.push(
        new THREE.VectorKeyframeTrack(`${obj.name}.position`, [0, 1], [hx, hy, hz, hx, hy, hz])
      );
    }
    const q = obj.quaternion;
    bindIdleTracks.push(
      new THREE.QuaternionKeyframeTrack(
        `${obj.name}.quaternion`,
        [0, 1],
        [q.x, q.y, q.z, q.w, q.x, q.y, q.z, q.w]
      )
    );
  });
  const bindStationaryIdleClip = new THREE.AnimationClip('idle_still', 1.0, bindIdleTracks);

  // Extract all 10 combat animations from gltf.animations and lock horizontal root motion while preserving vertical height
  const clipMap: Partial<Record<TacticalClipKey, THREE.AnimationClip>> = {};
  const clips: THREE.AnimationClip[] = [];

  for (let i = 0; i < rawAnimations.length; i++) {
    const rawClip = rawAnimations[i];
    if (!rawClip) continue;
    const matchedKey = matchTacticalClipKey(rawClip.name);
    const processed = remapClipBoneTracksToHierarchy(
      lockHorizontalRootMotion(rawClip, true, hipsVerticalAxis),
      glbScene
    );
    if (matchedKey) {
      processed.name = matchedKey;
      clipMap[matchedKey] = processed;
    }
    clips.push(processed);
  }

  const idleClip =
    bindIdleTracks.length > 0
      ? bindStationaryIdleClip
      : clipMap.standing_firing ??
        clips[0] ??
        new THREE.AnimationClip('standing_firing', 1.0, []);
  const runClip =
    clipMap.walking_firing ??
    clipMap.standing_firing ??
    idleClip;
  const hasRealRunClip = Boolean(clipMap.walking_firing);
  const hasNativeGlbClips =
    Boolean(clipMap.standing_firing) ||
    Boolean(clipMap.walking_firing) ||
    Boolean(clipMap.crouch_firing) ||
    Boolean(clipMap.prone_firing);
  const clipNames = clips.map((c) => c.name);

  // 3. Evaluate clean upright planted-feet stance, align forward to -Z, scale accurately to 1.80m, feet grounded at Y = 0
  const probeMixer = new THREE.AnimationMixer(glbScene);
  const probeIdleAction = probeMixer.clipAction(idleClip);
  probeIdleAction.play();
  probeMixer.setTime(0);
  templateRoot.updateMatrixWorld(true);

  if (detectForwardFacingPositiveZ(wrapper)) {
    wrapper.rotation.y = Math.PI;
    templateRoot.updateMatrixWorld(true);
  }

  const rawBox = new THREE.Box3();
  computeSkinnedBounds(wrapper, rawBox);
  if (rawBox.isEmpty()) {
    rawBox.setFromObject(wrapper);
  }
  const rawSize = rawBox.getSize(_vTmp);
  const rawHeight = Math.max(0.2, rawSize.y);
  // Mixamo characters are calibrated accurately to 1.80m
  const scaleFactor = TARGET_SOLDIER_HEIGHT_M / rawHeight;
  wrapper.scale.setScalar(scaleFactor);
  soldierMeshContainer.updateMatrixWorld(true);

  const scaledBox = new THREE.Box3();
  computeSkinnedBounds(wrapper, scaledBox);
  if (scaledBox.isEmpty()) {
    scaledBox.setFromObject(wrapper);
  }
  // Center horizontally on the hips bone (if present) so turning pivots around body center,
  // and lift soldierModel strictly by -scaledBox.min.y so boots rest at Y = 0.00 exactly.
  let anchorCenterX = (scaledBox.min.x + scaledBox.max.x) * 0.5;
  let anchorCenterZ = (scaledBox.min.z + scaledBox.max.z) * 0.5;
  if (preHipsBone) {
    preHipsBone.getWorldPosition(_vTmp2);
    anchorCenterX = _vTmp2.x;
    anchorCenterZ = _vTmp2.z;
  }
  wrapper.position.set(
    -anchorCenterX,
    -scaledBox.min.y,
    -anchorCenterZ
  );
  soldierMeshContainer.updateMatrixWorld(true);

  // Measure per-clip lowest vertex across the full loop so no animation (run, crouch, prone, death) ever sinks below Y = 0.00
  const clipGroundOffsetY: Partial<Record<TacticalClipKey, number>> = {};
  const probeBox = new THREE.Box3();
  for (const k of TACTICAL_CLIP_KEYS) {
    const clip = clipMap[k];
    if (!clip) continue;
    probeMixer.stopAllAction();
    const act = probeMixer.clipAction(clip);
    act.play();
    let clipMinY = Infinity;
    const samples = 8;
    const dur = Math.max(0.01, clip.duration);
    for (let s = 0; s <= samples; s++) {
      probeMixer.setTime((dur * s) / samples);
      if (preHipsBone) {
        if (hipsVerticalAxis === 'x') {
          preHipsBone.position.y = 0;
          preHipsBone.position.z = 0;
        } else if (hipsVerticalAxis === 'z') {
          preHipsBone.position.x = 0;
          preHipsBone.position.y = 0;
        } else {
          preHipsBone.position.x = 0;
          preHipsBone.position.z = 0;
        }
      }
      soldierMeshContainer.updateMatrixWorld(true);
      computeSkinnedBounds(wrapper, probeBox);
      if (!probeBox.isEmpty() && probeBox.min.y < clipMinY) {
        clipMinY = probeBox.min.y;
      }
    }
    // Never pull airborne jump animations downward; lift only if lowest point dips beneath Y = 0
    clipGroundOffsetY[k] =
      Number.isFinite(clipMinY) && clipMinY < 0 ? -clipMinY : 0;
  }

  // Restore idle stance before sampling sockets
  probeMixer.stopAllAction();
  const restoreIdle = probeMixer.clipAction(idleClip);
  restoreIdle.play();
  probeMixer.setTime(0.05);
  soldierMeshContainer.updateMatrixWorld(true);

  // 4. Locate Mixamo bones & sample rest sockets
  const rightArmBone = findBoneBySideAndPart(wrapper, 'right', 'arm');
  const rightForeArmBone = findBoneBySideAndPart(wrapper, 'right', 'forearm');
  const rightHandBone = findRightHandBone(wrapper);
  const leftArmBone = findBoneBySideAndPart(wrapper, 'left', 'arm');
  const leftForeArmBone = findBoneBySideAndPart(wrapper, 'left', 'forearm');
  const leftHandBone = findBoneBySideAndPart(wrapper, 'left', 'hand');

  const rightArmBoneName = rightArmBone?.name ?? '';
  const rightForeArmBoneName = rightForeArmBone?.name ?? '';
  let rightHandBoneName = '';
  const leftArmBoneName = leftArmBone?.name ?? '';
  const leftForeArmBoneName = leftForeArmBone?.name ?? '';
  const leftHandBoneName = leftHandBone?.name ?? '';

  const palmOffsetLocal = new THREE.Vector3(0, 0.05, 0);
  const rightPalmInwardLocal = new THREE.Vector3(0, -1, 0);
  const rightHandBasisToBoneQuat = new THREE.Quaternion();
  const socketQuat = new THREE.Quaternion();
  const socketScale = new THREE.Vector3(1, 1, 1);
  const leftPalmOffsetLocal = new THREE.Vector3(0, 0.05, 0);
  const leftPalmInwardLocal = new THREE.Vector3(0, -1, 0);
  const leftHandBasisToBoneQuat = new THREE.Quaternion();
  const leftSocketQuat = new THREE.Quaternion();
  const leftSocketScale = new THREE.Vector3(1, 1, 1);

  const measureAnatomicalHandRestFrame = (
    handBone: THREE.Bone,
    side: 'right' | 'left',
    outPalmNormalWorld: THREE.Vector3,
    outBasisToBoneQuat: THREE.Quaternion,
    outFingerDirWorld: THREE.Vector3
  ) => {
    const handPos = new THREE.Vector3();
    handBone.getWorldPosition(handPos);

    const fingerSum = new THREE.Vector3();
    let fingerCount = 0;
    let indexBone: THREE.Bone | undefined;
    let pinkyBone: THREE.Bone | undefined;
    for (const ch of handBone.children) {
      if (!(ch as THREE.Bone).isBone) continue;
      const n = ch.name.toLowerCase();
      if (n.includes('thumb')) continue;
      if (
        n.includes('index') ||
        n.includes('middle') ||
        n.includes('ring') ||
        n.includes('pinky') ||
        n.includes('little') ||
        n.includes('finger')
      ) {
        const cp = new THREE.Vector3();
        ch.getWorldPosition(cp);
        fingerSum.add(cp.sub(handPos));
        fingerCount += 1;
        if (!indexBone && n.includes('index')) indexBone = ch as THREE.Bone;
        if (!pinkyBone && (n.includes('pinky') || n.includes('little'))) {
          pinkyBone = ch as THREE.Bone;
        }
      }
    }

    if (fingerCount > 0 && fingerSum.lengthSq() > 1e-8) {
      outFingerDirWorld.copy(fingerSum).normalize();
    } else {
      outFingerDirWorld.set(side === 'right' ? 1 : -1, 0, 0);
    }

    const acrossDir = new THREE.Vector3(0, 0, -1); // Pinky -> Index (toward thumb in normalized T-pose)
    if (indexBone && pinkyBone) {
      const idxPos = new THREE.Vector3();
      const pnkPos = new THREE.Vector3();
      indexBone.getWorldPosition(idxPos);
      pinkyBone.getWorldPosition(pnkPos);
      const diff = idxPos.sub(pnkPos);
      if (diff.lengthSq() > 1e-8) {
        acrossDir.copy(diff).normalize();
      }
    }
    acrossDir.addScaledVector(outFingerDirWorld, -acrossDir.dot(outFingerDirWorld));
    if (acrossDir.lengthSq() > 1e-8) {
      acrossDir.normalize();
    } else {
      acrossDir.set(0, 0, -1);
    }

    // Right hand: across x finger = palm (-Y in T-pose); Left hand: finger x across = palm (-Y in T-pose)
    if (side === 'right') {
      outPalmNormalWorld.crossVectors(acrossDir, outFingerDirWorld);
    } else {
      outPalmNormalWorld.crossVectors(outFingerDirWorld, acrossDir);
    }
    if (outPalmNormalWorld.lengthSq() > 1e-8) {
      outPalmNormalWorld.normalize();
    } else {
      outPalmNormalWorld.set(0, -1, 0);
    }

    // Build determinant +1 rest orthonormal basis:
    //   Right: X = +across (thumb side), Y = fingerDir, Z = palmNormal
    //   Left : X = -across (pinky side), Y = fingerDir, Z = palmNormal
    // Runtime uses the identical rule X = fingerDir x palmNormal for both hands!
    const basisX = acrossDir.clone();
    if (side === 'left') basisX.negate();
    basisX.crossVectors(outFingerDirWorld, outPalmNormalWorld).normalize();
    const restBasisMat = new THREE.Matrix4().makeBasis(basisX, outFingerDirWorld, outPalmNormalWorld);
    const restBasisQuat = new THREE.Quaternion().setFromRotationMatrix(restBasisMat);
    const restHandWorldQuat = new THREE.Quaternion();
    handBone.getWorldQuaternion(restHandWorldQuat);
    outBasisToBoneQuat.copy(restBasisQuat).invert().multiply(restHandWorldQuat);
  };

  const rightPalmNormalWorld = new THREE.Vector3(0, -1, 0);
  const rightFingerDirWorld = new THREE.Vector3(1, 0, 0);
  if (rightHandBone) {
    rightHandBoneName = rightHandBone.name;
    const fingerChild = rightHandBone.children.find((ch) => {
      if (!(ch as THREE.Bone).isBone) return false;
      const n = ch.name.toLowerCase();
      return n.includes('middle') || n.includes('index') || n.includes('finger');
    }) as THREE.Bone | undefined;
    if (fingerChild && fingerChild.position.lengthSq() > 1e-6) {
      palmOffsetLocal.copy(fingerChild.position).multiplyScalar(0.42);
    } else {
      rightHandBone.getWorldScale(_sTmp);
      const avgBoneScale = Math.max(0.001, (_sTmp.x + _sTmp.y + _sTmp.z) / 3);
      palmOffsetLocal.set(0, 0.052 / avgBoneScale, 0);
    }

    measureAnatomicalHandRestFrame(
      rightHandBone,
      'right',
      rightPalmNormalWorld,
      rightHandBasisToBoneQuat,
      rightFingerDirWorld
    );

    rightHandBone.getWorldQuaternion(_qTmp);
    socketQuat.copy(_qTmp).invert();
    rightHandBone.getWorldScale(_sTmp);
    socketScale.set(
      1 / Math.max(0.0005, _sTmp.x),
      1 / Math.max(0.0005, _sTmp.y),
      1 / Math.max(0.0005, _sTmp.z)
    );
    rightPalmInwardLocal.copy(rightPalmNormalWorld).applyQuaternion(socketQuat).normalize();
  }

  const leftPalmNormalWorld = new THREE.Vector3(0, -1, 0);
  const leftFingerDirWorld = new THREE.Vector3(-1, 0, 0);
  if (leftHandBone) {
    const leftFingerChild = leftHandBone.children.find((ch) => {
      if (!(ch as THREE.Bone).isBone) return false;
      const n = ch.name.toLowerCase();
      return n.includes('middle') || n.includes('index') || n.includes('finger');
    }) as THREE.Bone | undefined;
    if (leftFingerChild && leftFingerChild.position.lengthSq() > 1e-6) {
      leftPalmOffsetLocal.copy(leftFingerChild.position).multiplyScalar(0.46);
    } else {
      leftHandBone.getWorldScale(_sTmp);
      const avgBoneScale = Math.max(0.001, (_sTmp.x + _sTmp.y + _sTmp.z) / 3);
      leftPalmOffsetLocal.set(0, 0.052 / avgBoneScale, 0);
    }

    measureAnatomicalHandRestFrame(
      leftHandBone,
      'left',
      leftPalmNormalWorld,
      leftHandBasisToBoneQuat,
      leftFingerDirWorld
    );

    leftHandBone.getWorldQuaternion(_qTmp);
    leftSocketQuat.copy(_qTmp).invert();
    leftHandBone.getWorldScale(_sTmp);
    leftSocketScale.set(
      1 / Math.max(0.0005, _sTmp.x),
      1 / Math.max(0.0005, _sTmp.y),
      1 / Math.max(0.0005, _sTmp.z)
    );
    leftPalmInwardLocal.copy(leftPalmNormalWorld).applyQuaternion(leftSocketQuat).normalize();
  }

  const rightFingerTemplates = collectFingerCurlTemplates(
    rightHandBone,
    rightPalmNormalWorld
  );
  const leftFingerTemplates = collectFingerCurlTemplates(
    leftHandBone,
    leftPalmNormalWorld
  );

  const {
    hips: hipsBone,
    spines: spineBones,
    spine1: spine1Bone,
    spine2: spine2Bone,
    neck: neckBone,
    head: headBone,
    leftShoulder: leftShoulderBone,
    rightShoulder: rightShoulderBone,
    leftUpLeg,
    rightUpLeg,
    leftLeg,
    rightLeg,
    leftFoot,
    rightFoot,
  } = findSkeletonHierarchyBones(wrapper);

  const hipsBoneName = hipsBone?.name ?? '';
  const uprightHipsY = hipsBone ? hipsBone.position[hipsVerticalAxis] : 0;
  if (hipsBone?.parent) {
    hipsBone.parent.getWorldScale(_sTmp);
  } else {
    _sTmp.set(1, 1, 1);
  }
  const hipsLocalPerMeter = 1 / Math.max(0.0005, _sTmp[hipsVerticalAxis]);
  const uprightHipsQuat = hipsBone ? hipsBone.quaternion.clone() : new THREE.Quaternion();
  const spineBoneNames = spineBones.map((b) => b.name);
  const uprightSpineQuats = spineBones.map((b) => b.quaternion.clone());
  const spine1BoneName = spine1Bone?.name ?? '';
  const spine2BoneName = spine2Bone?.name ?? '';
  const neckBoneName = neckBone?.name ?? '';
  const headBoneName = headBone?.name ?? '';
  const leftShoulderBoneName = leftShoulderBone?.name ?? '';
  const rightShoulderBoneName = rightShoulderBone?.name ?? '';
  const leftUpLegBoneName = leftUpLeg?.name ?? '';
  const rightUpLegBoneName = rightUpLeg?.name ?? '';
  const leftLegBoneName = leftLeg?.name ?? '';
  const rightLegBoneName = rightLeg?.name ?? '';
  const leftFootBoneName = leftFoot?.name ?? '';
  const rightFootBoneName = rightFoot?.name ?? '';

  // 5. Locate Spine2 / Chest bone for tactical vest & backpack
  const chestBone = findChestSpineBone(wrapper);
  let chestBoneName = '';
  const chestOffsetLocal = new THREE.Vector3(0, 0, 0);
  const chestSocketQuat = new THREE.Quaternion();
  const chestSocketScale = new THREE.Vector3(1, 1, 1);

  if (chestBone) {
    chestBoneName = chestBone.name;
    chestBone.getWorldQuaternion(_qTmp);
    chestSocketQuat.copy(_qTmp).invert();
    chestBone.getWorldScale(_sTmp);
    chestSocketScale.set(
      1 / Math.max(0.0005, _sTmp.x),
      1 / Math.max(0.0005, _sTmp.y),
      1 / Math.max(0.0005, _sTmp.z)
    );

    chestBone.getWorldPosition(_vTmp);
    const targetChestCenterY = 1.2;
    const dyWorld = targetChestCenterY - _vTmp.y;
    const dzWorld = -_vTmp.z;
    const dxWorld = -_vTmp.x;
    _vTmp2.set(dxWorld, dyWorld, dzWorld).applyQuaternion(chestSocketQuat);
    chestOffsetLocal.set(
      _vTmp2.x * chestSocketScale.x,
      _vTmp2.y * chestSocketScale.y,
      _vTmp2.z * chestSocketScale.z
    );
  }

  probeMixer.stopAllAction();
  probeMixer.uncacheRoot(glbScene);
  templateRoot.visible = false;

  return {
    scene: templateRoot,
    clips,
    clipMap,
    clipGroundOffsetY,
    idleClip,
    runClip,
    hasRealRunClip,
    hasNativeGlbClips,
    clipNames,
    clothUvMask,
    clothUvMaskSize: CLOTH_UV_MASK_SIZE,
    rightArmBoneName,
    rightForeArmBoneName,
    rightHandBoneName,
    leftArmBoneName,
    leftForeArmBoneName,
    leftHandBoneName,
    palmOffsetLocal,
    rightPalmInwardLocal,
    rightHandBasisToBoneQuat,
    socketQuat,
    socketScale,
    leftPalmOffsetLocal,
    leftPalmInwardLocal,
    leftHandBasisToBoneQuat,
    leftSocketQuat,
    leftSocketScale,
    rightFingerTemplates,
    leftFingerTemplates,
    chestBoneName,
    chestOffsetLocal,
    chestSocketQuat,
    chestSocketScale,
    hipsBoneName,
    hipsVerticalAxis,
    uprightHipsY,
    hipsLocalPerMeter,
    uprightHipsQuat,
    spineBoneNames,
    uprightSpineQuats,
    spine1BoneName,
    spine2BoneName,
    neckBoneName,
    headBoneName,
    leftShoulderBoneName,
    rightShoulderBoneName,
    leftUpLegBoneName,
    rightUpLegBoneName,
    leftLegBoneName,
    rightLegBoneName,
    leftFootBoneName,
    rightFootBoneName,
    bindSpine2Quat,
    bindNeckQuat,
    bindHeadQuat,
    bindLeftShoulderQuat,
    bindRightShoulderQuat,
  };
}

function getSharedSoldierGlbTemplate(): Promise<NormalizedSoldierTemplate | null> {
  if (!cachedTemplatePromise) {
    cachedTemplatePromise = (async () => {
      await purgeLegacySoldierCache();

      let glbBuf: ArrayBuffer | null = null;
      for (let attempt = 0; attempt < 3; attempt++) {
        glbBuf = await fetchTacticalSoldierGlbBuffer();
        if (glbBuf) break;
        if (typeof navigator !== 'undefined' && navigator.onLine === false) break;
        if (attempt < 2) {
          await new Promise((r) => setTimeout(r, 1200 * (attempt + 1)));
        }
      }

      if (!glbBuf) {
        cachedTemplatePromise = null;
        return null;
      }

      const loader = registerSafeGlbTexturePlugin(new GLTFLoader());
      try {
        const gltf = await new Promise<{
          scene: THREE.Group;
          animations: THREE.AnimationClip[];
        }>((resolve, reject) => {
          loader.parse(
            glbBuf as ArrayBuffer,
            '',
            (parsed) => resolve(parsed),
            (err) => reject(err)
          );
        });

        const normalized = normalizeTacticalSoldierGlbScene(
          gltf.scene,
          gltf.animations ?? []
        );
        cachedTemplate = normalized;
        return normalized;
      } catch (err) {
        console.warn('[TacticalSoldierGLB] Parse/Normalization error:', err);
        cachedTemplatePromise = null;
        return null;
      }
    })();
  }
  return cachedTemplatePromise;
}

export function preloadSoldierGlbTemplate(): Promise<boolean> {
  return preloadAllSoldierAssets().then(() => true);
}

/** Compatibility alias for callers using previous export name */
export const preloadSoldierFbxTemplate = preloadSoldierGlbTemplate;

export function getLoadedSoldierClipNames(): string[] {
  return getLoadedSoldierAnimationNames();
}

// ---------------------------------------------------------------------------
// Cached Skin-Safe Uniform Recoloring (zero per-frame GC)
// ---------------------------------------------------------------------------

const skinTextureCache = new Map<string, THREE.CanvasTexture>();
const imageRefreshSubscriptions = new WeakSet<object>();

function getSkinPaletteHex(colorId: UniformColorId) {
  const normalized = normalizeUniformColorId(colorId);
  const preset =
    UNIFORM_COLORS.find((p) => p.id === normalized) ?? UNIFORM_COLORS[0];
  return preset;
}

function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function isTextureImageReady(img: unknown): boolean {
  if (!img || typeof img !== 'object') return false;
  const anyImg = img as {
    complete?: boolean;
    naturalWidth?: number;
    width?: number;
    height?: number;
  };
  if (typeof anyImg.complete === 'boolean') {
    return anyImg.complete && (anyImg.naturalWidth ?? anyImg.width ?? 0) > 0;
  }
  return (anyImg.width ?? 0) > 0 && (anyImg.height ?? 0) > 0;
}

export function isLikelyHumanSkinPixel(r: number, g: number, b: number): boolean {
  // Matches warm human facial/hand flesh tones (e.g., [209,145,114]) while excluding khaki/tan cloth (which sits closer to yellow/olive beige)
  const rgDiff = r - g;
  const gbDiff = g - b;
  return (
    r > 118 &&
    rgDiff > 22 &&
    gbDiff > 6 &&
    rgDiff >= gbDiff * 0.7 &&
    r - b > 28 &&
    r - b < 130 &&
    g < 225
  );
}

function getRecoloredSkinTexture(
  originalMap: THREE.Texture | null,
  role: SoldierMeshRole,
  colorId: UniformColorId,
  clothUvMask: Uint8Array | null,
  clothUvMaskSize: number,
  onImageReady?: () => void
): THREE.Texture | null {
  if (role === 'preserve') return originalMap;
  const normalized = normalizeUniformColorId(colorId);

  if (originalMap && originalMap.image && !isTextureImageReady(originalMap.image)) {
    const imgEl = originalMap.image as HTMLImageElement;
    if (onImageReady && typeof imgEl.addEventListener === 'function' && !imageRefreshSubscriptions.has(imgEl)) {
      imageRefreshSubscriptions.add(imgEl);
      imgEl.addEventListener('load', () => onImageReady(), { once: true });
    }
    return originalMap;
  }

  // Combined textured soldier meshes (Rifle Idle.fbx has single atlas): preserve natural desert texture as-is in desert preset!
  if (normalized === 'desert' && originalMap && clothUvMask) {
    return originalMap;
  }

  const maskTag = clothUvMask ? `uv${clothUvMaskSize}` : 'full';
  const key = `${originalMap ? originalMap.uuid : 'nomap'}_${role}_${normalized}_${maskTag}`;
  const existing = skinTextureCache.get(key);
  if (existing) return existing;

  const preset = getSkinPaletteHex(normalized);
  const size = originalMap ? 512 : 96;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return originalMap;

  let srcData: Uint8ClampedArray | null = null;
  let clothMeanLum = 0.45;
  if (originalMap && originalMap.image && isTextureImageReady(originalMap.image)) {
    try {
      ctx.drawImage(originalMap.image as CanvasImageSource, 0, 0, size, size);
      srcData = ctx.getImageData(0, 0, size, size).data;
      let sum = 0;
      let cnt = 0;
      for (let i = 0; i < size * size; i += 4) {
        const lum =
          (srcData[i * 4] * 0.299 +
            srcData[i * 4 + 1] * 0.587 +
            srcData[i * 4 + 2] * 0.114) /
          255;
        if (lum > 0.06 && lum < 0.92) {
          sum += lum;
          cnt++;
        }
      }
      clothMeanLum = cnt > 0 ? Math.max(0.14, sum / cnt) : 0.45;
    } catch {
      srcData = null;
    }
  }

  const baseRgb =
    role === 'helmet'
      ? parseHexRgb(preset.helmetHex)
      : role === 'gear'
        ? parseHexRgb(preset.armorHex)
        : role === 'boots'
          ? parseHexRgb(preset.pouchHex)
          : parseHexRgb(preset.suitHex);

  const camoA = parseHexRgb(preset.camoColors?.[0] ?? preset.suitHex);
  const camoB = parseHexRgb(preset.camoColors?.[1] ?? preset.helmetHex);
  const camoC = parseHexRgb(preset.camoColors?.[2] ?? preset.pouchHex);

  const outImg = ctx.createImageData(size, size);
  const data = outImg.data;

  for (let y = 0; y < size; y++) {
    const my = clothUvMask
      ? Math.min(clothUvMaskSize - 1, Math.floor((y / size) * clothUvMaskSize))
      : 0;
    for (let x = 0; x < size; x++) {
      const idx = y * size + x;
      const p = idx * 4;

      const sr = srcData ? srcData[p] : 180;
      const sg = srcData ? srcData[p + 1] : 180;
      const sb = srcData ? srcData[p + 2] : 180;
      const sa = srcData ? srcData[p + 3] : 255;

      let clothWeight = 1.0;
      if (clothUvMask && srcData) {
        const mx = Math.min(clothUvMaskSize - 1, Math.floor((x / size) * clothUvMaskSize));
        clothWeight = clothUvMask[my * clothUvMaskSize + mx] / 255;
      }

      const skinProtected = Boolean(srcData) && isLikelyHumanSkinPixel(sr, sg, sb);
      if (srcData && (clothWeight < 0.35 || skinProtected)) {
        data[p] = sr;
        data[p + 1] = sg;
        data[p + 2] = sb;
        data[p + 3] = sa;
        continue;
      }

      const lum = srcData
        ? (sr * 0.299 + sg * 0.587 + sb * 0.114) / 255
        : 0.45;
      const shade = srcData
        ? THREE.MathUtils.clamp((lum / clothMeanLum) * 0.92 + 0.08, 0.38, 1.38)
        : 1.0;

      let r = baseRgb[0];
      let g = baseRgb[1];
      let b = baseRgb[2];

      if (role === 'suit' || role === 'helmet') {
        const u = x / size;
        const v = y / size;
        const n1 =
          Math.sin(u * 14.0 + Math.cos(v * 10.0) * 1.4) +
          Math.cos(v * 16.0 - u * 6.0);
        const n2 = Math.sin((u + v) * 24.0) * Math.cos((u - v) * 19.0);
        if (role === 'suit') {
          if (n1 > 0.65) {
            r = camoB[0];
            g = camoB[1];
            b = camoB[2];
          } else if (n2 > 0.38) {
            r = camoC[0];
            g = camoC[1];
            b = camoC[2];
          } else {
            r = camoA[0];
            g = camoA[1];
            b = camoA[2];
          }
        } else if (n1 > 0.95) {
          r = Math.round(r * 0.88 + camoB[0] * 0.12);
          g = Math.round(g * 0.88 + camoB[1] * 0.12);
          b = Math.round(b * 0.88 + camoB[2] * 0.12);
        }
      }

      const cr = Math.min(255, Math.max(0, Math.round(r * shade)));
      const cg = Math.min(255, Math.max(0, Math.round(g * shade)));
      const cb = Math.min(255, Math.max(0, Math.round(b * shade)));

      const mix = clothUvMask ? THREE.MathUtils.clamp((clothWeight - 0.35) / 0.4, 0, 1) : 1;
      data[p] = srcData ? Math.round(sr * (1 - mix) + cr * mix) : cr;
      data[p + 1] = srcData ? Math.round(sg * (1 - mix) + cg * mix) : cg;
      data[p + 2] = srcData ? Math.round(sb * (1 - mix) + cb * mix) : cb;
      data[p + 3] = sa;
    }
  }
  ctx.putImageData(outImg, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.flipY = originalMap ? originalMap.flipY : true;
  tex.needsUpdate = true;
  skinTextureCache.set(key, tex);
  return tex;
}

function assignEntryMaterial(
  entry: ClonedMaterialEntry,
  mat: THREE.Material
) {
  if (entry.matIndex >= 0 && Array.isArray(entry.mesh.material)) {
    if (entry.mesh.material[entry.matIndex] !== mat) {
      entry.mesh.material[entry.matIndex] = mat;
    }
  } else if (entry.mesh.material !== mat) {
    entry.mesh.material = mat;
  }
}

function applyUniformTintToHierarchy(
  colorId: UniformColorId,
  clonedMaterials: ClonedMaterialEntry[],
  _clothUvMask: Uint8Array | null,
  _clothUvMaskSize: number,
  _onImageReady?: () => void
) {
  const normalized = normalizeUniformColorId(colorId);
  const preset = getSkinPaletteHex(normalized);
  for (const entry of clonedMaterials) {
    const { material, role, originalMap } = entry;
    assignEntryMaterial(entry, material);
    // Harmonize tactical GLB PBR textures (material.map) with Low-Poly desert look
    material.roughness = SOLDIER_LOWPOLY_ROUGHNESS;
    material.metalness = SOLDIER_LOWPOLY_METALNESS;
    material.envMapIntensity = SOLDIER_LOWPOLY_ENV_INTENSITY;
    material.normalMap = null;
    material.bumpMap = null;
    if (originalMap) {
      material.map = originalMap;
      if (normalized === 'desert' || role === 'preserve' || role === 'boots') {
        material.color.setHex(SOLDIER_DESERT_TINT_HEX);
      } else {
        // Subtle uniform tint over original tactical texture while keeping warm desert harmony
        const targetHex =
          role === 'helmet'
            ? preset.helmetHex
            : role === 'gear'
              ? preset.armorHex
              : preset.suitHex;
        material.color.set(targetHex).lerp(new THREE.Color(SOLDIER_DESERT_TINT_HEX), 0.35);
      }
    } else {
      const fallbackHex =
        role === 'preserve'
          ? 0xffe6d5
          : role === 'helmet'
            ? preset.helmetHex
            : role === 'gear'
              ? preset.armorHex
              : preset.suitHex;
      material.map = null;
      material.color.set(fallbackHex);
    }
    material.needsUpdate = true;
  }
}

// ---------------------------------------------------------------------------
// Shared Lightweight Procedural Geometries for Bone-Attached Armor & Backpack
// ---------------------------------------------------------------------------

interface SharedGearGeometries {
  frontPlate: THREE.BufferGeometry;
  backPlate: THREE.BufferGeometry;
  sideStrap: THREE.BufferGeometry;
  shoulderStrap: THREE.BufferGeometry;
  magPouch: THREE.BufferGeometry;
  adminPouch: THREE.BufferGeometry;
  pauldronShell: THREE.BufferGeometry;
  pauldronTrim: THREE.BufferGeometry;
  packMain: THREE.BufferGeometry;
  packFlap: THREE.BufferGeometry;
  packBedroll: THREE.BufferGeometry;
  packSidePouch: THREE.BufferGeometry;
  packStrap: THREE.BufferGeometry;
  packBuckle: THREE.BufferGeometry;
  packHandle: THREE.BufferGeometry;
  radioBody: THREE.BufferGeometry;
  antennaBase: THREE.BufferGeometry;
  antennaWhip: THREE.BufferGeometry;
  antennaTip: THREE.BufferGeometry;
}

let sharedGearGeo: SharedGearGeometries | null = null;

function createBeveledPlateGeo(
  w: number,
  h: number,
  topCut: number,
  depth: number
): THREE.BufferGeometry {
  const hw = w * 0.5;
  const hh = h * 0.5;
  const shape = new THREE.Shape();
  shape.moveTo(-hw, -hh);
  shape.lineTo(hw, -hh);
  shape.lineTo(hw, hh - topCut);
  shape.lineTo(hw - topCut, hh);
  shape.lineTo(-hw + topCut, hh);
  shape.lineTo(-hw, hh - topCut);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.008,
    bevelSegments: 1,
    curveSegments: 1,
  });
  geo.center();
  return geo;
}

function getSharedGearGeometries(): SharedGearGeometries {
  if (sharedGearGeo) return sharedGearGeo;

  const frontPlate = createBeveledPlateGeo(0.28, 0.34, 0.055, 0.042);
  const backPlate = createBeveledPlateGeo(0.27, 0.34, 0.045, 0.04);
  const sideStrap = new THREE.BoxGeometry(0.032, 0.14, 0.25);
  const shoulderStrap = new THREE.BoxGeometry(0.068, 0.035, 0.22);
  const magPouch = new THREE.BoxGeometry(0.062, 0.115, 0.034);
  const adminPouch = new THREE.BoxGeometry(0.14, 0.062, 0.024);

  const pauldronShell = createBeveledPlateGeo(0.145, 0.15, 0.035, 0.03);
  const pauldronTrim = new THREE.BoxGeometry(0.15, 0.022, 0.054);

  const packMain = createBeveledPlateGeo(0.25, 0.36, 0.03, 0.12);
  const packFlap = new THREE.BoxGeometry(0.26, 0.085, 0.135);
  const packBedroll = new THREE.CylinderGeometry(0.044, 0.044, 0.24, 8);
  packBedroll.rotateZ(Math.PI / 2);
  const packSidePouch = new THREE.BoxGeometry(0.055, 0.14, 0.085);
  const packStrap = new THREE.BoxGeometry(0.024, 0.29, 0.014);
  const packBuckle = new THREE.BoxGeometry(0.03, 0.02, 0.02);
  const packHandle = new THREE.BoxGeometry(0.09, 0.018, 0.028);
  const radioBody = new THREE.BoxGeometry(0.052, 0.115, 0.042);
  const antennaBase = new THREE.CylinderGeometry(0.011, 0.014, 0.038, 6);
  const antennaWhip = new THREE.CylinderGeometry(0.0032, 0.0055, 0.34, 6);
  const antennaTip = new THREE.SphereGeometry(0.0055, 6, 4);

  sharedGearGeo = {
    frontPlate,
    backPlate,
    sideStrap,
    shoulderStrap,
    magPouch,
    adminPouch,
    pauldronShell,
    pauldronTrim,
    packMain,
    packFlap,
    packBedroll,
    packSidePouch,
    packStrap,
    packBuckle,
    packHandle,
    radioBody,
    antennaBase,
    antennaWhip,
    antennaTip,
  };
  return sharedGearGeo;
}

interface TacticalEquipmentRig {
  armorGroup: THREE.Group;
  backpackGroup: THREE.Group;
  applySkinColors: (colorId: UniformColorId) => void;
  disposeMaterials: () => void;
}

function createTacticalEquipmentRig(): TacticalEquipmentRig {
  const geo = getSharedGearGeometries();

  const armorPrimaryMat = new THREE.MeshStandardMaterial({
    color: 0x7a6a4f,
    roughness: 0.86,
    metalness: 0.04,
  });
  const armorTrimMat = new THREE.MeshStandardMaterial({
    color: 0x635641,
    roughness: 0.86,
    metalness: 0.04,
  });
  const packPrimaryMat = new THREE.MeshStandardMaterial({
    color: 0x635641,
    roughness: 0.86,
    metalness: 0.04,
  });
  const hardwareMat = new THREE.MeshStandardMaterial({
    color: 0x1e2228,
    roughness: 0.68,
    metalness: 0.18,
  });

  const configureMesh = (mesh: THREE.Mesh) => {
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.frustumCulled = false;
    mesh.userData.ignoreRaycast = true;
    return mesh;
  };

  const armorGroup = new THREE.Group();
  armorGroup.name = 'tactical_armor_group';
  armorGroup.position.set(0, -0.025, 0);
  armorGroup.rotation.set(0, 0, 0);

  const frontPlate = configureMesh(new THREE.Mesh(geo.frontPlate, armorPrimaryMat));
  frontPlate.position.set(0, 0.01, -0.13);
  armorGroup.add(frontPlate);

  const backPlate = configureMesh(new THREE.Mesh(geo.backPlate, armorPrimaryMat));
  backPlate.position.set(0, 0.01, 0.12);
  armorGroup.add(backPlate);

  const adminPouch = configureMesh(new THREE.Mesh(geo.adminPouch, armorTrimMat));
  adminPouch.position.set(0, 0.095, -0.158);
  armorGroup.add(adminPouch);

  for (let i = -1; i <= 1; i++) {
    const pouch = configureMesh(new THREE.Mesh(geo.magPouch, armorTrimMat));
    pouch.position.set(i * 0.072, -0.058, -0.163);
    armorGroup.add(pouch);
  }

  for (const side of [-1, 1] as const) {
    const sideStrap = configureMesh(new THREE.Mesh(geo.sideStrap, armorTrimMat));
    sideStrap.position.set(side * 0.142, -0.03, -0.005);
    armorGroup.add(sideStrap);

    const shoulderStrap = configureMesh(new THREE.Mesh(geo.shoulderStrap, armorTrimMat));
    shoulderStrap.position.set(side * 0.094, 0.152, -0.005);
    armorGroup.add(shoulderStrap);

    const pauldronPivot = new THREE.Group();
    pauldronPivot.position.set(side * 0.184, 0.082, -0.005);
    pauldronPivot.rotation.y = side * (Math.PI * 0.5);
    pauldronPivot.rotation.x = -0.12;

    const pShell = configureMesh(new THREE.Mesh(geo.pauldronShell, armorPrimaryMat));
    pauldronPivot.add(pShell);

    const pTrim = configureMesh(new THREE.Mesh(geo.pauldronTrim, hardwareMat));
    pTrim.position.set(0, -0.055, 0);
    pauldronPivot.add(pTrim);

    armorGroup.add(pauldronPivot);
  }

  const backpackGroup = new THREE.Group();
  backpackGroup.name = 'tactical_backpack_group';
  backpackGroup.position.set(0, -0.035, -0.01);
  backpackGroup.rotation.set(0, 0, 0);

  const packMain = configureMesh(new THREE.Mesh(geo.packMain, packPrimaryMat));
  packMain.position.set(0, 0.01, 0.205);
  backpackGroup.add(packMain);

  const packFlap = configureMesh(new THREE.Mesh(geo.packFlap, armorTrimMat));
  packFlap.position.set(0, 0.15, 0.208);
  backpackGroup.add(packFlap);

  const packBedroll = configureMesh(new THREE.Mesh(geo.packBedroll, armorTrimMat));
  packBedroll.position.set(0, -0.17, 0.215);
  backpackGroup.add(packBedroll);

  const packHandle = configureMesh(new THREE.Mesh(geo.packHandle, hardwareMat));
  packHandle.position.set(0, 0.198, 0.185);
  backpackGroup.add(packHandle);

  for (const side of [-1, 1] as const) {
    const strap = configureMesh(new THREE.Mesh(geo.packStrap, hardwareMat));
    strap.position.set(side * 0.075, 0.01, 0.275);
    backpackGroup.add(strap);

    const buckle = configureMesh(new THREE.Mesh(geo.packBuckle, hardwareMat));
    buckle.position.set(side * 0.075, 0.075, 0.281);
    backpackGroup.add(buckle);
  }

  const sidePouch = configureMesh(new THREE.Mesh(geo.packSidePouch, armorTrimMat));
  sidePouch.position.set(0.145, -0.02, 0.205);
  backpackGroup.add(sidePouch);

  const radioBody = configureMesh(new THREE.Mesh(geo.radioBody, hardwareMat));
  radioBody.position.set(-0.14, 0.088, 0.204);
  backpackGroup.add(radioBody);

  const antBase = configureMesh(new THREE.Mesh(geo.antennaBase, hardwareMat));
  antBase.position.set(-0.142, 0.16, 0.206);
  backpackGroup.add(antBase);

  const antWhip = configureMesh(new THREE.Mesh(geo.antennaWhip, hardwareMat));
  antWhip.position.set(-0.142, 0.345, 0.206);
  antWhip.rotation.set(0, 0, 0);
  backpackGroup.add(antWhip);

  const antTip = configureMesh(new THREE.Mesh(geo.antennaTip, armorTrimMat));
  antTip.position.set(-0.142, 0.515, 0.206);
  backpackGroup.add(antTip);

  const applySkinColors = (colorId: UniformColorId) => {
    const preset = getSkinPaletteHex(colorId);
    armorPrimaryMat.color.set(preset.armorHex);
    armorTrimMat.color.set(preset.pouchHex);
    packPrimaryMat.color.set(preset.backpackHex);
    armorPrimaryMat.metalness = 0.04;
    armorTrimMat.metalness = 0.04;
    packPrimaryMat.metalness = 0.04;
    armorPrimaryMat.roughness = 0.86;
    armorTrimMat.roughness = 0.86;
    packPrimaryMat.roughness = 0.86;
    hardwareMat.color.set(
      preset.id === 'black_ops' ? 0x1d2125 : preset.id === 'woodland' ? 0x26311f : 0x3b3326
    );
  };

  const disposeMaterials = () => {
    armorPrimaryMat.dispose();
    armorTrimMat.dispose();
    packPrimaryMat.dispose();
    hardwareMat.dispose();
  };

  return {
    armorGroup,
    backpackGroup,
    applySkinColors,
    disposeMaterials,
  };
}

function determineAnimState(
  input: SoldierAnimInput,
  prevState: SoldierAnimState
): SoldierAnimState {
  if (input.isDead) return 'death';
  if (input.forcedAnimState) return input.forcedAnimState;
  if (input.reloadProgress !== null) return 'reload';
  if (input.isJumping) return 'jump';

  const speed = Math.hypot(input.forwardVel, input.rightVel);
  const wasMoving =
    prevState === 'run' ||
    prevState === 'walk' ||
    prevState === 'crouch_walk';
  const isMoving = wasMoving ? speed > 0.16 : speed > 0.32;
  const isCrouching = input.crouchBlend > 0.45;
  const isAimOrFire = input.aimBlend > 0.25 || input.combatBlend > 0.55;

  if (isCrouching) {
    if (isMoving) return 'crouch_walk';
    return isAimOrFire ? 'crouch_aim' : 'crouch';
  }
  if (isMoving) {
    if (input.aimBlend > 0.35) return 'walk';
    return input.isSprinting || speed > 3.5 ? 'run' : 'walk';
  }
  if (isAimOrFire) {
    return 'aim';
  }
  return 'idle';
}

export function createSoldierFullBodyModel(): SoldierFullBodyModel {
  const useDualSoldiers: boolean = true;
  if (useDualSoldiers) {
    return createDualSoldierFullBodyModel('ukrainian');
  }
  const root = new THREE.Group();
  root.userData.ignoreRaycast = true;

  // Lightweight placeholder rig shown briefly only while low_poly_soldiers_rigged_free.glb loads
  let placeholderRig: ReturnType<typeof createProceduralSoldierRig> | null =
    createProceduralSoldierRig('desert');
  root.add(placeholderRig.root);

  // Exclusive self-contained low_poly_soldiers_rigged_free.glb state (native gltf.animations only)
  let glbScene: THREE.Group | null = null;
  let glbMixer: THREE.AnimationMixer | null = null;
  let glbActions: Partial<Record<NativeSoldierClipIntent, THREE.AnimationAction>> = {};
  let glbProceduralAnim: LowPolyProceduralAnimator | null = null;
  let glbMuzzleSocket: THREE.Object3D | null = null;
  let muzzleFlashGroup: THREE.Group | null = null;
  let muzzleFlashTimer = 0;
  let activeClipIntent: NativeSoldierClipIntent = 'idle';
  let fireAnimTimer = 0;
  let glbBuiltInWeaponNodes: THREE.Object3D[] = [];
  // Dedicated isolated shoulder mount groups so no two launchers share a mount node
  const glbJokrMount = new THREE.Group();
  glbJokrMount.name = 'GlbJokrShoulderMount';
  glbJokrMount.visible = false;
  root.add(glbJokrMount);
  const glbAt4Mount = new THREE.Group();
  glbAt4Mount.name = 'GlbAt4ShoulderMount';
  glbAt4Mount.visible = false;
  root.add(glbAt4Mount);
  const glbBazookaMount = new THREE.Group();
  glbBazookaMount.name = 'GlbBazookaShoulderMount';
  glbBazookaMount.visible = false;
  root.add(glbBazookaMount);
  const glbScarMount = new THREE.Group();
  glbScarMount.name = 'GlbScarRifleMount';
  glbScarMount.visible = false;
  root.add(glbScarMount);
  const shoulderMountsByChannel: Record<
    Exclude<WeaponMountChannel, 'right_hand_socket'>,
    THREE.Group
  > = {
    shoulder_jokr: glbJokrMount,
    shoulder_at4: glbAt4Mount,
    shoulder_bazooka: glbBazookaMount,
  };
  let lastWeaponId: WeaponId = 'ak47';
  let handGripSocketRig: HandGripSocketRig | null = null;
  let perWeaponTuningMap: PerWeaponHandGripSocketTuningMap =
    loadPerWeaponHandGripSocketTuning();
  let handGripSocketTuning: HandGripSocketTuning = resolveWeaponHandGripTuning(
    perWeaponTuningMap,
    lastWeaponId
  );
  const weaponGripOffsets = createWeaponGripOffsetStore();
  const _jokrMountPosTmp = new THREE.Vector3();
  const _jokrMountQuatTmp = new THREE.Quaternion();
  const _scarMountPosTmp = new THREE.Vector3();
  const _scarMountQuatTmp = new THREE.Quaternion();
  const _socketMountWorldQTmp = new THREE.Quaternion();
  const _customLeftGripLocalTmp = new THREE.Vector3();
  const _customRightGripLocalTmp = new THREE.Vector3();
  let lastGlbAnimInput: SoldierAnimInput | null = null;
  let glbWeaponVisible = true;
  let glbReady = false;
  let unsubReady: (() => void) | null = null;
  let unsubHostedWeaponsReady: (() => void) | null = null;

  const createMuzzleFlashStar = (): THREE.Group => {
    const group = new THREE.Group();
    group.name = 'MuzzleFlashStar';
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

    // Crossed 3-plane star burst (8 glowing spikes)
    const spikeGeo = new THREE.ConeGeometry(0.042, 0.24, 4);
    for (let i = 0; i < 6; i++) {
      const angle = (i / 6) * Math.PI * 2;
      const spike = new THREE.Mesh(spikeGeo, spikeMat);
      spike.position.set(Math.cos(angle) * 0.08, Math.sin(angle) * 0.08, 0);
      spike.rotation.z = angle - Math.PI * 0.5;
      group.add(spike);
    }
    const coreGeo = new THREE.OctahedronGeometry(0.055, 0);
    const core = new THREE.Mesh(coreGeo, coreMat);
    group.add(core);

    return group;
  };

  // Placeholder-only external weapon mount (HIDDEN & never attached once GLB soldier mounts)
  const weaponGripAlign = new THREE.Group();
  weaponGripAlign.name = 'WeaponGripAlign';
  placeholderRig.weaponAnchor.add(weaponGripAlign);

  let attachedWeapon: THREE.Object3D | null = null;
  let sciFiTool: SciFiTargetingToolModel | null = null;
  let sciFiToolEquipped = false;
  const desiredRightGripOffset = new THREE.Vector3();
  const desiredLeftGripOffset = new THREE.Vector3();

  // Hand rest bases for procedural placeholder fallback only
  const rightHandBasisToBoneQuat = new THREE.Quaternion()
    .setFromRotationMatrix(
      new THREE.Matrix4().makeBasis(
        new THREE.Vector3(0, 0, -1),
        new THREE.Vector3(0, -1, 0),
        new THREE.Vector3(-1, 0, 0)
      )
    )
    .invert();
  const leftHandBasisToBoneQuat = new THREE.Quaternion()
    .setFromRotationMatrix(
      new THREE.Matrix4().makeBasis(
        new THREE.Vector3(0, 0, 1),
        new THREE.Vector3(0, -1, 0),
        new THREE.Vector3(1, 0, 0)
      )
    )
    .invert();
  const rightGripLocalOnWrist = placeholderRig.rightHand.gripNode.position.clone();
  const leftGripLocalOnWrist = placeholderRig.leftHand.gripNode.position.clone();

  // Animation & state tracking
  let disposed = false;
  let currentAnimState: SoldierAnimState = 'idle';
  let currentUniformColor: UniformColorId = 'desert';
  let currentHasArmor = true;
  let currentHasBackpack = true;
  let stridePhase = 0;
  let lastAimPitch = 0;
  let smoothedAimBlend = 0;
  let smoothedCombatBlend = 0;
  let smoothedCrouchBlend = 0;
  let smoothedProneBlend = 0;
  let smoothedLeanRad = 0;
  let smoothedWallPullback = 0;
  let smoothedFootIkOffsetY = 0;
  let deathBlend = 0;
  let jumpBlend = 0;
  let reloadVisualBlend = 0;
  let lastElapsed = 0;
  let recoilOffset = 0;
  let recoilVel = 0;
  const recoilSpring = createRecoilSpringState();

  // Zero-GC scratch helpers (used ONLY during placeholder fallback)
  const _anchorWorldQ = new THREE.Quaternion();
  const _invParentWorldQ = new THREE.Quaternion();
  const _tmpV1 = new THREE.Vector3();
  const _tmpV2 = new THREE.Vector3();
  const _tmpV3 = new THREE.Vector3();
  const _tmpV4 = new THREE.Vector3();
  const _tmpV5 = new THREE.Vector3();
  const _shoulderW = new THREE.Vector3();
  const _wristTargetW = new THREE.Vector3();
  const _gripTargetW = new THREE.Vector3();
  const _poleW = new THREE.Vector3();
  const _elbowW = new THREE.Vector3();
  const _boneDirW = new THREE.Vector3();
  const _boneX = new THREE.Vector3();
  const _boneY = new THREE.Vector3();
  const _boneZ = new THREE.Vector3();
  const _targetWorldQ = new THREE.Quaternion();
  const _handMat = new THREE.Matrix4();
  const _armMat = new THREE.Matrix4();
  const _zeroQuat = new THREE.Quaternion();
  const _downAxis = new THREE.Vector3(0, -1, 0);
  const _anchorWorldPos = new THREE.Vector3();
  const _tmpEuler = new THREE.Euler();

  const syncGripAlignPosition = (weaponId: WeaponId = lastWeaponId) => {
    if (glbReady) {
      return;
    }
    weaponGripAlign.scale.setScalar(1);
    weaponGripAlign.rotation.set(0, 0, 0);
    if (sciFiToolEquipped) {
      const exact = PER_WEAPON_GRIP_TABLE.thompson ?? PER_WEAPON_GRIP_TABLE.m1garand;
      weaponGripAlign.position.copy(exact.rightGrip);
      return;
    }
    weaponGripOffsets.getOffsets(
      resolveWeaponGripProgramKey(weaponId, false),
      desiredRightGripOffset,
      desiredLeftGripOffset
    );
    const exact = PER_WEAPON_GRIP_TABLE[weaponId] ?? PER_WEAPON_GRIP_TABLE.m1garand;
    weaponGripAlign.position.set(
      exact.rightGrip.x - desiredRightGripOffset.x,
      exact.rightGrip.y - desiredRightGripOffset.y,
      exact.rightGrip.z - desiredRightGripOffset.z
    );
  };

  const resolveDesiredClipIntent = (
    input: SoldierAnimInput,
    speed: number
  ): NativeSoldierClipIntent => {
    if (fireAnimTimer > 0 && glbActions.fire) {
      return 'fire';
    }
    if (speed >= 0.16) {
      if (input.isSprinting || speed > 3.5) {
        return glbActions.run ? 'run' : glbActions.walk ? 'walk' : 'idle';
      }
      return glbActions.walk ? 'walk' : glbActions.run ? 'run' : 'idle';
    }
    return 'idle';
  };

  const transitionNativeClip = (nextIntent: NativeSoldierClipIntent) => {
    if (!glbMixer || nextIntent === activeClipIntent) return;
    const nextAction = glbActions[nextIntent] ?? glbActions.idle;
    const prevAction = glbActions[activeClipIntent];
    if (!nextAction) return;

    nextAction.enabled = true;
    nextAction.setEffectiveWeight(1);
    nextAction.reset();
    nextAction.play();
    if (prevAction && prevAction !== nextAction) {
      prevAction.crossFadeTo(nextAction, SOLDIER_NATIVE_CROSSFADE_SEC, true);
    }
    activeClipIntent = nextIntent;
  };

  const mountLowPolyTemplate = (tpl: LowPolySoldierTemplate) => {
    if (disposed || glbReady) return;
    const cloned = SkeletonUtils.clone(tpl.scene) as THREE.Group;
    cloned.name = 'lowPolySoldierInstance';
    cloned.userData.ignoreRaycast = true;
    applyUniformColorToClonedSoldier(cloned, currentUniformColor);

    // Keep Soldier 1's original built-in weapon nodes ALWAYS visible (never swap to external 22-weapon pack)
    const builtInNodes: THREE.Object3D[] = [];
    const builtInSet = new Set<THREE.Object3D>();
    for (const wName of tpl.builtInWeaponNodeNames ?? []) {
      const node = cloned.getObjectByName(wName);
      if (node && !builtInSet.has(node)) {
        builtInSet.add(node);
        builtInNodes.push(node);
      }
    }
    if (builtInNodes.length === 0) {
      cloned.traverse((obj) => {
        if (!obj.userData?.isBuiltInSoldierWeapon && !isFirstSoldierBuiltInWeaponNodeName(obj.name)) {
          return;
        }
        let cur = obj.parent;
        while (cur) {
          if (builtInSet.has(cur)) return;
          cur = cur.parent;
        }
        builtInSet.add(obj);
        builtInNodes.push(obj);
      });
    }
    glbBuiltInWeaponNodes = builtInNodes;

    // Detach & hide any external weapon container completely when GLB soldier mounts
    if (attachedWeapon && attachedWeapon.parent) {
      attachedWeapon.parent.remove(attachedWeapon);
    }
    weaponGripAlign.visible = false;

    // Wire THREE.AnimationMixer directly to native gltf.animations (NO retargeting, NO bone overrides)
    const mixer = new THREE.AnimationMixer(cloned);
    const actions: Partial<Record<NativeSoldierClipIntent, THREE.AnimationAction>> = {};
    const intents: readonly NativeSoldierClipIntent[] = ['idle', 'walk', 'run', 'fire'];
    for (const intent of intents) {
      const clip = findNativeSoldierClip(tpl.animations, intent);
      if (!clip) continue;
      const action = mixer.clipAction(clip);
      action.loop = THREE.LoopRepeat;
      action.clampWhenFinished = false;
      actions[intent] = action;
    }

    const startIntent: NativeSoldierClipIntent = actions.idle
      ? 'idle'
      : ((Object.keys(actions)[0] as NativeSoldierClipIntent | undefined) ?? 'idle');
    if (actions[startIntent]) {
      actions[startIntent]!.setEffectiveWeight(1).play();
      activeClipIntent = startIntent;
    }

    if (placeholderRig) {
      root.remove(placeholderRig.root);
      placeholderRig.dispose();
      placeholderRig = null;
    }

    glbScene = cloned;
    glbMixer = mixer;
    glbActions = actions;
    // Bind procedural bone-level animator directly to the real skeleton.bones (active when gltf.animations is empty)
    glbProceduralAnim =
      Object.keys(actions).length === 0 ? createLowPolyProceduralAnimator(cloned) : null;
    if (glbProceduralAnim) {
      // Background-load the 6 hosted Mixamo FBX soldier animation clips
      preloadAllSoldierMocapAssets();
    }
    glbMuzzleSocket = glbProceduralAnim?.muzzleSocket ?? null;
    if (glbMuzzleSocket) {
      muzzleFlashGroup = createMuzzleFlashStar();
      glbMuzzleSocket.add(muzzleFlashGroup);
    }
    glbReady = true;
    root.add(cloned);
    // Parent each weapon's dedicated mount group directly inside glbScene so all share exact bone space
    cloned.add(glbJokrMount);
    cloned.add(glbAt4Mount);
    cloned.add(glbBazookaMount);
    cloned.add(glbScarMount);
    if (tpl.animations.length > 0) {
      mixer.update(0.001);
    } else if (glbProceduralAnim) {
      applyGlbProceduralPose(0, 0, false, true, false, 0, 0, 0, null, undefined, null, undefined, 0, undefined);
    }
    cloned.updateMatrixWorld(true);
    // Create intermediate handGripSocket attached directly to the real animated RightHand bone (e.g. DEF-handR_285)
    const rightHandBone =
      glbProceduralAnim?.bones.rightHandBone ?? findSoldierRightHandBone(cloned);
    if (rightHandBone) {
      if (handGripSocketRig) {
        handGripSocketRig.dispose();
        handGripSocketRig = null;
      }
      handGripSocketRig = createHandGripSocketRig(rightHandBone, root, {
        initialTuning: handGripSocketTuning,
        soldierLocalForward: new THREE.Vector3(0, 0, -1),
        replaceExisting: true,
      });
    }
    syncWeaponVisibilityState();
  };

  const getActiveGripProgram = () =>
    getWeaponGripProgramForLoadout(lastWeaponId, sciFiToolEquipped);

  const getActiveShoulderMount = (): THREE.Group | null => {
    const channel = getActiveGripProgram().mountChannel;
    return channel === 'right_hand_socket' ? null : shoulderMountsByChannel[channel];
  };

  const hideAllShoulderMounts = (except: THREE.Group | null = null) => {
    glbJokrMount.visible = glbJokrMount === except && glbWeaponVisible;
    glbAt4Mount.visible = glbAt4Mount === except && glbWeaponVisible;
    glbBazookaMount.visible = glbBazookaMount === except && glbWeaponVisible;
  };

  const detachFromAllWeaponMounts = (obj: THREE.Object3D) => {
    if (
      obj.parent === weaponGripAlign ||
      obj.parent === glbJokrMount ||
      obj.parent === glbAt4Mount ||
      obj.parent === glbBazookaMount ||
      obj.parent === glbScarMount ||
      (handGripSocketRig && obj.parent === handGripSocketRig.weaponMount)
    ) {
      obj.parent.remove(obj);
    }
  };

  const shouldUseBuiltInSoldierScar = (_wid: WeaponId): boolean => false;

  const syncActiveShoulderMountTransform = () => {
    const activeShoulderMount = getActiveShoulderMount();
    if (
      activeShoulderMount &&
      glbProceduralAnim?.getJokrMountTransform?.(_jokrMountPosTmp, _jokrMountQuatTmp)
    ) {
      activeShoulderMount.position.copy(_jokrMountPosTmp);
      activeShoulderMount.quaternion.copy(_jokrMountQuatTmp);
      activeShoulderMount.updateMatrixWorld(true);
      if (
        handGripSocketRig &&
        glbScene &&
        attachedWeapon &&
        attachedWeapon.parent === handGripSocketRig.weaponMount
      ) {
        glbScene.getWorldQuaternion(_socketMountWorldQTmp);
        _socketMountWorldQTmp.multiply(_jokrMountQuatTmp);
        handGripSocketRig.alignToWeaponWorldQuat(_socketMountWorldQTmp, {
          weaponIsNegativeZForward: true,
        });
      }
    }
  };

  const syncScarMountTransform = () => {
    const activeProgram = getActiveGripProgram();
    if (
      !activeProgram.useDirectShoulderMount &&
      (sciFiToolEquipped || !shouldUseBuiltInSoldierScar(lastWeaponId)) &&
      glbProceduralAnim?.getScarMountTransform?.(_scarMountPosTmp, _scarMountQuatTmp)
    ) {
      glbScarMount.position.copy(_scarMountPosTmp);
      glbScarMount.quaternion.copy(_scarMountQuatTmp);
      glbScarMount.updateMatrixWorld(true);
      if (handGripSocketRig && glbScene) {
        glbScene.getWorldQuaternion(_socketMountWorldQTmp);
        _socketMountWorldQTmp.multiply(_scarMountQuatTmp);
        handGripSocketRig.alignToWeaponWorldQuat(_socketMountWorldQTmp, {
          weaponIsNegativeZForward: true,
        });
      }
    }
  };

  const getActiveTuningKey = (): HandGripSocketTuningKey =>
    sciFiToolEquipped ? 'scifi_tool' : lastWeaponId;

  const applyActiveWeaponSocketTuning = () => {
    handGripSocketTuning = resolveWeaponHandGripTuning(
      perWeaponTuningMap,
      getActiveTuningKey()
    );
    if (handGripSocketRig) {
      handGripSocketRig.applyTuning(handGripSocketTuning);
    }
  };

  // Hosted weapons measure their RightGripSocket inside the weapon container; exact-origin weapons
  // (M4A1, SciFiTool) sit at (0, 0, 0). computeWeaponMountAndIkOffsets maps EVERY weapon cleanly
  // through one zero-drift wrist-to-palm equation.
  const _alignedGripOut = {
    palmSeat: new THREE.Vector3(),
    weaponPosInSocket: new THREE.Vector3(),
    ikRightGripLocal: new THREE.Vector3(),
    ikLeftGripLocal: new THREE.Vector3(),
  };

  const syncAttachedScarGripOffset = () => {
    if (!attachedWeapon) return;
    const activeProgram = getActiveGripProgram();
    weaponGripOffsets.getOffsets(
      activeProgram.key,
      desiredRightGripOffset,
      desiredLeftGripOffset
    );
    if (handGripSocketRig && attachedWeapon.parent === handGripSocketRig.weaponMount) {
      computeOffsetsForGripProgram(
        activeProgram,
        desiredRightGripOffset,
        desiredLeftGripOffset,
        _alignedGripOut
      );
      attachedWeapon.position.copy(_alignedGripOut.weaponPosInSocket);
      attachedWeapon.rotation.set(0, 0, 0);
      return;
    }
    if (attachedWeapon.parent !== glbScarMount) return;
    attachedWeapon.position.set(0, 0, 0);
    attachedWeapon.rotation.set(0, 0, 0);
  };

  const applyGlbProceduralPose = (
    dt: number,
    speed: number,
    isSprinting: boolean,
    isGrounded: boolean,
    isDead: boolean,
    forwardVel: number,
    rightVel: number,
    elapsed: number,
    aimWorldTarget: THREE.Vector3 | null,
    isAiming: boolean | undefined,
    reloadProgress: number | null,
    reloadDurationSec: number | undefined,
    floorY: number | undefined,
    useRecoil: boolean = true,
    yawRate: number = 0,
    isJumping: boolean = false
  ) => {
    if (!glbProceduralAnim) return;
    if (sciFiToolEquipped && sciFiTool) {
      sciFiTool.updatePulse(elapsed, Boolean(isAiming));
    }
    const activeProgram = getActiveGripProgram();
    weaponGripOffsets.getOffsets(
      activeProgram.key,
      desiredRightGripOffset,
      desiredLeftGripOffset
    );
    const isBuiltInScar = !sciFiToolEquipped && shouldUseBuiltInSoldierScar(lastWeaponId);
    const launcherActive = activeProgram.useDirectShoulderMount;
    const useCustomLeft = sciFiToolEquipped || (!isBuiltInScar && !launcherActive);

    if (sciFiToolEquipped && sciFiTool) {
      _customRightGripLocalTmp.set(0, 0, 0);
      _customLeftGripLocalTmp.copy(sciFiTool.leftGripPoint.position);
    } else if (useCustomLeft) {
      computeOffsetsForGripProgram(
        activeProgram,
        desiredRightGripOffset,
        desiredLeftGripOffset,
        _alignedGripOut
      );
      _customRightGripLocalTmp.copy(_alignedGripOut.ikRightGripLocal);
      _customLeftGripLocalTmp.copy(_alignedGripOut.ikLeftGripLocal);
    } else {
      _customRightGripLocalTmp.set(
        activeProgram.defaultRightGrip.x,
        activeProgram.defaultRightGrip.y,
        activeProgram.defaultRightGrip.z
      );
    }

    glbProceduralAnim.update({
      delta: dt,
      stridePhase,
      speed,
      isSprinting,
      isGrounded,
      crouchBlend: smoothedCrouchBlend,
      proneBlend: smoothedProneBlend,
      aimPitch: lastAimPitch,
      aimBlend: smoothedAimBlend,
      isDead,
      recoilOffset: useRecoil ? recoilOffset : 0,
      recoilOffsetZ: useRecoil ? recoilSpring.offsetZ : 0,
      recoilPitchX: useRecoil ? recoilSpring.pitchX : 0,
      recoilYawY: useRecoil ? recoilSpring.yawY : 0,
      forwardVel,
      rightVel,
      yawRate,
      isJumping,
      aimWorldTarget,
      isAiming: isBuiltInScar ? Boolean(isAiming || fireAnimTimer > 0) : isAiming,
      reloadProgress: activeProgram.allowReload ? reloadProgress : null,
      reloadDurationSec,
      elapsed,
      floorY,
      weaponMode: launcherActive ? 'jokr' : 'scar',
      jokrRightGripLocal: launcherActive ? desiredRightGripOffset : null,
      jokrLeftGripLocal: launcherActive ? desiredLeftGripOffset : null,
      leftGripShape: isBuiltInScar ? undefined : activeProgram.leftGripShape,
      isLauncherGrip: isBuiltInScar ? false : activeProgram.isLauncher,
      isPistolGrip: isBuiltInScar ? false : activeProgram.isPistol,
      customLeftGripLocal: useCustomLeft ? _customLeftGripLocalTmp : null,
      customRightGripLocal: useCustomLeft ? _customRightGripLocalTmp : null,
      elbowPoleR: isBuiltInScar || launcherActive ? null : activeProgram.elbowPoleR,
      elbowPoleL: isBuiltInScar || launcherActive ? null : activeProgram.elbowPoleL,
      weaponClass: activeProgram.weaponClass,
      weaponLengthM: activeProgram.lengthMeters,
      weaponLowReadyAngle: isBuiltInScar || launcherActive ? null : activeProgram.lowReadyAngle,
      weaponButtOffset: isBuiltInScar || launcherActive ? null : activeProgram.buttOffset,
      weaponIdleReadyBlend: isBuiltInScar || launcherActive ? 0 : activeProgram.idleReadyBlend,
      gripProgram: isBuiltInScar ? null : activeProgram,
    });
    if (launcherActive) {
      syncActiveShoulderMountTransform();
    } else {
      syncScarMountTransform();
    }
  };

  const syncWeaponVisibilityState = () => {
    if (!glbReady) return;
    const socket = handGripSocketRig;
    if (sciFiToolEquipped && sciFiTool) {
      for (let i = 0; i < glbBuiltInWeaponNodes.length; i++) {
        glbBuiltInWeaponNodes[i].visible = false;
      }
      if (attachedWeapon) {
        attachedWeapon.visible = false;
        detachFromAllWeaponMounts(attachedWeapon);
      }
      if (socket) {
        sciFiTool.root.position.set(0, 0, 0);
        sciFiTool.root.rotation.set(0, 0, 0);
        socket.attachWeapon(sciFiTool.root, { flipNegativeZForward: true });
        syncScarMountTransform();
        socket.handGripSocket.visible = glbWeaponVisible;
        glbScarMount.visible = false;
      } else {
        if (sciFiTool.root.parent !== glbScarMount) {
          sciFiTool.root.position.set(0, 0, 0);
          sciFiTool.root.rotation.set(0, 0, 0);
          glbScarMount.add(sciFiTool.root);
        }
        syncScarMountTransform();
        glbScarMount.visible = glbWeaponVisible;
      }
      sciFiTool.root.visible = glbWeaponVisible;
      hideAllShoulderMounts(null);
      return;
    }
    if (sciFiTool && sciFiTool.root.parent) {
      sciFiTool.root.parent.remove(sciFiTool.root);
    }
    const activeShoulderMount = getActiveShoulderMount();
    const useBuiltInScar = shouldUseBuiltInSoldierScar(lastWeaponId);
    for (let i = 0; i < glbBuiltInWeaponNodes.length; i++) {
      glbBuiltInWeaponNodes[i].visible = glbWeaponVisible && useBuiltInScar;
    }
    if (attachedWeapon) {
      attachedWeapon.visible = glbWeaponVisible && !useBuiltInScar;
      if (activeShoulderMount) {
        // Each launcher (jokr, at4, bazooka) mounts ONLY on its own dedicated shoulder mount group
        if (attachedWeapon.parent !== activeShoulderMount) {
          attachedWeapon.position.set(0, 0, 0);
          attachedWeapon.rotation.set(0, 0, 0);
          activeShoulderMount.add(attachedWeapon);
        }
        syncActiveShoulderMountTransform();
        hideAllShoulderMounts(activeShoulderMount);
        glbScarMount.visible = false;
        if (socket) socket.handGripSocket.visible = false;
      } else if (socket && !useBuiltInScar) {
        socket.attachWeapon(attachedWeapon, { flipNegativeZForward: true });
        syncScarMountTransform();
        socket.handGripSocket.visible = glbWeaponVisible;
        syncAttachedScarGripOffset();
        hideAllShoulderMounts(null);
        glbScarMount.visible = false;
      } else if (!useBuiltInScar) {
        if (attachedWeapon.parent !== glbScarMount) {
          glbScarMount.add(attachedWeapon);
        }
        syncAttachedScarGripOffset();
        syncScarMountTransform();
        glbScarMount.visible = glbWeaponVisible;
        hideAllShoulderMounts(null);
      } else {
        detachFromAllWeaponMounts(attachedWeapon);
        if (socket) socket.handGripSocket.visible = false;
        hideAllShoulderMounts(null);
        glbScarMount.visible = false;
      }
    } else {
      if (socket) socket.handGripSocket.visible = false;
      hideAllShoulderMounts(null);
      glbScarMount.visible = false;
    }
  };

  unsubHostedWeaponsReady = subscribeHostedWeaponsReady(() => {
    if (glbReady) syncWeaponVisibilityState();
  });

  // Mount immediately if cached, otherwise load low_poly_soldiers_rigged_free.glb directly
  const existingTpl = getCachedLowPolySoldierTemplate();
  if (existingTpl) {
    mountLowPolyTemplate(existingTpl);
  } else {
    unsubReady = subscribeLowPolySoldierReady((tpl) => {
      mountLowPolyTemplate(tpl);
    });
    void preloadLowPolySoldierAssets();
  }

  const attachWeapon = (
    weaponRoot: THREE.Object3D,
    rightGripLocalOffset?: THREE.Vector3,
    leftGripLocalOffset?: THREE.Vector3,
    weaponId?: WeaponId
  ) => {
    if (weaponId && weaponId !== lastWeaponId) {
      lastWeaponId = weaponId;
      applyActiveWeaponSocketTuning();
    }
    if (attachedWeapon) {
      detachFromAllWeaponMounts(attachedWeapon);
    }
    attachedWeapon = weaponRoot;
    const activeKey = getActiveTuningKey();
    // Always write into this weapon's own isolated slot (omitted args reset to THIS weapon's own defaults)
    weaponGripOffsets.setOffsets(
      activeKey,
      rightGripLocalOffset ?? null,
      leftGripLocalOffset ?? null
    );
    weaponGripOffsets.getOffsets(
      activeKey,
      desiredRightGripOffset,
      desiredLeftGripOffset
    );
    if (glbReady) {
      weaponGripAlign.visible = false;
      syncWeaponVisibilityState();
      return;
    }
    weaponRoot.position.set(0, 0, 0);
    weaponRoot.rotation.set(0, 0, 0);
    weaponGripAlign.add(weaponRoot);
    syncGripAlignPosition(lastWeaponId);
  };

  const attachExternalWeaponToRightHand = (
    weaponRoot: THREE.Object3D,
    options: Omit<WeaponAutoCalibrationOptions, 'rightHandBone'> = {}
  ): AutoCalibratedWeaponResult => {
    if (handGripSocketRig) {
      const calibrated = autoCalibrateWeaponModel(weaponRoot, {
        weaponId: lastWeaponId,
        ...options,
      });
      handGripSocketRig.attachWeapon(calibrated.pivotGroup, {
        flipNegativeZForward: (options.forwardAxis ?? '-z') === '-z',
      });
      return calibrated;
    }
    const activeTargetRoot = glbScene ?? placeholderRig?.root ?? root;
    return attachAutoCalibratedWeaponToRightHand(activeTargetRoot, weaponRoot, {
      weaponId: lastWeaponId,
      replaceExistingPivotOnBone: true,
      ...options,
    });
  };

  const setSciFiTargetingToolEquipped = (equipped: boolean) => {
    const next = Boolean(equipped);
    if (next && !sciFiTool) {
      sciFiTool = createSciFiTargetingTool();
    }
    sciFiToolEquipped = next;
    applyActiveWeaponSocketTuning();
    if (glbReady) {
      weaponGripAlign.visible = false;
      syncWeaponVisibilityState();
      return;
    }
    if (next && sciFiTool) {
      if (attachedWeapon && attachedWeapon.parent === weaponGripAlign) {
        weaponGripAlign.remove(attachedWeapon);
      }
      sciFiTool.root.position.set(0, 0, 0);
      sciFiTool.root.rotation.set(0, 0, 0);
      weaponGripAlign.add(sciFiTool.root);
      weaponGripAlign.visible = glbWeaponVisible;
      syncGripAlignPosition(lastWeaponId);
    } else {
      if (sciFiTool && sciFiTool.root.parent === weaponGripAlign) {
        weaponGripAlign.remove(sciFiTool.root);
      }
      if (attachedWeapon) {
        attachedWeapon.position.set(0, 0, 0);
        attachedWeapon.rotation.set(0, 0, 0);
        weaponGripAlign.add(attachedWeapon);
      }
      syncGripAlignPosition(lastWeaponId);
    }
  };

  const getSciFiTargetingTool = (): SciFiTargetingToolModel | null => sciFiTool;

  const getHandGripSocket = (): THREE.Group | null =>
    handGripSocketRig?.handGripSocket ?? null;

  const getHandGripSocketTuning = (): HandGripSocketTuning =>
    handGripSocketRig
      ? handGripSocketRig.getTuning()
      : cloneHandGripSocketTuning(handGripSocketTuning);

  const getHandGripSocketTuningKey = (): HandGripSocketTuningKey =>
    getActiveTuningKey();

  const getHandGripSocketTuningMap = (): PerWeaponHandGripSocketTuningMap => {
    const out: PerWeaponHandGripSocketTuningMap = {};
    for (const [k, v] of Object.entries(perWeaponTuningMap)) {
      if (v) out[k as HandGripSocketTuningKey] = cloneHandGripSocketTuning(v);
    }
    return out;
  };

  const setHandGripSocketTuning = (
    tuning: HandGripSocketTuning,
    persist = true
  ) => {
    const key = getActiveTuningKey();
    handGripSocketTuning = cloneHandGripSocketTuning(tuning);
    perWeaponTuningMap = {
      ...perWeaponTuningMap,
      [key]: cloneHandGripSocketTuning(handGripSocketTuning),
    };
    if (handGripSocketRig) {
      handGripSocketRig.applyTuning(handGripSocketTuning);
    }
    if (persist) {
      savePerWeaponHandGripSocketTuning(perWeaponTuningMap);
    }
  };

  const setHandGripSocketTuningMap = (
    map: PerWeaponHandGripSocketTuningMap,
    persist = true
  ) => {
    const next: PerWeaponHandGripSocketTuningMap = {};
    for (const [k, v] of Object.entries(map)) {
      if (v) next[k as HandGripSocketTuningKey] = cloneHandGripSocketTuning(v);
    }
    perWeaponTuningMap = next;
    applyActiveWeaponSocketTuning();
    if (persist) {
      savePerWeaponHandGripSocketTuning(perWeaponTuningMap);
    }
  };

  const recalibrateHandGripSocket = () => {
    if (handGripSocketRig) {
      handGripSocketRig.calibrateToWorldForward();
    }
  };

  const updateWeaponGripOffset = (
    rightGripLocalOffset: THREE.Vector3,
    leftGripLocalOffset?: THREE.Vector3,
    weaponId?: WeaponId
  ) => {
    const weaponChanged = Boolean(weaponId && weaponId !== lastWeaponId);
    if (weaponId && weaponChanged) {
      lastWeaponId = weaponId;
      applyActiveWeaponSocketTuning();
    }
    const activeKey = getActiveTuningKey();
    weaponGripOffsets.setOffsets(
      activeKey,
      rightGripLocalOffset,
      leftGripLocalOffset ?? null
    );
    weaponGripOffsets.getOffsets(
      activeKey,
      desiredRightGripOffset,
      desiredLeftGripOffset
    );
    if (weaponChanged && glbReady) {
      syncWeaponVisibilityState();
    }
    syncAttachedScarGripOffset();
    syncGripAlignPosition(lastWeaponId);
  };

  const setWeaponVisible = (visible: boolean) => {
    glbWeaponVisible = visible;
    if (glbReady) {
      syncWeaponVisibilityState();
    }
    if (placeholderRig) placeholderRig.weaponAnchor.visible = visible;
  };

  const triggerMuzzleFlash = () => {
    muzzleFlashTimer = MUZZLE_FLASH_DURATION_SEC;
    if (muzzleFlashGroup) {
      muzzleFlashGroup.visible = true;
      const randScale = 0.85 + Math.random() * 0.45;
      muzzleFlashGroup.scale.set(randScale, randScale, randScale);
      muzzleFlashGroup.rotation.set(
        Math.random() * Math.PI,
        Math.random() * Math.PI,
        Math.random() * Math.PI
      );
    }
  };

  const triggerRecoil = () => {
    recoilVel += 2.6;
    applyRecoilKick(recoilSpring);
    triggerMuzzleFlash();
    fireAnimTimer = 0.28;
  };

  const getMuzzleSocket = (): THREE.Object3D | null => glbMuzzleSocket;

  const getMuzzleWorldPosition = (out: THREE.Vector3): boolean => {
    if (sciFiToolEquipped && sciFiTool) {
      sciFiTool.effectPoint.updateWorldMatrix(true, false);
      sciFiTool.effectPoint.getWorldPosition(out);
      return Number.isFinite(out.x) && Number.isFinite(out.y) && Number.isFinite(out.z);
    }
    // When holding blueprint Javelin, use weapons.muzzlePoint at the exact launcher tube tip
    if (lastWeaponId === 'jokr') return false;
    if (!glbMuzzleSocket) return false;
    glbMuzzleSocket.updateWorldMatrix(true, false);
    glbMuzzleSocket.getWorldPosition(out);
    return Number.isFinite(out.x) && Number.isFinite(out.y) && Number.isFinite(out.z);
  };

  const setFirstPersonAdsHide = (hide: boolean) => {
    root.visible = !hide;
  };

  const setUniformColor = (colorId: UniformColorId) => {
    currentUniformColor = normalizeUniformColorId(colorId);
    if (glbScene) {
      applyUniformColorToClonedSoldier(glbScene, currentUniformColor);
    }
    if (placeholderRig) {
      placeholderRig.setUniformColor(currentUniformColor);
    }
  };

  const setEquipment = (hasArmor: boolean, hasBackpack: boolean) => {
    currentHasArmor = hasArmor;
    currentHasBackpack = hasBackpack;
    if (placeholderRig) {
      placeholderRig.setEquipment(currentHasArmor, currentHasBackpack);
    }
  };

  const computeHandWorldQuat = (
    palmInAnchor: { x: number; y: number; z: number },
    fingerInAnchor: { x: number; y: number; z: number },
    anchorWorldQ: THREE.Quaternion,
    basisToBoneQuat: THREE.Quaternion,
    out: THREE.Quaternion
  ): THREE.Quaternion => {
    _boneY.set(fingerInAnchor.x, fingerInAnchor.y, fingerInAnchor.z).normalize();
    _boneZ.set(palmInAnchor.x, palmInAnchor.y, palmInAnchor.z);
    const proj = _boneZ.dot(_boneY);
    _boneZ.addScaledVector(_boneY, -proj);
    if (_boneZ.lengthSq() < 1e-6) {
      _boneZ.set(0, 0, 1);
      _boneZ.addScaledVector(_boneY, -_boneZ.dot(_boneY));
    }
    _boneZ.normalize();
    _boneX.crossVectors(_boneY, _boneZ).normalize();
    _handMat.makeBasis(_boneX, _boneY, _boneZ);
    out.setFromRotationMatrix(_handMat);
    out.premultiply(anchorWorldQ);
    out.multiply(basisToBoneQuat);
    return out;
  };

  const solveTwoBoneArmFallback = (
    upperArm: THREE.Group,
    foreArm: THREE.Group,
    wrist: THREE.Group,
    upperLen: number,
    foreLen: number,
    wristTargetWorld: THREE.Vector3,
    poleDirWorld: THREE.Vector3,
    targetWristWorldQ: THREE.Quaternion
  ) => {
    upperArm.parent?.updateMatrixWorld(true);
    upperArm.getWorldPosition(_shoulderW);
    _tmpV1.subVectors(wristTargetWorld, _shoulderW);
    const rawDist = _tmpV1.length();
    if (!Number.isFinite(rawDist) || rawDist < 1e-4) return;
    const minDist = Math.abs(upperLen - foreLen) + 0.01;
    const maxDist = (upperLen + foreLen) * 0.992;
    const dist = THREE.MathUtils.clamp(rawDist, minDist, maxDist);
    _tmpV2.copy(_tmpV1).divideScalar(rawDist);
    const cosAngle = THREE.MathUtils.clamp(
      (upperLen * upperLen + dist * dist - foreLen * foreLen) / (2 * upperLen * dist),
      -1,
      1
    );
    const sinAngle = Math.sqrt(Math.max(0, 1 - cosAngle * cosAngle));
    _tmpV3.copy(poleDirWorld).addScaledVector(_tmpV2, -poleDirWorld.dot(_tmpV2));
    if (_tmpV3.lengthSq() < 1e-5) {
      _tmpV3.set(0, -1, 0).addScaledVector(_tmpV2, _tmpV2.y);
      if (_tmpV3.lengthSq() < 1e-5) _tmpV3.set(0, 0, 1);
    }
    _tmpV3.normalize();
    _elbowW
      .copy(_shoulderW)
      .addScaledVector(_tmpV2, upperLen * cosAngle)
      .addScaledVector(_tmpV3, upperLen * sinAngle);

    _boneDirW.subVectors(_elbowW, _shoulderW).normalize();
    _boneY.copy(_boneDirW).negate();
    _boneZ.copy(_tmpV3).addScaledVector(_boneY, -_tmpV3.dot(_boneY));
    if (_boneZ.lengthSq() < 1e-5) _boneZ.set(0, 0, 1);
    _boneZ.normalize();
    _boneX.crossVectors(_boneY, _boneZ).normalize();
    _boneZ.crossVectors(_boneX, _boneY).normalize();
    _armMat.makeBasis(_boneX, _boneY, _boneZ);
    _targetWorldQ.setFromRotationMatrix(_armMat);
    if (upperArm.parent) {
      upperArm.parent.getWorldQuaternion(_invParentWorldQ).invert();
      upperArm.quaternion.copy(_invParentWorldQ).multiply(_targetWorldQ);
    } else {
      upperArm.quaternion.copy(_targetWorldQ);
    }
    upperArm.updateMatrixWorld(true);

    _tmpV4.copy(_shoulderW).addScaledVector(_tmpV2, dist);
    _boneDirW.subVectors(_tmpV4, _elbowW);
    if (_boneDirW.lengthSq() < 1e-6) _boneDirW.copy(_downAxis);
    else _boneDirW.normalize();
    _boneY.copy(_boneDirW).negate();
    _boneZ.copy(_tmpV3).addScaledVector(_boneY, -_tmpV3.dot(_boneY));
    if (_boneZ.lengthSq() < 1e-5) _boneZ.set(0, 0, 1);
    _boneZ.normalize();
    _boneX.crossVectors(_boneY, _boneZ).normalize();
    _boneZ.crossVectors(_boneX, _boneY).normalize();
    _armMat.makeBasis(_boneX, _boneY, _boneZ);
    _targetWorldQ.setFromRotationMatrix(_armMat);
    foreArm.parent!.getWorldQuaternion(_invParentWorldQ).invert();
    foreArm.quaternion.copy(_invParentWorldQ).multiply(_targetWorldQ);
    foreArm.updateMatrixWorld(true);

    wrist.parent!.getWorldQuaternion(_invParentWorldQ).invert();
    wrist.quaternion.copy(_invParentWorldQ).multiply(targetWristWorldQ);
    wrist.updateMatrixWorld(true);
  };

  const updatePlaceholderPose = (
    state: SoldierAnimState,
    speed: number,
    elapsed: number,
    aimPitch: number
  ) => {
    const rig = placeholderRig;
    if (!rig) return;
    const isMoving =
      state === 'walk' ||
      state === 'run' ||
      state === 'crouch_walk' ||
      (state === 'reload' && speed >= SOLDIER_IDLE_VELOCITY_EPS && smoothedProneBlend < 0.5);
    const isRunning =
      state === 'run' ||
      (state === 'reload' && smoothedCrouchBlend <= 0.45 && speed > 3.5);
    const moveFactor = isMoving ? THREE.MathUtils.clamp(speed / (isRunning ? 5.8 : 3.2), 0.35, 1.15) : 0;
    const sprintSway = isRunning
      ? Math.sin(elapsed * SOLDIER_SPRINT_SWAY_FREQ) * SOLDIER_SPRINT_SWAY_AMP
      : 0;
    const breath = Math.sin(elapsed * 2.15) * 0.008;
    const crouchB = smoothedCrouchBlend;
    const proneB = smoothedProneBlend;
    const deadB = deathBlend;
    const jB = jumpBlend;

    rig.leftShoulder.quaternion.copy(_zeroQuat);
    rig.rightShoulder.quaternion.copy(_zeroQuat);

    const idleHipsY = rig.hipsRestY - crouchB * 0.31 + (isMoving ? Math.abs(Math.sin(stridePhase)) * (isRunning ? 0.055 : 0.028) * moveFactor : 0) + breath * (1 - proneB) + jB * 0.14;
    let hipsY = THREE.MathUtils.lerp(idleHipsY, 0.165, proneB);
    hipsY = THREE.MathUtils.lerp(hipsY, 0.145, deadB) + smoothedFootIkOffsetY * (1 - proneB) * (1 - deadB);
    rig.hips.position.set(0, Math.max(0.08, hipsY), 0);
    rig.hips.rotation.set(
      THREE.MathUtils.lerp(THREE.MathUtils.lerp(crouchB * 0.14 + (isRunning ? 0.14 : 0), -Math.PI * 0.47, proneB), Math.PI * 0.48, deadB),
      0,
      deadB * 0.18
    );

    rig.spine.rotation.set(0, 0, (smoothedLeanRad * 0.45 + sprintSway) * (1 - deadB));
    rig.spine2.rotation.set(
      THREE.MathUtils.lerp(crouchB * -0.15 + (isRunning ? -0.18 : 0) + aimPitch * 0.45 * smoothedCombatBlend + recoilOffset * 0.6, 0.34, proneB) * (1 - deadB),
      0,
      (smoothedLeanRad * 0.55 + sprintSway) * (1 - deadB)
    );
    rig.neck.rotation.set(THREE.MathUtils.lerp(aimPitch * 0.25, 0.35, proneB) * (1 - deadB), 0, 0);
    rig.head.rotation.set(THREE.MathUtils.lerp(aimPitch * 0.5, 0.58, proneB) * (1 - deadB), 0, smoothedAimBlend * SOLDIER_ADS_HEAD_TILT_RAD);

    const s = Math.sin(stridePhase);
    const c = Math.cos(stridePhase);
    const swingAmp = (isRunning ? 0.88 : 0.56) * moveFactor;
    const kneeAmp = (isRunning ? 1.12 : 0.68) * moveFactor;
    const lHipX = isMoving ? s * swingAmp : crouchB * 0.85;
    const rHipX = isMoving ? -s * swingAmp : crouchB * 0.72;
    const lKneeX = isMoving ? Math.max(0.06, -c * kneeAmp) : crouchB * 1.4;
    const rKneeX = isMoving ? Math.max(0.06, c * kneeAmp) : crouchB * 1.32;
    rig.leftUpLeg.rotation.set(THREE.MathUtils.lerp(lHipX, 0.04, proneB), 0, 0);
    rig.leftLeg.rotation.set(THREE.MathUtils.lerp(lKneeX, 0.08, proneB), 0, 0);
    rig.leftFoot.rotation.set(-(lHipX + lKneeX) * 0.7 * (1 - proneB), 0, 0);
    rig.rightUpLeg.rotation.set(THREE.MathUtils.lerp(rHipX, -0.02, proneB), 0, 0);
    rig.rightLeg.rotation.set(THREE.MathUtils.lerp(rKneeX, 0.06, proneB), 0, 0);
    rig.rightFoot.rotation.set(-(rHipX + rKneeX) * 0.7 * (1 - proneB), 0, 0);
    rig.root.updateMatrixWorld(true);
  };

  const update = (input: SoldierAnimInput) => {
    if (disposed) return;
    const rawDt = Number.isFinite(input.delta) ? input.delta : 0;
    const dt = THREE.MathUtils.clamp(rawDt, 0, 0.05);
    const elapsed = Number.isFinite(input.elapsed) ? input.elapsed : lastElapsed + dt;
    lastElapsed = elapsed;

    const clampedPitch = THREE.MathUtils.clamp(
      Number.isFinite(input.aimPitch) ? input.aimPitch : 0,
      -SOLDIER_PITCH_CLAMP_RAD,
      SOLDIER_PITCH_CLAMP_RAD
    );
    lastAimPitch = clampedPitch;

    const rawVel = Math.hypot(input.forwardVel || 0, input.rightVel || 0);
    const speed = rawVel < SOLDIER_IDLE_VELOCITY_EPS ? 0 : rawVel;

    const nextState = determineAnimState(
      {
        ...input,
        forwardVel: speed === 0 ? 0 : input.forwardVel,
        rightVel: speed === 0 ? 0 : input.rightVel,
      },
      currentAnimState
    );
    currentAnimState = nextState;

    const adsAlpha = 1 - Math.exp(-SOLDIER_ADS_ALPHA_DAMP_K * dt);
    const poseAlpha = 1 - Math.exp(-SOLDIER_ADS_EXP_DAMP_K * dt);
    smoothedAimBlend += ((input.aimBlend || 0) - smoothedAimBlend) * adsAlpha;
    smoothedCombatBlend += ((input.combatBlend || 0) - smoothedCombatBlend) * poseAlpha;
    smoothedCrouchBlend += ((input.crouchBlend || 0) - smoothedCrouchBlend) * poseAlpha;
    smoothedProneBlend += (THREE.MathUtils.clamp(input.proneBlend || 0, 0, 1) - smoothedProneBlend) * poseAlpha;
    smoothedLeanRad += ((input.leanRad || 0) - smoothedLeanRad) * poseAlpha;
    jumpBlend += ((input.isJumping || !input.isGrounded ? 1 : 0) - jumpBlend) * poseAlpha;
    deathBlend += ((input.isDead ? 1 : 0) - deathBlend) * (1 - Math.exp(-8.5 * dt));
    reloadVisualBlend += ((input.reloadProgress !== null ? 1 : 0) - reloadVisualBlend) * poseAlpha;

    const targetPullback =
      input.wallPullbackDistance !== null &&
      input.wallPullbackDistance !== undefined &&
      input.wallPullbackDistance < WEAPON_WALL_PROBE_LEN_M
        ? THREE.MathUtils.clamp(
            (WEAPON_WALL_PROBE_LEN_M - input.wallPullbackDistance) * 0.24,
            0,
            0.2
          )
        : 0;
    smoothedWallPullback += (targetPullback - smoothedWallPullback) * poseAlpha;

    if (dt > 0) {
      const springForce = -180 * recoilOffset - 24 * recoilVel;
      recoilVel += springForce * dt;
      recoilOffset = THREE.MathUtils.clamp(recoilOffset + recoilVel * dt, -0.02, 0.14);
      stepRecoilSpring(recoilSpring, dt);
    }

    if (muzzleFlashTimer > 0) {
      muzzleFlashTimer = Math.max(0, muzzleFlashTimer - dt);
      if (muzzleFlashTimer <= 0) {
        if (muzzleFlashGroup) muzzleFlashGroup.visible = false;
      }
    }

    const isCrouchMoving = input.crouchBlend > 0.45;
    const isRunMoving = !isCrouchMoving && (Boolean(input.isSprinting) || speed > 4.25);
    if (
      (nextState === 'walk' ||
        nextState === 'run' ||
        nextState === 'crouch_walk' ||
        nextState === 'reload') &&
      speed >= SOLDIER_IDLE_VELOCITY_EPS &&
      input.isGrounded &&
      (input.proneBlend || 0) < 0.5 &&
      !input.isDead
    ) {
      const freq = isRunMoving ? 8.8 : isCrouchMoving ? 5.6 : 6.7;
      stridePhase +=
        dt * freq * THREE.MathUtils.clamp(speed / (isRunMoving ? 5.85 : isCrouchMoving ? 2.25 : 3.85), 0.5, 1.25);
    }

    if (dt > 0 && fireAnimTimer > 0) {
      fireAnimTimer = Math.max(0, fireAnimTimer - dt);
    }

    // Drive native gltf.animations via THREE.AnimationMixer when present;
    // otherwise animate real internal skeleton.bones procedurally with zero container rotation/translation
    // and arms/hands/FN SCAR locked rigidly together.
    if (glbReady && glbMixer && glbScene) {
      if (Object.keys(glbActions).length > 0) {
        const desiredIntent = resolveDesiredClipIntent(input, speed);
        transitionNativeClip(desiredIntent);
        const act = glbActions[activeClipIntent];
        if (act) {
          act.timeScale =
            desiredIntent === 'run'
              ? THREE.MathUtils.clamp(speed / 5.5, 0.85, 1.25)
              : desiredIntent === 'walk'
                ? THREE.MathUtils.clamp(speed / 2.2, 0.75, 1.35)
                : 1.0;
        }
        if (dt > 0) {
          glbMixer.update(dt);
        }
      } else if (glbProceduralAnim) {
        lastGlbAnimInput = input;
        applyGlbProceduralPose(
          dt,
          speed,
          Boolean(input.isSprinting),
          Boolean(input.isGrounded),
          Boolean(input.isDead),
          input.forwardVel || 0,
          input.rightVel || 0,
          elapsed,
          input.aimWorldTarget ?? null,
          input.isAiming,
          input.reloadProgress ?? null,
          input.reloadDurationSec,
          input.floorY,
          true,
          input.yawRate || 0,
          Boolean(input.isJumping)
        );
      }
      syncWeaponVisibilityState();
      glbScene.updateMatrixWorld(true);
      return;
    }

    updatePlaceholderPose(nextState, speed, elapsed, clampedPitch);
  };

  const solveArmsIK = (
    _rightGripTarget: THREE.Object3D,
    _leftGripTarget: THREE.Object3D,
    _leftGripMode: 'vertical' | 'underbarrel' = 'underbarrel',
    weaponId: WeaponId = lastWeaponId,
    _aimWorldTarget: THREE.Vector3 | null = null,
    _muzzlePointObj: THREE.Object3D | null = null,
    _reloadPose: WeaponReloadPose | null = null
  ) => {
    if (disposed) return;

    const weaponChanged = weaponId !== lastWeaponId;
    if (weaponChanged) {
      lastWeaponId = weaponId;
      applyActiveWeaponSocketTuning();
      syncGripAlignPosition(weaponId);
    }

    // When low_poly_soldiers_rigged_free.glb is active, immediately re-solve on weapon switch
    // (especially when switching into/out of Javelin) so mount & hands lock on frame 0.
    if (glbReady) {
      if (weaponChanged) {
        if (glbProceduralAnim) {
          const prev = lastGlbAnimInput;
          const prevSpeed = prev ? Math.hypot(prev.forwardVel || 0, prev.rightVel || 0) : 0;
          applyGlbProceduralPose(
            0,
            prevSpeed < SOLDIER_IDLE_VELOCITY_EPS ? 0 : prevSpeed,
            Boolean(prev?.isSprinting),
            prev ? Boolean(prev.isGrounded) : true,
            Boolean(prev?.isDead),
            prev?.forwardVel || 0,
            prev?.rightVel || 0,
            lastElapsed,
            _aimWorldTarget ?? prev?.aimWorldTarget ?? null,
            prev?.isAiming,
            prev?.reloadProgress ?? null,
            prev?.reloadDurationSec,
            prev?.floorY,
            true
          );
        }
        syncWeaponVisibilityState();
        glbScene?.updateMatrixWorld(true);
      }
      void smoothedWallPullback;
      void reloadVisualBlend;
      return;
    }

    // Placeholder fallback only while GLB downloads for the very first time
    const rig = placeholderRig;
    if (!rig || deathBlend > 0.35) return;

    const exact = PER_WEAPON_GRIP_TABLE[weaponId] ?? PER_WEAPON_GRIP_TABLE.m1garand;
    const isBazooka = weaponId === 'bazooka' || weaponId === 'at4';
    const isJokr = weaponId === 'jokr';
    const isLauncher = isBazooka || isJokr;

    rig.weaponAnchor.position.set(
      exact.weaponPos.x + exact.adsOffset.x * smoothedAimBlend,
      exact.weaponPos.y + exact.adsOffset.y * smoothedAimBlend,
      exact.weaponPos.z + exact.adsOffset.z * smoothedAimBlend + smoothedWallPullback + recoilOffset * 0.45
    );
    _tmpEuler.set(lastAimPitch * 0.5, 0, 0);
    rig.weaponAnchor.quaternion.setFromEuler(_tmpEuler);
    rig.weaponAnchor.updateMatrixWorld(true);
    rig.weaponAnchor.getWorldQuaternion(_anchorWorldQ);
    rig.weaponAnchor.getWorldPosition(_anchorWorldPos);

    const rightPose = isLauncher
      ? ANATOMICAL_HAND_POSES.rightLauncher
      : ANATOMICAL_HAND_POSES.rightStandard;
    const leftPose =
      ANATOMICAL_HAND_POSES.left[exact.leftGripShape] ??
      ANATOMICAL_HAND_POSES.left.underbarrel;
    const poles = isBazooka
      ? ANATOMICAL_HAND_POSES.elbowPoles.bazooka
      : isJokr
      ? ANATOMICAL_HAND_POSES.elbowPoles.jokr
      : ANATOMICAL_HAND_POSES.elbowPoles.rifle;

    _gripTargetW
      .set(exact.rightGrip.x, exact.rightGrip.y, exact.rightGrip.z)
      .applyQuaternion(_anchorWorldQ)
      .add(_anchorWorldPos);
    computeHandWorldQuat(rightPose.palm, rightPose.finger, _anchorWorldQ, rightHandBasisToBoneQuat, _targetWorldQ);
    _tmpV1.copy(rightGripLocalOnWrist).applyQuaternion(_targetWorldQ);
    _wristTargetW.subVectors(_gripTargetW, _tmpV1);
    _poleW.set(poles.right.x, poles.right.y, poles.right.z).normalize().applyQuaternion(_anchorWorldQ);
    solveTwoBoneArmFallback(rig.rightArm, rig.rightForeArm, rig.rightHand.wrist, rig.upperArmLenM, rig.foreArmLenM, _wristTargetW, _poleW, _targetWorldQ);

    _gripTargetW
      .set(exact.leftGrip.x, exact.leftGrip.y, exact.leftGrip.z)
      .applyQuaternion(_anchorWorldQ)
      .add(_anchorWorldPos);
    computeHandWorldQuat(leftPose.palm, leftPose.finger, _anchorWorldQ, leftHandBasisToBoneQuat, _targetWorldQ);
    _tmpV1.copy(leftGripLocalOnWrist).applyQuaternion(_targetWorldQ);
    _wristTargetW.subVectors(_gripTargetW, _tmpV1);
    _poleW.set(poles.left.x, poles.left.y, poles.left.z).normalize().applyQuaternion(_anchorWorldQ);
    solveTwoBoneArmFallback(rig.leftArm, rig.leftForeArm, rig.leftHand.wrist, rig.upperArmLenM, rig.foreArmLenM, _wristTargetW, _poleW, _targetWorldQ);

    const isAt4 = weaponId === 'at4';
    rig.rightHand.setCurl(isBazooka ? RPG7_FINGER_CURL_RAD : 1.0, isAt4 ? 1.38 : 0.85);
    rig.leftHand.setCurl(isBazooka ? RPG7_FINGER_CURL_RAD : 0.94, isAt4 ? 1.32 : 0.72);
    void PROCEDURAL_PALM_CENTER_DIST_M;
  };

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    if (unsubReady) {
      unsubReady();
      unsubReady = null;
    }
    if (unsubHostedWeaponsReady) {
      unsubHostedWeaponsReady();
      unsubHostedWeaponsReady = null;
    }
    if (attachedWeapon) {
      detachFromAllWeaponMounts(attachedWeapon);
    }
    attachedWeapon = null;
    weaponGripOffsets.clear();
    if (sciFiTool) {
      sciFiTool.dispose();
      sciFiTool = null;
    }
    if (handGripSocketRig) {
      handGripSocketRig.dispose();
      handGripSocketRig = null;
    }
    glbJokrMount.parent?.remove(glbJokrMount);
    glbAt4Mount.parent?.remove(glbAt4Mount);
    glbBazookaMount.parent?.remove(glbBazookaMount);
    glbScarMount.parent?.remove(glbScarMount);
    if (glbMixer && glbScene) {
      glbMixer.stopAllAction();
      glbMixer.uncacheRoot(glbScene);
      glbMixer = null;
    }
    if (muzzleFlashGroup) {
      muzzleFlashGroup.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.isMesh) {
          mesh.geometry?.dispose();
          if (Array.isArray(mesh.material)) {
            mesh.material.forEach((m) => m.dispose());
          } else {
            mesh.material?.dispose();
          }
        }
      });
      muzzleFlashGroup.parent?.remove(muzzleFlashGroup);
      muzzleFlashGroup = null;
    }
    glbMuzzleSocket = null;
    glbProceduralAnim?.dispose?.();
    glbProceduralAnim = null;
    if (glbScene) {
      glbScene.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh) return;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) {
          if (m && m.userData?.__soldierClonedMat) {
            m.dispose();
          }
        }
      });
      root.remove(glbScene);
      glbScene = null;
    }
    if (placeholderRig) {
      root.remove(placeholderRig.root);
      placeholderRig.dispose();
      placeholderRig = null;
    }
  };

  return {
    root,
    update,
    attachWeapon,
    attachExternalWeaponToRightHand,
    setSciFiTargetingToolEquipped,
    getSciFiTargetingTool,
    getHandGripSocket,
    getHandGripSocketTuning,
    getHandGripSocketTuningKey,
    getHandGripSocketTuningMap,
    setHandGripSocketTuning,
    setHandGripSocketTuningMap,
    recalibrateHandGripSocket,
    updateWeaponGripOffset,
    setWeaponVisible,
    isGlbReady: () => glbReady,
    getAnimState: () => currentAnimState,
    triggerRecoil,
    triggerMuzzleFlash,
    getMuzzleSocket,
    getMuzzleWorldPosition,
    getStridePhase: () => stridePhase,
    setFirstPersonAdsHide,
    setUniformColor,
    setEquipment,
    solveArmsIK,
    dispose,
  };
}
