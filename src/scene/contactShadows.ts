import * as THREE from 'three';

/** Earthy dark shadow tone (#4A4033) blended beneath grounded objects. */
export const CONTACT_SHADOW_HEX = 0x4a4033;

let sharedRadialTexture: THREE.Texture | null = null;
let sharedSoftRectTexture: THREE.Texture | null = null;
let sharedStripTexture: THREE.Texture | null = null;

function createFallbackTexture(): THREE.DataTexture {
  const data = new Uint8Array([74, 64, 51, 0]);
  const tex = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Shared radial contact shadow texture for soldiers and cylindrical props.
 * Returns a transparent 1x1 fallback in Node/headless test environments.
 */
export function getRadialContactShadowTexture(): THREE.Texture {
  if (sharedRadialTexture) return sharedRadialTexture;
  if (typeof document === 'undefined') {
    sharedRadialTexture = createFallbackTexture();
    return sharedRadialTexture;
  }

  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    sharedRadialTexture = createFallbackTexture();
    return sharedRadialTexture;
  }

  const half = size * 0.5;
  const grad = ctx.createRadialGradient(half, half, size * 0.08, half, half, half);
  grad.addColorStop(0.0, 'rgba(74, 64, 51, 0.92)');
  grad.addColorStop(0.45, 'rgba(74, 64, 51, 0.62)');
  grad.addColorStop(0.75, 'rgba(74, 64, 51, 0.24)');
  grad.addColorStop(1.0, 'rgba(74, 64, 51, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  sharedRadialTexture = tex;
  return tex;
}

/**
 * Shared soft rounded-rectangle contact shadow texture for military vehicles.
 */
export function getVehicleContactShadowTexture(): THREE.Texture {
  if (sharedSoftRectTexture) return sharedSoftRectTexture;
  if (typeof document === 'undefined') {
    sharedSoftRectTexture = createFallbackTexture();
    return sharedSoftRectTexture;
  }

  const w = 128;
  const h = 192;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    sharedSoftRectTexture = createFallbackTexture();
    return sharedSoftRectTexture;
  }

  ctx.clearRect(0, 0, w, h);

  // Soft outer underbody AO wash.
  const outer = ctx.createRadialGradient(w * 0.5, h * 0.5, w * 0.1, w * 0.5, h * 0.5, h * 0.5);
  outer.addColorStop(0.0, 'rgba(74, 64, 51, 0.78)');
  outer.addColorStop(0.55, 'rgba(74, 64, 51, 0.45)');
  outer.addColorStop(0.84, 'rgba(74, 64, 51, 0.12)');
  outer.addColorStop(1.0, 'rgba(74, 64, 51, 0.0)');
  ctx.save();
  ctx.translate(w * 0.5, h * 0.5);
  ctx.scale(0.82, 1.0);
  ctx.beginPath();
  ctx.arc(0, 0, h * 0.5, 0, Math.PI * 2);
  ctx.fillStyle = outer;
  ctx.fill();
  ctx.restore();

  // Slightly deeper inner chassis footprint.
  ctx.save();
  const bx = w * 0.2;
  const by = h * 0.15;
  const bw = w * 0.6;
  const bh = h * 0.7;
  const r = 18;
  ctx.filter = 'blur(8px)';
  ctx.fillStyle = 'rgba(74, 64, 51, 0.52)';
  ctx.beginPath();
  ctx.moveTo(bx + r, by);
  ctx.lineTo(bx + bw - r, by);
  ctx.quadraticCurveTo(bx + bw, by, bx + bw, by + r);
  ctx.lineTo(bx + bw, by + bh - r);
  ctx.quadraticCurveTo(bx + bw, by + bh, bx + bw - r, by + bh);
  ctx.lineTo(bx + r, by + bh);
  ctx.quadraticCurveTo(bx, by + bh, bx, by + bh - r);
  ctx.lineTo(bx, by + r);
  ctx.quadraticCurveTo(bx, by, bx + r, by);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  sharedSoftRectTexture = tex;
  return tex;
}

/**
 * Shared linear strip contact shadow texture for concrete T-Walls and low barriers.
 */
export function getBarrierContactShadowTexture(): THREE.Texture {
  if (sharedStripTexture) return sharedStripTexture;
  if (typeof document === 'undefined') {
    sharedStripTexture = createFallbackTexture();
    return sharedStripTexture;
  }

  const w = 128;
  const h = 64;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    sharedStripTexture = createFallbackTexture();
    return sharedStripTexture;
  }

  ctx.clearRect(0, 0, w, h);

  // Across depth (Y axis) soft fade from center under the concrete base.
  const vGrad = ctx.createLinearGradient(0, 0, 0, h);
  vGrad.addColorStop(0.0, 'rgba(74, 64, 51, 0.0)');
  vGrad.addColorStop(0.24, 'rgba(74, 64, 51, 0.34)');
  vGrad.addColorStop(0.5, 'rgba(74, 64, 51, 0.72)');
  vGrad.addColorStop(0.76, 'rgba(74, 64, 51, 0.34)');
  vGrad.addColorStop(1.0, 'rgba(74, 64, 51, 0.0)');
  ctx.fillStyle = vGrad;
  ctx.fillRect(0, 0, w, h);

  // Soft end caps along length (X axis) via destination-in mask.
  ctx.globalCompositeOperation = 'destination-in';
  const hGrad = ctx.createLinearGradient(0, 0, w, 0);
  hGrad.addColorStop(0.0, 'rgba(255, 255, 255, 0.0)');
  hGrad.addColorStop(0.12, 'rgba(255, 255, 255, 1.0)');
  hGrad.addColorStop(0.88, 'rgba(255, 255, 255, 1.0)');
  hGrad.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
  ctx.fillStyle = hGrad;
  ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = 'source-over';

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  sharedStripTexture = tex;
  return tex;
}

function makeContactShadowMaterial(
  map: THREE.Texture,
  opacity: number,
  depthBias: number
): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    map,
    transparent: true,
    opacity,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1 - depthBias,
    polygonOffsetUnits: -2 - depthBias,
    toneMapped: true,
  });
}

/**
 * Lightweight radial contact shadow mesh beneath soldier boots.
 */
export function createSoldierContactShadowMesh(radius = 0.56, opacity = 0.56): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(radius * 2, radius * 2);
  geo.rotateX(-Math.PI / 2);
  const mat = makeContactShadowMaterial(getRadialContactShadowTexture(), opacity, 1);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'soldier_contact_shadow';
  mesh.position.y = 0.025;
  mesh.renderOrder = 1;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  return mesh;
}

/**
 * Lightweight rounded underbody + tire contact shadow decal beneath vehicles.
 */
export function createVehicleContactShadowMesh(
  width: number,
  length: number,
  opacity = 0.62
): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(width, length);
  geo.rotateX(-Math.PI / 2);
  const mat = makeContactShadowMaterial(getVehicleContactShadowTexture(), opacity, 0.5);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'vehicle_contact_shadow';
  mesh.position.y = 0.032;
  mesh.renderOrder = 1;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  return mesh;
}

const sharedBarrierShadowMats = new Map<number, THREE.MeshBasicMaterial>();

function getSharedBarrierShadowMaterial(opacity: number): THREE.MeshBasicMaterial {
  const key = Math.round(opacity * 100);
  let mat = sharedBarrierShadowMats.get(key);
  if (!mat) {
    mat = makeContactShadowMaterial(getBarrierContactShadowTexture(), key / 100, 0.4);
    sharedBarrierShadowMats.set(key, mat);
  }
  return mat;
}

/**
 * Lightweight elongated contact shadow strip beneath concrete T-Walls and barriers.
 * Shares a cached material per opacity so static base merging collapses all strips into 1 draw call.
 */
export function createBarrierContactShadowMesh(
  length: number,
  depth: number,
  opacity = 0.52
): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(length, depth);
  geo.rotateX(-Math.PI / 2);
  const mat = getSharedBarrierShadowMaterial(opacity);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'barrier_contact_shadow';
  mesh.position.y = 0.028;
  mesh.renderOrder = 1;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  return mesh;
}
