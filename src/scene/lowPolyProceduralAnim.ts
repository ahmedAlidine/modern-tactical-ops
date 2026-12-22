import * as THREE from 'three';
import {
  createEmptyRunMocapFrame,
  getCachedAimIdleMocapData,
  getCachedCrouchIdleMocapData,
  getCachedCrouchWalkMocapData,
  getCachedProneIdleMocapData,
  getCachedRunMocapData,
  getCachedWalkMocapData,
  sampleRunMocapFrame,
} from './runMocapAsset';
import type { WeaponGripProgram } from './weaponGripPrograms';

/**
 * Procedural bone-level animation system built specifically for
 * `low_poly_soldiers_rigged_free.glb` (flat sibling Blender DEF-* skeleton)
 * and resilient to standard Mixamo / Unreal / Blender bone naming conventions.
 *
 * Key guarantees:
 * - Discovers real bones directly from `SkinnedMesh.skeleton.bones` (case-insensitive).
 * - Animates INTERNAL skeleton bones only — NEVER moves the outer soldier container rigidly.
 * - Uses rigid articulated Forward Kinematics (FK) in soldier root space so flat sibling
 *   rigs (every `DEF-*` bone parented directly under `root_320`) and hierarchical rigs both
 *   articulate with zero joint tearing, zero rubber stretching, and zero drift.
 * - Keeps arms, hands, fingers, and built-in FN SCAR rifle (`mch-scar-lock` / `scar-*`)
 *   100% rigidly locked to the chest/spine so hand-to-rifle grip never breaks.
 * - Pins the lowest foot/toe sole accurately to `Y = 0.000m` during walk, run, and crouch.
 */

export type SoldierRigBoneRole =
  | 'pelvis'
  | 'spine'
  | 'chest'
  | 'neck'
  | 'head'
  | 'leftThigh'
  | 'leftKnee'
  | 'leftFoot'
  | 'leftToes'
  | 'rightThigh'
  | 'rightKnee'
  | 'rightFoot'
  | 'rightToes';

export interface DiscoveredSoldierBones {
  allBones: THREE.Bone[];
  byRole: Partial<Record<SoldierRigBoneRole, THREE.Bone>>;
  /**
   * Arm, shoulder, hand, finger, and built-in weapon bones that must move rigidly
   * with the chest/spine while keeping their exact original grip pose on the rifle.
   */
  rigidUpperBodyBones: THREE.Bone[];
  /** Non-role root attachment node names (for debugging/testing). */
  matchedNames: Partial<Record<SoldierRigBoneRole, string>>;
  /** Optional right shoulder/clavicle bone for additive shoulder-pocket lift during ADS. */
  rightShoulderBone: THREE.Bone | null;
  /** Optional right upper arm bone reference (name + spatial discovery). */
  rightArmBone: THREE.Bone | null;
  /** Optional left shoulder/clavicle bone reference. */
  leftShoulderBone: THREE.Bone | null;
  /** Optional left upper arm bone reference (name + spatial discovery). */
  leftArmBone: THREE.Bone | null;
  /** Optional right forearm/elbow bone reference for 2-bone IK during forward-aligned ADS. */
  rightForeArmBone: THREE.Bone | null;
  /** Optional left forearm/elbow bone reference for 2-bone IK during forward-aligned ADS. */
  leftForeArmBone: THREE.Bone | null;
  /** Optional right hand bone reference (remains rigidly locked to the weapon). */
  rightHandBone: THREE.Bone | null;
  /** Optional left hand bone reference (remains rigidly locked to the weapon). */
  leftHandBone: THREE.Bone | null;
}

export interface LowPolyProceduralAnimInput {
  delta: number;
  stridePhase: number;
  speed: number;
  isSprinting: boolean;
  isGrounded: boolean;
  crouchBlend: number;
  proneBlend: number;
  aimPitch: number;
  /** Smooth exponential ADS blend factor `a ∈ [0, 1]`. */
  aimBlend?: number;
  isDead?: boolean;
  recoilOffset?: number;
  /** Spring-damper recoil linear kick along rifle axis (negative kicks backward). */
  recoilOffsetZ?: number;
  /** Spring-damper recoil upward pitch kick in radians (positive lifts muzzle up). */
  recoilPitchX?: number;
  /** Spring-damper recoil horizontal yaw kick in radians. */
  recoilYawY?: number;
  forwardVel?: number;
  rightVel?: number;
  /** Angular yaw turn rate (rad/s) for subtle turn banking and head-lead anticipation. */
  yawRate?: number;
  /** Explicit airborne jump signal for dynamic mid-air leg tuck and landing compression. */
  isJumping?: boolean;
  /** World-space crosshair target point P_target for V_target = normalize(P_target - P_shoulder). */
  aimWorldTarget?: THREE.Vector3 | null;
  /** Whether the player is aiming; smoothly drives internal aimAlpha via lerp(aimAlpha, isAiming ? 1 : 0, delta * 12). */
  isAiming?: boolean;
  /** Normalized reload progress [0..1] when actively reloading, or null/undefined otherwise. */
  reloadProgress?: number | null;
  /** Active reload duration in seconds (used for subtle magazine physics timing). */
  reloadDurationSec?: number;
  /** Elapsed time in seconds for gentle breathing / idle weapon sway. */
  elapsed?: number;
  /** World-space floor Y directly under the soldier for dropped magazine collision/bounce. */
  floorY?: number;
  /** Active weapon pose mode: 'scar' for built-in FN SCAR, 'jokr' for shoulder-mounted FGM-148 Javelin. */
  weaponMode?: 'scar' | 'jokr';
  /** Optional weapon local grip positions relative to Javelin shoulder mount. */
  jokrRightGripLocal?: THREE.Vector3 | null;
  jokrLeftGripLocal?: THREE.Vector3 | null;
  /** Desired left-hand anatomical grip shape matching the active weapon geometry. */
  leftGripShape?:
    | 'underbarrel'
    | 'underbarrel_wide'
    | 'vertical'
    | 'launcher_left_inward'
    | 'rpg_rear_grip'
    | 'pistol_cup';
  /** True when holding a shoulder-mounted launcher (RPG-7 / Javelin). */
  isLauncherGrip?: boolean;
  /** True when holding a handgun (upright two-handed pistol grip). */
  isPistolGrip?: boolean;
  /** Optional weapon-space left support-hand grip point in glbScarMount coordinates. */
  customLeftGripLocal?: THREE.Vector3 | null;
  /** Optional weapon-space right trigger-hand grip point overriding the legacy SCAR (0,-0.056,0.088) offset. */
  customRightGripLocal?: THREE.Vector3 | null;
  /** Optional per-weapon right elbow pole vector in chest space (+X right, +Y up, -Z forward). */
  elbowPoleR?: { x: number; y: number; z: number } | null;
  /** Optional per-weapon left elbow pole vector in chest space (+X right, +Y up, -Z forward). */
  elbowPoleL?: { x: number; y: number; z: number } | null;
  /** Optional weapon class guiding reload magwell/bolt positions and ergonomic stance. */
  weaponClass?: 'ar' | 'dmr' | 'smg' | 'lmg' | 'sniper' | 'shotgun' | 'pistol' | 'launcher';
  /** Optional real-world weapon length (meters) for proportional reload reach scaling. */
  weaponLengthM?: number;
  /** Optional per-weapon low-ready carry angle in radians (defaults to standard carbine carry). */
  weaponLowReadyAngle?: { pitchRad: number; yawRad: number } | null;
  /** Optional local offset (meters) lowering/seating the weapon buttstock anchor inside the shoulder pocket. */
  weaponButtOffset?: { x?: number; y?: number; z?: number } | null;
  /** Optional [0..1] blend rotating idle cross-chest weapon forward into a lowered tactical ready stance. */
  weaponIdleReadyBlend?: number;
  /** Dedicated immutable grip program isolating this weapon's mount, poses, poles, and thumb wraps. */
  gripProgram?: WeaponGripProgram | null;
}

export interface LowPolyProceduralAnimator {
  readonly bones: DiscoveredSoldierBones;
  /** Returns true if at least pelvis or one leg bone was discovered and animated. */
  readonly hasRigBones: boolean;
  /** Bone driving the built-in FN SCAR rifle (e.g. `mch-scar-lock_319`). */
  readonly weaponLockBone: THREE.Bone | null;
  /** Invisible socket anchored at the exact barrel tip of the built-in FN SCAR. */
  readonly muzzleSocket: THREE.Object3D | null;
  /** Writes the shoulder-mounted Javelin transform in soldierRoot local space. */
  getJokrMountTransform?: (posOut: THREE.Vector3, quatOut: THREE.Quaternion) => boolean;
  getScarMountTransform?: (posOut: THREE.Vector3, quatOut: THREE.Quaternion) => boolean;
  /** Resets all animated bones back to their exact rest transforms. */
  resetToRestPose: () => void;
  /** Updates all internal bones for the current frame. */
  update: (input: LowPolyProceduralAnimInput) => void;
  /** Disposes procedural reload magazine meshes, geometries, and materials. */
  dispose?: () => void;
}

// Angles tuned to the soldier's local frame (facing -Z, up +Y, right +X).
// Right-hand rule around +X:
//   - Downward leg vector (0, -1, 0):  +angle swings FORWARD (-Z), -angle bends BACKWARD (+Z).
//   - Upward torso vector (0, +1, 0):  -angle leans FORWARD (-Z),  +angle leans/lifts BACKWARD/UP.
export const CROUCH_THIGH_FORWARD_DEG = 65; // User spec: -65° forward flexion
export const CROUCH_KNEE_BACK_DEG = 115; // User spec: +115° backward knee bend
export const PRONE_PELVIS_PITCH_DEG = 88; // Flat on stomach facing -Z
export const PRONE_PELVIS_HEIGHT_M = 0.15; // User spec: Y ≈ 0.15m above ground
export const PRONE_SPINE_LIFT_DEG = 24; // Lift chest/head/rifle slightly forward to aim
export const LEG_ABDUCTION_RAD = 0.04; // Narrow natural parallel stance (~2.3°)
export const RUN_FORWARD_LEAN_DEG = 16; // Forward torso lean split across Spine & Chest during Run
export const RUN_HEAD_LEVEL_DEG = 15.5; // Matched backward neck/head tilt to keep gaze forward

// FN SCAR Ghost Recon Shoulder-Aiming Pose (Procedural Euler Bone Animation) & physical shooting constants
// Exact measured buttstock bore-axis & muzzle centerline coordinates in `mch-scar-lock_319` local space
// Parallel to the real GLB top Picatinny rail (slope 0.6056 / 31.20°, height-over-bore 0.0634m)
export const SCAR_BUTT_LOCAL_ON_LOCK = new THREE.Vector3(-0.2681, 0.0081, 0.0);
export const SCAR_MUZZLE_LOCAL_ON_LOCK = new THREE.Vector3(0.5407, 0.4979, 0.0);
export const ADS_LERP_SPEED = 12; // aimAlpha = lerp(aimAlpha, isAiming ? 1 : 0, delta * 12)
export const ADS_DAMP_LAMBDA = 15;
export const ADS_SPINE_PITCH_RAD = -0.12; // Chest lift Euler offset during ADS
export const ADS_SPINE_YAW_RAD = 0.20; // Chest right yaw Euler offset facing target
export const ADS_BLADED_CHEST_YAW_RAD = THREE.MathUtils.degToRad(-35); // Natural bladed shooter stance (left shoulder forward -Z, right shoulder back +Z) so rifle aligns straight forward -Z
export const ADS_SPINE_AIM_RAD = ADS_SPINE_PITCH_RAD;
export const ADS_RIGHT_ARM_LIFT_RAD = -0.35; // Right upper arm upward lift Euler offset
export const ADS_RIGHT_ARM_INWARD_RAD = 0.15; // Right upper arm inward tuck Euler offset
export const ADS_LEFT_ARM_LIFT_RAD = -0.30; // Left upper arm parallel upward lift Euler offset
export const ADS_RIGHT_SHOULDER_LIFT_RAD = -0.12; // Additive RightShoulder/clavicle lift rotation
export const ADS_HEAD_ROLL_RAD = 0.10; // Head tilt toward right-side FN SCAR stock
export const ADS_SHOULDER_LIFT_DEG = 20; // Matches |ADS_RIGHT_ARM_LIFT_RAD| ≈ 20° shoulder lift
export const ADS_SHOULDER_POCKET_Y_M = 0.095; // Elevates buttstock up into the right shoulder pocket at eye level
// Ghost Recon-style AK-47 ADS buttstock pocket offset (with gunPivot.z = 0 so the stock rests firmly on the upper right chest at eye line and matches grip anchors exactly)
export const AK47_ADS_BUTT_OFFSET = { x: 0.004, y: -0.036, z: -0.102 } as const;
export const ADS_BASE_FOV_DEG = 65;
export const ADS_FOV_DELTA_DEG = 23; // FOV(a) = 65° - 23° * a (42° at a = 1)
export const ADS_CAM_OFFSET_X = 0.42;
export const ADS_CAM_OFFSET_GROUND_Y = 1.55;
export const ADS_CAM_OFFSET_Z = 1.35; // Three.js camera looks down -Z, so behind shoulder is +Z
export const FN_SCAR_FIRE_RATE_RPM = 650;
export const FN_SCAR_FIRE_INTERVAL_SEC = 60 / FN_SCAR_FIRE_RATE_RPM; // ≈ 0.0923s
export const RECOIL_SPRING_K = 190;
export const RECOIL_DAMP_C = 24;
export const RECOIL_IMPULSE_Z = -0.045;
export const RECOIL_IMPULSE_PITCH_X = 0.035;
export const RECOIL_IMPULSE_YAW_MAX = 0.01;
export const MUZZLE_FLASH_DURATION_SEC = 0.04;
export const MUZZLE_FLASH_LIGHT_COLOR = 0xffaa33;
export const MUZZLE_FLASH_LIGHT_INTENSITY = 3;
export const SCAR_TRACER_SPEED_MPS = 180;

export interface RecoilSpringState {
  offsetZ: number;
  velZ: number;
  pitchX: number;
  velPitchX: number;
  yawY: number;
  velYawY: number;
}

export function createRecoilSpringState(): RecoilSpringState {
  return {
    offsetZ: 0,
    velZ: 0,
    pitchX: 0,
    velPitchX: 0,
    yawY: 0,
    velYawY: 0,
  };
}

/**
 * Exponentially damped ADS blend update:
 * a(t + dt) = lerp(a(t), a_target, 1 - exp(-λ_ads * dt))
 */
export function computeAdsBlend(
  current: number,
  target: number,
  dt: number,
  lambda = ADS_DAMP_LAMBDA
): number {
  const safeDt = Math.max(0, Number.isFinite(dt) ? dt : 0);
  const alpha = 1 - Math.exp(-lambda * safeDt);
  return THREE.MathUtils.lerp(current, target, alpha);
}

/** FOV(a) = 65° - 23° * a */
export function computeAdsFovDeg(aimBlend: number): number {
  const a = THREE.MathUtils.clamp(Number.isFinite(aimBlend) ? aimBlend : 0, 0, 1);
  return ADS_BASE_FOV_DEG - ADS_FOV_DELTA_DEG * a;
}

/** Exact bullet direction vector D = normalize(P_target - P_muzzle). */
export function computeShotDirection(
  muzzlePos: THREE.Vector3,
  targetPos: THREE.Vector3,
  out: THREE.Vector3
): THREE.Vector3 {
  out.subVectors(targetPos, muzzlePos);
  if (out.lengthSq() < 1e-8) {
    return out.set(0, 0, -1);
  }
  return out.normalize();
}

/** Adds one FN SCAR shot recoil kick (Δz = -0.045m, Δθ_x = +0.035 rad, Δθ_y ∈ [-0.01, +0.01]). */
export function applyRecoilKick(
  state: RecoilSpringState,
  randomYawUnit: number = Math.random() * 2 - 1
): void {
  const clampedUnit = THREE.MathUtils.clamp(randomYawUnit, -1, 1);
  state.offsetZ = THREE.MathUtils.clamp(state.offsetZ + RECOIL_IMPULSE_Z, -0.14, 0.04);
  state.pitchX = THREE.MathUtils.clamp(state.pitchX + RECOIL_IMPULSE_PITCH_X, -0.06, 0.16);
  state.yawY = THREE.MathUtils.clamp(
    state.yawY + clampedUnit * RECOIL_IMPULSE_YAW_MAX,
    -0.05,
    0.05
  );
}

/**
 * Integrates the spring-damper recoil model for one frame:
 *   v -= k * x * dt
 *   v *= exp(-c * dt)
 *   x += v * dt
 */
export function stepRecoilSpring(
  state: RecoilSpringState,
  dt: number,
  k = RECOIL_SPRING_K,
  c = RECOIL_DAMP_C
): void {
  if (!Number.isFinite(dt) || dt <= 0) return;
  const safeDt = Math.min(dt, 0.05);
  const damp = Math.exp(-c * safeDt);

  state.velZ -= k * state.offsetZ * safeDt;
  state.velZ *= damp;
  state.offsetZ += state.velZ * safeDt;

  state.velPitchX -= k * state.pitchX * safeDt;
  state.velPitchX *= damp;
  state.pitchX += state.velPitchX * safeDt;

  state.velYawY -= k * state.yawY * safeDt;
  state.velYawY *= damp;
  state.yawY += state.velYawY * safeDt;

  // Snap microscopic residual vibration cleanly to zero at rest
  if (Math.abs(state.offsetZ) < 1e-5 && Math.abs(state.velZ) < 1e-4) {
    state.offsetZ = 0;
    state.velZ = 0;
  }
  if (Math.abs(state.pitchX) < 1e-5 && Math.abs(state.velPitchX) < 1e-4) {
    state.pitchX = 0;
    state.velPitchX = 0;
  }
  if (Math.abs(state.yawY) < 1e-5 && Math.abs(state.velYawY) < 1e-4) {
    state.yawY = 0;
    state.velYawY = 0;
  }
}

const HELPER_BONE_RE = /^(ctrl|tgt|mch)[-_]/i;
const WEAPON_ROOT_RE = /^mch[-_]?scar[-_]?lock/i;
const WEAPON_PART_RE = /^scar[-_]/i;
const UPPER_BODY_RIGID_RE =
  /^(?:def[-_]?)?(?:shoulder|clavicle|shldr|deltoid|bicep|upper[-_.]?arm|uparm|lower[-_.]?arm|lowarm|fore[-_.]?arm|elbow|arm|hand|wrist|palm|finger|thumb|f[-_]?index|f[-_]?middle|f[-_]?ring|f[-_]?pinky|index|middle|ring|pinky)/i;

function isControlHelperBone(name: string): boolean {
  if (!name) return false;
  if (WEAPON_ROOT_RE.test(name) || WEAPON_PART_RE.test(name)) return false;
  return HELPER_BONE_RE.test(name);
}

/**
 * Normalizes a bone name for matching while keeping side cues intact.
 * Strips Blender numeric suffixes like `_189` or `_01` at the end.
 */
function stripTrailingNodeId(name: string): string {
  return name.replace(/_\d+$/g, '').trim();
}

const ROLE_PATTERNS: Record<SoldierRigBoneRole, readonly RegExp[]> = {
  pelvis: [
    /^def[-_]?pelvis$/i,
    /^mixamorig:?hips$/i,
    /^(?:pelvis|hips|hip)$/i,
    /(?:^|[-_.:])(pelvis|hips)(?:$|[-_.:])/i,
  ],
  spine: [
    /^def[-_]?spine$/i,
    /^mixamorig:?spine$/i,
    /^spine(?:_?0?1)?$/i,
    /(?:^|[-_.:])(spine|abdomen)(?:0?1)?(?:$|[-_.:])/i,
  ],
  chest: [
    /^def[-_]?chest$/i,
    /^mixamorig:?spine2$/i,
    /^mixamorig:?spine1$/i,
    /^(?:chest|upperchest|spine2|spine_?0?2|torso)$/i,
    /(?:^|[-_.:])(chest|spine2|upperchest)(?:$|[-_.:])/i,
  ],
  neck: [
    /^def[-_]?neck$/i,
    /^mixamorig:?neck$/i,
    /^neck(?:_?0?1)?$/i,
    /(?:^|[-_.:])neck(?:$|[-_.:])/i,
  ],
  head: [
    /^def[-_]?head$/i,
    /^mixamorig:?head$/i,
    /^head$/i,
    /(?:^|[-_.:])head(?:$|[-_.:])/i,
  ],
  leftThigh: [
    /^def[-_]?leg[-_.]?l$/i,
    /^mixamorig:?leftupleg$/i,
    /^(?:thigh|upperleg|upleg|leg)[-_.]?l$/i,
    /^l[-_.](?:thigh|upperleg|upleg)$/i,
    /left[-_.]?(?:up[-_.]?leg|upper[-_.]?leg|thigh)/i,
    /(?:thigh|upperleg|upleg)[-_.]?left/i,
  ],
  rightThigh: [
    /^def[-_]?leg[-_.]?r$/i,
    /^mixamorig:?rightupleg$/i,
    /^(?:thigh|upperleg|upleg|leg)[-_.]?r$/i,
    /^r[-_.](?:thigh|upperleg|upleg)$/i,
    /right[-_.]?(?:up[-_.]?leg|upper[-_.]?leg|thigh)/i,
    /(?:thigh|upperleg|upleg)[-_.]?right/i,
  ],
  leftKnee: [
    /^def[-_]?shin[-_.]?l$/i,
    /^mixamorig:?leftleg$/i,
    /^(?:shin|calf|lowerleg|lowleg|knee)[-_.]?l$/i,
    /^l[-_.](?:shin|calf|lowerleg|knee)$/i,
    /left[-_.]?(?:lower[-_.]?leg|shin|calf|leg)$/i,
    /(?:lowerleg|shin|calf)[-_.]?left/i,
  ],
  rightKnee: [
    /^def[-_]?shin[-_.]?r$/i,
    /^mixamorig:?rightleg$/i,
    /^(?:shin|calf|lowerleg|lowleg|knee)[-_.]?r$/i,
    /^r[-_.](?:shin|calf|lowerleg|knee)$/i,
    /right[-_.]?(?:lower[-_.]?leg|shin|calf|leg)$/i,
    /(?:lowerleg|shin|calf)[-_.]?right/i,
  ],
  leftFoot: [
    /^def[-_]?foot[-_.]?l$/i,
    /^mixamorig:?leftfoot$/i,
    /^(?:foot|ankle)[-_.]?l$/i,
    /^l[-_.](?:foot|ankle)$/i,
    /left[-_.]?(?:foot|ankle)/i,
    /(?:foot|ankle)[-_.]?left/i,
  ],
  rightFoot: [
    /^def[-_]?foot[-_.]?r$/i,
    /^mixamorig:?rightfoot$/i,
    /^(?:foot|ankle)[-_.]?r$/i,
    /^r[-_.](?:foot|ankle)$/i,
    /right[-_.]?(?:foot|ankle)/i,
    /(?:foot|ankle)[-_.]?right/i,
  ],
  leftToes: [
    /^def[-_]?toes?[-_.]?l$/i,
    /^mixamorig:?lefttoebase$/i,
    /^(?:toes?|toebase|ball)[-_.]?l$/i,
    /^l[-_.](?:toes?|toebase)$/i,
    /left[-_.]?(?:toes?|toebase)/i,
    /(?:toes?|toebase)[-_.]?left/i,
  ],
  rightToes: [
    /^def[-_]?toes?[-_.]?r$/i,
    /^mixamorig:?righttoebase$/i,
    /^(?:toes?|toebase|ball)[-_.]?r$/i,
    /^r[-_.](?:toes?|toebase)$/i,
    /right[-_.]?(?:toes?|toebase)/i,
    /(?:toes?|toebase)[-_.]?right/i,
  ],
};

function isExcludedForLegOrSpine(rawName: string): boolean {
  const n = rawName.toLowerCase();
  return (
    isControlHelperBone(rawName) ||
    n.includes('tweak') ||
    n.includes('pole') ||
    n.includes('follow') ||
    n.includes('ik-') ||
    n.includes('-ik') ||
    n.includes('fk-') ||
    n.includes('lock') ||
    n.includes('scar') ||
    n.includes('barret') ||
    n.includes('finger') ||
    n.includes('hand') ||
    n.includes('arm') ||
    n.includes('shoulder')
  );
}

/**
 * Inspects real `skeleton.bones` across all SkinnedMeshes inside `soldierRoot`
 * (falling back to traversing `THREE.Bone` nodes if no SkinnedMesh exists).
 */
export function discoverSoldierRigBones(soldierRoot: THREE.Object3D): DiscoveredSoldierBones {
  const boneSet = new Set<THREE.Bone>();
  soldierRoot.traverse((obj) => {
    const sm = obj as THREE.SkinnedMesh;
    if (sm.isSkinnedMesh && sm.skeleton && Array.isArray(sm.skeleton.bones)) {
      for (const b of sm.skeleton.bones) {
        if (b && b.isBone) boneSet.add(b);
      }
    }
  });
  if (boneSet.size === 0) {
    soldierRoot.traverse((obj) => {
      if ((obj as THREE.Bone).isBone) {
        boneSet.add(obj as THREE.Bone);
      }
    });
  }

  const allBones = Array.from(boneSet);
  const byRole: Partial<Record<SoldierRigBoneRole, THREE.Bone>> = {};
  const matchedNames: Partial<Record<SoldierRigBoneRole, string>> = {};
  const usedRoleBones = new Set<THREE.Bone>();

  const roles: readonly SoldierRigBoneRole[] = [
    'pelvis',
    'chest',
    'spine',
    'neck',
    'head',
    'leftThigh',
    'rightThigh',
    'leftKnee',
    'rightKnee',
    'leftFoot',
    'rightFoot',
    'leftToes',
    'rightToes',
  ];

  // Prioritize DEF-* deform bones first, then general bones (excluding CTRL/TGT/MCH helpers)
  const sortedCandidates = [...allBones].sort((a, b) => {
    const aDef = /^def[-_]/i.test(a.name) ? 0 : 1;
    const bDef = /^def[-_]/i.test(b.name) ? 0 : 1;
    return aDef - bDef;
  });

  for (const role of roles) {
    const patterns = ROLE_PATTERNS[role];
    let found: THREE.Bone | null = null;
    for (const pat of patterns) {
      found =
        sortedCandidates.find((bone) => {
          if (usedRoleBones.has(bone)) return false;
          if (!bone.name || isExcludedForLegOrSpine(bone.name)) return false;
          const clean = stripTrailingNodeId(bone.name);
          return pat.test(clean) || pat.test(bone.name);
        }) ?? null;
      if (found) break;
    }
    if (found) {
      byRole[role] = found;
      matchedNames[role] = found.name;
      usedRoleBones.add(found);
    }
  }

  // Collect shoulder/arm/hand/finger bones AND the built-in FN SCAR root bone (`mch-scar-lock_*`).
  // Any bone that is already a descendant of another collected bone or a torso role bone is skipped
  // so hierarchical rigs never get double-transformed.
  const rigidCandidates = allBones.filter((bone) => {
    if (usedRoleBones.has(bone)) return false;
    const clean = stripTrailingNodeId(bone.name);
    if (WEAPON_ROOT_RE.test(clean) || WEAPON_ROOT_RE.test(bone.name)) return true;
    if (WEAPON_PART_RE.test(clean) || WEAPON_PART_RE.test(bone.name)) return true;
    if (isControlHelperBone(bone.name)) return false;
    return UPPER_BODY_RIGID_RE.test(clean) || UPPER_BODY_RIGID_RE.test(bone.name);
  });

  // Prefer DEF- for arm/hand/finger bones (ignore CTRL-/TGT-/MCH- duplicates)
  const candidateSet = new Set<THREE.Bone>(rigidCandidates);
  const animatedSet = new Set<THREE.Object3D>([
    ...usedRoleBones,
    ...rigidCandidates,
  ]);
  const hasAnimatedAncestor = (bone: THREE.Bone): boolean => {
    let cur = bone.parent;
    while (cur && cur !== soldierRoot) {
      if (animatedSet.has(cur)) return true;
      cur = cur.parent;
    }
    return false;
  };

  const rigidUpperBodyBones = rigidCandidates.filter((b) => {
    // Keep only roots of rigid subtrees (e.g., mch-scar-lock brings all scar-* children along!)
    if (!candidateSet.has(b)) return false;
    return !hasAnimatedAncestor(b);
  });

  const RIGHT_SHOULDER_RE = [
    /^def[-_]?(?:shoulder|clavicle)[-_.]?r$/i,
    /^mixamorig:?rightshoulder$/i,
    /^(?:shoulder|clavicle)[-_.]?r$/i,
    /^r[-_.](?:shoulder|clavicle)$/i,
    /right[-_.]?(?:shoulder|clavicle)/i,
    /(?:shoulder|clavicle)[-_.]?right/i,
  ];
  const LEFT_SHOULDER_RE = [
    /^def[-_]?(?:shoulder|clavicle)[-_.]?l$/i,
    /^mixamorig:?leftshoulder$/i,
    /^(?:shoulder|clavicle)[-_.]?l$/i,
    /^l[-_.](?:shoulder|clavicle)$/i,
    /left[-_.]?(?:shoulder|clavicle)/i,
    /(?:shoulder|clavicle)[-_.]?left/i,
  ];
  const RIGHT_ARM_RE = [
    /^def[-_]?(?:upper[-_.]?arm|uparm|arm)[-_.]?r$/i,
    /^mixamorig:?rightarm$/i,
    /^(?:upper[-_.]?arm|uparm|arm)[-_.]?r$/i,
    /^r[-_.](?:upper[-_.]?arm|uparm|arm)$/i,
    /right[-_.]?(?:upper[-_.]?arm|uparm|arm)$/i,
    /(?:upper[-_.]?arm|uparm|arm)[-_.]?right/i,
  ];
  const LEFT_ARM_RE = [
    /^def[-_]?(?:upper[-_.]?arm|uparm|arm)[-_.]?l$/i,
    /^mixamorig:?leftarm$/i,
    /^(?:upper[-_.]?arm|uparm|arm)[-_.]?l$/i,
    /^l[-_.](?:upper[-_.]?arm|uparm|arm)$/i,
    /left[-_.]?(?:upper[-_.]?arm|uparm|arm)$/i,
    /(?:upper[-_.]?arm|uparm|arm)[-_.]?left/i,
  ];
  const RIGHT_FOREARM_RE = [
    /^def[-_]?(?:lower[-_.]?arm|fore[-_.]?arm|lowarm|elbow)[-_.]?r$/i,
    /^mixamorig:?rightforearm$/i,
    /^(?:lower[-_.]?arm|fore[-_.]?arm|lowarm|elbow)[-_.]?r$/i,
    /^r[-_.](?:lower[-_.]?arm|fore[-_.]?arm|lowarm)$/i,
    /right[-_.]?(?:lower[-_.]?arm|fore[-_.]?arm)$/i,
    /(?:lower[-_.]?arm|fore[-_.]?arm)[-_.]?right/i,
  ];
  const LEFT_FOREARM_RE = [
    /^def[-_]?(?:lower[-_.]?arm|fore[-_.]?arm|lowarm|elbow)[-_.]?l$/i,
    /^mixamorig:?leftforearm$/i,
    /^(?:lower[-_.]?arm|fore[-_.]?arm|lowarm|elbow)[-_.]?l$/i,
    /^l[-_.](?:lower[-_.]?arm|fore[-_.]?arm|lowarm)$/i,
    /left[-_.]?(?:lower[-_.]?arm|fore[-_.]?arm)$/i,
    /(?:lower[-_.]?arm|fore[-_.]?arm)[-_.]?left/i,
  ];
  const RIGHT_HAND_RE = [
    /^def[-_]?(?:hand|wrist)[-_.]?r$/i,
    /^mixamorig:?righthand$/i,
    /^(?:hand|wrist)[-_.]?r$/i,
    /^r[-_.](?:hand|wrist)$/i,
    /right[-_.]?(?:hand|wrist)$/i,
    /(?:hand|wrist)[-_.]?right/i,
  ];
  const LEFT_HAND_RE = [
    /^def[-_]?(?:hand|wrist)[-_.]?l$/i,
    /^mixamorig:?lefthand$/i,
    /^(?:hand|wrist)[-_.]?l$/i,
    /^l[-_.](?:hand|wrist)$/i,
    /left[-_.]?(?:hand|wrist)$/i,
    /(?:hand|wrist)[-_.]?left/i,
  ];

  const findOptionalBone = (patterns: readonly RegExp[]): THREE.Bone | null => {
    for (const pat of patterns) {
      const hit = sortedCandidates.find((bone) => {
        if (!bone.name || isControlHelperBone(bone.name)) return false;
        const clean = stripTrailingNodeId(bone.name);
        return pat.test(clean) || pat.test(bone.name);
      });
      if (hit) return hit;
    }
    return null;
  };

  // Spatial classification using getWorldPosition relative to Hips & Head (converted to soldierRoot frame)
  soldierRoot.updateMatrixWorld(true);
  const rootInv = new THREE.Matrix4().copy(soldierRoot.matrixWorld).invert();
  const rootPosCache = new Map<THREE.Bone, THREE.Vector3>();
  const wpTmp = new THREE.Vector3();
  const getRootPos = (b: THREE.Bone): THREE.Vector3 => {
    let cached = rootPosCache.get(b);
    if (!cached) {
      b.getWorldPosition(wpTmp);
      cached = wpTmp.clone().applyMatrix4(rootInv);
      rootPosCache.set(b, cached);
    }
    return cached;
  };

  const spatialCandidates = sortedCandidates.filter((b) => {
    if (!b.name || isControlHelperBone(b.name)) return false;
    const n = b.name.toLowerCase();
    return !WEAPON_ROOT_RE.test(b.name) && !WEAPON_PART_RE.test(b.name) && !n.includes('scar') && !n.includes('tweak') && !n.includes('pole');
  });

  if (!byRole.pelvis && spatialCandidates.length > 0) {
    let minY = Infinity;
    let maxY = -Infinity;
    for (const b of spatialCandidates) {
      const y = getRootPos(b).y;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    const targetHipsY = minY + (maxY - minY) * 0.52;
    let bestHips: THREE.Bone | null = null;
    let bestScore = Infinity;
    for (const b of spatialCandidates) {
      const p = getRootPos(b);
      const score = Math.abs(p.y - targetHipsY) + Math.abs(p.x) * 3;
      if (score < bestScore) {
        bestScore = score;
        bestHips = b;
      }
    }
    if (bestHips) {
      byRole.pelvis = bestHips;
      matchedNames.pelvis = bestHips.name;
      usedRoleBones.add(bestHips);
    }
  }

  if (!byRole.head && spatialCandidates.length > 0) {
    let bestHead: THREE.Bone | null = null;
    let bestY = -Infinity;
    const hipsX = byRole.pelvis ? getRootPos(byRole.pelvis).x : 0;
    for (const b of spatialCandidates) {
      if (usedRoleBones.has(b)) continue;
      const p = getRootPos(b);
      if (Math.abs(p.x - hipsX) > 0.18) continue;
      if (p.y > bestY) {
        bestY = p.y;
        bestHead = b;
      }
    }
    if (bestHead) {
      byRole.head = bestHead;
      matchedNames.head = bestHead.name;
      usedRoleBones.add(bestHead);
    }
  }

  const hipsPos = byRole.pelvis ? getRootPos(byRole.pelvis) : new THREE.Vector3(0, 0.9, 0);
  const headPos = byRole.head ? getRootPos(byRole.head) : new THREE.Vector3(0, 1.62, 0);
  const torsoH = Math.max(0.25, headPos.y - hipsPos.y);
  const midChestY = hipsPos.y + torsoH * 0.58;

  // Spatial Chest fallback: central bone midway between Hips and Head
  if (!byRole.chest && spatialCandidates.length > 0) {
    let bestChest: THREE.Bone | null = null;
    let bestScore = Infinity;
    for (const b of spatialCandidates) {
      if (usedRoleBones.has(b)) continue;
      const p = getRootPos(b);
      if (p.y <= hipsPos.y + torsoH * 0.25 || p.y >= headPos.y - torsoH * 0.1) continue;
      if (Math.abs(p.x - hipsPos.x) > 0.14) continue;
      const score = Math.abs(p.y - midChestY) + Math.abs(p.x - hipsPos.x) * 2.5;
      if (score < bestScore) {
        bestScore = score;
        bestChest = b;
      }
    }
    if (bestChest) {
      byRole.chest = bestChest;
      matchedNames.chest = bestChest.name;
      usedRoleBones.add(bestChest);
    }
  }

  const chestPos = byRole.chest ? getRootPos(byRole.chest) : new THREE.Vector3(hipsPos.x, midChestY, hipsPos.z);

  let rightShoulderBone = findOptionalBone(RIGHT_SHOULDER_RE);
  let leftShoulderBone = findOptionalBone(LEFT_SHOULDER_RE);
  let rightArmBone = findOptionalBone(RIGHT_ARM_RE);
  let leftArmBone = findOptionalBone(LEFT_ARM_RE);
  const rightForeArmBone = findOptionalBone(RIGHT_FOREARM_RE);
  const leftForeArmBone = findOptionalBone(LEFT_FOREARM_RE);
  const rightHandBone = findOptionalBone(RIGHT_HAND_RE);
  const leftHandBone = findOptionalBone(LEFT_HAND_RE);

  // Spatial Right/Left Upper Arm discovery relative to Chest/Hips if regex missed non-standard names
  const findSpatialArm = (sideSign: 1 | -1): THREE.Bone | null => {
    let best: THREE.Bone | null = null;
    let bestScore = Infinity;
    const targetArmY = chestPos.y + torsoH * 0.08;
    for (const b of spatialCandidates) {
      if (usedRoleBones.has(b)) continue;
      const p = getRootPos(b);
      const dx = p.x - hipsPos.x;
      if (sideSign > 0 ? dx <= 0.06 : dx >= -0.06) continue;
      if (p.y < hipsPos.y + torsoH * 0.2 || p.y > headPos.y + 0.05) continue;
      if (Math.abs(dx) > 0.42) continue;
      // Prefer bones closest to shoulder height and ~0.16m lateral span (upper arm rather than distal wrist/fingers)
      const score = Math.abs(p.y - targetArmY) * 2 + Math.abs(Math.abs(dx) - 0.17) + Math.abs(p.z - chestPos.z) * 0.5;
      if (score < bestScore) {
        bestScore = score;
        best = b;
      }
    }
    return best;
  };

  if (!rightArmBone) rightArmBone = findSpatialArm(1);
  if (!leftArmBone) leftArmBone = findSpatialArm(-1);

  // Guarantee spatially discovered shoulder/arm bones move rigidly with the upper-body weapon assembly
  const extraRigid = [rightShoulderBone, leftShoulderBone, rightArmBone, leftArmBone].filter(
    Boolean
  ) as THREE.Bone[];
  for (const eb of extraRigid) {
    if (usedRoleBones.has(eb)) continue;
    let hasRigidAnc = false;
    let cur = eb.parent;
    while (cur && cur !== soldierRoot) {
      if (animatedSet.has(cur)) {
        hasRigidAnc = true;
        break;
      }
      cur = cur.parent;
    }
    if (!hasRigidAnc && !rigidUpperBodyBones.includes(eb)) {
      rigidUpperBodyBones.push(eb);
      animatedSet.add(eb);
    }
  }

  return {
    allBones,
    byRole,
    rigidUpperBodyBones,
    matchedNames,
    rightShoulderBone,
    rightArmBone,
    leftShoulderBone,
    leftArmBone,
    rightForeArmBone,
    leftForeArmBone,
    rightHandBone,
    leftHandBone,
  };
}

interface BoneRestState {
  bone: THREE.Bone;
  restLocalPos: THREE.Vector3;
  restLocalQuat: THREE.Quaternion;
  restRootPos: THREE.Vector3;
  restRootQuat: THREE.Quaternion;
  /** World-space distance from bone rest center down to ground Y=0 (clamped >= 0). */
  soleOffsetY: number;
}

interface RigidTransform {
  pos: THREE.Vector3;
  quat: THREE.Quaternion;
}

/**
 * Creates a zero-GC procedural animator bound directly to the real bones of `soldierRoot`.
 * All FK kinematics are evaluated in `soldierRoot`'s local frame (+Y up, -Z forward, +X right),
 * making rotations exact regardless of Blender's -90° X armature rotation or flat DEF-* hierarchy.
 */
export function createLowPolyProceduralAnimator(
  soldierRoot: THREE.Object3D
): LowPolyProceduralAnimator {
  soldierRoot.updateMatrixWorld(true);
  const bones = discoverSoldierRigBones(soldierRoot);
  const { byRole, rigidUpperBodyBones } = bones;

  const hasRigBones = Boolean(
    byRole.pelvis || byRole.leftThigh || byRole.rightThigh || byRole.leftKnee || byRole.rightKnee
  );

  // Locate the built-in FN SCAR lock bone and attach the invisible `muzzleSocket` at the exact barrel tip
  const weaponLockBone: THREE.Bone | null =
    rigidUpperBodyBones.find((b) => WEAPON_ROOT_RE.test(stripTrailingNodeId(b.name)) || WEAPON_ROOT_RE.test(b.name)) ??
    bones.allBones.find((b) => WEAPON_ROOT_RE.test(stripTrailingNodeId(b.name)) || WEAPON_ROOT_RE.test(b.name)) ??
    byRole.chest ??
    null;

  // Log discovered upper-body bones once per instance for console verification
  if (typeof window !== 'undefined' && bones.allBones.length > 0) {
    console.info('[LowPolySoldier] Discovered upper-body bones:', {
      pelvis: byRole.pelvis?.name ?? null,
      spine: byRole.spine?.name ?? null,
      chest: byRole.chest?.name ?? null,
      neck: byRole.neck?.name ?? null,
      head: byRole.head?.name ?? null,
      rightShoulder: bones.rightShoulderBone?.name ?? null,
      rightArm: bones.rightArmBone?.name ?? null,
      leftShoulder: bones.leftShoulderBone?.name ?? null,
      leftArm: bones.leftArmBone?.name ?? null,
      weaponLock: weaponLockBone?.name ?? null,
    });
  }

  let muzzleSocket: THREE.Object3D | null = null;
  if (weaponLockBone) {
    const existing = weaponLockBone.getObjectByName('muzzleSocket');
    if (existing) {
      muzzleSocket = existing;
    } else {
      muzzleSocket = new THREE.Object3D();
      muzzleSocket.name = 'muzzleSocket';
      // Exact measured FN SCAR barrel tip in mch-scar-lock_319 local space
      const isScarLock = WEAPON_ROOT_RE.test(stripTrailingNodeId(weaponLockBone.name)) || WEAPON_ROOT_RE.test(weaponLockBone.name);
      if (isScarLock) {
        muzzleSocket.position.copy(SCAR_MUZZLE_LOCAL_ON_LOCK);
      } else {
        muzzleSocket.position.set(0.08, 0.05, -0.58);
      }
      weaponLockBone.add(muzzleSocket);
    }
  }

  // Compute inverse root matrix once to convert world transforms -> soldierRoot space
  const _rootInvMat = new THREE.Matrix4();
  const _rootWorldPos = new THREE.Vector3();
  const _rootWorldQuat = new THREE.Quaternion();
  const _invRootWorldQuat = new THREE.Quaternion();
  const _tmpBoneWorldPos = new THREE.Vector3();
  const _tmpBoneWorldQuat = new THREE.Quaternion();

  const refreshRootFrame = () => {
    soldierRoot.updateMatrixWorld(true);
    soldierRoot.getWorldPosition(_rootWorldPos);
    soldierRoot.getWorldQuaternion(_rootWorldQuat);
    _invRootWorldQuat.copy(_rootWorldQuat).invert();
    _rootInvMat.copy(soldierRoot.matrixWorld).invert();
  };

  refreshRootFrame();

  const restMap = new Map<THREE.Bone, BoneRestState>();
  const allTrackedBones: THREE.Bone[] = [];
  const captureRest = (bone: THREE.Bone | undefined) => {
    if (!bone || restMap.has(bone)) return;
    bone.getWorldPosition(_tmpBoneWorldPos);
    bone.getWorldQuaternion(_tmpBoneWorldQuat);
    const restRootPos = _tmpBoneWorldPos.clone().applyMatrix4(_rootInvMat);
    const restRootQuat = _invRootWorldQuat.clone().multiply(_tmpBoneWorldQuat);
    restMap.set(bone, {
      bone,
      restLocalPos: bone.position.clone(),
      restLocalQuat: bone.quaternion.clone(),
      restRootPos,
      restRootQuat,
      soleOffsetY: Math.max(0, restRootPos.y),
    });
    allTrackedBones.push(bone);
  };

  for (const key of Object.keys(byRole) as SoldierRigBoneRole[]) {
    captureRest(byRole[key]);
  }
  for (const b of rigidUpperBodyBones) {
    captureRest(b);
  }
  captureRest(bones.rightShoulderBone ?? undefined);
  captureRest(bones.leftShoulderBone ?? undefined);
  captureRest(bones.rightArmBone ?? undefined);
  captureRest(bones.leftArmBone ?? undefined);
  captureRest(bones.rightForeArmBone ?? undefined);
  captureRest(bones.leftForeArmBone ?? undefined);
  captureRest(bones.rightHandBone ?? undefined);
  captureRest(bones.leftHandBone ?? undefined);

  // Measure the built-in FN SCAR barrel orientation in soldierRoot rest space.
  // In low_poly_soldiers_rigged_free.glb, Soldier 1 holds the rifle across the chest
  // pointing ~100° left and ~21° down; when aiming (ADS), we rotate the weapon+hands+fingers
  // rigidly so the muzzle points straight forward (-Z / crosshair target), blade the torso
  // slightly (-35°), keep the head looking straight forward, and solve exact 2-bone arm IK.
  const isScarLock = Boolean(
    weaponLockBone &&
      (WEAPON_ROOT_RE.test(stripTrailingNodeId(weaponLockBone.name)) ||
        WEAPON_ROOT_RE.test(weaponLockBone.name))
  );
  const _restButtRoot = new THREE.Vector3();
  const _restMuzzleRoot = new THREE.Vector3();
  const _restBarrelDir = new THREE.Vector3(0, 0, -1);
  const _restWeaponRight = new THREE.Vector3(1, 0, 0);
  const _restWeaponUp = new THREE.Vector3(0, 1, 0);
  const _qAlignWeaponToForward = new THREE.Quaternion();
  let useCrossChestScarAlignment = false;

  if (
    isScarLock &&
    weaponLockBone &&
    bones.rightArmBone &&
    bones.leftArmBone &&
    bones.rightForeArmBone &&
    bones.leftForeArmBone &&
    bones.rightHandBone &&
    bones.leftHandBone &&
    restMap.has(bones.rightArmBone) &&
    restMap.has(bones.leftArmBone) &&
    restMap.has(bones.rightForeArmBone) &&
    restMap.has(bones.leftForeArmBone) &&
    restMap.has(bones.rightHandBone) &&
    restMap.has(bones.leftHandBone)
  ) {
    _restButtRoot
      .copy(SCAR_BUTT_LOCAL_ON_LOCK)
      .applyMatrix4(weaponLockBone.matrixWorld)
      .applyMatrix4(_rootInvMat);
    _restMuzzleRoot
      .copy(SCAR_MUZZLE_LOCAL_ON_LOCK)
      .applyMatrix4(weaponLockBone.matrixWorld)
      .applyMatrix4(_rootInvMat);
    _restBarrelDir.subVectors(_restMuzzleRoot, _restButtRoot);
    if (_restBarrelDir.lengthSq() > 0.04) {
      _restBarrelDir.normalize();
      // Only activate full cross-chest alignment when the rest rifle genuinely points off-axis (> ~45° from -Z)
      if (-_restBarrelDir.z < 0.7) {
        useCrossChestScarAlignment = true;
        _restWeaponRight.crossVectors(_restBarrelDir, new THREE.Vector3(0, 1, 0)).normalize();
        _restWeaponUp.crossVectors(_restWeaponRight, _restBarrelDir).normalize();
        const mRest = new THREE.Matrix4().makeBasis(
          _restWeaponRight,
          _restWeaponUp,
          _restBarrelDir.clone().negate()
        );
        // Inverse of rest rifle basis rotates rest barrel -> (0, 0, -1), rest up -> (0, 1, 0), rest right -> (1, 0, 0)
        _qAlignWeaponToForward.setFromRotationMatrix(mRest).invert();
      }
    }
  }

  // Partition arm/shoulder IK bones vs rigidly locked weapon+hands+fingers bones for cross-chest ADS
  const ikExcludedSet = new Set<THREE.Bone>();
  if (useCrossChestScarAlignment) {
    for (const b of [
      bones.rightShoulderBone,
      bones.leftShoulderBone,
      bones.rightArmBone,
      bones.leftArmBone,
      bones.rightForeArmBone,
      bones.leftForeArmBone,
    ]) {
      if (b) ikExcludedSet.add(b);
    }
  }
  const weaponGripBones = useCrossChestScarAlignment
    ? rigidUpperBodyBones.filter((b) => !ikExcludedSet.has(b))
    : rigidUpperBodyBones;

  const measureArmRest = (
    upper?: THREE.Bone | null,
    fore?: THREE.Bone | null,
    hand?: THREE.Bone | null
  ) => {
    if (!upper || !fore || !hand || !restMap.has(upper) || !restMap.has(fore) || !restMap.has(hand)) {
      return null;
    }
    const pU = restMap.get(upper)!.restRootPos;
    const pF = restMap.get(fore)!.restRootPos;
    const pH = restMap.get(hand)!.restRootPos;
    const l1 = Math.max(0.05, pU.distanceTo(pF));
    const l2 = Math.max(0.05, pF.distanceTo(pH));
    const d1 = pF.clone().sub(pU).normalize();
    const d2 = pH.clone().sub(pF).normalize();
    return { upper, fore, hand, l1, l2, d1, d2 };
  };
  const armRestR = useCrossChestScarAlignment
    ? measureArmRest(bones.rightArmBone, bones.rightForeArmBone, bones.rightHandBone)
    : null;
  const armRestL = useCrossChestScarAlignment
    ? measureArmRest(bones.leftArmBone, bones.leftForeArmBone, bones.leftHandBone)
    : null;

  // Identify optional weapon magazine & bolt/charging-handle bones inside the GLB skeleton.
  // Do NOT call captureRest() on them: if they are descendants of mch-scar-lock_319 they are
  // excluded from rigidUpperBodyBones/weaponGripBones, so putting them in allTrackedBones would
  // leave computedRoot at (0,0,0) and drop them onto the ground every frame!
  const weaponMagBone: THREE.Bone | null =
    bones.allBones.find((b) => /(?:scar|rifle|gun).*(?:mag|magazine|clip)/i.test(b.name)) ?? null;
  const weaponBoltBone: THREE.Bone | null =
    bones.allBones.find((b) => /(?:scar|rifle|gun).*(?:bolt|charg|cock|handle|slide)/i.test(b.name)) ?? null;
  const weaponMagRestScale = weaponMagBone ? weaponMagBone.scale.clone() : null;
  const weaponBoltRestLocalPos = weaponBoltBone ? weaponBoltBone.position.clone() : null;
  const weaponBoltRestLocalQuat = weaponBoltBone ? weaponBoltBone.quaternion.clone() : null;

  // Measure hand, foregrip, magwell, and charging-handle offsets in weapon-aligned frame
  // relative to buttstock (0,0,0) with barrel along -Z, up +Y, right +X.
  const _handRFromButtAligned = new THREE.Vector3(0.008, 0.104, -0.199);
  const _handLFromButtAligned = new THREE.Vector3(-0.099, 0.115, -0.584);
  const _magwellFromButtAligned = new THREE.Vector3(-0.02, 0.028, -0.355);
  const _chargingHandleFromButtAligned = new THREE.Vector3(-0.052, 0.132, -0.305);
  const _weaponLenM = 0.96;
  if (useCrossChestScarAlignment) {
    if (bones.rightHandBone && restMap.has(bones.rightHandBone)) {
      _handRFromButtAligned
        .subVectors(restMap.get(bones.rightHandBone)!.restRootPos, _restButtRoot)
        .applyQuaternion(_qAlignWeaponToForward);
    }
    if (bones.leftHandBone && restMap.has(bones.leftHandBone)) {
      _handLFromButtAligned
        .subVectors(restMap.get(bones.leftHandBone)!.restRootPos, _restButtRoot)
        .applyQuaternion(_qAlignWeaponToForward);
    }
    const len = _restMuzzleRoot.distanceTo(_restButtRoot);
    if (Number.isFinite(len) && len > 0.3) {
      // Scale rifle landmarks proportionately to measured butt->muzzle length
      const k = len / _weaponLenM;
      _magwellFromButtAligned.set(-0.02, 0.022, -0.355 * k);
      _chargingHandleFromButtAligned.set(-0.052, 0.128, -0.305 * k);
    }
  }

  // Collect left-hand finger subtree bones so they travel cleanly with the left hand during reload
  const leftHandSubtreeSet = new Set<THREE.Bone>();
  if (bones.leftHandBone) {
    const isDescendantOf = (node: THREE.Bone, anc: THREE.Bone): boolean => {
      let cur = node.parent;
      while (cur && cur !== soldierRoot) {
        if (cur === anc) return true;
        cur = cur.parent;
      }
      return false;
    };
    const lhPos = restMap.get(bones.leftHandBone)?.restRootPos;
    for (const b of weaponGripBones) {
      if (b === bones.leftHandBone) continue;
      if (isDescendantOf(b, bones.leftHandBone)) {
        leftHandSubtreeSet.add(b);
      } else if (
        lhPos &&
        /(?:finger|thumb|palm|index|middle|ring|pinky).*[-_.]?l(?:_\d+)?$/i.test(b.name)
      ) {
        // Flat sibling DEF-finger*L bones: match by proximity to left wrist
        const bp = restMap.get(b)?.restRootPos;
        if (bp && bp.distanceTo(lhPos) < 0.18) {
          leftHandSubtreeSet.add(b);
        }
      }
    }
  }
  const leftHandSubtreeBones = Array.from(leftHandSubtreeSet);

  // Also collect right-hand finger subtree bones so they travel with the right hand on Javelin CLU grip
  const rightHandSubtreeSet = new Set<THREE.Bone>();
  if (bones.rightHandBone) {
    const isDescendantOf = (node: THREE.Bone, anc: THREE.Bone): boolean => {
      let cur = node.parent;
      while (cur && cur !== soldierRoot) {
        if (cur === anc) return true;
        cur = cur.parent;
      }
      return false;
    };
    const rhPos = restMap.get(bones.rightHandBone)?.restRootPos;
    for (const b of weaponGripBones) {
      if (b === bones.rightHandBone) continue;
      if (isDescendantOf(b, bones.rightHandBone)) {
        rightHandSubtreeSet.add(b);
      } else if (
        rhPos &&
        /(?:finger|thumb|palm|index|middle|ring|pinky).*[-_.]?r(?:_\d+)?$/i.test(b.name)
      ) {
        const bp = restMap.get(b)?.restRootPos;
        if (bp && bp.distanceTo(rhPos) < 0.18) {
          rightHandSubtreeSet.add(b);
        }
      }
    }
  }
  const rightHandSubtreeBones = Array.from(rightHandSubtreeSet);
  type FingerDigit = 'index' | 'middle' | 'ring' | 'pinky' | 'thumb';
  interface FingerBoneMeta {
    digit: FingerDigit;
    order: number;
  }
  const classifyFingerBone = (rawName: string): FingerBoneMeta | null => {
    const clean = stripTrailingNodeId(rawName);
    const numMatch = /(?:^|[-_.:])(?:def[-_]?)?finger0*(\d+)/i.exec(clean);
    if (numMatch) {
      const idx = parseInt(numMatch[1], 10);
      if (idx >= 1 && idx <= 15) {
        // low_poly_soldiers_rigged_free.glb numbers digits from pinky (01..03) -> index (10..12) -> thumb (13..15)
        const digits: readonly FingerDigit[] = ['pinky', 'ring', 'middle', 'index', 'thumb'];
        return { digit: digits[Math.floor((idx - 1) / 3)], order: (idx - 1) % 3 };
      }
    }
    const lower = clean.toLowerCase();
    const phalanxMatch = /(\d+)(?:[-_.]?[lr])?$/.exec(lower);
    const order = phalanxMatch ? parseInt(phalanxMatch[1], 10) : 0;
    if (lower.includes('thumb')) return { digit: 'thumb', order };
    if (lower.includes('index')) return { digit: 'index', order };
    if (lower.includes('middle')) return { digit: 'middle', order };
    if (lower.includes('ring')) return { digit: 'ring', order };
    if (lower.includes('pinky') || lower.includes('little')) return { digit: 'pinky', order };
    return null;
  };

  const sortFingerChain = (handBone: THREE.Bone | null, list: THREE.Bone[]) =>
    [...list].sort((a, b) => {
      const oa = classifyFingerBone(a.name)?.order ?? 0;
      const ob = classifyFingerBone(b.name)?.order ?? 0;
      if (oa !== ob) return oa - ob;
      const hPos = handBone ? restMap.get(handBone)?.restRootPos : null;
      if (!hPos) return 0;
      return (
        (restMap.get(a)?.restRootPos.distanceToSquared(hPos) ?? 0) -
        (restMap.get(b)?.restRootPos.distanceToSquared(hPos) ?? 0)
      );
    });

  const rightThumbBones = sortFingerChain(
    bones.rightHandBone,
    rightHandSubtreeBones.filter((b) => classifyFingerBone(b.name)?.digit === 'thumb')
  );
  const leftThumbBones = sortFingerChain(
    bones.leftHandBone,
    leftHandSubtreeBones.filter((b) => classifyFingerBone(b.name)?.digit === 'thumb')
  );

  // Measure each hand's true anatomical rest basis (X = finger x palm, Y = finger, Z = palm)
  // directly from the skeleton's own finger & thumb bones in soldierRoot space so palms
  // rotate cleanly for every weapon grip instead of staying stuck on the SCAR rest orientation.
  interface HandRestBasis {
    hasBasis: boolean;
    invRestBasisQuat: THREE.Quaternion;
    restFingerDir: THREE.Vector3;
    restPalmNormal: THREE.Vector3;
    restAcrossDir: THREE.Vector3;
  }

  const measureHandRestBasis = (
    side: 'right' | 'left',
    handBone: THREE.Bone | null,
    subtreeBones: THREE.Bone[],
    thumbBones: THREE.Bone[]
  ): HandRestBasis => {
    const empty: HandRestBasis = {
      hasBasis: false,
      invRestBasisQuat: new THREE.Quaternion(),
      restFingerDir: new THREE.Vector3(0, 0, -1),
      restPalmNormal: new THREE.Vector3(side === 'right' ? -1 : 1, 0, 0),
      restAcrossDir: new THREE.Vector3(0, 1, 0),
    };
    if (!handBone || !restMap.has(handBone) || subtreeBones.length === 0) return empty;
    const hPos = restMap.get(handBone)!.restRootPos;

    // 1. Finger direction from wrist -> average non-thumb finger bones (prefer proximal cluster)
    const nonThumb = subtreeBones.filter((b) => {
      if (!restMap.has(b) || /palm/i.test(b.name)) return false;
      return classifyFingerBone(b.name)?.digit !== 'thumb';
    });
    if (nonThumb.length === 0) return empty;
    const nearFingers = nonThumb.filter((b) => {
      const d = restMap.get(b)!.restRootPos.distanceTo(hPos);
      return d > 0.008 && d < 0.14;
    });
    const fSource = nearFingers.length > 0 ? nearFingers : nonThumb;
    const fingerDir = new THREE.Vector3();
    const tmpDiff = new THREE.Vector3();
    for (const fb of fSource) {
      fingerDir.add(tmpDiff.subVectors(restMap.get(fb)!.restRootPos, hPos));
    }
    if (fingerDir.lengthSq() < 1e-8) return empty;
    fingerDir.normalize();

    // 2. Across-hand axis (pinky -> index/thumb side)
    const acrossDir = new THREE.Vector3();
    const indexBones = nonThumb.filter((b) => classifyFingerBone(b.name)?.digit === 'index');
    const pinkyBones = nonThumb.filter((b) => classifyFingerBone(b.name)?.digit === 'pinky');
    if (indexBones.length > 0 && pinkyBones.length > 0) {
      const idxAvg = new THREE.Vector3();
      const pnkAvg = new THREE.Vector3();
      for (const b of indexBones) idxAvg.add(restMap.get(b)!.restRootPos);
      for (const b of pinkyBones) pnkAvg.add(restMap.get(b)!.restRootPos);
      idxAvg.multiplyScalar(1 / indexBones.length);
      pnkAvg.multiplyScalar(1 / pinkyBones.length);
      acrossDir.subVectors(idxAvg, pnkAvg);
    } else if (thumbBones.length > 0) {
      for (const tb of thumbBones) {
        const st = restMap.get(tb);
        if (!st) continue;
        acrossDir.add(tmpDiff.subVectors(st.restRootPos, hPos));
      }
    } else {
      return empty;
    }

    acrossDir.addScaledVector(fingerDir, -acrossDir.dot(fingerDir));
    if (acrossDir.lengthSq() < 1e-6) return empty;
    acrossDir.normalize();

    // 3. Verified right-hand rule palm normal (matches soldierModel.ts measureAnatomicalHandRestFrame):
    //    Right hand: across x finger = palmNormal; Left hand: finger x across = palmNormal.
    //    On rigs whose finger bones are already curled (e.g. DEF-finger01..015 in low_poly_soldiers),
    //    verify against the actual distal phalanx curl direction so palmNormal always faces inward.
    const palmNormal = new THREE.Vector3();
    if (side === 'right') {
      palmNormal.crossVectors(acrossDir, fingerDir);
    } else {
      palmNormal.crossVectors(fingerDir, acrossDir);
    }
    if (palmNormal.lengthSq() < 1e-6) return empty;
    palmNormal.normalize();

    let curlDotSum = 0;
    let curlDotCount = 0;
    const digitBuckets: Record<Exclude<FingerDigit, 'thumb'>, THREE.Bone[]> = {
      index: [],
      middle: [],
      ring: [],
      pinky: [],
    };
    for (const b of nonThumb) {
      const meta = classifyFingerBone(b.name);
      if (meta && meta.digit !== 'thumb') digitBuckets[meta.digit].push(b);
    }
    const vSeg1 = new THREE.Vector3();
    const vSeg2 = new THREE.Vector3();
    for (const key of ['index', 'middle', 'ring', 'pinky'] as const) {
      const chain = sortFingerChain(handBone, digitBuckets[key]);
      if (chain.length >= 3) {
        const p1 = restMap.get(chain[0])!.restRootPos;
        const p2 = restMap.get(chain[1])!.restRootPos;
        const p3 = restMap.get(chain[2])!.restRootPos;
        vSeg1.subVectors(p2, p1);
        vSeg2.subVectors(p3, p2);
        if (vSeg1.lengthSq() > 1e-6 && vSeg2.lengthSq() > 1e-6) {
          vSeg1.normalize();
          vSeg2.normalize();
          const bendDot = THREE.MathUtils.clamp(vSeg1.dot(vSeg2), -1, 1);
          if (bendDot < 0.94) {
            curlDotSum += vSeg2.dot(palmNormal);
            curlDotCount++;
          }
        }
      }
    }
    if (curlDotCount >= 2 && curlDotSum < -0.15) {
      palmNormal.negate();
    }

    // Determinant +1 orthonormal basis: X = Y x Z, Y = fingerDir, Z = palmNormal
    const basisX = new THREE.Vector3().crossVectors(fingerDir, palmNormal).normalize();
    const restMat = new THREE.Matrix4().makeBasis(basisX, fingerDir, palmNormal);
    const restBasisQuat = new THREE.Quaternion().setFromRotationMatrix(restMat);

    return {
      hasBasis: true,
      invRestBasisQuat: restBasisQuat.invert(),
      restFingerDir: fingerDir,
      restPalmNormal: palmNormal,
      restAcrossDir: acrossDir,
    };
  };

  const rightHandRestBasis = measureHandRestBasis(
    'right',
    bones.rightHandBone,
    rightHandSubtreeBones,
    rightThumbBones
  );
  const leftHandRestBasis = measureHandRestBasis(
    'left',
    bones.leftHandBone,
    leftHandSubtreeBones,
    leftThumbBones
  );

  interface FingerChainData {
    digit: FingerDigit;
    bones: THREE.Bone[];
    /** Measured rest bend angles (radians) at proximal/middle/distal joints */
    restBends: number[];
    /** Unit flexion axis in soldierRoot rest space (curling +theta folds inward toward palm) */
    curlAxisRest: THREE.Vector3;
  }

  const buildFingerChains = (
    handBone: THREE.Bone | null,
    subtreeBones: THREE.Bone[],
    basis: HandRestBasis
  ): FingerChainData[] => {
    if (!handBone || !restMap.has(handBone) || !basis.hasBasis) return [];
    const hPos = restMap.get(handBone)!.restRootPos;
    const grouped: Record<FingerDigit, THREE.Bone[]> = {
      index: [],
      middle: [],
      ring: [],
      pinky: [],
      thumb: [],
    };
    for (const b of subtreeBones) {
      if (!restMap.has(b) || /palm/i.test(b.name)) continue;
      const meta = classifyFingerBone(b.name);
      if (meta) grouped[meta.digit].push(b);
    }
    const chains: FingerChainData[] = [];
    const vPrev = new THREE.Vector3();
    const vCur = new THREE.Vector3();
    for (const digit of ['index', 'middle', 'ring', 'pinky', 'thumb'] as const) {
      const sorted = sortFingerChain(handBone, grouped[digit]);
      if (sorted.length < 2) continue;
      const restBends: number[] = [];
      let axisSum = new THREE.Vector3();
      let axisCount = 0;
      for (let i = 0; i < sorted.length; i++) {
        const pCur = restMap.get(sorted[i])!.restRootPos;
        const pPrev = i === 0 ? hPos : restMap.get(sorted[i - 1])!.restRootPos;
        const pNext = i + 1 < sorted.length ? restMap.get(sorted[i + 1])!.restRootPos : null;
        vPrev.subVectors(pCur, pPrev);
        if (pNext) {
          vCur.subVectors(pNext, pCur);
          if (vPrev.lengthSq() > 1e-7 && vCur.lengthSq() > 1e-7) {
            vPrev.normalize();
            vCur.normalize();
            const angle = Math.acos(THREE.MathUtils.clamp(vPrev.dot(vCur), -1, 1));
            restBends.push(angle);
            // Positive rotation around (segDir x palmNormal) folds every digit — including the thumb —
            // inward toward palmNormal so fingers and thumb clamp tightly around the weapon grip.
            const c = new THREE.Vector3().crossVectors(vPrev, basis.restPalmNormal);
            if (c.lengthSq() > 1e-6) {
              axisSum.add(c.normalize());
              axisCount++;
            }
          } else {
            restBends.push(0);
          }
        } else {
          restBends.push(restBends.length > 0 ? restBends[restBends.length - 1] * 0.65 : 0);
        }
      }
      if (axisCount === 0) {
        axisSum.crossVectors(basis.restFingerDir, basis.restPalmNormal);
      }
      if (axisSum.lengthSq() < 1e-6) continue;
      chains.push({
        digit,
        bones: sorted,
        restBends,
        curlAxisRest: axisSum.normalize(),
      });
    }
    return chains;
  };

  const rightFingerChains = buildFingerChains(
    bones.rightHandBone,
    rightHandSubtreeBones,
    rightHandRestBasis
  );
  const leftFingerChains = buildFingerChains(
    bones.leftHandBone,
    leftHandSubtreeBones,
    leftHandRestBasis
  );

  // Per-digit target absolute joint angles (radians: [MCP/proximal, PIP/mid, DIP/tip])
  type FingerPoseSpec = Record<FingerDigit, readonly [number, number, number]>;
  const DEG = Math.PI / 180;
  const FINGER_POSE_PRESETS = {
    // Right firing hand wrapped tightly around M4A1 / AR / SMG / Sniper / Shotgun rear pistol grip
    rightRifle: {
      index: [36 * DEG, 46 * DEG, 30 * DEG], // Trigger finger poised inside guard (pulls in on fire)
      middle: [90 * DEG, 98 * DEG, 78 * DEG],
      ring: [92 * DEG, 100 * DEG, 80 * DEG],
      pinky: [94 * DEG, 102 * DEG, 82 * DEG],
      thumb: [54 * DEG, 56 * DEG, 34 * DEG], // Clamped tightly inward against left side of pistol grip
    },
    rightPistol: {
      index: [34 * DEG, 44 * DEG, 28 * DEG],
      middle: [90 * DEG, 98 * DEG, 78 * DEG],
      ring: [92 * DEG, 100 * DEG, 80 * DEG],
      pinky: [94 * DEG, 102 * DEG, 82 * DEG],
      thumb: [50 * DEG, 52 * DEG, 32 * DEG],
    },
    rightLauncher: {
      index: [28 * DEG, 34 * DEG, 22 * DEG],
      middle: [64 * DEG, 86 * DEG, 64 * DEG],
      ring: [68 * DEG, 88 * DEG, 66 * DEG],
      pinky: [70 * DEG, 88 * DEG, 66 * DEG],
      thumb: [14 * DEG, 16 * DEG, 12 * DEG],
    },
    // Left support hand finger wraps matched to weapon grip geometry
    leftUnderbarrel: {
      index: [66 * DEG, 88 * DEG, 68 * DEG],
      middle: [70 * DEG, 92 * DEG, 72 * DEG],
      ring: [72 * DEG, 94 * DEG, 74 * DEG],
      pinky: [74 * DEG, 94 * DEG, 74 * DEG],
      thumb: [48 * DEG, 54 * DEG, 32 * DEG], // Wrapped upward & inward flush onto left face of handguard
    },
    leftUnderbarrelWide: {
      index: [24 * DEG, 44 * DEG, 34 * DEG],
      middle: [28 * DEG, 48 * DEG, 38 * DEG],
      ring: [30 * DEG, 50 * DEG, 40 * DEG],
      pinky: [34 * DEG, 52 * DEG, 42 * DEG],
      thumb: [14 * DEG, 12 * DEG, 8 * DEG],
    },
    leftVertical: {
      index: [50 * DEG, 76 * DEG, 56 * DEG],
      middle: [54 * DEG, 80 * DEG, 58 * DEG],
      ring: [56 * DEG, 82 * DEG, 60 * DEG],
      pinky: [58 * DEG, 82 * DEG, 60 * DEG],
      thumb: [20 * DEG, 22 * DEG, 14 * DEG],
    },
    leftPistolCup: {
      index: [44 * DEG, 68 * DEG, 48 * DEG],
      middle: [48 * DEG, 72 * DEG, 52 * DEG],
      ring: [50 * DEG, 74 * DEG, 54 * DEG],
      pinky: [52 * DEG, 76 * DEG, 54 * DEG],
      thumb: [14 * DEG, 16 * DEG, 10 * DEG],
    },
    leftReloadMag: {
      index: [30 * DEG, 42 * DEG, 30 * DEG],
      middle: [32 * DEG, 46 * DEG, 32 * DEG],
      ring: [34 * DEG, 48 * DEG, 34 * DEG],
      pinky: [36 * DEG, 50 * DEG, 34 * DEG],
      thumb: [22 * DEG, 26 * DEG, 16 * DEG],
    },
    leftReloadBolt: {
      index: [48 * DEG, 68 * DEG, 46 * DEG],
      middle: [52 * DEG, 72 * DEG, 48 * DEG],
      ring: [54 * DEG, 70 * DEG, 46 * DEG],
      pinky: [56 * DEG, 68 * DEG, 44 * DEG],
      thumb: [30 * DEG, 34 * DEG, 20 * DEG],
    },
  } satisfies Record<string, FingerPoseSpec>;

  const _fingerAxisLive = new THREE.Vector3();
  const _fingerJointQ = new THREE.Quaternion();
  const _fingerPivotPos = new THREE.Vector3();
  const _fingerRelTmp = new THREE.Vector3();

  /**
   * Drives individual phalanx bones (proximal -> intermediate -> distal) via true FK chain
   * rotation around each knuckle pivot in soldierRoot space so flat sibling DEF-finger*
   * bones curl smoothly around the weapon grip with zero mesh detachment.
   */
  const applyFingerCurlPoses = (
    chains: FingerChainData[],
    handBone: THREE.Bone | null,
    pose: FingerPoseSpec,
    triggerPull = 0,
    blendAlpha = 1,
    skipThumb = false
  ): void => {
    if (!handBone || chains.length === 0 || !computedRoot.has(handBone)) return;
    const handDeltaQ = computedRoot.get(handBone)!.quat;
    const alpha = THREE.MathUtils.clamp(blendAlpha, 0, 1);
    const pull = THREE.MathUtils.clamp(triggerPull, 0, 1);

    for (let c = 0; c < chains.length; c++) {
      const chain = chains[c];
      if (skipThumb && chain.digit === 'thumb') continue;
      const targetTuple = pose[chain.digit];
      _fingerAxisLive.copy(chain.curlAxisRest).applyQuaternion(handDeltaQ).normalize();

      for (let i = 0; i < chain.bones.length; i++) {
        const b = chain.bones[i];
        const out = computedRoot.get(b);
        if (!out) continue;
        const targetRad =
          targetTuple[Math.min(i, 2)] +
          (chain.digit === 'index' && pull > 1e-3 ? pull * (i === 1 ? 0.42 : 0.24) : 0);
        const restRad = chain.restBends[i] ?? 0;
        const maxExtend = chain.digit === 'thumb' ? -0.35 : -0.62;
        const maxCurl = chain.digit === 'thumb' ? 1.12 : 1.65;
        const deltaRad = THREE.MathUtils.clamp(targetRad - restRad, maxExtend, maxCurl) * alpha;
        if (Math.abs(deltaRad) < 1e-4) continue;

        _fingerPivotPos.copy(out.pos);
        _fingerJointQ.setFromAxisAngle(_fingerAxisLive, deltaRad);
        out.quat.premultiply(_fingerJointQ);

        for (let k = i + 1; k < chain.bones.length; k++) {
          const childOut = computedRoot.get(chain.bones[k]);
          if (!childOut) continue;
          _fingerRelTmp.subVectors(childOut.pos, _fingerPivotPos).applyQuaternion(_fingerJointQ);
          childOut.pos.copy(_fingerPivotPos).add(_fingerRelTmp);
          childOut.quat.premultiply(_fingerJointQ);
        }
      }
    }
  };

  const _thumbDirLive = new THREE.Vector3();
  const _thumbTargetRoot = new THREE.Vector3();
  const _thumbAlignQ = new THREE.Quaternion();
  const _thumbPivot = new THREE.Vector3();
  const _thumbRel = new THREE.Vector3();

  /**
   * Aligns a thumb bone chain (proximal -> intermediate -> distal) directly in the active
   * weapon frame (+X right, +Y up, -Z forward) so both thumbs always clamp tightly against
   * the rifle grip and handguard regardless of skeleton rest-pose axis orientation.
   */
  const alignThumbChainInFrame = (
    thumbBones: THREE.Bone[],
    frameQuat: THREE.Quaternion,
    proxDirInFrame: { x: number; y: number; z: number },
    distDirInFrame: { x: number; y: number; z: number }
  ): void => {
    if (thumbBones.length < 2) return;
    for (let i = 0; i < thumbBones.length - 1; i++) {
      const baseOut = computedRoot.get(thumbBones[i]);
      const nextOut = computedRoot.get(thumbBones[i + 1]);
      if (!baseOut || !nextOut) continue;
      const spec = i === 0 ? proxDirInFrame : distDirInFrame;
      _thumbTargetRoot.set(spec.x, spec.y, spec.z).normalize().applyQuaternion(frameQuat);
      _thumbPivot.copy(baseOut.pos);
      _thumbDirLive.subVectors(nextOut.pos, baseOut.pos);
      if (_thumbDirLive.lengthSq() < 1e-8) continue;
      _thumbDirLive.normalize();
      _thumbAlignQ.setFromUnitVectors(_thumbDirLive, _thumbTargetRoot);
      baseOut.quat.premultiply(_thumbAlignQ);
      for (let k = i + 1; k < thumbBones.length; k++) {
        const childOut = computedRoot.get(thumbBones[k]);
        if (!childOut) continue;
        _thumbRel.subVectors(childOut.pos, _thumbPivot).applyQuaternion(_thumbAlignQ);
        childOut.pos.copy(_thumbPivot).add(_thumbRel);
        childOut.quat.premultiply(_thumbAlignQ);
      }
    }
  };


  // Per-weapon anatomical hand targets in weapon-aligned frame (+X right, +Y up, -Z forward)
  const HAND_POSE_TARGETS = {
    rightStandard: {
      palm: { x: -1, y: 0, z: 0 },
      finger: { x: 0, y: -0.18, z: -0.98 },
    },
    rightLauncher: {
      palm: { x: -1, y: 0, z: 0 },
      finger: { x: 0, y: 0.08, z: -0.997 },
    },
    rightPistol: {
      palm: { x: -1, y: 0, z: 0 },
      finger: { x: 0, y: -0.05, z: -0.998 },
    },
    left: {
      underbarrel: {
        palm: { x: 0.14, y: 0.99, z: 0 },
        finger: { x: 0.87, y: -0.123, z: -0.477 },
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
        palm: { x: 1, y: 0, z: 0 },
        finger: { x: 0.28, y: 0.06, z: -0.958 },
      },
      pistol_cup: {
        palm: { x: 0.94, y: 0.34, z: 0 },
        finger: { x: 0.18, y: -0.49, z: -0.85 },
      },
      jokr_left_vertical: {
        palm: { x: 1, y: 0, z: 0 },
        finger: { x: 0, y: 0.08, z: -0.997 },
      },
      reload_mag: {
        palm: { x: 1, y: 0, z: 0 },
        finger: { x: 0, y: 0.12, z: -0.993 },
      },
      reload_bolt: {
        palm: { x: 0.86, y: -0.5, z: 0 },
        finger: { x: 0.45, y: 0.1, z: -0.887 },
      },
    },
  } as const;

  const _handBasisX = new THREE.Vector3();
  const _handBasisY = new THREE.Vector3();
  const _handBasisZ = new THREE.Vector3();
  const _handBasisMat = new THREE.Matrix4();
  const _handTargetBasisQ = new THREE.Quaternion();
  const _handRelPos = new THREE.Vector3();
  const _handPoseDeltaQ = new THREE.Quaternion();
  const _handPrevDeltaQ = new THREE.Quaternion();
  const _weaponAlignedFrameQ = new THREE.Quaternion();
  const _invAlignWeaponToForward = _qAlignWeaponToForward.clone().invert();

  /**
   * Computes a pure soldierRoot-space delta quaternion that reorients `handBone` and its
   * finger/thumb subtree around the wrist pivot from its measured anatomical rest basis
   * to the desired `(palmInFrame, fingerInFrame)` orientation in `frameQuat`.
   * NOTE: Writes pure delta quaternions to `computedRoot` because `commitBone` multiplies by `restRootQuat`.
   */
  const applyHandAnatomicalOrientation = (
    basis: HandRestBasis,
    handBone: THREE.Bone | null,
    subtreeBones: THREE.Bone[],
    frameQuat: THREE.Quaternion,
    palmInFrame: { x: number; y: number; z: number },
    fingerInFrame: { x: number; y: number; z: number },
    outDeltaQ: THREE.Quaternion,
    blendAlpha = 1
  ): boolean => {
    if (!basis.hasBasis || !handBone || !restMap.has(handBone) || !computedRoot.has(handBone)) {
      return false;
    }
    const hRest = restMap.get(handBone)!;
    const hOut = computedRoot.get(handBone)!;

    _handBasisY.set(fingerInFrame.x, fingerInFrame.y, fingerInFrame.z).normalize();
    _handBasisZ.set(palmInFrame.x, palmInFrame.y, palmInFrame.z);
    _handBasisZ.addScaledVector(_handBasisY, -_handBasisZ.dot(_handBasisY));
    if (_handBasisZ.lengthSq() < 1e-6) return false;
    _handBasisZ.normalize();
    _handBasisX.crossVectors(_handBasisY, _handBasisZ).normalize();
    _handBasisMat.makeBasis(_handBasisX, _handBasisY, _handBasisZ);
    _handTargetBasisQ.setFromRotationMatrix(_handBasisMat).premultiply(frameQuat);

    outDeltaQ.copy(_handTargetBasisQ).multiply(basis.invRestBasisQuat);
    const alpha = THREE.MathUtils.clamp(blendAlpha, 0, 1);
    if (alpha < 1) {
      _handPrevDeltaQ.copy(hOut.quat);
      outDeltaQ.copy(_handPrevDeltaQ).slerp(outDeltaQ, alpha);
    }

    hOut.quat.copy(outDeltaQ);
    for (let i = 0; i < subtreeBones.length; i++) {
      const fb = subtreeBones[i];
      const st = restMap.get(fb);
      const out = computedRoot.get(fb);
      if (!st || !out) continue;
      _handRelPos.subVectors(st.restRootPos, hRest.restRootPos).applyQuaternion(outDeltaQ);
      out.pos.copy(hOut.pos).add(_handRelPos);
      out.quat.copy(outDeltaQ);
    }
    return true;
  };

  // Track latest shoulder-mounted Javelin transform in soldierRoot local space
  const _jokrMountLocalPos = new THREE.Vector3(0.205, 1.518, -0.145);
  const _jokrMountLocalQuat = new THREE.Quaternion();
  // SHEET 02 OF 03: Symmetric side-by-side CLU dual handgrip yoke (345mm outer grip span)
  const _jokrDefaultRightGrip = new THREE.Vector3(0.032, -0.088, -0.135);
  const _jokrDefaultLeftGrip = new THREE.Vector3(-0.228, -0.088, -0.135);
  const _jokrPitchQ = new THREE.Quaternion();
  const _jokrYawQ = new THREE.Quaternion();
  const _jokrRightGripTiltQ = new THREE.Quaternion().setFromEuler(
    new THREE.Euler(-0.26, 0.26, 0, 'YXZ')
  );
  const _jokrLeftGripTiltQ = new THREE.Quaternion().setFromEuler(
    new THREE.Euler(-0.26, -0.26, 0, 'YXZ')
  );
  const _jokrIkPoleR = new THREE.Vector3(0.64, -0.74, 0.20);
  const _jokrIkPoleL = new THREE.Vector3(-0.64, -0.74, 0.20);
  const _jokrRightHandQuatDelta = new THREE.Quaternion();
  const _jokrLeftHandQuatDelta = new THREE.Quaternion();
  const _jokrThumbUpQ = new THREE.Quaternion();
  const _jokrMountUp = new THREE.Vector3();
  const _jokrThumbCurDir = new THREE.Vector3();
  const _jokrThumbPivot = new THREE.Vector3();
  const _jokrFingerRel = new THREE.Vector3();
  const _jokrRightHandTarget = new THREE.Vector3();
  const _jokrLeftHandTarget = new THREE.Vector3();
  const _jokrTubeCenterOffset = new THREE.Vector3(0, 0.056, 0);
  let jokrMountValid = false;
  const _scarMountLocalPos = new THREE.Vector3();
  const _scarMountLocalQuat = new THREE.Quaternion();
  const _scarPistolGripLocal = new THREE.Vector3(0, -0.056, 0.088);
  const _scarGripWorldOffset = new THREE.Vector3();
  const _scarAlignInvQ = new THREE.Quaternion();
  const _scarIkPoleR = new THREE.Vector3(0.62, -0.76, 0.16);
  const _scarIkPoleL = new THREE.Vector3(-0.42, -0.88, 0.04);
  const _customLeftTargetRoot = new THREE.Vector3();
  const _customLeftDelta = new THREE.Vector3();
  const _activePoleR = new THREE.Vector3(0.62, -0.76, 0.16);
  const _activePoleL = new THREE.Vector3(-0.42, -0.88, 0.04);
  const _activeRightGripLocal = new THREE.Vector3(0, -0.056, 0.088);
  const _classMagwellOffset = new THREE.Vector3();
  const _classChargeOffset = new THREE.Vector3();
  const _classForegripOffset = new THREE.Vector3();
  // Lowered forward tactical low-ready carry (muzzle ~20° left, ~18° down) so buttstock clears chest & right forearm with comfortable L-arm reach
  const _idleReadyPitchQ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -0.30);
  const _idleReadyYawQ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.34);
  const _idleReadyTargetQuat = new THREE.Quaternion();
  const _idleReadyWeaponQuat = new THREE.Quaternion();
  const _idleReadyDeltaQ = new THREE.Quaternion();
  const _clavRestDir = new THREE.Vector3();
  const _clavTargetDir = new THREE.Vector3();
  const _clavFullSwingQ = new THREE.Quaternion();
  const _clavDeltaQ = new THREE.Quaternion();
  const _clavIdentityQ = new THREE.Quaternion();
  const _clavOffset = new THREE.Vector3();
  let scarMountValid = false;

  // Lightweight procedural FN SCAR magazine meshes (held fresh mag + world-space dropped empty mags)
  const magBodyGeo = new THREE.BoxGeometry(0.028, 0.128, 0.062);
  const magLowerGeo = new THREE.BoxGeometry(0.028, 0.056, 0.062);
  const magBaseGeo = new THREE.BoxGeometry(0.032, 0.016, 0.068);
  const magTanMat = new THREE.MeshStandardMaterial({
    color: 0xb69c72,
    roughness: 0.72,
    metalness: 0.15,
  });
  const magDarkMat = new THREE.MeshStandardMaterial({
    color: 0x26292e,
    roughness: 0.65,
    metalness: 0.35,
  });
  const buildScarMagMesh = (name: string): THREE.Group => {
    const g = new THREE.Group();
    g.name = name;
    const upper = new THREE.Mesh(magBodyGeo, magTanMat);
    upper.position.set(0, -0.024, 0);
    upper.castShadow = false;
    const lower = new THREE.Mesh(magLowerGeo, magTanMat);
    lower.position.set(0, -0.105, -0.008);
    lower.rotation.x = 0.18;
    lower.castShadow = false;
    const base = new THREE.Mesh(magBaseGeo, magDarkMat);
    base.position.set(0, -0.132, -0.014);
    base.rotation.x = 0.18;
    g.add(upper, lower, base);
    g.visible = false;
    return g;
  };

  const heldReloadMag = buildScarMagMesh('lowPolyHeldReloadMag');
  soldierRoot.add(heldReloadMag);

  interface DroppedMagState {
    group: THREE.Group;
    vel: THREE.Vector3;
    angVel: THREE.Vector3;
    active: boolean;
    life: number;
    maxLife: number;
    floorY: number;
    halfH: number;
  }
  const droppedMagPool: DroppedMagState[] = [
    {
      group: buildScarMagMesh('lowPolyDroppedMag0'),
      vel: new THREE.Vector3(),
      angVel: new THREE.Vector3(),
      active: false,
      life: 0,
      maxLife: 3.4,
      floorY: 0,
      halfH: 0.032,
    },
    {
      group: buildScarMagMesh('lowPolyDroppedMag1'),
      vel: new THREE.Vector3(),
      angVel: new THREE.Vector3(),
      active: false,
      life: 0,
      maxLife: 3.4,
      floorY: 0,
      halfH: 0.032,
    },
  ];
  let droppedMagCursor = 0;
  let reloadDropSpawned = false;
  let magHiddenForReload = false;

  const ensureDropParent = (grp: THREE.Group): THREE.Object3D => {
    const desiredParent = soldierRoot.parent ?? soldierRoot;
    if (grp.parent !== desiredParent) {
      desiredParent.add(grp);
    }
    return desiredParent;
  };

  const spawnDroppedMagazine = (
    rootSpacePos: THREE.Vector3,
    rootSpaceQuat: THREE.Quaternion,
    floorY: number
  ) => {
    const slot = droppedMagPool[droppedMagCursor];
    droppedMagCursor = (droppedMagCursor + 1) % droppedMagPool.length;
    const parent = ensureDropParent(slot.group);

    // Compute world transform of released magazine from soldierRoot space
    _tmpSpawnWorldPos.copy(rootSpacePos).applyQuaternion(_rootWorldQuat).add(_rootWorldPos);
    _tmpSpawnWorldQuat.copy(_rootWorldQuat).multiply(rootSpaceQuat);

    if (parent !== soldierRoot && parent.parent) {
      parent.updateMatrixWorld(true);
      _tmpDropParentInvMat.copy(parent.matrixWorld).invert();
      parent.getWorldQuaternion(_tmpDropParentInvQuat).invert();
      slot.group.position.copy(_tmpSpawnWorldPos).applyMatrix4(_tmpDropParentInvMat);
      slot.group.quaternion.copy(_tmpDropParentInvQuat).multiply(_tmpSpawnWorldQuat);
    } else if (parent === soldierRoot) {
      slot.group.position.copy(rootSpacePos);
      slot.group.quaternion.copy(rootSpaceQuat);
    } else {
      slot.group.position.copy(_tmpSpawnWorldPos);
      slot.group.quaternion.copy(_tmpSpawnWorldQuat);
    }
    slot.group.scale.setScalar(1);
    slot.group.visible = true;
    slot.active = true;
    slot.life = slot.maxLife;
    slot.floorY = Number.isFinite(floorY) ? floorY : _rootWorldPos.y;
    // Gentle outward-left downward toss from soldier's left hand
    _tmpSpawnVel.set(-0.42, -0.45, -0.18).applyQuaternion(_rootWorldQuat);
    slot.vel.copy(_tmpSpawnVel);
    slot.angVel.set(2.4, -1.8, 3.1);
  };

  const stepDroppedMagazines = (dt: number, currentFloorY: number) => {
    if (dt <= 0) return;
    const safeDt = Math.min(dt, 0.05);
    for (let i = 0; i < droppedMagPool.length; i++) {
      const m = droppedMagPool[i];
      if (!m.active) continue;
      m.life -= safeDt;
      if (m.life <= 0) {
        m.active = false;
        m.group.visible = false;
        continue;
      }
      const floorLimit = Math.min(m.floorY, currentFloorY) + m.halfH;
      m.vel.y -= 9.8 * safeDt;
      m.group.position.addScaledVector(m.vel, safeDt);
      m.group.rotation.x += m.angVel.x * safeDt;
      m.group.rotation.y += m.angVel.y * safeDt;
      m.group.rotation.z += m.angVel.z * safeDt;
      if (m.group.position.y <= floorLimit) {
        m.group.position.y = floorLimit;
        if (m.vel.y < -0.45) {
          m.vel.y = Math.abs(m.vel.y) * 0.22;
          m.vel.x *= 0.42;
          m.vel.z *= 0.42;
          m.angVel.multiplyScalar(0.32);
        } else {
          m.vel.set(0, 0, 0);
          m.angVel.set(0, 0, 0);
        }
      }
      // Subtle shrink-out fade in final 0.4s so magazines disappear cleanly
      if (m.life < 0.4) {
        m.group.scale.setScalar(Math.max(0.01, m.life / 0.4));
      }
    }
  };

  // Foot/toe sole offsets measured from standing rest height down to Y=0
  const footRestBones = [byRole.leftFoot, byRole.leftToes, byRole.rightFoot, byRole.rightToes].filter(
    Boolean
  ) as THREE.Bone[];

  let aimAlpha = 0;
  let reloadBlend = 0;

  const resetToRestPose = () => {
    aimAlpha = 0;
    reloadBlend = 0;
    reloadDropSpawned = false;
    magHiddenForReload = false;
    heldReloadMag.visible = false;
    for (let i = 0; i < droppedMagPool.length; i++) {
      droppedMagPool[i].active = false;
      droppedMagPool[i].group.visible = false;
      droppedMagPool[i].group.scale.setScalar(1);
    }
    for (let i = 0; i < allTrackedBones.length; i++) {
      const b = allTrackedBones[i];
      const st = restMap.get(b)!;
      b.position.copy(st.restLocalPos);
      b.quaternion.copy(st.restLocalQuat);
    }
    if (weaponMagBone && weaponMagRestScale) {
      weaponMagBone.scale.copy(weaponMagRestScale);
    }
    if (weaponBoltBone && weaponBoltRestLocalPos && weaponBoltRestLocalQuat) {
      weaponBoltBone.position.copy(weaponBoltRestLocalPos);
      weaponBoltBone.quaternion.copy(weaponBoltRestLocalQuat);
    }
    smoothDirFwd = 1;
    smoothDirRight = 0;
    prevLocalFwdVel = 0;
    prevLocalRightVel = 0;
    smoothAccelFwd = 0;
    smoothAccelRight = 0;
    smoothYawRate = 0;
    airborneBlend = 0;
    airTime = 0;
    wasGrounded = true;
    landDip = 0;
    landDipVel = 0;
    soldierRoot.updateMatrixWorld(true);
  };

  const dispose = () => {
    heldReloadMag.parent?.remove(heldReloadMag);
    for (let i = 0; i < droppedMagPool.length; i++) {
      const grp = droppedMagPool[i].group;
      grp.parent?.remove(grp);
      droppedMagPool[i].active = false;
    }
    magBodyGeo.dispose();
    magLowerGeo.dispose();
    magBaseGeo.dispose();
    magTanMat.dispose();
    magDarkMat.dispose();
  };

  // Scratch FK state (zero allocations per frame)
  const _rightAxis = new THREE.Vector3(1, 0, 0);
  const _upAxis = new THREE.Vector3(0, 1, 0);
  const _forwardAxis = new THREE.Vector3(0, 0, 1);
  const _pelvisRot = new THREE.Quaternion();
  const _pelvisRollRot = new THREE.Quaternion();
  const _pelvisHipDropQ = new THREE.Quaternion();
  const _spineDelta = new THREE.Quaternion();
  const _spineYawDelta = new THREE.Quaternion();
  const _spineRollDelta = new THREE.Quaternion();
  const _chestDelta = new THREE.Quaternion();
  const _chestYawDelta = new THREE.Quaternion();
  const _chestRollDelta = new THREE.Quaternion();
  const _neckDelta = new THREE.Quaternion();
  const _headDelta = new THREE.Quaternion();
  const _headYawDelta = new THREE.Quaternion();
  const _headRollDelta = new THREE.Quaternion();
  const _footYawQ = new THREE.Quaternion();
  const _mocapFrame = createEmptyRunMocapFrame();
  const _walkMocapFrame = createEmptyRunMocapFrame();
  const _mocapSegQ = new THREE.Quaternion();
  const _mocapRestDir = new THREE.Vector3();
  const _mocapSegOffset = new THREE.Vector3();
  const _weaponLevelDelta = new THREE.Quaternion();
  const _recoilYawDelta = new THREE.Quaternion();
  const _rightShoulderAddDelta = new THREE.Quaternion();
  // Persistent CoD-style locomotion state (directional gait, momentum, turn banking, jump/land shock)
  let smoothDirFwd = 1;
  let smoothDirRight = 0;
  let prevLocalFwdVel = 0;
  let prevLocalRightVel = 0;
  let smoothAccelFwd = 0;
  let smoothAccelRight = 0;
  let smoothYawRate = 0;
  let airborneBlend = 0;
  let airTime = 0;
  let wasGrounded = true;
  let landDip = 0;
  let landDipVel = 0;
  const _hipWeaponQuat = new THREE.Quaternion();
  const _adsWeaponTargetQuat = new THREE.Quaternion();
  const _adsPitchQ = new THREE.Quaternion();
  const _adsYawQ = new THREE.Quaternion();
  const _adsTargetLocalPos = new THREE.Vector3();
  const _adsShoulderOrigin = new THREE.Vector3();
  const _adsTargetDir = new THREE.Vector3();
  const _upperWeaponQuat = new THREE.Quaternion();
  const _recoilShiftPos = new THREE.Vector3();
  const _adsButtTarget = new THREE.Vector3();
  const _hipButtPos = new THREE.Vector3();
  const _curButtPos = new THREE.Vector3();
  const _ikTargetDir = new THREE.Vector3();
  const _ikBendDir = new THREE.Vector3();
  const _ikPoleDir = new THREE.Vector3();
  const _ikElbowPos = new THREE.Vector3();
  const _ikUpperDir = new THREE.Vector3();
  const _ikForeDir = new THREE.Vector3();
  const _ikPoleR = new THREE.Vector3(0.65, -0.75, 0.12);
  const _ikPoleL = new THREE.Vector3(-0.45, -0.88, 0.05);
  const _swayQuat = new THREE.Quaternion();
  const _swayPitchQ = new THREE.Quaternion();
  const _swayYawQ = new THREE.Quaternion();
  const _swayRollQ = new THREE.Quaternion();
  const _swayPos = new THREE.Vector3();
  const _reloadWeaponDeltaQ = new THREE.Quaternion();
  const _reloadPitchQ = new THREE.Quaternion();
  const _reloadYawQ = new THREE.Quaternion();
  const _reloadRollQ = new THREE.Quaternion();
  const _reloadWeaponOffset = new THREE.Vector3();
  const _reloadWeaponTargetQuat = new THREE.Quaternion();
  const _reloadButtTarget = new THREE.Vector3();
  const _reloadMagwellRoot = new THREE.Vector3();
  const _reloadMagDropEndRoot = new THREE.Vector3();
  const _reloadPouchRoot = new THREE.Vector3();
  const _reloadChargeRoot = new THREE.Vector3();
  const _reloadForegripRoot = new THREE.Vector3();
  const _reloadLeftHandPos = new THREE.Vector3();
  const _reloadHandOrigPos = new THREE.Vector3();
  const _reloadHandDelta = new THREE.Vector3();
  const _reloadMagPosePos = new THREE.Vector3();
  const _reloadMagPoseQuat = new THREE.Quaternion();
  const _reloadMagTiltQ = new THREE.Quaternion();
  const _weaponAlignDeltaQ = new THREE.Quaternion();
  const _tmpSpawnWorldPos = new THREE.Vector3();
  const _tmpSpawnWorldQuat = new THREE.Quaternion();
  const _tmpSpawnVel = new THREE.Vector3();
  const _tmpDropParentInvMat = new THREE.Matrix4();
  const _tmpDropParentInvQuat = new THREE.Quaternion();
  const _thighRot = new THREE.Quaternion();
  const _thighSpreadQ = new THREE.Quaternion();
  const _kneeRot = new THREE.Quaternion();
  const _footRot = new THREE.Quaternion();
  const _legBaseQuat = new THREE.Quaternion();
  const _tmpQ1 = new THREE.Quaternion();
  const _tmpQ2 = new THREE.Quaternion();
  const _tmpV1 = new THREE.Vector3();
  const _tmpV2 = new THREE.Vector3();
  const _parentWorldPos = new THREE.Vector3();
  const _parentWorldQuat = new THREE.Quaternion();
  const _invParentWorldQuat = new THREE.Quaternion();
  const _parentInvMat = new THREE.Matrix4();
  const _targetWorldPos = new THREE.Vector3();
  const _targetWorldQuat = new THREE.Quaternion();
  const _pelvisXform: RigidTransform = { pos: new THREE.Vector3(), quat: new THREE.Quaternion() };
  const _spineXform: RigidTransform = { pos: new THREE.Vector3(), quat: new THREE.Quaternion() };
  const _chestXform: RigidTransform = { pos: new THREE.Vector3(), quat: new THREE.Quaternion() };
  const _neckXform: RigidTransform = { pos: new THREE.Vector3(), quat: new THREE.Quaternion() };
  const _thighLXform: RigidTransform = { pos: new THREE.Vector3(), quat: new THREE.Quaternion() };
  const _kneeLXform: RigidTransform = { pos: new THREE.Vector3(), quat: new THREE.Quaternion() };
  const _footLXform: RigidTransform = { pos: new THREE.Vector3(), quat: new THREE.Quaternion() };
  const _toesLXform: RigidTransform = { pos: new THREE.Vector3(), quat: new THREE.Quaternion() };
  const _thighRXform: RigidTransform = { pos: new THREE.Vector3(), quat: new THREE.Quaternion() };
  const _kneeRXform: RigidTransform = { pos: new THREE.Vector3(), quat: new THREE.Quaternion() };
  const _footRXform: RigidTransform = { pos: new THREE.Vector3(), quat: new THREE.Quaternion() };
  const _toesRXform: RigidTransform = { pos: new THREE.Vector3(), quat: new THREE.Quaternion() };
  const _identityXform: RigidTransform = { pos: new THREE.Vector3(), quat: new THREE.Quaternion() };

  // Store computed root-space transforms for each bone before committing to local transforms.
  // Always initialize from each bone's restRootPos/restRootQuat so no bone can ever default to (0,0,0).
  const computedRoot = new Map<THREE.Bone, RigidTransform>();
  const allocateXform = (bone: THREE.Bone | undefined) => {
    if (!bone || computedRoot.has(bone)) return;
    const st = restMap.get(bone);
    computedRoot.set(bone, {
      pos: st ? st.restRootPos.clone() : new THREE.Vector3(),
      quat: new THREE.Quaternion(),
    });
  };
  for (const b of allTrackedBones) allocateXform(b);

  /**
   * Computes a child bone's rigid root-space transform when its virtual parent rotates
   * from rest to `parentDelta` (moving pivot by `parentShiftPos`).
   */
  const computeChildFromPivot = (
    childRest: BoneRestState,
    pivotRestPos: THREE.Vector3,
    pivotCurPos: THREE.Vector3,
    parentTotalDeltaQuat: THREE.Quaternion,
    localAdditionalDeltaQuat: THREE.Quaternion | null,
    out: RigidTransform
  ) => {
    _tmpV1.subVectors(childRest.restRootPos, pivotRestPos).applyQuaternion(parentTotalDeltaQuat);
    out.pos.copy(pivotCurPos).add(_tmpV1);
    if (localAdditionalDeltaQuat) {
      out.quat.copy(localAdditionalDeltaQuat).multiply(parentTotalDeltaQuat);
    } else {
      out.quat.copy(parentTotalDeltaQuat);
    }
  };

  /**
   * Writes a computed bone transform (given as root-space position + total delta quaternion
   * on top of restRootQuat) into `bone.position` and `bone.quaternion` relative to its real parent.
   */
  const commitBone = (bone: THREE.Bone, xform: RigidTransform, extraShiftY: number) => {
    const rest = restMap.get(bone);
    if (!rest) return;
    // Target transform in soldierRoot space
    _tmpV2.set(xform.pos.x, xform.pos.y + extraShiftY, xform.pos.z);
    _tmpQ2.copy(xform.quat).multiply(rest.restRootQuat);

    // Convert soldierRoot space -> world space
    _targetWorldPos.copy(_tmpV2).applyQuaternion(_rootWorldQuat).add(_rootWorldPos);
    _targetWorldQuat.copy(_rootWorldQuat).multiply(_tmpQ2);

    const parent = bone.parent;
    if (parent) {
      parent.updateMatrixWorld(false);
      parent.getWorldPosition(_parentWorldPos);
      parent.getWorldQuaternion(_parentWorldQuat);
      _parentInvMat.copy(parent.matrixWorld).invert();
      _invParentWorldQuat.copy(_parentWorldQuat).invert();
      bone.position.copy(_targetWorldPos).applyMatrix4(_parentInvMat);
      bone.quaternion.copy(_invParentWorldQuat).multiply(_targetWorldQuat);
    } else {
      bone.position.copy(_targetWorldPos);
      bone.quaternion.copy(_targetWorldQuat);
    }
    bone.updateMatrixWorld(false);
  };

  // Compute topological depth so hierarchical parents are always written before children
  const boneDepth = (b: THREE.Bone): number => {
    let d = 0;
    let cur = b.parent;
    while (cur && cur !== soldierRoot) {
      d += 1;
      cur = cur.parent;
    }
    return d;
  };
  const commitOrder = [...allTrackedBones].sort((a, b) => boneDepth(a) - boneDepth(b));

  const _pelvisRestPos = byRole.pelvis ? restMap.get(byRole.pelvis)!.restRootPos : new THREE.Vector3(0, 0.85, 0);
  const pelvisRestY = _pelvisRestPos.y > 0.2 ? _pelvisRestPos.y : 0.85;

  // Measure each leg's rest abduction angle from (knee.x - thigh.x) / (thigh.y - knee.y)
  // so we can clamp total spread precisely to ±LEG_ABDUCTION_RAD (0.04 rad) regardless of model A-pose width.
  const computeRestAbduction = (thigh?: THREE.Bone, knee?: THREE.Bone): number => {
    if (!thigh || !knee) return 0;
    const t = restMap.get(thigh)!.restRootPos;
    const k = restMap.get(knee)!.restRootPos;
    const dy = t.y - k.y;
    if (dy < 0.05) return 0;
    return Math.atan2(k.x - t.x, dy);
  };
  const restAbductionL = computeRestAbduction(byRole.leftThigh, byRole.leftKnee);
  const restAbductionR = computeRestAbduction(byRole.rightThigh, byRole.rightKnee);
  // Left leg sits on -X (target -LEG_ABDUCTION_RAD); Right leg sits on +X (target +LEG_ABDUCTION_RAD).
  // Around +Z axis, positive angle tilts downward leg toward +X, negative toward -X.
  const abductionFixL = -LEG_ABDUCTION_RAD - restAbductionL;
  const abductionFixR = LEG_ABDUCTION_RAD - restAbductionR;

  const update = (input: LowPolyProceduralAnimInput) => {
    if (!hasRigBones) return;
    refreshRootFrame();

    // Always restore optional weapon mag/bolt local rest transforms before computing this frame
    if (weaponMagBone && weaponMagRestScale) {
      weaponMagBone.scale.copy(weaponMagRestScale);
    }
    if (
      weaponBoltBone &&
      !computedRoot.has(weaponBoltBone) &&
      weaponBoltRestLocalPos &&
      weaponBoltRestLocalQuat
    ) {
      weaponBoltBone.position.copy(weaponBoltRestLocalPos);
      weaponBoltBone.quaternion.copy(weaponBoltRestLocalQuat);
    }

    const crouch = THREE.MathUtils.clamp(input.crouchBlend, 0, 1);
    const prone = THREE.MathUtils.clamp(input.proneBlend, 0, 1);
    const standWeight = Math.max(0, 1 - prone);
    const speed = Number.isFinite(input.speed) ? input.speed : 0;
    const isMoving = speed >= 0.05 && input.isGrounded && !input.isDead && prone < 0.5;
    const moveWeight = isMoving ? THREE.MathUtils.clamp((speed - 0.05) / 0.85, 0, 1) : 0;
    const sprintFactor = input.isSprinting
      ? THREE.MathUtils.clamp((speed - 2.6) / 2.8, 0.45, 1)
      : THREE.MathUtils.clamp((speed - 3.6) / 2.4, 0, 1);

    const dt = Number.isFinite(input.delta) ? Math.max(0, input.delta) : 0;
    const phase = Number.isFinite(input.stridePhase) ? input.stridePhase : 0;
    const clampedPitch = THREE.MathUtils.clamp(input.aimPitch, -0.45, 0.45);
    if (input.isAiming !== undefined) {
      aimAlpha = THREE.MathUtils.lerp(
        aimAlpha,
        input.isAiming ? 1 : 0,
        THREE.MathUtils.clamp(dt * ADS_LERP_SPEED, 0, 1)
      );
    } else {
      aimAlpha = THREE.MathUtils.clamp(input.aimBlend ?? 0, 0, 1);
    }
    const aimBlend = aimAlpha;
    const rawReload =
      input.reloadProgress !== undefined && input.reloadProgress !== null && Number.isFinite(input.reloadProgress)
        ? THREE.MathUtils.clamp(input.reloadProgress, 0, 1)
        : null;
    const isReloading = rawReload !== null && !input.isDead;
    if (rawReload === null) {
      reloadDropSpawned = false;
      magHiddenForReload = false;
      reloadBlend = dt > 0 ? THREE.MathUtils.lerp(reloadBlend, 0, 1 - Math.exp(-14 * dt)) : 0;
      if (reloadBlend < 1e-3) reloadBlend = 0;
    } else {
      // Smooth calm ramp-in (0.00->0.10) and ramp-out (0.88->1.00) synced directly to reloadProgress
      const easeIn = THREE.MathUtils.clamp(rawReload / 0.1, 0, 1);
      const easeOut = THREE.MathUtils.clamp((1 - rawReload) / 0.12, 0, 1);
      const sIn = easeIn * easeIn * (3 - 2 * easeIn);
      const sOut = easeOut * easeOut * (3 - 2 * easeOut);
      reloadBlend = Math.min(sIn, sOut);
    }
    const elapsedSec = Number.isFinite(input.elapsed) ? (input.elapsed as number) : 0;
    const currentFloorY = Number.isFinite(input.floorY) ? (input.floorY as number) : _rootWorldPos.y;
    stepDroppedMagazines(dt, currentFloorY);

    const swayScale = 1 - aimBlend * 0.92;
    const reloadSwayDamp = 1 - reloadBlend * 0.7;
    const leanScale = 1 - aimBlend;
    const recoil = THREE.MathUtils.clamp(input.recoilOffset ?? 0, -0.02, 0.14);
    const recoilZ = THREE.MathUtils.clamp(input.recoilOffsetZ ?? 0, -0.14, 0.04);
    const recoilPitchX = THREE.MathUtils.clamp(input.recoilPitchX ?? 0, -0.06, 0.16);
    const recoilYawY = THREE.MathUtils.clamp(input.recoilYawY ?? 0, -0.05, 0.05);

    // -------------------------------------------------------------------------
    // 0b. Directional momentum, turn banking, airborne tuck & landing shock
    // -------------------------------------------------------------------------
    const hasDirVelInput =
      Number.isFinite(input.forwardVel) || Number.isFinite(input.rightVel);
    const rawFwdVel = Number.isFinite(input.forwardVel) ? (input.forwardVel as number) : speed;
    const rawRightVel = Number.isFinite(input.rightVel) ? (input.rightVel as number) : 0;
    if (hasDirVelInput && speed >= 0.05) {
      const invSpd = 1 / Math.max(speed, 1e-4);
      const tgtFwd = THREE.MathUtils.clamp(rawFwdVel * invSpd, -1, 1);
      const tgtRight = THREE.MathUtils.clamp(rawRightVel * invSpd, -1, 1);
      const dirAlpha = dt > 0 ? 1 - Math.exp(-10 * dt) : 1;
      smoothDirFwd = THREE.MathUtils.lerp(smoothDirFwd, tgtFwd, dirAlpha);
      smoothDirRight = THREE.MathUtils.lerp(smoothDirRight, tgtRight, dirAlpha);
    } else if (dt > 0 && !hasDirVelInput) {
      smoothDirFwd = 1;
      smoothDirRight = 0;
    }
    const dirLen = Math.hypot(smoothDirFwd, smoothDirRight);
    const unitFwd = dirLen > 1e-3 ? smoothDirFwd / dirLen : 1;
    const unitRight = dirLen > 1e-3 ? smoothDirRight / dirLen : 0;
    const backpedalBlend =
      hasDirVelInput && moveWeight > 0.01
        ? THREE.MathUtils.clamp((-unitFwd - 0.15) / 0.85, 0, 1) * moveWeight
        : 0;
    const strafeSigned =
      hasDirVelInput && moveWeight > 0.01 ? unitRight * moveWeight : 0;
    const strafeAbs = Math.abs(strafeSigned);

    // Smooth acceleration/deceleration inertia (start burst / braking settle)
    if (dt > 1e-4 && hasDirVelInput) {
      const rawAccelF = THREE.MathUtils.clamp((rawFwdVel - prevLocalFwdVel) / dt, -18, 18);
      const rawAccelR = THREE.MathUtils.clamp((rawRightVel - prevLocalRightVel) / dt, -18, 18);
      const accAlpha = 1 - Math.exp(-8 * dt);
      smoothAccelFwd = THREE.MathUtils.lerp(smoothAccelFwd, rawAccelF, accAlpha);
      smoothAccelRight = THREE.MathUtils.lerp(smoothAccelRight, rawAccelR, accAlpha);
      prevLocalFwdVel = rawFwdVel;
      prevLocalRightVel = rawRightVel;
    } else if (dt > 1e-4) {
      const decay = 1 - Math.exp(-10 * dt);
      smoothAccelFwd *= 1 - decay;
      smoothAccelRight *= 1 - decay;
      prevLocalFwdVel = rawFwdVel;
      prevLocalRightVel = rawRightVel;
    }

    const rawYawRate = Number.isFinite(input.yawRate)
      ? THREE.MathUtils.clamp(input.yawRate as number, -6, 6)
      : 0;
    smoothYawRate =
      dt > 0 ? THREE.MathUtils.lerp(smoothYawRate, rawYawRate, 1 - Math.exp(-10 * dt)) : rawYawRate;

    // Airborne tuck + spring-damped landing impact compression
    const isAirNow = (!input.isGrounded || Boolean(input.isJumping)) && !input.isDead && prone < 0.5;
    if (isAirNow) {
      airTime = Math.min(airTime + dt, 2.5);
      airborneBlend =
        dt > 0 ? THREE.MathUtils.lerp(airborneBlend, 1, 1 - Math.exp(-12 * dt)) : 1;
    } else {
      if (!wasGrounded && input.isGrounded && airTime > 0.08 && !input.isDead && prone < 0.5) {
        const impactScale = THREE.MathUtils.clamp((airTime - 0.08) / 0.55, 0.3, 1.0);
        landDipVel += impactScale * 2.2;
      }
      airTime = 0;
      airborneBlend =
        dt > 0 ? THREE.MathUtils.lerp(airborneBlend, 0, 1 - Math.exp(-22 * dt)) : 0;
    }
    wasGrounded = Boolean(input.isGrounded) && !Boolean(input.isJumping);
    if (dt > 0) {
      const landSpring = -110 * landDip - 15 * landDipVel;
      landDipVel += landSpring * dt;
      landDip = THREE.MathUtils.clamp(landDip + landDipVel * dt, 0, 0.14);
      if (landDip < 1e-4 && Math.abs(landDipVel) < 1e-3) {
        landDip = 0;
        landDipVel = 0;
      }
    }

    // Alive idle breathing & subtle weight shift (suppressed on zero-elapsed snapshots & full ADS)
    const idleWeight = (1 - moveWeight) * standWeight * (1 - airborneBlend) * (1 - aimBlend * 0.85);
    const hasElapsed = elapsedSec > 0;
    const breathWave = hasElapsed ? Math.sin(elapsedSec * 1.75) : 0;
    const idleShiftWave = hasElapsed ? Math.sin(elapsedSec * 0.62) : 0;
    const idleShiftX = idleShiftWave * 0.0085 * idleWeight * (1 - crouch * 0.5);
    const idleShiftRoll = -idleShiftWave * 0.016 * idleWeight * (1 - crouch * 0.5);
    const idleBreathPitch = breathWave * 0.011 * idleWeight;

    // Previous hosted Mixamo FBX locomotion suite from GitHub
    // (Rifle Run, Rifle Walk, Rifle Aiming Idle, Idle Crouching, Rifle Crouch Walk, Prone Idle).
    const runMocap = getCachedRunMocapData();
    const walkMocap = getCachedWalkMocapData();
    const aimIdleMocap = getCachedAimIdleMocapData();
    const crouchIdleMocap = getCachedCrouchIdleMocapData();
    const crouchWalkMocap = getCachedCrouchWalkMocapData();
    const proneIdleMocap = getCachedProneIdleMocapData();

    const forwardLocomotionMask =
      moveWeight *
      standWeight *
      (1 - crouch) *
      (1 - prone) *
      (1 - aimBlend) *
      (1 - backpedalBlend) *
      (1 - strafeAbs * 0.85) *
      (1 - airborneBlend);
    const crouchMask =
      crouch *
      standWeight *
      (1 - prone) *
      (1 - aimBlend) *
      (1 - airborneBlend);
    const standIdleMask =
      (1 - crouch) *
      (1 - moveWeight) *
      standWeight *
      (1 - prone) *
      (1 - airborneBlend) *
      (1 - reloadBlend);

    const wRun = runMocap ? sprintFactor * forwardLocomotionMask : 0;
    const wWalk = walkMocap ? (1 - sprintFactor) * forwardLocomotionMask : 0;
    const wCrouchWalk = crouchWalkMocap ? moveWeight * crouchMask * (1 - backpedalBlend) : 0;
    const wCrouchIdle = crouchIdleMocap ? (1 - moveWeight) * crouchMask : 0;
    const wAimIdle = aimIdleMocap ? standIdleMask * 0.88 : 0;
    const wProneIdle = proneIdleMocap ? prone * (1 - airborneBlend) * 0.72 : 0;

    const totalMocapW = wRun + wWalk + wCrouchWalk + wCrouchIdle + wAimIdle + wProneIdle;
    const mocapRunWeight = Math.min(1, totalMocapW);
    const mocapRunRatio = totalMocapW > 1e-4 ? wRun / totalMocapW : 0;
    const mocapWalkOnlyWeight = wWalk;
    let mocapBobScale = 0;
    let mocapPitchScale = 0;

    if (totalMocapW > 1e-4) {
      let accW = 0;
      const blendSample = (
        data: NonNullable<ReturnType<typeof getCachedRunMocapData>>,
        samplePhase: number,
        weight: number,
        bobMul: number,
        pitchMul: number
      ) => {
        if (weight <= 1e-4) return;
        sampleRunMocapFrame(data, samplePhase, _walkMocapFrame);
        if (accW <= 1e-4) {
          _mocapFrame.pelvisBobY = _walkMocapFrame.pelvisBobY;
          _mocapFrame.pelvisSwayX = _walkMocapFrame.pelvisSwayX;
          _mocapFrame.pelvisYaw = _walkMocapFrame.pelvisYaw;
          _mocapFrame.pelvisRoll = _walkMocapFrame.pelvisRoll;
          _mocapFrame.torsoPitch = _walkMocapFrame.torsoPitch;
          _mocapFrame.torsoYaw = _walkMocapFrame.torsoYaw;
          _mocapFrame.torsoRoll = _walkMocapFrame.torsoRoll;
          _mocapFrame.headPitchOffset = _walkMocapFrame.headPitchOffset;
          _mocapFrame.thighDirL.copy(_walkMocapFrame.thighDirL);
          _mocapFrame.thighDirR.copy(_walkMocapFrame.thighDirR);
          _mocapFrame.shinDirL.copy(_walkMocapFrame.shinDirL);
          _mocapFrame.shinDirR.copy(_walkMocapFrame.shinDirR);
          _mocapFrame.footDirL.copy(_walkMocapFrame.footDirL);
          _mocapFrame.footDirR.copy(_walkMocapFrame.footDirR);
          mocapBobScale = bobMul;
          mocapPitchScale = pitchMul;
          accW = weight;
          return;
        }
        accW += weight;
        const t = weight / accW;
        _mocapFrame.pelvisBobY = THREE.MathUtils.lerp(_mocapFrame.pelvisBobY, _walkMocapFrame.pelvisBobY, t);
        _mocapFrame.pelvisSwayX = THREE.MathUtils.lerp(_mocapFrame.pelvisSwayX, _walkMocapFrame.pelvisSwayX, t);
        _mocapFrame.pelvisYaw = THREE.MathUtils.lerp(_mocapFrame.pelvisYaw, _walkMocapFrame.pelvisYaw, t);
        _mocapFrame.pelvisRoll = THREE.MathUtils.lerp(_mocapFrame.pelvisRoll, _walkMocapFrame.pelvisRoll, t);
        _mocapFrame.torsoPitch = THREE.MathUtils.lerp(_mocapFrame.torsoPitch, _walkMocapFrame.torsoPitch, t);
        _mocapFrame.torsoYaw = THREE.MathUtils.lerp(_mocapFrame.torsoYaw, _walkMocapFrame.torsoYaw, t);
        _mocapFrame.torsoRoll = THREE.MathUtils.lerp(_mocapFrame.torsoRoll, _walkMocapFrame.torsoRoll, t);
        _mocapFrame.headPitchOffset = THREE.MathUtils.lerp(_mocapFrame.headPitchOffset, _walkMocapFrame.headPitchOffset, t);
        _mocapFrame.thighDirL.lerp(_walkMocapFrame.thighDirL, t).normalize();
        _mocapFrame.thighDirR.lerp(_walkMocapFrame.thighDirR, t).normalize();
        _mocapFrame.shinDirL.lerp(_walkMocapFrame.shinDirL, t).normalize();
        _mocapFrame.shinDirR.lerp(_walkMocapFrame.shinDirR, t).normalize();
        _mocapFrame.footDirL.lerp(_walkMocapFrame.footDirL, t).normalize();
        _mocapFrame.footDirR.lerp(_walkMocapFrame.footDirR, t).normalize();
        mocapBobScale = THREE.MathUtils.lerp(mocapBobScale, bobMul, t);
        mocapPitchScale = THREE.MathUtils.lerp(mocapPitchScale, pitchMul, t);
      };

      const cyclePhase = phase / (Math.PI * 2);
      const idlePhase = hasElapsed ? elapsedSec : 0;
      if (runMocap) blendSample(runMocap, cyclePhase, wRun, 1.45, 0.68);
      if (walkMocap) blendSample(walkMocap, cyclePhase, wWalk, 1.0, 0.42);
      if (crouchWalkMocap) blendSample(crouchWalkMocap, cyclePhase, wCrouchWalk, 0.55, 0.25);
      if (crouchIdleMocap) {
        blendSample(
          crouchIdleMocap,
          idlePhase / Math.max(0.5, crouchIdleMocap.durationSec),
          wCrouchIdle,
          0.35,
          0.18
        );
      }
      if (aimIdleMocap) {
        blendSample(
          aimIdleMocap,
          idlePhase / Math.max(0.5, aimIdleMocap.durationSec),
          wAimIdle,
          0.35,
          0.14
        );
      }
      if (proneIdleMocap) {
        blendSample(
          proneIdleMocap,
          idlePhase / Math.max(0.5, proneIdleMocap.durationSec),
          wProneIdle,
          0.0,
          0.0
        );
      }
    }

    // Gentle weapon sway during walking & tactical high-energy figure-8 during sprint
    const walkSwayPosAmp =
      THREE.MathUtils.lerp(0.012, 0.029, sprintFactor) *
      moveWeight *
      standWeight *
      swayScale *
      reloadSwayDamp;
    const walkSwayRotAmp =
      THREE.MathUtils.lerp(0.024, 0.056, sprintFactor) *
      moveWeight *
      standWeight *
      swayScale *
      reloadSwayDamp;
    const breathPosX =
      hasElapsed ? Math.sin(elapsedSec * 1.45) * 0.0024 * swayScale * reloadSwayDamp : 0;
    const breathPosY =
      hasElapsed ? Math.cos(elapsedSec * 1.95) * 0.002 * swayScale * reloadSwayDamp : 0;
    const sprintCantRoll =
      -THREE.MathUtils.degToRad(5.5) *
      sprintFactor *
      moveWeight *
      standWeight *
      swayScale *
      reloadSwayDamp *
      (1 - aimBlend) *
      (1 - backpedalBlend);
    const inertiaSwayZ = THREE.MathUtils.clamp(-smoothAccelFwd * 0.0018, -0.018, 0.018) * swayScale;
    const inertiaSwayX = THREE.MathUtils.clamp(-smoothAccelRight * 0.0016, -0.015, 0.015) * swayScale;
    const landWeaponDip = -landDip * 0.35 * swayScale;
    _swayPos.set(
      Math.sin(phase) * walkSwayPosAmp + breathPosX + inertiaSwayX,
      -Math.abs(Math.cos(phase)) * walkSwayPosAmp * 0.72 + breathPosY + landWeaponDip,
      Math.sin(phase * 2) * walkSwayPosAmp * 0.28 + inertiaSwayZ
    );
    _swayYawQ.setFromAxisAngle(
      _upAxis,
      Math.sin(phase) * walkSwayRotAmp - THREE.MathUtils.clamp(smoothYawRate * 0.018, -0.06, 0.06) * swayScale
    );
    _swayPitchQ.setFromAxisAngle(
      _rightAxis,
      Math.sin(phase * 2) * walkSwayRotAmp * 0.45 - landDip * 0.55 * swayScale
    );
    _swayRollQ.setFromAxisAngle(
      _forwardAxis,
      -Math.cos(phase) * walkSwayRotAmp * 0.55 + sprintCantRoll
    );
    _swayQuat.copy(_swayYawQ).multiply(_swayPitchQ).multiply(_swayRollQ);

    // -------------------------------------------------------------------------
    // 1. Asymmetric Humanoid Gait Cycle (Heel-Strike -> Stance -> Toe-Off -> Recovery)
    //    Supports 8-way directional movement: forward, backpedal, and lateral strafe.
    //    +angle around +X swings downward leg FORWARD (-Z)
    //    -angle around +X bends knee/shin BACKWARD (+Z)
    // -------------------------------------------------------------------------
    const strideScale = THREE.MathUtils.lerp(1, 0.78, backpedalBlend) * (1 - 0.16 * strafeAbs);
    const walkThighAmp = 0.44; // ~25° realistic stride
    const runThighAmp = 0.72; // ~41° athletic sprint
    const crouchWalkThighAmp = 0.34; // ~19°
    const baseThighAmp =
      THREE.MathUtils.lerp(
        THREE.MathUtils.lerp(walkThighAmp, runThighAmp, sprintFactor),
        crouchWalkThighAmp,
        crouch
      ) * strideScale;

    const walkKneeAmp = 0.88; // ~50°
    const runKneeAmp = 1.38; // ~79°
    const crouchWalkKneeAmp = 0.32; // gentle extra bend on top of crouch 115°
    const baseKneeAmp =
      THREE.MathUtils.lerp(
        THREE.MathUtils.lerp(walkKneeAmp, runKneeAmp, sprintFactor),
        crouchWalkKneeAmp,
        crouch
      ) * strideScale;

    // Reverse swing cleanly during backpedal while keeping pure forward phase exact
    const effPhase = backpedalBlend > 0.5 ? -phase : phase;
    const swingSinL = Math.sin(effPhase);
    const swingSinR = Math.sin(effPhase + Math.PI);
    const swingCosL = Math.cos(effPhase);
    const swingCosR = Math.cos(effPhase + Math.PI);

    // Asymmetric knee wave: higher heel kick after toe-off, softer controlled plant
    const rawKneeWaveL = 0.5 + 0.5 * Math.sin(effPhase + Math.PI * 0.65);
    const rawKneeWaveR = 0.5 + 0.5 * Math.sin(effPhase + Math.PI * 1.65);
    const swingLiftL = Math.max(0, swingCosL) * 0.08 * moveWeight * standWeight;
    const swingLiftR = Math.max(0, swingCosR) * 0.08 * moveWeight * standWeight;
    const kneeBendL = (Math.pow(rawKneeWaveL, 1.35) * baseKneeAmp + swingLiftL) * moveWeight;
    const kneeBendR = (Math.pow(rawKneeWaveR, 1.35) * baseKneeAmp + swingLiftR) * moveWeight;

    // Weighting forward stride down smoothly when moving purely sideways
    const fwdSwingWeight = hasDirVelInput
      ? THREE.MathUtils.clamp(Math.abs(unitFwd) * 1.15 + 0.25, 0.25, 1)
      : 1;
    const gaitThighL = swingSinL * baseThighAmp * moveWeight * fwdSwingWeight;
    const gaitThighR = swingSinR * baseThighAmp * moveWeight * fwdSwingWeight;

    // Lateral crossover stepping for authentic left/right strafing
    const strafeAmp = THREE.MathUtils.lerp(0.24, 0.34, sprintFactor) * strafeAbs * standWeight;
    const strafeAbductL = -Math.sin(phase) * strafeAmp;
    const strafeAbductR = Math.sin(phase) * strafeAmp;

    // Landing impact knee absorption + mid-air tuck pose
    // (Equal-opposite thigh/shin bend creates a true vertical squat with boots glued to Y=0)
    const landKneeFlex = -landDip * 8.2 * standWeight;
    const landThighFlex = landDip * 4.1 * standWeight;
    const airThighL = 0.52 * airborneBlend;
    const airThighR = -0.22 * airborneBlend;
    const airKneeL = -0.84 * airborneBlend;
    const airKneeR = -0.36 * airborneBlend;

    // -------------------------------------------------------------------------
    // 2. Crouch & Prone base joint angles
    // -------------------------------------------------------------------------
    const crouchThighRad = THREE.MathUtils.degToRad(CROUCH_THIGH_FORWARD_DEG) * crouch; // +65° forward
    const crouchKneeRad = -THREE.MathUtils.degToRad(CROUCH_KNEE_BACK_DEG) * crouch; // -115° back

    // Combine standing/crouch/airborne/landing leg angles and blend toward relaxed flat legs in prone
    const groundBlend = 1 - airborneBlend;
    const finalThighL =
      ((gaitThighL + crouchThighRad) * groundBlend + airThighL + landThighFlex) * standWeight -
      THREE.MathUtils.degToRad(10) * prone;
    const finalThighR =
      ((gaitThighR + crouchThighRad) * groundBlend + airThighR + landThighFlex) * standWeight -
      THREE.MathUtils.degToRad(10) * prone;
    const finalKneeL =
      ((-kneeBendL + crouchKneeRad) * groundBlend + airKneeL + landKneeFlex) * standWeight +
      THREE.MathUtils.degToRad(18) * prone;
    const finalKneeR =
      ((-kneeBendR + crouchKneeRad) * groundBlend + airKneeR + landKneeFlex) * standWeight +
      THREE.MathUtils.degToRad(18) * prone;

    // Heel-strike (toes up +) -> flat contact -> toe-off push (toes down -)
    // During crouch or landing compression, keep boots flat on Y=0 to absorb impact naturally
    const flatFootWeight = THREE.MathUtils.clamp(
      0.45 + 0.55 * Math.max(crouch, landDip * 12),
      0.45,
      1.0
    );
    const footRollAmp = THREE.MathUtils.lerp(0.11, 0.22, sprintFactor) * (1 - crouch * 0.7) * moveWeight;
    const heelToePitchL = -swingCosL * footRollAmp * groundBlend;
    const heelToePitchR = -swingCosR * footRollAmp * groundBlend;
    const standingFootPitchL =
      -(finalThighL + finalKneeL) * flatFootWeight + heelToePitchL - 0.34 * airborneBlend;
    const standingFootPitchR =
      -(finalThighR + finalKneeR) * flatFootWeight + heelToePitchR - 0.42 * airborneBlend;
    const proneFootExt = -THREE.MathUtils.degToRad(72) * prone;
    const finalFootL = standingFootPitchL * standWeight + proneFootExt;
    const finalFootR = standingFootPitchR * standWeight + proneFootExt;

    // Subtle athletic outward toe splay (~5° yaw) on standing/walk/run boots
    const footToeOutRad = THREE.MathUtils.degToRad(5.2) * standWeight * (1 - prone);

    // -------------------------------------------------------------------------
    // 3. Pelvis orientation, vertical bobbing, hip drop & lateral sway
    // -------------------------------------------------------------------------
    // Vertical bob synced with stride frequency (2 dips per full cycle):
    // lowers slightly as each foot strikes (cos(2*phase) = -1), rises on push-off (cos(2*phase) = +1).
    const bobAmp = THREE.MathUtils.lerp(0.026, 0.048, sprintFactor) * (1 - 0.55 * crouch) * swayScale;
    const procPelvisBobY = Math.cos(phase * 2) * bobAmp * moveWeight * standWeight * groundBlend;
    const pelvisBobY =
      mocapRunWeight > 1e-4
        ? THREE.MathUtils.lerp(procPelvisBobY, _mocapFrame.pelvisBobY * mocapBobScale, mocapRunWeight)
        : procPelvisBobY;
    const backpedalPelvisDrop = -0.026 * backpedalBlend * standWeight;
    const procPelvisSwayX =
      Math.sin(phase) *
        THREE.MathUtils.lerp(0.012, 0.022, sprintFactor) *
        moveWeight *
        standWeight *
        swayScale *
        groundBlend +
      idleShiftX;
    const pelvisSwayX =
      mocapRunWeight > 1e-4
        ? THREE.MathUtils.lerp(procPelvisSwayX, _mocapFrame.pelvisSwayX * 1.25, mocapRunWeight)
        : procPelvisSwayX;

    // Subtle pelvic hip drop (Trendelenburg roll around Z) dropping onto swing-leg side
    const hipDropAmp =
      THREE.MathUtils.lerp(0.028, 0.052, sprintFactor) *
      moveWeight *
      standWeight *
      swayScale *
      groundBlend;
    const procPelvisHipDrop = -Math.sin(phase) * hipDropAmp + idleShiftRoll;
    const pelvisHipDrop =
      mocapRunWeight > 1e-4
        ? THREE.MathUtils.lerp(procPelvisHipDrop, _mocapFrame.pelvisRoll * 0.75, mocapRunWeight)
        : procPelvisHipDrop;

    // Subtle yaw twist on pelvis counter-balanced on spine so rifle stays pointed forward
    const procPelvisYaw =
      Math.sin(phase) *
        THREE.MathUtils.lerp(0.042, 0.082, sprintFactor) *
        moveWeight *
        standWeight *
        swayScale *
        groundBlend +
      strafeSigned * -0.08 * standWeight;
    const pelvisYaw =
      mocapRunWeight > 1e-4
        ? THREE.MathUtils.lerp(procPelvisYaw, _mocapFrame.pelvisYaw * 0.9, mocapRunWeight)
        : procPelvisYaw;
    const pelvisPitchProne = -THREE.MathUtils.degToRad(PRONE_PELVIS_PITCH_DEG) * prone;

    // Smooth forward torso lean during Run (16° across Spine + Chest) and gentle walk tilt (~3.5°)
    // Plus subtle start/stop acceleration lean, turn banking, and airborne forward lean
    const walkLean =
      -THREE.MathUtils.degToRad(3.5) *
      (1 - sprintFactor) *
      moveWeight *
      standWeight *
      leanScale *
      (1 - backpedalBlend) *
      (1 - mocapWalkOnlyWeight);
    const backpedalLean = THREE.MathUtils.degToRad(4.0) * backpedalBlend * standWeight * leanScale;
    const procRunLeanOnly =
      -THREE.MathUtils.degToRad(RUN_FORWARD_LEAN_DEG) *
      sprintFactor *
      moveWeight *
      standWeight *
      leanScale;
    const runLeanOnly =
      mocapRunWeight > 1e-4
        ? THREE.MathUtils.lerp(procRunLeanOnly, _mocapFrame.torsoPitch * mocapPitchScale, mocapRunWeight)
        : procRunLeanOnly;
    const reloadTorsoDamp = 1 - reloadBlend * 0.55;
    const mocapTorsoYaw =
      mocapRunWeight > 1e-4 ? _mocapFrame.torsoYaw * 0.55 * mocapRunWeight * reloadTorsoDamp : 0;
    const mocapTorsoRoll =
      mocapRunWeight > 1e-4 ? _mocapFrame.torsoRoll * 0.55 * mocapRunWeight * reloadTorsoDamp : 0;
    const accelLeanPitch =
      THREE.MathUtils.clamp(-smoothAccelFwd * 0.009, -0.095, 0.095) * standWeight * leanScale;
    const airTorsoLean = -0.11 * airborneBlend * leanScale;
    const landTorsoNod = -landDip * 1.15 * standWeight * leanScale;
    const totalRunLean =
      runLeanOnly + walkLean + backpedalLean + accelLeanPitch + airTorsoLean + landTorsoNod;

    // Subtle lateral banking into strafe and turns (strictly zeroed during ADS)
    const turnBankRoll =
      THREE.MathUtils.clamp(smoothYawRate * 0.026 * (0.35 + 0.65 * moveWeight), -0.08, 0.08) *
      standWeight *
      leanScale;
    const strafeBankRoll =
      -strafeSigned * THREE.MathUtils.degToRad(4.2) * standWeight * leanScale -
      THREE.MathUtils.clamp(smoothAccelRight * 0.007, -0.055, 0.055) * standWeight * leanScale;
    const totalBankRoll = turnBankRoll + strafeBankRoll;

    const crouchTorsoLean = -THREE.MathUtils.degToRad(14) * crouch * standWeight;
    const proneSpineLift = THREE.MathUtils.degToRad(PRONE_SPINE_LIFT_DEG) * prone;
    const adsSpinePitch = useCrossChestScarAlignment ? 0 : ADS_SPINE_PITCH_RAD * aimBlend * standWeight;
    const reloadTorsoYaw =
      useCrossChestScarAlignment && reloadBlend > 1e-4
        ? THREE.MathUtils.degToRad(-12) * reloadBlend * (1 - aimBlend) * standWeight
        : 0;
    const activeProgramForBlade = input.gripProgram ?? null;
    const isInlineLauncherBlade = activeProgramForBlade?.key === 'bazooka';
    const isShoulderedAkBlade =
      useCrossChestScarAlignment && activeProgramForBlade?.key === 'ak47';
    const hipStanceBladeDeg = isInlineLauncherBlade
      ? -20
      : isShoulderedAkBlade
        ? -36
        : 0;
    const adsStanceBladeDeg = isShoulderedAkBlade ? -42 : -22;
    const adsTorsoYawTotal =
      (useCrossChestScarAlignment || isInlineLauncherBlade
        ? THREE.MathUtils.degToRad(
            THREE.MathUtils.lerp(hipStanceBladeDeg, adsStanceBladeDeg, aimBlend)
          ) * standWeight
        : ADS_SPINE_YAW_RAD * aimBlend * standWeight) + reloadTorsoYaw;
    const adsSpineYawLower =
      useCrossChestScarAlignment || isInlineLauncherBlade ? adsTorsoYawTotal * 0.35 : 0;
    const adsSpineYaw =
      useCrossChestScarAlignment || isInlineLauncherBlade
        ? adsTorsoYawTotal * 0.65
        : adsTorsoYawTotal;
    const aimPitchTorso = clampedPitch * 0.58;
    const recoilPitch = recoil * 0.55;

    _pelvisRot.setFromAxisAngle(_rightAxis, pelvisPitchProne);
    _pelvisRollRot.setFromAxisAngle(_upAxis, pelvisYaw);
    _pelvisHipDropQ.setFromAxisAngle(_forwardAxis, pelvisHipDrop * (1 - prone));
    _pelvisXform.quat.copy(_pelvisRot).multiply(_pelvisRollRot).multiply(_pelvisHipDropQ);

    // Target pelvis position before dynamic ground-pinning
    const proneTargetY = PRONE_PELVIS_HEIGHT_M;
    const basePelvisY = THREE.MathUtils.lerp(
      pelvisRestY + pelvisBobY + backpedalPelvisDrop - landDip,
      proneTargetY,
      prone
    );
    _pelvisXform.pos.set(_pelvisRestPos.x + pelvisSwayX, basePelvisY, _pelvisRestPos.z);

    if (byRole.pelvis) {
      computedRoot.get(byRole.pelvis)!.pos.copy(_pelvisXform.pos);
      computedRoot.get(byRole.pelvis)!.quat.copy(_pelvisXform.quat);
    }

    // -------------------------------------------------------------------------
    // 4. Upper torso FK chain (Spine -> Chest -> Neck -> Head)
    //    - 16° forward lean split across Spine (50%) and Chest (50%) during Run
    //    - Counter-roll against pelvic hip drop + banking into turns/strafes
    //    - Neck + Head counter-tilt back ~15.5° & lead turns slightly for realism
    //    - Arms, hands, fingers & FN SCAR move together as ONE locked rigid group
    // -------------------------------------------------------------------------
    const spinePitch =
      totalRunLean * 0.5 +
      crouchTorsoLean * 0.55 +
      proneSpineLift * 0.72 +
      aimPitchTorso * 0.35 +
      idleBreathPitch * 0.35;
    const spineYaw = -pelvisYaw * 0.78 + adsSpineYawLower;
    const spineRoll = -pelvisHipDrop * 0.55 + totalBankRoll * 0.45;
    _spineDelta.setFromAxisAngle(_rightAxis, spinePitch);
    _spineYawDelta.setFromAxisAngle(_upAxis, spineYaw);
    _spineRollDelta.setFromAxisAngle(_forwardAxis, spineRoll);
    _spineDelta.multiply(_spineYawDelta).multiply(_spineRollDelta);

    const spineRest = byRole.spine ? restMap.get(byRole.spine) : undefined;
    if (spineRest) {
      computeChildFromPivot(
        spineRest,
        _pelvisRestPos,
        _pelvisXform.pos,
        _pelvisXform.quat,
        _spineDelta,
        _spineXform
      );
      computedRoot.get(byRole.spine!)!.pos.copy(_spineXform.pos);
      computedRoot.get(byRole.spine!)!.quat.copy(_spineXform.quat);
    } else {
      _spineXform.pos.copy(_pelvisXform.pos);
      _spineXform.quat.copy(_pelvisXform.quat);
    }

    const chestPitch =
      totalRunLean * 0.5 +
      crouchTorsoLean * 0.45 +
      proneSpineLift * 0.28 +
      adsSpinePitch +
      aimPitchTorso * 0.65 +
      recoilPitch +
      recoilPitchX * 0.45 +
      idleBreathPitch * 0.65;
    const chestRoll =
      -Math.sin(phase) *
        THREE.MathUtils.lerp(0.018, 0.036, sprintFactor) *
        moveWeight *
        standWeight *
        swayScale *
        groundBlend -
      pelvisHipDrop * 0.45 +
      totalBankRoll * 0.55 +
      mocapTorsoRoll;
    _chestDelta.setFromAxisAngle(_rightAxis, chestPitch);
    _chestYawDelta.setFromAxisAngle(_upAxis, adsSpineYaw + mocapTorsoYaw);
    _chestRollDelta.setFromAxisAngle(_forwardAxis, chestRoll);
    _chestDelta.multiply(_chestYawDelta).multiply(_chestRollDelta);

    const chestRest = byRole.chest ? restMap.get(byRole.chest) : undefined;
    const chestParentRestPos = spineRest ? spineRest.restRootPos : _pelvisRestPos;
    const chestParentCurPos = spineRest ? _spineXform.pos : _pelvisXform.pos;
    const chestParentQuat = spineRest ? _spineXform.quat : _pelvisXform.quat;
    if (chestRest) {
      computeChildFromPivot(
        chestRest,
        chestParentRestPos,
        chestParentCurPos,
        chestParentQuat,
        _chestDelta,
        _chestXform
      );
      computedRoot.get(byRole.chest!)!.pos.copy(_chestXform.pos);
      computedRoot.get(byRole.chest!)!.quat.copy(_chestXform.quat);
    } else {
      _chestXform.pos.copy(chestParentCurPos);
      _chestXform.quat.copy(_chestDelta).multiply(chestParentQuat);
    }

    // Counter-tilt neck & head backward during Run (~15.5°), counter-yaw chest ADS yaw,
    // and add subtle turn head-lead anticipation outside ADS for CoD-like awareness.
    const chestPivotRest = chestRest ? chestRest.restRootPos : chestParentRestPos;
    const headRunCounterRad =
      -runLeanOnly * (RUN_HEAD_LEVEL_DEG / RUN_FORWARD_LEAN_DEG) -
      walkLean * 0.85 -
      backpedalLean * 0.7 -
      accelLeanPitch * 0.65 -
      landTorsoNod * 0.5 -
      adsSpinePitch * 0.92;
    const headTurnLeadYaw =
      THREE.MathUtils.clamp(smoothYawRate * 0.032, -0.09, 0.09) * standWeight * leanScale;
    const neckRest = byRole.neck ? restMap.get(byRole.neck) : undefined;
    const totalHeadCounterYaw = useCrossChestScarAlignment ? -adsTorsoYawTotal : -adsSpineYaw;
    const neckAdsCounterYaw = neckRest ? totalHeadCounterYaw * 0.35 : 0;
    const headAdsCounterYaw = neckRest ? totalHeadCounterYaw * 0.65 : totalHeadCounterYaw;
    const neckCounterYaw =
      -(pelvisYaw + spineYaw - adsSpineYawLower) + neckAdsCounterYaw + headTurnLeadYaw * 0.4;
    const neckPitch = headRunCounterRad * 0.55 + proneSpineLift * 0.22 + aimPitchTorso * 0.15;
    _neckDelta.setFromAxisAngle(_rightAxis, neckPitch);
    _tmpQ1.setFromAxisAngle(_upAxis, neckCounterYaw);
    _neckDelta.multiply(_tmpQ1);

    if (neckRest) {
      computeChildFromPivot(
        neckRest,
        chestPivotRest,
        _chestXform.pos,
        _chestXform.quat,
        _neckDelta,
        _neckXform
      );
      computedRoot.get(byRole.neck!)!.pos.copy(_neckXform.pos);
      computedRoot.get(byRole.neck!)!.quat.copy(_neckXform.quat);
    } else {
      _neckXform.pos.copy(_chestXform.pos);
      _neckXform.quat.copy(_neckDelta).multiply(_chestXform.quat);
    }

    // Subtle downward gaze toward the rifle magwell & charging handle during calm reload
    let reloadHeadDownRad = 0;
    if (isReloading && rawReload !== null) {
      const lookCurve = Math.sin(THREE.MathUtils.clamp((rawReload - 0.05) / 0.85, 0, 1) * Math.PI);
      reloadHeadDownRad = -0.14 * lookCurve * standWeight;
    }
    const headPitch =
      headRunCounterRad * 0.45 + proneSpineLift * 0.18 + aimPitchTorso * 0.1 + reloadHeadDownRad;
    // Keep head straight upright on other cross-chest rifles; add subtle cheek-weld tilt for Ghost Recon-style AK-47 ADS
    const headCheekRoll = useCrossChestScarAlignment
      ? isShoulderedAkBlade
        ? -ADS_HEAD_ROLL_RAD * 0.65 * aimBlend * standWeight
        : 0
      : -ADS_HEAD_ROLL_RAD * aimBlend * standWeight;
    _headDelta.setFromAxisAngle(_rightAxis, headPitch);
    _headYawDelta.setFromAxisAngle(_upAxis, headAdsCounterYaw + headTurnLeadYaw * 0.6);
    _headRollDelta.setFromAxisAngle(_forwardAxis, headCheekRoll);
    _headDelta.multiply(_headYawDelta).multiply(_headRollDelta);

    const headRest = byRole.head ? restMap.get(byRole.head) : undefined;
    if (headRest) {
      const hPivotRest = neckRest ? neckRest.restRootPos : chestPivotRest;
      const hPivotCur = neckRest ? _neckXform.pos : _chestXform.pos;
      const hParentQuat = neckRest ? _neckXform.quat : _chestXform.quat;
      computeChildFromPivot(
        headRest,
        hPivotRest,
        hPivotCur,
        hParentQuat,
        _headDelta,
        computedRoot.get(byRole.head!)!
      );
    }

    // Procedural Euler shoulder-aim lift for upper arms, forearms, untouched hands/fingers & FN SCAR:
    //  - Chest already rotated (+0.20 rad yaw, -0.12 rad pitch) * aimAlpha;
    //  - Arms & rifle lift upward in unison (right arm -0.35 rad pitch magnitude -> +0.35 rad barrel lift,
    //    inward +0.15 rad yaw tuck; left arm rises in parallel -0.30 rad) toward V_target;
    //  - LeftHand, RightHand & finger bones receive ZERO independent rotations so grip stays 100% intact;
    //  - Spring-damper recoil (remaining 0.55 * recoilPitchX + Δz + Δθ_y) kicks shoulder & rifle smoothly.
    const hipLevelPitch = -totalRunLean * 0.85 + recoilPitchX * 0.55;
    _weaponLevelDelta.setFromAxisAngle(_rightAxis, hipLevelPitch);
    _recoilYawDelta.setFromAxisAngle(_upAxis, recoilYawY);
    _weaponLevelDelta.premultiply(_recoilYawDelta);
    _hipWeaponQuat.copy(_weaponLevelDelta).multiply(_swayQuat).multiply(_chestXform.quat);

    // Align weapon strictly straight forward along -Z (with vertical pitch from camera aimPitch)
    // so right-shoulder OTS camera parallax never twists the barrel sideways off center.
    let targetDirPitch = clampedPitch;
    let targetDirYaw = 0;
    if (!useCrossChestScarAlignment && input.aimWorldTarget && aimBlend > 1e-4) {
      _adsTargetLocalPos.copy(input.aimWorldTarget).applyMatrix4(_rootInvMat);
      if (bones.rightShoulderBone && restMap.has(bones.rightShoulderBone)) {
        _adsShoulderOrigin.copy(restMap.get(bones.rightShoulderBone)!.restRootPos);
      } else {
        _adsShoulderOrigin.copy(chestPivotRest);
      }
      _adsTargetDir.subVectors(_adsTargetLocalPos, _adsShoulderOrigin);
      const lenSq = _adsTargetDir.lengthSq();
      // Ignore very close walls (< 2m) so parallax offset never twists the rifle awkwardly sideways
      if (lenSq > 4.0) {
        _adsTargetDir.multiplyScalar(1 / Math.sqrt(lenSq));
        targetDirYaw = THREE.MathUtils.clamp(
          Math.atan2(-_adsTargetDir.x, -_adsTargetDir.z),
          -0.62,
          0.62
        );
        targetDirPitch = THREE.MathUtils.clamp(
          Math.asin(THREE.MathUtils.clamp(_adsTargetDir.y, -0.85, 0.85)),
          -0.58,
          0.58
        );
      }
    }

    const activeGripProgram = input.gripProgram ?? null;
    if ((input.weaponMode === 'jokr' || activeGripProgram?.useDirectShoulderMount) && armRestR && armRestL) {
      // Dedicated per-weapon shoulder-mounted launcher pose (jokr, at4, bazooka each use their own mount spec)
      const launcherSpec = activeGripProgram?.shoulderMount;
      const mountOriginX = launcherSpec?.origin.x ?? 0.205;
      const mountOriginY = launcherSpec?.origin.y ?? 0.225;
      const mountOriginZ = launcherSpec?.origin.z ?? -0.145;
      const tubeCenterOffX = launcherSpec?.tubeCenterOffset.x ?? 0;
      const tubeCenterOffY = launcherSpec?.tubeCenterOffset.y ?? 0.056;
      const tubeCenterOffZ = launcherSpec?.tubeCenterOffset.z ?? 0;
      const jSway = launcherSpec?.swayFactor ?? 0.65;
      const pitchScale = launcherSpec?.pitchScale ?? 0.85;
      const recoilZScale = launcherSpec?.recoilZScale ?? 0.85;
      const recoilPitchScale = launcherSpec?.recoilPitchScale ?? 0.65;
      const maxAdsYawRad = launcherSpec?.maxAdsYawRad ?? 0.45;
      const thumbsUpInMount = launcherSpec?.thumbsUpInMount ?? true;

      heldReloadMag.visible = false;
      for (const shBone of [bones.rightShoulderBone, bones.leftShoulderBone]) {
        if (!shBone) continue;
        computeChildFromPivot(
          restMap.get(shBone)!,
          chestPivotRest,
          _chestXform.pos,
          _chestXform.quat,
          null,
          computedRoot.get(shBone)!
        );
      }
      computeChildFromPivot(
        restMap.get(armRestR.upper)!,
        chestPivotRest,
        _chestXform.pos,
        _chestXform.quat,
        null,
        computedRoot.get(armRestR.upper)!
      );
      computeChildFromPivot(
        restMap.get(armRestL.upper)!,
        chestPivotRest,
        _chestXform.pos,
        _chestXform.quat,
        null,
        computedRoot.get(armRestL.upper)!
      );
      const shoulderPosR = computedRoot.get(armRestR.upper)!.pos;
      const shoulderPosL = computedRoot.get(armRestL.upper)!.pos;

      // Seat this launcher's dedicated shoulder cradle cleanly atop right shoulder clearing helmet
      _jokrMountLocalPos
        .set(
          mountOriginX + _swayPos.x * jSway,
          mountOriginY + _swayPos.y * jSway,
          mountOriginZ + _swayPos.z * jSway - recoilZ * recoilZScale
        )
        .applyQuaternion(_chestXform.quat)
        .add(_chestXform.pos);
      // Aim launcher tube centerline straight toward crosshair aimWorldTarget during ADS
      let jokrYaw = 0;
      let jokrPitch = clampedPitch * pitchScale;
      if (input.aimWorldTarget && aimBlend > 1e-4) {
        _adsTargetLocalPos.copy(input.aimWorldTarget).applyMatrix4(_rootInvMat);
        _adsShoulderOrigin.set(
          _jokrMountLocalPos.x + tubeCenterOffX,
          _jokrMountLocalPos.y + tubeCenterOffY,
          _jokrMountLocalPos.z + tubeCenterOffZ
        );
        _adsTargetDir.subVectors(_adsTargetLocalPos, _adsShoulderOrigin);
        const lenSq = _adsTargetDir.lengthSq();
        if (lenSq > 0.25) {
          _adsTargetDir.multiplyScalar(1 / Math.sqrt(lenSq));
          const aimYaw = THREE.MathUtils.clamp(
            Math.atan2(-_adsTargetDir.x, -_adsTargetDir.z),
            -maxAdsYawRad,
            maxAdsYawRad
          );
          const aimPitch = THREE.MathUtils.clamp(
            Math.asin(THREE.MathUtils.clamp(_adsTargetDir.y, -0.85, 0.85)),
            -0.58,
            0.58
          );
          jokrYaw = THREE.MathUtils.lerp(0, aimYaw, aimBlend);
          jokrPitch = THREE.MathUtils.lerp(jokrPitch, aimPitch, aimBlend);
        }
      }
      _jokrYawQ.setFromAxisAngle(_upAxis, jokrYaw + recoilYawY);
      _jokrPitchQ.setFromAxisAngle(_rightAxis, jokrPitch + recoilPitchX * recoilPitchScale);
      _jokrMountLocalQuat.copy(_jokrYawQ).multiply(_jokrPitchQ).multiply(_swayQuat);
      jokrMountValid = true;
      scarMountValid = false;

      // Update rigid weapon grip base first (keeps built-in SCAR out of sight cleanly behind hidden flag)
      for (let i = 0; i < weaponGripBones.length; i++) {
        const b = weaponGripBones[i];
        const st = restMap.get(b)!;
        const out = computedRoot.get(b)!;
        computeChildFromPivot(st, chestPivotRest, _chestXform.pos, _chestXform.quat, null, out);
      }

      const rGrip = input.jokrRightGripLocal ?? _jokrDefaultRightGrip;
      const lGrip = input.jokrLeftGripLocal ?? _jokrDefaultLeftGrip;
      _jokrRightHandTarget.copy(rGrip).applyQuaternion(_jokrMountLocalQuat).add(_jokrMountLocalPos);
      _jokrLeftHandTarget.copy(lGrip).applyQuaternion(_jokrMountLocalQuat).add(_jokrMountLocalPos);

      // Right hand firmly grips rear firing handle (jRightGrip) with palm facing inward LEFT (-X),
      // fingers wrapped forward around the vertical CLU grip, and right thumb oriented upward (+Y).
      if (bones.rightHandBone && computedRoot.has(bones.rightHandBone)) {
        const rhRest = restMap.get(bones.rightHandBone)!;
        const rhOut = computedRoot.get(bones.rightHandBone)!;
        rhOut.pos.copy(_jokrRightHandTarget);

        const launcherRightPose = activeGripProgram
          ? HAND_POSE_TARGETS[activeGripProgram.rightPoseKey]
          : HAND_POSE_TARGETS.rightLauncher;
        const usedAnatomicalR = applyHandAnatomicalOrientation(
          rightHandRestBasis,
          bones.rightHandBone,
          rightHandSubtreeBones,
          _jokrMountLocalQuat,
          launcherRightPose.palm,
          launcherRightPose.finger,
          _jokrRightHandQuatDelta,
          1
        );
        if (!usedAnatomicalR) {
          _jokrRightHandQuatDelta
            .copy(_jokrMountLocalQuat)
            .multiply(_jokrRightGripTiltQ)
            .multiply(_qAlignWeaponToForward);
          // Store pure delta quaternion (commitBone multiplies by restRootQuat)
          rhOut.quat.copy(_jokrRightHandQuatDelta);

          for (let fi = 0; fi < rightHandSubtreeBones.length; fi++) {
            const fb = rightHandSubtreeBones[fi];
            const st = restMap.get(fb)!;
            const out = computedRoot.get(fb)!;
            _jokrFingerRel
              .subVectors(st.restRootPos, rhRest.restRootPos)
              .applyQuaternion(_jokrRightHandQuatDelta);
            out.pos.copy(_jokrRightHandTarget).add(_jokrFingerRel);
            out.quat.copy(_jokrRightHandQuatDelta);
          }
        }

        const launcherRightThumbSpec = activeGripProgram?.rightThumbWrap ?? null;
        const useLauncherRightThumbWrap =
          Boolean(launcherRightThumbSpec) && rightThumbBones.length >= 2;
        if (useLauncherRightThumbWrap && launcherRightThumbSpec) {
          alignThumbChainInFrame(
            rightThumbBones,
            _jokrMountLocalQuat,
            launcherRightThumbSpec.mcp,
            launcherRightThumbSpec.tip
          );
        } else if (thumbsUpInMount && rightThumbBones.length > 0) {
          _jokrMountUp.set(0, 1, 0).applyQuaternion(_jokrMountLocalQuat).normalize();
          if (rightThumbBones.length >= 2) {
            const baseOut = computedRoot.get(rightThumbBones[0])!;
            const tipOut = computedRoot.get(rightThumbBones[rightThumbBones.length - 1])!;
            _jokrThumbPivot.copy(baseOut.pos);
            _jokrThumbCurDir.subVectors(tipOut.pos, baseOut.pos);
            if (_jokrThumbCurDir.lengthSq() > 1e-8) {
              _jokrThumbCurDir.normalize();
              _jokrThumbUpQ.setFromUnitVectors(_jokrThumbCurDir, _jokrMountUp);
              baseOut.quat.premultiply(_jokrThumbUpQ);
              for (let ti = 1; ti < rightThumbBones.length; ti++) {
                const tOut = computedRoot.get(rightThumbBones[ti])!;
                _jokrFingerRel.subVectors(tOut.pos, _jokrThumbPivot).applyQuaternion(_jokrThumbUpQ);
                tOut.pos.copy(_jokrThumbPivot).add(_jokrFingerRel);
                tOut.quat.premultiply(_jokrThumbUpQ);
              }
            }
          } else {
            const tOut = computedRoot.get(rightThumbBones[0])!;
            _jokrThumbCurDir.subVectors(tOut.pos, rhOut.pos);
            if (_jokrThumbCurDir.lengthSq() > 1e-8) {
              _jokrThumbCurDir.normalize();
              _jokrThumbUpQ.setFromUnitVectors(_jokrThumbCurDir, _jokrMountUp);
              _jokrFingerRel.subVectors(tOut.pos, rhOut.pos).applyQuaternion(_jokrThumbUpQ);
              tOut.pos.copy(rhOut.pos).add(_jokrFingerRel);
              tOut.quat.premultiply(_jokrThumbUpQ);
            }
          }
        }
        applyFingerCurlPoses(
          rightFingerChains,
          bones.rightHandBone,
          activeGripProgram
            ? FINGER_POSE_PRESETS[activeGripProgram.rightFingerPresetKey]
            : FINGER_POSE_PRESETS.rightLauncher,
          THREE.MathUtils.clamp(Math.max(recoilZ * 40, recoilZ > 0.002 ? 0.8 : 0), 0, 1),
          1,
          useLauncherRightThumbWrap || (thumbsUpInMount && rightThumbBones.length > 0)
        );
      }

      // Left hand grips this launcher's dedicated support handle with its own palm/finger orientation
      if (bones.leftHandBone && computedRoot.has(bones.leftHandBone)) {
        const lhRest = restMap.get(bones.leftHandBone)!;
        const lhOut = computedRoot.get(bones.leftHandBone)!;
        lhOut.pos.copy(_jokrLeftHandTarget);

        const launcherLeftPose = activeGripProgram
          ? HAND_POSE_TARGETS.left[activeGripProgram.leftPoseKey]
          : input.leftGripShape === 'rpg_rear_grip'
            ? HAND_POSE_TARGETS.left.rpg_rear_grip
            : input.leftGripShape === 'vertical'
              ? HAND_POSE_TARGETS.left.vertical
              : HAND_POSE_TARGETS.left.jokr_left_vertical;
        const usedAnatomicalL = applyHandAnatomicalOrientation(
          leftHandRestBasis,
          bones.leftHandBone,
          leftHandSubtreeBones,
          _jokrMountLocalQuat,
          launcherLeftPose.palm,
          launcherLeftPose.finger,
          _jokrLeftHandQuatDelta,
          1
        );
        if (!usedAnatomicalL) {
          _jokrLeftHandQuatDelta
            .copy(_jokrMountLocalQuat)
            .multiply(_jokrLeftGripTiltQ)
            .multiply(_qAlignWeaponToForward);
          // Store pure delta quaternion (commitBone multiplies by restRootQuat)
          lhOut.quat.copy(_jokrLeftHandQuatDelta);

          for (let fi = 0; fi < leftHandSubtreeBones.length; fi++) {
            const fb = leftHandSubtreeBones[fi];
            const st = restMap.get(fb)!;
            const out = computedRoot.get(fb)!;
            _jokrFingerRel
              .subVectors(st.restRootPos, lhRest.restRootPos)
              .applyQuaternion(_jokrLeftHandQuatDelta);
            out.pos.copy(_jokrLeftHandTarget).add(_jokrFingerRel);
            out.quat.copy(_jokrLeftHandQuatDelta);
          }
        }

        const launcherLeftThumbSpec = activeGripProgram?.leftThumbWrap ?? null;
        const useLauncherLeftThumbWrap =
          Boolean(launcherLeftThumbSpec) && leftThumbBones.length >= 2;
        if (useLauncherLeftThumbWrap && launcherLeftThumbSpec) {
          alignThumbChainInFrame(
            leftThumbBones,
            _jokrMountLocalQuat,
            launcherLeftThumbSpec.mcp,
            launcherLeftThumbSpec.tip
          );
        } else if (thumbsUpInMount && leftThumbBones.length > 0) {
          _jokrMountUp.set(0, 1, 0).applyQuaternion(_jokrMountLocalQuat).normalize();
          if (leftThumbBones.length >= 2) {
            const baseOut = computedRoot.get(leftThumbBones[0])!;
            const tipOut = computedRoot.get(leftThumbBones[leftThumbBones.length - 1])!;
            _jokrThumbPivot.copy(baseOut.pos);
            _jokrThumbCurDir.subVectors(tipOut.pos, baseOut.pos);
            if (_jokrThumbCurDir.lengthSq() > 1e-8) {
              _jokrThumbCurDir.normalize();
              _jokrThumbUpQ.setFromUnitVectors(_jokrThumbCurDir, _jokrMountUp);
              baseOut.quat.premultiply(_jokrThumbUpQ);
              for (let ti = 1; ti < leftThumbBones.length; ti++) {
                const tOut = computedRoot.get(leftThumbBones[ti])!;
                _jokrFingerRel.subVectors(tOut.pos, _jokrThumbPivot).applyQuaternion(_jokrThumbUpQ);
                tOut.pos.copy(_jokrThumbPivot).add(_jokrFingerRel);
                tOut.quat.premultiply(_jokrThumbUpQ);
              }
            }
          } else {
            const tOut = computedRoot.get(leftThumbBones[0])!;
            _jokrThumbCurDir.subVectors(tOut.pos, lhOut.pos);
            if (_jokrThumbCurDir.lengthSq() > 1e-8) {
              _jokrThumbCurDir.normalize();
              _jokrThumbUpQ.setFromUnitVectors(_jokrThumbCurDir, _jokrMountUp);
              _jokrFingerRel.subVectors(tOut.pos, lhOut.pos).applyQuaternion(_jokrThumbUpQ);
              tOut.pos.copy(lhOut.pos).add(_jokrFingerRel);
              tOut.quat.premultiply(_jokrThumbUpQ);
            }
          }
        }
        applyFingerCurlPoses(
          leftFingerChains,
          bones.leftHandBone,
          activeGripProgram
            ? FINGER_POSE_PRESETS[activeGripProgram.leftFingerPresetKey]
            : FINGER_POSE_PRESETS.leftVertical,
          0,
          1,
          useLauncherLeftThumbWrap || (thumbsUpInMount && leftThumbBones.length > 0)
        );
      }

      const solveJokrArmIK = (
        armRest: NonNullable<typeof armRestR>,
        shoulderPos: THREE.Vector3,
        poleDir: THREE.Vector3
      ) => {
        const targetHandPos = computedRoot.get(armRest.hand)!.pos;
        const upperOut = computedRoot.get(armRest.upper)!;
        const foreOut = computedRoot.get(armRest.fore)!;
        const l1 = armRest.l1;
        const l2 = armRest.l2;

        _ikTargetDir.subVectors(targetHandPos, shoulderPos);
        const rawDist = _ikTargetDir.length();
        const maxReach = Math.max(0.05, l1 + l2 - 0.004);
        const minReach = Math.max(0.02, Math.abs(l1 - l2) + 0.004);
        const d = THREE.MathUtils.clamp(rawDist, minReach, maxReach);
        if (rawDist > 1e-5) {
          _ikTargetDir.multiplyScalar(1 / rawDist);
        } else {
          _ikTargetDir.set(0, -1, 0);
        }
        const cosA = THREE.MathUtils.clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1);
        const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));

        _ikPoleDir.copy(poleDir).applyQuaternion(_chestXform.quat);
        _ikBendDir.copy(_ikPoleDir).addScaledVector(_ikTargetDir, -_ikPoleDir.dot(_ikTargetDir));
        if (_ikBendDir.lengthSq() < 1e-6) {
          _ikBendDir.set(0, -1, 0);
        } else {
          _ikBendDir.normalize();
        }
        _ikElbowPos
          .copy(shoulderPos)
          .addScaledVector(_ikTargetDir, l1 * cosA)
          .addScaledVector(_ikBendDir, l1 * sinA);

        _ikUpperDir.subVectors(_ikElbowPos, shoulderPos).normalize();
        _ikForeDir.subVectors(targetHandPos, _ikElbowPos).normalize();
        upperOut.pos.copy(shoulderPos);
        upperOut.quat.setFromUnitVectors(armRest.d1, _ikUpperDir);
        foreOut.pos.copy(_ikElbowPos);
        foreOut.quat.setFromUnitVectors(armRest.d2, _ikForeDir);
      };

      if (activeGripProgram) {
        _activePoleR.set(
          activeGripProgram.elbowPoleR.x,
          activeGripProgram.elbowPoleR.y,
          activeGripProgram.elbowPoleR.z
        );
        _activePoleL.set(
          activeGripProgram.elbowPoleL.x,
          activeGripProgram.elbowPoleL.y,
          activeGripProgram.elbowPoleL.z
        );
      } else {
        _activePoleR.copy(input.elbowPoleR ? _activePoleR.set(input.elbowPoleR.x, input.elbowPoleR.y, input.elbowPoleR.z) : _jokrIkPoleR);
        _activePoleL.copy(input.elbowPoleL ? _activePoleL.set(input.elbowPoleL.x, input.elbowPoleL.y, input.elbowPoleL.z) : _jokrIkPoleL);
      }
      const applyClavicleFollow = (
        shBone: THREE.Bone | null,
        armRest: NonNullable<typeof armRestR>,
        targetHandPos: THREE.Vector3,
        followFraction: number,
        maxAngleRad: number
      ) => {
        if (!shBone || !computedRoot.has(shBone)) return;
        const shOut = computedRoot.get(shBone)!;
        const armOut = computedRoot.get(armRest.upper)!;
        _clavRestDir.copy(armRest.d1).applyQuaternion(_chestXform.quat).normalize();
        _clavTargetDir.subVectors(targetHandPos, armOut.pos);
        if (_clavTargetDir.lengthSq() < 1e-6) return;
        _clavTargetDir.normalize();
        _clavFullSwingQ.setFromUnitVectors(_clavRestDir, _clavTargetDir);
        const angle = 2 * Math.acos(THREE.MathUtils.clamp(Math.abs(_clavFullSwingQ.w), 0, 1));
        if (angle < 1e-4) return;
        const alpha = Math.min(followFraction, maxAngleRad / angle);
        _clavDeltaQ.copy(_clavIdentityQ).slerp(_clavFullSwingQ, alpha);
        shOut.quat.premultiply(_clavDeltaQ);
        _clavOffset.subVectors(armOut.pos, shOut.pos).applyQuaternion(_clavDeltaQ);
        armOut.pos.copy(shOut.pos).add(_clavOffset);
      };

      if (activeGripProgram?.key !== 'at4') {
        applyClavicleFollow(
          bones.leftShoulderBone,
          armRestL,
          computedRoot.get(armRestL.hand)!.pos,
          0.26,
          0.24
        );
        applyClavicleFollow(
          bones.rightShoulderBone,
          armRestR,
          computedRoot.get(armRestR.hand)!.pos,
          0.16,
          0.14
        );
      }

      solveJokrArmIK(armRestR, shoulderPosR, _activePoleR);
      solveJokrArmIK(armRestL, shoulderPosL, _activePoleL);
    } else if (useCrossChestScarAlignment && armRestR && armRestL) {
      jokrMountValid = false;
      // 1. Keep left/right shoulders anchored tightly to the bladed chest
      for (const shBone of [bones.rightShoulderBone, bones.leftShoulderBone]) {
        if (!shBone) continue;
        computeChildFromPivot(
          restMap.get(shBone)!,
          chestPivotRest,
          _chestXform.pos,
          _chestXform.quat,
          null,
          computedRoot.get(shBone)!
        );
      }
      // Compute actual shoulder-socket positions on the bladed chest
      computeChildFromPivot(
        restMap.get(armRestR.upper)!,
        chestPivotRest,
        _chestXform.pos,
        _chestXform.quat,
        null,
        computedRoot.get(armRestR.upper)!
      );
      computeChildFromPivot(
        restMap.get(armRestL.upper)!,
        chestPivotRest,
        _chestXform.pos,
        _chestXform.quat,
        null,
        computedRoot.get(armRestL.upper)!
      );
      const shoulderPosR = computedRoot.get(armRestR.upper)!.pos;
      const shoulderPosL = computedRoot.get(armRestL.upper)!.pos;

      // 2. Seat the rifle buttstock cleanly in the OUTER right shoulder pocket at eye-line height
      //    (clear of the chest plate, vest, neck, helmet, and right forearm) while keeping left arm
      //    reach comfortably within natural bend (< 0.527m max reach).
      const tAds = aimBlend * standWeight;
      const buttOffX = input.weaponButtOffset?.x ?? 0;
      const buttOffY = input.weaponButtOffset?.y ?? 0;
      const buttOffZ = input.weaponButtOffset?.z ?? 0;
      const idleReadyBlend = THREE.MathUtils.clamp(input.weaponIdleReadyBlend ?? 0, 0, 1);

      if (idleReadyBlend > 1e-4) {
        if (input.weaponLowReadyAngle) {
          _idleReadyPitchQ.setFromAxisAngle(_rightAxis, input.weaponLowReadyAngle.pitchRad);
          _idleReadyYawQ.setFromAxisAngle(_upAxis, input.weaponLowReadyAngle.yawRad);
        } else {
          _idleReadyPitchQ.setFromAxisAngle(_rightAxis, -0.30);
          _idleReadyYawQ.setFromAxisAngle(_upAxis, 0.34);
        }
        _idleReadyTargetQuat
          .copy(_idleReadyYawQ)
          .multiply(_idleReadyPitchQ)
          .multiply(_qAlignWeaponToForward);
        _idleReadyDeltaQ.copy(_weaponLevelDelta).multiply(_swayQuat);
        _idleReadyWeaponQuat.copy(_idleReadyDeltaQ).multiply(_idleReadyTargetQuat);
        _hipWeaponQuat.slerp(_idleReadyWeaponQuat, idleReadyBlend);
      }

      _tmpV1.subVectors(_restButtRoot, chestPivotRest).applyQuaternion(_hipWeaponQuat);
      _hipButtPos.copy(_chestXform.pos).add(_tmpV1).add(_swayPos);
      const isShoulderedStance =
        idleReadyBlend > 1e-4 &&
        (Math.abs(input.weaponLowReadyAngle?.pitchRad ?? -0.3) < 0.12 ||
          (input.weaponButtOffset?.y ?? -1) > -0.02);
      if (idleReadyBlend > 1e-4) {
        if (isShoulderedStance) {
          // Squad-style shouldered stance: keep the buttstock pad firmly seated against the chest
          // inside the front hollow of the right shoulder joint even when the muzzle tilts slightly downward.
          _tmpV2.set(
            shoulderPosR.x - 0.01 + buttOffX,
            shoulderPosR.y - 0.032 + buttOffY,
            Math.min(shoulderPosR.z + 0.012, 0.020) + buttOffZ
          );
        } else {
          // Place lowered low-ready buttstock cleanly in front of the right shoulder pocket
          // (well clear of chest, chin, and right forearm) while keeping both arms comfortably bent (< 0.50m reach).
          _tmpV2.set(
            Math.max(shoulderPosR.x - 0.008, 0.155) + Math.max(0, buttOffX * 0.4),
            shoulderPosR.y - 0.175 + Math.min(0, buttOffY * 0.25),
            Math.min(shoulderPosR.z + 0.055, 0.015) + buttOffZ * 0.15
          );
        }
        _hipButtPos.lerp(_tmpV2, idleReadyBlend);
      } else if (buttOffX || buttOffY || buttOffZ) {
        _hipButtPos.x += buttOffX;
        _hipButtPos.y += buttOffY;
        _hipButtPos.z += buttOffZ;
      }

      const adsButtOffX = isShoulderedAkBlade
        ? THREE.MathUtils.lerp(buttOffX, AK47_ADS_BUTT_OFFSET.x, tAds)
        : buttOffX;
      const adsButtOffY = isShoulderedAkBlade
        ? THREE.MathUtils.lerp(buttOffY, AK47_ADS_BUTT_OFFSET.y, tAds)
        : buttOffY;
      const adsButtOffZ = isShoulderedAkBlade
        ? THREE.MathUtils.lerp(buttOffZ, AK47_ADS_BUTT_OFFSET.z, tAds)
        : buttOffZ;
      _adsButtTarget.set(
        Math.max(shoulderPosR.x - 0.01, 0.142) + adsButtOffX,
        shoulderPosR.y - 0.018 + adsButtOffY,
        Math.min(shoulderPosR.z + 0.008, 0.022) + adsButtOffZ
      );
      _curButtPos.copy(_hipButtPos).lerp(_adsButtTarget, tAds);

      // 3. Align the real rifle barrel & muzzle ray directly toward aimWorldTarget during ADS
      //    so shots converge straight onto the crosshair dot from the weapon's true shoulder pivot.
      if (input.aimWorldTarget && tAds > 1e-4 && !isReloading) {
        _adsTargetLocalPos.copy(input.aimWorldTarget).applyMatrix4(_rootInvMat);
        _adsTargetDir.subVectors(_adsTargetLocalPos, _adsButtTarget);
        const lenSq = _adsTargetDir.lengthSq();
        if (lenSq > 0.25) {
          _adsTargetDir.multiplyScalar(1 / Math.sqrt(lenSq));
          const aimYaw = THREE.MathUtils.clamp(
            Math.atan2(-_adsTargetDir.x, -_adsTargetDir.z),
            -0.32,
            0.32
          );
          const aimPitch = THREE.MathUtils.clamp(
            Math.asin(THREE.MathUtils.clamp(_adsTargetDir.y, -0.85, 0.85)),
            -0.58,
            0.58
          );
          targetDirYaw = THREE.MathUtils.lerp(0, aimYaw, tAds);
          targetDirPitch = THREE.MathUtils.lerp(clampedPitch, aimPitch, tAds);
        }
      }
      _adsPitchQ.setFromAxisAngle(_rightAxis, targetDirPitch + recoilPitchX);
      _adsYawQ.setFromAxisAngle(_upAxis, targetDirYaw + recoilYawY);
      _adsWeaponTargetQuat
        .copy(_adsYawQ)
        .multiply(_adsPitchQ)
        .multiply(_qAlignWeaponToForward);

      _upperWeaponQuat.copy(_hipWeaponQuat).slerp(_adsWeaponTargetQuat, tAds);

      // 3b. Calm, realistic multi-stage reload pose (weapon tilts & shifts naturally in every stage)
      let showHeldMag = false;
      let reloadBoltBackM = 0;
      let magHideNow = false;
      if (isReloading && rawReload !== null) {
        const p = rawReload;
        const smooth = (a: number, b: number) => {
          const t = THREE.MathUtils.clamp((p - a) / Math.max(1e-4, b - a), 0, 1);
          return t * t * (3 - 2 * t);
        };
        const seatBump = (at: number, width = 0.065): number => {
          const d = (p - at) / width;
          return Math.abs(d) >= 1 ? 0 : Math.cos(d * Math.PI * 0.5) ** 2;
        };

        // Compute weapon cant/tilt & workspace offset calmly per stage
        const magOutLift = smooth(0.14, 0.28) * (1 - smooth(0.28, 0.42));
        const pouchLift = smooth(0.28, 0.44) * (1 - smooth(0.46, 0.58));
        const insertBump = seatBump(0.60, 0.06);
        const boltCant = smooth(0.66, 0.74) * (1 - smooth(0.84, 0.94));
        const boltReleaseBump = seatBump(0.83, 0.045);

        const rRoll = (0.42 - 0.14 * pouchLift - 0.18 * boltCant) * reloadBlend; // Cant rifle LEFT (+Z roll) to show magwell & bolt
        const rPitch =
          (0.16 + 0.06 * magOutLift + 0.10 * pouchLift - 0.06 * insertBump + 0.04 * boltReleaseBump) *
          reloadBlend;
        const rYaw = (0.28 - 0.08 * pouchLift + 0.08 * boltCant) * reloadBlend;

        _reloadPitchQ.setFromAxisAngle(_rightAxis, rPitch);
        _reloadYawQ.setFromAxisAngle(_upAxis, rYaw);
        _reloadRollQ.setFromAxisAngle(_forwardAxis, rRoll);
        _reloadWeaponDeltaQ.copy(_reloadYawQ).multiply(_reloadPitchQ).multiply(_reloadRollQ);

        // Reload weapon base sits comfortably in front of the right shoulder pocket, clear of chest/helmet
        _reloadButtTarget.set(
          Math.max(shoulderPosR.x + 0.052, 0.145),
          shoulderPosR.y - 0.145 + 0.028 * pouchLift + 0.026 * insertBump,
          Math.min(shoulderPosR.z - 0.085, -0.055) - 0.022 * boltCant + 0.014 * boltReleaseBump
        );
        _reloadWeaponTargetQuat.copy(_reloadWeaponDeltaQ).multiply(_qAlignWeaponToForward);

        _curButtPos.lerp(_reloadButtTarget, reloadBlend);
        _upperWeaponQuat.slerp(_reloadWeaponTargetQuat, reloadBlend);

        // Anti-clipping check for bolt bump / reload pose
        _reloadWeaponOffset.set(0, 0.018 * insertBump, 0.012 * boltReleaseBump);
        _curButtPos.add(_reloadWeaponOffset);

        // Track bolt rearward stroke (used on optional GLB scar-bolt bone)
        if (p >= 0.72 && p < 0.82) {
          reloadBoltBackM = smooth(0.72, 0.80) * 0.072;
        } else if (p >= 0.82 && p < 0.86) {
          reloadBoltBackM = (1 - smooth(0.82, 0.86)) * 0.072;
        }
        magHideNow = p >= 0.22 && p < 0.62;
      }

      // 3c. Lightweight torso/vest & right-shoulder clearance guard: prevent rifle butt/receiver from clipping body
      if (aimBlend < 0.99 || isReloading || idleReadyBlend > 1e-4) {
        const minClearX =
          _chestXform.pos.x + (isShoulderedStance ? 0.095 : idleReadyBlend > 1e-4 ? 0.155 : 0.145);
        const minClearFrontZ =
          _chestXform.pos.z - (isShoulderedStance ? 0.10 : idleReadyBlend > 1e-4 ? 0.12 : 0.165);
        const inTorsoY =
          _curButtPos.y > _pelvisXform.pos.y + 0.06 && _curButtPos.y < _chestXform.pos.y + 0.24;
        if (inTorsoY && _curButtPos.x < minClearX && _curButtPos.z > minClearFrontZ) {
          // Gently glide butt forward/outward so the stock & receiver stay outside the chest rig & shoulder
          if (_curButtPos.x >= _chestXform.pos.x) {
            _curButtPos.x = Math.max(_curButtPos.x, minClearX);
          } else {
            _curButtPos.z = Math.min(_curButtPos.z, minClearFrontZ);
          }
        }
      }

      _recoilShiftPos
        .set(0, 0, -recoilZ)
        .applyQuaternion(_tmpQ1.copy(_adsYawQ).multiply(_adsPitchQ))
        .add(_curButtPos);

      // Update rigidly locked weapon + right hand + fingers first
      for (let i = 0; i < weaponGripBones.length; i++) {
        const b = weaponGripBones[i];
        const st = restMap.get(b)!;
        const out = computedRoot.get(b)!;
        computeChildFromPivot(st, _restButtRoot, _recoilShiftPos, _upperWeaponQuat, null, out);
      }

      // Apply optional weapon bolt / mag bone offsets if the GLB exposes dedicated scar-* bones
      magHiddenForReload = magHideNow;
      if (weaponMagBone && weaponMagRestScale) {
        weaponMagBone.scale
          .copy(weaponMagRestScale)
          .multiplyScalar(magHideNow ? 0.001 : 1);
      }
      if (weaponBoltBone && reloadBoltBackM > 1e-5) {
        _tmpV1
          .set(0, 0, reloadBoltBackM)
          .applyQuaternion(
            _weaponAlignDeltaQ
              .copy(_upperWeaponQuat)
              .multiply(_tmpQ2.copy(_qAlignWeaponToForward).invert())
          );
        if (computedRoot.has(weaponBoltBone) && weaponGripBones.includes(weaponBoltBone)) {
          computedRoot.get(weaponBoltBone)!.pos.add(_tmpV1);
        } else if (weaponBoltRestLocalPos && weaponBoltBone.parent) {
          weaponBoltBone.parent.updateMatrixWorld(true);
          weaponBoltBone.parent.getWorldQuaternion(_parentWorldQuat);
          _invParentWorldQuat.copy(_parentWorldQuat).invert();
          _tmpV1.applyQuaternion(_rootWorldQuat).applyQuaternion(_invParentWorldQuat);
          weaponBoltBone.position.copy(weaponBoltRestLocalPos).add(_tmpV1);
        }
      }

      // Move left hand independently through the calm 6-stage reload path while keeping right hand 100% locked
      if (reloadBlend > 1e-4 && bones.leftHandBone && computedRoot.has(bones.leftHandBone)) {
        const p = rawReload ?? 1;
        const smooth = (a: number, b: number) => {
          const t = THREE.MathUtils.clamp((p - a) / Math.max(1e-4, b - a), 0, 1);
          return t * t * (3 - 2 * t);
        };
        // Delta rotation from aligned rifle space (-Z forward) to current posed rifle orientation
        _weaponAlignDeltaQ.copy(_upperWeaponQuat).multiply(_tmpQ2.copy(_qAlignWeaponToForward).invert());

        // Adapt reload magwell / charging-handle / foregrip positions to the equipped weapon's class & length
        // so SMGs, pistols, bullpups, shotguns, snipers, and LMGs don't mimic a fixed 0.96m FN SCAR.
        const wLen =
          typeof input.weaponLengthM === 'number' && Number.isFinite(input.weaponLengthM) && input.weaponLengthM > 0.15
            ? input.weaponLengthM
            : _weaponLenM;
        const wScale = THREE.MathUtils.clamp(wLen / _weaponLenM, 0.45, 1.38);
        const wCls = input.weaponClass;
        if (wCls === 'pistol') {
          _classMagwellOffset.copy(_handRFromButtAligned).add(_tmpV1.set(0, -0.055, 0.01));
          _classChargeOffset.copy(_handRFromButtAligned).add(_tmpV1.set(-0.015, 0.055, -0.04));
        } else if (wCls === 'smg') {
          _classMagwellOffset.set(-0.015, 0.02, -0.255 * wScale);
          _classChargeOffset.set(-0.048, 0.118, -0.26 * wScale);
        } else if (wCls === 'sniper' || wCls === 'dmr') {
          _classMagwellOffset.set(-0.018, 0.018, -0.34 * Math.min(wScale, 1.15));
          _classChargeOffset.set(0.032, 0.115, -0.24);
        } else if (wCls === 'lmg') {
          _classMagwellOffset.set(-0.035, 0.005, -0.33);
          _classChargeOffset.set(0.038, 0.125, -0.28);
        } else if (wCls === 'shotgun') {
          _classMagwellOffset.set(-0.018, 0.035, -0.31);
          _classChargeOffset.set(-0.045, 0.105, -0.27);
        } else {
          _classMagwellOffset.set(
            _magwellFromButtAligned.x,
            _magwellFromButtAligned.y,
            _magwellFromButtAligned.z * THREE.MathUtils.clamp(wScale, 0.72, 1.18)
          );
          _classChargeOffset.set(
            _chargingHandleFromButtAligned.x,
            _chargingHandleFromButtAligned.y,
            _chargingHandleFromButtAligned.z * THREE.MathUtils.clamp(wScale, 0.75, 1.12)
          );
        }
        _classForegripOffset.copy(_handLFromButtAligned);

        _reloadMagwellRoot
          .copy(_classMagwellOffset)
          .applyQuaternion(_weaponAlignDeltaQ)
          .add(_recoilShiftPos);
        _reloadMagDropEndRoot
          .set(-0.085, -0.175, 0.03)
          .applyQuaternion(_weaponAlignDeltaQ)
          .add(_reloadMagwellRoot);
        _reloadChargeRoot
          .copy(_classChargeOffset)
          .add(_tmpV1.set(0, 0, reloadBoltBackM))
          .applyQuaternion(_weaponAlignDeltaQ)
          .add(_recoilShiftPos);
        _reloadForegripRoot
          .copy(_classForegripOffset)
          .applyQuaternion(_weaponAlignDeltaQ)
          .add(_recoilShiftPos);
        // Front-left tactical vest pouch (الجعبة العسكرية) in soldier torso space
        _reloadPouchRoot
          .set(-0.115, -0.165, -0.155)
          .applyQuaternion(_chestXform.quat)
          .add(_chestXform.pos);

        // Save original foregrip-locked handL position before overriding for reload
        const lhOut = computedRoot.get(bones.leftHandBone)!;
        _reloadHandOrigPos.copy(lhOut.pos);

        if (isReloading) {
          // Ensure dropped empty magazine spawns reliably even if a frame skips past p=0.30
          if (p >= 0.24 && !reloadDropSpawned) {
            reloadDropSpawned = true;
            _reloadMagTiltQ.setFromAxisAngle(_rightAxis, 0.22);
            _reloadMagPoseQuat.copy(_weaponAlignDeltaQ).multiply(_reloadMagTiltQ);
            spawnDroppedMagazine(_reloadMagDropEndRoot, _reloadMagPoseQuat, currentFloorY);
          }

          if (p < 0.14) {
            // Stage 1: Left hand leaves foregrip and calmly grabs empty magazine
            _reloadLeftHandPos.lerpVectors(_reloadForegripRoot, _reloadMagwellRoot, smooth(0.0, 0.14));
          } else if (p < 0.24) {
            // Stage 2a: Pull empty magazine downward out of magwell
            const t = smooth(0.14, 0.23);
            _reloadLeftHandPos.lerpVectors(_reloadMagwellRoot, _reloadMagDropEndRoot, t);
            showHeldMag = true;
            _reloadMagPosePos.copy(_reloadLeftHandPos);
            _reloadMagTiltQ.setFromAxisAngle(_rightAxis, 0.22 * t);
            _reloadMagPoseQuat.copy(_weaponAlignDeltaQ).multiply(_reloadMagTiltQ);
          } else if (p < 0.36) {
            // Stage 2b -> 3a: Drop empty magazine to ground and glide calmly to tactical vest pouch (الجعبة العسكرية)
            _reloadLeftHandPos.lerpVectors(_reloadMagDropEndRoot, _reloadPouchRoot, smooth(0.24, 0.36));
          } else if (p < 0.44) {
            // Stage 3b: Reach into tactical pouch, pause calmly to grip, and draw fresh magazine upward
            const drawT = smooth(0.38, 0.44);
            _tmpV2.copy(_reloadPouchRoot).add(_tmpV1.set(0, 0.055, -0.02));
            _reloadLeftHandPos.lerpVectors(_reloadPouchRoot, _tmpV2, drawT);
            if (p >= 0.38) {
              showHeldMag = true;
              _reloadMagPosePos.copy(_reloadLeftHandPos);
              _reloadMagTiltQ.setFromAxisAngle(_forwardAxis, 0.16 * (1 - drawT));
              _reloadMagPoseQuat.copy(_weaponAlignDeltaQ).multiply(_reloadMagTiltQ);
            }
          } else if (p < 0.65) {
            // Stage 4: Guide fresh magazine smoothly from pouch clear below magwell and seat firmly upward
            const tUp = smooth(0.44, 0.60);
            const pouchLiftPos = _tmpV1.copy(_reloadPouchRoot).add(_tmpV2.set(0, 0.055, -0.02));
            const belowMagX = _reloadMagwellRoot.x;
            const belowMagY = _reloadMagwellRoot.y - 0.16;
            const belowMagZ = _reloadMagwellRoot.z + 0.01;
            if (p < 0.52) {
              const tMove = smooth(0.44, 0.52);
              _reloadLeftHandPos.set(
                THREE.MathUtils.lerp(pouchLiftPos.x, belowMagX, tMove),
                THREE.MathUtils.lerp(pouchLiftPos.y, belowMagY, tMove),
                THREE.MathUtils.lerp(pouchLiftPos.z, belowMagZ, tMove)
              );
            } else {
              const tSeat = smooth(0.52, 0.60);
              _reloadLeftHandPos.set(
                THREE.MathUtils.lerp(belowMagX, _reloadMagwellRoot.x, tSeat),
                THREE.MathUtils.lerp(belowMagY, _reloadMagwellRoot.y, tSeat),
                THREE.MathUtils.lerp(belowMagZ, _reloadMagwellRoot.z, tSeat)
              );
            }
            showHeldMag = p < 0.62;
            _reloadMagPosePos.copy(_reloadLeftHandPos);
            _reloadMagTiltQ.setFromAxisAngle(_rightAxis, 0.12 * (1 - tUp));
            _reloadMagPoseQuat.copy(_weaponAlignDeltaQ).multiply(_reloadMagTiltQ);
          } else if (p < 0.86) {
            // Stage 5: Reach charging handle (الترباس), pull rearward calmly, release
            const moveToBolt = smooth(0.65, 0.72);
            if (p < 0.72) {
              _reloadLeftHandPos.lerpVectors(_reloadMagwellRoot, _reloadChargeRoot, moveToBolt);
            } else {
              _reloadLeftHandPos.copy(_reloadChargeRoot);
            }
          } else {
            // Stage 6: Return smoothly to foregrip
            _reloadLeftHandPos.lerpVectors(_reloadChargeRoot, _reloadForegripRoot, smooth(0.86, 1.0));
          }

          lhOut.pos.lerp(_reloadLeftHandPos, reloadBlend);
          // Carry left-hand finger subtree rigidly with the moving left hand
          _reloadHandDelta.subVectors(lhOut.pos, _reloadHandOrigPos);
          if (_reloadHandDelta.lengthSq() > 1e-8) {
            for (let fi = 0; fi < leftHandSubtreeBones.length; fi++) {
              computedRoot.get(leftHandSubtreeBones[fi])!.pos.add(_reloadHandDelta);
            }
          }
        }
      }

      if (showHeldMag && reloadBlend > 0.05) {
        heldReloadMag.visible = true;
        heldReloadMag.position.copy(_reloadMagPosePos);
        heldReloadMag.quaternion.copy(_reloadMagPoseQuat);
        heldReloadMag.scale.setScalar(1);
      } else {
        heldReloadMag.visible = false;
      }

      // Compute live weapon mount transform right after moving weaponGripBones so per-weapon
      // left-hand IK targets exact grip geometry (handguard / foregrip / pistol support cup).
      if (bones.rightHandBone && computedRoot.has(bones.rightHandBone)) {
        if (input.isPistolGrip) {
          // Extend pistol stance cleanly forward & closer to centerline (two-handed stance)
          _tmpV1.set(-0.045, 0.015, -0.09).applyQuaternion(_chestXform.quat);
          computedRoot.get(bones.rightHandBone)!.pos.add(_tmpV1);
          for (let fi = 0; fi < rightHandSubtreeBones.length; fi++) {
            computedRoot.get(rightHandSubtreeBones[fi])!.pos.add(_tmpV1);
          }
        }
        _scarAlignInvQ.copy(_qAlignWeaponToForward).invert();
        _scarMountLocalQuat.copy(_upperWeaponQuat).multiply(_scarAlignInvQ);
        _activeRightGripLocal.copy(input.customRightGripLocal ?? _scarPistolGripLocal);
        _scarGripWorldOffset.copy(_activeRightGripLocal).applyQuaternion(_scarMountLocalQuat);
        _scarMountLocalPos.copy(computedRoot.get(bones.rightHandBone)!.pos).sub(_scarGripWorldOffset);
        scarMountValid = true;
      } else {
        scarMountValid = false;
      }

      const useCustomLeftGrip =
        !isReloading &&
        reloadBlend <= 1e-4 &&
        Boolean(input.customLeftGripLocal) &&
        scarMountValid &&
        Boolean(bones.leftHandBone && computedRoot.has(bones.leftHandBone));
      if (useCustomLeftGrip && input.customLeftGripLocal && bones.leftHandBone) {
        _customLeftTargetRoot
          .copy(input.customLeftGripLocal)
          .applyQuaternion(_scarMountLocalQuat)
          .add(_scarMountLocalPos);
        const lhOut = computedRoot.get(bones.leftHandBone)!;
        _customLeftDelta.subVectors(_customLeftTargetRoot, lhOut.pos);
        lhOut.pos.copy(_customLeftTargetRoot);
        if (_customLeftDelta.lengthSq() > 1e-8) {
          for (let fi = 0; fi < leftHandSubtreeBones.length; fi++) {
            computedRoot.get(leftHandSubtreeBones[fi])!.pos.add(_customLeftDelta);
          }
        }
      }

      // 3d. Reorient both palms & finger subtrees anatomically inside the posed weapon frame
      //     (so hands match each weapon's real grip geometry & turn inward on reload instead of
      //     remaining locked in the SCAR rest orientation).
      _weaponAlignedFrameQ.copy(_upperWeaponQuat).multiply(_invAlignWeaponToForward);

      if (rightHandRestBasis.hasBasis && (activeGripProgram || input.isLauncherGrip || input.isPistolGrip || input.leftGripShape)) {
        const rightTarget = activeGripProgram
          ? HAND_POSE_TARGETS[activeGripProgram.rightPoseKey]
          : input.isLauncherGrip
            ? HAND_POSE_TARGETS.rightLauncher
            : input.isPistolGrip
              ? HAND_POSE_TARGETS.rightPistol
              : HAND_POSE_TARGETS.rightStandard;
        applyHandAnatomicalOrientation(
          rightHandRestBasis,
          bones.rightHandBone,
          rightHandSubtreeBones,
          _weaponAlignedFrameQ,
          rightTarget.palm,
          rightTarget.finger,
          _handPoseDeltaQ,
          1
        );
      }

      if (leftHandRestBasis.hasBasis) {
        if (activeGripProgram || input.leftGripShape) {
          const leftTarget = activeGripProgram
            ? HAND_POSE_TARGETS.left[activeGripProgram.leftPoseKey]
            : (HAND_POSE_TARGETS.left[input.leftGripShape!] ??
              HAND_POSE_TARGETS.left.underbarrel);
          applyHandAnatomicalOrientation(
            leftHandRestBasis,
            bones.leftHandBone,
            leftHandSubtreeBones,
            _weaponAlignedFrameQ,
            leftTarget.palm,
            leftTarget.finger,
            _handPoseDeltaQ,
            1
          );
        }
        if (isReloading && reloadBlend > 1e-3 && rawReload !== null) {
          const isBoltStage = rawReload >= 0.65 && rawReload < 0.86;
          const reloadPoseTarget = isBoltStage
            ? HAND_POSE_TARGETS.left.reload_bolt
            : HAND_POSE_TARGETS.left.reload_mag;
          applyHandAnatomicalOrientation(
            leftHandRestBasis,
            bones.leftHandBone,
            leftHandSubtreeBones,
            _weaponAlignedFrameQ,
            reloadPoseTarget.palm,
            reloadPoseTarget.finger,
            _handPoseDeltaQ,
            reloadBlend
          );
        }
      }

      // 3e. Articulated FK finger bone curling & STRICT per-weapon thumb wrapping
      const liveTriggerPull = THREE.MathUtils.clamp(
        Math.max(recoilZ * 42, (input.recoilOffset ?? 0) * 42),
        0,
        1
      );
      const rightThumbSpec = activeGripProgram?.rightThumbWrap ?? null;
      const useDirectRifleRightThumb = activeGripProgram
        ? Boolean(rightThumbSpec) && rightThumbBones.length >= 3
        : !input.isLauncherGrip && !input.isPistolGrip && rightThumbBones.length >= 3;
      const rightFingerPreset = activeGripProgram
        ? FINGER_POSE_PRESETS[activeGripProgram.rightFingerPresetKey]
        : input.isLauncherGrip
          ? FINGER_POSE_PRESETS.rightLauncher
          : input.isPistolGrip
            ? FINGER_POSE_PRESETS.rightPistol
            : FINGER_POSE_PRESETS.rightRifle;
      applyFingerCurlPoses(
        rightFingerChains,
        bones.rightHandBone,
        rightFingerPreset,
        liveTriggerPull,
        1,
        useDirectRifleRightThumb
      );
      if (useDirectRifleRightThumb) {
        const rtMcp = rightThumbSpec?.mcp ?? { x: -0.56, y: 0.06, z: -0.82 };
        const rtTip = rightThumbSpec?.tip ?? { x: -0.86, y: -0.22, z: -0.46 };
        alignThumbChainInFrame(
          rightThumbBones,
          _weaponAlignedFrameQ,
          rtMcp,
          rtTip
        );
      }
      if (isReloading && reloadBlend > 1e-3 && rawReload !== null) {
        const isBoltStage = rawReload >= 0.65 && rawReload < 0.86;
        applyFingerCurlPoses(
          leftFingerChains,
          bones.leftHandBone,
          isBoltStage ? FINGER_POSE_PRESETS.leftReloadBolt : FINGER_POSE_PRESETS.leftReloadMag,
          0,
          reloadBlend
        );
      } else {
        const leftFingerPreset = activeGripProgram
          ? FINGER_POSE_PRESETS[activeGripProgram.leftFingerPresetKey]
          : input.leftGripShape === 'pistol_cup'
            ? FINGER_POSE_PRESETS.leftPistolCup
            : input.leftGripShape === 'vertical' || input.leftGripShape === 'rpg_rear_grip'
              ? FINGER_POSE_PRESETS.leftVertical
              : input.leftGripShape === 'underbarrel_wide'
                ? FINGER_POSE_PRESETS.leftUnderbarrelWide
                : FINGER_POSE_PRESETS.leftUnderbarrel;
        const leftThumbSpec = activeGripProgram?.leftThumbWrap ?? null;
        const useDirectRifleLeftThumb = activeGripProgram
          ? Boolean(leftThumbSpec) && leftThumbBones.length >= 3
          : !input.isLauncherGrip &&
            !input.isPistolGrip &&
            (!input.leftGripShape || input.leftGripShape === 'underbarrel') &&
            leftThumbBones.length >= 3;
        applyFingerCurlPoses(
          leftFingerChains,
          bones.leftHandBone,
          leftFingerPreset,
          0,
          1,
          useDirectRifleLeftThumb
        );
        if (useDirectRifleLeftThumb) {
          const ltMcp = leftThumbSpec?.mcp ?? { x: 0.36, y: 0.16, z: -0.92 };
          const ltTip = leftThumbSpec?.tip ?? { x: 0.68, y: 0.04, z: -0.73 };
          alignThumbChainInFrame(
            leftThumbBones,
            _weaponAlignedFrameQ,
            ltMcp,
            ltTip
          );
        }
      }

      // 4. Solve exact 2-bone analytical Law-of-Cosines IK for both arms from shoulder sockets
      //    to the placed wrist positions so arms stay naturally bent with zero stretch.
      const solveTwoBoneArmIK = (
        armRest: NonNullable<typeof armRestR>,
        shoulderPos: THREE.Vector3,
        poleDir: THREE.Vector3
      ) => {
        const targetHandPos = computedRoot.get(armRest.hand)!.pos;
        const upperOut = computedRoot.get(armRest.upper)!;
        const foreOut = computedRoot.get(armRest.fore)!;
        const l1 = armRest.l1;
        const l2 = armRest.l2;

        _ikTargetDir.subVectors(targetHandPos, shoulderPos);
        const rawDist = _ikTargetDir.length();
        const maxReach = Math.max(0.05, l1 + l2 - 0.004);
        const minReach = Math.max(0.02, Math.abs(l1 - l2) + 0.004);
        const d = THREE.MathUtils.clamp(rawDist, minReach, maxReach);
        if (rawDist > 1e-5) {
          _ikTargetDir.multiplyScalar(1 / rawDist);
        } else {
          _ikTargetDir.set(0, -1, 0);
        }
        const cosA = THREE.MathUtils.clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1);
        const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));

        _ikPoleDir.copy(poleDir).applyQuaternion(_chestXform.quat);
        _ikBendDir
          .copy(_ikPoleDir)
          .addScaledVector(_ikTargetDir, -_ikPoleDir.dot(_ikTargetDir));
        if (_ikBendDir.lengthSq() < 1e-6) {
          _ikBendDir.set(0, -1, 0);
        } else {
          _ikBendDir.normalize();
        }
        _ikElbowPos
          .copy(shoulderPos)
          .addScaledVector(_ikTargetDir, l1 * cosA)
          .addScaledVector(_ikBendDir, l1 * sinA);

        _ikUpperDir.subVectors(_ikElbowPos, shoulderPos).normalize();
        _ikForeDir.subVectors(targetHandPos, _ikElbowPos).normalize();

        upperOut.pos.copy(shoulderPos);
        upperOut.quat.setFromUnitVectors(armRest.d1, _ikUpperDir);
        foreOut.pos.copy(_ikElbowPos);
        foreOut.quat.setFromUnitVectors(armRest.d2, _ikForeDir);
      };

      if (input.elbowPoleR) {
        _activePoleR.set(input.elbowPoleR.x, input.elbowPoleR.y, input.elbowPoleR.z);
      } else {
        _activePoleR.copy(_scarIkPoleR);
      }
      if (input.elbowPoleL) {
        _activePoleL.set(input.elbowPoleL.x, input.elbowPoleL.y, input.elbowPoleL.z);
      } else {
        _activePoleL.copy(_scarIkPoleL);
      }

      if (
        tAds > 1e-4 ||
        reloadBlend > 1e-4 ||
        input.isPistolGrip ||
        idleReadyBlend > 1e-4 ||
        useCustomLeftGrip
      ) {
        // Gentle clavicle/shoulder follow-through keeps shoulder cap volume intact when reaching forward
        const applyRifleClavicleFollow = (
          shBone: THREE.Bone | null,
          armRest: NonNullable<typeof armRestR>,
          targetHandPos: THREE.Vector3,
          followFraction: number,
          maxAngleRad: number
        ) => {
          if (!shBone || !computedRoot.has(shBone)) return;
          const shOut = computedRoot.get(shBone)!;
          const armOut = computedRoot.get(armRest.upper)!;
          _clavRestDir.copy(armRest.d1).applyQuaternion(_chestXform.quat).normalize();
          _clavTargetDir.subVectors(targetHandPos, armOut.pos);
          if (_clavTargetDir.lengthSq() < 1e-6) return;
          _clavTargetDir.normalize();
          _clavFullSwingQ.setFromUnitVectors(_clavRestDir, _clavTargetDir);
          const angle = 2 * Math.acos(THREE.MathUtils.clamp(Math.abs(_clavFullSwingQ.w), 0, 1));
          if (angle < 1e-4) return;
          const alpha = Math.min(followFraction, maxAngleRad / angle);
          _clavDeltaQ.copy(_clavIdentityQ).slerp(_clavFullSwingQ, alpha);
          shOut.quat.premultiply(_clavDeltaQ);
          _clavOffset.subVectors(armOut.pos, shOut.pos).applyQuaternion(_clavDeltaQ);
          armOut.pos.copy(shOut.pos).add(_clavOffset);
        };
        applyRifleClavicleFollow(
          bones.leftShoulderBone,
          armRestL,
          computedRoot.get(armRestL.hand)!.pos,
          0.26,
          0.24
        );
        applyRifleClavicleFollow(
          bones.rightShoulderBone,
          armRestR,
          computedRoot.get(armRestR.hand)!.pos,
          0.14,
          0.12
        );
        // Always solve analytical 2-bone IK for BOTH arms on any non-built-in weapon so the
        // right wrist/elbow never rotates rigidly out of alignment with the weapon grip.
        solveTwoBoneArmIK(armRestR, shoulderPosR, _activePoleR);
        solveTwoBoneArmIK(armRestL, shoulderPosL, _activePoleL);
      } else {
        for (const b of [armRestR.upper, armRestR.fore, armRestL.upper, armRestL.fore]) {
          computeChildFromPivot(
            restMap.get(b)!,
            chestPivotRest,
            _chestXform.pos,
            _upperWeaponQuat,
            null,
            computedRoot.get(b)!
          );
        }
      }

      // Additive subtle right-shoulder pocket lift when aiming
      const rsBone = bones.rightShoulderBone;
      if (rsBone && computedRoot.has(rsBone) && tAds > 1e-4) {
        _rightShoulderAddDelta.setFromAxisAngle(
          _rightAxis,
          ADS_RIGHT_SHOULDER_LIFT_RAD * 0.5 * tAds
        );
        computedRoot.get(rsBone)!.quat.premultiply(_rightShoulderAddDelta);
      }
      void magHiddenForReload;
    } else {
      jokrMountValid = false;
      scarMountValid = false;
      heldReloadMag.visible = false;
      // Fallback for synthetic rigs without cross-chest SCAR forearms: rigid Euler shoulder-aim lift
      const armLiftPitchRad =
        Math.abs((ADS_RIGHT_ARM_LIFT_RAD + ADS_LEFT_ARM_LIFT_RAD) * 0.5) + targetDirPitch;
      const armInwardYawRad =
        ADS_SPINE_YAW_RAD + ADS_RIGHT_ARM_INWARD_RAD * 0.5 + targetDirYaw * 0.85 + recoilYawY;
      _adsPitchQ.setFromAxisAngle(_rightAxis, armLiftPitchRad + recoilPitchX);
      _adsYawQ.setFromAxisAngle(_upAxis, armInwardYawRad);
      _adsWeaponTargetQuat.copy(_adsYawQ).multiply(_adsPitchQ);

      _upperWeaponQuat
        .copy(_hipWeaponQuat)
        .slerp(_adsWeaponTargetQuat, aimBlend * standWeight);

      // Negative recoilOffsetZ kicks backward toward soldier shoulder (+Z); pocket lift raises buttstock to eye line
      const pocketLiftY = ADS_SHOULDER_POCKET_Y_M * aimBlend * standWeight;
      _recoilShiftPos
        .set(_swayPos.x * 0.65, pocketLiftY + _swayPos.y * 0.65, -recoilZ + _swayPos.z * 0.65)
        .applyQuaternion(_upperWeaponQuat)
        .add(_chestXform.pos);
      for (let i = 0; i < rigidUpperBodyBones.length; i++) {
        const b = rigidUpperBodyBones[i];
        const st = restMap.get(b)!;
        const out = computedRoot.get(b)!;
        computeChildFromPivot(st, chestPivotRest, _recoilShiftPos, _upperWeaponQuat, null, out);
      }

      // Additive RightShoulder / Clavicle_R elevation rotation (a * -0.12 rad) to seat shoulder pocket
      // snugly against the FN SCAR buttstock; LeftHand/RightHand/fingers are untouched.
      const rsBone = bones.rightShoulderBone;
      if (rsBone && computedRoot.has(rsBone) && aimBlend > 1e-4) {
        _rightShoulderAddDelta.setFromAxisAngle(
          _rightAxis,
          ADS_RIGHT_SHOULDER_LIFT_RAD * aimBlend * standWeight
        );
        computedRoot.get(rsBone)!.quat.premultiply(_rightShoulderAddDelta);
      }
    }

    // -------------------------------------------------------------------------
    // 5. Left & Right Leg two-joint FK chains (Pitch-only + fixed 0.04 rad spread)
    //    Isolated from pelvis yaw twist so both legs swing strictly straight & parallel!
    // -------------------------------------------------------------------------
    _legBaseQuat.copy(_pelvisRot); // pitch-only base (no pelvis yaw flare)

    const solveLegChain = (
      thighBone: THREE.Bone | undefined,
      kneeBone: THREE.Bone | undefined,
      footBone: THREE.Bone | undefined,
      toesBone: THREE.Bone | undefined,
      thighAngle: number,
      kneeAngle: number,
      footAngle: number,
      abductionFixRad: number,
      strafeAbductRad: number,
      footYawOutRad: number,
      thighOut: RigidTransform,
      kneeOut: RigidTransform,
      footOut: RigidTransform,
      toesOut: RigidTransform
    ) => {
      // Narrow parallel stance (±LEG_ABDUCTION_RAD) on pure forward gait; crossover abduction on strafe
      _thighSpreadQ.setFromAxisAngle(_forwardAxis, (abductionFixRad + strafeAbductRad) * standWeight);
      _thighRot.setFromAxisAngle(_rightAxis, thighAngle).multiply(_thighSpreadQ);
      _kneeRot.setFromAxisAngle(_rightAxis, kneeAngle);
      _footYawQ.setFromAxisAngle(_upAxis, footYawOutRad);
      _footRot.setFromAxisAngle(_rightAxis, footAngle).multiply(_footYawQ);

      const thighRest = thighBone ? restMap.get(thighBone) : undefined;
      if (thighRest) {
        computeChildFromPivot(
          thighRest,
          _pelvisRestPos,
          _pelvisXform.pos,
          _legBaseQuat,
          _thighRot,
          thighOut
        );
        computedRoot.get(thighBone!)!.pos.copy(thighOut.pos);
        computedRoot.get(thighBone!)!.quat.copy(thighOut.quat);
      } else {
        thighOut.pos.copy(_pelvisXform.pos);
        thighOut.quat.copy(_thighRot).multiply(_legBaseQuat);
      }

      const kneeRest = kneeBone ? restMap.get(kneeBone) : undefined;
      const kPivotRest = thighRest ? thighRest.restRootPos : _pelvisRestPos;
      const kPivotCur = thighRest ? thighOut.pos : _pelvisXform.pos;
      if (kneeRest) {
        computeChildFromPivot(
          kneeRest,
          kPivotRest,
          kPivotCur,
          thighOut.quat,
          _kneeRot,
          kneeOut
        );
        computedRoot.get(kneeBone!)!.pos.copy(kneeOut.pos);
        computedRoot.get(kneeBone!)!.quat.copy(kneeOut.quat);
      } else {
        kneeOut.pos.copy(kPivotCur);
        kneeOut.quat.copy(_kneeRot).multiply(thighOut.quat);
      }

      const footRest = footBone ? restMap.get(footBone) : undefined;
      const fPivotRest = kneeRest ? kneeRest.restRootPos : kPivotRest;
      const fPivotCur = kneeRest ? kneeOut.pos : kPivotCur;
      if (footRest) {
        computeChildFromPivot(
          footRest,
          fPivotRest,
          fPivotCur,
          kneeOut.quat,
          _footRot,
          footOut
        );
        computedRoot.get(footBone!)!.pos.copy(footOut.pos);
        computedRoot.get(footBone!)!.quat.copy(footOut.quat);
      } else {
        footOut.pos.copy(fPivotCur);
        footOut.quat.copy(_footRot).multiply(kneeOut.quat);
      }

      const toesRest = toesBone ? restMap.get(toesBone) : undefined;
      if (toesRest) {
        const tPivotRest = footRest ? footRest.restRootPos : fPivotRest;
        const tPivotCur = footRest ? footOut.pos : fPivotCur;
        computeChildFromPivot(
          toesRest,
          tPivotRest,
          tPivotCur,
          footOut.quat,
          null,
          toesOut
        );
        computedRoot.get(toesBone!)!.pos.copy(toesOut.pos);
        computedRoot.get(toesBone!)!.quat.copy(toesOut.quat);
      }
    };

    const applyMocapLegDirs = (
      thighBone: THREE.Bone | undefined,
      kneeBone: THREE.Bone | undefined,
      footBone: THREE.Bone | undefined,
      toesBone: THREE.Bone | undefined,
      targetThighDir: THREE.Vector3,
      targetShinDir: THREE.Vector3,
      targetFootDir: THREE.Vector3,
      thighOut: RigidTransform,
      kneeOut: RigidTransform,
      footOut: RigidTransform,
      toesOut: RigidTransform
    ) => {
      if (mocapRunWeight <= 1e-4) return;
      const thighRest = thighBone ? restMap.get(thighBone) : undefined;
      const kneeRest = kneeBone ? restMap.get(kneeBone) : undefined;
      const footRest = footBone ? restMap.get(footBone) : undefined;
      const toesRest = toesBone ? restMap.get(toesBone) : undefined;

      // 1. Align thigh world segment direction toward real Mixamo Rifle Run thigh
      if (thighRest && kneeRest) {
        _mocapRestDir.subVectors(kneeRest.restRootPos, thighRest.restRootPos);
        if (_mocapRestDir.lengthSq() > 1e-6) {
          _mocapRestDir.normalize();
          _mocapSegQ.setFromUnitVectors(_mocapRestDir, targetThighDir);
          thighOut.quat.slerp(_mocapSegQ, mocapRunWeight);
          computedRoot.get(thighBone!)!.quat.copy(thighOut.quat);
        }
        _mocapSegOffset.subVectors(kneeRest.restRootPos, thighRest.restRootPos).applyQuaternion(thighOut.quat);
        kneeOut.pos.copy(thighOut.pos).add(_mocapSegOffset);
        computedRoot.get(kneeBone!)!.pos.copy(kneeOut.pos);
      }

      // 2. Align shin world segment direction toward real Mixamo Rifle Run shin (crisp heel-kick!)
      if (kneeRest && footRest) {
        _mocapRestDir.subVectors(footRest.restRootPos, kneeRest.restRootPos);
        if (_mocapRestDir.lengthSq() > 1e-6) {
          _mocapRestDir.normalize();
          _mocapSegQ.setFromUnitVectors(_mocapRestDir, targetShinDir);
          kneeOut.quat.slerp(_mocapSegQ, mocapRunWeight);
          computedRoot.get(kneeBone!)!.quat.copy(kneeOut.quat);
        }
        _mocapSegOffset.subVectors(footRest.restRootPos, kneeRest.restRootPos).applyQuaternion(kneeOut.quat);
        footOut.pos.copy(kneeOut.pos).add(_mocapSegOffset);
        computedRoot.get(footBone!)!.pos.copy(footOut.pos);
      }

      // 3. Align foot world segment direction toward real Mixamo Rifle Run ankle plant/toe-off
      if (footRest && toesRest) {
        _mocapRestDir.subVectors(toesRest.restRootPos, footRest.restRootPos);
        if (_mocapRestDir.lengthSq() > 1e-6) {
          _mocapRestDir.normalize();
          _mocapSegQ.setFromUnitVectors(_mocapRestDir, targetFootDir);
          footOut.quat.slerp(_mocapSegQ, mocapRunWeight);
          computedRoot.get(footBone!)!.quat.copy(footOut.quat);
        }
        _mocapSegOffset.subVectors(toesRest.restRootPos, footRest.restRootPos).applyQuaternion(footOut.quat);
        toesOut.pos.copy(footOut.pos).add(_mocapSegOffset);
        toesOut.quat.copy(footOut.quat);
        computedRoot.get(toesBone!)!.pos.copy(toesOut.pos);
        computedRoot.get(toesBone!)!.quat.copy(toesOut.quat);
      }
    };

    solveLegChain(
      byRole.leftThigh,
      byRole.leftKnee,
      byRole.leftFoot,
      byRole.leftToes,
      finalThighL,
      finalKneeL,
      finalFootL,
      abductionFixL,
      strafeAbductL,
      footToeOutRad,
      _thighLXform,
      _kneeLXform,
      _footLXform,
      _toesLXform
    );
    applyMocapLegDirs(
      byRole.leftThigh,
      byRole.leftKnee,
      byRole.leftFoot,
      byRole.leftToes,
      _mocapFrame.thighDirL,
      _mocapFrame.shinDirL,
      _mocapFrame.footDirL,
      _thighLXform,
      _kneeLXform,
      _footLXform,
      _toesLXform
    );

    solveLegChain(
      byRole.rightThigh,
      byRole.rightKnee,
      byRole.rightFoot,
      byRole.rightToes,
      finalThighR,
      finalKneeR,
      finalFootR,
      abductionFixR,
      strafeAbductR,
      -footToeOutRad,
      _thighRXform,
      _kneeRXform,
      _footRXform,
      _toesRXform
    );
    applyMocapLegDirs(
      byRole.rightThigh,
      byRole.rightKnee,
      byRole.rightFoot,
      byRole.rightToes,
      _mocapFrame.thighDirR,
      _mocapFrame.shinDirR,
      _mocapFrame.footDirR,
      _thighRXform,
      _kneeRXform,
      _footRXform,
      _toesRXform
    );

    // -------------------------------------------------------------------------
    // 6. Exact ground-pinning shift (applied internally to skeleton bones!)
    //    - Standing / Walk / Run / Crouch: pin lowest foot/toe sole to Y = 0.000m
    //    - Prone: keep pelvis smoothly at Y ≈ 0.15m (only lift if foot dips below 0)
    // -------------------------------------------------------------------------
    let groundShiftY = 0;
    if (footRestBones.length > 0) {
      let minSoleY = Infinity;
      for (let i = 0; i < footRestBones.length; i++) {
        const fb = footRestBones[i];
        const st = restMap.get(fb)!;
        const xf = computedRoot.get(fb)!;
        // Scale sole offset down gracefully during prone so horizontal boots sit naturally
        const soleOff = st.soleOffsetY * (1 - 0.85 * prone);
        const soleY = xf.pos.y - soleOff;
        if (soleY < minSoleY) minSoleY = soleY;
      }
      if (Number.isFinite(minSoleY)) {
        if (prone < 0.85) {
          // Exact contact at Y = 0 for standing and crouching (unclamped downward drop for crouch).
          // During fast running, cap downward drop so the soldier maintains an athletic posture instead of duck-walking.
          const maxRunDrop = THREE.MathUtils.lerp(-0.1, -0.75, Math.max(crouch, 1 - sprintFactor * moveWeight));
          const pinShift = Math.max(-minSoleY, maxRunDrop);
          groundShiftY = pinShift * (1 - prone);
          // Never allow feet/toes to sink below ground plane Y = 0
          if (minSoleY + groundShiftY < 0) {
            groundShiftY += -(minSoleY + groundShiftY);
          }
        } else if (minSoleY < 0) {
          groundShiftY = -minSoleY;
        }
      }
    }

    // Keep weapon mount transforms in the exact same ground-pinned soldierRoot space as the committed bones
    if (jokrMountValid) {
      _jokrMountLocalPos.y += groundShiftY;
    }
    if (scarMountValid) {
      _scarMountLocalPos.y += groundShiftY;
    }

    // -------------------------------------------------------------------------
    // 7. Commit all computed bone transforms in topological order (parents first)
    // -------------------------------------------------------------------------
    void _tmpQ1;
    void _identityXform;
    for (let i = 0; i < commitOrder.length; i++) {
      const b = commitOrder[i];
      const xf = computedRoot.get(b)!;
      commitBone(b, xf, groundShiftY);
    }

    soldierRoot.updateMatrixWorld(true);
  };

  const getJokrMountTransform = (
    posOut: THREE.Vector3,
    quatOut: THREE.Quaternion
  ): boolean => {
    if (!jokrMountValid) return false;
    posOut.copy(_jokrMountLocalPos);
    quatOut.copy(_jokrMountLocalQuat);
    return true;
  };

  const getScarMountTransform = (
    posOut: THREE.Vector3,
    quatOut: THREE.Quaternion
  ): boolean => {
    if (!scarMountValid) return false;
    posOut.copy(_scarMountLocalPos);
    quatOut.copy(_scarMountLocalQuat);
    return true;
  };

  return {
    bones,
    hasRigBones,
    weaponLockBone,
    muzzleSocket,
    getJokrMountTransform,
    getScarMountTransform,
    resetToRestPose,
    update,
    dispose,
  };
}
