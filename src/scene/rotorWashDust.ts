import * as THREE from 'three';

export interface RotorWashDustHandle {
  root: THREE.Group;
  update: (
    delta: number,
    worldX: number,
    worldZ: number,
    groundY: number,
    washIntensity: number,
    radiusScale?: number
  ) => void;
  reset: () => void;
  dispose: () => void;
}

interface DustPuff {
  active: boolean;
  age: number;
  maxAge: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  baseScale: number;
  growScale: number;
  rotZ: number;
  spinZ: number;
  seedColor: number;
}

let sharedDustTex: THREE.CanvasTexture | null = null;
let sharedDustRefCount = 0;

function getSharedDustSpriteTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  if (sharedDustTex) return sharedDustTex;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.clearRect(0, 0, size, size);
  const cx = size * 0.5;
  const cy = size * 0.5;

  // Layered soft organic puffs simulating desert sand / dry soil rotor wash
  const lobes: ReadonlyArray<[number, number, number, number]> = [
    [0, 0, 52, 0.55],
    [-16, -8, 34, 0.42],
    [18, -6, 36, 0.4],
    [-10, 15, 32, 0.36],
    [14, 14, 34, 0.38],
  ];
  for (const [ox, oy, rad, alpha] of lobes) {
    const grad = ctx.createRadialGradient(cx + ox, cy + oy, 2, cx + ox, cy + oy, rad);
    grad.addColorStop(0, `rgba(218, 194, 154, ${alpha})`);
    grad.addColorStop(0.45, `rgba(196, 169, 128, ${alpha * 0.72})`);
    grad.addColorStop(0.78, `rgba(168, 140, 102, ${alpha * 0.25})`);
    grad.addColorStop(1, 'rgba(154, 126, 90, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx + ox, cy + oy, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  sharedDustTex = tex;
  return tex;
}

const _tmpColor = new THREE.Color();
const _tmpQuat = new THREE.Quaternion();
const _tmpEuler = new THREE.Euler();
const _tmpScale = new THREE.Vector3();
const _tmpPos = new THREE.Vector3();
const _tmpMat = new THREE.Matrix4();

/**
 * Lightweight 360° swirling rotor-wash dust plume system (1 InstancedMesh draw call).
 * Billows beige desert dust radially outward and upward directly from terrain height
 * whenever rotor wash intensity > 0 (engine start, low hover, takeoff, and landing).
 */
export function createRotorWashDust(maxPuffs = 72): RotorWashDustHandle {
  const root = new THREE.Group();
  root.name = 'rotor_wash_dust_plume';

  const tex = getSharedDustSpriteTexture();
  if (tex) sharedDustRefCount++;

  const geo = new THREE.PlaneGeometry(1, 1);
  const mat = new THREE.MeshBasicMaterial({
    map: tex ?? undefined,
    color: 0xd8be94,
    transparent: true,
    opacity: 0.56,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const inst = new THREE.InstancedMesh(geo, mat, maxPuffs);
  inst.castShadow = false;
  inst.receiveShadow = false;
  inst.frustumCulled = false;
  inst.visible = false;
  root.add(inst);

  const puffs: DustPuff[] = Array.from({ length: maxPuffs }, () => ({
    active: false,
    age: 0,
    maxAge: 1,
    x: 0,
    y: -999,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    baseScale: 1,
    growScale: 4,
    rotZ: 0,
    spinZ: 0,
    seedColor: 0.5,
  }));

  let spawnAccum = 0;
  let cursor = 0;
  let randSeed = 918273;
  const rand = () => {
    randSeed = (randSeed * 1664525 + 1013904223) >>> 0;
    return randSeed / 4294967296;
  };

  const reset = () => {
    for (let i = 0; i < puffs.length; i++) {
      puffs[i].active = false;
    }
    inst.visible = false;
  };

  const update = (
    delta: number,
    worldX: number,
    worldZ: number,
    groundY: number,
    washIntensity: number,
    radiusScale = 1.0
  ) => {
    const dt = Math.min(Math.max(delta, 0), 0.08);
    if (dt <= 0) return;

    // Spawn billowing dust puffs in an expanding 360° ring underneath the rotor disk
    const intensity = Math.max(0, Math.min(1, washIntensity));
    if (intensity > 0.05) {
      const spawnRate = 18 + intensity * 46; // puffs/sec
      spawnAccum += spawnRate * dt;
      while (spawnAccum >= 1) {
        spawnAccum -= 1;
        const p = puffs[cursor];
        cursor = (cursor + 1) % maxPuffs;

        const ang = rand() * Math.PI * 2;
        const ringR = (2.0 + rand() * 3.8) * radiusScale;
        const radialSpd = (4.8 + rand() * 6.8) * (0.45 + intensity * 0.85) * radiusScale;
        const swirlSpd = (2.0 + rand() * 2.8) * (0.4 + intensity * 0.7);
        const dirX = Math.cos(ang);
        const dirZ = Math.sin(ang);
        const tanX = -dirZ;
        const tanZ = dirX;

        p.active = true;
        p.age = 0;
        p.maxAge = 1.15 + rand() * 0.95;
        p.x = worldX + dirX * ringR;
        p.y = groundY + 0.35 + rand() * 0.55;
        p.z = worldZ + dirZ * ringR;
        p.vx = dirX * radialSpd + tanX * swirlSpd;
        p.vy = (1.35 + rand() * 2.4) * (0.4 + intensity * 0.85);
        p.vz = dirZ * radialSpd + tanZ * swirlSpd;
        p.baseScale = (2.2 + rand() * 1.4) * radiusScale;
        p.growScale = (5.4 + rand() * 3.8) * radiusScale;
        p.rotZ = rand() * Math.PI * 2;
        p.spinZ = (rand() - 0.5) * 1.4;
        p.seedColor = rand();
      }
    }

    let anyActive = false;
    for (let i = 0; i < maxPuffs; i++) {
      const p = puffs[i];
      if (!p.active) {
        _tmpScale.set(0, 0, 0);
        _tmpPos.set(0, -999, 0);
        _tmpMat.compose(_tmpPos, _tmpQuat.identity(), _tmpScale);
        inst.setMatrixAt(i, _tmpMat);
        continue;
      }

      p.age += dt;
      if (p.age >= p.maxAge) {
        p.active = false;
        _tmpScale.set(0, 0, 0);
        _tmpPos.set(0, -999, 0);
        _tmpMat.compose(_tmpPos, _tmpQuat.identity(), _tmpScale);
        inst.setMatrixAt(i, _tmpMat);
        continue;
      }

      anyActive = true;
      const t = p.age / p.maxAge;
      const drag = Math.exp(-1.55 * dt);
      p.vx *= drag;
      p.vz *= drag;
      p.vy *= Math.exp(-0.55 * dt);
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.rotZ += p.spinZ * dt;

      // Smooth fade-in and fade-out by scaling size & tint
      const lifeEnv = t < 0.16 ? t / 0.16 : 1 - (t - 0.16) / 0.84;
      const s = (p.baseScale + p.growScale * t) * Math.max(0.05, Math.min(1.0, 0.35 + lifeEnv * 0.85));

      // Gently tilt cards upward (semi-flat swirling cloud) so they look rich from 3rd-person, ground, AND aerial views!
      _tmpEuler.set(-Math.PI * 0.36 + (i % 3) * 0.24, p.rotZ * 0.35, p.rotZ);
      _tmpQuat.setFromEuler(_tmpEuler);
      _tmpPos.set(p.x, p.y, p.z);
      _tmpScale.set(s, s, 1);
      _tmpMat.compose(_tmpPos, _tmpQuat, _tmpScale);
      inst.setMatrixAt(i, _tmpMat);

      const shade = 0.78 + p.seedColor * 0.28;
      _tmpColor.setRGB(
        shade * (0.86 + 0.14 * lifeEnv),
        shade * (0.76 + 0.1 * lifeEnv),
        shade * (0.58 + 0.08 * lifeEnv)
      );
      inst.setColorAt(i, _tmpColor);
    }

    inst.visible = anyActive;
    if (anyActive) {
      mat.opacity = 0.22 + intensity * 0.42;
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    }
  };

  const dispose = () => {
    root.remove(inst);
    inst.dispose();
    geo.dispose();
    mat.dispose();
    if (sharedDustTex) {
      sharedDustRefCount = Math.max(0, sharedDustRefCount - 1);
      if (sharedDustRefCount === 0) {
        sharedDustTex.dispose();
        sharedDustTex = null;
      }
    }
  };

  return { root, update, reset, dispose };
}
