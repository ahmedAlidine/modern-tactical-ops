import * as THREE from 'three';
import { SolidBox3D } from './campAssets';
import { groundHeightAt } from './terrain';

export interface TargetHitResult {
  xp: number;
  isBullseye: boolean;
  hitPoint: THREE.Vector3;
}

export interface TrainingTargetSystem {
  root: THREE.Group;
  plateMeshes: THREE.Mesh[];
  setActive: (active: boolean) => void;
  isActive: () => boolean;
  update: (delta: number, elapsed: number) => void;
  checkBulletHit: (
    p0: THREE.Vector3,
    p1: THREE.Vector3
  ) => { t: number; result: TargetHitResult } | null;
  dispose: () => void;
}

interface TargetInstance {
  anchor: THREE.Group;
  hingeGroup: THREE.Group;
  plateMesh: THREE.Mesh;
  plateMat: THREE.MeshLambertMaterial;
  baseX: number;
  baseZ: number;
  rotY: number;
  isMoving: boolean;
  moveAmp: number;
  moveSpeed: number;
  movePhase: number;
  hitKick: number;
  flashTimer: number;
  box: SolidBox3D;
}

const _p0Local = new THREE.Vector3();
const _p1Local = new THREE.Vector3();
const _dirLocal = new THREE.Vector3();
const _closest = new THREE.Vector3();
const _hitPointTmp = new THREE.Vector3();
const _localHitTmp = new THREE.Vector3();

function intersectSegmentBox(
  p0: THREE.Vector3,
  p1: THREE.Vector3,
  box: SolidBox3D
): number | null {
  _dirLocal.subVectors(p1, p0);
  const segLenSq = _dirLocal.lengthSq();
  if (segLenSq > 1e-8) {
    const s = THREE.MathUtils.clamp(
      ((box.center.x - p0.x) * _dirLocal.x +
        (box.center.y - p0.y) * _dirLocal.y +
        (box.center.z - p0.z) * _dirLocal.z) /
        segLenSq,
      0,
      1
    );
    _closest.copy(p0).addScaledVector(_dirLocal, s);
  } else {
    _closest.copy(p0);
  }
  if (_closest.distanceToSquared(box.center) > box.radiusSq) return null;

  _p0Local.subVectors(p0, box.center).applyQuaternion(box.invQuat);
  _p1Local.subVectors(p1, box.center).applyQuaternion(box.invQuat);
  _dirLocal.subVectors(_p1Local, _p0Local);

  let tmin = 0;
  let tmax = 1;
  const axes: Array<[number, number, number]> = [
    [_p0Local.x, _dirLocal.x, box.halfExtents.x],
    [_p0Local.y, _dirLocal.y, box.halfExtents.y],
    [_p0Local.z, _dirLocal.z, box.halfExtents.z],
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

function createTargetFaceTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  // Cream tactical cardboard / steel target backing
  ctx.fillStyle = '#d9ccb2';
  ctx.fillRect(0, 0, size, size);

  // Outer olive tactical border
  ctx.strokeStyle = '#3f4733';
  ctx.lineWidth = 14;
  ctx.strokeRect(7, 7, size - 14, size - 14);

  const cx = size / 2;
  const cy = size / 2;
  const rings: Array<[number, string]> = [
    [94, '#242723'],
    [70, '#e8dcc2'],
    [46, '#9c2b23'],
    [22, '#f5c242'],
  ];
  for (const [r, color] of rings) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
  }

  // Subtle stencil crosshairs
  ctx.strokeStyle = 'rgba(20, 20, 18, 0.32)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cx - 104, cy);
  ctx.lineTo(cx + 104, cy);
  ctx.moveTo(cx, cy - 104);
  ctx.lineTo(cx, cy + 104);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createTrainingTargetSystem(): TrainingTargetSystem {
  const root = new THREE.Group();
  root.visible = false;
  let active = false;

  const faceTex = createTargetFaceTexture();
  const woodGeo = new THREE.BoxGeometry(0.11, 1.5, 0.11);
  const baseGeo = new THREE.BoxGeometry(0.85, 0.08, 0.65);
  const railGeo = new THREE.BoxGeometry(1, 0.07, 0.14);
  const plateGeo = new THREE.BoxGeometry(0.92, 1.15, 0.07);
  const headGeo = new THREE.BoxGeometry(0.32, 0.32, 0.07);

  const woodMat = new THREE.MeshLambertMaterial({
    color: 0x6b4e31,
  });
  const railMat = new THREE.MeshLambertMaterial({
    color: 0x2c3035,
  });

  const configs: Array<{
    x: number;
    z: number;
    rotY: number;
    isMoving: boolean;
    moveAmp: number;
    moveSpeed: number;
    movePhase: number;
  }> = [
    // Static targets along the open Southern Base central firing lane
    { x: 6.5, z: 414, rotY: 0.04, isMoving: false, moveAmp: 0, moveSpeed: 0, movePhase: 0 },
    { x: 0.5, z: 406, rotY: -0.06, isMoving: false, moveAmp: 0, moveSpeed: 0, movePhase: 0 },
    { x: 10.0, z: 396, rotY: 0.05, isMoving: false, moveAmp: 0, moveSpeed: 0, movePhase: 0 },
    { x: -3.5, z: 418, rotY: -0.18, isMoving: false, moveAmp: 0, moveSpeed: 0, movePhase: 0 },
    // Moving steel rail track targets
    { x: 5.5, z: 400, rotY: 0, isMoving: true, moveAmp: 3.1, moveSpeed: 1.55, movePhase: 0.4 },
    { x: 2.5, z: 386, rotY: -0.14, isMoving: true, moveAmp: 3.6, moveSpeed: 1.85, movePhase: 2.1 },
    { x: 7.0, z: 372, rotY: -0.08, isMoving: true, moveAmp: 2.8, moveSpeed: 2.15, movePhase: 4.0 },
  ];

  const targets: TargetInstance[] = [];
  const plateMaterials: THREE.MeshLambertMaterial[] = [];
  const plateMeshes: THREE.Mesh[] = [];

  for (const cfg of configs) {
    const gy = groundHeightAt(cfg.x, cfg.z);

    if (cfg.isMoving) {
      const rail = new THREE.Mesh(railGeo, railMat);
      rail.scale.x = cfg.moveAmp * 2 + 1.1;
      rail.position.set(cfg.x, gy + 0.04, cfg.z);
      rail.rotation.y = cfg.rotY;
      rail.castShadow = false;
      rail.receiveShadow = false;
      root.add(rail);
    }

    const anchor = new THREE.Group();
    anchor.position.set(cfg.x, gy, cfg.z);
    anchor.rotation.y = cfg.rotY;
    root.add(anchor);

    const base = new THREE.Mesh(baseGeo, railMat);
    base.position.y = 0.04;
    base.castShadow = false;
    base.receiveShadow = false;
    anchor.add(base);

    const hingeGroup = new THREE.Group();
    hingeGroup.position.set(0, 0.08, 0);
    anchor.add(hingeGroup);

    const post = new THREE.Mesh(woodGeo, woodMat);
    post.position.y = 0.72;
    post.castShadow = false;
    hingeGroup.add(post);

    const plateMat = new THREE.MeshLambertMaterial({
      map: faceTex,
      emissive: new THREE.Color(0x000000),
      emissiveIntensity: 0,
    });
    plateMaterials.push(plateMat);

    const plateMesh = new THREE.Mesh(plateGeo, plateMat);
    plateMesh.position.y = 1.38;
    plateMesh.castShadow = false;
    plateMesh.receiveShadow = false;
    hingeGroup.add(plateMesh);
    plateMeshes.push(plateMesh);

    const headMesh = new THREE.Mesh(headGeo, railMat);
    headMesh.position.y = 2.08;
    headMesh.castShadow = false;
    hingeGroup.add(headMesh);

    const quat = new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(0, 1, 0),
      cfg.rotY
    );
    const invQuat = quat.clone().invert();
    const halfExtents = new THREE.Vector3(0.48, 0.75, 0.09);

    targets.push({
      anchor,
      hingeGroup,
      plateMesh,
      plateMat,
      baseX: cfg.x,
      baseZ: cfg.z,
      rotY: cfg.rotY,
      isMoving: cfg.isMoving,
      moveAmp: cfg.moveAmp,
      moveSpeed: cfg.moveSpeed,
      movePhase: cfg.movePhase,
      hitKick: 0,
      flashTimer: 0,
      box: {
        center: new THREE.Vector3(cfg.x, gy + 1.45, cfg.z),
        halfExtents,
        invQuat,
        radiusSq: halfExtents.lengthSq() + 0.05,
        isMetal: true,
      },
    });
  }

  const setActive = (on: boolean) => {
    active = on;
    root.visible = on;
  };

  const isActive = () => active;

  const update = (delta: number, elapsed: number) => {
    if (!active) return;

    for (let i = 0; i < targets.length; i++) {
      const t = targets[i];
      if (t.isMoving) {
        const offset = Math.sin(elapsed * t.moveSpeed + t.movePhase) * t.moveAmp;
        const cosR = Math.cos(t.rotY);
        const sinR = Math.sin(t.rotY);
        const wx = t.baseX + offset * cosR;
        const wz = t.baseZ - offset * sinR;
        const gy = groundHeightAt(wx, wz);
        t.anchor.position.set(wx, gy, wz);
        t.box.center.set(wx, gy + 1.45, wz);
      }

      if (t.hitKick > 0.001) {
        t.hitKick = THREE.MathUtils.damp(t.hitKick, 0, 12, delta);
      } else {
        t.hitKick = 0;
      }
      t.hingeGroup.rotation.x = -t.hitKick * 0.58;

      if (t.flashTimer > 0) {
        t.flashTimer = Math.max(0, t.flashTimer - delta);
        t.plateMat.emissive.setHex(0xffb838);
        t.plateMat.emissiveIntensity = (t.flashTimer / 0.16) * 0.85;
      } else if (t.plateMat.emissiveIntensity > 0) {
        t.plateMat.emissiveIntensity = 0;
      }
    }
  };

  const checkBulletHit = (
    p0: THREE.Vector3,
    p1: THREE.Vector3
  ): { t: number; result: TargetHitResult } | null => {
    if (!active) return null;

    let bestT = 2;
    let hitTarget: TargetInstance | null = null;

    for (let i = 0; i < targets.length; i++) {
      const target = targets[i];
      const tHit = intersectSegmentBox(p0, p1, target.box);
      if (tHit !== null && tHit < bestT) {
        bestT = tHit;
        hitTarget = target;
      }
    }

    if (!hitTarget) return null;

    _hitPointTmp.lerpVectors(p0, p1, bestT);
    _localHitTmp
      .copy(_hitPointTmp)
      .sub(hitTarget.box.center)
      .applyQuaternion(hitTarget.box.invQuat);
    const radialDist = Math.hypot(_localHitTmp.x, _localHitTmp.y + 0.05);
    const isBullseye = radialDist <= 0.22;

    hitTarget.hitKick = 1.0;
    hitTarget.flashTimer = 0.16;

    return {
      t: bestT,
      result: {
        xp: isBullseye ? 50 : 25,
        isBullseye,
        hitPoint: _hitPointTmp,
      },
    };
  };

  const dispose = () => {
    woodGeo.dispose();
    baseGeo.dispose();
    railGeo.dispose();
    plateGeo.dispose();
    headGeo.dispose();
    woodMat.dispose();
    railMat.dispose();
    plateMaterials.forEach((m) => m.dispose());
    faceTex.dispose();
  };

  return {
    root,
    plateMeshes,
    setActive,
    isActive,
    update,
    checkBulletHit,
    dispose,
  };
}
