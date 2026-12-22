import * as THREE from 'three';
import { DebrisVehicleKind } from '../types/controls';
import { groundHeightAt } from './terrain';

export interface DebrisPhysicsSystem {
  root: THREE.Group;
  spawnVehicleDebris: (
    origin: THREE.Vector3,
    kind: DebrisVehicleKind,
    yaw?: number
  ) => void;
  update: (delta: number) => void;
  clearAll: () => void;
  dispose: () => void;
}

type DebrisMeshKind = 'tire' | 'plate' | 'wing' | 'prop';

interface DebrisSlot {
  active: boolean;
  meshKind: DebrisMeshKind;
  localIdx: number;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  rot: THREE.Euler;
  angVel: THREE.Vector3;
  scale: THREE.Vector3;
  age: number;
  maxAge: number;
  radius: number;
  r: number;
  g: number;
  b: number;
}

const SLOTS_PER_KIND = 20; // 80 pooled 3D debris pieces across 4 InstancedMeshes (4 draw calls)
const GRAVITY = 16.5;

const _quatTmp = new THREE.Quaternion();
const _scaleTmp = new THREE.Vector3();
const _mat4Tmp = new THREE.Matrix4();
const _colorTmp = new THREE.Color();
const _zeroMat4 = new THREE.Matrix4().makeScale(0, 0, 0);

export function createDebrisPhysicsSystem(): DebrisPhysicsSystem {
  const root = new THREE.Group();

  // 1. Pooled Rubber Tires + Steel Hub Ring
  const tireGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.24, 14);
  tireGeo.rotateZ(Math.PI / 2);
  const tireMat = new THREE.MeshLambertMaterial({
    color: 0xffffff,
  });

  // 2. Pooled Charred Sheet-Metal Armor Plates
  const plateGeo = new THREE.BoxGeometry(0.95, 0.08, 0.72);
  const plateMat = new THREE.MeshLambertMaterial({
    color: 0xffffff,
  });

  // 3. Pooled Tapered Aircraft Wings / Tail Fins
  const wingGeo = new THREE.BoxGeometry(1.75, 0.11, 0.78);
  const wingMat = new THREE.MeshLambertMaterial({
    color: 0xffffff,
  });

  // 4. Pooled Propeller Blades & Twisted Axle Shafts
  const propGeo = new THREE.BoxGeometry(0.14, 1.32, 0.06);
  const propMat = new THREE.MeshLambertMaterial({
    color: 0xffffff,
  });

  const makeInst = (geo: THREE.BufferGeometry, mat: THREE.Material) => {
    const inst = new THREE.InstancedMesh(geo, mat, SLOTS_PER_KIND);
    inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    inst.castShadow = false;
    inst.receiveShadow = false;
    inst.frustumCulled = false;
    _colorTmp.setRGB(0.25, 0.25, 0.25);
    for (let i = 0; i < SLOTS_PER_KIND; i++) {
      inst.setMatrixAt(i, _zeroMat4);
      inst.setColorAt(i, _colorTmp);
    }
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    root.add(inst);
    return inst;
  };

  const instByKind: Record<DebrisMeshKind, THREE.InstancedMesh> = {
    tire: makeInst(tireGeo, tireMat),
    plate: makeInst(plateGeo, plateMat),
    wing: makeInst(wingGeo, wingMat),
    prop: makeInst(propGeo, propMat),
  };

  const slotsByKind: Record<DebrisMeshKind, DebrisSlot[]> = {
    tire: [],
    plate: [],
    wing: [],
    prop: [],
  };
  const cursorByKind: Record<DebrisMeshKind, number> = {
    tire: 0,
    plate: 0,
    wing: 0,
    prop: 0,
  };
  const dirtyByKind: Record<DebrisMeshKind, boolean> = {
    tire: false,
    plate: false,
    wing: false,
    prop: false,
  };

  for (const kind of ['tire', 'plate', 'wing', 'prop'] as DebrisMeshKind[]) {
    for (let i = 0; i < SLOTS_PER_KIND; i++) {
      slotsByKind[kind].push({
        active: false,
        meshKind: kind,
        localIdx: i,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        rot: new THREE.Euler(),
        angVel: new THREE.Vector3(),
        scale: new THREE.Vector3(1, 1, 1),
        age: 0,
        maxAge: 9.8,
        radius: 0.3,
        r: 0.2,
        g: 0.2,
        b: 0.2,
      });
    }
  }

  const spawnPiece = (
    meshKind: DebrisMeshKind,
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    sx: number,
    sy: number,
    sz: number,
    radius: number,
    r: number,
    g: number,
    b: number
  ) => {
    const pool = slotsByKind[meshKind];
    let idx = cursorByKind[meshKind];
    for (let k = 0; k < SLOTS_PER_KIND; k++) {
      const candidate = (cursorByKind[meshKind] + k) % SLOTS_PER_KIND;
      if (!pool[candidate].active) {
        idx = candidate;
        break;
      }
    }
    cursorByKind[meshKind] = (idx + 1) % SLOTS_PER_KIND;
    const slot = pool[idx];
    slot.active = true;
    slot.pos.set(x, y, z);
    slot.vel.set(vx, vy, vz);
    slot.rot.set(
      Math.random() * Math.PI * 2,
      Math.random() * Math.PI * 2,
      Math.random() * Math.PI * 2
    );
    slot.angVel.set(
      (Math.random() - 0.5) * 14,
      (Math.random() - 0.5) * 14,
      (Math.random() - 0.5) * 14
    );
    slot.scale.set(sx, sy, sz);
    slot.age = 0;
    slot.maxAge = 9.4 + Math.random() * 0.5;
    slot.radius = radius;
    slot.r = r;
    slot.g = g;
    slot.b = b;
    dirtyByKind[meshKind] = true;
  };

  const spawnVehicleDebris = (
    origin: THREE.Vector3,
    kind: DebrisVehicleKind,
    yaw = 0
  ) => {
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);

    if (kind === 'aircraft') {
      // 2 Torn Olive-Camo Wings
      for (const side of [-1, 1]) {
        const wx = origin.x + cosY * (side * 1.4);
        const wz = origin.z - sinY * (side * 1.4);
        spawnPiece(
          'wing',
          wx,
          origin.y + 0.7,
          wz,
          cosY * side * (6.5 + Math.random() * 4.5) + (Math.random() - 0.5) * 3,
          10.5 + Math.random() * 5.5,
          -sinY * side * (6.5 + Math.random() * 4.5) + (Math.random() - 0.5) * 3,
          1.15,
          1.0,
          1.1,
          0.32,
          0.27,
          0.3,
          0.22
        );
      }
      // 3 Propeller Blades / Engine Nose Shards
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2 + Math.random() * 0.6;
        const spd = 6 + Math.random() * 7;
        spawnPiece(
          'prop',
          origin.x - sinY * 1.6,
          origin.y + 0.9,
          origin.z - cosY * 1.6,
          Math.cos(a) * spd,
          11 + Math.random() * 6,
          Math.sin(a) * spd,
          1.0,
          1.05,
          1.0,
          0.22,
          0.18,
          0.17,
          0.15
        );
      }
      // 2 Landing Gear Tires
      for (const side of [-1, 1]) {
        spawnPiece(
          'tire',
          origin.x + cosY * (side * 1.1),
          origin.y + 0.4,
          origin.z - sinY * (side * 1.1),
          (Math.random() - 0.5) * 11,
          9 + Math.random() * 5,
          (Math.random() - 0.5) * 11,
          0.82,
          0.82,
          0.82,
          0.32,
          0.11,
          0.11,
          0.11
        );
      }
      // 6 Charred Fuselage Plates
      for (let i = 0; i < 6; i++) {
        const a = Math.random() * Math.PI * 2;
        const spd = 5 + Math.random() * 9.5;
        const charTone = 0.14 + Math.random() * 0.18;
        spawnPiece(
          'plate',
          origin.x + (Math.random() - 0.5) * 1.5,
          origin.y + 0.8 + Math.random() * 0.6,
          origin.z + (Math.random() - 0.5) * 1.5,
          Math.cos(a) * spd,
          9 + Math.random() * 8.5,
          Math.sin(a) * spd,
          0.7 + Math.random() * 0.55,
          1.0,
          0.7 + Math.random() * 0.6,
          0.2,
          charTone * 1.15,
          charTone,
          charTone * 0.88
        );
      }
      return;
    }

    // Jeep or Heavy Vehicle (Tank / Tanker / Cargo Truck)
    const wheelCount = kind === 'jeep' ? 4 : 6;
    for (let i = 0; i < wheelCount; i++) {
      const a = (i / wheelCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.5;
      const spd = 5.5 + Math.random() * 7.5;
      const sc = kind === 'jeep' ? 0.92 : 1.18;
      spawnPiece(
        'tire',
        origin.x + Math.cos(a) * 0.85,
        origin.y + 0.55,
        origin.z + Math.sin(a) * 0.85,
        Math.cos(a) * spd,
        8.5 + Math.random() * 6.5,
        Math.sin(a) * spd,
        sc,
        sc,
        sc,
        0.38 * sc,
        0.12,
        0.12,
        0.12
      );
    }

    // Burned Sheet-Metal Panels & Reactive Armor Plates
    const plateCount = kind === 'jeep' ? 7 : 13;
    for (let i = 0; i < plateCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 4.5 + Math.random() * (kind === 'heavy' ? 11.5 : 9.0);
      const isHotFragment = kind === 'heavy' && i < 4;
      const charShade = 0.16 + Math.random() * 0.16;
      const sc = kind === 'jeep' ? 0.85 : 1.25;
      spawnPiece(
        'plate',
        origin.x + (Math.random() - 0.5) * 1.4,
        origin.y + 0.9 + Math.random() * 0.6,
        origin.z + (Math.random() - 0.5) * 1.4,
        Math.cos(a) * spd,
        8.5 + Math.random() * 9.5,
        Math.sin(a) * spd,
        sc * (0.75 + Math.random() * 0.55),
        1.0,
        sc * (0.75 + Math.random() * 0.6),
        0.24,
        isHotFragment ? 0.95 : charShade * 1.12,
        isHotFragment ? 0.42 : charShade * 1.04,
        isHotFragment ? 0.12 : charShade * 0.85
      );
    }

    // Twisted Axles / Cannon & Rollcage Bars
    const propCount = kind === 'heavy' ? 5 : 3;
    for (let i = 0; i < propCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 5 + Math.random() * 8;
      spawnPiece(
        'prop',
        origin.x,
        origin.y + 0.95,
        origin.z,
        Math.cos(a) * spd,
        9.5 + Math.random() * 6.5,
        Math.sin(a) * spd,
        kind === 'heavy' ? 1.05 : 0.85,
        kind === 'heavy' ? 1.1 : 0.9,
        kind === 'heavy' ? 1.05 : 0.85,
        0.2,
        0.22,
        0.2,
        0.18
      );
    }
  };

  const update = (delta: number) => {
    const dt = Math.min(delta, 0.05);
    for (const kind of ['tire', 'plate', 'wing', 'prop'] as DebrisMeshKind[]) {
      const pool = slotsByKind[kind];
      const inst = instByKind[kind];
      let anyDirty = dirtyByKind[kind];

      for (let i = 0; i < SLOTS_PER_KIND; i++) {
        const s = pool[i];
        if (!s.active) continue;

        s.age += dt;
        if (s.age >= s.maxAge) {
          s.active = false;
          inst.setMatrixAt(i, _zeroMat4);
          anyDirty = true;
          continue;
        }

        s.vel.y -= GRAVITY * dt;
        s.pos.addScaledVector(s.vel, dt);
        s.rot.x += s.angVel.x * dt;
        s.rot.y += s.angVel.y * dt;
        s.rot.z += s.angVel.z * dt;

        const floorY = groundHeightAt(s.pos.x, s.pos.z) + s.radius * 0.45;
        if (s.pos.y <= floorY) {
          s.pos.y = floorY;
          if (Math.abs(s.vel.y) > 1.2) {
            s.vel.y = Math.abs(s.vel.y) * 0.34;
          } else {
            s.vel.y = 0;
          }
          s.vel.x *= 0.68;
          s.vel.z *= 0.68;
          s.angVel.multiplyScalar(0.58);
        }

        // Smooth shrink-out in last 0.6s right before 10s vehicle respawn
        const fade =
          s.age > s.maxAge - 0.6
            ? Math.max(0, (s.maxAge - s.age) / 0.6)
            : 1;
        _quatTmp.setFromEuler(s.rot);
        _scaleTmp.copy(s.scale).multiplyScalar(fade);
        _mat4Tmp.compose(s.pos, _quatTmp, _scaleTmp);
        inst.setMatrixAt(i, _mat4Tmp);
        _colorTmp.setRGB(s.r, s.g, s.b);
        inst.setColorAt(i, _colorTmp);
        anyDirty = true;
      }

      if (anyDirty) {
        inst.instanceMatrix.needsUpdate = true;
        if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
        dirtyByKind[kind] = false;
      }
    }
  };

  const clearAll = () => {
    for (const kind of ['tire', 'plate', 'wing', 'prop'] as DebrisMeshKind[]) {
      const pool = slotsByKind[kind];
      const inst = instByKind[kind];
      for (let i = 0; i < SLOTS_PER_KIND; i++) {
        pool[i].active = false;
        inst.setMatrixAt(i, _zeroMat4);
      }
      inst.instanceMatrix.needsUpdate = true;
      dirtyByKind[kind] = false;
    }
  };

  const dispose = () => {
    tireGeo.dispose();
    tireMat.dispose();
    plateGeo.dispose();
    plateMat.dispose();
    wingGeo.dispose();
    wingMat.dispose();
    propGeo.dispose();
    propMat.dispose();
  };

  return {
    root,
    spawnVehicleDebris,
    update,
    clearAll,
    dispose,
  };
}
