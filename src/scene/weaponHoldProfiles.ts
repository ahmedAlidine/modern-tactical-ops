import * as THREE from 'three';
import { WeaponId } from '../types/controls';

/**
 * Pure, anatomically grounded weapon hold profiles & analytical two-bone arm IK solver
 * for the three core weapons in the game:
 *  - `ak47`: shoulder-pocket rifle carry (right hand on pistol grip, left hand on wooden handguard)
 *  - `at4`:  over-the-right-shoulder 84mm launcher (right hand on rear trigger grip, left hand on front ribbed grip)
 *  - `jokr`: high over-the-right-shoulder FGM-148 Javelin (dual hands on side-by-side CLU control yoke)
 *
 * All offsets are in game player space relative to the soldier's live RightShoulder/clavicle anchor:
 *   +X = right, +Y = up, -Z = forward (aim line).
 */

export type CoreHeldWeaponId = 'ak47' | 'at4' | 'jokr' | 'bazooka' | 'm1garand';
export type WeaponCarryStyle = 'shoulder_rifle' | 'shoulder_tube' | 'clu_launcher';

export interface Vec3Tuple {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/**
 * Weapon-local anatomical hand orientation & finger flexion target.
 *  - `fingerDir`: direction from wrist (`Hand`) toward knuckles/fingers (`HandIndex1`).
 *  - `palmNormal`: outward normal from the palm surface pressing onto the grip.
 *  - `palmThicknessM`: offset from grip centerline back along `-palmNormal` so palm kisses surface without clipping.
 *  - `indexCurlRad`: local +X flexion for `Index1`, `Index2`, `Index3` (fused 4-finger mitten on Ukrainian GLB).
 *  - `thumbCurlRad`: local +X flexion for `Thumb1`, `Thumb2`, `Thumb3` wrapping the opposite side of the grip.
 */
export interface HandGripFrame {
  readonly fingerDir: Vec3Tuple;
  readonly palmNormal: Vec3Tuple;
  readonly palmThicknessM: number;
  readonly indexCurlRad: readonly [number, number, number];
  readonly thumbCurlRad: readonly [number, number, number];
}

export interface WeaponHoldProfile {
  readonly id: CoreHeldWeaponId;
  readonly carryStyle: WeaponCarryStyle;
  /** Offset of the weapon's local origin relative to the soldier's right-shoulder anchor in player space (aiming/ready). */
  readonly aimMountOffset: Vec3Tuple;
  /** Offset of the weapon's local origin during relaxed idle/low-ready carry. */
  readonly idleMountOffset: Vec3Tuple;
  /** Offset of the weapon's local origin during sprint carry. */
  readonly sprintMountOffset: Vec3Tuple;
  /** Local weapon Euler angles (radians, YXZ order) when aiming. */
  readonly aimEuler: Vec3Tuple;
  /** Local weapon Euler angles (radians, YXZ order) during relaxed idle. */
  readonly idleEuler: Vec3Tuple;
  /** Local weapon Euler angles (radians, YXZ order) during sprint. */
  readonly sprintEuler: Vec3Tuple;
  /** Exact 3D mesh grip coordinate for the right hand in weapon local space (meters). */
  readonly rightGripLocal: Vec3Tuple;
  /** Exact 3D mesh grip coordinate for the left hand in weapon local space (meters). */
  readonly leftGripLocal: Vec3Tuple;
  /** Optional baked default right-hand local Z offset along weapon in meters. */
  readonly rightHandZ?: number;
  /** Optional baked default left-hand local Z offset along weapon in meters. */
  readonly leftHandZ?: number;
  /** Anatomical weapon-local grip frame for the right hand. */
  readonly rightHandFrame: HandGripFrame;
  /** Anatomical weapon-local grip frame for the left hand. */
  readonly leftHandFrame: HandGripFrame;
  /** Right elbow pole hint direction in player space (unit-like direction). */
  readonly rightElbowPole: Vec3Tuple;
  /** Left elbow pole hint direction in player space (unit-like direction). */
  readonly leftElbowPole: Vec3Tuple;
  /** Weight [0..1] of how strongly aimPitch pitches the weapon & arms together. */
  readonly aimPitchFactor: number;
}

export const WEAPON_HOLD_PROFILES: Readonly<Record<CoreHeldWeaponId, WeaponHoldProfile>> = {
  ak47: {
    id: 'ak47',
    carryStyle: 'shoulder_rifle',
    // Buttstock rear is at local z = +0.265 -> calibrated with user offset (0, 0, -0.075)
    aimMountOffset: { x: 0.01, y: -0.04, z: -0.36 },
    idleMountOffset: { x: 0.022, y: -0.095, z: -0.345 },
    // Unified Low Ready sprint carry (muzzle tilted slightly downward across chest)
    sprintMountOffset: { x: -0.045, y: -0.135, z: -0.37 },
    aimEuler: { x: 0.0, y: 0.0, z: 0.0 },
    idleEuler: { x: -0.06, y: 0.14, z: -0.03 },
    sprintEuler: { x: -0.24, y: 0.52, z: 0.10 },
    // Matches AK47_RIFLE_DIMENSIONS.rightGrip & leftHandSupportGrip
    rightGripLocal: { x: 0.0, y: 0.0, z: 0.0 },
    leftGripLocal: { x: -0.012, y: 0.052, z: -0.255 },
    rightHandFrame: {
      // Right palm presses left (-X) against pistol grip; fingers wrap forward & slightly down; thumb points UP
      fingerDir: { x: 0.0, y: -0.22, z: -0.975 },
      palmNormal: { x: -1.0, y: 0.0, z: 0.0 },
      palmThicknessM: 0.018,
      indexCurlRad: [0.82, 0.95, 0.68],
      thumbCurlRad: [0.42, 0.48, 0.30],
    },
    leftHandFrame: {
      // Angled tactical cradle verified against actual GLB hand bone lengths (I1-I4 hug x=[-0.02..+0.04], y=[0.02..0.09]):
      // keeps palm pressing UP & INWARD on the wooden handguard with no vertical fin sticking above the receiver.
      fingerDir: { x: 0.32, y: -0.35, z: -0.88 },
      palmNormal: { x: 0.68, y: 0.72, z: -0.12 },
      palmThicknessM: 0.042,
      indexCurlRad: [0.95, 1.25, 1.05],
      thumbCurlRad: [0.35, 0.42, 0.25],
    },
    // Natural bent elbows kept cleanly outside torso/plate carrier
    rightElbowPole: { x: 0.78, y: -0.58, z: 0.14 },
    leftElbowPole: { x: -0.78, y: -0.60, z: -0.14 },
    aimPitchFactor: 1.0,
  },
  at4: {
    id: 'at4',
    carryStyle: 'shoulder_tube',
    // Launch tube center is local y = +0.048 (radius 0.043m); calibrated with user offset
    // (-0.07, -0.035, -0.115) and hand Z offsets (+0.02, +0.02).
    aimMountOffset: { x: 0.028, y: 0.093, z: -0.3 },
    idleMountOffset: { x: 0.038, y: 0.083, z: -0.29 },
    // Unified Low Ready sprint carry (muzzle tilted slightly downward across chest)
    sprintMountOffset: { x: -0.045, y: -0.01, z: -0.36 },
    aimEuler: { x: 0.0, y: 0.0, z: 0.0 },
    idleEuler: { x: 0.04, y: 0.03, z: -0.02 },
    sprintEuler: { x: -0.22, y: 0.44, z: 0.08 },
    // Base weaponsModel.ts grips shifted by user calibrated rightHandZ/leftHandZ (+0.02, +0.02)
    rightGripLocal: { x: 0.0, y: -0.036, z: 0.005 },
    leftGripLocal: { x: 0.0, y: -0.032, z: -0.215 },
    rightHandFrame: {
      // Tight wrap on at4RearGrip: downward tilt + strong curl prevents oversized glove from jutting forward
      fingerDir: { x: 0.0, y: -0.32, z: -0.947 },
      palmNormal: { x: -1.0, y: 0.0, z: 0.0 },
      palmThicknessM: 0.028,
      indexCurlRad: [1.10, 1.30, 1.12],
      thumbCurlRad: [0.50, 0.58, 0.34],
    },
    leftHandFrame: {
      // Tight vertical wrap on ribbed at4FrontGrip cylinder: palm inward (+X), thumb UP, strong downward curl
      // so the large GLB hand wraps cleanly around the grip instead of sticking straight out under the barrel.
      fingerDir: { x: 0.0, y: -0.24, z: -0.971 },
      palmNormal: { x: 1.0, y: 0.0, z: 0.0 },
      palmThicknessM: 0.034,
      indexCurlRad: [1.12, 1.32, 1.14],
      thumbCurlRad: [0.50, 0.58, 0.35],
    },
    // Right elbow braces outward/down; left elbow swings wide & forward outside the vest
    rightElbowPole: { x: 0.72, y: -0.66, z: 0.08 },
    leftElbowPole: { x: -0.82, y: -0.55, z: -0.18 },
    aimPitchFactor: 0.9,
  },
  jokr: {
    id: 'jokr',
    carryStyle: 'clu_launcher',
    // Heavy 127mm FGM-148 Javelin tube calibrated with user offset (-0.065, -0.065, -0.12).
    aimMountOffset: { x: 0.04, y: 0.11, z: -0.345 },
    idleMountOffset: { x: 0.047, y: 0.1, z: -0.335 },
    // Unified Low Ready sprint carry (muzzle tilted slightly downward across chest)
    sprintMountOffset: { x: -0.035, y: -0.017, z: -0.375 },
    aimEuler: { x: 0.10, y: 0.0, z: 0.0 },
    idleEuler: { x: 0.12, y: 0.04, z: -0.02 },
    sprintEuler: { x: -0.22, y: 0.42, z: 0.08 },
    // Matches weaponsModel.ts buildCluHandgripSide:
    //   jRightGripX = +0.032, jLeftGripX = -0.228, jGripY = -0.088, jGripZ = -0.135
    rightGripLocal: { x: 0.032, y: -0.088, z: -0.135 },
    leftGripLocal: { x: -0.228, y: -0.088, z: -0.135 },
    rightHandFrame: {
      // Matches raked right CLU handle (jGripRakeX = -0.26, rz = -0.05) with tight wrap
      fingerDir: { x: -0.05, y: -0.34, z: -0.939 },
      palmNormal: { x: -0.995, y: 0.05, z: 0.03 },
      palmThicknessM: 0.028,
      indexCurlRad: [1.10, 1.30, 1.12],
      thumbCurlRad: [0.48, 0.56, 0.34],
    },
    leftHandFrame: {
      // Matches raked left CLU handle (jGripRakeX = -0.26, rz = +0.05) with tight wrap
      fingerDir: { x: 0.05, y: -0.34, z: -0.939 },
      palmNormal: { x: 0.995, y: 0.05, z: 0.03 },
      palmThicknessM: 0.028,
      indexCurlRad: [1.10, 1.30, 1.12],
      thumbCurlRad: [0.48, 0.56, 0.34],
    },
    // Both elbows clearly outside the plate carrier (left elbow forward & wide to eliminate torso clipping)
    rightElbowPole: { x: 0.72, y: -0.66, z: 0.08 },
    leftElbowPole: { x: -0.86, y: -0.48, z: -0.20 },
    aimPitchFactor: 0.85,
  },
  bazooka: {
    id: 'bazooka',
    carryStyle: 'shoulder_tube',
    // Hosted low-poly_rpg-7.glb tube centered at local y = +0.046; right trigger grip at (0, -0.068, 0.12)
    aimMountOffset: { x: 0.032, y: 0.095, z: -0.35 },
    idleMountOffset: { x: 0.042, y: 0.085, z: -0.34 },
    sprintMountOffset: { x: -0.042, y: -0.015, z: -0.38 },
    aimEuler: { x: 0.0, y: 0.0, z: 0.0 },
    idleEuler: { x: 0.04, y: 0.03, z: -0.02 },
    sprintEuler: { x: -0.22, y: 0.44, z: 0.08 },
    // Matches hostedWeapons.ts buildNormalizedRpgProto measured grip sockets
    rightGripLocal: { x: 0.0, y: -0.068, z: 0.12 },
    leftGripLocal: { x: 0.0, y: -0.062, z: -0.10 },
    rightHandFrame: {
      fingerDir: { x: 0.0, y: -0.32, z: -0.947 },
      palmNormal: { x: -1.0, y: 0.0, z: 0.0 },
      palmThicknessM: 0.028,
      indexCurlRad: [1.10, 1.30, 1.12],
      thumbCurlRad: [0.50, 0.58, 0.34],
    },
    leftHandFrame: {
      fingerDir: { x: 0.0, y: -0.24, z: -0.971 },
      palmNormal: { x: 1.0, y: 0.0, z: 0.0 },
      palmThicknessM: 0.034,
      indexCurlRad: [1.12, 1.32, 1.14],
      thumbCurlRad: [0.50, 0.58, 0.35],
    },
    rightElbowPole: { x: 0.72, y: -0.66, z: 0.08 },
    leftElbowPole: { x: -0.82, y: -0.55, z: -0.18 },
    aimPitchFactor: 0.9,
  },
  m1garand: {
    id: 'm1garand',
    carryStyle: 'shoulder_rifle',
    // Hosted ThirdPersonM4A1 calibrated from ak47 base with user offset
    // (-0.055, 0.005, -0.01) and hand Z offsets (+0.045, +0.045).
    aimMountOffset: { x: -0.045, y: -0.035, z: -0.37 },
    idleMountOffset: { x: -0.033, y: -0.09, z: -0.355 },
    sprintMountOffset: { x: -0.1, y: -0.13, z: -0.38 },
    aimEuler: { x: 0.0, y: 0.0, z: 0.0 },
    idleEuler: { x: -0.06, y: 0.14, z: -0.03 },
    sprintEuler: { x: -0.24, y: 0.52, z: 0.10 },
    rightGripLocal: { x: 0.0, y: 0.0, z: 0.0 },
    leftGripLocal: { x: -0.012, y: 0.052, z: -0.255 },
    rightHandZ: 0.045,
    leftHandZ: 0.045,
    rightHandFrame: {
      fingerDir: { x: 0.0, y: -0.22, z: -0.975 },
      palmNormal: { x: -1.0, y: 0.0, z: 0.0 },
      palmThicknessM: 0.018,
      indexCurlRad: [0.82, 0.95, 0.68],
      thumbCurlRad: [0.42, 0.48, 0.30],
    },
    leftHandFrame: {
      fingerDir: { x: 0.32, y: -0.35, z: -0.88 },
      palmNormal: { x: 0.68, y: 0.72, z: -0.12 },
      palmThicknessM: 0.042,
      indexCurlRad: [0.95, 1.25, 1.05],
      thumbCurlRad: [0.35, 0.42, 0.25],
    },
    rightElbowPole: { x: 0.78, y: -0.58, z: 0.14 },
    leftElbowPole: { x: -0.78, y: -0.60, z: -0.14 },
    aimPitchFactor: 1.0,
  },
};

export function getWeaponHoldProfile(weaponId: WeaponId): WeaponHoldProfile {
  if (weaponId === 'at4') return WEAPON_HOLD_PROFILES.at4;
  if (weaponId === 'jokr') return WEAPON_HOLD_PROFILES.jokr;
  if (weaponId === 'bazooka') return WEAPON_HOLD_PROFILES.bazooka;
  if (weaponId === 'm1garand') return WEAPON_HOLD_PROFILES.m1garand;
  return WEAPON_HOLD_PROFILES.ak47;
}

const _basisX = new THREE.Vector3();
const _basisY = new THREE.Vector3();
const _basisZ = new THREE.Vector3();
const _basisMat = new THREE.Matrix4();

/**
 * Builds a right-handed orthonormal basis quaternion where:
 *   +Y = distal (`fingerDir`, wrist -> knuckles/fingers)
 *   +Z = outward palm normal (`palmNormal`, orthonormalized perpendicular to +Y)
 *   +X = +Y × +Z (thumb side on right hand, pinky side on left hand)
 */
export function computeCanonicalHandBasisQuat(
  fingerDir: THREE.Vector3,
  palmNormal: THREE.Vector3,
  outQuat: THREE.Quaternion
): THREE.Quaternion {
  _basisY.copy(fingerDir);
  if (_basisY.lengthSq() < 1e-8) {
    _basisY.set(0, 0, -1);
  } else {
    _basisY.normalize();
  }

  // Gram-Schmidt orthogonalize palmNormal against fingerDir
  const dot = palmNormal.dot(_basisY);
  _basisZ.copy(palmNormal).addScaledVector(_basisY, -dot);
  if (_basisZ.lengthSq() < 1e-8) {
    if (Math.abs(_basisY.x) < 0.8) _basisZ.set(-1, 0, 0);
    else _basisZ.set(0, 1, 0);
    _basisZ.addScaledVector(_basisY, -_basisZ.dot(_basisY));
  }
  _basisZ.normalize();

  _basisX.crossVectors(_basisY, _basisZ).normalize();
  _basisMat.makeBasis(_basisX, _basisY, _basisZ);
  return outQuat.setFromRotationMatrix(_basisMat).normalize();
}

export interface InterpolatedWeaponHoldPose {
  mountOffset: THREE.Vector3;
  euler: THREE.Euler;
}

/**
 * Smoothly blends between idle, aim, and sprint mount poses for the given weapon.
 * Zero-GC: writes directly into caller-provided `out`.
 */
export function evaluateWeaponHoldMount(
  profile: WeaponHoldProfile,
  aimBlend: number,
  sprintBlend: number,
  outOffset: THREE.Vector3,
  outEuler: THREE.Euler
): void {
  const a = Math.max(0, Math.min(1, aimBlend));
  const s = Math.max(0, Math.min(1, sprintBlend)) * (1 - a);

  let ox = profile.idleMountOffset.x + (profile.aimMountOffset.x - profile.idleMountOffset.x) * a;
  let oy = profile.idleMountOffset.y + (profile.aimMountOffset.y - profile.idleMountOffset.y) * a;
  let oz = profile.idleMountOffset.z + (profile.aimMountOffset.z - profile.idleMountOffset.z) * a;

  ox += (profile.sprintMountOffset.x - ox) * s;
  oy += (profile.sprintMountOffset.y - oy) * s;
  oz += (profile.sprintMountOffset.z - oz) * s;
  outOffset.set(ox, oy, oz);

  let ex = profile.idleEuler.x + (profile.aimEuler.x - profile.idleEuler.x) * a;
  let ey = profile.idleEuler.y + (profile.aimEuler.y - profile.idleEuler.y) * a;
  let ez = profile.idleEuler.z + (profile.aimEuler.z - profile.idleEuler.z) * a;

  ex += (profile.sprintEuler.x - ex) * s;
  ey += (profile.sprintEuler.y - ey) * s;
  ez += (profile.sprintEuler.z - ez) * s;
  outEuler.set(ex, ey, ez, 'YXZ');
}

const _ikToTarget = new THREE.Vector3();
const _ikDir = new THREE.Vector3();
const _ikPoleProj = new THREE.Vector3();
const _ikBendDir = new THREE.Vector3();

/**
 * Analytical Law-of-Cosines two-bone IK solver (shoulder -> elbow -> wrist).
 * Writes exact world-space `outElbowPos` and clamped `outClampedTarget` with zero allocations.
 *
 * Guarantees:
 *  - Exact bone lengths preserved (`|elbow - shoulder| === upperLen`, `|clampedTarget - elbow| === lowerLen`).
 *  - Zero NaN even for zero-distance or out-of-reach targets.
 *  - Elbow bends strictly toward the orthonormalized projection of `poleDir`.
 */
export function solveTwoBoneArmIK(
  shoulderPos: THREE.Vector3,
  targetPos: THREE.Vector3,
  upperLen: number,
  lowerLen: number,
  poleDir: THREE.Vector3,
  outElbowPos: THREE.Vector3,
  outClampedTarget: THREE.Vector3
): boolean {
  const L1 = Math.max(0.05, upperLen);
  const L2 = Math.max(0.05, lowerLen);
  const minReach = Math.max(0.04, Math.abs(L1 - L2) + 0.015);
  const maxReach = (L1 + L2) * 0.992;

  _ikToTarget.subVectors(targetPos, shoulderPos);
  const rawDist = _ikToTarget.length();
  if (rawDist < 1e-5) {
    _ikDir.set(0, -1, 0);
  } else {
    _ikDir.copy(_ikToTarget).divideScalar(rawDist);
  }

  const d = Math.max(minReach, Math.min(maxReach, rawDist));
  outClampedTarget.copy(shoulderPos).addScaledVector(_ikDir, d);

  // Law of cosines for distance along shoulder->target axis to elbow projection
  const cosA = (L1 * L1 + d * d - L2 * L2) / (2 * L1 * d);
  const clampedCosA = Math.max(-1, Math.min(1, cosA));
  const along = L1 * clampedCosA;
  const perp = L1 * Math.sqrt(Math.max(0, 1 - clampedCosA * clampedCosA));

  // Project pole direction perpendicular to shoulder->target axis
  const poleDot = poleDir.dot(_ikDir);
  _ikPoleProj.copy(poleDir).addScaledVector(_ikDir, -poleDot);
  if (_ikPoleProj.lengthSq() < 1e-6) {
    // Fallback bend axis guaranteed perpendicular to _ikDir
    if (Math.abs(_ikDir.y) < 0.85) {
      _ikBendDir.set(0, -1, 0).cross(_ikDir);
    } else {
      _ikBendDir.set(1, 0, 0).cross(_ikDir);
    }
    _ikBendDir.normalize();
  } else {
    _ikBendDir.copy(_ikPoleProj).normalize();
  }

  outElbowPos
    .copy(shoulderPos)
    .addScaledVector(_ikDir, along)
    .addScaledVector(_ikBendDir, perp);
  return rawDist <= maxReach + 0.001;
}

const _clrDir = new THREE.Vector3();

/**
 * Ensures an IK-solved elbow position in player-local space never enters the
 * soldier's chest / plate-carrier volume. When clipping is detected, pushes
 * the elbow outward on X (and slightly forward on Z for the left arm) while
 * re-projecting onto the exact shoulder sphere (`|elbow - shoulder| === upperLen`).
 * Zero allocations.
 */
export function enforceTorsoElbowClearance(
  elbowLocal: THREE.Vector3,
  shoulderLocal: THREE.Vector3,
  upperLen: number,
  sideSign: 1 | -1,
  torsoCenterX = 0,
  torsoCenterZ = 0
): boolean {
  const L1 = Math.max(0.05, upperLen);
  const relZ = elbowLocal.z - torsoCenterZ;
  const minLateral = 0.24;
  const inTorsoDepth = relZ > -0.20 && relZ < 0.19;
  const belowShoulderBand = elbowLocal.y < shoulderLocal.y + 0.10;
  if (!inTorsoDepth || !belowShoulderBand) return false;

  const lateral = (elbowLocal.x - torsoCenterX) * sideSign;
  if (lateral >= minLateral) return false;

  // Push elbow cleanly outside the plate-carrier side, and slightly forward for left arm
  elbowLocal.x = torsoCenterX + sideSign * minLateral;
  if (sideSign === -1 && relZ > -0.06) {
    elbowLocal.z = torsoCenterZ - 0.06;
  }

  // Re-project onto exact upper-arm bone length sphere around shoulder
  _clrDir.subVectors(elbowLocal, shoulderLocal);
  const dist = _clrDir.length();
  if (dist > 1e-5) {
    elbowLocal.copy(shoulderLocal).addScaledVector(_clrDir, L1 / dist);
  }
  return true;
}

