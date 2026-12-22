import * as THREE from 'three';

/**
 * Baked real Mixamo animation library sourced exclusively from the user's packs:
 * - Idle.fbx
 * - Rifle Run (1).fbx
 * - Basic Shooter Pack.zip (aim idle, firing, reloading, hit, jump, strafe, walk, toss grenade)
 * - Rifle 8-Way Locomotion Pack.zip (8-way walk/run/sprint, crouch idle/walk, jump, deaths)
 *
 * Every clip stores world-space T-pose delta quaternions rotated 180° around +Y so both
 * `ukrainian_soldier.glb` (Mixamo T-pose) and `sand_soldier_outdated.glb` (Blender A-pose)
 * play the exact same animations in game `-Z` forward space.
 */

export const SOLDIER_ANIMS_JSON_PATH = './assets/models/soldier_anims.json';
export const SOLDIER_ANIMS_BIN_PATH = './assets/models/soldier_anims.bin';

export type SoldierAnimClipKey =
  | 'idle'
  | 'idle_aim'
  | 'idle_crouch'
  | 'idle_crouch_aim'
  | 'walk_f'
  | 'walk_b'
  | 'walk_l'
  | 'walk_r'
  | 'walk_fl'
  | 'walk_fr'
  | 'walk_bl'
  | 'walk_br'
  | 'run_f'
  | 'run_b'
  | 'run_l'
  | 'run_r'
  | 'run_fl'
  | 'run_fr'
  | 'run_bl'
  | 'run_br'
  | 'sprint_f'
  | 'sprint_l'
  | 'sprint_r'
  | 'crouch_walk_f'
  | 'crouch_walk_b'
  | 'crouch_walk_l'
  | 'crouch_walk_r'
  | 'jump'
  | 'jump_loop'
  | 'jump_land'
  | 'fire'
  | 'reload'
  | 'hit'
  | 'toss_grenade'
  | 'death_front'
  | 'death_back'
  | 'death_headshot'
  | 'death_crouch';

export interface BakedClipMeta {
  key: SoldierAnimClipKey;
  duration: number;
  nFrames: number;
  hipsOffset: number;
  quatsOffset: number;
}

export interface BakedSoldierAnimLibrary {
  bones: readonly string[];
  boneIndexByName: ReadonlyMap<string, number>;
  clips: ReadonlyMap<SoldierAnimClipKey, BakedClipData>;
}

export interface BakedClipData {
  key: SoldierAnimClipKey;
  duration: number;
  nFrames: number;
  loop: boolean;
  /** Interleaved float32 [x, y, z] per frame (meters, relative to rest hips height) */
  hips: Float32Array;
  /** Interleaved int16 [qx, qy, qz, qw] * 32767 per frame per bone */
  quats: Int16Array;
}

const NON_LOOP_CLIPS = new Set<SoldierAnimClipKey>([
  'jump',
  'jump_land',
  'reload',
  'hit',
  'toss_grenade',
  'death_front',
  'death_back',
  'death_headshot',
  'death_crouch',
]);

let cachedLibrary: BakedSoldierAnimLibrary | null = null;
let loadPromise: Promise<BakedSoldierAnimLibrary | null> | null = null;
const readyListeners = new Set<(lib: BakedSoldierAnimLibrary) => void>();

export function getCachedSoldierAnimLibrary(): BakedSoldierAnimLibrary | null {
  return cachedLibrary;
}

export function subscribeSoldierAnimLibraryReady(
  cb: (lib: BakedSoldierAnimLibrary) => void
): () => void {
  if (cachedLibrary) {
    cb(cachedLibrary);
    return () => undefined;
  }
  readyListeners.add(cb);
  return () => {
    readyListeners.delete(cb);
  };
}

export function setSoldierAnimLibraryForTest(
  lib: BakedSoldierAnimLibrary | null
): void {
  cachedLibrary = lib;
}

export function parseBakedSoldierAnimLibrary(
  meta: { bones: string[]; clips: BakedClipMeta[] },
  binBuffer: ArrayBuffer
): BakedSoldierAnimLibrary {
  const nBones = meta.bones.length;
  const boneIndexByName = new Map<string, number>();
  for (let i = 0; i < nBones; i++) {
    boneIndexByName.set(meta.bones[i], i);
  }
  const clips = new Map<SoldierAnimClipKey, BakedClipData>();
  for (const cm of meta.clips) {
    const hips = new Float32Array(binBuffer, cm.hipsOffset, cm.nFrames * 3);
    const quats = new Int16Array(
      binBuffer,
      cm.quatsOffset,
      cm.nFrames * nBones * 4
    );
    clips.set(cm.key, {
      key: cm.key,
      duration: Math.max(0.04, cm.duration),
      nFrames: Math.max(2, cm.nFrames),
      loop: !NON_LOOP_CLIPS.has(cm.key),
      hips,
      quats,
    });
  }
  return {
    bones: meta.bones,
    boneIndexByName,
    clips,
  };
}

export function preloadSoldierAnimLibrary(): Promise<BakedSoldierAnimLibrary | null> {
  if (cachedLibrary) return Promise.resolve(cachedLibrary);
  if (loadPromise) return loadPromise;

  loadPromise = (async () => {
    try {
      const [metaRes, binRes] = await Promise.all([
        fetch(SOLDIER_ANIMS_JSON_PATH),
        fetch(SOLDIER_ANIMS_BIN_PATH),
      ]);
      if (!metaRes.ok || !binRes.ok) {
        throw new Error(`HTTP ${metaRes.status}/${binRes.status}`);
      }
      const meta = (await metaRes.json()) as {
        bones: string[];
        clips: BakedClipMeta[];
      };
      const binBuf = await binRes.arrayBuffer();
      const lib = parseBakedSoldierAnimLibrary(meta, binBuf);
      cachedLibrary = lib;
      for (const listener of readyListeners) {
        try {
          listener(lib);
        } catch {
          // isolate errors
        }
      }
      readyListeners.clear();
      return lib;
    } catch (err) {
      console.warn('[SoldierAnimLibrary] Failed to load baked Mixamo pack:', err);
      loadPromise = null;
      return null;
    }
  })();

  return loadPromise;
}

export interface ClipSelectInput {
  forwardVel: number;
  rightVel: number;
  isGrounded: boolean;
  isJumping: boolean;
  isSprinting: boolean;
  isCrouching: boolean;
  isAiming: boolean;
  isFiring: boolean;
  isReloading: boolean;
  isDead: boolean;
}

/**
 * Pure 8-way directional selector mapping movement velocity & combat stance
 * directly to the exact Mixamo clip key in `soldier_anims.bin`.
 */
export function selectSoldierAnimClipKey(input: ClipSelectInput): SoldierAnimClipKey {
  if (input.isDead) {
    return input.isCrouching ? 'death_crouch' : 'death_front';
  }
  if (!input.isGrounded) {
    return input.isJumping ? 'jump' : 'jump_loop';
  }

  const speed = Math.hypot(input.forwardVel, input.rightVel);
  const moving = speed > 0.25;

  if (input.isReloading && !moving) {
    return 'reload';
  }

  if (input.isCrouching) {
    if (!moving) {
      return input.isAiming || input.isFiring ? 'idle_crouch_aim' : 'idle_crouch';
    }
    const angle = Math.atan2(input.rightVel, input.forwardVel); // 0=F, +PI/2=R, -PI/2=L, +-PI=B
    if (Math.abs(angle) <= Math.PI * 0.28) return 'crouch_walk_f';
    if (Math.abs(angle) >= Math.PI * 0.72) return 'crouch_walk_b';
    return angle > 0 ? 'crouch_walk_r' : 'crouch_walk_l';
  }

  if (!moving) {
    if (input.isFiring) return 'fire';
    return 'idle_aim';
  }

  const angle = Math.atan2(input.rightVel, input.forwardVel); // 0=F, +PI/2=R, -PI/2=L, +-PI=B
  const octant = Math.round(angle / (Math.PI / 4)); // -4..4

  // Sprint (forward / left / right; diagonal falls back cleanly to sprint_f or run)
  if (input.isSprinting && speed > 2.2) {
    if (octant === 0 || octant === 1 || octant === -1) return 'sprint_f';
    if (octant === 2) return 'sprint_r';
    if (octant === -2) return 'sprint_l';
  }

  // Run (Rifle Run (1).fbx for forward + 8-way pack for all other directions!)
  if (speed > 3.1 || input.isSprinting) {
    switch (octant) {
      case 0: return 'run_f';
      case 1: return 'run_fr';
      case -1: return 'run_fl';
      case 2: return 'run_r';
      case -2: return 'run_l';
      case 3: return 'run_br';
      case -3: return 'run_bl';
      default: return 'run_b';
    }
  }

  // Walk (8-way locomotion pack)
  switch (octant) {
    case 0: return 'walk_f';
    case 1: return 'walk_fr';
    case -1: return 'walk_fl';
    case 2: return 'walk_r';
    case -2: return 'walk_l';
    case 3: return 'walk_br';
    case -3: return 'walk_bl';
    default: return 'walk_b';
  }
}

const _qA = new THREE.Quaternion();
const _qB = new THREE.Quaternion();

/**
 * Samples a clip's bone delta quaternion (in `-Z` forward game world space) at `timeSec`.
 * Zero allocations.
 */
export function sampleClipBoneDelta(
  clip: BakedClipData,
  boneIdx: number,
  nBones: number,
  timeSec: number,
  outQuat: THREE.Quaternion
): THREE.Quaternion {
  const dur = clip.duration;
  const nF = clip.nFrames;
  let u = 0;
  if (clip.loop) {
    const wrapped = ((timeSec % dur) + dur) % dur;
    u = (wrapped / dur) * (nF - 1);
  } else {
    const clamped = Math.max(0, Math.min(dur, timeSec));
    u = (clamped / dur) * (nF - 1);
  }
  const f0 = Math.min(nF - 1, Math.floor(u));
  const f1 = Math.min(nF - 1, f0 + 1);
  const alpha = u - f0;

  const invScale = 1 / 32767;
  const o0 = (f0 * nBones + boneIdx) * 4;
  const o1 = (f1 * nBones + boneIdx) * 4;
  const q = clip.quats;
  _qA.set(q[o0] * invScale, q[o0 + 1] * invScale, q[o0 + 2] * invScale, q[o0 + 3] * invScale);
  _qB.set(q[o1] * invScale, q[o1 + 1] * invScale, q[o1 + 2] * invScale, q[o1 + 3] * invScale);
  if (_qA.dot(_qB) < 0) {
    _qB.set(-_qB.x, -_qB.y, -_qB.z, -_qB.w);
  }
  return outQuat.copy(_qA).slerp(_qB, alpha).normalize();
}

/**
 * Samples a clip's hips offset (x, y, z meters, relative to Mixamo rest hips height) at `timeSec`.
 * Zero allocations.
 */
export function sampleClipHipsOffset(
  clip: BakedClipData,
  timeSec: number,
  outVec: THREE.Vector3
): THREE.Vector3 {
  const dur = clip.duration;
  const nF = clip.nFrames;
  let u = 0;
  if (clip.loop) {
    const wrapped = ((timeSec % dur) + dur) % dur;
    u = (wrapped / dur) * (nF - 1);
  } else {
    const clamped = Math.max(0, Math.min(dur, timeSec));
    u = (clamped / dur) * (nF - 1);
  }
  const f0 = Math.min(nF - 1, Math.floor(u));
  const f1 = Math.min(nF - 1, f0 + 1);
  const alpha = u - f0;
  const h = clip.hips;
  const o0 = f0 * 3;
  const o1 = f1 * 3;
  return outVec.set(
    h[o0] + (h[o1] - h[o0]) * alpha,
    h[o0 + 1] + (h[o1 + 1] - h[o0 + 1]) * alpha,
    h[o0 + 2] + (h[o1 + 2] - h[o0 + 2]) * alpha
  );
}
