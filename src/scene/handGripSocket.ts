import * as THREE from 'three';
import { WeaponId } from '../types/controls';

export interface HandGripSocketVec3 {
  x: number;
  y: number;
  z: number;
}

export interface HandGripSocketTuning {
  /** Position offset in meters in the aligned socket frame (+X right, +Y up, -Z forward for shoulder mount). */
  position: HandGripSocketVec3;
  /** Rotation offset in degrees applied around the aligned socket axes (XYZ order). */
  rotationDeg: HandGripSocketVec3;
  /** Optional right-hand local Z offset along weapon in meters (-Z forward, +Z backward). Omitted when 0. */
  rightHandZ?: number;
  /** Optional left-hand local Z offset along weapon in meters (-Z forward, +Z backward). Omitted when 0. */
  leftHandZ?: number;
}

export const HAND_GRIP_SOCKET_NAME = 'handGripSocket';
export const HAND_GRIP_SOCKET_STORAGE_KEY = 'modern_ops_hand_grip_socket_v1';

export const HAND_GRIP_SOCKET_LIMITS = {
  posMin: -0.5,
  posMax: 0.5,
  handZMin: -0.35,
  handZMax: 0.35,
  rotMin: -180,
  rotMax: 180,
} as const;

export const DEFAULT_HAND_GRIP_SOCKET_TUNING: HandGripSocketTuning = {
  position: { x: 0, y: 0, z: 0 },
  rotationDeg: { x: 0, y: 0, z: 0 },
};

function clampFinite(value: number, min: number, max: number, fallback = 0): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, value));
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

export function cloneHandGripSocketTuning(
  tuning: HandGripSocketTuning
): HandGripSocketTuning {
  const out: HandGripSocketTuning = {
    position: {
      x: tuning.position.x,
      y: tuning.position.y,
      z: tuning.position.z,
    },
    rotationDeg: {
      x: tuning.rotationDeg.x,
      y: tuning.rotationDeg.y,
      z: tuning.rotationDeg.z,
    },
  };
  if (typeof tuning.rightHandZ === 'number' && Math.abs(tuning.rightHandZ) >= 1e-6) {
    out.rightHandZ = tuning.rightHandZ;
  }
  if (typeof tuning.leftHandZ === 'number' && Math.abs(tuning.leftHandZ) >= 1e-6) {
    out.leftHandZ = tuning.leftHandZ;
  }
  return out;
}

export function clampHandGripSocketTuning(
  input: Partial<HandGripSocketTuning> | null | undefined
): HandGripSocketTuning {
  const pos = input?.position;
  const rot = input?.rotationDeg;
  const out: HandGripSocketTuning = {
    position: {
      x: round3(
        clampFinite(
          Number(pos?.x ?? 0),
          HAND_GRIP_SOCKET_LIMITS.posMin,
          HAND_GRIP_SOCKET_LIMITS.posMax
        )
      ),
      y: round3(
        clampFinite(
          Number(pos?.y ?? 0),
          HAND_GRIP_SOCKET_LIMITS.posMin,
          HAND_GRIP_SOCKET_LIMITS.posMax
        )
      ),
      z: round3(
        clampFinite(
          Number(pos?.z ?? 0),
          HAND_GRIP_SOCKET_LIMITS.posMin,
          HAND_GRIP_SOCKET_LIMITS.posMax
        )
      ),
    },
    rotationDeg: {
      x: Math.round(
        clampFinite(
          Number(rot?.x ?? 0),
          HAND_GRIP_SOCKET_LIMITS.rotMin,
          HAND_GRIP_SOCKET_LIMITS.rotMax
        ) * 10
      ) / 10,
      y: Math.round(
        clampFinite(
          Number(rot?.y ?? 0),
          HAND_GRIP_SOCKET_LIMITS.rotMin,
          HAND_GRIP_SOCKET_LIMITS.rotMax
        ) * 10
      ) / 10,
      z: Math.round(
        clampFinite(
          Number(rot?.z ?? 0),
          HAND_GRIP_SOCKET_LIMITS.rotMin,
          HAND_GRIP_SOCKET_LIMITS.rotMax
        ) * 10
      ) / 10,
    },
  };
  const rZ = round3(
    clampFinite(
      Number(input?.rightHandZ ?? 0),
      HAND_GRIP_SOCKET_LIMITS.handZMin,
      HAND_GRIP_SOCKET_LIMITS.handZMax
    )
  );
  const lZ = round3(
    clampFinite(
      Number(input?.leftHandZ ?? 0),
      HAND_GRIP_SOCKET_LIMITS.handZMin,
      HAND_GRIP_SOCKET_LIMITS.handZMax
    )
  );
  if (Math.abs(rZ) >= 1e-6) out.rightHandZ = rZ;
  if (Math.abs(lZ) >= 1e-6) out.leftHandZ = lZ;
  return out;
}

export function isDefaultHandGripSocketTuning(tuning: HandGripSocketTuning): boolean {
  return (
    Math.abs(tuning.position.x) < 1e-6 &&
    Math.abs(tuning.position.y) < 1e-6 &&
    Math.abs(tuning.position.z) < 1e-6 &&
    Math.abs(tuning.rotationDeg.x) < 1e-6 &&
    Math.abs(tuning.rotationDeg.y) < 1e-6 &&
    Math.abs(tuning.rotationDeg.z) < 1e-6 &&
    Math.abs(tuning.rightHandZ ?? 0) < 1e-6 &&
    Math.abs(tuning.leftHandZ ?? 0) < 1e-6
  );
}

export function loadHandGripSocketTuning(): HandGripSocketTuning {
  try {
    if (typeof localStorage === 'undefined') {
      return cloneHandGripSocketTuning(DEFAULT_HAND_GRIP_SOCKET_TUNING);
    }
    const raw = localStorage.getItem(HAND_GRIP_SOCKET_STORAGE_KEY);
    if (!raw) return cloneHandGripSocketTuning(DEFAULT_HAND_GRIP_SOCKET_TUNING);
    const parsed = JSON.parse(raw) as Partial<HandGripSocketTuning>;
    return clampHandGripSocketTuning(parsed);
  } catch {
    return cloneHandGripSocketTuning(DEFAULT_HAND_GRIP_SOCKET_TUNING);
  }
}

export type HandGripSocketTuningKey = WeaponId | 'scifi_tool';
export type PerWeaponHandGripSocketTuningMap = Partial<
  Record<HandGripSocketTuningKey, HandGripSocketTuning>
>;

export const HAND_GRIP_SOCKET_PER_WEAPON_STORAGE_KEY =
  'modern_ops_hand_grip_socket_per_weapon_v4';

export function resolveWeaponHandGripTuning(
  map: PerWeaponHandGripSocketTuningMap | null | undefined,
  key: HandGripSocketTuningKey
): HandGripSocketTuning {
  const entry = map?.[key];
  return entry
    ? clampHandGripSocketTuning(entry)
    : cloneHandGripSocketTuning(DEFAULT_HAND_GRIP_SOCKET_TUNING);
}

export function formatWeaponCalibrationCode(
  weaponKey: HandGripSocketTuningKey,
  tuning: HandGripSocketTuning
): string {
  const clamped = clampHandGripSocketTuning(tuning);
  return JSON.stringify({
    weapon: weaponKey,
    position: clamped.position,
    rotationDeg: clamped.rotationDeg,
    ...(clamped.rightHandZ ? { rightHandZ: clamped.rightHandZ } : {}),
    ...(clamped.leftHandZ ? { leftHandZ: clamped.leftHandZ } : {}),
  });
}

export function parseWeaponCalibrationCode(
  raw: string
): { weaponKey?: HandGripSocketTuningKey; tuning: HandGripSocketTuning } | null {
  try {
    const trimmed = String(raw || '').trim();
    if (!trimmed) return null;
    const parsed = JSON.parse(trimmed) as Partial<HandGripSocketTuning> & {
      weapon?: unknown;
    };
    if (!parsed || typeof parsed !== 'object') return null;
    if (!parsed.position && !parsed.rotationDeg && parsed.rightHandZ === undefined && parsed.leftHandZ === undefined) {
      return null;
    }
    const weaponKey =
      typeof parsed.weapon === 'string' && parsed.weapon.trim().length > 0
        ? (parsed.weapon.trim() as HandGripSocketTuningKey)
        : undefined;
    return {
      weaponKey,
      tuning: clampHandGripSocketTuning(parsed),
    };
  } catch {
    return null;
  }
}

export function loadPerWeaponHandGripSocketTuning(): PerWeaponHandGripSocketTuningMap {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(HAND_GRIP_SOCKET_PER_WEAPON_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, Partial<HandGripSocketTuning>>;
    if (!parsed || typeof parsed !== 'object') return {};
    const out: PerWeaponHandGripSocketTuningMap = {};
    for (const [key, val] of Object.entries(parsed)) {
      if (val && typeof val === 'object') {
        out[key as HandGripSocketTuningKey] = clampHandGripSocketTuning(val);
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function savePerWeaponHandGripSocketTuning(
  map: PerWeaponHandGripSocketTuningMap
): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const sanitized: PerWeaponHandGripSocketTuningMap = {};
    for (const [key, val] of Object.entries(map)) {
      if (!val) continue;
      const clamped = clampHandGripSocketTuning(val);
      if (!isDefaultHandGripSocketTuning(clamped)) {
        sanitized[key as HandGripSocketTuningKey] = clamped;
      }
    }
    localStorage.setItem(
      HAND_GRIP_SOCKET_PER_WEAPON_STORAGE_KEY,
      JSON.stringify(sanitized)
    );
  } catch {
    // Ignore storage quota or sandbox errors
  }
}

export function saveHandGripSocketTuning(tuning: HandGripSocketTuning): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(
      HAND_GRIP_SOCKET_STORAGE_KEY,
      JSON.stringify(clampHandGripSocketTuning(tuning))
    );
  } catch {
    // Ignore storage quota or sandbox errors
  }
}

const _soldierWorldQuat = new THREE.Quaternion();
const _boneWorldQuat = new THREE.Quaternion();
const _boneWorldScale = new THREE.Vector3();
const _forwardVec = new THREE.Vector3();
const _upVec = new THREE.Vector3();
const _rightVec = new THREE.Vector3();
const _basisMat = new THREE.Matrix4();
const _targetWorldQuat = new THREE.Quaternion();
const _tuningEuler = new THREE.Euler();
const _tuningQuat = new THREE.Quaternion();
const _localPosTmp = new THREE.Vector3();
const _liveFlipYQuat = new THREE.Quaternion().setFromAxisAngle(
  new THREE.Vector3(0, 1, 0),
  Math.PI
);
const _liveTargetSocketWorldQuat = new THREE.Quaternion();

/**
 * Computes the local quaternion for `handGripSocket` (parented to `rightHandBone`) so that
 * when the soldier stands in ready/aim pose:
 *   - `handGripSocket` local +Z points strictly along the soldier's World Forward direction.
 *   - `handGripSocket` local +Y points strictly along World Up (0, 1, 0).
 *   - `handGripSocket` local +X completes the right-handed orthonormal basis (+Y x +Z).
 */
export function computeHandGripSocketAlignQuat(
  rightHandBone: THREE.Object3D,
  soldierRoot: THREE.Object3D,
  soldierLocalForward: THREE.Vector3 = new THREE.Vector3(0, 0, -1),
  outQuat: THREE.Quaternion = new THREE.Quaternion()
): THREE.Quaternion {
  soldierRoot.updateWorldMatrix(true, true);
  rightHandBone.updateWorldMatrix(true, false);

  soldierRoot.getWorldQuaternion(_soldierWorldQuat);
  rightHandBone.getWorldQuaternion(_boneWorldQuat);

  // Soldier World Forward becomes socket local +Z
  _forwardVec.copy(soldierLocalForward).normalize().applyQuaternion(_soldierWorldQuat);
  if (_forwardVec.lengthSq() < 1e-8) {
    _forwardVec.set(0, 0, 1);
  } else {
    _forwardVec.normalize();
  }

  // World Up (0, 1, 0) projected perpendicular to +Z becomes socket local +Y
  _upVec.set(0, 1, 0);
  if (Math.abs(_forwardVec.dot(_upVec)) > 0.99) {
    _upVec.set(0, 0, 1);
  }
  _rightVec.crossVectors(_upVec, _forwardVec).normalize();
  _upVec.crossVectors(_forwardVec, _rightVec).normalize();

  _basisMat.makeBasis(_rightVec, _upVec, _forwardVec);
  _targetWorldQuat.setFromRotationMatrix(_basisMat);

  // Convert target world quaternion into rightHandBone local space
  return outQuat.copy(_boneWorldQuat).invert().multiply(_targetWorldQuat);
}

/**
 * Computes the inverse bone world scale so weapons inside `handGripSocket`
 * keep exact 1:1 metric proportions even on cm-scaled (0.01x) rigged bones.
 */
export function computeInverseSafeBoneScale(
  bone: THREE.Object3D,
  outScale: THREE.Vector3 = new THREE.Vector3(1, 1, 1)
): THREE.Vector3 {
  bone.updateWorldMatrix(true, false);
  bone.getWorldScale(_boneWorldScale);
  const sx = Math.abs(_boneWorldScale.x) > 1e-5 ? _boneWorldScale.x : 1;
  const sy = Math.abs(_boneWorldScale.y) > 1e-5 ? _boneWorldScale.y : 1;
  const sz = Math.abs(_boneWorldScale.z) > 1e-5 ? _boneWorldScale.z : 1;
  return outScale.set(1 / sx, 1 / sy, 1 / sz);
}

export interface HandGripSocketRig {
  /** Intermediate container attached directly to the soldier's RightHand bone (+Z forward, +Y up). */
  handGripSocket: THREE.Group;
  /**
   * Inner weapon mount rotated 180° around Y so game weapons (whose muzzles face -Z)
   * point strictly along handGripSocket's +Z World Forward axis.
   */
  weaponMount: THREE.Group;
  /** Bone the socket is attached to. */
  rightHandBone: THREE.Object3D;
  /** Base local alignment quaternion captured at ready/aim pose. */
  baseAlignQuat: THREE.Quaternion;
  /** Recalibrates baseAlignQuat so handGripSocket +Z aligns with current soldier World Forward and +Y with World Up. */
  calibrateToWorldForward: () => void;
  /**
   * Aligns handGripSocket dynamically to a live posed weapon world quaternion
   * (preserving user X/Y/Z and Rotation X/Y/Z tuning on top).
   * When `weaponIsNegativeZForward` is true, accounts for weaponMount's 180° Y flip so
   * handGripSocket local +Z matches the barrel's true forward aim direction.
   */
  alignToWeaponWorldQuat: (
    weaponWorldQuat: THREE.Quaternion,
    options?: { weaponIsNegativeZForward?: boolean }
  ) => void;
  /** Applies user X/Y/Z and Rotation X/Y/Z tuning directly onto handGripSocket. */
  applyTuning: (tuning: HandGripSocketTuning) => void;
  /** Returns current clamped tuning snapshot. */
  getTuning: () => HandGripSocketTuning;
  /** Parents a weapon object inside handGripSocket (via weaponMount for -Z weapons, or direct for +Z assets). */
  attachWeapon: (
    weaponObj: THREE.Object3D,
    options?: { flipNegativeZForward?: boolean }
  ) => void;
  /** Removes the socket from the bone cleanly. */
  dispose: () => void;
}

/**
 * Creates and attaches the intermediate `handGripSocket` THREE.Group onto `rightHandBone`,
 * aligning its local +Z axis to the soldier's World Forward and +Y to World Up.
 * All weapons placed inside `handGripSocket` inherit the exact same orientation and live tuning.
 */
export function createHandGripSocketRig(
  rightHandBone: THREE.Object3D,
  soldierRoot: THREE.Object3D,
  options: {
    initialTuning?: HandGripSocketTuning;
    soldierLocalForward?: THREE.Vector3;
    replaceExisting?: boolean;
  } = {}
): HandGripSocketRig {
  const localForward = (
    options.soldierLocalForward?.clone() ?? new THREE.Vector3(0, 0, -1)
  ).normalize();

  if (options.replaceExisting !== false) {
    const stale: THREE.Object3D[] = [];
    for (const ch of rightHandBone.children) {
      if (ch.name === HAND_GRIP_SOCKET_NAME) stale.push(ch);
    }
    for (const s of stale) rightHandBone.remove(s);
  }

  const handGripSocket = new THREE.Group();
  handGripSocket.name = HAND_GRIP_SOCKET_NAME;
  handGripSocket.rotation.order = 'YXZ';
  rightHandBone.add(handGripSocket);

  // Inner holder rotates -Z-authored game weapons by 180° around Y so barrels point along socket +Z
  const weaponMount = new THREE.Group();
  weaponMount.name = 'handGripSocket_weaponMount';
  weaponMount.rotation.set(0, Math.PI, 0);
  handGripSocket.add(weaponMount);

  const baseAlignQuat = new THREE.Quaternion();
  const invBoneScale = new THREE.Vector3(1, 1, 1);
  let currentTuning = clampHandGripSocketTuning(
    options.initialTuning ?? DEFAULT_HAND_GRIP_SOCKET_TUNING
  );

  const applyTuning = (tuning: HandGripSocketTuning): void => {
    currentTuning = clampHandGripSocketTuning(tuning);

    // Position offset is expressed in meters along the socket's aligned axes (+X right, +Y up, +Z forward),
    // transformed into rightHandBone's local coordinates (compensating any bone scale).
    _localPosTmp
      .set(
        currentTuning.position.x,
        currentTuning.position.y,
        currentTuning.position.z
      )
      .applyQuaternion(baseAlignQuat)
      .multiply(invBoneScale);
    handGripSocket.position.copy(_localPosTmp);

    _tuningEuler.set(
      THREE.MathUtils.degToRad(currentTuning.rotationDeg.x),
      THREE.MathUtils.degToRad(currentTuning.rotationDeg.y),
      THREE.MathUtils.degToRad(currentTuning.rotationDeg.z),
      'XYZ'
    );
    _tuningQuat.setFromEuler(_tuningEuler);
    handGripSocket.quaternion.copy(baseAlignQuat).multiply(_tuningQuat);
    handGripSocket.scale.copy(invBoneScale);
    handGripSocket.updateMatrixWorld(true);
  };

  const calibrateToWorldForward = (): void => {
    computeHandGripSocketAlignQuat(
      rightHandBone,
      soldierRoot,
      localForward,
      baseAlignQuat
    );
    computeInverseSafeBoneScale(rightHandBone, invBoneScale);
    applyTuning(currentTuning);
  };

  const alignToWeaponWorldQuat = (
    weaponWorldQuat: THREE.Quaternion,
    alignOpts: { weaponIsNegativeZForward?: boolean } = {}
  ): void => {
    rightHandBone.updateWorldMatrix(true, false);
    rightHandBone.getWorldQuaternion(_boneWorldQuat);
    const flip = alignOpts.weaponIsNegativeZForward !== false;
    if (flip) {
      _liveTargetSocketWorldQuat.copy(weaponWorldQuat).multiply(_liveFlipYQuat);
    } else {
      _liveTargetSocketWorldQuat.copy(weaponWorldQuat);
    }
    baseAlignQuat.copy(_boneWorldQuat).invert().multiply(_liveTargetSocketWorldQuat);
    computeInverseSafeBoneScale(rightHandBone, invBoneScale);
    applyTuning(currentTuning);
  };

  const attachWeapon = (
    weaponObj: THREE.Object3D,
    attachOpts: { flipNegativeZForward?: boolean } = {}
  ): void => {
    const flip = attachOpts.flipNegativeZForward !== false;
    const targetParent = flip ? weaponMount : handGripSocket;
    if (weaponObj.parent !== targetParent) {
      targetParent.add(weaponObj);
    }
    targetParent.updateMatrixWorld(true);
  };

  const dispose = (): void => {
    if (handGripSocket.parent) {
      handGripSocket.parent.remove(handGripSocket);
    }
  };

  calibrateToWorldForward();

  return {
    handGripSocket,
    weaponMount,
    rightHandBone,
    baseAlignQuat,
    calibrateToWorldForward,
    alignToWeaponWorldQuat,
    applyTuning,
    getTuning: () => cloneHandGripSocketTuning(currentTuning),
    attachWeapon,
    dispose,
  };
}
