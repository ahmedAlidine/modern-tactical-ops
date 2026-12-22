import * as THREE from 'three';
import { driveableHeightAt } from './terrain';
import {
  MOBILE_FRESNEL_SPHERE_FRAGMENT_SHADER,
  MOBILE_FRESNEL_SPHERE_VERTEX_SHADER,
  RgbColor,
  VEHICLE_EXPLOSION_PRESETS,
  VehicleExplosionTier,
  sampleCrimsonFuelColor,
  sampleSootySmokeColor,
} from './vehicleExplosionMath';

export interface VehicleExplosionPool {
  root: THREE.Group;
  spawn: (pos: THREE.Vector3, tier: VehicleExplosionTier) => void;
  update: (delta: number, windStrength: number) => void;
  dispose: () => void;
}

interface ShockSlot {
  active: boolean;
  pos: THREE.Vector3;
  age: number;
  maxAge: number;
  startRadius: number;
  maxRadius: number;
  strength: number;
}

interface FirePuffSlot {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  rot: THREE.Euler;
  rotSpeed: number;
  age: number;
  maxAge: number;
  startScale: number;
  endScale: number;
  drag: number;
}

interface SmokePuffSlot {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  rot: THREE.Euler;
  rotSpeed: number;
  age: number;
  maxAge: number;
  startScale: number;
  endScale: number;
  windMul: number;
  lightFactor: number;
}

interface SparkSlot {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  age: number;
  maxAge: number;
  scale: number;
  hotShift: number;
}

const MAX_SHOCKS = 8;
const MAX_FIRE = 84;
const MAX_SMOKE = 104;
const MAX_SPARKS = 180;

const _zeroMat4 = new THREE.Matrix4().makeScale(0, 0, 0);
const _mat4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _yAxis = new THREE.Vector3(0, 1, 0);
const _color = new THREE.Color();
const _rgb: RgbColor = { r: 1, g: 1, b: 1 };

export function createVehicleExplosionPool(): VehicleExplosionPool {
  const root = new THREE.Group();
  root.name = 'mobile_vehicle_explosion_pool';

  // 1) Low-poly Fresnel transparent shockwave sphere (white edges, clear core)
  const shockGeo = new THREE.SphereGeometry(1, 14, 10);
  const shockProgressArr = new Float32Array(MAX_SHOCKS);
  const shockStrengthArr = new Float32Array(MAX_SHOCKS);
  shockProgressArr.fill(1);
  const shockProgressAttr = new THREE.InstancedBufferAttribute(shockProgressArr, 1);
  const shockStrengthAttr = new THREE.InstancedBufferAttribute(shockStrengthArr, 1);
  shockProgressAttr.setUsage(THREE.DynamicDrawUsage);
  shockStrengthAttr.setUsage(THREE.DynamicDrawUsage);
  shockGeo.setAttribute('aProgress', shockProgressAttr);
  shockGeo.setAttribute('aStrength', shockStrengthAttr);

  const shockMat = new THREE.ShaderMaterial({
    vertexShader: MOBILE_FRESNEL_SPHERE_VERTEX_SHADER,
    fragmentShader: MOBILE_FRESNEL_SPHERE_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: THREE.FrontSide,
    blending: THREE.NormalBlending,
  });

  const shockInst = new THREE.InstancedMesh(shockGeo, shockMat, MAX_SHOCKS);
  shockInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  shockInst.castShadow = false;
  shockInst.receiveShadow = false;
  shockInst.frustumCulled = false;
  shockInst.renderOrder = 14;
  shockInst.visible = false;

  // 2) Sooty Crimson Fuel Fireball & Column (faceted low-poly icosahedron)
  const fireGeo = new THREE.IcosahedronGeometry(1, 0);
  const fireMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
  });
  const fireInst = new THREE.InstancedMesh(fireGeo, fireMat, MAX_FIRE);
  fireInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  fireInst.castShadow = false;
  fireInst.receiveShadow = false;
  fireInst.frustumCulled = false;
  fireInst.renderOrder = 9;
  fireInst.visible = false;

  // 3) Heavy Black Sooty Smoke Plume
  const smokeGeo = new THREE.IcosahedronGeometry(1, 0);
  const smokeMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.68,
    depthWrite: false,
  });
  const smokeInst = new THREE.InstancedMesh(smokeGeo, smokeMat, MAX_SMOKE);
  smokeInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  smokeInst.castShadow = false;
  smokeInst.receiveShadow = false;
  smokeInst.frustumCulled = false;
  smokeInst.renderOrder = 8;
  smokeInst.visible = false;

  // 4) Low-poly glowing sparks / embers stretched along velocity
  const sparkGeo = new THREE.OctahedronGeometry(0.14, 0);
  const sparkMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const sparkInst = new THREE.InstancedMesh(sparkGeo, sparkMat, MAX_SPARKS);
  sparkInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  sparkInst.castShadow = false;
  sparkInst.receiveShadow = false;
  sparkInst.frustumCulled = false;
  sparkInst.renderOrder = 11;
  sparkInst.visible = false;

  const shocks: ShockSlot[] = [];
  for (let i = 0; i < MAX_SHOCKS; i++) {
    shocks.push({
      active: false,
      pos: new THREE.Vector3(),
      age: 0,
      maxAge: 0.5,
      startRadius: 0.6,
      maxRadius: 12,
      strength: 0.9,
    });
    shockInst.setMatrixAt(i, _zeroMat4);
  }
  shockInst.instanceMatrix.needsUpdate = true;

  const fires: FirePuffSlot[] = [];
  _color.setRGB(0.85, 0.14, 0.08);
  for (let i = 0; i < MAX_FIRE; i++) {
    fires.push({
      active: false,
      pos: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      rot: new THREE.Euler(),
      rotSpeed: 0,
      age: 0,
      maxAge: 0.8,
      startScale: 1,
      endScale: 3,
      drag: 0.94,
    });
    fireInst.setMatrixAt(i, _zeroMat4);
    fireInst.setColorAt(i, _color);
  }
  fireInst.instanceMatrix.needsUpdate = true;
  if (fireInst.instanceColor) fireInst.instanceColor.needsUpdate = true;

  const smokes: SmokePuffSlot[] = [];
  _color.setRGB(0.11, 0.10, 0.09);
  for (let i = 0; i < MAX_SMOKE; i++) {
    smokes.push({
      active: false,
      pos: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      rot: new THREE.Euler(),
      rotSpeed: 0,
      age: 0,
      maxAge: 2.0,
      startScale: 1,
      endScale: 4,
      windMul: 0.6,
      lightFactor: 1,
    });
    smokeInst.setMatrixAt(i, _zeroMat4);
    smokeInst.setColorAt(i, _color);
  }
  smokeInst.instanceMatrix.needsUpdate = true;
  if (smokeInst.instanceColor) smokeInst.instanceColor.needsUpdate = true;

  const sparks: SparkSlot[] = [];
  _color.setRGB(1.0, 0.65, 0.22);
  for (let i = 0; i < MAX_SPARKS; i++) {
    sparks.push({
      active: false,
      pos: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      age: 0,
      maxAge: 0.8,
      scale: 1,
      hotShift: 0,
    });
    sparkInst.setMatrixAt(i, _zeroMat4);
    sparkInst.setColorAt(i, _color);
  }
  sparkInst.instanceMatrix.needsUpdate = true;
  if (sparkInst.instanceColor) sparkInst.instanceColor.needsUpdate = true;

  root.add(smokeInst, fireInst, sparkInst, shockInst);

  let shockCursor = 0;
  let fireCursor = 0;
  let smokeCursor = 0;
  let sparkCursor = 0;

  let shockDirty = false;
  let fireDirty = false;
  let smokeDirty = false;
  let sparkDirty = false;

  const spawn = (pos: THREE.Vector3, tier: VehicleExplosionTier) => {
    const preset = VEHICLE_EXPLOSION_PRESETS[tier];

    // 1) Low-poly Fresnel shockwave sphere
    const sIdx = shockCursor;
    shockCursor = (shockCursor + 1) % MAX_SHOCKS;
    const sh = shocks[sIdx];
    sh.active = true;
    sh.pos.set(pos.x, pos.y + preset.shockwaveYOffset, pos.z);
    sh.age = 0;
    sh.maxAge = preset.shockwaveDuration;
    sh.startRadius = preset.shockwaveStartRadius;
    sh.maxRadius = preset.shockwaveRadius;
    sh.strength = preset.shockwaveStrength;
    _quat.identity();
    _scale.set(sh.startRadius, sh.startRadius, sh.startRadius);
    _mat4.compose(sh.pos, _quat, _scale);
    shockInst.setMatrixAt(sIdx, _mat4);
    shockProgressArr[sIdx] = 0;
    shockStrengthArr[sIdx] = sh.strength;
    shockInst.visible = true;
    shockDirty = true;

    // 2) Sooty Crimson Fuel Fireball (+ towering fire column for Shahed-136, Abrams & F-16)
    const columnCount =
      tier === 'f16' ? 10 : tier === 'shahed' ? 9 : tier === 'abrams' ? 7 : 0;
    for (let i = 0; i < preset.fireCount; i++) {
      const idx = fireCursor;
      fireCursor = (fireCursor + 1) % MAX_FIRE;
      const fp = fires[idx];
      const isColumn = i >= preset.fireCount - columnCount;
      const ang = Math.random() * Math.PI * 2;
      const rad = isColumn ? Math.random() * 0.9 : Math.random() * preset.fireStartScale * 0.85;
      const horizSpeed = isColumn
        ? (0.4 + Math.random() * 1.8)
        : (0.28 + Math.random() * 0.72) * preset.fireSpreadSpeed;
      const upSpeed = isColumn
        ? (4.2 + Math.random() * 5.8) * preset.fireColumnBoost
        : (1.2 + Math.random() * 3.4) * (0.7 + preset.fireColumnBoost * 0.35);

      fp.active = true;
      fp.pos.set(
        pos.x + Math.cos(ang) * rad,
        pos.y + 0.35 + (isColumn ? Math.random() * 1.8 : Math.random() * 0.7),
        pos.z + Math.sin(ang) * rad
      );
      fp.vel.set(Math.cos(ang) * horizSpeed, upSpeed, Math.sin(ang) * horizSpeed);
      fp.rot.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);
      fp.rotSpeed = (Math.random() - 0.5) * 3.2;
      fp.age = isColumn ? -0.06 * Math.random() : 0;
      fp.maxAge = preset.fireDuration * (isColumn ? 0.95 + Math.random() * 0.35 : 0.7 + Math.random() * 0.35);
      fp.startScale = preset.fireStartScale * (isColumn ? 0.85 : 0.75 + Math.random() * 0.35);
      fp.endScale = preset.fireEndScale * (isColumn ? 1.1 : 0.78 + Math.random() * 0.35);
      fp.drag = isColumn ? 0.95 : 0.91;
      fireDirty = true;
    }
    fireInst.visible = true;

    // 3) Heavy Black Sooty Smoke Plume
    const isLightDroneSmoke = tier === 'drone';
    for (let i = 0; i < preset.smokeCount; i++) {
      const idx = smokeCursor;
      smokeCursor = (smokeCursor + 1) % MAX_SMOKE;
      const sm = smokes[idx];
      const ang = Math.random() * Math.PI * 2;
      const rad = Math.random() * preset.smokeStartScale * 0.95;
      const spd = (0.35 + Math.random() * 0.8) * preset.smokeSpreadSpeed;
      sm.active = true;
      sm.pos.set(
        pos.x + Math.cos(ang) * rad,
        pos.y + 0.55 + Math.random() * (tier === 'f16' ? 3.0 : tier === 'shahed' ? 2.5 : tier === 'abrams' ? 2.0 : 0.9),
        pos.z + Math.sin(ang) * rad
      );
      sm.vel.set(
        Math.cos(ang) * spd,
        preset.smokeRiseSpeed * (0.65 + Math.random() * 0.75),
        Math.sin(ang) * spd
      );
      sm.rot.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);
      sm.rotSpeed = (Math.random() - 0.5) * 1.4;
      sm.age = 0;
      sm.maxAge = preset.smokeDuration * (0.85 + Math.random() * 0.25);
      sm.startScale = preset.smokeStartScale * (0.7 + Math.random() * 0.4);
      sm.endScale = preset.smokeEndScale * (0.8 + Math.random() * 0.35);
      sm.windMul = 0.45 + Math.random() * 0.45;
      // Drone gets slightly lighter soot so it feels wispy and quick
      sm.lightFactor = isLightDroneSmoke ? 1.55 : 0.85 + Math.random() * 0.35;
      smokeDirty = true;
    }
    smokeInst.visible = true;

    // 4) Sparks / Embers (exact count per target tier)
    for (let i = 0; i < preset.sparkCount; i++) {
      const idx = sparkCursor;
      sparkCursor = (sparkCursor + 1) % MAX_SPARKS;
      const sp = sparks[idx];
      const theta = Math.random() * Math.PI * 2;
      const elev = 0.2 + Math.random() * 1.05;
      const speed =
        preset.sparkSpeedMin +
        Math.random() * (preset.sparkSpeedMax - preset.sparkSpeedMin);
      const cosE = Math.cos(elev);
      sp.active = true;
      sp.pos.set(
        pos.x + (Math.random() - 0.5) * 0.8,
        pos.y + 0.45 + Math.random() * 0.65,
        pos.z + (Math.random() - 0.5) * 0.8
      );
      sp.vel.set(
        Math.cos(theta) * cosE * speed,
        Math.sin(elev) * speed,
        Math.sin(theta) * cosE * speed
      );
      sp.age = 0;
      sp.maxAge = preset.sparkDuration * (0.65 + Math.random() * 0.55);
      sp.scale = preset.sparkScale * (0.75 + Math.random() * 0.65);
      sp.hotShift = Math.random();
      sparkDirty = true;
    }
    sparkInst.visible = true;
  };

  const update = (delta: number, windStrength: number) => {
    const dt = Math.min(0.05, Math.max(0, delta));
    if (dt <= 0) return;

    // 1) Update Low-poly Fresnel Shockwaves
    if (shockInst.visible) {
      let activeCount = 0;
      for (let i = 0; i < MAX_SHOCKS; i++) {
        const sh = shocks[i];
        if (!sh.active) continue;
        sh.age += dt;
        if (sh.age >= sh.maxAge) {
          sh.active = false;
          shockInst.setMatrixAt(i, _zeroMat4);
          shockProgressArr[i] = 1;
          shockStrengthArr[i] = 0;
          shockDirty = true;
          continue;
        }
        activeCount++;
        const p = sh.age / sh.maxAge;
        const eased = 1 - Math.pow(1 - p, 3.0);
        const radius = sh.startRadius + (sh.maxRadius - sh.startRadius) * eased;
        _quat.identity();
        _scale.set(radius, radius, radius);
        _mat4.compose(sh.pos, _quat, _scale);
        shockInst.setMatrixAt(i, _mat4);
        shockProgressArr[i] = p;
        shockStrengthArr[i] = sh.strength;
        shockDirty = true;
      }
      if (shockDirty) {
        shockInst.instanceMatrix.needsUpdate = true;
        shockProgressAttr.needsUpdate = true;
        shockStrengthAttr.needsUpdate = true;
        shockInst.visible = activeCount > 0;
        shockDirty = false;
      }
    }

    // 2) Update Sooty Crimson Fuel Fireballs & Columns
    if (fireInst.visible) {
      let activeCount = 0;
      const dragStep = dt * 60;
      for (let i = 0; i < MAX_FIRE; i++) {
        const fp = fires[i];
        if (!fp.active) continue;
        fp.age += dt;
        if (fp.age < 0) {
          activeCount++;
          fireInst.setMatrixAt(i, _zeroMat4);
          fireDirty = true;
          continue;
        }
        if (fp.age >= fp.maxAge) {
          fp.active = false;
          fireInst.setMatrixAt(i, _zeroMat4);
          fireDirty = true;
          continue;
        }
        activeCount++;
        const t = fp.age / fp.maxAge;
        const damp = Math.pow(fp.drag, dragStep);
        fp.vel.x *= damp;
        fp.vel.z *= damp;
        fp.vel.y = fp.vel.y * Math.pow(0.965, dragStep) + 1.4 * dt;
        fp.pos.addScaledVector(fp.vel, dt);
        fp.rot.x += fp.rotSpeed * dt;
        fp.rot.y += fp.rotSpeed * 0.7 * dt;

        // Swell fast, shrink softly into soot at end of life
        const growT = t < 0.7 ? t / 0.7 : 1 - (t - 0.7) / 0.3;
        const sc = fp.startScale + (fp.endScale - fp.startScale) * Math.min(1, t * 1.15);
        const finalSc = t < 0.7 ? sc : sc * (0.28 + 0.72 * Math.max(0, growT));
        _quat.setFromEuler(fp.rot);
        _scale.set(finalSc, finalSc * 0.92, finalSc);
        _mat4.compose(fp.pos, _quat, _scale);
        fireInst.setMatrixAt(i, _mat4);

        sampleCrimsonFuelColor(t, _rgb);
        _color.setRGB(_rgb.r, _rgb.g, _rgb.b);
        fireInst.setColorAt(i, _color);
        fireDirty = true;
      }
      if (fireDirty) {
        fireInst.instanceMatrix.needsUpdate = true;
        if (fireInst.instanceColor) fireInst.instanceColor.needsUpdate = true;
        fireInst.visible = activeCount > 0;
        fireDirty = false;
      }
    }

    // 3) Update Heavy Black Sooty Smoke Plume
    if (smokeInst.visible) {
      let activeCount = 0;
      const windX = windStrength * 1.6;
      const windZ = windStrength * 0.7;
      for (let i = 0; i < MAX_SMOKE; i++) {
        const sm = smokes[i];
        if (!sm.active) continue;
        sm.age += dt;
        if (sm.age >= sm.maxAge) {
          sm.active = false;
          smokeInst.setMatrixAt(i, _zeroMat4);
          smokeDirty = true;
          continue;
        }
        activeCount++;
        const t = sm.age / sm.maxAge;
        const damp = Math.pow(0.96, dt * 60);
        sm.vel.x *= damp;
        sm.vel.z *= damp;
        sm.vel.y = sm.vel.y * Math.pow(0.985, dt * 60) + 0.55 * dt;
        sm.pos.x += (sm.vel.x + windX * sm.windMul) * dt;
        sm.pos.y += sm.vel.y * dt;
        sm.pos.z += (sm.vel.z + windZ * sm.windMul) * dt;
        sm.rot.y += sm.rotSpeed * dt;
        sm.rot.z += sm.rotSpeed * 0.55 * dt;

        // Expand smoothly then taper out cleanly at end of smokeDuration
        const expand = sm.startScale + (sm.endScale - sm.startScale) * Math.pow(t, 0.72);
        const tailFade = t < 0.72 ? 1 : Math.max(0, 1 - (t - 0.72) / 0.28);
        const finalSc = expand * (0.25 + 0.75 * tailFade);
        _quat.setFromEuler(sm.rot);
        _scale.set(finalSc, finalSc * 0.85, finalSc);
        _mat4.compose(sm.pos, _quat, _scale);
        smokeInst.setMatrixAt(i, _mat4);

        sampleSootySmokeColor(t, _rgb);
        _color.setRGB(
          Math.min(1, _rgb.r * sm.lightFactor),
          Math.min(1, _rgb.g * sm.lightFactor),
          Math.min(1, _rgb.b * sm.lightFactor)
        );
        smokeInst.setColorAt(i, _color);
        smokeDirty = true;
      }
      if (smokeDirty) {
        smokeInst.instanceMatrix.needsUpdate = true;
        if (smokeInst.instanceColor) smokeInst.instanceColor.needsUpdate = true;
        smokeInst.visible = activeCount > 0;
        smokeDirty = false;
      }
    }

    // 4) Update Velocity-Stretched Glowing Sparks
    if (sparkInst.visible) {
      let activeCount = 0;
      const dragPow = Math.pow(0.975, dt * 60);
      for (let i = 0; i < MAX_SPARKS; i++) {
        const sp = sparks[i];
        if (!sp.active) continue;
        sp.age += dt;
        if (sp.age >= sp.maxAge) {
          sp.active = false;
          sparkInst.setMatrixAt(i, _zeroMat4);
          sparkDirty = true;
          continue;
        }
        activeCount++;
        sp.vel.x *= dragPow;
        sp.vel.z *= dragPow;
        sp.vel.y -= 18.5 * dt;
        sp.pos.addScaledVector(sp.vel, dt);

        const gy = driveableHeightAt(sp.pos.x, sp.pos.z) + 0.08;
        if (sp.pos.y < gy) {
          sp.pos.y = gy;
          sp.vel.y = Math.abs(sp.vel.y) * 0.38;
          sp.vel.x *= 0.72;
          sp.vel.z *= 0.72;
        }

        const t = sp.age / sp.maxAge;
        const speed = sp.vel.length();
        if (speed > 0.05) {
          _dir.copy(sp.vel).divideScalar(speed);
          _quat.setFromUnitVectors(_yAxis, _dir);
        } else {
          _quat.identity();
        }
        const fade = Math.max(0.05, 1 - t);
        const stretch = Math.min(5.5, 1.4 + speed * 0.14);
        _scale.set(sp.scale * fade, sp.scale * stretch * fade, sp.scale * fade);
        _mat4.compose(sp.pos, _quat, _scale);
        sparkInst.setMatrixAt(i, _mat4);

        // Hot yellow-orange fading into deep crimson ember
        _color.setRGB(
          fade * 1.0,
          fade * (0.72 - t * 0.55 + sp.hotShift * 0.18),
          fade * (0.22 * (1 - t))
        );
        sparkInst.setColorAt(i, _color);
        sparkDirty = true;
      }
      if (sparkDirty) {
        sparkInst.instanceMatrix.needsUpdate = true;
        if (sparkInst.instanceColor) sparkInst.instanceColor.needsUpdate = true;
        sparkInst.visible = activeCount > 0;
        sparkDirty = false;
      }
    }
  };

  const dispose = () => {
    shockGeo.dispose();
    shockMat.dispose();
    fireGeo.dispose();
    fireMat.dispose();
    smokeGeo.dispose();
    smokeMat.dispose();
    sparkGeo.dispose();
    sparkMat.dispose();
  };

  return { root, spawn, update, dispose };
}
