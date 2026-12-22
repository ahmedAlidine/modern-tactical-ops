import * as THREE from 'three';

export interface FireSourceSpec {
  x: number;
  y: number;
  z: number;
  radius?: number;
}

export interface FireSmokeSystem {
  root: THREE.Group;
  update: (
    elapsed: number,
    delta?: number,
    cameraX?: number,
    cameraZ?: number
  ) => void;
  dispose: () => void;
}

const FIRE_PER_SITE = 40;
const SMOKE_PER_SITE = 90;
const EMBERS_PER_SITE = 25;
const CULL_DISTANCE_M = 160;
const CULL_DISTANCE_SQ = CULL_DISTANCE_M * CULL_DISTANCE_M;
const SMOKE_MAX_HEIGHT = 38;
const SMOKE_START_Y = 1.2;

// Exact User Color Codes
const C_FIRE_CORE = new THREE.Color('#FFF3B0');
const C_FIRE_MID = new THREE.Color('#FF5500');
const C_FIRE_TIP = new THREE.Color('#B81D13');

const C_SMOKE_BASE = new THREE.Color('#141312');
const C_SMOKE_MID = new THREE.Color('#2B2927');
const C_SMOKE_TOP = new THREE.Color('#4A4642');

const C_EMBER = new THREE.Color('#FF8800');
const _tmpCol = new THREE.Color();
const _vpSize = new THREE.Vector2();

function createRadialPuffTexture(isEmber = false): THREE.CanvasTexture {
  const size = isEmber ? 64 : 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const half = size * 0.5;
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);

  if (isEmber) {
    grad.addColorStop(0, 'rgba(255, 255, 235, 1)');
    grad.addColorStop(0.35, 'rgba(255, 170, 50, 0.95)');
    grad.addColorStop(0.75, 'rgba(255, 110, 10, 0.38)');
    grad.addColorStop(1, 'rgba(255, 80, 0, 0)');
  } else {
    grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
    grad.addColorStop(0.32, 'rgba(255, 255, 255, 0.86)');
    grad.addColorStop(0.68, 'rgba(255, 255, 255, 0.32)');
    grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
  }

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  return tex;
}

function createParticleShaderMaterial(
  map: THREE.CanvasTexture,
  blending: THREE.Blending
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: map },
      uViewportScale: { value: 600.0 },
    },
    vertexShader: /* glsl */ `
      attribute float aSize;
      attribute float aAlpha;
      attribute vec3 aColor;
      uniform float uViewportScale;
      varying float vAlpha;
      varying vec3 vColor;
      void main() {
        vAlpha = aAlpha;
        vColor = aColor;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        float dist = max(0.5, -mvPosition.z);
        gl_PointSize = clamp((aSize * uViewportScale) / dist, 0.0, 420.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      varying float vAlpha;
      varying vec3 vColor;
      void main() {
        if (vAlpha <= 0.004) discard;
        vec4 tex = texture2D(uMap, gl_PointCoord);
        float a = tex.a * vAlpha;
        if (a <= 0.004) discard;
        gl_FragColor = vec4(vColor * tex.rgb, a);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending,
  });
}

export function createFireSmokeSystem(sources: readonly FireSourceSpec[]): FireSmokeSystem {
  const root = new THREE.Group();
  const siteCount = sources.length;
  if (siteCount === 0) {
    return {
      root,
      update: () => {},
      dispose: () => {},
    };
  }

  const puffTex = createRadialPuffTexture(false);
  const emberTex = createRadialPuffTexture(true);

  const fireTotal = siteCount * FIRE_PER_SITE;
  const smokeTotal = siteCount * SMOKE_PER_SITE;
  const emberTotal = siteCount * EMBERS_PER_SITE;

  // --- Fire Buffers ---
  const firePos = new Float32Array(fireTotal * 3);
  const fireSize = new Float32Array(fireTotal);
  const fireAlpha = new Float32Array(fireTotal);
  const fireCol = new Float32Array(fireTotal * 3);
  const fireAge = new Float32Array(fireTotal);
  const fireLife = new Float32Array(fireTotal);
  const fireVy = new Float32Array(fireTotal);
  const fireSeed = new Float32Array(fireTotal);

  // --- Smoke Buffers ---
  const smokePos = new Float32Array(smokeTotal * 3);
  const smokeSize = new Float32Array(smokeTotal);
  const smokeAlpha = new Float32Array(smokeTotal);
  const smokeCol = new Float32Array(smokeTotal * 3);
  const smokeRelY = new Float32Array(smokeTotal);
  const smokeRelX = new Float32Array(smokeTotal);
  const smokeRelZ = new Float32Array(smokeTotal);
  const smokeSeed = new Float32Array(smokeTotal);

  // --- Ember Buffers ---
  const emberPos = new Float32Array(emberTotal * 3);
  const emberSize = new Float32Array(emberTotal);
  const emberAlpha = new Float32Array(emberTotal);
  const emberCol = new Float32Array(emberTotal * 3);
  const emberRelY = new Float32Array(emberTotal);
  const emberAngle = new Float32Array(emberTotal);
  const emberRadius = new Float32Array(emberTotal);
  const emberOmega = new Float32Array(emberTotal);
  const emberMaxH = new Float32Array(emberTotal);

  // Seed initial staggered particle lifetimes so columns are immediately full on spawn
  const initFireParticle = (idx: number, siteIdx: number, stagger = false) => {
    const src = sources[siteIdx];
    const baseR = src.radius ?? 1.2;
    const r = Math.sqrt(Math.random()) * baseR;
    const ang = Math.random() * Math.PI * 2;
    firePos[idx * 3] = src.x + Math.cos(ang) * r;
    firePos[idx * 3 + 1] = src.y + 0.12 + Math.random() * 0.15;
    firePos[idx * 3 + 2] = src.z + Math.sin(ang) * r;
    fireLife[idx] = 0.56 + Math.random() * 0.28;
    fireVy[idx] = 3.5 + Math.random() * 2.0;
    fireSeed[idx] = idx * 1.37 + Math.random() * 6.28;
    fireAge[idx] = stagger ? Math.random() : 0;
    if (stagger) {
      firePos[idx * 3 + 1] += fireAge[idx] * fireLife[idx] * fireVy[idx];
    }
  };

  const initSmokeParticle = (idx: number, siteIdx: number, stagger = false) => {
    const src = sources[siteIdx];
    const r = Math.sqrt(Math.random()) * (src.radius ?? 1.2) * 0.85;
    const ang = Math.random() * Math.PI * 2;
    const startOffset = stagger ? Math.random() * (SMOKE_MAX_HEIGHT - SMOKE_START_Y) : 0;
    const relY = SMOKE_START_Y + startOffset;
    smokeRelY[idx] = relY;
    smokeRelX[idx] = Math.cos(ang) * r + (relY - SMOKE_START_Y) * 0.48;
    smokeRelZ[idx] = Math.sin(ang) * r + (relY - SMOKE_START_Y) * 0.18;
    smokeSeed[idx] = Math.random() * Math.PI * 2;
    smokePos[idx * 3] = src.x + smokeRelX[idx];
    smokePos[idx * 3 + 1] = src.y + relY;
    smokePos[idx * 3 + 2] = src.z + smokeRelZ[idx];
  };

  const initEmberParticle = (idx: number, siteIdx: number, stagger = false) => {
    const src = sources[siteIdx];
    emberRelY[idx] = stagger ? Math.random() * 11.5 : 0.15 + Math.random() * 0.35;
    emberAngle[idx] = Math.random() * Math.PI * 2;
    emberRadius[idx] = 0.42 + Math.random() * ((src.radius ?? 1.2) * 0.9);
    emberOmega[idx] = (Math.random() > 0.5 ? 1 : -1) * (4.2 + Math.random() * 3.8);
    emberMaxH[idx] = 9.0 + Math.random() * 4.5;
    emberSize[idx] = 0.08;
    emberCol[idx * 3] = C_EMBER.r;
    emberCol[idx * 3 + 1] = C_EMBER.g;
    emberCol[idx * 3 + 2] = C_EMBER.b;
    const rx = Math.cos(emberAngle[idx]) * emberRadius[idx];
    const rz = Math.sin(emberAngle[idx]) * emberRadius[idx];
    emberPos[idx * 3] = src.x + rx;
    emberPos[idx * 3 + 1] = src.y + emberRelY[idx];
    emberPos[idx * 3 + 2] = src.z + rz;
  };

  for (let s = 0; s < siteCount; s++) {
    for (let i = 0; i < FIRE_PER_SITE; i++) initFireParticle(s * FIRE_PER_SITE + i, s, true);
    for (let i = 0; i < SMOKE_PER_SITE; i++) initSmokeParticle(s * SMOKE_PER_SITE + i, s, true);
    for (let i = 0; i < EMBERS_PER_SITE; i++) initEmberParticle(s * EMBERS_PER_SITE + i, s, true);
  }

  const makePointsGeometry = (
    pos: Float32Array,
    size: Float32Array,
    alpha: Float32Array,
    col: Float32Array
  ) => {
    const geo = new THREE.BufferGeometry();
    const posAttr = new THREE.BufferAttribute(pos, 3);
    posAttr.setUsage(THREE.DynamicDrawUsage);
    const sizeAttr = new THREE.BufferAttribute(size, 1);
    sizeAttr.setUsage(THREE.DynamicDrawUsage);
    const alphaAttr = new THREE.BufferAttribute(alpha, 1);
    alphaAttr.setUsage(THREE.DynamicDrawUsage);
    const colAttr = new THREE.BufferAttribute(col, 3);
    colAttr.setUsage(THREE.DynamicDrawUsage);

    geo.setAttribute('position', posAttr);
    geo.setAttribute('aSize', sizeAttr);
    geo.setAttribute('aAlpha', alphaAttr);
    geo.setAttribute('aColor', colAttr);
    return geo;
  };

  const smokeGeo = makePointsGeometry(smokePos, smokeSize, smokeAlpha, smokeCol);
  const fireGeo = makePointsGeometry(firePos, fireSize, fireAlpha, fireCol);
  const emberGeo = makePointsGeometry(emberPos, emberSize, emberAlpha, emberCol);

  const smokeMat = createParticleShaderMaterial(puffTex, THREE.NormalBlending);
  const fireMat = createParticleShaderMaterial(puffTex, THREE.AdditiveBlending);
  const emberMat = createParticleShaderMaterial(emberTex, THREE.AdditiveBlending);

  const smokePoints = new THREE.Points(smokeGeo, smokeMat);
  smokePoints.frustumCulled = false;
  smokePoints.renderOrder = 2;

  const firePoints = new THREE.Points(fireGeo, fireMat);
  firePoints.frustumCulled = false;
  firePoints.renderOrder = 3;

  const emberPoints = new THREE.Points(emberGeo, emberMat);
  emberPoints.frustumCulled = false;
  emberPoints.renderOrder = 4;

  // Dynamic viewport scaling + camera culling coordinates captured right from the active camera
  let liveCamX = 0;
  let liveCamZ = 0;
  let hasLiveCam = false;
  const syncViewportUniform = (
    renderer: THREE.WebGLRenderer,
    camera: THREE.Camera,
    mat: THREE.ShaderMaterial
  ) => {
    renderer.getDrawingBufferSize(_vpSize);
    const fovRad =
      camera instanceof THREE.PerspectiveCamera
        ? THREE.MathUtils.degToRad(camera.fov)
        : Math.PI / 3;
    mat.uniforms.uViewportScale.value = (_vpSize.y * 0.5) / Math.tan(fovRad * 0.5);
    liveCamX = camera.position.x;
    liveCamZ = camera.position.z;
    hasLiveCam = true;
  };

  smokePoints.onBeforeRender = (renderer, _scene, camera) =>
    syncViewportUniform(renderer, camera, smokeMat);
  firePoints.onBeforeRender = (renderer, _scene, camera) =>
    syncViewportUniform(renderer, camera, fireMat);
  emberPoints.onBeforeRender = (renderer, _scene, camera) =>
    syncViewportUniform(renderer, camera, emberMat);

  root.add(smokePoints, firePoints, emberPoints);

  // Orange flickering PointLights (#FF6A00) at each strategic fire source
  const lights: THREE.PointLight[] = [];
  const lightPhases: number[] = [];
  for (let s = 0; s < siteCount; s++) {
    const src = sources[s];
    const light = new THREE.PointLight(0xff6a00, 1.5, 28, 1.6);
    light.position.set(src.x, src.y + 1.35, src.z);
    light.castShadow = false;
    root.add(light);
    lights.push(light);
    lightPhases.push(s * 1.93);
  }

  const siteCulled = new Uint8Array(siteCount);
  let lastElapsed = 0;

  // Initial pass so first rendered frame already displays full smoke & flames
  const stepParticles = (elapsed: number, dt: number, camX: number, camZ: number) => {
    const dtFrameRatio = dt * 60;

    let bufferDirty = false;
    for (let s = 0; s < siteCount; s++) {
      const src = sources[s];
      const dxCam = src.x - camX;
      const dzCam = src.z - camZ;
      const distSq = dxCam * dxCam + dzCam * dzCam;

      if (distSq > CULL_DISTANCE_SQ) {
        lights[s].intensity = 0;
        if (siteCulled[s] === 0) {
          siteCulled[s] = 1;
          bufferDirty = true;
          const fStart = s * FIRE_PER_SITE;
          for (let i = 0; i < FIRE_PER_SITE; i++) fireAlpha[fStart + i] = 0;
          const sStart = s * SMOKE_PER_SITE;
          for (let i = 0; i < SMOKE_PER_SITE; i++) smokeAlpha[sStart + i] = 0;
          const eStart = s * EMBERS_PER_SITE;
          for (let i = 0; i < EMBERS_PER_SITE; i++) emberAlpha[eStart + i] = 0;
        }
        continue;
      }

      bufferDirty = true;
      siteCulled[s] = 0;
      // Flickering orange PointLight: intensity = 1.5 + Math.sin(time * 15) * 0.5
      lights[s].intensity = 1.5 + Math.sin(elapsed * 15 + lightPhases[s]) * 0.5;

      // 1. Fire Particles (40 per fire)
      const fBase = s * FIRE_PER_SITE;
      for (let i = 0; i < FIRE_PER_SITE; i++) {
        const idx = fBase + i;
        let t = fireAge[idx] + dt / fireLife[idx];
        if (t >= 1) {
          initFireParticle(idx, s, false);
          t = 0;
        } else {
          fireAge[idx] = t;
          firePos[idx * 3] += Math.sin(elapsed * 8 + fireSeed[idx]) * 0.03 * dtFrameRatio;
          firePos[idx * 3 + 1] += fireVy[idx] * dt;
        }

        // scale(t) = 1.8 * (1 - t)
        fireSize[idx] = 1.8 * (1 - t);
        // Opacity fades cleanly from 0.9 to 0
        fireAlpha[idx] = Math.max(0, 0.9 * (1 - t) * (t < 0.08 ? t / 0.08 : 1));

        // Color progression: #FFF3B0 -> #FF5500 -> #B81D13
        if (t < 0.25) {
          _tmpCol.copy(C_FIRE_CORE).lerp(C_FIRE_MID, t / 0.25);
        } else if (t < 0.65) {
          _tmpCol.copy(C_FIRE_MID).lerp(C_FIRE_TIP, (t - 0.25) / 0.4);
        } else {
          _tmpCol.copy(C_FIRE_TIP);
        }
        fireCol[idx * 3] = _tmpCol.r;
        fireCol[idx * 3 + 1] = _tmpCol.g;
        fireCol[idx * 3 + 2] = _tmpCol.b;
      }

      // 2. Heavy Black Smoke Columns (90 per fire, y = 1.2m up to H = 38m)
      const sBase = s * SMOKE_PER_SITE;
      for (let i = 0; i < SMOKE_PER_SITE; i++) {
        const idx = sBase + i;
        let relY = smokeRelY[idx];
        const vy = 3.2 - (relY / SMOKE_MAX_HEIGHT) * 1.4;
        const vx = 1.4 + Math.sin(elapsed * 0.7 + relY * 0.1 + smokeSeed[idx] * 0.25) * 0.4;
        const vz = 0.5;

        relY += vy * dt;
        if (relY >= SMOKE_MAX_HEIGHT) {
          initSmokeParticle(idx, s, false);
          relY = smokeRelY[idx];
        } else {
          smokeRelY[idx] = relY;
          smokeRelX[idx] += vx * dt;
          smokeRelZ[idx] += vz * dt;
          smokePos[idx * 3] = src.x + smokeRelX[idx];
          smokePos[idx * 3 + 1] = src.y + relY;
          smokePos[idx * 3 + 2] = src.z + smokeRelZ[idx];
        }

        const yNorm = Math.max(0, Math.min(1, relY / SMOKE_MAX_HEIGHT));
        // size(y) = 1.5 + (y / 38) * 6.0 -> 1.5m to 7.5m
        smokeSize[idx] = 1.5 + yNorm * 6.0;

        // Color & opacity stops: #141312 (0.85) -> #2B2927 (0.65) -> #4A4642 (fades to 0)
        const fadeIn = relY < 2.2 ? (relY - SMOKE_START_Y) / 1.0 : 1.0;
        if (yNorm < 0.28) {
          const u = yNorm / 0.28;
          _tmpCol.copy(C_SMOKE_BASE).lerp(C_SMOKE_MID, u);
          smokeAlpha[idx] = (0.85 - 0.2 * u) * Math.max(0.15, Math.min(1, fadeIn));
        } else if (yNorm < 0.72) {
          const u = (yNorm - 0.28) / 0.44;
          _tmpCol.copy(C_SMOKE_MID).lerp(C_SMOKE_TOP, u);
          smokeAlpha[idx] = 0.65 * (1 - u * 0.35);
        } else {
          const u = (yNorm - 0.72) / 0.28;
          _tmpCol.copy(C_SMOKE_TOP);
          smokeAlpha[idx] = Math.max(0, 0.42 * (1 - u));
        }
        smokeCol[idx * 3] = _tmpCol.r;
        smokeCol[idx * 3 + 1] = _tmpCol.g;
        smokeCol[idx * 3 + 2] = _tmpCol.b;
      }

      // 3. Flying Embers (25 per fire, size 0.08m, spiral upward vy = 5.0 m/s, #FF8800)
      const eBase = s * EMBERS_PER_SITE;
      for (let i = 0; i < EMBERS_PER_SITE; i++) {
        const idx = eBase + i;
        let relY = emberRelY[idx] + 5.0 * dt;
        if (relY >= emberMaxH[idx]) {
          initEmberParticle(idx, s, false);
          relY = emberRelY[idx];
        } else {
          emberRelY[idx] = relY;
          emberAngle[idx] += emberOmega[idx] * dt;
        }
        const lifeT = relY / emberMaxH[idx];
        const spiralR = emberRadius[idx] * (1 + lifeT * 0.65);
        emberPos[idx * 3] = src.x + Math.cos(emberAngle[idx]) * spiralR + relY * 0.16;
        emberPos[idx * 3 + 1] = src.y + relY;
        emberPos[idx * 3 + 2] = src.z + Math.sin(emberAngle[idx]) * spiralR + relY * 0.05;
        emberSize[idx] = 0.08;
        emberAlpha[idx] = Math.max(0, (1 - lifeT) * 0.95);
      }
    }

    if (!bufferDirty) return;

    (fireGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (fireGeo.attributes.aSize as THREE.BufferAttribute).needsUpdate = true;
    (fireGeo.attributes.aAlpha as THREE.BufferAttribute).needsUpdate = true;
    (fireGeo.attributes.aColor as THREE.BufferAttribute).needsUpdate = true;

    (smokeGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (smokeGeo.attributes.aSize as THREE.BufferAttribute).needsUpdate = true;
    (smokeGeo.attributes.aAlpha as THREE.BufferAttribute).needsUpdate = true;
    (smokeGeo.attributes.aColor as THREE.BufferAttribute).needsUpdate = true;

    (emberGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (emberGeo.attributes.aAlpha as THREE.BufferAttribute).needsUpdate = true;
  };

  stepParticles(0, 0.016, 0, 0);

  const update = (
    elapsed: number,
    delta?: number,
    cameraX?: number,
    cameraZ?: number
  ) => {
    const dt = Math.min(
      0.05,
      Math.max(0.001, typeof delta === 'number' ? delta : elapsed - lastElapsed || 0.016)
    );
    lastElapsed = elapsed;
    const cx = typeof cameraX === 'number' ? cameraX : hasLiveCam ? liveCamX : 0;
    const cz = typeof cameraZ === 'number' ? cameraZ : hasLiveCam ? liveCamZ : 0;
    stepParticles(elapsed, dt, cx, cz);
  };

  const dispose = () => {
    smokeGeo.dispose();
    fireGeo.dispose();
    emberGeo.dispose();
    smokeMat.dispose();
    fireMat.dispose();
    emberMat.dispose();
    puffTex.dispose();
    emberTex.dispose();
  };

  return {
    root,
    update,
    dispose,
  };
}
