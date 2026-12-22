import * as THREE from 'three';

/**
 * Procedural Call-of-Duty–grade Desert MultiCam / Arid OCP PBR texture generator.
 *
 * Generates zero-dependency, seamlessly tileable CanvasTextures once and caches them:
 *  - Desert MultiCam Arid Ripstop cloth (albedo, tangent-space normal, roughness)
 *  - 1000D Coyote Tan Cordura ballistic nylon + MOLLE webbing (albedo, normal, roughness)
 *  - Matte Kevlar ballistic helmet composite (albedo, normal, roughness)
 *  - Dusty combat boot leather/suede (albedo, normal, roughness)
 *
 * Also provides a skin-and-detail-preserving atlas compositor that upgrades embedded
 * GLB texture atlases with realistic desert MultiCam without touching face, skin, eyes,
 * boots, or dark hardware.
 */

export type SoldierPbrPartRole = 'uniform' | 'vest' | 'helmet' | 'boots' | 'skin' | 'preserve';

export interface DesertPbrTextureSet {
  albedoMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

export interface DesertSoldierPbrLibrary {
  uniform: DesertPbrTextureSet;
  vest: DesertPbrTextureSet;
  helmet: DesertPbrTextureSet;
  boots: DesertPbrTextureSet;
}

const CLOTH_TEX_SIZE = 512;
const GEAR_TEX_SIZE = 256;
const MAX_ATLAS_ENHANCE_SIZE = 1024;
const DESERT_TEX_ANISOTROPY = 8;

let cachedLibrary: DesertSoldierPbrLibrary | null = null;
const cachedAtlasEnhancements = new Map<string, THREE.CanvasTexture>();
const atlasPendingCallbacks = new WeakMap<object, Set<() => void>>();

// ---------------------------------------------------------------------------
// Deterministic Seamless Tileable Noise Utilities
// ---------------------------------------------------------------------------

function hash2Periodic(ix: number, iy: number, period: number, seed: number): number {
  const x = ((ix % period) + period) % period;
  const y = ((iy % period) + period) % period;
  let h = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0;
  h = ((h ^ (h >>> 13)) * 1274126177) | 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function fade(t: number): number {
  return t * t * (3 - 2 * t);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function periodicValueNoise(
  u: number,
  v: number,
  periodX: number,
  periodY: number,
  seed: number
): number {
  const x = u * periodX;
  const y = v * periodY;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = fade(x - ix);
  const fy = fade(y - iy);

  const period = Math.max(periodX, periodY);
  const x0 = ((ix % periodX) + periodX) % periodX;
  const x1 = (x0 + 1) % periodX;
  const y0 = ((iy % periodY) + periodY) % periodY;
  const y1 = (y0 + 1) % periodY;

  const n00 = hash2Periodic(x0, y0, period, seed);
  const n10 = hash2Periodic(x1, y0, period, seed);
  const n01 = hash2Periodic(x0, y1, period, seed);
  const n11 = hash2Periodic(x1, y1, period, seed);

  return lerp(lerp(n00, n10, fx), lerp(n01, n11, fx), fy);
}

function periodicFbm(
  u: number,
  v: number,
  basePeriodX: number,
  basePeriodY: number,
  octaves: number,
  seed: number
): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let px = basePeriodX;
  let py = basePeriodY;
  for (let o = 0; o < octaves; o++) {
    sum += amp * periodicValueNoise(u, v, px, py, seed + o * 97);
    norm += amp;
    amp *= 0.5;
    px *= 2;
    py *= 2;
  }
  return norm > 0 ? sum / norm : 0.5;
}

// ---------------------------------------------------------------------------
// Canvas / Texture Helpers (Safe in headless Node tests)
// ---------------------------------------------------------------------------

function makeCanvas(width: number, height: number): HTMLCanvasElement | null {
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') {
    return null;
  }
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  return c;
}

function isReal2dContext(ctx: unknown): ctx is CanvasRenderingContext2D {
  if (!ctx || typeof ctx !== 'object') return false;
  const anyCtx = ctx as Partial<CanvasRenderingContext2D>;
  return (
    typeof anyCtx.createImageData === 'function' &&
    typeof anyCtx.putImageData === 'function'
  );
}

function configureTexture(
  tex: THREE.CanvasTexture,
  isColor: boolean,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = DESERT_TEX_ANISOTROPY;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Converts a seamless scalar height field [0..1] into a tangent-space normal map.
 */
function buildNormalCanvasFromHeight(
  height: Float32Array,
  size: number,
  strength: number
): HTMLCanvasElement | null {
  const canvas = makeCanvas(size, size);
  if (!canvas) return null;
  const ctx = canvas.getContext?.('2d');
  if (!isReal2dContext(ctx)) return null;

  const img = ctx.createImageData(size, size);
  const data = img.data;
  const mask = size - 1;
  const isPow2 = (size & mask) === 0;
  const idx = (x: number, y: number) => {
    const wx = isPow2 ? x & mask : ((x % size) + size) % size;
    const wy = isPow2 ? y & mask : ((y % size) + size) % size;
    return wy * size + wx;
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // 3x3 Sobel operator for smooth, crisp textile/armor normals
      const tl = height[idx(x - 1, y - 1)];
      const t = height[idx(x, y - 1)];
      const tr = height[idx(x + 1, y - 1)];
      const l = height[idx(x - 1, y)];
      const r = height[idx(x + 1, y)];
      const bl = height[idx(x - 1, y + 1)];
      const b = height[idx(x, y + 1)];
      const br = height[idx(x + 1, y + 1)];

      const dX = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dY = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const nx = -dX;
      const ny = dY; // OpenGL tangent-space convention (+Y up)
      const nz = 1.0;
      const invLen = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz);

      const p = (y * size + x) * 4;
      data[p] = Math.round((nx * invLen * 0.5 + 0.5) * 255);
      data[p + 1] = Math.round((ny * invLen * 0.5 + 0.5) * 255);
      data[p + 2] = Math.round((nz * invLen * 0.5 + 0.5) * 255);
      data[p + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

// ---------------------------------------------------------------------------
// Authentic Crye MultiCam Arid / Desert OCP Palette Sampling
// ---------------------------------------------------------------------------

const RGB_LIGHT_SAND = [208, 194, 162] as const;     // #D0C2A2 sunlit arid highlight
const RGB_BASE_KHAKI = [182, 162, 125] as const;     // #B6A27D primary desert khaki
const RGB_COYOTE_TAUPE = [145, 125, 92] as const;    // #917D5C mid coyote transition
const RGB_SAGE_DUST = [124, 118, 88] as const;       // #7C7658 dusty arid sage accent
const RGB_DRY_EARTH = [104, 86, 60] as const;        // #68563C deep earth blotch
const RGB_DARK_TWIG = [68, 56, 40] as const;         // #443828 crisp MultiCam dark shard

/**
 * Computes a single pixel of seamless Desert MultiCam Arid camo at UV (u, v) in [0, 1).
 * Outputs RGB into `out` array to keep pixel loops allocation-free.
 */
function sampleDesertMultiCamRgb(
  u: number,
  v: number,
  out: [number, number, number]
): void {
  // Subtle horizontal domain warp replicates authentic stretched MultiCam Arid prints
  const warpX = (periodicFbm(u, v, 3, 4, 2, 11) - 0.5) * 0.14;
  const warpY = (periodicFbm(u + 0.37, v + 0.61, 4, 4, 2, 29) - 0.5) * 0.12;
  const wu = u + warpX;
  const wv = v + warpY;

  // Base gradient wash (light sand <-> warm khaki)
  const baseGrad = periodicFbm(wu, wv, 3, 5, 3, 101);
  let r = lerp(RGB_BASE_KHAKI[0], RGB_LIGHT_SAND[0], smoothstep(0.32, 0.72, baseGrad));
  let g = lerp(RGB_BASE_KHAKI[1], RGB_LIGHT_SAND[1], smoothstep(0.32, 0.72, baseGrad));
  let b = lerp(RGB_BASE_KHAKI[2], RGB_LIGHT_SAND[2], smoothstep(0.32, 0.72, baseGrad));

  // Layer 1: Mid coyote / taupe organic patches (horizontally elongated)
  const coyoteField = periodicFbm(wu + 0.19, wv + 0.43, 4, 7, 3, 211);
  const coyoteMask = smoothstep(0.46, 0.58, coyoteField);
  r = lerp(r, RGB_COYOTE_TAUPE[0], coyoteMask * 0.88);
  g = lerp(g, RGB_COYOTE_TAUPE[1], coyoteMask * 0.88);
  b = lerp(b, RGB_COYOTE_TAUPE[2], coyoteMask * 0.88);

  // Layer 2: Dusty olive-sage undertones (subtle military OCP warmth break)
  const sageField = periodicFbm(wu + 0.53, wv + 0.17, 5, 8, 2, 307);
  const sageMask = smoothstep(0.60, 0.72, sageField);
  r = lerp(r, RGB_SAGE_DUST[0], sageMask * 0.55);
  g = lerp(g, RGB_SAGE_DUST[1], sageMask * 0.55);
  b = lerp(b, RGB_SAGE_DUST[2], sageMask * 0.55);

  // Layer 3: Crisp deep earth brown irregular islands
  const earthField = periodicFbm(wu + 0.71, wv + 0.83, 6, 9, 3, 419);
  const earthMask = smoothstep(0.56, 0.61, earthField);
  r = lerp(r, RGB_DRY_EARTH[0], earthMask * 0.86);
  g = lerp(g, RGB_DRY_EARTH[1], earthMask * 0.86);
  b = lerp(b, RGB_DRY_EARTH[2], earthMask * 0.86);

  // Layer 4: Sharp high-contrast MultiCam dark twigs/shards (signature CoD look!)
  const shardA = periodicFbm(wu + 0.11, wv + 0.67, 8, 12, 2, 541);
  const shardB = periodicFbm(u + 0.63, v + 0.29, 10, 14, 2, 613);
  const shardMask = smoothstep(0.68, 0.71, shardA * 0.65 + shardB * 0.35);
  r = lerp(r, RGB_DARK_TWIG[0], shardMask * 0.82);
  g = lerp(g, RGB_DARK_TWIG[1], shardMask * 0.82);
  b = lerp(b, RGB_DARK_TWIG[2], shardMask * 0.82);

  // Layer 5: Fine pale sand-dust flecks & dry desert breakup
  const fleckNoise = periodicFbm(u + 0.23, v + 0.41, 16, 16, 2, 733);
  const fleckMask = smoothstep(0.73, 0.78, fleckNoise);
  r = lerp(r, RGB_LIGHT_SAND[0] + 10, fleckMask * 0.5);
  g = lerp(g, RGB_LIGHT_SAND[1] + 8, fleckMask * 0.5);
  b = lerp(b, RGB_LIGHT_SAND[2] + 6, fleckMask * 0.5);

  out[0] = r;
  out[1] = g;
  out[2] = b;
}

// ---------------------------------------------------------------------------
// 1. Desert MultiCam Arid Ripstop Uniform PBR Set (512x512 seamless)
// ---------------------------------------------------------------------------

function buildDesertUniformPbr(): DesertPbrTextureSet | null {
  const size = CLOTH_TEX_SIZE;
  const albedoCanvas = makeCanvas(size, size);
  const roughCanvas = makeCanvas(size, size);
  if (!albedoCanvas || !roughCanvas) return null;

  const albedoCtx = albedoCanvas.getContext?.('2d');
  const roughCtx = roughCanvas.getContext?.('2d');
  if (!isReal2dContext(albedoCtx) || !isReal2dContext(roughCtx)) return null;

  const albedoImg = albedoCtx.createImageData(size, size);
  const roughImg = roughCtx.createImageData(size, size);
  const height = new Float32Array(size * size);
  const rgb: [number, number, number] = [0, 0, 0];

  for (let y = 0; y < size; y++) {
    const v = y / size;
    const isRipRow = (y & 7) === 0 || (y & 7) === 1;
    const rowWeave = (y & 1) === 0 ? 1 : -1;

    for (let x = 0; x < size; x++) {
      const u = x / size;
      const isRipCol = (x & 7) === 0 || (x & 7) === 1;
      const colWeave = (x & 1) === 0 ? 1 : -1;

      sampleDesertMultiCamRgb(u, v, rgb);

      // Ripstop grid reinforced threads (signature military BDU/combat shirt weave)
      const checker = rowWeave * colWeave;
      const weaveH = checker * 0.08 + (isRipRow ? 0.16 : 0) + (isRipCol ? 0.16 : 0);
      // Soft cloth crease & micro fiber variation
      const wrinkle = (periodicFbm(u, v, 4, 4, 3, 887) - 0.5) * 0.42;
      const grain = (hash2Periodic(x, y, size, 991) - 0.5) * 0.08;
      const hVal = clamp01(0.5 + weaveH + wrinkle + grain);
      height[y * size + x] = hVal;

      // Subtle micro-shading from weave & creases baked into albedo for extra depth
      const weaveShade = 1.0 + weaveH * 0.14 + wrinkle * 0.10 + grain * 0.22;
      // Very light desert dust patina settling across cloth fibers
      const dust = smoothstep(0.56, 0.9, periodicFbm(u + 0.42, v + 0.19, 6, 6, 2, 1063)) * 0.09;

      const p = (y * size + x) * 4;
      albedoImg.data[p] = Math.min(255, Math.max(0, Math.round(rgb[0] * weaveShade + dust * 225)));
      albedoImg.data[p + 1] = Math.min(255, Math.max(0, Math.round(rgb[1] * weaveShade + dust * 208)));
      albedoImg.data[p + 2] = Math.min(255, Math.max(0, Math.round(rgb[2] * weaveShade + dust * 176)));
      albedoImg.data[p + 3] = 255;

      // Matte cotton/nylon roughness kept high [0.85..0.98] so material.roughness=0.85 looks truly matte
      const roughVal = clamp01(0.92 - (isRipRow || isRipCol ? 0.04 : 0) - wrinkle * 0.06 + dust * 0.08);
      const rByte = Math.round(roughVal * 255);
      roughImg.data[p] = rByte;
      roughImg.data[p + 1] = rByte;
      roughImg.data[p + 2] = rByte;
      roughImg.data[p + 3] = 255;
    }
  }

  albedoCtx.putImageData(albedoImg, 0, 0);
  roughCtx.putImageData(roughImg, 0, 0);

  const normalCanvas = buildNormalCanvasFromHeight(height, size, 1.45);
  if (!normalCanvas) return null;

  return {
    albedoMap: configureTexture(new THREE.CanvasTexture(albedoCanvas), true, 1, 1),
    normalMap: configureTexture(new THREE.CanvasTexture(normalCanvas), false, 1, 1),
    roughnessMap: configureTexture(new THREE.CanvasTexture(roughCanvas), false, 1, 1),
  };
}

// ---------------------------------------------------------------------------
// 2. 1000D Coyote Tan Cordura + MOLLE Webbing Vest PBR Set (256x256 seamless)
// ---------------------------------------------------------------------------

function buildCoyoteCorduraPbr(): DesertPbrTextureSet | null {
  const size = GEAR_TEX_SIZE;
  const albedoCanvas = makeCanvas(size, size);
  const roughCanvas = makeCanvas(size, size);
  if (!albedoCanvas || !roughCanvas) return null;

  const albedoCtx = albedoCanvas.getContext?.('2d');
  const roughCtx = roughCanvas.getContext?.('2d');
  if (!isReal2dContext(albedoCtx) || !isReal2dContext(roughCtx)) return null;

  const albedoImg = albedoCtx.createImageData(size, size);
  const roughImg = roughCtx.createImageData(size, size);
  const height = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    // Horizontal MOLLE webbing band every 64px (24px strap, 40px gap)
    const bandPos = y % 64;
    const isMolleBand = bandPos >= 18 && bandPos <= 42;
    const isMolleEdge = bandPos === 18 || bandPos === 42;
    const isStitchRow = bandPos === 21 || bandPos === 39;

    for (let x = 0; x < size; x++) {
      const u = x / size;
      // Heavy 1000D ballistic nylon basket weave
      const basketX = Math.sin((x / 4) * Math.PI * 2);
      const basketY = Math.sin((y / 4) * Math.PI * 2);
      const corduraWeave = basketX * basketY * 0.14;
      const isStitch =
        isStitchRow && ((x % 10) < 5) ||
        (isMolleBand && (x % 32 === 0 || x % 32 === 1));

      const scuff = periodicFbm(u, v, 5, 5, 3, 1217);
      const grain = (hash2Periodic(x, y, size, 1301) - 0.5) * 0.08;

      let baseR = 132;
      let baseG = 116;
      let baseB = 86;
      if (isMolleBand) {
        baseR = 112;
        baseG = 98;
        baseB = 72;
      }
      if (isMolleEdge) {
        baseR *= 0.72;
        baseG *= 0.72;
        baseB *= 0.72;
      }
      if (isStitch) {
        baseR = 164;
        baseG = 148;
        baseB = 116;
      }

      // Edge dust wear along MOLLE webbing
      const dust = smoothstep(0.55, 0.88, scuff) * 0.12;
      const shade = 0.90 + corduraWeave * 0.25 + (scuff - 0.5) * 0.18 + grain * 0.2;

      const p = (y * size + x) * 4;
      albedoImg.data[p] = Math.min(255, Math.max(0, Math.round(baseR * shade + dust * 204)));
      albedoImg.data[p + 1] = Math.min(255, Math.max(0, Math.round(baseG * shade + dust * 188)));
      albedoImg.data[p + 2] = Math.min(255, Math.max(0, Math.round(baseB * shade + dust * 155)));
      albedoImg.data[p + 3] = 255;

      const hVal = clamp01(
        0.46 +
          (isMolleBand ? 0.18 : 0) +
          (isMolleEdge ? -0.10 : 0) +
          (isStitch ? 0.12 : 0) +
          corduraWeave +
          grain
      );
      height[y * size + x] = hVal;

      // Cordura nylon is slightly less matte than cotton cloth [0.76..0.94]
      const rByte = Math.round(clamp01(0.84 + (isMolleBand ? -0.06 : 0) + (scuff - 0.5) * 0.12) * 255);
      roughImg.data[p] = rByte;
      roughImg.data[p + 1] = rByte;
      roughImg.data[p + 2] = rByte;
      roughImg.data[p + 3] = 255;
    }
  }

  albedoCtx.putImageData(albedoImg, 0, 0);
  roughCtx.putImageData(roughImg, 0, 0);
  const normalCanvas = buildNormalCanvasFromHeight(height, size, 1.8);
  if (!normalCanvas) return null;

  return {
    albedoMap: configureTexture(new THREE.CanvasTexture(albedoCanvas), true, 1.5, 1.5),
    normalMap: configureTexture(new THREE.CanvasTexture(normalCanvas), false, 1.5, 1.5),
    roughnessMap: configureTexture(new THREE.CanvasTexture(roughCanvas), false, 1.5, 1.5),
  };
}

// ---------------------------------------------------------------------------
// 3. Matte Kevlar Ballistic Helmet Composite PBR Set (256x256 seamless)
// ---------------------------------------------------------------------------

function buildHelmetCompositePbr(): DesertPbrTextureSet | null {
  const size = GEAR_TEX_SIZE;
  const albedoCanvas = makeCanvas(size, size);
  const roughCanvas = makeCanvas(size, size);
  if (!albedoCanvas || !roughCanvas) return null;

  const albedoCtx = albedoCanvas.getContext?.('2d');
  const roughCtx = roughCanvas.getContext?.('2d');
  if (!isReal2dContext(albedoCtx) || !isReal2dContext(roughCtx)) return null;

  const albedoImg = albedoCtx.createImageData(size, size);
  const roughImg = roughCtx.createImageData(size, size);
  const height = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      // Subtle matte stipple + sprayed desert tan camo mist on ballistic shell
      const camoMist = periodicFbm(u, v, 4, 4, 3, 1453);
      const stipple = (hash2Periodic(x, y, size, 1511) - 0.5) * 0.24;
      const microScratch = smoothstep(0.86, 0.94, periodicFbm(u + 0.14, v + 0.52, 8, 2, 2, 1619)) * 0.14;

      const r = lerp(112, 156, smoothstep(0.32, 0.72, camoMist)) + microScratch * 38;
      const g = lerp(100, 140, smoothstep(0.32, 0.72, camoMist)) + microScratch * 34;
      const b = lerp(74, 108, smoothstep(0.32, 0.72, camoMist)) + microScratch * 28;

      const p = (y * size + x) * 4;
      albedoImg.data[p] = Math.min(255, Math.max(0, Math.round(r + stipple * 20)));
      albedoImg.data[p + 1] = Math.min(255, Math.max(0, Math.round(g + stipple * 18)));
      albedoImg.data[p + 2] = Math.min(255, Math.max(0, Math.round(b + stipple * 15)));
      albedoImg.data[p + 3] = 255;

      height[y * size + x] = clamp01(0.5 + stipple * 0.8 + microScratch * 0.3);

      const roughByte = Math.round(clamp01(0.76 + (camoMist - 0.5) * 0.12 - microScratch * 0.2) * 255);
      roughImg.data[p] = roughByte;
      roughImg.data[p + 1] = roughByte;
      roughImg.data[p + 2] = roughByte;
      roughImg.data[p + 3] = 255;
    }
  }

  albedoCtx.putImageData(albedoImg, 0, 0);
  roughCtx.putImageData(roughImg, 0, 0);
  const normalCanvas = buildNormalCanvasFromHeight(height, size, 1.35);
  if (!normalCanvas) return null;

  return {
    albedoMap: configureTexture(new THREE.CanvasTexture(albedoCanvas), true, 1.4, 1.4),
    normalMap: configureTexture(new THREE.CanvasTexture(normalCanvas), false, 1.4, 1.4),
    roughnessMap: configureTexture(new THREE.CanvasTexture(roughCanvas), false, 1.4, 1.4),
  };
}

// ---------------------------------------------------------------------------
// 4. Scuffed Dusty Combat Boots Leather/Suede PBR Set (256x256 seamless)
// ---------------------------------------------------------------------------

function buildBootsLeatherPbr(): DesertPbrTextureSet | null {
  const size = GEAR_TEX_SIZE;
  const albedoCanvas = makeCanvas(size, size);
  const roughCanvas = makeCanvas(size, size);
  if (!albedoCanvas || !roughCanvas) return null;

  const albedoCtx = albedoCanvas.getContext?.('2d');
  const roughCtx = roughCanvas.getContext?.('2d');
  if (!isReal2dContext(albedoCtx) || !isReal2dContext(roughCtx)) return null;

  const albedoImg = albedoCtx.createImageData(size, size);
  const roughImg = roughCtx.createImageData(size, size);
  const height = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const leatherGrain = periodicFbm(u, v, 14, 14, 2, 1787);
      const dustPatch = smoothstep(0.45, 0.85, periodicFbm(u + 0.31, v + 0.72, 4, 4, 2, 1871));
      const micro = (hash2Periodic(x, y, size, 1933) - 0.5) * 0.1;

      const r = lerp(58, 120, dustPatch * 0.55) + (leatherGrain - 0.5) * 20;
      const g = lerp(48, 102, dustPatch * 0.55) + (leatherGrain - 0.5) * 18;
      const b = lerp(38, 78, dustPatch * 0.55) + (leatherGrain - 0.5) * 15;

      const p = (y * size + x) * 4;
      albedoImg.data[p] = Math.min(255, Math.max(0, Math.round(r)));
      albedoImg.data[p + 1] = Math.min(255, Math.max(0, Math.round(g)));
      albedoImg.data[p + 2] = Math.min(255, Math.max(0, Math.round(b)));
      albedoImg.data[p + 3] = 255;

      height[y * size + x] = clamp01(0.5 + (leatherGrain - 0.5) * 0.5 + micro);

      // Matte dusty leather with subtle worn sheen
      const roughByte = Math.round(clamp01(0.68 + dustPatch * 0.22 + micro * 0.1) * 255);
      roughImg.data[p] = roughByte;
      roughImg.data[p + 1] = roughByte;
      roughImg.data[p + 2] = roughByte;
      roughImg.data[p + 3] = 255;
    }
  }

  albedoCtx.putImageData(albedoImg, 0, 0);
  roughCtx.putImageData(roughImg, 0, 0);
  const normalCanvas = buildNormalCanvasFromHeight(height, size, 1.4);
  if (!normalCanvas) return null;

  return {
    albedoMap: configureTexture(new THREE.CanvasTexture(albedoCanvas), true, 1.5, 1.5),
    normalMap: configureTexture(new THREE.CanvasTexture(normalCanvas), false, 1.5, 1.5),
    roughnessMap: configureTexture(new THREE.CanvasTexture(roughCanvas), false, 1.5, 1.5),
  };
}

/**
 * Returns the lazily created singleton Desert Soldier PBR texture library.
 * Returns null safely in environments without a real 2D canvas (e.g. Node unit tests).
 */
export function getDesertSoldierPbrLibrary(): DesertSoldierPbrLibrary | null {
  if (cachedLibrary) return cachedLibrary;
  const uniform = buildDesertUniformPbr();
  const vest = buildCoyoteCorduraPbr();
  const helmet = buildHelmetCompositePbr();
  const boots = buildBootsLeatherPbr();
  if (!uniform || !vest || !helmet || !boots) return null;
  cachedLibrary = { uniform, vest, helmet, boots };
  return cachedLibrary;
}

// ---------------------------------------------------------------------------
// Role Classification & Skin-Safe GLB Atlas Enhancement
// ---------------------------------------------------------------------------

export function classifyLowPolySoldierPart(
  meshName: string,
  matName: string
): SoldierPbrPartRole {
  const n = (meshName || '').toLowerCase();
  const m = (matName || '').toLowerCase();
  const combined = `${n} ${m}`;

  if (
    /eye|teeth|lash|hair|brow|tongue|goggle|glass|lens|visor|scope|optic|watch/.test(
      combined
    )
  ) {
    return 'preserve';
  }
  if (/skin|head|face|neck|ear|hand|palm|finger|wrist/.test(combined)) {
    return 'skin';
  }
  if (/helmet|cap|hat|beanie|beret|boonie/.test(combined)) {
    return 'helmet';
  }
  if (/boot|shoe|sole|footwear/.test(combined)) {
    return 'boots';
  }
  if (
    /vest|armor|armour|plate|carrier|rig|pack|backpack|bag|pouch|belt|holster|strap|radio|mag|knee|elbow|pad|glove/.test(
      combined
    )
  ) {
    return 'vest';
  }
  return 'uniform';
}

function isAtlasImageReady(img: unknown): img is CanvasImageSource & { width: number; height: number } {
  if (!img || typeof img !== 'object') return false;
  const anyImg = img as {
    complete?: boolean;
    naturalWidth?: number;
    naturalHeight?: number;
    width?: number;
    height?: number;
  };
  if (typeof anyImg.complete === 'boolean') {
    return anyImg.complete && (anyImg.naturalWidth ?? anyImg.width ?? 0) > 0;
  }
  return (anyImg.width ?? 0) > 0 && (anyImg.height ?? 0) > 0;
}

/**
 * Identifies warm flesh tones (face, neck, ears, hands) so desert camo never
 * paints over human skin inside a packed GLB texture atlas.
 */
function isAtlasSkinPixel(r: number, g: number, b: number): boolean {
  const rg = r - g;
  const gb = g - b;
  const rb = r - b;
  return r > 116 && rg > 20 && gb > 4 && rg >= gb * 0.65 && rb > 26 && rb < 132 && g < 226;
}

/**
 * Composites high-resolution Desert MultiCam Ripstop camo onto non-skin clothing regions
 * of an embedded GLB texture atlas while preserving 100% of baked folds, seams, pockets,
 * ambient occlusion shading, human skin, eyes, dark boots, and hardware.
 */
export function enhanceGlbAtlasWithDesertCamo(
  sourceMap: THREE.Texture,
  role: SoldierPbrPartRole,
  onReady?: () => void
): THREE.CanvasTexture | null {
  if (role === 'skin' || role === 'preserve') return null;

  const cacheKey = `${sourceMap.uuid}:${role}`;
  const existing = cachedAtlasEnhancements.get(cacheKey);
  if (existing) return existing;

  const img = sourceMap.image;
  if (!isAtlasImageReady(img)) {
    if (onReady && img && typeof img === 'object') {
      let cbs = atlasPendingCallbacks.get(img);
      if (!cbs) {
        cbs = new Set();
        atlasPendingCallbacks.set(img, cbs);
        const eventTarget = img as { addEventListener?: (t: string, fn: () => void, opts?: unknown) => void };
        if (typeof eventTarget.addEventListener === 'function') {
          eventTarget.addEventListener(
            'load',
            () => {
              const set = atlasPendingCallbacks.get(img);
              if (!set) return;
              atlasPendingCallbacks.delete(img);
              set.forEach((fn) => {
                try {
                  fn();
                } catch {
                  // Ignore callback errors
                }
              });
            },
            { once: true }
          );
        }
      }
      cbs.add(onReady);
    }
    return null;
  }

  const rawW = (img as { naturalWidth?: number; width: number }).naturalWidth || img.width;
  const rawH = (img as { naturalHeight?: number; height: number }).naturalHeight || img.height;
  // Upscale low-res atlases up to 1024px so MultiCam ripstop edges stay crisp in close-ups
  const targetSize = Math.min(
    MAX_ATLAS_ENHANCE_SIZE,
    Math.max(512, Math.max(rawW, rawH))
  );
  const w = targetSize;
  const h = targetSize;

  const canvas = makeCanvas(w, h);
  if (!canvas) return null;
  const ctx = canvas.getContext?.('2d');
  if (!isReal2dContext(ctx) || typeof ctx.drawImage !== 'function' || typeof ctx.getImageData !== 'function') {
    return null;
  }

  try {
    ctx.drawImage(img, 0, 0, w, h);
    const imgData = ctx.getImageData(0, 0, w, h);
    const data = imgData.data;
    const camoRgb: [number, number, number] = [0, 0, 0];

    for (let y = 0; y < h; y++) {
      // Repeat MultiCam cleanly 3x across UV atlas so patch scale matches real military BDUs
      const v = (y / h) * 3.0;
      const vWrap = v - Math.floor(v);
      const isRipRow = (y & 7) === 0;

      for (let x = 0; x < w; x++) {
        const p = (y * w + x) * 4;
        const a = data[p + 3];
        if (a < 16) continue;

        const r = data[p];
        const g = data[p + 1];
        const b = data[p + 2];

        // Keep human skin, dark boots/gunmetal/eyes, and bright white patches untouched
        const luma = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
        const maxC = Math.max(r, g, b);
        const minC = Math.min(r, g, b);
        const sat = maxC > 0 ? (maxC - minC) / maxC : 0;

        if (isAtlasSkinPixel(r, g, b)) continue;
        if (luma < 0.13) continue; // Keep deep black boots, soles, pupils, dark straps
        if (luma > 0.90 && sat < 0.12) continue; // Keep eye whites / crisp insignia whites

        // Luminance-preserving shading factor keeps 100% of baked artist folds, pockets & AO!
        const foldShade = Math.max(0.32, Math.min(1.42, luma * 1.48));
        const u = (x / w) * 3.0;
        const uWrap = u - Math.floor(u);
        const isRipCol = (x & 7) === 0;
        const ripMicro = isRipRow || isRipCol ? 0.94 : 1.02;

        if (role === 'boots') {
          // Slight dusty desert wear on mid-tone boot leather only
          const dust = smoothstep(0.45, 0.85, periodicFbm(uWrap, vWrap, 6, 6, 2, 1871)) * 0.22;
          data[p] = Math.min(255, Math.round(lerp(r, 128, dust)));
          data[p + 1] = Math.min(255, Math.round(lerp(g, 110, dust)));
          data[p + 2] = Math.min(255, Math.round(lerp(b, 84, dust)));
          continue;
        }

        if (role === 'helmet') {
          sampleDesertMultiCamRgb(uWrap, vWrap, camoRgb);
          // Subtle matte desert camo cover over helmet while preserving strap darkness
          const blend = smoothstep(0.16, 0.34, luma) * 0.88;
          const tr = Math.min(255, Math.round(camoRgb[0] * foldShade * 0.84));
          const tg = Math.min(255, Math.round(camoRgb[1] * foldShade * 0.83));
          const tb = Math.min(255, Math.round(camoRgb[2] * foldShade * 0.78));
          data[p] = Math.round(lerp(r, tr, blend));
          data[p + 1] = Math.round(lerp(g, tg, blend));
          data[p + 2] = Math.round(lerp(b, tb, blend));
          continue;
        }

        if (role === 'vest') {
          // Coyote tan ballistic Cordura contrast against MultiCam Arid uniform
          const corduraShade = foldShade * (((x & 3) < 2) !== ((y & 3) < 2) ? 0.96 : 1.04);
          const dust = smoothstep(0.55, 0.85, periodicFbm(uWrap, vWrap, 8, 8, 2, 1217)) * 18;
          const tr = Math.min(255, Math.round(138 * corduraShade + dust));
          const tg = Math.min(255, Math.round(120 * corduraShade + dust * 0.9));
          const tb = Math.min(255, Math.round(88 * corduraShade + dust * 0.72));
          const blend = smoothstep(0.15, 0.30, luma) * 0.86;
          data[p] = Math.round(lerp(r, tr, blend));
          data[p + 1] = Math.round(lerp(g, tg, blend));
          data[p + 2] = Math.round(lerp(b, tb, blend));
          continue;
        }

        // Default 'uniform': full Desert MultiCam Arid Ripstop blended over baked folds
        sampleDesertMultiCamRgb(uWrap, vWrap, camoRgb);
        const targetR = Math.min(255, Math.round(camoRgb[0] * foldShade * ripMicro));
        const targetG = Math.min(255, Math.round(camoRgb[1] * foldShade * ripMicro));
        const targetB = Math.min(255, Math.round(camoRgb[2] * foldShade * ripMicro));
        const camoStrength = smoothstep(0.14, 0.28, luma) * 0.92;

        data[p] = Math.round(lerp(r, targetR, camoStrength));
        data[p + 1] = Math.round(lerp(g, targetG, camoStrength));
        data[p + 2] = Math.round(lerp(b, targetB, camoStrength));
      }
    }

    ctx.putImageData(imgData, 0, 0);
  } catch {
    // Tainted cross-origin canvas or unsupported 2D op -> fall back cleanly
    return null;
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.flipY = sourceMap.flipY;
  tex.wrapS = sourceMap.wrapS;
  tex.wrapT = sourceMap.wrapT;
  tex.repeat.copy(sourceMap.repeat);
  tex.offset.copy(sourceMap.offset);
  tex.rotation = sourceMap.rotation;
  tex.center.copy(sourceMap.center);
  tex.anisotropy = DESERT_TEX_ANISOTROPY;
  tex.needsUpdate = true;

  cachedAtlasEnhancements.set(cacheKey, tex);
  return tex;
}

/**
 * Applies Call-of-Duty–grade Desert MultiCam Arid PBR textures & material calibration
 * to a single cloned soldier `MeshStandardMaterial` according to its mesh/material role.
 */
export function applyDesertPbrToStandardMaterial(
  mat: THREE.MeshStandardMaterial,
  meshName: string,
  hasOriginalAtlas: boolean,
  originalAtlasMap: THREE.Texture | null,
  onAtlasReady?: () => void
): void {
  const role = classifyLowPolySoldierPart(meshName, mat.name);
  if (role === 'skin' || role === 'preserve') {
    mat.color.setHex(0xffffff);
    mat.roughness = role === 'skin' ? 0.78 : 0.42;
    mat.metalness = role === 'skin' ? 0.02 : 0.25;
    mat.envMapIntensity = role === 'skin' ? 0.35 : 0.65;
    mat.normalMap = null;
    mat.roughnessMap = null;
    mat.needsUpdate = true;
    return;
  }

  const lib = getDesertSoldierPbrLibrary();
  const partSet = lib ? lib[role] : null;

  if (hasOriginalAtlas && originalAtlasMap) {
    const enhancedAtlas = enhanceGlbAtlasWithDesertCamo(
      originalAtlasMap,
      role,
      onAtlasReady
    );
    mat.map = enhancedAtlas ?? originalAtlasMap;
    mat.color.setHex(enhancedAtlas ? 0xffffff : 0xf0e4ce);
  } else if (partSet) {
    mat.map = partSet.albedoMap;
    mat.color.setHex(0xffffff);
  } else {
    mat.color.setHex(0xf0e4ce);
  }

  if (partSet) {
    mat.normalMap = partSet.normalMap;
    mat.roughnessMap = partSet.roughnessMap;
    if (role === 'vest') {
      mat.normalScale.set(0.95, 0.95);
      mat.roughness = 0.88;
      mat.metalness = 0.06;
      mat.envMapIntensity = 0.36;
    } else if (role === 'helmet') {
      mat.normalScale.set(0.75, 0.75);
      mat.roughness = 0.78;
      mat.metalness = 0.1;
      mat.envMapIntensity = 0.44;
    } else if (role === 'boots') {
      mat.normalScale.set(0.8, 0.8);
      mat.roughness = 0.72;
      mat.metalness = 0.14;
      mat.envMapIntensity = 0.5;
    } else {
      const nScale = hasOriginalAtlas ? 0.62 : 0.85;
      mat.normalScale.set(nScale, nScale);
      mat.roughness = 0.94;
      mat.metalness = 0.03;
      mat.envMapIntensity = 0.32;
    }
  } else {
    mat.roughness = role === 'boots' ? 0.72 : role === 'helmet' ? 0.78 : 0.85;
    mat.metalness = role === 'boots' ? 0.12 : 0.04;
    mat.envMapIntensity = 0.35;
  }

  mat.needsUpdate = true;
}
