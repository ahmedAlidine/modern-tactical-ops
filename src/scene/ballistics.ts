import * as THREE from 'three';
import { driveableHeightAt } from './terrain';
import { SolidBox3D } from './campAssets';
import { BUILDING_COLLISION_RADIUS_M, WorldSpatialGrid } from './spatialGrid';
import { TrainingTargetSystem } from './trainingTargets';
import {
  SHOCKWAVE_SPHERE_FRAGMENT_SHADER,
  SHOCKWAVE_SPHERE_VERTEX_SHADER,
  computeShockwaveParams,
  sampleShockwaveFrame,
} from './shockwaveMath';

export interface BallisticSystem {
  root: THREE.Group;
  spawnBullet: (
    muzzleWorldPos: THREE.Vector3,
    aimWorldDir: THREE.Vector3,
    ejectionWorldPos: THREE.Vector3,
    cameraRight: THREE.Vector3,
    cameraUp: THREE.Vector3,
    isRemote?: boolean,
    forceTracer?: boolean,
    exactDirection?: boolean
  ) => void;
  spawnAircraftMgBullet: (
    muzzleWorldPos: THREE.Vector3,
    aimWorldDir: THREE.Vector3,
    ignoreBox?: SolidBox3D,
    isRemote?: boolean
  ) => void;
  spawnRocket: (
    originWorldPos: THREE.Vector3,
    aimWorldDir: THREE.Vector3,
    carrierSpeed: number,
    ignoreBox?: SolidBox3D,
    isRemote?: boolean,
    isTankShell?: boolean
  ) => void;
  spawnAc130Round: (
    originWorldPos: THREE.Vector3,
    aimWorldDir: THREE.Vector3,
    weapon: '25mm' | '40mm' | '105mm',
    isRemote?: boolean,
    ignoreBox?: SolidBox3D
  ) => void;
  spawnJokrMissile: (
    originWorldPos: THREE.Vector3,
    forwardDir: THREE.Vector3,
    fallbackTarget: THREE.Vector3,
    targetGetter?: () => THREE.Vector3 | null,
    onDirectKill?: (pos: THREE.Vector3) => void,
    isRemote?: boolean,
    targetKey?: string
  ) => void;
  spawnAirGuidedMissile: (
    originWorldPos: THREE.Vector3,
    forwardDir: THREE.Vector3,
    fallbackTarget: THREE.Vector3,
    missileType: 'aim9x' | 'agm65',
    targetGetter?: () => THREE.Vector3 | null,
    onDirectKill?: (pos: THREE.Vector3) => void,
    isRemote?: boolean,
    targetKey?: string,
    ignoreBox?: SolidBox3D
  ) => void;
  spawnFlareSalvo: (
    leftOrigin: THREE.Vector3,
    rightOrigin: THREE.Vector3,
    aftDir: THREE.Vector3,
    rightDir: THREE.Vector3,
    upDir: THREE.Vector3,
    carrierVel: THREE.Vector3,
    targetKey?: string
  ) => void;
  spawnDefensiveSmoke: (centerPos: THREE.Vector3, targetKey?: string) => void;
  isTargetSmoked: (targetKey?: string, pos?: THREE.Vector3) => boolean;
  hasIncomingMissileNear: (
    pos: THREE.Vector3,
    radius: number,
    targetKey?: string,
    ignoreBox?: SolidBox3D
  ) => boolean;
  spawnExplosion: (pos: THREE.Vector3, scale?: number) => void;
  spawnVehicleDamageFX: (pos: THREE.Vector3, isFireStage: boolean) => void;
  spawnBarrelSmoke: (muzzleWorldPos: THREE.Vector3) => void;
  update: (
    delta: number,
    windStrength: number,
    onImpact?: (
      isMetal: boolean,
      hitPos: THREE.Vector3,
      hitBox?: SolidBox3D,
      isRemote?: boolean
    ) => void,
    onTargetHit?: (xp: number, isBullseye: boolean) => void,
    extraBoxes?: SolidBox3D[],
    onExplosion?: (
      pos: THREE.Vector3,
      isRemote?: boolean,
      ac130Weapon?: '25mm' | '40mm' | '105mm'
    ) => void,
    listenerHeadPos?: THREE.Vector3,
    onBulletWhiz?: (distanceMeters: number) => void,
    onAc130ShellWhistle?: (
      distanceMeters: number,
      weapon: '25mm' | '40mm' | '105mm'
    ) => void
  ) => void;
  dispose: () => void;
}

interface BulletSlot {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  dir: THREE.Vector3;
  quat: THREE.Quaternion;
  age: number;
  maxAge: number;
  distanceTraveled: number;
  maxRange: number;
  justSpawned: boolean;
  isAircraftMg: boolean;
  ignoreBox?: SolidBox3D;
  isRemote: boolean;
  whizzed: boolean;
  isTracer: boolean;
}

interface CasingSlot {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  rot: THREE.Euler;
  angVel: THREE.Vector3;
  age: number;
}

interface SparkSlot {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  age: number;
  maxAge: number;
  baseScale: number;
  maxScale: number;
  r: number;
  g: number;
  b: number;
  gravity: number;
  drag: number;
}

interface SmokeSlot {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  age: number;
  maxAge: number;
  startScale: number;
  endScale: number;
  r: number;
  g: number;
  b: number;
  gravity: number;
  windScale: number;
}

interface RocketSlot {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  quat: THREE.Quaternion;
  age: number;
  maxAge: number;
  smokeTimer: number;
  ignoreBox?: SolidBox3D;
  isRemote: boolean;
  isJokr: boolean;
  isAirGuided: boolean;
  airMissileType: 'aim9x' | 'agm65';
  jokrPhase: 'eject' | 'climb' | 'dive';
  jokrApexAlt: number;
  jokrLastTarget: THREE.Vector3;
  jokrTargetGetter?: () => THREE.Vector3 | null;
  jokrOnDirectKill?: (pos: THREE.Vector3) => void;
  jokrTargetKey?: string;
  jokrDiverted: boolean;
  jokrDivertFlareIdx: number;
  ac130Weapon?: '25mm' | '40mm' | '105mm';
  ac130Whistled?: boolean;
  isTankShell?: boolean;
}

interface FlareDecoySlot {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  age: number;
  maxAge: number;
  sparkTimer: number;
  smokeTimer: number;
  targetKey?: string;
}

interface DefensiveSmokeSlot {
  active: boolean;
  pos: THREE.Vector3;
  radius: number;
  age: number;
  maxAge: number;
  puffTimer: number;
  targetKey?: string;
}

interface ShockwaveSlot {
  active: boolean;
  pos: THREE.Vector3;
  age: number;
  maxAge: number;
  startRadius: number;
  maxRadius: number;
  strength: number;
  seed: number;
}

const MAX_BULLETS = 160;
const MAX_CASINGS = 32;
const MAX_SPARKS = 380;
const MAX_SMOKES = 360;
const MAX_ROCKETS = 16;
const MAX_SHOCKWAVES = 10;
const MAX_FLARES = 24;
const MAX_SMOKE_CLOUDS = 8;

const MUZZLE_SPEED = 180;
const BULLET_HEAD_LENGTH = 0.115;
const SHORT_TRAIL_LENGTH = 0.375;
const MAX_EFFECTIVE_RANGE = 400;

// Pre-allocated scratch math helpers (zero heap allocations per shot/frame)
const _segNext = new THREE.Vector3();
const _stepVec = new THREE.Vector3();
const _obbP0 = new THREE.Vector3();
const _obbP1 = new THREE.Vector3();
const _obbDir = new THREE.Vector3();
const _obbClosest = new THREE.Vector3();
const _obbHitPoint = new THREE.Vector3();
const _dirTmp = new THREE.Vector3();
const _zAxis = new THREE.Vector3(0, 0, 1);
const _quatTmp = new THREE.Quaternion();
const _scaleTmp = new THREE.Vector3();
const _posTmp = new THREE.Vector3();
const _mat4Tmp = new THREE.Matrix4();
const _colorTmp = new THREE.Color();
const _zeroMat4 = new THREE.Matrix4().makeScale(0, 0, 0);

function createTrailFadeTexture(): THREE.CanvasTexture {
  const w = 16;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0.0, 'rgba(255, 240, 195, 1)');
  grad.addColorStop(0.32, 'rgba(255, 178, 64, 0.72)');
  grad.addColorStop(0.72, 'rgba(255, 108, 22, 0.25)');
  grad.addColorStop(1.0, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}


function intersectSegmentOBB(
  p0: THREE.Vector3,
  p1: THREE.Vector3,
  box: SolidBox3D
): number | null {
  _obbDir.subVectors(p1, p0);
  const segLenSq = _obbDir.lengthSq();
  if (segLenSq > 1e-8) {
    const s = THREE.MathUtils.clamp(
      ((box.center.x - p0.x) * _obbDir.x +
        (box.center.y - p0.y) * _obbDir.y +
        (box.center.z - p0.z) * _obbDir.z) /
        segLenSq,
      0,
      1
    );
    _obbClosest.copy(p0).addScaledVector(_obbDir, s);
  } else {
    _obbClosest.copy(p0);
  }
  if (_obbClosest.distanceToSquared(box.center) > box.radiusSq) {
    return null;
  }

  _obbP0.subVectors(p0, box.center).applyQuaternion(box.invQuat);
  _obbP1.subVectors(p1, box.center).applyQuaternion(box.invQuat);
  _obbDir.subVectors(_obbP1, _obbP0);

  let tmin = 0;
  let tmax = 1;

  const axes: Array<[number, number, number]> = [
    [_obbP0.x, _obbDir.x, box.halfExtents.x],
    [_obbP0.y, _obbDir.y, box.halfExtents.y],
    [_obbP0.z, _obbDir.z, box.halfExtents.z],
  ];

  for (let a = 0; a < 3; a++) {
    const [orig, dir, half] = axes[a];
    if (Math.abs(dir) < 1e-7) {
      if (orig < -half || orig > half) return null;
    } else {
      const invD = 1 / dir;
      let t1 = (-half - orig) * invD;
      let t2 = (half - orig) * invD;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
      }
      tmin = Math.max(tmin, t1);
      tmax = Math.min(tmax, t2);
      if (tmin > tmax) return null;
    }
  }

  return tmin;
}

export function createBallisticSystem(
  _dustSprite: THREE.Texture,
  bulletBoxes: SolidBox3D[] = [],
  trainingTargets?: TrainingTargetSystem,
  spatialGrid?: WorldSpatialGrid<any, any, any, SolidBox3D>
): BallisticSystem {
  const root = new THREE.Group();
  const trailFadeTex = createTrailFadeTexture();

  // =========================================================================
  // 1. Pre-allocated InstancedMesh Pools (1 Draw Call per Pool, Zero GC)
  // =========================================================================

  // A) Pointed Brass/Copper 3D Bullet Heads
  const bulletProfile = [
    new THREE.Vector2(0.0, -BULLET_HEAD_LENGTH),
    new THREE.Vector2(0.0085, -BULLET_HEAD_LENGTH),
    new THREE.Vector2(0.0118, -BULLET_HEAD_LENGTH * 0.84),
    new THREE.Vector2(0.0118, -BULLET_HEAD_LENGTH * 0.48),
    new THREE.Vector2(0.0092, -BULLET_HEAD_LENGTH * 0.28),
    new THREE.Vector2(0.0046, -BULLET_HEAD_LENGTH * 0.11),
    new THREE.Vector2(0.0, 0.0),
  ];
  const bulletHeadGeo = new THREE.LatheGeometry(bulletProfile, 8);
  bulletHeadGeo.rotateX(Math.PI / 2);

  const bulletHeadMat = new THREE.MeshLambertMaterial({
    color: 0xdba048,
    emissive: 0x3b1f05,
    emissiveIntensity: 0.35,
  });

  const bulletHeadInst = new THREE.InstancedMesh(
    bulletHeadGeo,
    bulletHeadMat,
    MAX_BULLETS
  );
  bulletHeadInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  bulletHeadInst.castShadow = false;
  bulletHeadInst.receiveShadow = false;
  bulletHeadInst.frustumCulled = false;

  // B) Additive Glowing Tracer Streak Tails
  const tracerTailGeo = new THREE.CylinderGeometry(
    0.009,
    0.0018,
    SHORT_TRAIL_LENGTH,
    6,
    1,
    true
  );
  tracerTailGeo.rotateX(Math.PI / 2);
  tracerTailGeo.translate(0, 0, -BULLET_HEAD_LENGTH - SHORT_TRAIL_LENGTH * 0.5);

  const tracerTailMat = new THREE.MeshBasicMaterial({
    map: trailFadeTex,
    color: 0xffffff,
    transparent: true,
    opacity: 0.72,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const tracerTailInst = new THREE.InstancedMesh(
    tracerTailGeo,
    tracerTailMat,
    MAX_BULLETS
  );
  tracerTailInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  tracerTailInst.castShadow = false;
  tracerTailInst.receiveShadow = false;
  tracerTailInst.frustumCulled = false;

  // C) Fiery Additive Tracer Rear Ember Glow
  const rearEmberGeo = new THREE.OctahedronGeometry(0.016, 0);
  rearEmberGeo.scale(1, 1, 1.8);
  rearEmberGeo.translate(0, 0, -BULLET_HEAD_LENGTH * 1.04);

  const rearEmberMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const rearEmberInst = new THREE.InstancedMesh(
    rearEmberGeo,
    rearEmberMat,
    MAX_BULLETS
  );
  rearEmberInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  rearEmberInst.castShadow = false;
  rearEmberInst.receiveShadow = false;
  rearEmberInst.frustumCulled = false;

  const bullets: BulletSlot[] = [];
  _colorTmp.setRGB(1.0, 0.682, 0.259); // #FFAE42 luminous tracer
  for (let i = 0; i < MAX_BULLETS; i++) {
    bullets.push({
      active: false,
      pos: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      dir: new THREE.Vector3(0, 0, -1),
      quat: new THREE.Quaternion(),
      age: 0,
      maxAge: 2.5,
      distanceTraveled: 0,
      maxRange: MAX_EFFECTIVE_RANGE,
      justSpawned: false,
      isAircraftMg: false,
      isRemote: false,
      whizzed: false,
      isTracer: false,
    });
    bulletHeadInst.setMatrixAt(i, _zeroMat4);
    tracerTailInst.setMatrixAt(i, _zeroMat4);
    rearEmberInst.setMatrixAt(i, _zeroMat4);
    tracerTailInst.setColorAt(i, _colorTmp);
    rearEmberInst.setColorAt(i, _colorTmp);
  }
  bulletHeadInst.instanceMatrix.needsUpdate = true;
  tracerTailInst.instanceMatrix.needsUpdate = true;
  rearEmberInst.instanceMatrix.needsUpdate = true;
  if (tracerTailInst.instanceColor) tracerTailInst.instanceColor.needsUpdate = true;
  if (rearEmberInst.instanceColor) rearEmberInst.instanceColor.needsUpdate = true;
  root.add(bulletHeadInst, tracerTailInst, rearEmberInst);

  // D) Ejected Brass Casings Pool
  const casingGeo = new THREE.CylinderGeometry(0.0055, 0.0062, 0.036, 7);
  const casingMat = new THREE.MeshLambertMaterial({
    color: 0xd9a84e,
  });
  const casingInst = new THREE.InstancedMesh(casingGeo, casingMat, MAX_CASINGS);
  casingInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  casingInst.castShadow = false;
  casingInst.receiveShadow = false;
  casingInst.frustumCulled = false;

  const casings: CasingSlot[] = [];
  for (let i = 0; i < MAX_CASINGS; i++) {
    casings.push({
      active: false,
      pos: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      rot: new THREE.Euler(),
      angVel: new THREE.Vector3(),
      age: 0,
    });
    casingInst.setMatrixAt(i, _zeroMat4);
  }
  casingInst.instanceMatrix.needsUpdate = true;
  root.add(casingInst);

  // E) Additive Flash Embers, Impact Sparks & Fireball Glow Pool
  const sparkGeo = new THREE.OctahedronGeometry(0.09, 0);
  const sparkMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const sparkInst = new THREE.InstancedMesh(sparkGeo, sparkMat, MAX_SPARKS);
  sparkInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  sparkInst.castShadow = false;
  sparkInst.receiveShadow = false;
  sparkInst.frustumCulled = false;

  const sparks: SparkSlot[] = [];
  _colorTmp.setRGB(1.0, 0.682, 0.259);
  for (let i = 0; i < MAX_SPARKS; i++) {
    sparks.push({
      active: false,
      pos: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      age: 0,
      maxAge: 0.35,
      baseScale: 1,
      maxScale: 1,
      r: 1.0,
      g: 0.682,
      b: 0.259,
      gravity: 11,
      drag: 0.97,
    });
    sparkInst.setMatrixAt(i, _zeroMat4);
    sparkInst.setColorAt(i, _colorTmp);
  }
  sparkInst.instanceMatrix.needsUpdate = true;
  if (sparkInst.instanceColor) sparkInst.instanceColor.needsUpdate = true;
  root.add(sparkInst);

  // E2) Pooled Concrete Bullet Hole Decals (128 persistent craters, zero per-frame allocations)
  const MAX_BULLET_HOLES = 128;
  let bulletHoleTex: THREE.CanvasTexture | null = null;
  if (typeof document !== 'undefined') {
    const hc = document.createElement('canvas');
    hc.width = 64;
    hc.height = 64;
    const hctx = hc.getContext('2d');
    if (hctx) {
      const outer = hctx.createRadialGradient(32, 32, 3, 32, 32, 28);
      outer.addColorStop(0, 'rgba(18, 16, 14, 0.96)');
      outer.addColorStop(0.28, 'rgba(34, 30, 26, 0.88)');
      outer.addColorStop(0.55, 'rgba(116, 108, 96, 0.56)');
      outer.addColorStop(0.82, 'rgba(162, 152, 136, 0.22)');
      outer.addColorStop(1, 'rgba(162, 152, 136, 0.0)');
      hctx.fillStyle = outer;
      hctx.fillRect(0, 0, 64, 64);
      // Tiny concrete chip hairline cracks around crater rim
      hctx.strokeStyle = 'rgba(28, 25, 22, 0.65)';
      hctx.lineWidth = 1.6;
      for (let c = 0; c < 5; c++) {
        const ang = (c / 5) * Math.PI * 2 + 0.3;
        hctx.beginPath();
        hctx.moveTo(32 + Math.cos(ang) * 7, 32 + Math.sin(ang) * 7);
        hctx.lineTo(32 + Math.cos(ang) * 20, 32 + Math.sin(ang) * 20);
        hctx.stroke();
      }
    }
    bulletHoleTex = new THREE.CanvasTexture(hc);
    bulletHoleTex.colorSpace = THREE.SRGBColorSpace;
  }
  const bulletHoleGeo = new THREE.PlaneGeometry(0.18, 0.18);
  const bulletHoleMat = new THREE.MeshBasicMaterial({
    map: bulletHoleTex,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  });
  const bulletHoleInst = new THREE.InstancedMesh(bulletHoleGeo, bulletHoleMat, MAX_BULLET_HOLES);
  bulletHoleInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  bulletHoleInst.frustumCulled = false;
  for (let i = 0; i < MAX_BULLET_HOLES; i++) {
    bulletHoleInst.setMatrixAt(i, _zeroMat4);
  }
  bulletHoleInst.instanceMatrix.needsUpdate = true;
  root.add(bulletHoleInst);
  let bulletHoleCursor = 0;
  const _holeLocal = new THREE.Vector3();
  const _holeNorm = new THREE.Vector3();
  const _holeZAxis = new THREE.Vector3(0, 0, 1);
  const _holeQuat = new THREE.Quaternion();
  const _holeSpinQ = new THREE.Quaternion();
  const _holePos = new THREE.Vector3();
  const _holeScale = new THREE.Vector3();
  const _holeMat4 = new THREE.Matrix4();
  const _invBoxQ = new THREE.Quaternion();

  const stampBulletHole = (pos: THREE.Vector3, box: SolidBox3D) => {
    _holeLocal.subVectors(pos, box.center).applyQuaternion(box.invQuat);
    const nx = Math.abs(_holeLocal.x) / Math.max(0.01, box.halfExtents.x);
    const ny = Math.abs(_holeLocal.y) / Math.max(0.01, box.halfExtents.y);
    const nz = Math.abs(_holeLocal.z) / Math.max(0.01, box.halfExtents.z);
    if (nx >= ny && nx >= nz) {
      _holeNorm.set(_holeLocal.x >= 0 ? 1 : -1, 0, 0);
    } else if (ny >= nx && ny >= nz) {
      _holeNorm.set(0, _holeLocal.y >= 0 ? 1 : -1, 0);
    } else {
      _holeNorm.set(0, 0, _holeLocal.z >= 0 ? 1 : -1);
    }
    _invBoxQ.copy(box.invQuat).invert();
    _holeNorm.applyQuaternion(_invBoxQ).normalize();

    _holePos.copy(pos).addScaledVector(_holeNorm, 0.018);
    _holeQuat.setFromUnitVectors(_holeZAxis, _holeNorm);
    _holeSpinQ.setFromAxisAngle(_holeZAxis, Math.random() * Math.PI * 2);
    _holeQuat.multiply(_holeSpinQ);
    const s = 0.8 + Math.random() * 0.5;
    _holeScale.set(s, s, 1);
    _holeMat4.compose(_holePos, _holeQuat, _holeScale);

    bulletHoleInst.setMatrixAt(bulletHoleCursor, _holeMat4);
    bulletHoleCursor = (bulletHoleCursor + 1) % MAX_BULLET_HOLES;
    bulletHoleInst.instanceMatrix.needsUpdate = true;
  };

  // F) Muzzle Smoke, Dust Puffs & Explosion Smoke Pool
  const smokeGeo = new THREE.IcosahedronGeometry(0.18, 0);
  const smokeMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.38,
    depthWrite: false,
  });
  const smokeInst = new THREE.InstancedMesh(smokeGeo, smokeMat, MAX_SMOKES);
  smokeInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  smokeInst.castShadow = false;
  smokeInst.receiveShadow = false;
  smokeInst.frustumCulled = false;

  const smokes: SmokeSlot[] = [];
  _colorTmp.setRGB(0.847, 0.78, 0.659); // #D8C7A8 desert dust smoke
  for (let i = 0; i < MAX_SMOKES; i++) {
    smokes.push({
      active: false,
      pos: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      age: 0,
      maxAge: 0.5,
      startScale: 0.4,
      endScale: 1.5,
      r: 0.847,
      g: 0.78,
      b: 0.659,
      gravity: 0,
      windScale: 0.45,
    });
    smokeInst.setMatrixAt(i, _zeroMat4);
    smokeInst.setColorAt(i, _colorTmp);
  }
  smokeInst.instanceMatrix.needsUpdate = true;
  if (smokeInst.instanceColor) smokeInst.instanceColor.needsUpdate = true;
  root.add(smokeInst);

  // G) Wing Rockets / 75mm Tank Cannon Shells Pool
  const rocketBodyGeo = new THREE.CylinderGeometry(0.055, 0.055, 1.08, 8);
  rocketBodyGeo.rotateX(Math.PI / 2);
  const rocketConeGeo = new THREE.ConeGeometry(0.058, 0.25, 8);
  rocketConeGeo.rotateX(Math.PI / 2);
  rocketConeGeo.translate(0, 0, 0.65);
  const rocketFlameGeo = new THREE.ConeGeometry(0.08, 0.52, 8);
  rocketFlameGeo.rotateX(-Math.PI / 2);
  rocketFlameGeo.translate(0, 0, -0.78);

  const rocketBodyMat = new THREE.MeshLambertMaterial({
    color: 0x4b5640,
  });
  const rocketConeMat = new THREE.MeshLambertMaterial({
    color: 0xc43528,
  });
  const rocketFlameMat = new THREE.MeshBasicMaterial({
    color: 0xffb84d,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const rocketBodyInst = new THREE.InstancedMesh(
    rocketBodyGeo,
    rocketBodyMat,
    MAX_ROCKETS
  );
  const rocketConeInst = new THREE.InstancedMesh(
    rocketConeGeo,
    rocketConeMat,
    MAX_ROCKETS
  );
  const rocketFlameInst = new THREE.InstancedMesh(
    rocketFlameGeo,
    rocketFlameMat,
    MAX_ROCKETS
  );
  for (const inst of [rocketBodyInst, rocketConeInst, rocketFlameInst]) {
    inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    inst.castShadow = false;
    inst.receiveShadow = false;
    inst.frustumCulled = false;
  }

  const rockets: RocketSlot[] = [];
  for (let i = 0; i < MAX_ROCKETS; i++) {
    rockets.push({
      active: false,
      pos: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      quat: new THREE.Quaternion(),
      age: 0,
      maxAge: 4.5,
      smokeTimer: 0,
      isRemote: false,
      isJokr: false,
      isAirGuided: false,
      airMissileType: 'aim9x',
      jokrPhase: 'eject',
      jokrApexAlt: 80,
      jokrLastTarget: new THREE.Vector3(),
      jokrDiverted: false,
      jokrDivertFlareIdx: -1,
    });
    rocketBodyInst.setMatrixAt(i, _zeroMat4);
    rocketConeInst.setMatrixAt(i, _zeroMat4);
    rocketFlameInst.setMatrixAt(i, _zeroMat4);
  }
  rocketBodyInst.instanceMatrix.needsUpdate = true;
  rocketConeInst.instanceMatrix.needsUpdate = true;
  rocketFlameInst.instanceMatrix.needsUpdate = true;
  root.add(rocketBodyInst, rocketConeInst, rocketFlameInst);

  // H) Squad-Style 3D Transparent Spherical Blast Shockwaves Pool (1 draw call, hidden when idle)
  const shockwaveGeo = new THREE.SphereGeometry(1, 32, 20);
  const shockwaveProgressArr = new Float32Array(MAX_SHOCKWAVES);
  const shockwaveStrengthArr = new Float32Array(MAX_SHOCKWAVES);
  const shockwaveSeedArr = new Float32Array(MAX_SHOCKWAVES);
  shockwaveProgressArr.fill(1);
  const shockwaveProgressAttr = new THREE.InstancedBufferAttribute(shockwaveProgressArr, 1);
  const shockwaveStrengthAttr = new THREE.InstancedBufferAttribute(shockwaveStrengthArr, 1);
  const shockwaveSeedAttr = new THREE.InstancedBufferAttribute(shockwaveSeedArr, 1);
  shockwaveProgressAttr.setUsage(THREE.DynamicDrawUsage);
  shockwaveStrengthAttr.setUsage(THREE.DynamicDrawUsage);
  shockwaveSeedAttr.setUsage(THREE.DynamicDrawUsage);
  shockwaveGeo.setAttribute('aProgress', shockwaveProgressAttr);
  shockwaveGeo.setAttribute('aStrength', shockwaveStrengthAttr);
  shockwaveGeo.setAttribute('aSeed', shockwaveSeedAttr);

  const shockwaveMat = new THREE.ShaderMaterial({
    vertexShader: SHOCKWAVE_SPHERE_VERTEX_SHADER,
    fragmentShader: SHOCKWAVE_SPHERE_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: THREE.FrontSide,
    blending: THREE.NormalBlending,
  });
  const shockwaveInst = new THREE.InstancedMesh(
    shockwaveGeo,
    shockwaveMat,
    MAX_SHOCKWAVES
  );
  shockwaveInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  shockwaveInst.castShadow = false;
  shockwaveInst.receiveShadow = false;
  shockwaveInst.frustumCulled = false;
  shockwaveInst.renderOrder = 12;
  shockwaveInst.visible = false;

  const shockwaves: ShockwaveSlot[] = [];
  for (let i = 0; i < MAX_SHOCKWAVES; i++) {
    shockwaves.push({
      active: false,
      pos: new THREE.Vector3(),
      age: 0,
      maxAge: 0.56,
      startRadius: 0.75,
      maxRadius: 14,
      strength: 0.9,
      seed: i * 0.37,
    });
    shockwaveInst.setMatrixAt(i, _zeroMat4);
  }
  shockwaveInst.instanceMatrix.needsUpdate = true;
  root.add(shockwaveInst);

  const flareDecoys: FlareDecoySlot[] = [];
  for (let i = 0; i < MAX_FLARES; i++) {
    flareDecoys.push({
      active: false,
      pos: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      age: 0,
      maxAge: 4.2,
      sparkTimer: 0,
      smokeTimer: 0,
    });
  }

  const defensiveSmokeClouds: DefensiveSmokeSlot[] = [];
  for (let i = 0; i < MAX_SMOKE_CLOUDS; i++) {
    defensiveSmokeClouds.push({
      active: false,
      pos: new THREE.Vector3(),
      radius: 12,
      age: 0,
      maxAge: 6.5,
      puffTimer: 0,
    });
  }

  let bulletCursor = 0;
  let casingCursor = 0;
  let sparkCursor = 0;
  let smokeCursor = 0;
  let rocketCursor = 0;
  let shockwaveCursor = 0;
  let flareCursor = 0;
  let smokeCloudCursor = 0;
  let shotCounter = 0;

  let bulletsDirty = false;
  let casingsDirty = false;
  let sparksDirty = false;
  let smokesDirty = false;
  let rocketsDirty = false;
  let shockwavesDirty = false;

  const allocBulletSlot = (): number => {
    for (let k = 0; k < MAX_BULLETS; k++) {
      const idx = (bulletCursor + k) % MAX_BULLETS;
      if (!bullets[idx].active) {
        bulletCursor = (idx + 1) % MAX_BULLETS;
        return idx;
      }
    }
    const idx = bulletCursor;
    bulletCursor = (bulletCursor + 1) % MAX_BULLETS;
    return idx;
  };

  const allocSpark = (
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    maxAge: number,
    baseScale: number,
    maxScale: number,
    r: number,
    g: number,
    b: number,
    gravity: number,
    drag: number
  ) => {
    const idx = sparkCursor;
    sparkCursor = (sparkCursor + 1) % MAX_SPARKS;
    const s = sparks[idx];
    s.active = true;
    s.pos.set(x, y, z);
    s.vel.set(vx, vy, vz);
    s.age = 0;
    s.maxAge = maxAge;
    s.baseScale = baseScale;
    s.maxScale = maxScale;
    s.r = r;
    s.g = g;
    s.b = b;
    s.gravity = gravity;
    s.drag = drag;
    sparksDirty = true;
  };

  const allocSmoke = (
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    maxAge: number,
    startScale: number,
    endScale: number,
    r: number,
    g: number,
    b: number,
    gravity: number,
    windScale: number
  ) => {
    const idx = smokeCursor;
    smokeCursor = (smokeCursor + 1) % MAX_SMOKES;
    const sm = smokes[idx];
    sm.active = true;
    sm.pos.set(x, y, z);
    sm.vel.set(vx, vy, vz);
    sm.age = 0;
    sm.maxAge = maxAge;
    sm.startScale = startScale;
    sm.endScale = endScale;
    sm.r = r;
    sm.g = g;
    sm.b = b;
    sm.gravity = gravity;
    sm.windScale = windScale;
    smokesDirty = true;
  };

  const spawnMuzzleFlashAndSmoke = (
    muzzlePos: THREE.Vector3,
    dir: THREE.Vector3,
    isHeavy = false
  ) => {
    const sparkCount = isHeavy ? 6 : 4;
    for (let i = 0; i < sparkCount; i++) {
      const spd = (isHeavy ? 6.5 : 4.5) + Math.random() * 5.0;
      allocSpark(
        muzzlePos.x,
        muzzlePos.y,
        muzzlePos.z,
        dir.x * spd + (Math.random() - 0.5) * 2.2,
        dir.y * spd + (Math.random() - 0.5) * 2.2,
        dir.z * spd + (Math.random() - 0.5) * 2.2,
        0.075 + Math.random() * 0.055,
        isHeavy ? 1.55 : 0.72,
        isHeavy ? 0.35 : 0.16,
        1.0,
        0.74,
        0.24,
        0,
        0.88
      );
    }

    const smokeCount = isHeavy ? 3 : 2;
    for (let i = 0; i < smokeCount; i++) {
      const fwd = 0.65 + Math.random() * 1.1;
      allocSmoke(
        muzzlePos.x + (Math.random() - 0.5) * 0.04,
        muzzlePos.y + (Math.random() - 0.5) * 0.04,
        muzzlePos.z + (Math.random() - 0.5) * 0.04,
        dir.x * fwd + (Math.random() - 0.5) * 0.35,
        dir.y * fwd + 0.4 + Math.random() * 0.45,
        dir.z * fwd + (Math.random() - 0.5) * 0.35,
        0.42,
        isHeavy ? 0.55 : 0.25,
        isHeavy ? 1.65 : 0.85,
        0.86,
        0.83,
        0.78,
        0,
        0.45
      );
    }
  };

  const spawnImpact = (
    pos: THREE.Vector3,
    surface: boolean | 'metal' | 'concrete' | 'sand'
  ) => {
    const mode =
      surface === true
        ? 'metal'
        : surface === false
          ? 'sand'
          : surface;

    const sparkCount = mode === 'metal' ? 14 : mode === 'concrete' ? 6 : 2;
    const spread = mode === 'metal' ? 7.2 : mode === 'concrete' ? 4.8 : 2.6;
    for (let i = 0; i < sparkCount; i++) {
      allocSpark(
        pos.x,
        pos.y + 0.04,
        pos.z,
        (Math.random() - 0.5) * spread,
        (mode === 'metal' ? 1.8 : 2.1) + Math.random() * (mode === 'metal' ? 5.0 : 3.0),
        (Math.random() - 0.5) * spread,
        mode === 'metal' ? 0.36 : mode === 'concrete' ? 0.24 : 0.16,
        mode === 'metal' ? 0.95 : mode === 'concrete' ? 0.62 : 0.42,
        0.15,
        1.0,
        mode === 'metal' ? 0.72 : mode === 'concrete' ? 0.76 : 0.56,
        mode === 'concrete' ? 0.38 : 0.22,
        11.8,
        0.97
      );
    }

    if (mode !== 'metal') {
      const isConcrete = mode === 'concrete';
      const dustCount = isConcrete ? 7 : 6;
      for (let i = 0; i < dustCount; i++) {
        allocSmoke(
          pos.x,
          pos.y + 0.05,
          pos.z,
          (Math.random() - 0.5) * (isConcrete ? 2.8 : 2.4),
          (isConcrete ? 1.2 : 1.0) + Math.random() * 2.1,
          (Math.random() - 0.5) * (isConcrete ? 2.8 : 2.4),
          isConcrete ? 0.58 : 0.66,
          isConcrete ? 0.46 : 0.58,
          isConcrete ? 1.48 : 1.65,
          isConcrete ? 0.72 : 0.784, // #C8B088 desert sand dust cloud
          isConcrete ? 0.70 : 0.69,
          isConcrete ? 0.66 : 0.533,
          isConcrete ? 5.6 : 6.8,
          0.25
        );
      }
    }
  };

  const spawnBarrelSmoke = (muzzleWorldPos: THREE.Vector3) => {
    if (
      !Number.isFinite(muzzleWorldPos.x) ||
      !Number.isFinite(muzzleWorldPos.y) ||
      !Number.isFinite(muzzleWorldPos.z)
    ) {
      return;
    }
    allocSmoke(
      muzzleWorldPos.x + (Math.random() - 0.5) * 0.025,
      muzzleWorldPos.y + 0.02,
      muzzleWorldPos.z + (Math.random() - 0.5) * 0.025,
      (Math.random() - 0.5) * 0.14,
      0.5 + Math.random() * 0.35,
      (Math.random() - 0.5) * 0.14,
      0.78,
      0.1,
      0.44,
      0.93,
      0.94,
      0.95,
      -0.45,
      0.28
    );
  };

  const spawnBullet = (
    muzzleWorldPos: THREE.Vector3,
    aimWorldDir: THREE.Vector3,
    ejectionWorldPos: THREE.Vector3,
    cameraRight: THREE.Vector3,
    cameraUp: THREE.Vector3,
    isRemote = false,
    forceTracer = false,
    exactDirection = false
  ) => {
    _dirTmp.copy(aimWorldDir).normalize();
    if (!exactDirection) {
      _dirTmp.x += (Math.random() - 0.5) * 0.0024;
      _dirTmp.y += (Math.random() - 0.5) * 0.0024;
      _dirTmp.z += (Math.random() - 0.5) * 0.0024;
      _dirTmp.normalize();
    }

    spawnMuzzleFlashAndSmoke(muzzleWorldPos, _dirTmp, false);

    shotCounter++;
    const isTracerRound = forceTracer || shotCounter % 3 === 0;

    const idx = allocBulletSlot();
    const b = bullets[idx];
    b.active = true;
    b.pos.copy(muzzleWorldPos);
    b.dir.copy(_dirTmp);
    b.vel.copy(_dirTmp).multiplyScalar(MUZZLE_SPEED);
    b.quat.setFromUnitVectors(_zAxis, _dirTmp);
    b.age = 0;
    b.maxAge = 2.4;
    b.distanceTraveled = 0;
    b.maxRange = MAX_EFFECTIVE_RANGE;
    b.justSpawned = true;
    b.isAircraftMg = false;
    b.ignoreBox = undefined;
    b.isRemote = isRemote;
    b.whizzed = false;
    b.isTracer = isTracerRound;

    _scaleTmp.set(1, 1, 0.22);
    _mat4Tmp.compose(b.pos, b.quat, _scaleTmp);
    bulletHeadInst.setMatrixAt(idx, _mat4Tmp);
    if (isTracerRound) {
      _scaleTmp.set(1.25, 1.25, 0.52);
      _mat4Tmp.compose(b.pos, b.quat, _scaleTmp);
      tracerTailInst.setMatrixAt(idx, _mat4Tmp);
      rearEmberInst.setMatrixAt(idx, _mat4Tmp);
      _colorTmp.setRGB(1.0, 0.682, 0.259); // #FFAE42
      tracerTailInst.setColorAt(idx, _colorTmp);
      rearEmberInst.setColorAt(idx, _colorTmp);
    } else {
      tracerTailInst.setMatrixAt(idx, _zeroMat4);
      rearEmberInst.setMatrixAt(idx, _zeroMat4);
    }
    bulletsDirty = true;

    // Pooled Brass Casing Ejection
    const cIdx = casingCursor;
    casingCursor = (casingCursor + 1) % MAX_CASINGS;
    const c = casings[cIdx];
    c.active = true;
    c.pos.copy(ejectionWorldPos);
    c.vel
      .set(0, 0, 0)
      .addScaledVector(cameraRight, 2.2 + Math.random() * 0.8)
      .addScaledVector(cameraUp, 1.8 + Math.random() * 0.7);
    c.rot.set(Math.random() * Math.PI, Math.random() * Math.PI, 0);
    c.angVel.set(
      18 + Math.random() * 14,
      12 + Math.random() * 12,
      16 + Math.random() * 14
    );
    c.age = 0;
    casingsDirty = true;
  };

  const spawnAircraftMgBullet = (
    muzzleWorldPos: THREE.Vector3,
    aimWorldDir: THREE.Vector3,
    ignoreBox?: SolidBox3D,
    isRemote = false
  ) => {
    _dirTmp.copy(aimWorldDir).normalize();
    _dirTmp.x += (Math.random() - 0.5) * 0.012;
    _dirTmp.y += (Math.random() - 0.5) * 0.012;
    _dirTmp.z += (Math.random() - 0.5) * 0.012;
    _dirTmp.normalize();

    spawnMuzzleFlashAndSmoke(muzzleWorldPos, _dirTmp, true);

    const idx = allocBulletSlot();
    const b = bullets[idx];
    b.active = true;
    b.pos.copy(muzzleWorldPos);
    b.dir.copy(_dirTmp);
    b.vel.copy(_dirTmp).multiplyScalar(320);
    b.quat.setFromUnitVectors(_zAxis, _dirTmp);
    b.age = 0;
    b.maxAge = 2.0;
    b.distanceTraveled = 0;
    b.maxRange = 540;
    b.justSpawned = true;
    b.isAircraftMg = true;
    b.ignoreBox = ignoreBox;
    b.isRemote = isRemote;
    b.whizzed = false;
    b.isTracer = true;

    _scaleTmp.set(2.35, 2.35, 2.25);
    _mat4Tmp.compose(b.pos, b.quat, _scaleTmp);
    bulletHeadInst.setMatrixAt(idx, _mat4Tmp);
    tracerTailInst.setMatrixAt(idx, _mat4Tmp);
    rearEmberInst.setMatrixAt(idx, _mat4Tmp);
    _colorTmp.setHex(0xffd166);
    tracerTailInst.setColorAt(idx, _colorTmp);
    rearEmberInst.setColorAt(idx, _colorTmp);
    bulletsDirty = true;
  };

  const spawnExplosion = (pos: THREE.Vector3, scale = 1.0) => {
    const sc = Math.max(0.7, scale);
    // 1. Pooled Bright Orange/Gold Fireball Cloud
    for (let i = 0; i < 28; i++) {
      allocSpark(
        pos.x + (Math.random() - 0.5) * 0.6 * sc,
        pos.y + 0.35 + Math.random() * 0.55 * sc,
        pos.z + (Math.random() - 0.5) * 0.6 * sc,
        (Math.random() - 0.5) * 18 * sc,
        (4 + Math.random() * 14) * sc,
        (Math.random() - 0.5) * 18 * sc,
        0.52 * Math.min(1.25, sc),
        5.5 * sc,
        10.5 * sc,
        1.0,
        0.55,
        0.16,
        0,
        0.94
      );
    }

    // 2. Pooled Dark Rising Smoke Plume
    for (let i = 0; i < 16; i++) {
      allocSmoke(
        pos.x + (Math.random() - 0.5) * 1.3 * sc,
        pos.y + 0.5 + Math.random() * 0.85 * sc,
        pos.z + (Math.random() - 0.5) * 1.3 * sc,
        (Math.random() - 0.5) * 6.0 * sc,
        (4.5 + Math.random() * 6.0) * sc,
        (Math.random() - 0.5) * 6.0 * sc,
        1.35,
        2.2 * sc,
        5.8 * sc,
        0.22,
        0.19,
        0.17,
        -0.4,
        0.5
      );
    }

    // 3. Pooled 3D Transparent Spherical Shockwave Dome (Squad-style)
    const swParams = computeShockwaveParams(sc);
    const sIdx = shockwaveCursor;
    shockwaveCursor = (shockwaveCursor + 1) % MAX_SHOCKWAVES;
    const sw = shockwaves[sIdx];
    sw.active = true;
    sw.pos.set(pos.x, pos.y + swParams.centerYOffset, pos.z);
    sw.age = 0;
    sw.maxAge = swParams.maxAge;
    sw.startRadius = swParams.startRadius;
    sw.maxRadius = swParams.maxRadius;
    sw.strength = swParams.strength;
    sw.seed = Math.random();
    _quatTmp.identity();
    _scaleTmp.set(sw.startRadius, sw.startRadius, sw.startRadius);
    _mat4Tmp.compose(sw.pos, _quatTmp, _scaleTmp);
    shockwaveInst.setMatrixAt(sIdx, _mat4Tmp);
    shockwaveProgressArr[sIdx] = 0;
    shockwaveStrengthArr[sIdx] = sw.strength;
    shockwaveSeedArr[sIdx] = sw.seed;
    shockwaveInst.visible = true;
    shockwavesDirty = true;
  };

  const spawnVehicleDamageFX = (pos: THREE.Vector3, isFireStage: boolean) => {
    const shade = isFireStage ? 0.14 + Math.random() * 0.08 : 0.32 + Math.random() * 0.14;
    allocSmoke(
      pos.x + (Math.random() - 0.5) * 0.6,
      pos.y + 0.25,
      pos.z + (Math.random() - 0.5) * 0.6,
      (Math.random() - 0.5) * 0.65,
      isFireStage ? 2.8 + Math.random() * 1.4 : 1.9 + Math.random() * 0.9,
      (Math.random() - 0.5) * 0.65,
      isFireStage ? 1.55 : 1.25,
      isFireStage ? 0.95 : 0.72,
      isFireStage ? 3.2 : 2.35,
      shade,
      shade * 0.98,
      shade * 0.94,
      -0.28,
      0.55
    );
    if (isFireStage) {
      for (let i = 0; i < 3; i++) {
        allocSpark(
          pos.x + (Math.random() - 0.5) * 0.55,
          pos.y + 0.15 + Math.random() * 0.25,
          pos.z + (Math.random() - 0.5) * 0.55,
          (Math.random() - 0.5) * 1.2,
          2.6 + Math.random() * 2.4,
          (Math.random() - 0.5) * 1.2,
          0.26 + Math.random() * 0.16,
          2.8,
          0.95,
          1.0,
          0.42 + Math.random() * 0.32,
          0.08,
          -1.5,
          0.95
        );
      }
    }
  };

  const spawnRocket = (
    originWorldPos: THREE.Vector3,
    aimWorldDir: THREE.Vector3,
    carrierSpeed: number,
    ignoreBox?: SolidBox3D,
    isRemote = false,
    isTankShell = false
  ) => {
    if (
      !Number.isFinite(originWorldPos.x) ||
      !Number.isFinite(originWorldPos.y) ||
      !Number.isFinite(originWorldPos.z) ||
      !Number.isFinite(aimWorldDir.x) ||
      !Number.isFinite(aimWorldDir.y) ||
      !Number.isFinite(aimWorldDir.z)
    ) {
      return;
    }
    _dirTmp.copy(aimWorldDir);
    if (_dirTmp.lengthSq() <= 1e-8) return;
    _dirTmp.normalize();
    const safeCarrierSpeed = Number.isFinite(carrierSpeed) ? carrierSpeed : 55;
    const rIdx = rocketCursor;
    rocketCursor = (rocketCursor + 1) % MAX_ROCKETS;
    const r = rockets[rIdx];
    r.active = true;
    r.pos.copy(originWorldPos);
    r.vel.copy(_dirTmp).multiplyScalar(
      isTankShell
        ? Math.max(155, safeCarrierSpeed + 35)
        : Math.max(105, safeCarrierSpeed + 85)
    );
    r.quat.setFromUnitVectors(_zAxis, _dirTmp);
    r.age = 0;
    r.maxAge = isTankShell ? 3.2 : 4.5;
    r.smokeTimer = 0;
    r.ignoreBox = ignoreBox;
    r.isRemote = isRemote;
    r.isJokr = false;
    r.isAirGuided = false;
    r.jokrTargetGetter = undefined;
    r.jokrOnDirectKill = undefined;
    r.jokrTargetKey = undefined;
    r.jokrDiverted = false;
    r.jokrDivertFlareIdx = -1;
    r.ac130Weapon = undefined;
    r.isTankShell = isTankShell;

    if (isTankShell) {
      // Muzzle blast sparks & white bore smoke cloud for 120mm cannon
      for (let i = 0; i < 12; i++) {
        allocSpark(
          originWorldPos.x + _dirTmp.x * 0.2,
          originWorldPos.y + _dirTmp.y * 0.2,
          originWorldPos.z + _dirTmp.z * 0.2,
          _dirTmp.x * (16 + Math.random() * 14) + (Math.random() - 0.5) * 4.5,
          _dirTmp.y * (16 + Math.random() * 14) + (Math.random() - 0.5) * 4.5,
          _dirTmp.z * (16 + Math.random() * 14) + (Math.random() - 0.5) * 4.5,
          0.18 + Math.random() * 0.14,
          1.4,
          0.15,
          1.0,
          0.74,
          0.26,
          0,
          0.86
        );
      }
      for (let i = 0; i < 8; i++) {
        allocSmoke(
          originWorldPos.x + _dirTmp.x * (0.2 + i * 0.18),
          originWorldPos.y + _dirTmp.y * (0.2 + i * 0.18),
          originWorldPos.z + _dirTmp.z * (0.2 + i * 0.18),
          _dirTmp.x * (5 + Math.random() * 5) + (Math.random() - 0.5) * 3.8,
          _dirTmp.y * 4 + 0.6 + Math.random() * 1.6,
          _dirTmp.z * (5 + Math.random() * 5) + (Math.random() - 0.5) * 3.8,
          0.95,
          0.65,
          2.25,
          0.88,
          0.86,
          0.82,
          0,
          0.55
        );
      }
    }
    rocketsDirty = true;
  };

  const spawnAc130Round = (
    originWorldPos: THREE.Vector3,
    aimWorldDir: THREE.Vector3,
    weapon: '25mm' | '40mm' | '105mm',
    isRemote = false,
    ignoreBox?: SolidBox3D
  ) => {
    if (
      !Number.isFinite(originWorldPos.x) ||
      !Number.isFinite(originWorldPos.y) ||
      !Number.isFinite(originWorldPos.z) ||
      !Number.isFinite(aimWorldDir.x) ||
      !Number.isFinite(aimWorldDir.y) ||
      !Number.isFinite(aimWorldDir.z)
    ) {
      return;
    }
    _dirTmp.copy(aimWorldDir);
    if (_dirTmp.lengthSq() <= 1e-8) return;
    _dirTmp.normalize();
    const rIdx = rocketCursor;
    rocketCursor = (rocketCursor + 1) % MAX_ROCKETS;
    const r = rockets[rIdx];
    r.active = true;
    r.pos.copy(originWorldPos);
    const speed = weapon === '25mm' ? 285 : weapon === '40mm' ? 228 : 175;
    r.vel.copy(_dirTmp).multiplyScalar(speed);
    r.quat.setFromUnitVectors(_zAxis, _dirTmp);
    r.age = 0;
    r.maxAge = 3.2;
    r.smokeTimer = 0;
    r.ignoreBox = ignoreBox;
    r.isRemote = isRemote;
    r.isJokr = false;
    r.isAirGuided = false;
    r.jokrTargetGetter = undefined;
    r.jokrOnDirectKill = undefined;
    r.jokrTargetKey = undefined;
    r.jokrDiverted = false;
    r.jokrDivertFlareIdx = -1;
    r.ac130Weapon = weapon;
    r.ac130Whistled = false;
    rocketsDirty = true;
  };

  const spawnJokrMissile = (
    originWorldPos: THREE.Vector3,
    forwardDir: THREE.Vector3,
    fallbackTarget: THREE.Vector3,
    targetGetter?: () => THREE.Vector3 | null,
    onDirectKill?: (pos: THREE.Vector3) => void,
    isRemote = false,
    targetKey?: string
  ) => {
    if (
      !Number.isFinite(originWorldPos.x) ||
      !Number.isFinite(originWorldPos.y) ||
      !Number.isFinite(originWorldPos.z)
    ) {
      return;
    }
    _dirTmp.copy(forwardDir);
    if (_dirTmp.lengthSq() <= 1e-8) _dirTmp.set(0, 0.25, -1);
    _dirTmp.normalize();
    // Slight upward kick on soft launch
    _dirTmp.y = Math.max(0.18, _dirTmp.y + 0.16);
    _dirTmp.normalize();

    const rIdx = rocketCursor;
    rocketCursor = (rocketCursor + 1) % MAX_ROCKETS;
    const r = rockets[rIdx];
    r.active = true;
    r.pos.copy(originWorldPos);
    r.vel.copy(_dirTmp).multiplyScalar(15.5);
    r.quat.setFromUnitVectors(_zAxis, _dirTmp);
    r.age = 0;
    r.maxAge = 24.0;
    r.smokeTimer = 0;
    r.ignoreBox = undefined;
    r.isRemote = isRemote;
    r.isJokr = true;
    r.isAirGuided = false;
    r.jokrPhase = 'eject';
    r.jokrLastTarget.copy(fallbackTarget);
    r.jokrApexAlt = Math.max(80, fallbackTarget.y + 52, originWorldPos.y + 72);
    r.jokrTargetGetter = targetGetter;
    r.jokrOnDirectKill = onDirectKill;
    r.jokrTargetKey = targetKey;
    r.jokrDiverted = false;
    r.jokrDivertFlareIdx = -1;
    rocketsDirty = true;

    // Soft-launch puff behind tube
    for (let k = 0; k < 8; k++) {
      allocSmoke(
        originWorldPos.x - _dirTmp.x * 0.6 + (Math.random() - 0.5) * 0.3,
        originWorldPos.y + (Math.random() - 0.5) * 0.25,
        originWorldPos.z - _dirTmp.z * 0.6 + (Math.random() - 0.5) * 0.3,
        -_dirTmp.x * (2 + Math.random() * 2.5) + (Math.random() - 0.5) * 1.4,
        0.8 + Math.random() * 1.2,
        -_dirTmp.z * (2 + Math.random() * 2.5) + (Math.random() - 0.5) * 1.4,
        1.1,
        0.65,
        2.3,
        0.92,
        0.92,
        0.9,
        -0.15,
        0.4
      );
    }
  };

  const spawnAirGuidedMissile = (
    originWorldPos: THREE.Vector3,
    forwardDir: THREE.Vector3,
    fallbackTarget: THREE.Vector3,
    missileType: 'aim9x' | 'agm65',
    targetGetter?: () => THREE.Vector3 | null,
    onDirectKill?: (pos: THREE.Vector3) => void,
    isRemote = false,
    targetKey?: string,
    ignoreBox?: SolidBox3D
  ) => {
    if (
      !Number.isFinite(originWorldPos.x) ||
      !Number.isFinite(originWorldPos.y) ||
      !Number.isFinite(originWorldPos.z)
    ) {
      return;
    }
    _dirTmp.copy(forwardDir);
    if (_dirTmp.lengthSq() <= 1e-8) _dirTmp.set(0, 0, -1);
    _dirTmp.normalize();

    const rIdx = rocketCursor;
    rocketCursor = (rocketCursor + 1) % MAX_ROCKETS;
    const r = rockets[rIdx];
    r.active = true;
    r.pos.copy(originWorldPos);
    r.vel.copy(_dirTmp).multiplyScalar(missileType === 'aim9x' ? 92 : 78);
    r.quat.setFromUnitVectors(_zAxis, _dirTmp);
    r.age = 0;
    r.maxAge = 14.0;
    r.smokeTimer = 0;
    r.ignoreBox = ignoreBox;
    r.isRemote = isRemote;
    r.isJokr = false;
    r.isAirGuided = true;
    r.airMissileType = missileType;
    r.jokrLastTarget.copy(fallbackTarget);
    r.jokrTargetGetter = targetGetter;
    r.jokrOnDirectKill = onDirectKill;
    r.jokrTargetKey = targetKey;
    r.jokrDiverted = false;
    r.jokrDivertFlareIdx = -1;
    rocketsDirty = true;

    for (let k = 0; k < 5; k++) {
      allocSpark(
        originWorldPos.x,
        originWorldPos.y,
        originWorldPos.z,
        -_dirTmp.x * 12 + (Math.random() - 0.5) * 4,
        -_dirTmp.y * 12 + (Math.random() - 0.5) * 4,
        -_dirTmp.z * 12 + (Math.random() - 0.5) * 4,
        0.22,
        1.5,
        2.8,
        1.0,
        0.85,
        0.4,
        0,
        0.92
      );
    }
  };

  const spawnFlareSalvo = (
    leftOrigin: THREE.Vector3,
    rightOrigin: THREE.Vector3,
    aftDir: THREE.Vector3,
    rightDir: THREE.Vector3,
    upDir: THREE.Vector3,
    carrierVel: THREE.Vector3,
    targetKey?: string
  ) => {
    for (let s = 0; s < 6; s++) {
      const side = s % 2 === 0 ? -1 : 1;
      const origin = side < 0 ? leftOrigin : rightOrigin;
      const idx = flareCursor;
      flareCursor = (flareCursor + 1) % MAX_FLARES;
      const fl = flareDecoys[idx];
      fl.active = true;
      fl.pos.copy(origin);
      const speedSpread = 14 + Math.floor(s / 2) * 5 + Math.random() * 4;
      fl.vel
        .copy(carrierVel)
        .multiplyScalar(0.55)
        .addScaledVector(aftDir, speedSpread)
        .addScaledVector(rightDir, side * (12 + Math.random() * 7))
        .addScaledVector(upDir, -5 - Math.random() * 5);
      fl.age = 0;
      fl.maxAge = 4.4;
      fl.sparkTimer = 0;
      fl.smokeTimer = 0;
      fl.targetKey = targetKey;

      // Initial bright ejection flash
      for (let k = 0; k < 4; k++) {
        allocSpark(
          origin.x,
          origin.y,
          origin.z,
          fl.vel.x * 0.3 + (Math.random() - 0.5) * 5,
          fl.vel.y * 0.3 + (Math.random() - 0.5) * 5,
          fl.vel.z * 0.3 + (Math.random() - 0.5) * 5,
          0.32,
          2.6,
          4.8,
          1.0,
          0.88,
          0.42,
          2.5,
          0.95
        );
      }
    }
  };

  const spawnDefensiveSmoke = (centerPos: THREE.Vector3, targetKey?: string) => {
    const idx = smokeCloudCursor;
    smokeCloudCursor = (smokeCloudCursor + 1) % MAX_SMOKE_CLOUDS;
    const sc = defensiveSmokeClouds[idx];
    sc.active = true;
    sc.pos.copy(centerPos);
    sc.radius = 12;
    sc.age = 0;
    sc.maxAge = 8.0;
    sc.puffTimer = 0;
    sc.targetKey = targetKey;

    // Immediate heavy smoke screen burst around the vehicle
    for (let k = 0; k < 22; k++) {
      const ang = (k / 22) * Math.PI * 2 + Math.random() * 0.35;
      const r = 1.6 + Math.random() * 3.8;
      allocSmoke(
        centerPos.x + Math.cos(ang) * r,
        centerPos.y + 0.6 + Math.random() * 1.4,
        centerPos.z + Math.sin(ang) * r,
        Math.cos(ang) * (4.5 + Math.random() * 3.2),
        1.8 + Math.random() * 2.2,
        Math.sin(ang) * (4.5 + Math.random() * 3.2),
        3.4 + Math.random() * 1.4,
        2.2,
        6.4,
        0.92,
        0.93,
        0.94,
        -0.12,
        0.4
      );
    }
  };

  const isTargetSmoked = (targetKey?: string, pos?: THREE.Vector3): boolean => {
    for (let i = 0; i < MAX_SMOKE_CLOUDS; i++) {
      const sc = defensiveSmokeClouds[i];
      if (!sc.active) continue;
      if (targetKey && sc.targetKey === targetKey) return true;
      if (pos && sc.pos.distanceToSquared(pos) <= sc.radius * sc.radius) {
        return true;
      }
    }
    return false;
  };

  const hasIncomingMissileNear = (
    pos: THREE.Vector3,
    radius: number,
    targetKey?: string,
    ignoreBox?: SolidBox3D
  ): boolean => {
    const rSq = radius * radius;
    for (let i = 0; i < MAX_ROCKETS; i++) {
      const r = rockets[i];
      if (!r.active) continue;
      if (ignoreBox && r.ignoreBox === ignoreBox) continue;
      if (r.isJokr || r.isAirGuided) {
        if (r.jokrDiverted) continue;
        if (targetKey && r.jokrTargetKey === targetKey) return true;
        if (r.jokrLastTarget.distanceToSquared(pos) <= rSq) return true;
      } else {
        // Inbound unguided rocket heading close to target
        if (r.pos.distanceToSquared(pos) <= 220 * 220) {
          _dirTmp.subVectors(pos, r.pos);
          if (_dirTmp.dot(r.vel) > 0) {
            const distSq = r.pos.distanceToSquared(pos);
            if (distSq <= rSq * 2.2) return true;
          }
        }
      }
    }
    return false;
  };

  const update = (
    delta: number,
    windStrength: number,
    onImpact?: (
      isMetal: boolean,
      hitPos: THREE.Vector3,
      hitBox?: SolidBox3D,
      isRemote?: boolean
    ) => void,
    onTargetHit?: (xp: number, isBullseye: boolean) => void,
    extraBoxes: SolidBox3D[] = [],
    onExplosion?: (
      pos: THREE.Vector3,
      isRemote?: boolean,
      ac130Weapon?: '25mm' | '40mm' | '105mm'
    ) => void,
    listenerHeadPos?: THREE.Vector3,
    onBulletWhiz?: (distanceMeters: number) => void,
    onAc130ShellWhistle?: (
      distanceMeters: number,
      weapon: '25mm' | '40mm' | '105mm'
    ) => void
  ) => {
    // 1. Update Active Bullets & MG Tracers (Zero allocations)
    for (let i = 0; i < MAX_BULLETS; i++) {
      const b = bullets[i];
      if (!b.active) continue;

      if (b.justSpawned) {
        b.justSpawned = false;
        continue;
      }

      b.age += delta;
      _stepVec.copy(b.vel).multiplyScalar(delta);
      const remainingRange = Math.max(0, b.maxRange - b.distanceTraveled);
      let stepDist = _stepVec.length();
      if (stepDist > remainingRange && stepDist > 1e-6) {
        _stepVec.multiplyScalar(remainingRange / stepDist);
        stepDist = remainingRange;
      }
      b.distanceTraveled += stepDist;
      _segNext.copy(b.pos).add(_stepVec);

      let bestT = 2;
      let hitIsMetal = false;
      let hasHit = false;
      let hitBox: SolidBox3D | undefined;
      let targetHitInfo: { xp: number; isBullseye: boolean } | null = null;

      if (trainingTargets && trainingTargets.isActive()) {
        const tHit = trainingTargets.checkBulletHit(b.pos, _segNext);
        if (tHit && tHit.t < bestT) {
          bestT = tHit.t;
          _obbHitPoint.copy(tHit.result.hitPoint);
          hitIsMetal = true;
          hasHit = true;
          hitBox = undefined;
          targetHitInfo = {
            xp: tHit.result.xp,
            isBullseye: tHit.result.isBullseye,
          };
        }
      }

      const candidateBoxes = spatialGrid
        ? spatialGrid.queryBulletBoxes(
            (b.pos.x + _segNext.x) * 0.5,
            (b.pos.z + _segNext.z) * 0.5,
            BUILDING_COLLISION_RADIUS_M
          )
        : bulletBoxes;
      for (let bx = 0; bx < candidateBoxes.length; bx++) {
        const box = candidateBoxes[bx];
        if (box === b.ignoreBox) continue;
        const maxReach =
          BUILDING_COLLISION_RADIUS_M +
          box.halfExtents.x +
          box.halfExtents.y +
          box.halfExtents.z;
        const dx = box.center.x - b.pos.x;
        const dy = box.center.y - b.pos.y;
        const dz = box.center.z - b.pos.z;
        if (dx * dx + dy * dy + dz * dz > maxReach * maxReach) continue;
        const tHit = intersectSegmentOBB(b.pos, _segNext, box);
        if (tHit !== null && tHit < bestT) {
          bestT = tHit;
          hitIsMetal = box.isMetal;
          hasHit = true;
          hitBox = box;
          targetHitInfo = null;
        }
      }
      for (let bx = 0; bx < extraBoxes.length; bx++) {
        const box = extraBoxes[bx];
        if (box === b.ignoreBox) continue;
        const tHit = intersectSegmentOBB(b.pos, _segNext, box);
        if (tHit !== null && tHit < bestT) {
          bestT = tHit;
          hitIsMetal = box.isMetal;
          hasHit = true;
          hitBox = box;
          targetHitInfo = null;
        }
      }
      if (hasHit && !targetHitInfo) {
        _obbHitPoint.lerpVectors(b.pos, _segNext, bestT);
      }

      if (
        b.isRemote &&
        !b.whizzed &&
        listenerHeadPos &&
        onBulletWhiz &&
        Number.isFinite(listenerHeadPos.x) &&
        Number.isFinite(listenerHeadPos.y) &&
        Number.isFinite(listenerHeadPos.z)
      ) {
        const endPt = hasHit ? _obbHitPoint : _segNext;
        _obbDir.subVectors(endPt, b.pos);
        const segLenSq = _obbDir.lengthSq();
        if (segLenSq > 1e-6) {
          const wt = THREE.MathUtils.clamp(
            ((listenerHeadPos.x - b.pos.x) * _obbDir.x +
              (listenerHeadPos.y - b.pos.y) * _obbDir.y +
              (listenerHeadPos.z - b.pos.z) * _obbDir.z) /
              segLenSq,
            0,
            1
          );
          _obbClosest.copy(b.pos).addScaledVector(_obbDir, wt);
          const whizDist = _obbClosest.distanceTo(listenerHeadPos);
          if (Number.isFinite(whizDist) && whizDist >= 0.4 && whizDist <= 2.5) {
            b.whizzed = true;
            onBulletWhiz(whizDist);
          }
        }
      }

      if (hasHit) {
        b.pos.copy(_obbHitPoint);
        b.active = false;
        bulletHeadInst.setMatrixAt(i, _zeroMat4);
        tracerTailInst.setMatrixAt(i, _zeroMat4);
        rearEmberInst.setMatrixAt(i, _zeroMat4);
        bulletsDirty = true;

        spawnImpact(b.pos, hitIsMetal ? 'metal' : 'concrete');
        if (!hitIsMetal && hitBox) {
          stampBulletHole(b.pos, hitBox);
        }
        onImpact?.(hitIsMetal, b.pos, hitBox, b.isRemote);
        if (targetHitInfo && !b.isRemote) {
          onTargetHit?.(targetHitInfo.xp, targetHitInfo.isBullseye);
        }
      } else {
        const groundY = driveableHeightAt(_segNext.x, _segNext.z);
        if (_segNext.y <= groundY) {
          const t = Math.max(
            0,
            Math.min(
              1,
              (b.pos.y - driveableHeightAt(b.pos.x, b.pos.z)) /
                Math.max(0.001, b.pos.y - _segNext.y)
            )
          );
          b.pos.lerp(_segNext, t);
          b.pos.y = driveableHeightAt(b.pos.x, b.pos.z);
          b.active = false;
          bulletHeadInst.setMatrixAt(i, _zeroMat4);
          tracerTailInst.setMatrixAt(i, _zeroMat4);
          rearEmberInst.setMatrixAt(i, _zeroMat4);
          bulletsDirty = true;

          // Keep visual desert sand dust puff on ground hit, zero bullet-impact audio on terrain
          spawnImpact(b.pos, 'sand');
        } else if (b.distanceTraveled >= b.maxRange || b.age >= b.maxAge) {
          b.active = false;
          bulletHeadInst.setMatrixAt(i, _zeroMat4);
          tracerTailInst.setMatrixAt(i, _zeroMat4);
          rearEmberInst.setMatrixAt(i, _zeroMat4);
          bulletsDirty = true;
        } else {
          b.pos.copy(_segNext);
          const totalLen = BULLET_HEAD_LENGTH + SHORT_TRAIL_LENGTH;
          const lenBlend = Math.min(1, Math.max(0.22, b.distanceTraveled / totalLen));
          if (b.isAircraftMg) {
            _scaleTmp.set(2.1, 2.1, 1.8 * lenBlend);
          } else {
            _scaleTmp.set(1, 1, lenBlend);
          }
          _mat4Tmp.compose(b.pos, b.quat, _scaleTmp);
          bulletHeadInst.setMatrixAt(i, _mat4Tmp);

          if (b.isTracer || b.isAircraftMg) {
            if (!b.isAircraftMg) {
              _scaleTmp.set(1.25, 1.25, 2.35 * lenBlend);
              _mat4Tmp.compose(b.pos, b.quat, _scaleTmp);
            }
            tracerTailInst.setMatrixAt(i, _mat4Tmp);
            rearEmberInst.setMatrixAt(i, _mat4Tmp);

            const fade =
              b.age > b.maxAge * 0.55
                ? Math.max(0, 1 - (b.age - b.maxAge * 0.55) / (b.maxAge * 0.45))
                : 1;
            if (b.isAircraftMg) {
              _colorTmp.setRGB(fade * 1.0, fade * 0.682, fade * 0.259);
            } else {
              _colorTmp.setRGB(fade * 1.0, fade * 0.682, fade * 0.259);
            }
            tracerTailInst.setColorAt(i, _colorTmp);
            rearEmberInst.setColorAt(i, _colorTmp);
          } else {
            tracerTailInst.setMatrixAt(i, _zeroMat4);
            rearEmberInst.setMatrixAt(i, _zeroMat4);
          }
          bulletsDirty = true;
        }
      }
    }

    if (bulletsDirty) {
      bulletHeadInst.instanceMatrix.needsUpdate = true;
      tracerTailInst.instanceMatrix.needsUpdate = true;
      rearEmberInst.instanceMatrix.needsUpdate = true;
      if (tracerTailInst.instanceColor) tracerTailInst.instanceColor.needsUpdate = true;
      if (rearEmberInst.instanceColor) rearEmberInst.instanceColor.needsUpdate = true;
      bulletsDirty = false;
    }

    // 2. Update Ejected Brass Casings
    for (let i = 0; i < MAX_CASINGS; i++) {
      const c = casings[i];
      if (!c.active) continue;
      c.age += delta;
      if (c.age > 2.4) {
        c.active = false;
        casingInst.setMatrixAt(i, _zeroMat4);
        casingsDirty = true;
        continue;
      }

      c.vel.y -= 13.5 * delta;
      c.pos.addScaledVector(c.vel, delta);
      c.rot.x += c.angVel.x * delta;
      c.rot.y += c.angVel.y * delta;
      c.rot.z += c.angVel.z * delta;

      const floorY = driveableHeightAt(c.pos.x, c.pos.z) + 0.012;
      if (c.pos.y < floorY) {
        c.pos.y = floorY;
        c.vel.y = Math.abs(c.vel.y) * 0.32;
        c.vel.x *= 0.55;
        c.vel.z *= 0.55;
        c.angVel.multiplyScalar(0.5);
      }

      _quatTmp.setFromEuler(c.rot);
      _scaleTmp.set(1, 1, 1);
      _mat4Tmp.compose(c.pos, _quatTmp, _scaleTmp);
      casingInst.setMatrixAt(i, _mat4Tmp);
      casingsDirty = true;
    }
    if (casingsDirty) {
      casingInst.instanceMatrix.needsUpdate = true;
      casingsDirty = false;
    }

    // 3. Update Pooled Rockets / 75mm Shells
    for (let i = 0; i < MAX_ROCKETS; i++) {
      const r = rockets[i];
      if (!r.active) continue;

      r.age += delta;

      if (r.isJokr) {
        // Refresh moving target roof coordinates every frame unless diverted by flares/smoke
        if (!r.jokrDiverted && r.jokrTargetGetter) {
          const liveTarget = r.jokrTargetGetter();
          if (liveTarget) {
            r.jokrLastTarget.copy(liveTarget);
            r.jokrApexAlt = Math.max(80, liveTarget.y + 50, r.jokrApexAlt);
          }
        }

        // Check Countermeasures: Vehicle Defensive Smoke breaks thermal lock; F-16 Flares decoy JOKR into air detonation
        if (!r.jokrDiverted && r.age > 0.25) {
          if (isTargetSmoked(r.jokrTargetKey, r.jokrLastTarget)) {
            r.jokrDiverted = true;
            r.jokrTargetGetter = undefined;
            r.jokrOnDirectKill = undefined;
            r.jokrLastTarget.x += (Math.random() < 0.5 ? -1 : 1) * (24 + Math.random() * 14);
            r.jokrLastTarget.z += (Math.random() < 0.5 ? -1 : 1) * (24 + Math.random() * 14);
            r.jokrLastTarget.y += 28;
            r.maxAge = Math.min(r.maxAge, r.age + 1.0);
          } else {
            let bestFlareIdx = -1;
            let bestFlareDistSq = 72 * 72;
            for (let fi = 0; fi < MAX_FLARES; fi++) {
              const fl = flareDecoys[fi];
              if (!fl.active || fl.age > 3.8) continue;
              if (r.jokrTargetKey && fl.targetKey === r.jokrTargetKey) {
                bestFlareIdx = fi;
                break;
              }
              const dSq = fl.pos.distanceToSquared(r.jokrLastTarget);
              if (dSq < bestFlareDistSq) {
                bestFlareDistSq = dSq;
                bestFlareIdx = fi;
              }
            }
            if (bestFlareIdx >= 0) {
              r.jokrDiverted = true;
              r.jokrDivertFlareIdx = bestFlareIdx;
              r.jokrTargetGetter = undefined;
              r.jokrOnDirectKill = undefined;
              r.jokrLastTarget.copy(flareDecoys[bestFlareIdx].pos);
              r.jokrPhase = 'dive';
            }
          }
        } else if (
          r.jokrDiverted &&
          r.jokrDivertFlareIdx >= 0 &&
          flareDecoys[r.jokrDivertFlareIdx].active
        ) {
          r.jokrLastTarget.copy(flareDecoys[r.jokrDivertFlareIdx].pos);
        }

        const tx = r.jokrLastTarget.x;
        const ty = r.jokrLastTarget.y;
        const tz = r.jokrLastTarget.z;

        if (r.jokrPhase === 'eject') {
          r.vel.y -= 2.0 * delta;
          if (r.age >= 0.36) {
            r.jokrPhase = 'climb';
            // Big booster ignition burst
            for (let k = 0; k < 6; k++) {
              allocSpark(
                r.pos.x,
                r.pos.y,
                r.pos.z,
                (Math.random() - 0.5) * 4,
                -4 + Math.random() * 2,
                (Math.random() - 0.5) * 4,
                0.22,
                1.4,
                2.8,
                1.0,
                0.82,
                0.35,
                0,
                0.9
              );
            }
          }
        } else if (r.jokrPhase === 'climb') {
          // Climb steeply toward high apex point directly above the target
          const horizDist = Math.hypot(tx - r.pos.x, tz - r.pos.z);
          const apexY = Math.max(80, ty + 52);
          _dirTmp.set(tx - r.pos.x, apexY - r.pos.y, tz - r.pos.z);
          // Bias strongly upward early so the trajectory arcs skyward like Call of Duty JOKR
          const climbYBias = Math.max(1.0, (apexY - r.pos.y) * 0.08 + 1.15);
          if (r.pos.y < apexY - 8) {
            _dirTmp.x *= 0.42;
            _dirTmp.z *= 0.42;
            _dirTmp.y = Math.max(18, apexY - r.pos.y) * climbYBias;
          }
          if (_dirTmp.lengthSq() > 1e-6) _dirTmp.normalize();
          const climbSpeed = Math.min(72, 34 + r.age * 16);
          _stepVec.copy(_dirTmp).multiplyScalar(climbSpeed);
          r.vel.lerp(_stepVec, 1 - Math.exp(-6.5 * delta));

          if (r.pos.y >= apexY - 4 || (r.pos.y >= 68 && horizDist < 22)) {
            r.jokrPhase = 'dive';
          }
        } else {
          // Phase 'dive': plunge steeply like a meteor onto the roof of the target
          _dirTmp.set(tx - r.pos.x, ty - r.pos.y, tz - r.pos.z);
          if (_dirTmp.lengthSq() > 1e-6) _dirTmp.normalize();
          const diveSpeed = 118;
          _stepVec.copy(_dirTmp).multiplyScalar(diveSpeed);
          r.vel.lerp(_stepVec, 1 - Math.exp(-16 * delta));
        }

        _segNext.copy(r.pos).addScaledVector(r.vel, delta);

        let jokrHit = false;
        if (r.jokrPhase === 'dive' || r.jokrDiverted) {
          const distToTarget = _segNext.distanceTo(r.jokrLastTarget);
          // Also check closest distance along segment so high dive speed never tunnels past target
          _obbDir.subVectors(_segNext, r.pos);
          const segSq = _obbDir.lengthSq();
          const segT =
            segSq > 1e-6
              ? THREE.MathUtils.clamp(
                  ((tx - r.pos.x) * _obbDir.x +
                    (ty - r.pos.y) * _obbDir.y +
                    (tz - r.pos.z) * _obbDir.z) /
                    segSq,
                  0,
                  1
                )
              : 0;
          _obbClosest.copy(r.pos).addScaledVector(_obbDir, segT);
          const segDist = _obbClosest.distanceTo(r.jokrLastTarget);

          const hitRadius = r.jokrDiverted ? 4.4 : 3.6;
          if (distToTarget < hitRadius || segDist < hitRadius) {
            _obbHitPoint.copy(r.jokrLastTarget);
            jokrHit = true;
          } else {
            const gy = driveableHeightAt(_segNext.x, _segNext.z);
            if (_segNext.y <= gy) {
              _obbHitPoint.set(_segNext.x, gy, _segNext.z);
              jokrHit = true;
            }
          }
        } else {
          const gy = driveableHeightAt(_segNext.x, _segNext.z);
          if (r.age > 0.5 && _segNext.y <= gy) {
            _obbHitPoint.set(_segNext.x, gy, _segNext.z);
            jokrHit = true;
          }
        }

        if (jokrHit || r.age >= r.maxAge) {
          const boomPos = jokrHit ? _obbHitPoint : _segNext;
          const killCb = r.jokrOnDirectKill;
          r.active = false;
          r.isJokr = false;
          r.jokrTargetGetter = undefined;
          r.jokrOnDirectKill = undefined;
          rocketBodyInst.setMatrixAt(i, _zeroMat4);
          rocketConeInst.setMatrixAt(i, _zeroMat4);
          rocketFlameInst.setMatrixAt(i, _zeroMat4);
          rocketsDirty = true;
          if (
            Number.isFinite(boomPos.x) &&
            Number.isFinite(boomPos.y) &&
            Number.isFinite(boomPos.z)
          ) {
            // Massive fiery top-attack explosion! (diverted flare hits detonate harmlessly in mid-air)
            spawnExplosion(boomPos, r.jokrDiverted ? 2.1 : 2.75);
            onExplosion?.(boomPos, r.isRemote || r.jokrDiverted);
            if (!r.jokrDiverted) {
              killCb?.(boomPos);
            }
          }
        } else {
          r.pos.copy(_segNext);
          _dirTmp.copy(r.vel).normalize();
          r.quat.setFromUnitVectors(_zAxis, _dirTmp);
          _scaleTmp.set(1.45, 1.45, 1.55);
          _mat4Tmp.compose(r.pos, r.quat, _scaleTmp);
          rocketBodyInst.setMatrixAt(i, _mat4Tmp);
          rocketConeInst.setMatrixAt(i, _mat4Tmp);
          _scaleTmp.set(
            r.jokrPhase === 'eject' ? 0.5 : 1.9,
            r.jokrPhase === 'eject' ? 0.5 : 1.9,
            r.jokrPhase === 'eject' ? 0.6 : 2.8
          );
          _mat4Tmp.compose(r.pos, r.quat, _scaleTmp);
          rocketFlameInst.setMatrixAt(i, _mat4Tmp);
          rocketsDirty = true;

          // Thick dense white smoke trail during climb and meteor dive
          r.smokeTimer += delta;
          const interval = r.jokrPhase === 'eject' ? 0.05 : 0.018;
          if (r.smokeTimer >= interval) {
            r.smokeTimer = 0;
            const puffCount = r.jokrPhase === 'eject' ? 1 : 2;
            for (let p = 0; p < puffCount; p++) {
              allocSmoke(
                r.pos.x - _dirTmp.x * (0.45 + p * 0.55) + (Math.random() - 0.5) * 0.35,
                r.pos.y - _dirTmp.y * (0.45 + p * 0.55) + (Math.random() - 0.5) * 0.35,
                r.pos.z - _dirTmp.z * (0.45 + p * 0.55) + (Math.random() - 0.5) * 0.35,
                (Math.random() - 0.5) * 0.9,
                0.35 + (Math.random() - 0.5) * 0.4,
                (Math.random() - 0.5) * 0.9,
                r.jokrPhase === 'eject' ? 0.9 : 2.35,
                r.jokrPhase === 'eject' ? 0.75 : 1.45,
                r.jokrPhase === 'eject' ? 2.1 : 4.6,
                0.96,
                0.96,
                0.95,
                -0.08,
                0.28
              );
            }
          }
        }
        continue;
      }

      if (r.isAirGuided) {
        if (!r.jokrDiverted && r.jokrTargetGetter) {
          const liveTarget = r.jokrTargetGetter();
          if (liveTarget) {
            r.jokrLastTarget.copy(liveTarget);
          }
        }

        // Countermeasures: Flares break AIM-9X air lock; Defensive Smoke breaks AGM-65 ground lock
        if (!r.jokrDiverted && r.age > 0.12) {
          if (
            r.airMissileType === 'agm65' &&
            isTargetSmoked(r.jokrTargetKey, r.jokrLastTarget)
          ) {
            r.jokrDiverted = true;
            r.jokrTargetGetter = undefined;
            r.jokrOnDirectKill = undefined;
            r.jokrLastTarget.x += (Math.random() < 0.5 ? -1 : 1) * 28;
            r.jokrLastTarget.z += (Math.random() < 0.5 ? -1 : 1) * 28;
            r.jokrLastTarget.y += 18;
            r.maxAge = Math.min(r.maxAge, r.age + 0.9);
          } else if (r.airMissileType === 'aim9x') {
            let bestFlareIdx = -1;
            let bestFlareDistSq = 85 * 85;
            for (let fi = 0; fi < MAX_FLARES; fi++) {
              const fl = flareDecoys[fi];
              if (!fl.active || fl.age > 3.8) continue;
              if (r.jokrTargetKey && fl.targetKey === r.jokrTargetKey) {
                bestFlareIdx = fi;
                break;
              }
              const dSq = fl.pos.distanceToSquared(r.jokrLastTarget);
              if (dSq < bestFlareDistSq) {
                bestFlareDistSq = dSq;
                bestFlareIdx = fi;
              }
            }
            if (bestFlareIdx >= 0) {
              r.jokrDiverted = true;
              r.jokrDivertFlareIdx = bestFlareIdx;
              r.jokrTargetGetter = undefined;
              r.jokrOnDirectKill = undefined;
              r.jokrLastTarget.copy(flareDecoys[bestFlareIdx].pos);
            }
          }
        } else if (
          r.jokrDiverted &&
          r.jokrDivertFlareIdx >= 0 &&
          flareDecoys[r.jokrDivertFlareIdx].active
        ) {
          r.jokrLastTarget.copy(flareDecoys[r.jokrDivertFlareIdx].pos);
        }

        const tx = r.jokrLastTarget.x;
        const ty = r.jokrLastTarget.y;
        const tz = r.jokrLastTarget.z;
        _dirTmp.set(tx - r.pos.x, ty - r.pos.y, tz - r.pos.z);
        if (_dirTmp.lengthSq() > 1e-6) _dirTmp.normalize();
        const cruiseSpeed = r.airMissileType === 'aim9x' ? 172 : 142;
        _stepVec.copy(_dirTmp).multiplyScalar(cruiseSpeed);
        r.vel.lerp(_stepVec, 1 - Math.exp(-11.5 * delta));
        _segNext.copy(r.pos).addScaledVector(r.vel, delta);

        let airHit = false;
        const distToTarget = _segNext.distanceTo(r.jokrLastTarget);
        _obbDir.subVectors(_segNext, r.pos);
        const segSq = _obbDir.lengthSq();
        const segT =
          segSq > 1e-6
            ? THREE.MathUtils.clamp(
                ((tx - r.pos.x) * _obbDir.x +
                  (ty - r.pos.y) * _obbDir.y +
                  (tz - r.pos.z) * _obbDir.z) /
                  segSq,
                0,
                1
              )
            : 0;
        _obbClosest.copy(r.pos).addScaledVector(_obbDir, segT);
        const segDist = _obbClosest.distanceTo(r.jokrLastTarget);
        const hitRadius = r.airMissileType === 'aim9x' ? 4.4 : 3.6;

        if (distToTarget < hitRadius || segDist < hitRadius) {
          _obbHitPoint.copy(r.jokrLastTarget);
          airHit = true;
        } else {
          const gy = driveableHeightAt(_segNext.x, _segNext.z);
          if (_segNext.y <= gy) {
            _obbHitPoint.set(_segNext.x, gy, _segNext.z);
            airHit = true;
          }
        }

        if (airHit || r.age >= r.maxAge) {
          const boomPos = airHit ? _obbHitPoint : _segNext;
          const killCb = r.jokrOnDirectKill;
          r.active = false;
          r.isAirGuided = false;
          r.jokrTargetGetter = undefined;
          r.jokrOnDirectKill = undefined;
          rocketBodyInst.setMatrixAt(i, _zeroMat4);
          rocketConeInst.setMatrixAt(i, _zeroMat4);
          rocketFlameInst.setMatrixAt(i, _zeroMat4);
          rocketsDirty = true;
          if (
            Number.isFinite(boomPos.x) &&
            Number.isFinite(boomPos.y) &&
            Number.isFinite(boomPos.z)
          ) {
            spawnExplosion(boomPos, r.jokrDiverted ? 2.0 : 2.5);
            onExplosion?.(boomPos, r.isRemote || r.jokrDiverted);
            if (!r.jokrDiverted) {
              killCb?.(boomPos);
            }
          }
        } else {
          r.pos.copy(_segNext);
          _dirTmp.copy(r.vel).normalize();
          r.quat.setFromUnitVectors(_zAxis, _dirTmp);
          _scaleTmp.set(1.25, 1.25, 1.45);
          _mat4Tmp.compose(r.pos, r.quat, _scaleTmp);
          rocketBodyInst.setMatrixAt(i, _mat4Tmp);
          rocketConeInst.setMatrixAt(i, _mat4Tmp);
          _scaleTmp.set(1.55, 1.55, 2.35);
          _mat4Tmp.compose(r.pos, r.quat, _scaleTmp);
          rocketFlameInst.setMatrixAt(i, _mat4Tmp);
          rocketsDirty = true;

          r.smokeTimer += delta;
          if (r.smokeTimer >= 0.016) {
            r.smokeTimer = 0;
            allocSmoke(
              r.pos.x - _dirTmp.x * 0.45 + (Math.random() - 0.5) * 0.25,
              r.pos.y - _dirTmp.y * 0.45 + (Math.random() - 0.5) * 0.25,
              r.pos.z - _dirTmp.z * 0.45 + (Math.random() - 0.5) * 0.25,
              (Math.random() - 0.5) * 0.7,
              0.25 + (Math.random() - 0.5) * 0.3,
              (Math.random() - 0.5) * 0.7,
              1.95,
              1.1,
              3.4,
              0.96,
              0.96,
              0.95,
              -0.05,
              0.25
            );
          }
        }
        continue;
      }

      r.vel.y -= 2.4 * delta;
      _segNext.copy(r.pos).addScaledVector(r.vel, delta);

      let hitFound = false;
      if (trainingTargets && trainingTargets.isActive()) {
        const tHit = trainingTargets.checkBulletHit(r.pos, _segNext);
        if (tHit) {
          _obbHitPoint.copy(tHit.result.hitPoint);
          hitFound = true;
          onTargetHit?.(tHit.result.xp * 2, true);
        }
      }

      if (!hitFound) {
        let bestT = 2;
        const candidateBoxes = spatialGrid
          ? spatialGrid.queryBulletBoxes(
              (r.pos.x + _segNext.x) * 0.5,
              (r.pos.z + _segNext.z) * 0.5,
              BUILDING_COLLISION_RADIUS_M
            )
          : bulletBoxes;
        for (let b = 0; b < candidateBoxes.length; b++) {
          const box = candidateBoxes[b];
          if (box === r.ignoreBox) continue;
          const maxReach =
            BUILDING_COLLISION_RADIUS_M +
            box.halfExtents.x +
            box.halfExtents.y +
            box.halfExtents.z;
          const dx = box.center.x - r.pos.x;
          const dy = box.center.y - r.pos.y;
          const dz = box.center.z - r.pos.z;
          if (dx * dx + dy * dy + dz * dz > maxReach * maxReach) continue;
          const tHit = intersectSegmentOBB(r.pos, _segNext, box);
          if (tHit !== null && tHit < bestT) bestT = tHit;
        }
        for (let b = 0; b < extraBoxes.length; b++) {
          const box = extraBoxes[b];
          if (box === r.ignoreBox) continue;
          const tHit = intersectSegmentOBB(r.pos, _segNext, box);
          if (tHit !== null && tHit < bestT) bestT = tHit;
        }
        if (bestT <= 1) {
          _obbHitPoint.lerpVectors(r.pos, _segNext, bestT);
          hitFound = true;
        }
      }

      if (!hitFound) {
        const gy = driveableHeightAt(_segNext.x, _segNext.z);
        if (_segNext.y <= gy) {
          _obbHitPoint.set(_segNext.x, gy, _segNext.z);
          hitFound = true;
        }
      }

      if (hitFound || r.age >= r.maxAge) {
        const boomPos = hitFound ? _obbHitPoint : _segNext;
        const acWeapon = r.ac130Weapon;
        r.active = false;
        r.ac130Weapon = undefined;
        r.ac130Whistled = false;
        rocketBodyInst.setMatrixAt(i, _zeroMat4);
        rocketConeInst.setMatrixAt(i, _zeroMat4);
        rocketFlameInst.setMatrixAt(i, _zeroMat4);
        rocketsDirty = true;
        if (
          Number.isFinite(boomPos.x) &&
          Number.isFinite(boomPos.y) &&
          Number.isFinite(boomPos.z)
        ) {
          const blastScale =
            acWeapon === '25mm'
              ? 0.72
              : acWeapon === '40mm'
                ? 1.95
                : acWeapon === '105mm'
                  ? 4.25
                  : 1;
          spawnExplosion(boomPos, blastScale);
          onExplosion?.(boomPos, r.isRemote, acWeapon);
        }
      } else {
        r.pos.copy(_segNext);
        _dirTmp.copy(r.vel).normalize();
        r.quat.setFromUnitVectors(_zAxis, _dirTmp);

        if (
          !r.ac130Whistled &&
          r.ac130Weapon &&
          r.ac130Weapon !== '25mm' &&
          listenerHeadPos &&
          onAc130ShellWhistle &&
          r.pos.y < 68
        ) {
          const dListener = r.pos.distanceTo(listenerHeadPos);
          if (dListener < 56 && dListener > 6) {
            r.ac130Whistled = true;
            onAc130ShellWhistle(dListener, r.ac130Weapon);
          }
        }

        if (r.ac130Weapon === '25mm') {
          // Glowing high-velocity 25mm tracer streak (hide rocket shell, stretch bright tracer)
          rocketBodyInst.setMatrixAt(i, _zeroMat4);
          rocketConeInst.setMatrixAt(i, _zeroMat4);
          _scaleTmp.set(0.55, 0.55, 5.8);
          _mat4Tmp.compose(r.pos, r.quat, _scaleTmp);
          rocketFlameInst.setMatrixAt(i, _mat4Tmp);
        } else if (r.ac130Weapon === '40mm') {
          // 40mm Bofors glowing tracer round
          _scaleTmp.set(0.52, 0.52, 1.3);
          _mat4Tmp.compose(r.pos, r.quat, _scaleTmp);
          rocketBodyInst.setMatrixAt(i, _mat4Tmp);
          rocketConeInst.setMatrixAt(i, _mat4Tmp);
          _scaleTmp.set(0.95, 0.95, 4.6);
          _mat4Tmp.compose(r.pos, r.quat, _scaleTmp);
          rocketFlameInst.setMatrixAt(i, _mat4Tmp);
        } else if (r.ac130Weapon === '105mm') {
          _scaleTmp.set(1.55, 1.55, 2.1);
          _mat4Tmp.compose(r.pos, r.quat, _scaleTmp);
          rocketBodyInst.setMatrixAt(i, _mat4Tmp);
          rocketConeInst.setMatrixAt(i, _mat4Tmp);
          _scaleTmp.set(1.65, 1.65, 3.6);
          _mat4Tmp.compose(r.pos, r.quat, _scaleTmp);
          rocketFlameInst.setMatrixAt(i, _mat4Tmp);
        } else if (r.isTankShell) {
          // 120mm APFSDS / HEAT blazing tracer round
          _scaleTmp.set(0.42, 0.42, 2.1);
          _mat4Tmp.compose(r.pos, r.quat, _scaleTmp);
          rocketBodyInst.setMatrixAt(i, _mat4Tmp);
          rocketConeInst.setMatrixAt(i, _mat4Tmp);
          _scaleTmp.set(0.76, 0.76, 5.4);
          _mat4Tmp.compose(r.pos, r.quat, _scaleTmp);
          rocketFlameInst.setMatrixAt(i, _mat4Tmp);
        } else {
          _scaleTmp.set(1, 1, 1.4);
          _mat4Tmp.compose(r.pos, r.quat, _scaleTmp);
          rocketBodyInst.setMatrixAt(i, _mat4Tmp);
          rocketConeInst.setMatrixAt(i, _mat4Tmp);
          rocketFlameInst.setMatrixAt(i, _mat4Tmp);
        }
        rocketsDirty = true;

        r.smokeTimer += delta;
        if (r.smokeTimer > (r.ac130Weapon === '25mm' ? 0.065 : 0.032)) {
          r.smokeTimer = 0;
          allocSmoke(
            r.pos.x,
            r.pos.y,
            r.pos.z,
            -_dirTmp.x * 1.2 + (Math.random() - 0.5) * 0.4,
            -_dirTmp.y * 1.2 + 0.35,
            -_dirTmp.z * 1.2 + (Math.random() - 0.5) * 0.4,
            r.ac130Weapon === '25mm' ? 0.32 : 0.62,
            r.ac130Weapon === '25mm' ? 0.24 : 0.48,
            r.ac130Weapon === '25mm' ? 0.9 : 1.75,
            0.86,
            0.82,
            0.76,
            0,
            0.45
          );
        }
      }
    }
    if (rocketsDirty) {
      rocketBodyInst.instanceMatrix.needsUpdate = true;
      rocketConeInst.instanceMatrix.needsUpdate = true;
      rocketFlameInst.instanceMatrix.needsUpdate = true;
      rocketsDirty = false;
    }

    // 4. Update Pooled 3D Spherical Blast Shockwaves
    let activeShockwaves = 0;
    for (let i = 0; i < MAX_SHOCKWAVES; i++) {
      const sw = shockwaves[i];
      if (!sw.active) continue;
      sw.age += delta;
      const sample = sampleShockwaveFrame(
        sw.age,
        sw.maxAge,
        sw.startRadius,
        sw.maxRadius,
        sw.strength
      );
      if (!sample.active) {
        sw.active = false;
        shockwaveInst.setMatrixAt(i, _zeroMat4);
        shockwaveProgressArr[i] = 1;
        shockwaveStrengthArr[i] = 0;
        shockwavesDirty = true;
        continue;
      }
      activeShockwaves++;
      _quatTmp.identity();
      _scaleTmp.set(sample.radius, sample.radius, sample.radius);
      _mat4Tmp.compose(sw.pos, _quatTmp, _scaleTmp);
      shockwaveInst.setMatrixAt(i, _mat4Tmp);
      shockwaveProgressArr[i] = sample.progress;
      shockwaveStrengthArr[i] = sample.strength;
      shockwavesDirty = true;
    }
    if (shockwavesDirty) {
      shockwaveInst.instanceMatrix.needsUpdate = true;
      shockwaveProgressAttr.needsUpdate = true;
      shockwaveStrengthAttr.needsUpdate = true;
      shockwaveSeedAttr.needsUpdate = true;
      shockwaveInst.visible = activeShockwaves > 0;
      shockwavesDirty = false;
    }

    // 5. Update Pooled Flash / Sparks / Fireball Embers
    for (let i = 0; i < MAX_SPARKS; i++) {
      const s = sparks[i];
      if (!s.active) continue;
      s.age += delta;
      if (s.age >= s.maxAge) {
        s.active = false;
        sparkInst.setMatrixAt(i, _zeroMat4);
        sparksDirty = true;
        continue;
      }
      s.vel.multiplyScalar(s.drag);
      s.vel.y -= s.gravity * delta;
      s.pos.addScaledVector(s.vel, delta);

      const t = s.age / s.maxAge;
      const sc = THREE.MathUtils.lerp(s.baseScale, s.maxScale, t);
      _quatTmp.identity();
      _scaleTmp.set(sc, sc, sc);
      _mat4Tmp.compose(s.pos, _quatTmp, _scaleTmp);
      sparkInst.setMatrixAt(i, _mat4Tmp);

      const fade = Math.max(0, 1 - t);
      _colorTmp.setRGB(s.r * fade, s.g * fade, s.b * fade);
      sparkInst.setColorAt(i, _colorTmp);
      sparksDirty = true;
    }
    if (sparksDirty) {
      sparkInst.instanceMatrix.needsUpdate = true;
      if (sparkInst.instanceColor) sparkInst.instanceColor.needsUpdate = true;
      sparksDirty = false;
    }

    // 6. Update Pooled Smoke & Dust Puffs
    for (let i = 0; i < MAX_SMOKES; i++) {
      const sm = smokes[i];
      if (!sm.active) continue;
      sm.age += delta;
      if (sm.age >= sm.maxAge) {
        sm.active = false;
        smokeInst.setMatrixAt(i, _zeroMat4);
        smokesDirty = true;
        continue;
      }

      sm.vel.x += windStrength * sm.windScale * delta;
      sm.vel.z += windStrength * sm.windScale * 0.45 * delta;
      sm.vel.y -= sm.gravity * delta;
      sm.vel.multiplyScalar(0.97);
      sm.pos.addScaledVector(sm.vel, delta);

      const t = sm.age / sm.maxAge;
      // Grow softly then pinch smoothly to zero at end of life
      const growScale = THREE.MathUtils.lerp(sm.startScale, sm.endScale, Math.min(1, t * 1.4));
      const vanish = t > 0.65 ? Math.max(0, 1 - (t - 0.65) / 0.35) : 1;
      const sc = growScale * vanish;
      _posTmp.copy(sm.pos);
      _quatTmp.identity();
      _scaleTmp.set(sc, sc * 0.88, sc);
      _mat4Tmp.compose(_posTmp, _quatTmp, _scaleTmp);
      smokeInst.setMatrixAt(i, _mat4Tmp);

      _colorTmp.setRGB(sm.r, sm.g, sm.b);
      smokeInst.setColorAt(i, _colorTmp);
      smokesDirty = true;
    }
    // 7. Update F-16 Decoy Flares (Fiery glow + thick smoke trail)
    for (let i = 0; i < MAX_FLARES; i++) {
      const fl = flareDecoys[i];
      if (!fl.active) continue;
      fl.age += delta;
      if (fl.age >= fl.maxAge) {
        fl.active = false;
        continue;
      }
      fl.vel.multiplyScalar(Math.pow(0.55, delta));
      fl.vel.y -= 7.8 * delta;
      fl.pos.addScaledVector(fl.vel, delta);
      const gy = driveableHeightAt(fl.pos.x, fl.pos.z) + 0.2;
      if (fl.pos.y < gy) {
        fl.pos.y = gy;
        fl.vel.y = Math.abs(fl.vel.y) * 0.25;
        fl.vel.x *= 0.6;
        fl.vel.z *= 0.6;
      }

      fl.sparkTimer += delta;
      if (fl.sparkTimer >= 0.028) {
        fl.sparkTimer = 0;
        allocSpark(
          fl.pos.x,
          fl.pos.y,
          fl.pos.z,
          (Math.random() - 0.5) * 2.2,
          (Math.random() - 0.5) * 2.2,
          (Math.random() - 0.5) * 2.2,
          0.14,
          3.4,
          1.2,
          1.0,
          0.9,
          0.55,
          0,
          0.95
        );
      }

      fl.smokeTimer += delta;
      if (fl.smokeTimer >= 0.045) {
        fl.smokeTimer = 0;
        allocSmoke(
          fl.pos.x,
          fl.pos.y,
          fl.pos.z,
          (Math.random() - 0.5) * 1.1,
          0.6 + Math.random() * 0.5,
          (Math.random() - 0.5) * 1.1,
          1.8,
          0.75,
          2.6,
          0.96,
          0.96,
          0.94,
          -0.05,
          0.35
        );
      }
    }

    // 8. Update Ground Vehicle Defensive Smoke Clouds
    for (let i = 0; i < MAX_SMOKE_CLOUDS; i++) {
      const sc = defensiveSmokeClouds[i];
      if (!sc.active) continue;
      sc.age += delta;
      if (sc.age >= sc.maxAge) {
        sc.active = false;
        continue;
      }
      sc.puffTimer += delta;
      if (sc.puffTimer >= 0.14 && sc.age < sc.maxAge - 1.2) {
        sc.puffTimer = 0;
        for (let k = 0; k < 2; k++) {
          const ang = Math.random() * Math.PI * 2;
          const dist = 1.2 + Math.random() * 4.5;
          allocSmoke(
            sc.pos.x + Math.cos(ang) * dist,
            sc.pos.y + 0.7 + Math.random() * 1.6,
            sc.pos.z + Math.sin(ang) * dist,
            Math.cos(ang) * 1.1,
            0.9 + Math.random() * 0.9,
            Math.sin(ang) * 1.1,
            2.6,
            2.4,
            6.2,
            0.91,
            0.92,
            0.93,
            -0.06,
            0.4
          );
        }
      }
    }

    if (smokesDirty) {
      smokeInst.instanceMatrix.needsUpdate = true;
      if (smokeInst.instanceColor) smokeInst.instanceColor.needsUpdate = true;
      smokesDirty = false;
    }
  };

  const dispose = () => {
    bulletHeadGeo.dispose();
    bulletHeadMat.dispose();
    tracerTailGeo.dispose();
    tracerTailMat.dispose();
    rearEmberGeo.dispose();
    rearEmberMat.dispose();
    trailFadeTex.dispose();
    casingGeo.dispose();
    casingMat.dispose();
    sparkGeo.dispose();
    sparkMat.dispose();
    bulletHoleGeo.dispose();
    bulletHoleMat.dispose();
    if (bulletHoleTex) bulletHoleTex.dispose();
    smokeGeo.dispose();
    smokeMat.dispose();
    rocketBodyGeo.dispose();
    rocketConeGeo.dispose();
    rocketFlameGeo.dispose();
    rocketBodyMat.dispose();
    rocketConeMat.dispose();
    rocketFlameMat.dispose();
    shockwaveGeo.dispose();
    shockwaveMat.dispose();
  };

  return {
    root,
    spawnBullet,
    spawnAircraftMgBullet,
    spawnRocket,
    spawnAc130Round,
    spawnJokrMissile,
    spawnAirGuidedMissile,
    spawnFlareSalvo,
    spawnDefensiveSmoke,
    isTargetSmoked,
    hasIncomingMissileNear,
    spawnExplosion,
    spawnVehicleDamageFX,
    spawnBarrelSmoke,
    update,
    dispose,
  };
}
