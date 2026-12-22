import * as THREE from 'three';
import { WeaponId } from '../types/controls';

export type WeaponGripProgramKey = WeaponId | 'scifi_tool';

export type WeaponMountChannel =
  | 'right_hand_socket'
  | 'shoulder_jokr'
  | 'shoulder_at4'
  | 'shoulder_bazooka';

export type WeaponLeftGripShape =
  | 'underbarrel'
  | 'underbarrel_wide'
  | 'vertical'
  | 'launcher_left_inward'
  | 'rpg_rear_grip'
  | 'pistol_cup';

export type WeaponRightPoseKey =
  | 'rightStandard'
  | 'rightLauncher'
  | 'rightPistol';

export type WeaponLeftPoseKey =
  | 'underbarrel'
  | 'underbarrel_wide'
  | 'vertical'
  | 'launcher_left_inward'
  | 'rpg_rear_grip'
  | 'pistol_cup'
  | 'jokr_left_vertical';

export type WeaponRightFingerPresetKey =
  | 'rightRifle'
  | 'rightPistol'
  | 'rightLauncher';

export type WeaponLeftFingerPresetKey =
  | 'leftUnderbarrel'
  | 'leftUnderbarrelWide'
  | 'leftVertical'
  | 'leftPistolCup';

export interface GripVec3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface WeaponThumbWrapSpec {
  readonly mcp: GripVec3;
  readonly tip: GripVec3;
}

export interface WeaponShoulderMountSpec {
  /** Shoulder mount origin in chest space (+X right, +Y up, -Z forward). */
  readonly origin: GripVec3;
  /** Offset from mount origin to launcher tube bore centerline for ADS targeting. */
  readonly tubeCenterOffset: GripVec3;
  /** Sway multiplier during walk/sprint. */
  readonly swayFactor: number;
  /** Pitch multiplier following aimPitch when not aiming directly at world target. */
  readonly pitchScale: number;
  /** Recoil pushback multiplier along mount +Z. */
  readonly recoilZScale: number;
  /** Recoil pitch kick multiplier. */
  readonly recoilPitchScale: number;
  /** Horizontal yaw clamp (radians) during ADS aiming. */
  readonly maxAdsYawRad: number;
  /** Align both thumbs upward (+Y) in the launcher frame. */
  readonly thumbsUpInMount: boolean;
}

/**
 * Self-contained, immutable grip program dedicated to a single weapon.
 * No two weapons share mutable references or implicit fallback overrides.
 */
export interface WeaponGripProgram {
  readonly key: WeaponGripProgramKey;
  readonly weaponClass:
    | 'ar'
    | 'dmr'
    | 'smg'
    | 'lmg'
    | 'sniper'
    | 'shotgun'
    | 'pistol'
    | 'launcher';
  readonly lengthMeters: number;
  /** Dedicated mount channel isolating shoulder launchers and hand-socket firearms. */
  readonly mountChannel: WeaponMountChannel;
  /** Only populated for shoulder-mounted launchers (jokr, at4, bazooka). */
  readonly shoulderMount: WeaponShoulderMountSpec | null;
  /** True when the weapon's own local origin (0,0,0) IS its right-hand pistol grip pivot. */
  readonly exactOriginPivot: boolean;
  /** Exact wrist-to-palm seating offset in weaponMount space (+X right, +Y up, -Z forward). */
  readonly palmSeat: GripVec3;
  /** Optional explicit left-wrist anchor in weapon-local coordinates. */
  readonly overrideLeftWristInWeapon: GripVec3 | null;
  /** Weapon-specific default right-hand grip offset used when caller omits one. */
  readonly defaultRightGrip: GripVec3;
  /** Weapon-specific default left-hand grip offset used when caller omits one. */
  readonly defaultLeftGrip: GripVec3;
  /** Forward low-ready carry blend [0..1] during non-ADS stance. */
  readonly idleReadyBlend: number;
  /** Low-ready carry pitch/yaw in radians relative to -Z forward. */
  readonly lowReadyAngle: { readonly pitchRad: number; readonly yawRad: number };
  /** Buttstock/shoulder pocket offset in meters. */
  readonly buttOffset: GripVec3;
  /** Right elbow pole vector in chest space (+X right, +Y up, -Z forward). */
  readonly elbowPoleR: GripVec3;
  /** Left elbow pole vector in chest space (+X right, +Y up, -Z forward). */
  readonly elbowPoleL: GripVec3;
  /** Right palm anatomical target preset. */
  readonly rightPoseKey: WeaponRightPoseKey;
  /** Left palm anatomical target preset. */
  readonly leftPoseKey: WeaponLeftPoseKey;
  /** Left-hand anatomical grip geometry mode. */
  readonly leftGripShape: WeaponLeftGripShape;
  /** Right-hand articulated finger curl preset. */
  readonly rightFingerPresetKey: WeaponRightFingerPresetKey;
  /** Left-hand articulated finger curl preset. */
  readonly leftFingerPresetKey: WeaponLeftFingerPresetKey;
  /**
   * Optional explicit right-thumb wrap vectors in weapon-aligned frame.
   * Only weapons that explicitly specify this apply custom thumb alignment,
   * preventing AK-47 thumb tuning from bleeding onto other weapons.
   */
  readonly rightThumbWrap: WeaponThumbWrapSpec | null;
  /**
   * Optional explicit left-thumb wrap vectors in weapon-aligned frame.
   * Only weapons that explicitly specify this apply custom thumb alignment.
   */
  readonly leftThumbWrap: WeaponThumbWrapSpec | null;
  /** Explicit weapon-type flags replacing ad-hoc cross-weapon checks. */
  readonly isLauncher: boolean;
  readonly isPistol: boolean;
  readonly allowReload: boolean;
  readonly useDirectShoulderMount: boolean;
}

export interface ComputedWeaponGripOffsets {
  palmSeat: THREE.Vector3;
  weaponPosInSocket: THREE.Vector3;
  ikRightGripLocal: THREE.Vector3;
  ikLeftGripLocal: THREE.Vector3;
}

function freezeVec(x: number, y: number, z: number): GripVec3 {
  return Object.freeze({ x, y, z });
}

function freezeProgram(program: WeaponGripProgram): WeaponGripProgram {
  return Object.freeze({
    ...program,
    palmSeat: freezeVec(program.palmSeat.x, program.palmSeat.y, program.palmSeat.z),
    overrideLeftWristInWeapon: program.overrideLeftWristInWeapon
      ? freezeVec(
          program.overrideLeftWristInWeapon.x,
          program.overrideLeftWristInWeapon.y,
          program.overrideLeftWristInWeapon.z
        )
      : null,
    defaultRightGrip: freezeVec(
      program.defaultRightGrip.x,
      program.defaultRightGrip.y,
      program.defaultRightGrip.z
    ),
    defaultLeftGrip: freezeVec(
      program.defaultLeftGrip.x,
      program.defaultLeftGrip.y,
      program.defaultLeftGrip.z
    ),
    lowReadyAngle: Object.freeze({
      pitchRad: program.lowReadyAngle.pitchRad,
      yawRad: program.lowReadyAngle.yawRad,
    }),
    buttOffset: freezeVec(
      program.buttOffset.x,
      program.buttOffset.y,
      program.buttOffset.z
    ),
    elbowPoleR: freezeVec(
      program.elbowPoleR.x,
      program.elbowPoleR.y,
      program.elbowPoleR.z
    ),
    elbowPoleL: freezeVec(
      program.elbowPoleL.x,
      program.elbowPoleL.y,
      program.elbowPoleL.z
    ),
    shoulderMount: program.shoulderMount
      ? Object.freeze({
          ...program.shoulderMount,
          origin: freezeVec(
            program.shoulderMount.origin.x,
            program.shoulderMount.origin.y,
            program.shoulderMount.origin.z
          ),
          tubeCenterOffset: freezeVec(
            program.shoulderMount.tubeCenterOffset.x,
            program.shoulderMount.tubeCenterOffset.y,
            program.shoulderMount.tubeCenterOffset.z
          ),
        })
      : null,
    rightThumbWrap: program.rightThumbWrap
      ? Object.freeze({
          mcp: freezeVec(
            program.rightThumbWrap.mcp.x,
            program.rightThumbWrap.mcp.y,
            program.rightThumbWrap.mcp.z
          ),
          tip: freezeVec(
            program.rightThumbWrap.tip.x,
            program.rightThumbWrap.tip.y,
            program.rightThumbWrap.tip.z
          ),
        })
      : null,
    leftThumbWrap: program.leftThumbWrap
      ? Object.freeze({
          mcp: freezeVec(
            program.leftThumbWrap.mcp.x,
            program.leftThumbWrap.mcp.y,
            program.leftThumbWrap.mcp.z
          ),
          tip: freezeVec(
            program.leftThumbWrap.tip.x,
            program.leftThumbWrap.tip.y,
            program.leftThumbWrap.tip.z
          ),
        })
      : null,
  });
}

/**
 * Authoritative isolated per-weapon grip program table.
 * Every single weapon owns its own independent mount, palm seat, IK poles,
 * hand orientation, finger curl preset, and optional thumb wrap vectors.
 */
export const WEAPON_GRIP_PROGRAMS: Readonly<
  Record<WeaponGripProgramKey, WeaponGripProgram>
> = Object.freeze({
  // =========================================================================
  // PRIMARY CATALOG WEAPON 1: AK-47 (Rev 1.5 Panel B standing shouldered grip)
  // =========================================================================
  ak47: freezeProgram({
    key: 'ak47',
    weaponClass: 'ar',
    lengthMeters: 0.88,
    mountChannel: 'right_hand_socket',
    shoulderMount: null,
    exactOriginPivot: true,
    palmSeat: { x: -0.014, y: 0.016, z: -0.056 },
    overrideLeftWristInWeapon: { x: -0.046, y: 0.042, z: -0.195 },
    defaultRightGrip: { x: 0, y: 0, z: 0 },
    defaultLeftGrip: { x: -0.012, y: 0.052, z: -0.255 },
    idleReadyBlend: 0.96,
    lowReadyAngle: { pitchRad: -0.15, yawRad: 0.0 },
    buttOffset: { x: 0.072, y: -0.016, z: -0.130 },
    elbowPoleR: { x: 0.54, y: -0.82, z: 0.22 },
    elbowPoleL: { x: -0.46, y: -0.86, z: -0.12 },
    rightPoseKey: 'rightStandard',
    leftPoseKey: 'underbarrel',
    leftGripShape: 'underbarrel',
    rightFingerPresetKey: 'rightRifle',
    leftFingerPresetKey: 'leftUnderbarrel',
    rightThumbWrap: {
      mcp: { x: -0.56, y: 0.06, z: -0.82 },
      tip: { x: -0.86, y: -0.22, z: -0.46 },
    },
    leftThumbWrap: {
      mcp: { x: 0.36, y: 0.16, z: -0.92 },
      tip: { x: 0.68, y: 0.04, z: -0.73 },
    },
    isLauncher: false,
    isPistol: false,
    allowReload: true,
    useDirectShoulderMount: false,
  }),

  // =========================================================================
  // PRIMARY CATALOG WEAPON 2: FGM-148 Javelin / JOKR (dedicated shoulder cradle)
  // =========================================================================
  jokr: freezeProgram({
    key: 'jokr',
    weaponClass: 'launcher',
    lengthMeters: 1.2,
    mountChannel: 'shoulder_jokr',
    shoulderMount: {
      origin: { x: 0.205, y: 0.225, z: -0.225 },
      tubeCenterOffset: { x: 0, y: 0.056, z: 0 },
      swayFactor: 0.65,
      pitchScale: 0.85,
      recoilZScale: 0.85,
      recoilPitchScale: 0.65,
      maxAdsYawRad: 0.45,
      thumbsUpInMount: true,
    },
    exactOriginPivot: false,
    palmSeat: { x: 0, y: 0, z: 0 },
    overrideLeftWristInWeapon: null,
    defaultRightGrip: { x: 0.032, y: -0.088, z: -0.055 },
    defaultLeftGrip: { x: -0.228, y: -0.088, z: -0.055 },
    idleReadyBlend: 0,
    lowReadyAngle: { pitchRad: 0, yawRad: 0 },
    buttOffset: { x: 0, y: 0, z: 0 },
    elbowPoleR: { x: 0.64, y: -0.74, z: 0.20 },
    elbowPoleL: { x: -0.64, y: -0.74, z: 0.20 },
    rightPoseKey: 'rightLauncher',
    leftPoseKey: 'jokr_left_vertical',
    leftGripShape: 'vertical',
    rightFingerPresetKey: 'rightLauncher',
    leftFingerPresetKey: 'leftVertical',
    rightThumbWrap: null,
    leftThumbWrap: null,
    isLauncher: true,
    isPistol: false,
    allowReload: true,
    useDirectShoulderMount: true,
  }),

  // =========================================================================
  // PRIMARY CATALOG WEAPON 3: M136 AT4 (dedicated inline tube shoulder mount)
  // =========================================================================
  at4: freezeProgram({
    key: 'at4',
    weaponClass: 'launcher',
    lengthMeters: 1.02,
    mountChannel: 'shoulder_at4',
    shoulderMount: {
      origin: { x: 0.150, y: 0.242, z: -0.220 },
      tubeCenterOffset: { x: 0, y: 0.048, z: 0 },
      swayFactor: 0.58,
      pitchScale: 0.88,
      recoilZScale: 0.72,
      recoilPitchScale: 0.58,
      maxAdsYawRad: 0.42,
      thumbsUpInMount: false,
    },
    exactOriginPivot: false,
    palmSeat: { x: 0, y: 0, z: 0 },
    overrideLeftWristInWeapon: null,
    defaultRightGrip: { x: -0.020, y: -0.042, z: 0.065 },
    defaultLeftGrip: { x: -0.020, y: -0.038, z: -0.155 },
    idleReadyBlend: 0,
    lowReadyAngle: { pitchRad: 0, yawRad: 0 },
    buttOffset: { x: 0, y: 0, z: 0 },
    elbowPoleR: { x: 0.56, y: -0.80, z: 0.18 },
    elbowPoleL: { x: -0.46, y: -0.84, z: 0.20 },
    rightPoseKey: 'rightLauncher',
    leftPoseKey: 'vertical',
    leftGripShape: 'vertical',
    rightFingerPresetKey: 'rightLauncher',
    leftFingerPresetKey: 'leftVertical',
    rightThumbWrap: null,
    leftThumbWrap: null,
    isLauncher: true,
    isPistol: false,
    allowReload: true,
    useDirectShoulderMount: true,
  }),

  // =========================================================================
  // LAUNCHER: RPG-7 / Bazooka (dedicated rear-pistol + forward-grip mount)
  // =========================================================================
  bazooka: freezeProgram({
    key: 'bazooka',
    weaponClass: 'launcher',
    lengthMeters: 1.35,
    mountChannel: 'shoulder_bazooka',
    shoulderMount: {
      origin: { x: 0.185, y: 0.21, z: -0.155 },
      tubeCenterOffset: { x: 0, y: 0.046, z: 0 },
      swayFactor: 0.62,
      pitchScale: 0.85,
      recoilZScale: 0.8,
      recoilPitchScale: 0.62,
      maxAdsYawRad: 0.42,
      thumbsUpInMount: true,
    },
    exactOriginPivot: false,
    palmSeat: { x: 0, y: 0, z: 0 },
    overrideLeftWristInWeapon: null,
    defaultRightGrip: { x: 0, y: -0.048, z: 0.055 },
    defaultLeftGrip: { x: 0, y: -0.048, z: -0.175 },
    idleReadyBlend: 0,
    lowReadyAngle: { pitchRad: 0, yawRad: 0 },
    buttOffset: { x: 0, y: 0, z: 0 },
    elbowPoleR: { x: 0.58, y: -0.78, z: 0.20 },
    elbowPoleL: { x: -0.48, y: -0.82, z: 0.22 },
    rightPoseKey: 'rightLauncher',
    leftPoseKey: 'rpg_rear_grip',
    leftGripShape: 'rpg_rear_grip',
    rightFingerPresetKey: 'rightLauncher',
    leftFingerPresetKey: 'leftVertical',
    rightThumbWrap: null,
    leftThumbWrap: null,
    isLauncher: true,
    isPistol: false,
    allowReload: true,
    useDirectShoulderMount: true,
  }),

  // =========================================================================
  // M4A1 Carbine (`m1garand` slot)
  // =========================================================================
  m1garand: freezeProgram({
    key: 'm1garand',
    weaponClass: 'ar',
    lengthMeters: 0.84,
    mountChannel: 'right_hand_socket',
    shoulderMount: null,
    exactOriginPivot: true,
    palmSeat: { x: -0.012, y: -0.002, z: -0.056 },
    overrideLeftWristInWeapon: { x: -0.058, y: 0.048, z: -0.205 },
    defaultRightGrip: { x: 0, y: 0, z: 0 },
    defaultLeftGrip: { x: 0, y: 0.045, z: -0.24 },
    idleReadyBlend: 0.96,
    lowReadyAngle: { pitchRad: -0.30, yawRad: 0.34 },
    buttOffset: { x: 0.002, y: -0.068, z: -0.022 },
    elbowPoleR: { x: 0.62, y: -0.76, z: 0.16 },
    elbowPoleL: { x: -0.42, y: -0.88, z: 0.06 },
    rightPoseKey: 'rightStandard',
    leftPoseKey: 'underbarrel',
    leftGripShape: 'underbarrel',
    rightFingerPresetKey: 'rightRifle',
    leftFingerPresetKey: 'leftUnderbarrel',
    rightThumbWrap: null,
    leftThumbWrap: null,
    isLauncher: false,
    isPistol: false,
    allowReload: true,
    useDirectShoulderMount: false,
  }),

  // =========================================================================
  // Assault Rifles & DMR
  // =========================================================================
  scarl: freezeProgram({
    key: 'scarl',
    weaponClass: 'ar',
    lengthMeters: 0.85,
    mountChannel: 'right_hand_socket',
    shoulderMount: null,
    exactOriginPivot: false,
    palmSeat: { x: 0, y: 0, z: -0.074 },
    overrideLeftWristInWeapon: null,
    defaultRightGrip: { x: 0, y: -0.056, z: 0.088 },
    defaultLeftGrip: { x: 0, y: -0.014, z: -0.205 },
    idleReadyBlend: 0.92,
    lowReadyAngle: { pitchRad: -0.28, yawRad: 0.30 },
    buttOffset: { x: 0.002, y: -0.062, z: -0.020 },
    elbowPoleR: { x: 0.62, y: -0.76, z: 0.16 },
    elbowPoleL: { x: -0.42, y: -0.88, z: 0.06 },
    rightPoseKey: 'rightStandard',
    leftPoseKey: 'underbarrel',
    leftGripShape: 'underbarrel',
    rightFingerPresetKey: 'rightRifle',
    leftFingerPresetKey: 'leftUnderbarrel',
    rightThumbWrap: null,
    leftThumbWrap: null,
    isLauncher: false,
    isPistol: false,
    allowReload: true,
    useDirectShoulderMount: false,
  }),

  an94: freezeProgram({
    key: 'an94',
    weaponClass: 'ar',
    lengthMeters: 0.94,
    mountChannel: 'right_hand_socket',
    shoulderMount: null,
    exactOriginPivot: false,
    palmSeat: { x: 0, y: 0, z: -0.074 },
    overrideLeftWristInWeapon: null,
    defaultRightGrip: { x: 0, y: -0.056, z: 0.088 },
    defaultLeftGrip: { x: 0, y: -0.014, z: -0.205 },
    idleReadyBlend: 0.92,
    lowReadyAngle: { pitchRad: -0.28, yawRad: 0.30 },
    buttOffset: { x: 0.002, y: -0.062, z: -0.020 },
    elbowPoleR: { x: 0.62, y: -0.76, z: 0.16 },
    elbowPoleL: { x: -0.42, y: -0.88, z: 0.06 },
    rightPoseKey: 'rightStandard',
    leftPoseKey: 'underbarrel',
    leftGripShape: 'underbarrel',
    rightFingerPresetKey: 'rightRifle',
    leftFingerPresetKey: 'leftUnderbarrel',
    rightThumbWrap: null,
    leftThumbWrap: null,
    isLauncher: false,
    isPistol: false,
    allowReload: true,
    useDirectShoulderMount: false,
  }),

  g36: freezeProgram({
    key: 'g36',
    weaponClass: 'ar',
    lengthMeters: 0.72,
    mountChannel: 'right_hand_socket',
    shoulderMount: null,
    exactOriginPivot: false,
    palmSeat: { x: 0, y: 0, z: -0.074 },
    overrideLeftWristInWeapon: null,
    defaultRightGrip: { x: 0, y: -0.056, z: 0.088 },
    defaultLeftGrip: { x: 0, y: -0.014, z: -0.205 },
    idleReadyBlend: 0.92,
    lowReadyAngle: { pitchRad: -0.28, yawRad: 0.30 },
    buttOffset: { x: 0.002, y: -0.062, z: -0.020 },
    elbowPoleR: { x: 0.62, y: -0.76, z: 0.16 },
    elbowPoleL: { x: -0.42, y: -0.88, z: 0.06 },
    rightPoseKey: 'rightStandard',
    leftPoseKey: 'underbarrel',
    leftGripShape: 'underbarrel',
    rightFingerPresetKey: 'rightRifle',
    leftFingerPresetKey: 'leftUnderbarrel',
    rightThumbWrap: null,
    leftThumbWrap: null,
    isLauncher: false,
    isPistol: false,
    allowReload: true,
    useDirectShoulderMount: false,
  }),

  groza: freezeProgram({
    key: 'groza',
    weaponClass: 'ar',
    lengthMeters: 0.72,
    mountChannel: 'right_hand_socket',
    shoulderMount: null,
    exactOriginPivot: false,
    palmSeat: { x: 0, y: 0, z: -0.074 },
    overrideLeftWristInWeapon: null,
    defaultRightGrip: { x: 0, y: -0.056, z: 0.088 },
    defaultLeftGrip: { x: 0, y: -0.042, z: -0.155 },
    idleReadyBlend: 0.92,
    lowReadyAngle: { pitchRad: -0.28, yawRad: 0.30 },
    buttOffset: { x: -0.002, y: -0.056, z: -0.036 },
    elbowPoleR: { x: 0.62, y: -0.76, z: 0.16 },
    elbowPoleL: { x: -0.50, y: -0.82, z: 0.12 },
    rightPoseKey: 'rightStandard',
    leftPoseKey: 'vertical',
    leftGripShape: 'vertical',
    rightFingerPresetKey: 'rightRifle',
    leftFingerPresetKey: 'leftVertical',
    rightThumbWrap: null,
    leftThumbWrap: null,
    isLauncher: false,
    isPistol: false,
    allowReload: true,
    useDirectShoulderMount: false,
  }),

  m14: freezeProgram({
    key: 'm14',
    weaponClass: 'dmr',
    lengthMeters: 1.12,
    mountChannel: 'right_hand_socket',
    shoulderMount: null,
    exactOriginPivot: false,
    palmSeat: { x: 0, y: 0, z: -0.074 },
    overrideLeftWristInWeapon: null,
    defaultRightGrip: { x: 0, y: -0.056, z: 0.088 },
    defaultLeftGrip: { x: 0, y: -0.014, z: -0.205 },
    idleReadyBlend: 0.90,
    lowReadyAngle: { pitchRad: -0.24, yawRad: 0.26 },
    buttOffset: { x: 0.006, y: -0.056, z: -0.018 },
    elbowPoleR: { x: 0.60, y: -0.78, z: 0.18 },
    elbowPoleL: { x: -0.40, y: -0.89, z: 0.04 },
    rightPoseKey: 'rightStandard',
    leftPoseKey: 'underbarrel',
    leftGripShape: 'underbarrel',
    rightFingerPresetKey: 'rightRifle',
    leftFingerPresetKey: 'leftUnderbarrel',
    rightThumbWrap: null,
    leftThumbWrap: null,
    isLauncher: false,
    isPistol: false,
    allowReload: true,
    useDirectShoulderMount: false,
  }),

  // =========================================================================
  // SMGs & LMG
  // =========================================================================
  thompson: freezeProgram({
    key: 'thompson',
    weaponClass: 'smg',
    lengthMeters: 0.68,
    mountChannel: 'right_hand_socket',
    shoulderMount: null,
    exactOriginPivot: false,
    palmSeat: { x: 0, y: 0, z: -0.070 },
    overrideLeftWristInWeapon: null,
    defaultRightGrip: { x: 0, y: -0.056, z: 0.072 },
    defaultLeftGrip: { x: 0, y: -0.009, z: -0.188 },
    idleReadyBlend: 0.94,
    lowReadyAngle: { pitchRad: -0.22, yawRad: 0.24 },
    buttOffset: { x: -0.004, y: -0.052, z: -0.032 },
    elbowPoleR: { x: 0.56, y: -0.80, z: 0.18 },
    elbowPoleL: { x: -0.48, y: -0.84, z: 0.10 },
    rightPoseKey: 'rightStandard',
    leftPoseKey: 'underbarrel',
    leftGripShape: 'underbarrel',
    rightFingerPresetKey: 'rightRifle',
    leftFingerPresetKey: 'leftUnderbarrel',
    rightThumbWrap: null,
    leftThumbWrap: null,
    isLauncher: false,
    isPistol: false,
    allowReload: true,
    useDirectShoulderMount: false,
  }),

  mini_uzi: freezeProgram({
    key: 'mini_uzi',
    weaponClass: 'smg',
    lengthMeters: 0.47,
    mountChannel: 'right_hand_socket',
    shoulderMount: null,
    exactOriginPivot: false,
    palmSeat: { x: 0, y: 0, z: -0.070 },
    overrideLeftWristInWeapon: null,
    defaultRightGrip: { x: 0, y: -0.055, z: 0.05 },
    defaultLeftGrip: { x: 0, y: -0.02, z: -0.11 },
    idleReadyBlend: 0.94,
    lowReadyAngle: { pitchRad: -0.22, yawRad: 0.24 },
    buttOffset: { x: -0.004, y: -0.052, z: -0.032 },
    elbowPoleR: { x: 0.56, y: -0.80, z: 0.18 },
    elbowPoleL: { x: -0.48, y: -0.84, z: 0.10 },
    rightPoseKey: 'rightStandard',
    leftPoseKey: 'underbarrel',
    leftGripShape: 'underbarrel',
    rightFingerPresetKey: 'rightRifle',
    leftFingerPresetKey: 'leftUnderbarrel',
    rightThumbWrap: null,
    leftThumbWrap: null,
    isLauncher: false,
    isPistol: false,
    allowReload: true,
    useDirectShoulderMount: false,
  }),

  mg42: freezeProgram({
    key: 'mg42',
    weaponClass: 'lmg',
    lengthMeters: 1.04,
    mountChannel: 'right_hand_socket',
    shoulderMount: null,
    exactOriginPivot: false,
    palmSeat: { x: 0, y: 0, z: -0.074 },
    overrideLeftWristInWeapon: null,
    defaultRightGrip: { x: 0, y: -0.058, z: 0.095 },
    defaultLeftGrip: { x: 0, y: -0.026, z: -0.145 },
    idleReadyBlend: 0.88,
    lowReadyAngle: { pitchRad: -0.18, yawRad: 0.22 },
    buttOffset: { x: 0.024, y: -0.105, z: -0.010 },
    elbowPoleR: { x: 0.68, y: -0.70, z: 0.20 },
    elbowPoleL: { x: -0.52, y: -0.82, z: 0.14 },
    rightPoseKey: 'rightStandard',
    leftPoseKey: 'underbarrel_wide',
    leftGripShape: 'underbarrel_wide',
    rightFingerPresetKey: 'rightRifle',
    leftFingerPresetKey: 'leftUnderbarrelWide',
    rightThumbWrap: null,
    leftThumbWrap: null,
    isLauncher: false,
    isPistol: false,
    allowReload: true,
    useDirectShoulderMount: false,
  }),

  // =========================================================================
  // Sniper Rifles
  // =========================================================================
  kar98k: freezeProgram({
    key: 'kar98k',
    weaponClass: 'sniper',
    lengthMeters: 1.45,
    mountChannel: 'right_hand_socket',
    shoulderMount: null,
    exactOriginPivot: false,
    palmSeat: { x: 0, y: 0, z: -0.074 },
    overrideLeftWristInWeapon: null,
    defaultRightGrip: { x: 0, y: -0.064, z: 0.145 },
    defaultLeftGrip: { x: 0, y: -0.008, z: -0.125 },
    idleReadyBlend: 0.88,
    lowReadyAngle: { pitchRad: -0.20, yawRad: 0.24 },
    buttOffset: { x: 0.014, y: -0.048, z: -0.008 },
    elbowPoleR: { x: 0.62, y: -0.76, z: 0.18 },
    elbowPoleL: { x: -0.36, y: -0.90, z: 0.02 },
    rightPoseKey: 'rightStandard',
    leftPoseKey: 'underbarrel',
    leftGripShape: 'underbarrel',
    rightFingerPresetKey: 'rightRifle',
    leftFingerPresetKey: 'leftUnderbarrel',
    rightThumbWrap: null,
    leftThumbWrap: null,
    isLauncher: false,
    isPistol: false,
    allowReload: true,
    useDirectShoulderMount: false,
  }),

  awp: freezeProgram({
    key: 'awp',
    weaponClass: 'sniper',
    lengthMeters: 1.18,
    mountChannel: 'right_hand_socket',
    shoulderMount: null,
    exactOriginPivot: false,
    palmSeat: { x: 0, y: 0, z: -0.074 },
    overrideLeftWristInWeapon: null,
    defaultRightGrip: { x: 0, y: -0.064, z: 0.145 },
    defaultLeftGrip: { x: 0, y: -0.008, z: -0.125 },
    idleReadyBlend: 0.88,
    lowReadyAngle: { pitchRad: -0.20, yawRad: 0.24 },
    buttOffset: { x: 0.010, y: -0.050, z: -0.014 },
    elbowPoleR: { x: 0.62, y: -0.76, z: 0.18 },
    elbowPoleL: { x: -0.36, y: -0.90, z: 0.02 },
    rightPoseKey: 'rightStandard',
    leftPoseKey: 'underbarrel',
    leftGripShape: 'underbarrel',
    rightFingerPresetKey: 'rightRifle',
    leftFingerPresetKey: 'leftUnderbarrel',
    rightThumbWrap: null,
    leftThumbWrap: null,
    isLauncher: false,
    isPistol: false,
    allowReload: true,
    useDirectShoulderMount: false,
  }),

  m24: freezeProgram({
    key: 'm24',
    weaponClass: 'sniper',
    lengthMeters: 1.09,
    mountChannel: 'right_hand_socket',
    shoulderMount: null,
    exactOriginPivot: false,
    palmSeat: { x: 0, y: 0, z: -0.074 },
    overrideLeftWristInWeapon: null,
    defaultRightGrip: { x: 0, y: -0.064, z: 0.145 },
    defaultLeftGrip: { x: 0, y: -0.008, z: -0.125 },
    idleReadyBlend: 0.88,
    lowReadyAngle: { pitchRad: -0.20, yawRad: 0.24 },
    buttOffset: { x: 0.010, y: -0.050, z: -0.014 },
    elbowPoleR: { x: 0.62, y: -0.76, z: 0.18 },
    elbowPoleL: { x: -0.36, y: -0.90, z: 0.02 },
    rightPoseKey: 'rightStandard',
    leftPoseKey: 'underbarrel',
    leftGripShape: 'underbarrel',
    rightFingerPresetKey: 'rightRifle',
    leftFingerPresetKey: 'leftUnderbarrel',
    rightThumbWrap: null,
    leftThumbWrap: null,
    isLauncher: false,
    isPistol: false,
    allowReload: true,
    useDirectShoulderMount: false,
  }),

  kar98_bolt: freezeProgram({
    key: 'kar98_bolt',
    weaponClass: 'sniper',
    lengthMeters: 1.11,
    mountChannel: 'right_hand_socket',
    shoulderMount: null,
    exactOriginPivot: false,
    palmSeat: { x: 0, y: 0, z: -0.074 },
    overrideLeftWristInWeapon: null,
    defaultRightGrip: { x: 0, y: -0.064, z: 0.145 },
    defaultLeftGrip: { x: 0, y: -0.008, z: -0.125 },
    idleReadyBlend: 0.88,
    lowReadyAngle: { pitchRad: -0.20, yawRad: 0.24 },
    buttOffset: { x: 0.010, y: -0.050, z: -0.014 },
    elbowPoleR: { x: 0.62, y: -0.76, z: 0.18 },
    elbowPoleL: { x: -0.36, y: -0.90, z: 0.02 },
    rightPoseKey: 'rightStandard',
    leftPoseKey: 'underbarrel',
    leftGripShape: 'underbarrel',
    rightFingerPresetKey: 'rightRifle',
    leftFingerPresetKey: 'leftUnderbarrel',
    rightThumbWrap: null,
    leftThumbWrap: null,
    isLauncher: false,
    isPistol: false,
    allowReload: true,
    useDirectShoulderMount: false,
  }),

  // =========================================================================
  // Shotguns
  // =========================================================================
  m1014: freezeProgram({
    key: 'm1014',
    weaponClass: 'shotgun',
    lengthMeters: 1.01,
    mountChannel: 'right_hand_socket',
    shoulderMount: null,
    exactOriginPivot: false,
    palmSeat: { x: 0, y: 0, z: -0.074 },
    overrideLeftWristInWeapon: null,
    defaultRightGrip: { x: 0, y: -0.054, z: 0.095 },
    defaultLeftGrip: { x: 0, y: -0.014, z: -0.145 },
    idleReadyBlend: 0.92,
    lowReadyAngle: { pitchRad: -0.24, yawRad: 0.26 },
    buttOffset: { x: 0.004, y: -0.060, z: -0.020 },
    elbowPoleR: { x: 0.60, y: -0.78, z: 0.16 },
    elbowPoleL: { x: -0.46, y: -0.86, z: 0.08 },
    rightPoseKey: 'rightStandard',
    leftPoseKey: 'underbarrel',
    leftGripShape: 'underbarrel',
    rightFingerPresetKey: 'rightRifle',
    leftFingerPresetKey: 'leftUnderbarrel',
    rightThumbWrap: null,
    leftThumbWrap: null,
    isLauncher: false,
    isPistol: false,
    allowReload: true,
    useDirectShoulderMount: false,
  }),

  m1873: freezeProgram({
    key: 'm1873',
    weaponClass: 'shotgun',
    lengthMeters: 0.95,
    mountChannel: 'right_hand_socket',
    shoulderMount: null,
    exactOriginPivot: false,
    palmSeat: { x: 0, y: 0, z: -0.074 },
    overrideLeftWristInWeapon: null,
    defaultRightGrip: { x: 0, y: -0.054, z: 0.095 },
    defaultLeftGrip: { x: 0, y: -0.014, z: -0.145 },
    idleReadyBlend: 0.92,
    lowReadyAngle: { pitchRad: -0.24, yawRad: 0.26 },
    buttOffset: { x: 0.004, y: -0.060, z: -0.020 },
    elbowPoleR: { x: 0.60, y: -0.78, z: 0.16 },
    elbowPoleL: { x: -0.46, y: -0.86, z: 0.08 },
    rightPoseKey: 'rightStandard',
    leftPoseKey: 'underbarrel',
    leftGripShape: 'underbarrel',
    rightFingerPresetKey: 'rightRifle',
    leftFingerPresetKey: 'leftUnderbarrel',
    rightThumbWrap: null,
    leftThumbWrap: null,
    isLauncher: false,
    isPistol: false,
    allowReload: true,
    useDirectShoulderMount: false,
  }),

  // =========================================================================
  // Pistol: Beretta M9
  // =========================================================================
  m9: freezeProgram({
    key: 'm9',
    weaponClass: 'pistol',
    lengthMeters: 0.22,
    mountChannel: 'right_hand_socket',
    shoulderMount: null,
    exactOriginPivot: false,
    palmSeat: { x: 0, y: 0, z: -0.056 },
    overrideLeftWristInWeapon: null,
    defaultRightGrip: { x: 0, y: -0.055, z: 0.03 },
    defaultLeftGrip: { x: -0.018, y: -0.06, z: 0.028 },
    idleReadyBlend: 0.96,
    lowReadyAngle: { pitchRad: -0.16, yawRad: 0.08 },
    buttOffset: { x: -0.018, y: -0.040, z: -0.060 },
    elbowPoleR: { x: 0.48, y: -0.84, z: 0.22 },
    elbowPoleL: { x: -0.48, y: -0.84, z: 0.22 },
    rightPoseKey: 'rightPistol',
    leftPoseKey: 'pistol_cup',
    leftGripShape: 'pistol_cup',
    rightFingerPresetKey: 'rightPistol',
    leftFingerPresetKey: 'leftPistolCup',
    rightThumbWrap: null,
    leftThumbWrap: null,
    isLauncher: false,
    isPistol: true,
    allowReload: true,
    useDirectShoulderMount: false,
  }),

  // =========================================================================
  // Sci-Fi Targeting Tool (completely isolated from firearms & launchers)
  // =========================================================================
  scifi_tool: freezeProgram({
    key: 'scifi_tool',
    weaponClass: 'smg',
    lengthMeters: 0.75,
    mountChannel: 'right_hand_socket',
    shoulderMount: null,
    exactOriginPivot: true,
    palmSeat: { x: 0, y: 0, z: 0 },
    overrideLeftWristInWeapon: null,
    defaultRightGrip: { x: 0, y: 0, z: 0 },
    defaultLeftGrip: { x: 0, y: 0.024, z: -0.145 },
    idleReadyBlend: 0.94,
    lowReadyAngle: { pitchRad: -0.22, yawRad: 0.24 },
    buttOffset: { x: 0.0, y: -0.056, z: -0.026 },
    elbowPoleR: { x: 0.56, y: -0.80, z: 0.18 },
    elbowPoleL: { x: -0.48, y: -0.84, z: 0.10 },
    rightPoseKey: 'rightStandard',
    leftPoseKey: 'underbarrel',
    leftGripShape: 'underbarrel',
    rightFingerPresetKey: 'rightRifle',
    leftFingerPresetKey: 'leftUnderbarrel',
    rightThumbWrap: null,
    leftThumbWrap: null,
    isLauncher: false,
    isPistol: false,
    allowReload: false,
    useDirectShoulderMount: false,
  }),
});

export function resolveWeaponGripProgramKey(
  weaponId: WeaponId,
  sciFiToolEquipped = false
): WeaponGripProgramKey {
  return sciFiToolEquipped ? 'scifi_tool' : weaponId;
}

export function getWeaponGripProgram(
  key: WeaponGripProgramKey
): WeaponGripProgram {
  return WEAPON_GRIP_PROGRAMS[key] ?? WEAPON_GRIP_PROGRAMS.ak47;
}

export function getWeaponGripProgramForLoadout(
  weaponId: WeaponId,
  sciFiToolEquipped = false
): WeaponGripProgram {
  return getWeaponGripProgram(
    resolveWeaponGripProgramKey(weaponId, sciFiToolEquipped)
  );
}

/**
 * Computes zero-drift mount and IK offsets using STRICTLY the specified weapon's
 * own grip program so no weapon can inherit or contaminate another weapon's offsets.
 */
export function computeOffsetsForGripProgram(
  program: WeaponGripProgram,
  rightGrip: THREE.Vector3,
  leftGrip: THREE.Vector3,
  out: ComputedWeaponGripOffsets
): void {
  out.palmSeat.set(program.palmSeat.x, program.palmSeat.y, program.palmSeat.z);
  out.weaponPosInSocket.subVectors(out.palmSeat, rightGrip);
  out.ikRightGripLocal.subVectors(rightGrip, out.palmSeat);
  if (program.overrideLeftWristInWeapon) {
    out.ikLeftGripLocal.set(
      program.overrideLeftWristInWeapon.x,
      program.overrideLeftWristInWeapon.y,
      program.overrideLeftWristInWeapon.z
    );
  } else {
    out.ikLeftGripLocal.copy(leftGrip);
  }
}

/**
 * Holds independent per-weapon runtime grip offsets so switching weapons
 * never leaks a previous weapon's right/left grip coordinates onto another.
 */
export interface WeaponGripOffsetStore {
  setOffsets: (
    key: WeaponGripProgramKey,
    rightGrip?: THREE.Vector3 | null,
    leftGrip?: THREE.Vector3 | null
  ) => void;
  getOffsets: (
    key: WeaponGripProgramKey,
    outRight: THREE.Vector3,
    outLeft: THREE.Vector3
  ) => void;
  resetKey: (key: WeaponGripProgramKey) => void;
  clear: () => void;
}

export function createWeaponGripOffsetStore(): WeaponGripOffsetStore {
  const entries = new Map<
    WeaponGripProgramKey,
    { right: THREE.Vector3; left: THREE.Vector3 }
  >();

  const ensureEntry = (key: WeaponGripProgramKey) => {
    let entry = entries.get(key);
    if (!entry) {
      const program = getWeaponGripProgram(key);
      entry = {
        right: new THREE.Vector3(
          program.defaultRightGrip.x,
          program.defaultRightGrip.y,
          program.defaultRightGrip.z
        ),
        left: new THREE.Vector3(
          program.defaultLeftGrip.x,
          program.defaultLeftGrip.y,
          program.defaultLeftGrip.z
        ),
      };
      entries.set(key, entry);
    }
    return entry;
  };

  return {
    setOffsets(key, rightGrip, leftGrip) {
      const program = getWeaponGripProgram(key);
      const entry = ensureEntry(key);
      if (rightGrip) {
        entry.right.copy(rightGrip);
      } else {
        entry.right.set(
          program.defaultRightGrip.x,
          program.defaultRightGrip.y,
          program.defaultRightGrip.z
        );
      }
      if (leftGrip) {
        entry.left.copy(leftGrip);
      } else {
        entry.left.set(
          program.defaultLeftGrip.x,
          program.defaultLeftGrip.y,
          program.defaultLeftGrip.z
        );
      }
    },
    getOffsets(key, outRight, outLeft) {
      const entry = entries.get(key);
      if (entry) {
        outRight.copy(entry.right);
        outLeft.copy(entry.left);
        return;
      }
      const program = getWeaponGripProgram(key);
      outRight.set(
        program.defaultRightGrip.x,
        program.defaultRightGrip.y,
        program.defaultRightGrip.z
      );
      outLeft.set(
        program.defaultLeftGrip.x,
        program.defaultLeftGrip.y,
        program.defaultLeftGrip.z
      );
    },
    resetKey(key) {
      entries.delete(key);
    },
    clear() {
      entries.clear();
    },
  };
}
