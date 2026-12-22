import * as THREE from 'three';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { fetchAssetBufferSmart } from '../utils/offlineAssetCache';

/**
 * Real Motion-Capture `Rifle Run.fbx` loader & baked retargeting sampler.
 *
 * Samples the Mixamo in-place `Rifle Run.fbx` clip (0.667s, 308 KB) once after load,
 * flips it 180° around +Y to match our soldier's exact (-Z forward, +Y up, +X right) frame,
 * and bakes a circular 48-frame directional pose table with zero per-frame allocations.
 */
export const RIFLE_RUN_FBX_URL =
  'https://raw.githubusercontent.com/ahmedAlidine/game-assets/main/Rifle%20Run.fbx';
export const RIFLE_RUN_FBX_CDN_URL =
  'https://cdn.jsdelivr.net/gh/ahmedAlidine/game-assets@main/Rifle%20Run.fbx';
export const RIFLE_RUN_LOCAL_PATH = './assets/models/Rifle Run.fbx';

/** Real Motion-Capture `Rifle Walk.fbx` (366 KB) from the same GitHub assets repo */
export const RIFLE_WALK_FBX_URL =
  'https://raw.githubusercontent.com/ahmedAlidine/game-assets/main/Rifle%20Walk.fbx';
export const RIFLE_WALK_FBX_CDN_URL =
  'https://cdn.jsdelivr.net/gh/ahmedAlidine/game-assets@main/Rifle%20Walk.fbx';
export const RIFLE_WALK_LOCAL_PATH = './assets/models/Rifle Walk.fbx';

const SAMPLE_COUNT = 48;

export interface RunMocapFrame {
  pelvisBobY: number; // Relative to mean hip height (meters, scaled for ~0.92m pelvis)
  pelvisSwayX: number; // Relative to mean hip X (meters)
  pelvisYaw: number; // Radians around +Y
  pelvisRoll: number; // Radians around +Z
  torsoPitch: number; // Forward lean radians around +X (negative leans forward -Z)
  torsoYaw: number; // Shoulder counter-twist yaw radians around +Y
  torsoRoll: number; // Lateral chest roll radians around +Z
  headPitchOffset: number; // Relative head counter-tilt radians around +X
  thighDirL: THREE.Vector3; // Normalized world segment dir (UpLeg -> Leg)
  thighDirR: THREE.Vector3;
  shinDirL: THREE.Vector3; // Normalized world segment dir (Leg -> Foot)
  shinDirR: THREE.Vector3;
  footDirL: THREE.Vector3; // Normalized world segment dir (Foot -> ToeBase)
  footDirR: THREE.Vector3;
}

export interface RunMocapData {
  durationSec: number;
  frames: RunMocapFrame[];
}

export function createEmptyRunMocapFrame(): RunMocapFrame {
  return {
    pelvisBobY: 0,
    pelvisSwayX: 0,
    pelvisYaw: 0,
    pelvisRoll: 0,
    torsoPitch: 0,
    torsoYaw: 0,
    torsoRoll: 0,
    headPitchOffset: 0,
    thighDirL: new THREE.Vector3(0, -1, 0),
    thighDirR: new THREE.Vector3(0, -1, 0),
    shinDirL: new THREE.Vector3(0, -1, 0),
    shinDirR: new THREE.Vector3(0, -1, 0),
    footDirL: new THREE.Vector3(0, 0, -1),
    footDirR: new THREE.Vector3(0, 0, -1),
  };
}

function findMixamoBone(root: THREE.Object3D, suffix: string): THREE.Object3D | null {
  const targetLower = suffix.toLowerCase();
  let match: THREE.Object3D | null = null;
  root.traverse((obj) => {
    if (match) return;
    const stripped = obj.name.replace(/^mixamorig\d*[:|._-]?/i, '').toLowerCase();
    if (stripped === targetLower) {
      match = obj;
    }
  });
  return match;
}

function flip180Y(v: THREE.Vector3): THREE.Vector3 {
  v.x = -v.x;
  v.z = -v.z;
  return v;
}

/**
 * Bakes an already-parsed Mixamo `Rifle Run.fbx` Group into a lightweight circular pose table.
 * Exported for deterministic unit testing and offline verification.
 */
export function bakeMixamoRunClip(fbxRoot: THREE.Group, sampleCount = SAMPLE_COUNT): RunMocapData | null {
  const clip = fbxRoot.animations?.[0];
  if (!clip || clip.duration <= 0.05) return null;

  const hips = findMixamoBone(fbxRoot, 'Hips');
  const spine = findMixamoBone(fbxRoot, 'Spine');
  const spine2 = findMixamoBone(fbxRoot, 'Spine2') ?? findMixamoBone(fbxRoot, 'Spine1');
  const neck = findMixamoBone(fbxRoot, 'Neck');
  const head = findMixamoBone(fbxRoot, 'Head');
  const lSh = findMixamoBone(fbxRoot, 'LeftShoulder') ?? findMixamoBone(fbxRoot, 'LeftArm');
  const rSh = findMixamoBone(fbxRoot, 'RightShoulder') ?? findMixamoBone(fbxRoot, 'RightArm');
  const lUp = findMixamoBone(fbxRoot, 'LeftUpLeg');
  const lKnee = findMixamoBone(fbxRoot, 'LeftLeg');
  const lFoot = findMixamoBone(fbxRoot, 'LeftFoot');
  const lToe = findMixamoBone(fbxRoot, 'LeftToeBase');
  const rUp = findMixamoBone(fbxRoot, 'RightUpLeg');
  const rKnee = findMixamoBone(fbxRoot, 'RightLeg');
  const rFoot = findMixamoBone(fbxRoot, 'RightFoot');
  const rToe = findMixamoBone(fbxRoot, 'RightToeBase');

  if (!hips || !lUp || !lKnee || !lFoot || !rUp || !rKnee || !rFoot) {
    return null;
  }

  const mixer = new THREE.AnimationMixer(fbxRoot);
  const action = mixer.clipAction(clip);
  action.play();

  const rawHipsY: number[] = [];
  const rawHipsX: number[] = [];
  const frames: RunMocapFrame[] = [];

  const wp = (o: THREE.Object3D | null, out: THREE.Vector3) =>
    o ? o.getWorldPosition(out) : out.set(0, 0, 0);

  const pHip = new THREE.Vector3();
  const pSp = new THREE.Vector3();
  const pSp2 = new THREE.Vector3();
  const pNk = new THREE.Vector3();
  const pHd = new THREE.Vector3();
  const pLSh = new THREE.Vector3();
  const pRSh = new THREE.Vector3();
  const pLU = new THREE.Vector3();
  const pLK = new THREE.Vector3();
  const pLF = new THREE.Vector3();
  const pLT = new THREE.Vector3();
  const pRU = new THREE.Vector3();
  const pRK = new THREE.Vector3();
  const pRF = new THREE.Vector3();
  const pRT = new THREE.Vector3();
  const tmpA = new THREE.Vector3();

  for (let i = 0; i < sampleCount; i++) {
    const t = (i / sampleCount) * clip.duration;
    mixer.setTime(t);
    fbxRoot.updateMatrixWorld(true);

    wp(hips, pHip);
    wp(spine, pSp);
    wp(spine2, pSp2);
    wp(neck, pNk);
    wp(head, pHd);
    wp(lSh, pLSh);
    wp(rSh, pRSh);
    wp(lUp, pLU);
    wp(lKnee, pLK);
    wp(lFoot, pLF);
    wp(lToe, pLT);
    wp(rUp, pRU);
    wp(rKnee, pRK);
    wp(rFoot, pRF);
    wp(rToe, pRT);

    // Raw Mixamo FBX is in centimeters (~91cm hips) -> convert to meters after averaging
    rawHipsY.push(pHip.y);
    rawHipsX.push(pHip.x);

    const f = createEmptyRunMocapFrame();

    // Leg segment directions flipped 180° around +Y to match (-Z forward, +Y up, +X right)
    f.thighDirL.subVectors(pLK, pLU).normalize();
    flip180Y(f.thighDirL);
    f.thighDirR.subVectors(pRK, pRU).normalize();
    flip180Y(f.thighDirR);

    f.shinDirL.subVectors(pLF, pLK).normalize();
    flip180Y(f.shinDirL);
    f.shinDirR.subVectors(pRF, pRK).normalize();
    flip180Y(f.shinDirR);

    if (lToe) {
      f.footDirL.subVectors(pLT, pLF).normalize();
      flip180Y(f.footDirL);
    } else {
      f.footDirL.set(0, 0, -1);
    }
    if (rToe) {
      f.footDirR.subVectors(pRT, pRF).normalize();
      flip180Y(f.footDirR);
    } else {
      f.footDirR.set(0, 0, -1);
    }

    // Pelvis yaw & roll derived from LeftUpLeg -> RightUpLeg hip axis
    tmpA.subVectors(pRU, pLU);
    flip180Y(tmpA);
    f.pelvisYaw = THREE.MathUtils.clamp(Math.atan2(-tmpA.z, tmpA.x), -0.35, 0.35);
    f.pelvisRoll = THREE.MathUtils.clamp(Math.atan2(tmpA.y, Math.hypot(tmpA.x, tmpA.z)), -0.22, 0.22);

    // Torso lean pitch & lateral roll derived from Spine -> Spine2
    if (spine && spine2) {
      tmpA.subVectors(pSp2, pSp);
      flip180Y(tmpA);
      // Negative rotation around +X leans upward +Y vector toward -Z forward
      f.torsoPitch = THREE.MathUtils.clamp(-Math.atan2(-tmpA.z, tmpA.y), -0.65, 0.2);
      f.torsoRoll = THREE.MathUtils.clamp(-Math.atan2(tmpA.x, tmpA.y), -0.22, 0.22);
    }

    // Shoulder twist yaw derived from LeftShoulder -> RightShoulder axis
    if (lSh && rSh) {
      tmpA.subVectors(pRSh, pLSh);
      flip180Y(tmpA);
      f.torsoYaw = THREE.MathUtils.clamp(Math.atan2(-tmpA.z, tmpA.x), -0.42, 0.42);
    }

    // Head relative counter-pitch to stabilize gaze
    if (head && (neck || spine2)) {
      tmpA.subVectors(pHd, neck ? pNk : pSp2);
      flip180Y(tmpA);
      const headForwardTilt = -Math.atan2(-tmpA.z, tmpA.y);
      f.headPitchOffset = THREE.MathUtils.clamp(headForwardTilt - f.torsoPitch, -0.45, 0.65);
    }

    frames.push(f);
  }

  mixer.stopAllAction();
  mixer.uncacheRoot(fbxRoot);

  // Normalize hip height & lateral sway to meters around zero mean
  let meanY = 0;
  let meanX = 0;
  for (let i = 0; i < sampleCount; i++) {
    meanY += rawHipsY[i];
    meanX += rawHipsX[i];
  }
  meanY /= sampleCount;
  meanX /= sampleCount;
  const cmScale = meanY > 10 ? 0.01 : 1.0;

  // Remove constant rifle-carry pelvis/shoulder yaw bias so soldier sprints straight forward on average
  let meanTorsoYaw = 0;
  let meanPelvisYaw = 0;
  for (let i = 0; i < sampleCount; i++) {
    meanTorsoYaw += frames[i].torsoYaw;
    meanPelvisYaw += frames[i].pelvisYaw;
  }
  meanTorsoYaw /= sampleCount;
  meanPelvisYaw /= sampleCount;

  for (let i = 0; i < sampleCount; i++) {
    frames[i].pelvisBobY = (rawHipsY[i] - meanY) * cmScale;
    // Flip X by 180° Y rotation
    frames[i].pelvisSwayX = -(rawHipsX[i] - meanX) * cmScale;
    frames[i].torsoYaw -= meanTorsoYaw;
    frames[i].pelvisYaw -= meanPelvisYaw;
  }

  return {
    durationSec: clip.duration,
    frames,
  };
}

/**
 * Circularly interpolates the baked `Rifle Run.fbx` table at normalized phase [0..1)
 * with zero heap allocations.
 */
export function sampleRunMocapFrame(
  data: RunMocapData,
  phase01: number,
  out: RunMocapFrame
): void {
  const n = data.frames.length;
  if (n === 0) return;
  const wrapped = ((phase01 % 1) + 1) % 1;
  const fIdx = wrapped * n;
  const i0 = Math.floor(fIdx) % n;
  const i1 = (i0 + 1) % n;
  const t = fIdx - Math.floor(fIdx);
  const a = data.frames[i0];
  const b = data.frames[i1];

  out.pelvisBobY = THREE.MathUtils.lerp(a.pelvisBobY, b.pelvisBobY, t);
  out.pelvisSwayX = THREE.MathUtils.lerp(a.pelvisSwayX, b.pelvisSwayX, t);
  out.pelvisYaw = THREE.MathUtils.lerp(a.pelvisYaw, b.pelvisYaw, t);
  out.pelvisRoll = THREE.MathUtils.lerp(a.pelvisRoll, b.pelvisRoll, t);
  out.torsoPitch = THREE.MathUtils.lerp(a.torsoPitch, b.torsoPitch, t);
  out.torsoYaw = THREE.MathUtils.lerp(a.torsoYaw, b.torsoYaw, t);
  out.torsoRoll = THREE.MathUtils.lerp(a.torsoRoll, b.torsoRoll, t);
  out.headPitchOffset = THREE.MathUtils.lerp(a.headPitchOffset, b.headPitchOffset, t);

  out.thighDirL.copy(a.thighDirL).lerp(b.thighDirL, t).normalize();
  out.thighDirR.copy(a.thighDirR).lerp(b.thighDirR, t).normalize();
  out.shinDirL.copy(a.shinDirL).lerp(b.shinDirL, t).normalize();
  out.shinDirR.copy(a.shinDirR).lerp(b.shinDirR, t).normalize();
  out.footDirL.copy(a.footDirL).lerp(b.footDirL, t).normalize();
  out.footDirR.copy(a.footDirR).lerp(b.footDirR, t).normalize();
}

let cachedRunMocap: RunMocapData | null = null;
let loadRunPromise: Promise<RunMocapData | null> | null = null;
const readyListeners = new Set<(data: RunMocapData) => void>();

export function getCachedRunMocapData(): RunMocapData | null {
  return cachedRunMocap;
}

export function subscribeRunMocapReady(cb: (data: RunMocapData) => void): () => void {
  readyListeners.add(cb);
  if (cachedRunMocap) cb(cachedRunMocap);
  return () => {
    readyListeners.delete(cb);
  };
}

export function setRunMocapDataForTest(data: RunMocapData | null): void {
  cachedRunMocap = data;
}

export function preloadRunMocapAsset(): Promise<RunMocapData | null> {
  if (cachedRunMocap) return Promise.resolve(cachedRunMocap);
  if (loadRunPromise) return loadRunPromise;

  loadRunPromise = (async (): Promise<RunMocapData | null> => {
    try {
      const fbxBuf = await fetchAssetBufferSmart(RIFLE_RUN_LOCAL_PATH, RIFLE_RUN_FBX_URL, {
        fallbackUrls: [RIFLE_RUN_FBX_CDN_URL],
        kind: 'fbx',
      });
      if (!fbxBuf || fbxBuf.byteLength < 10000) {
        loadRunPromise = null;
        return null;
      }
      const fbxRoot = new FBXLoader().parse(fbxBuf, '');
      const baked = bakeMixamoRunClip(fbxRoot);
      if (!baked) {
        loadRunPromise = null;
        return null;
      }
      cachedRunMocap = baked;
      for (const cb of readyListeners) {
        try {
          cb(baked);
        } catch {
          // isolate listener errors
        }
      }
      return baked;
    } catch (err) {
      console.warn('[RunMocap] Failed to load Rifle Run.fbx:', err);
      loadRunPromise = null;
      return null;
    }
  })();

  return loadRunPromise;
}

export const RIFLE_AIM_IDLE_FBX_URL =
  'https://raw.githubusercontent.com/ahmedAlidine/game-assets/main/Rifle%20Aiming%20Idle.fbx';
export const RIFLE_AIM_IDLE_FBX_CDN_URL =
  'https://cdn.jsdelivr.net/gh/ahmedAlidine/game-assets@main/Rifle%20Aiming%20Idle.fbx';
export const RIFLE_AIM_IDLE_LOCAL_PATH = './assets/models/Rifle Aiming Idle.fbx';

export const IDLE_CROUCHING_FBX_URL =
  'https://raw.githubusercontent.com/ahmedAlidine/game-assets/main/Idle%20Crouching.fbx';
export const IDLE_CROUCHING_FBX_CDN_URL =
  'https://cdn.jsdelivr.net/gh/ahmedAlidine/game-assets@main/Idle%20Crouching.fbx';
export const IDLE_CROUCHING_LOCAL_PATH = './assets/models/Idle Crouching.fbx';

export const RIFLE_CROUCH_WALK_FBX_URL =
  'https://raw.githubusercontent.com/ahmedAlidine/game-assets/main/Rifle%20Crouch%20Walk.fbx';
export const RIFLE_CROUCH_WALK_FBX_CDN_URL =
  'https://cdn.jsdelivr.net/gh/ahmedAlidine/game-assets@main/Rifle%20Crouch%20Walk.fbx';
export const RIFLE_CROUCH_WALK_LOCAL_PATH = './assets/models/Rifle Crouch Walk.fbx';

export const PRONE_IDLE_FBX_URL =
  'https://raw.githubusercontent.com/ahmedAlidine/game-assets/main/Prone%20Idle.fbx';
export const PRONE_IDLE_FBX_CDN_URL =
  'https://cdn.jsdelivr.net/gh/ahmedAlidine/game-assets@main/Prone%20Idle.fbx';
export const PRONE_IDLE_LOCAL_PATH = './assets/models/Prone Idle.fbx';

interface MocapSlot {
  label: string;
  localPath: string;
  primaryUrl: string;
  cdnUrl: string;
  data: RunMocapData | null;
  promise: Promise<RunMocapData | null> | null;
  listeners: Set<(data: RunMocapData) => void>;
}

function createMocapSlot(
  label: string,
  localPath: string,
  primaryUrl: string,
  cdnUrl: string
): MocapSlot {
  return {
    label,
    localPath,
    primaryUrl,
    cdnUrl,
    data: null,
    promise: null,
    listeners: new Set(),
  };
}

function preloadSlot(slot: MocapSlot): Promise<RunMocapData | null> {
  if (slot.data) return Promise.resolve(slot.data);
  if (slot.promise) return slot.promise;

  slot.promise = (async (): Promise<RunMocapData | null> => {
    try {
      const fbxBuf = await fetchAssetBufferSmart(slot.localPath, slot.cdnUrl, {
        fallbackUrls: [slot.primaryUrl],
        kind: 'fbx',
      });
      if (!fbxBuf || fbxBuf.byteLength < 10000) {
        slot.promise = null;
        return null;
      }
      const fbxRoot = new FBXLoader().parse(fbxBuf, '');
      const baked = bakeMixamoRunClip(fbxRoot);
      if (!baked) {
        slot.promise = null;
        return null;
      }
      slot.data = baked;
      for (const cb of slot.listeners) {
        try {
          cb(baked);
        } catch {
          // isolate listener errors
        }
      }
      return baked;
    } catch (err) {
      console.warn(`[${slot.label}] Failed to load:`, err);
      slot.promise = null;
      return null;
    }
  })();

  return slot.promise;
}

const aimIdleSlot = createMocapSlot(
  'AimIdleMocap',
  RIFLE_AIM_IDLE_LOCAL_PATH,
  RIFLE_AIM_IDLE_FBX_URL,
  RIFLE_AIM_IDLE_FBX_CDN_URL
);
const crouchIdleSlot = createMocapSlot(
  'CrouchIdleMocap',
  IDLE_CROUCHING_LOCAL_PATH,
  IDLE_CROUCHING_FBX_URL,
  IDLE_CROUCHING_FBX_CDN_URL
);
const crouchWalkSlot = createMocapSlot(
  'CrouchWalkMocap',
  RIFLE_CROUCH_WALK_LOCAL_PATH,
  RIFLE_CROUCH_WALK_FBX_URL,
  RIFLE_CROUCH_WALK_FBX_CDN_URL
);
const proneIdleSlot = createMocapSlot(
  'ProneIdleMocap',
  PRONE_IDLE_LOCAL_PATH,
  PRONE_IDLE_FBX_URL,
  PRONE_IDLE_FBX_CDN_URL
);

export const getCachedAimIdleMocapData = (): RunMocapData | null => aimIdleSlot.data;
export const getCachedCrouchIdleMocapData = (): RunMocapData | null => crouchIdleSlot.data;
export const getCachedCrouchWalkMocapData = (): RunMocapData | null => crouchWalkSlot.data;
export const getCachedProneIdleMocapData = (): RunMocapData | null => proneIdleSlot.data;

export const setAimIdleMocapDataForTest = (data: RunMocapData | null): void => {
  aimIdleSlot.data = data;
};
export const setCrouchIdleMocapDataForTest = (data: RunMocapData | null): void => {
  crouchIdleSlot.data = data;
};
export const setCrouchWalkMocapDataForTest = (data: RunMocapData | null): void => {
  crouchWalkSlot.data = data;
};
export const setProneIdleMocapDataForTest = (data: RunMocapData | null): void => {
  proneIdleSlot.data = data;
};

export const preloadAimIdleMocapAsset = (): Promise<RunMocapData | null> => preloadSlot(aimIdleSlot);
export const preloadCrouchIdleMocapAsset = (): Promise<RunMocapData | null> => preloadSlot(crouchIdleSlot);
export const preloadCrouchWalkMocapAsset = (): Promise<RunMocapData | null> => preloadSlot(crouchWalkSlot);
export const preloadProneIdleMocapAsset = (): Promise<RunMocapData | null> => preloadSlot(proneIdleSlot);

/**
 * Eagerly loads all 6 GitHub Mixamo FBX soldier animations in parallel.
 */
export function preloadAllSoldierMocapAssets(): void {
  void preloadRunMocapAsset();
  void preloadWalkMocapAsset();
  void preloadAimIdleMocapAsset();
  void preloadCrouchIdleMocapAsset();
  void preloadCrouchWalkMocapAsset();
  void preloadProneIdleMocapAsset();
}

let cachedWalkMocap: RunMocapData | null = null;
let loadWalkPromise: Promise<RunMocapData | null> | null = null;
const walkReadyListeners = new Set<(data: RunMocapData) => void>();

export function getCachedWalkMocapData(): RunMocapData | null {
  return cachedWalkMocap;
}

export function subscribeWalkMocapReady(cb: (data: RunMocapData) => void): () => void {
  walkReadyListeners.add(cb);
  if (cachedWalkMocap) cb(cachedWalkMocap);
  return () => {
    walkReadyListeners.delete(cb);
  };
}

export function setWalkMocapDataForTest(data: RunMocapData | null): void {
  cachedWalkMocap = data;
}

/**
 * Loads and bakes the lightweight 366 KB Mixamo `Rifle Walk.fbx` clip from GitHub
 * into the same 48-frame directional pose table used for running.
 */
export function preloadWalkMocapAsset(): Promise<RunMocapData | null> {
  if (cachedWalkMocap) return Promise.resolve(cachedWalkMocap);
  if (loadWalkPromise) return loadWalkPromise;

  loadWalkPromise = (async (): Promise<RunMocapData | null> => {
    try {
      const fbxBuf = await fetchAssetBufferSmart(RIFLE_WALK_LOCAL_PATH, RIFLE_WALK_FBX_CDN_URL, {
        fallbackUrls: [RIFLE_WALK_FBX_URL],
        kind: 'fbx',
      });
      if (!fbxBuf || fbxBuf.byteLength < 10000) {
        loadWalkPromise = null;
        return null;
      }
      const fbxRoot = new FBXLoader().parse(fbxBuf, '');
      const baked = bakeMixamoRunClip(fbxRoot);
      if (!baked) {
        loadWalkPromise = null;
        return null;
      }
      cachedWalkMocap = baked;
      for (const cb of walkReadyListeners) {
        try {
          cb(baked);
        } catch {
          // isolate listener errors
        }
      }
      return baked;
    } catch (err) {
      console.warn('[WalkMocap] Failed to load Rifle Walk.fbx:', err);
      loadWalkPromise = null;
      return null;
    }
  })();

  return loadWalkPromise;
}
