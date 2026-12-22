import * as THREE from 'three';
import { ProceduralTextureSet } from './textures';

export interface SurfaceEffectsSystem {
  root: THREE.Group;
  stampWheelTrack: (
    x: number,
    z: number,
    yaw: number,
    width: number,
    length: number,
    opacity?: number
  ) => void;
  seedStaticVehicleTrackPair: (
    cx: number,
    cz: number,
    rotY: number,
    halfTrack: number,
    wheelWidth: number,
    trailLength: number
  ) => void;
  spawnWaterSplash: (x: number, waterY: number, z: number, intensity?: number) => void;
  update: (delta: number) => void;
  dispose: () => void;
}

const MAX_RIPPLES = 48;
const MAX_SPLASH_PARTICLES = 160;

// Pre-allocated math helpers
const _dummy = new THREE.Object3D();
const _rippleColor = new THREE.Color();

interface RippleSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  age: number;
  life: number;
  maxScale: number;
}

interface SplashDrop {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  life: number;
}

function createRippleTexture(): THREE.CanvasTexture {
  const size = 64;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  const grad = ctx.createRadialGradient(32, 32, 16, 32, 32, 31);
  grad.addColorStop(0, 'rgba(235, 244, 240, 0)');
  grad.addColorStop(0.55, 'rgba(235, 244, 240, 0.72)');
  grad.addColorStop(0.85, 'rgba(255, 255, 255, 0.92)');
  grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createSurfaceEffectsSystem(
  textures: ProceduralTextureSet
): SurfaceEffectsSystem {
  const root = new THREE.Group();

  const stampWheelTrack = () => {
    // Tire track decals removed per user request
  };

  const seedStaticVehicleTrackPair = () => {
    // Static vehicle tire track trails removed per user request
  };

  // 2. Pooled Water Surface Ripples
  const rippleTex = createRippleTexture();
  const rippleGeo = new THREE.PlaneGeometry(1, 1);
  rippleGeo.rotateX(-Math.PI / 2);
  const rippleMat = new THREE.MeshBasicMaterial({
    map: rippleTex,
    color: 0xffffff,
    transparent: true,
    opacity: 0.62,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -4,
  });

  const rippleInst = new THREE.InstancedMesh(rippleGeo, rippleMat, MAX_RIPPLES);
  rippleInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  rippleInst.castShadow = false;
  rippleInst.receiveShadow = false;
  rippleInst.frustumCulled = false;

  const ripples: RippleSlot[] = [];
  _dummy.position.set(0, -100, 0);
  _dummy.scale.set(0, 0, 0);
  _dummy.updateMatrix();
  for (let i = 0; i < MAX_RIPPLES; i++) {
    ripples.push({ active: false, x: 0, y: 0, z: 0, age: 0, life: 0.7, maxScale: 1.5 });
    rippleInst.setMatrixAt(i, _dummy.matrix);
    rippleInst.setColorAt(i, _rippleColor.setRGB(1, 1, 1));
  }
  rippleInst.instanceMatrix.needsUpdate = true;
  root.add(rippleInst);
  let rippleHead = 0;

  // 3. Pooled Water Splash Droplet Particles (1 Points draw call)
  const splashPositions = new Float32Array(MAX_SPLASH_PARTICLES * 3);
  const splashGeo = new THREE.BufferGeometry();
  const splashPosAttr = new THREE.BufferAttribute(splashPositions, 3);
  splashPosAttr.setUsage(THREE.DynamicDrawUsage);
  splashGeo.setAttribute('position', splashPosAttr);

  const splashMat = new THREE.PointsMaterial({
    map: textures.dustSprite,
    color: 0xdcebe8,
    size: 0.24,
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
    sizeAttenuation: true,
  });
  const splashPoints = new THREE.Points(splashGeo, splashMat);
  splashPoints.castShadow = false;
  splashPoints.receiveShadow = false;
  splashPoints.frustumCulled = false;
  root.add(splashPoints);

  const droplets: SplashDrop[] = [];
  for (let i = 0; i < MAX_SPLASH_PARTICLES; i++) {
    droplets.push({
      active: false,
      x: 0,
      y: -100,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      age: 0,
      life: 0.45,
    });
    splashPositions[i * 3 + 1] = -100;
  }
  let dropletHead = 0;

  const spawnWaterSplash = (
    x: number,
    waterY: number,
    z: number,
    intensity = 1.0
  ) => {
    // Expanding surface ring
    const rSlot = ripples[rippleHead];
    rippleHead = (rippleHead + 1) % MAX_RIPPLES;
    rSlot.active = true;
    rSlot.x = x;
    rSlot.y = waterY + 0.025;
    rSlot.z = z;
    rSlot.age = 0;
    rSlot.life = 0.65 + intensity * 0.25;
    rSlot.maxScale = 1.15 + intensity * 1.1;

    // 8..16 water spray droplets
    const count = Math.min(18, Math.max(6, Math.round(7 * intensity)));
    for (let i = 0; i < count; i++) {
      const d = droplets[dropletHead];
      dropletHead = (dropletHead + 1) % MAX_SPLASH_PARTICLES;
      const ang = Math.random() * Math.PI * 2;
      const spd = (0.7 + Math.random() * 1.6) * Math.min(1.8, intensity);
      d.active = true;
      d.x = x + Math.cos(ang) * 0.14;
      d.y = waterY + 0.05;
      d.z = z + Math.sin(ang) * 0.14;
      d.vx = Math.cos(ang) * spd;
      d.vy = (1.6 + Math.random() * 1.9) * Math.min(1.6, 0.75 + intensity * 0.35);
      d.vz = Math.sin(ang) * spd;
      d.age = 0;
      d.life = 0.34 + Math.random() * 0.22;
    }
  };

  const update = (delta: number) => {
    let anyRipple = false;
    for (let i = 0; i < MAX_RIPPLES; i++) {
      const r = ripples[i];
      if (!r.active) continue;
      anyRipple = true;
      r.age += delta;
      if (r.age >= r.life) {
        r.active = false;
        _dummy.position.set(0, -100, 0);
        _dummy.scale.set(0, 0, 0);
        _dummy.updateMatrix();
        rippleInst.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      const t = r.age / r.life;
      const sc = THREE.MathUtils.lerp(0.28, r.maxScale, 1 - (1 - t) * (1 - t));
      const fade = 1 - t;
      _dummy.position.set(r.x, r.y, r.z);
      _dummy.rotation.set(0, 0, 0);
      _dummy.scale.set(sc, 1, sc);
      _dummy.updateMatrix();
      rippleInst.setMatrixAt(i, _dummy.matrix);
      _rippleColor.setRGB(fade, fade, fade);
      rippleInst.setColorAt(i, _rippleColor);
    }
    if (anyRipple) {
      rippleInst.instanceMatrix.needsUpdate = true;
      if (rippleInst.instanceColor) rippleInst.instanceColor.needsUpdate = true;
    }

    let anyDrop = false;
    for (let i = 0; i < MAX_SPLASH_PARTICLES; i++) {
      const d = droplets[i];
      if (!d.active) continue;
      anyDrop = true;
      d.age += delta;
      if (d.age >= d.life) {
        d.active = false;
        splashPositions[i * 3 + 1] = -100;
        continue;
      }
      d.vy -= 9.8 * delta;
      d.x += d.vx * delta;
      d.y += d.vy * delta;
      d.z += d.vz * delta;
      splashPositions[i * 3] = d.x;
      splashPositions[i * 3 + 1] = d.y;
      splashPositions[i * 3 + 2] = d.z;
    }
    if (anyDrop) {
      splashPosAttr.needsUpdate = true;
    }
  };

  const dispose = () => {
    rippleTex.dispose();
    rippleGeo.dispose();
    rippleMat.dispose();
    splashGeo.dispose();
    splashMat.dispose();
  };

  return {
    root,
    stampWheelTrack,
    seedStaticVehicleTrackPair,
    spawnWaterSplash,
    update,
    dispose,
  };
}
