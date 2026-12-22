import * as THREE from 'three';

/**
 * Exact blueprint dimensions for the AK-47 Assault Rifle (Rev 1.5).
 * Total Length: 880 mm (0.880 m) | Caliber: 7.62x39mm | Weight: 3.47 kg | Ammo: 30-rd Box Mag
 *
 * Internal model coordinate system (matches game weapon convention):
 *   - RightGrip Socket (`gripPivot`) is at EXACT (0, 0, 0) on the Bakelite pistol grip
 *   - +X = Right Axis
 *   - +Y = Up Axis
 *   - -Z = Forward Aim Axis (blueprint +Z Forward Aim Axis maps to game -Z;
 *          when mounted inside `handGripSocket.weaponMount` with Y=180°, barrel points
 *          strictly along `handGripSocket` +Z Forward Aim Axis)
 *
 * Key blueprint offsets from rear buttpad (0 mm = z +0.265):
 *   - Buttstock Pad (Shoulder Contact Anchor): z = +0.265 m (0 mm)
 *   - Wooden Buttstock Length: 245 mm (z = +0.265 m -> +0.020 m)
 *   - Pistol Grip Pivot (RightGrip Socket): z = 0.000 m (265 mm from rear)
 *   - Receiver Length: 260 mm (z = +0.020 m -> -0.240 m)
 *   - Forend Handguard Grip Zone (LeftGrip Socket): z = -0.255 m (520 mm from rear)
 *   - Barrel Length: 415 mm (z = -0.200 m -> -0.615 m)
 *   - Slant Muzzle Tip: z = -0.615 m (880 mm from rear)
 */
export const AK47_RIFLE_DIMENSIONS = {
  totalLengthM: 0.88,
  buttstockLengthM: 0.245,
  receiverLengthM: 0.26,
  barrelLengthM: 0.415,
  pistolGripFromRearM: 0.265,
  forendGripFromRearM: 0.52,
  buttstockRearZ: 0.265,
  receiverRearZ: 0.02,
  receiverFrontZ: -0.24,
  muzzleTipZ: -0.615,
  boreCenterY: 0.086,
  gasTubeCenterY: 0.114,
  topCoverY: 0.116,
  shoulderAnchor: { x: 0, y: 0.044, z: 0.262 },
  rightGrip: { x: 0, y: 0, z: 0 },
  leftHandSupportGrip: { x: -0.012, y: 0.052, z: -0.255 },
  muzzlePoint: { x: 0, y: 0.086, z: -0.615 },
  ejectionPoint: { x: 0.026, y: 0.094, z: -0.068 },
  magWellCenter: { x: 0, y: 0.036, z: -0.125 },
  topRailY: 0.122,
  topRailZ: -0.05,
} as const;

export const AK47_BLUEPRINT_MATERIALS = {
  woodHex: '#8B4513',
  woodRoughness: 0.7,
  woodMetalness: 0.04,
  bakeliteHex: '#A0522D',
  bakeliteRoughness: 0.5,
  bakeliteMetalness: 0.08,
  steelHex: '#2B2E2F',
  steelRoughness: 0.35,
  steelMetalness: 0.65,
  magazineHex: '#383E40',
  magazineRoughness: 0.45,
  magazineMetalness: 0.8,
  boltCarrierHex: '#8C9296',
  boltCarrierRoughness: 0.25,
  boltCarrierMetalness: 0.9,
} as const;

export interface AK47RifleRig {
  root: THREE.Group;
  gripPivot: THREE.Object3D;
  buttstockShoulderAnchor: THREE.Object3D;
  leftHandSupportGrip: THREE.Object3D;
  muzzlePoint: THREE.Object3D;
  ejectionPoint: THREE.Object3D;
  boltGroup: THREE.Group;
  magGroup: THREE.Group;
  topRailY: number;
  topRailZ: number;
  dispose: () => void;
}

function hash01(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function createCanvasTexture(
  width: number,
  height: number,
  isColor: boolean,
  paint: (ctx: CanvasRenderingContext2D, w: number, h: number) => void
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  paint(ctx, width, height);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Squad-grade Russian laminated plywood albedo: multi-ply amber/chestnut hardwood layers,
 * subtle cathedral grain knots, dark oil handling wear, and fine combat dings/scratches.
 */
function paintLaminatedWoodAlbedo(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  if (typeof ctx.createLinearGradient === 'function') {
    const base = ctx.createLinearGradient(0, 0, 0, h);
    base.addColorStop(0.0, '#A25420');
    base.addColorStop(0.28, '#8B4513');
    base.addColorStop(0.55, '#7A380F');
    base.addColorStop(0.78, '#934A19');
    base.addColorStop(1.0, '#5E2B0A');
    ctx.fillStyle = base;
  } else {
    ctx.fillStyle = '#8B4513';
  }
  ctx.fillRect(0, 0, w, h);

  // Subtle Russian laminated birch-ply bands (alternating light/dark shellac layers)
  for (let i = 0; i < 12; i++) {
    const yBand = (i / 12) * h;
    const bandH = h / 12;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(205, 118, 48, 0.08)' : 'rgba(42, 16, 4, 0.14)';
    ctx.fillRect(0, yBand, w, bandH * 0.55);
  }

  // Dense organic hardwood grain fibers
  for (let i = 0; i < 110; i++) {
    const yBase = (i / 110) * h;
    const r = hash01(i * 1.3);
    const dark = r < 0.52;
    ctx.strokeStyle = dark
      ? `rgba(42, 16, 4, ${0.14 + r * 0.22})`
      : `rgba(196, 114, 48, ${0.08 + (1 - r) * 0.18})`;
    ctx.lineWidth = dark ? 0.9 + (i % 4) * 0.45 : 0.7 + (i % 3) * 0.35;
    ctx.beginPath();
    for (let x = 0; x <= w; x += 6) {
      const wave =
        Math.sin((x / w) * Math.PI * 2 + i * 0.29) * 4.8 +
        Math.sin((x / w) * Math.PI * 6 + i * 0.71) * 1.9 +
        Math.sin((x / w) * Math.PI * 14 + i * 1.13) * 0.55;
      if (x === 0) ctx.moveTo(x, yBase + wave);
      else ctx.lineTo(x, yBase + wave);
    }
    ctx.stroke();
  }

  // Twin oval hardwood knots for natural non-repeating milsim realism
  if (typeof ctx.createRadialGradient === 'function') {
    const knots: Array<[number, number, number, number, number]> = [
      [w * 0.34, h * 0.36, 2.5, 0.65, 22],
      [w * 0.73, h * 0.64, 3.1, 0.58, 28],
    ];
    for (const [kx, ky, sx, sy, rad] of knots) {
      ctx.save();
      ctx.translate(kx, ky);
      ctx.scale(sx, sy);
      const grad = ctx.createRadialGradient(0, 0, 2, 0, 0, rad);
      grad.addColorStop(0, 'rgba(30, 12, 3, 0.58)');
      grad.addColorStop(0.45, 'rgba(64, 28, 8, 0.28)');
      grad.addColorStop(1, 'rgba(139, 69, 19, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, rad, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  // Fine combat wear scratches exposing slightly lighter pale birch underneath
  for (let i = 0; i < 48; i++) {
    const sx = hash01(i * 4.1 + 9) * w;
    const sy = hash01(i * 7.3 + 3) * h;
    const len = 8 + hash01(i * 2.7) * 32;
    const ang = (hash01(i * 5.9) - 0.5) * 0.45;
    ctx.strokeStyle =
      i % 3 === 0 ? 'rgba(218, 152, 86, 0.20)' : 'rgba(28, 10, 2, 0.22)';
    ctx.lineWidth = 0.6 + hash01(i) * 0.5;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(sx + Math.cos(ang) * len, sy + Math.sin(ang) * len);
    ctx.stroke();
  }
}

function paintWoodRoughness(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  // Base roughness around 0.70 (178/255), glossier shellac streaks & slightly matte worn scratches
  ctx.fillStyle = '#B2B2B2';
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 90; i++) {
    const y = (i / 90) * h;
    const v = 148 + Math.floor(hash01(i * 3.7) * 66);
    ctx.strokeStyle = `rgb(${v},${v},${v})`;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    for (let x = 0; x <= w; x += 10) {
      const wave = Math.sin((x / w) * Math.PI * 2 + i * 0.31) * 4.2;
      if (x === 0) ctx.moveTo(x, y + wave);
      else ctx.lineTo(x, y + wave);
    }
    ctx.stroke();
  }
  // Slightly oil-burnished mid grip patches
  if (typeof ctx.createRadialGradient === 'function') {
    const sheen = ctx.createRadialGradient(w * 0.52, h * 0.52, 8, w * 0.52, h * 0.52, w * 0.26);
    sheen.addColorStop(0, 'rgba(110, 110, 110, 0.45)');
    sheen.addColorStop(1, 'rgba(178, 178, 178, 0)');
    ctx.fillStyle = sheen;
    ctx.fillRect(0, 0, w, h);
  }
}

function paintBakeliteAlbedo(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  ctx.fillStyle = '#A0522D';
  ctx.fillRect(0, 0, w, h);

  // Phenolic Bakelite resin swirling mottling
  for (let i = 0; i < 220; i++) {
    const x = hash01(i * 2.1) * w;
    const y = hash01(i * 4.7) * h;
    const len = 10 + hash01(i * 1.9) * 32;
    ctx.fillStyle =
      i % 2 === 0 ? 'rgba(114, 42, 16, 0.16)' : 'rgba(208, 118, 60, 0.13)';
    ctx.fillRect(x, y, len, 3 + (i % 3));
  }

  // Deep crisp Russian AK diamond checkering
  ctx.strokeStyle = 'rgba(42, 14, 6, 0.56)';
  ctx.lineWidth = 2.0;
  const step = 11;
  for (let d = -h; d < w + h; d += step) {
    ctx.beginPath();
    ctx.moveTo(d, 0);
    ctx.lineTo(d + h, h);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(d, h);
    ctx.lineTo(d + h, 0);
    ctx.stroke();
  }
  // Subtle highlight bevel on diamond peaks
  ctx.strokeStyle = 'rgba(222, 134, 78, 0.20)';
  ctx.lineWidth = 0.8;
  for (let d = -h + 2; d < w + h; d += step) {
    ctx.beginPath();
    ctx.moveTo(d, 0);
    ctx.lineTo(d + h, h);
    ctx.stroke();
  }
}

/**
 * Squad-grade parkerized gunmetal steel: fine directional mill brushing, oil variation,
 * subtle silvered edge scuffs, and micro carbon pitting.
 */
function paintMilsimSteelAlbedo(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  baseHex: string,
  wearAmount: number
): void {
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, w, h);

  // Horizontal directional brushed steel grain
  for (let y = 0; y < h; y += 1) {
    const r = hash01(y * 0.73);
    ctx.fillStyle =
      r > 0.5
        ? `rgba(175, 188, 200, ${(r - 0.5) * 0.095})`
        : `rgba(8, 10, 12, ${(0.5 - r) * 0.14})`;
    ctx.fillRect(0, y, w, 1);
  }

  // Subtle patchy gun-oil & field dust mottling
  for (let i = 0; i < 65; i++) {
    const x = hash01(i * 3.3 + 1) * w;
    const y = hash01(i * 6.1 + 5) * h;
    const rw = 16 + hash01(i * 1.4) * 56;
    const rh = 6 + hash01(i * 2.9) * 20;
    ctx.fillStyle =
      i % 3 === 0 ? 'rgba(92, 86, 76, 0.06)' : 'rgba(18, 20, 24, 0.09)';
    ctx.fillRect(x, y, rw, rh);
  }

  // Crisp metallic handling scratches exposing brighter steel underneath
  const scratchCount = Math.floor(38 * wearAmount);
  for (let i = 0; i < scratchCount; i++) {
    const sx = hash01(i * 9.1 + 2) * w;
    const sy = hash01(i * 4.9 + 7) * h;
    const len = 5 + hash01(i * 1.7) * 28;
    const ang = (hash01(i * 8.3) - 0.5) * 0.55;
    ctx.strokeStyle =
      i % 2 === 0
        ? `rgba(172, 182, 190, ${0.14 + hash01(i) * 0.14})`
        : 'rgba(10, 12, 14, 0.25)';
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(sx + Math.cos(ang) * len, sy + Math.sin(ang) * len);
    ctx.stroke();
  }
}

function paintSteelRoughness(ctx: CanvasRenderingContext2D, w: number, h: number, baseByte: number): void {
  ctx.fillStyle = `rgb(${baseByte},${baseByte},${baseByte})`;
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 140; i++) {
    const y = hash01(i * 2.3) * h;
    const v = Math.max(30, Math.min(220, baseByte + Math.floor((hash01(i * 5.1) - 0.5) * 64)));
    ctx.fillStyle = `rgba(${v},${v},${v},0.35)`;
    ctx.fillRect(0, y, w, 2 + (i % 5));
  }
  // Shiny worn scuff lines
  for (let i = 0; i < 28; i++) {
    const x = hash01(i * 7.7) * w;
    const y = hash01(i * 3.9) * h;
    ctx.strokeStyle = 'rgba(42,42,42,0.45)';
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 12 + hash01(i) * 20, y + (hash01(i * 2) - 0.5) * 6);
    ctx.stroke();
  }
}

/**
 * Right-side stamped receiver plate with the iconic AK-47 curved selector scratch arc,
 * fire-mode Cyrillic selector notches (АВ / ОД), and brushed steel wear!
 */
function paintReceiverRightPlate(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  paintMilsimSteelAlbedo(ctx, w, h, '#2B2E2F', 1.25);

  // Subtle curved arc scraped by the steel safety selector lever
  ctx.strokeStyle = 'rgba(182, 192, 200, 0.34)';
  ctx.lineWidth = 2.0;
  ctx.beginPath();
  ctx.arc(w * 0.16, h * 0.56, h * 0.85, -0.52, -0.02);
  ctx.stroke();

  // Selector detent notch marks
  ctx.fillStyle = 'rgba(190, 198, 204, 0.42)';
  ctx.fillRect(w * 0.49, h * 0.18, 8, 3);
  ctx.fillRect(w * 0.52, h * 0.38, 8, 3);

  // Subtle Cyrillic selector stamps (АВ / ОД)
  ctx.fillStyle = 'rgba(210, 218, 224, 0.35)';
  ctx.font = 'bold 14px monospace';
  if (typeof ctx.fillText === 'function') {
    ctx.fillText('AB', w * 0.56, h * 0.24);
    ctx.fillText('OD', w * 0.58, h * 0.44);
  }
}

function paintBrushedChrome(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  ctx.fillStyle = '#8C9296';
  ctx.fillRect(0, 0, w, h);
  for (let y = 0; y < h; y += 1) {
    const r = hash01(y * 1.13);
    ctx.fillStyle =
      r > 0.5
        ? `rgba(242, 246, 250, ${(r - 0.5) * 0.28})`
        : `rgba(58, 64, 70, ${(0.5 - r) * 0.22})`;
    ctx.fillRect(0, y, w, 1);
  }
  // Subtle dark carbon fouling smear near gas piston face
  if (typeof ctx.createLinearGradient === 'function') {
    const grad = ctx.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, 'rgba(32, 30, 28, 0.0)');
    grad.addColorStop(0.75, 'rgba(32, 30, 28, 0.08)');
    grad.addColorStop(1, 'rgba(24, 22, 20, 0.35)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  }
}

function paintBumpFromLines(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  mode: 'wood' | 'checker' | 'steel'
): void {
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, w, h);
  if (mode === 'wood') {
    for (let i = 0; i < 96; i++) {
      const y = (i / 96) * h;
      ctx.strokeStyle = i % 2 === 0 ? '#505050' : '#aeaeae';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      for (let x = 0; x <= w; x += 8) {
        const wave = Math.sin((x / w) * Math.PI * 2 + i * 0.35) * 4.5;
        if (x === 0) ctx.moveTo(x, y + wave);
        else ctx.lineTo(x, y + wave);
      }
      ctx.stroke();
    }
  } else if (mode === 'checker') {
    ctx.strokeStyle = '#262626';
    ctx.lineWidth = 2.4;
    const step = 11;
    for (let d = -h; d < w + h; d += step) {
      ctx.beginPath();
      ctx.moveTo(d, 0);
      ctx.lineTo(d + h, h);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(d, h);
      ctx.lineTo(d + h, 0);
      ctx.stroke();
    }
  } else {
    for (let y = 0; y < h; y += 2) {
      const v = 110 + Math.floor(hash01(y * 0.91) * 36);
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(0, y, w, 1);
    }
  }
}

/**
 * Builds the Squad-grade procedural 3D AK-47 Assault Rifle (Rev 1.5, 880 mm, 1:1 metric scale):
 *   1. Laminated Wooden Buttstock with ribbed steel buttplate, trapdoor hatch, dual screws, sling swivel & tang rivets
 *   2. Stamped Blued-Steel Receiver with Cyrillic selector scratch arc, rivet array, magwell dimples, dust cover ribs & left dovetail rail
 *   3. Brushed Chrome Bolt Carrier with carbon-tipped edge & bent charging handle knob (animated on fire/reload)
 *   4. Diamond-Checkered Bakelite Pistol Grip with steel ferrule & bottom grip screw cap (exact pivot 0,0,0)
 *   5. Beveled Trigger Guard, Curved Trigger Shoe, Selector Stop & Riveted Magazine Release Paddle
 *   6. Curved 30-Round Dark Matte Steel Magazine with 5 stamped ribs, rear weld seam, locking lugs, floorplate & visible brass 7.62×39mm cartridge
 *   7. Heavy Rear Tangent Sight Block with cross-pins, numbered elevation ramp, sliding collar, V-notch & upper handguard lock lever
 *   8. Sculpted Upper/Lower Laminated Wood Handguards with recessed twin cooling vents, crimped steel ferrules & retaining latch
 *   9. Gas Tube, 45° Cross-Pinned Gas Block, Bayonet Lug, Stepped 415 mm Barrel, Cleaning Rod, Hooded Winged Front Sight & Slant Muzzle Brake
 */
export function createAK47Rifle(options?: { name?: string }): AK47RifleRig {
  const root = new THREE.Group();
  root.name = options?.name ?? 'AK47Rifle';

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };
  const trackTex = (t: THREE.CanvasTexture | null): THREE.CanvasTexture | null => {
    if (t) textures.push(t);
    return t;
  };

  const addMesh = (
    parent: THREE.Object3D,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    x = 0,
    y = 0,
    z = 0,
    rx = 0,
    ry = 0,
    rz = 0
  ): THREE.Mesh => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.rotation.set(rx, ry, rz);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    parent.add(mesh);
    return mesh;
  };

  // --- Squad-Grade Multi-Channel Procedural PBR Textures ---
  const woodMap = trackTex(createCanvasTexture(512, 256, true, paintLaminatedWoodAlbedo));
  const woodRough = trackTex(createCanvasTexture(512, 256, false, paintWoodRoughness));
  const woodBump = trackTex(createCanvasTexture(512, 256, false, (c, w, h) => paintBumpFromLines(c, w, h, 'wood')));

  const bakeliteMap = trackTex(createCanvasTexture(256, 256, true, paintBakeliteAlbedo));
  const bakeliteBump = trackTex(createCanvasTexture(256, 256, false, (c, w, h) => paintBumpFromLines(c, w, h, 'checker')));

  const steelMap = trackTex(createCanvasTexture(512, 256, true, (c, w, h) => paintMilsimSteelAlbedo(c, w, h, '#2B2E2F', 1.0)));
  const steelRough = trackTex(createCanvasTexture(512, 256, false, (c, w, h) => paintSteelRoughness(c, w, h, 92)));
  const steelBump = trackTex(createCanvasTexture(256, 128, false, (c, w, h) => paintBumpFromLines(c, w, h, 'steel')));
  const receiverRightMap = trackTex(createCanvasTexture(512, 128, true, paintReceiverRightPlate));

  const magMap = trackTex(createCanvasTexture(256, 512, true, (c, w, h) => paintMilsimSteelAlbedo(c, w, h, '#383E40', 1.2)));
  const magRough = trackTex(createCanvasTexture(256, 512, false, (c, w, h) => paintSteelRoughness(c, w, h, 118)));

  const boltMap = trackTex(createCanvasTexture(256, 64, true, paintBrushedChrome));

  // --- Exact Blueprint Rev 1.5 PBR Materials ---
  const woodMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: woodMap ? 0xffffff : 0x8b4513,
      map: woodMap ?? undefined,
      roughnessMap: woodRough ?? undefined,
      bumpMap: woodBump ?? undefined,
      bumpScale: 0.0028,
      roughness: AK47_BLUEPRINT_MATERIALS.woodRoughness,
      metalness: AK47_BLUEPRINT_MATERIALS.woodMetalness,
    })
  );

  const bakeliteMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: bakeliteMap ? 0xffffff : 0xa0522d,
      map: bakeliteMap ?? undefined,
      bumpMap: bakeliteBump ?? undefined,
      bumpScale: 0.0036,
      roughness: AK47_BLUEPRINT_MATERIALS.bakeliteRoughness,
      metalness: AK47_BLUEPRINT_MATERIALS.bakeliteMetalness,
    })
  );

  const steelMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: steelMap ? 0xffffff : 0x2b2e2f,
      map: steelMap ?? undefined,
      roughnessMap: steelRough ?? undefined,
      bumpMap: steelBump ?? undefined,
      bumpScale: 0.001,
      roughness: AK47_BLUEPRINT_MATERIALS.steelRoughness,
      metalness: AK47_BLUEPRINT_MATERIALS.steelMetalness,
    })
  );

  const receiverRightMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: receiverRightMap ? 0xffffff : 0x2b2e2f,
      map: receiverRightMap ?? undefined,
      roughnessMap: steelRough ?? undefined,
      roughness: 0.34,
      metalness: 0.68,
    })
  );

  const darkTrimMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x191c1e,
      roughnessMap: steelRough ?? undefined,
      roughness: 0.44,
      metalness: 0.76,
    })
  );

  const edgeWearMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x676f74,
      roughness: 0.28,
      metalness: 0.88,
    })
  );

  const magMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: magMap ? 0xffffff : 0x383e40,
      map: magMap ?? undefined,
      roughnessMap: magRough ?? undefined,
      bumpMap: steelBump ?? undefined,
      bumpScale: 0.0012,
      roughness: AK47_BLUEPRINT_MATERIALS.magazineRoughness,
      metalness: AK47_BLUEPRINT_MATERIALS.magazineMetalness,
    })
  );

  const boltChromeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: boltMap ? 0xffffff : 0x8c9296,
      map: boltMap ?? undefined,
      roughness: AK47_BLUEPRINT_MATERIALS.boltCarrierRoughness,
      metalness: AK47_BLUEPRINT_MATERIALS.boltCarrierMetalness,
    })
  );

  const brassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xb58d3d,
      roughness: 0.28,
      metalness: 0.92,
    })
  );

  const copperBulletMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xb86f3e,
      roughness: 0.26,
      metalness: 0.9,
    })
  );

  const boreDarkMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x090a0b,
      roughness: 0.94,
      metalness: 0.08,
    })
  );

  // --- Helper: side-profile extrusion rotated so shape (+X = forward -Z, +Y = up) ---
  const createSideExtrude = (
    shape: THREE.Shape,
    width: number,
    bevelThickness = 0.0025,
    bevelSize = 0.002,
    bevelSegments = 3
  ): THREE.ExtrudeGeometry => {
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: width,
      bevelEnabled: bevelThickness > 0 && bevelSize > 0,
      bevelThickness,
      bevelSize,
      bevelSegments,
      curveSegments: 20,
    });
    geo.translate(0, 0, -width * 0.5);
    geo.rotateY(Math.PI * 0.5);
    const pos = geo.attributes.position;
    const uv = geo.attributes.uv;
    for (let i = 0; i < pos.count; i++) {
      const z = pos.getZ(i);
      const y = pos.getY(i);
      uv.setXY(i, (z + 0.3) * 2.2, (y + 0.1) * 5.0);
    }
    uv.needsUpdate = true;
    return trackGeo(geo);
  };

  // --- Rig Anchors (exact Rev 1.5 blueprint positions) ---
  const gripPivot = new THREE.Object3D();
  gripPivot.name = 'RightGripSocket';
  gripPivot.position.set(0, 0, 0);
  root.add(gripPivot);

  const buttstockShoulderAnchor = new THREE.Object3D();
  buttstockShoulderAnchor.name = 'ButtstockShoulderAnchor';
  buttstockShoulderAnchor.position.set(
    AK47_RIFLE_DIMENSIONS.shoulderAnchor.x,
    AK47_RIFLE_DIMENSIONS.shoulderAnchor.y,
    AK47_RIFLE_DIMENSIONS.shoulderAnchor.z
  );
  root.add(buttstockShoulderAnchor);

  const leftHandSupportGrip = new THREE.Object3D();
  leftHandSupportGrip.name = 'LeftGripSocket';
  leftHandSupportGrip.position.set(
    AK47_RIFLE_DIMENSIONS.leftHandSupportGrip.x,
    AK47_RIFLE_DIMENSIONS.leftHandSupportGrip.y,
    AK47_RIFLE_DIMENSIONS.leftHandSupportGrip.z
  );
  root.add(leftHandSupportGrip);

  const muzzlePoint = new THREE.Object3D();
  muzzlePoint.name = 'MuzzleSocket';
  muzzlePoint.position.set(
    AK47_RIFLE_DIMENSIONS.muzzlePoint.x,
    AK47_RIFLE_DIMENSIONS.muzzlePoint.y,
    AK47_RIFLE_DIMENSIONS.muzzlePoint.z
  );
  root.add(muzzlePoint);

  const ejectionPoint = new THREE.Object3D();
  ejectionPoint.name = 'EjectionSocket';
  ejectionPoint.position.set(
    AK47_RIFLE_DIMENSIONS.ejectionPoint.x,
    AK47_RIFLE_DIMENSIONS.ejectionPoint.y,
    AK47_RIFLE_DIMENSIONS.ejectionPoint.z
  );
  root.add(ejectionPoint);

  // =========================================================================
  // 1. LAMINATED WOODEN BUTTSTOCK (245 mm: z=+0.265 -> +0.020)
  // =========================================================================
  const stockShape = new THREE.Shape();
  stockShape.moveTo(-0.258, -0.026);
  stockShape.lineTo(-0.260, 0.068);
  stockShape.quadraticCurveTo(-0.155, 0.082, -0.018, 0.092);
  stockShape.lineTo(-0.018, 0.048);
  stockShape.quadraticCurveTo(-0.105, 0.028, -0.258, -0.026);
  addMesh(root, createSideExtrude(stockShape, 0.032, 0.0045, 0.0032, 4), woodMat, 0, 0, 0);

  // Contoured steel buttplate with ribbed grip ridges + cleaning kit trapdoor hatch
  const plateShape = new THREE.Shape();
  plateShape.moveTo(-0.265, -0.028);
  plateShape.lineTo(-0.265, 0.070);
  plateShape.lineTo(-0.255, 0.070);
  plateShape.lineTo(-0.255, -0.027);
  plateShape.closePath();
  addMesh(root, createSideExtrude(plateShape, 0.0345, 0.002, 0.0016, 2), darkTrimMat, 0, 0, 0);

  const buttRibGeo = trackGeo(new THREE.BoxGeometry(0.030, 0.0025, 0.0022));
  for (let i = 0; i < 6; i++) {
    addMesh(root, buttRibGeo, edgeWearMat, 0, -0.018 + i * 0.016, 0.2666);
  }
  // Cleaning kit circular trapdoor hatch in middle of buttplate
  addMesh(
    root,
    trackGeo(new THREE.CylinderGeometry(0.0085, 0.0085, 0.0025, 14)),
    boreDarkMat,
    0,
    0.022,
    0.2664,
    Math.PI * 0.5,
    0,
    0
  );
  // Dual slotted buttplate screws
  const screwGeo = trackGeo(new THREE.CylinderGeometry(0.0034, 0.0034, 0.003, 10));
  addMesh(root, screwGeo, boltChromeMat, 0, 0.056, 0.2665, Math.PI * 0.5, 0, 0);
  addMesh(root, screwGeo, boltChromeMat, 0, -0.012, 0.2665, Math.PI * 0.5, 0, 0);

  // Rear sling swivel base + pivoted rectangular wire loop + rivet
  addMesh(root, trackGeo(new THREE.BoxGeometry(0.017, 0.006, 0.026)), darkTrimMat, 0, -0.019, 0.228, -0.28, 0, 0);
  const swivelLoopGeo = trackGeo(new THREE.TorusGeometry(0.0088, 0.0019, 8, 18));
  addMesh(root, swivelLoopGeo, edgeWearMat, 0, -0.027, 0.226, 0.25, Math.PI * 0.5, 0);

  // Receiver rear tang band + dual vertical stock tang screws
  addMesh(root, trackGeo(new THREE.BoxGeometry(0.019, 0.0045, 0.042)), steelMat, 0, 0.091, 0.038, -0.09, 0, 0);
  addMesh(root, trackGeo(new THREE.CylinderGeometry(0.0028, 0.0028, 0.004, 8)), boltChromeMat, 0, 0.093, 0.030);
  addMesh(root, trackGeo(new THREE.CylinderGeometry(0.0028, 0.0028, 0.004, 8)), boltChromeMat, 0, 0.090, 0.050);

  // =========================================================================
  // 2. STAMPED BLUED-STEEL RECEIVER (Squad-level rivets, scratch arc, bevels)
  // =========================================================================
  const receiverGeo = trackGeo(new THREE.BoxGeometry(0.034, 0.048, 0.208));
  addMesh(root, receiverGeo, steelMat, 0, 0.072, -0.084);

  // Right-side stamped receiver plate displaying the iconic curved safety scratch arc + AB/OD stamps
  addMesh(
    root,
    trackGeo(new THREE.PlaneGeometry(0.204, 0.045)),
    receiverRightMat,
    0.0172,
    0.072,
    -0.084,
    0,
    Math.PI * 0.5,
    0
  );

  // Recessed magwell stiffening dimples with beveled rim
  const dimpleGeo = trackGeo(new THREE.BoxGeometry(0.003, 0.011, 0.024));
  addMesh(root, dimpleGeo, boreDarkMat, 0.0168, 0.068, -0.125);
  addMesh(root, dimpleGeo, boreDarkMat, -0.0168, 0.068, -0.125);
  const dimpleRimGeo = trackGeo(new THREE.BoxGeometry(0.0014, 0.013, 0.026));
  addMesh(root, dimpleRimGeo, edgeWearMat, 0.0174, 0.068, -0.125);
  addMesh(root, dimpleRimGeo, edgeWearMat, -0.0174, 0.068, -0.125);

  // Front trunnion collar block & authentic AKM rivet cluster + FCG axis pins
  addMesh(root, trackGeo(new THREE.BoxGeometry(0.0365, 0.050, 0.038)), steelMat, 0, 0.074, -0.175);
  const rivetGeo = trackGeo(new THREE.SphereGeometry(0.0026, 10, 8));
  const pinGeo = trackGeo(new THREE.CylinderGeometry(0.0025, 0.0025, 0.037, 10));
  const rivetCoords: Array<[number, number]> = [
    [0.088, -0.162], [0.062, -0.162], [0.088, -0.180], [0.062, -0.180], [0.075, -0.171],
    [0.086, 0.006], [0.060, 0.006], [0.086, -0.008],
    [0.059, -0.048], [0.059, -0.092], [0.071, -0.040],
  ];
  for (const [ry, rz] of rivetCoords) {
    addMesh(root, rivetGeo, darkTrimMat, 0.0173, ry, rz);
    addMesh(root, rivetGeo, darkTrimMat, -0.0173, ry, rz);
  }
  // Cross-receiver trigger/hammer steel axis pins
  addMesh(root, pinGeo, edgeWearMat, 0, 0.061, -0.056, 0, 0, Math.PI * 0.5);
  addMesh(root, pinGeo, edgeWearMat, 0, 0.061, -0.098, 0, 0, Math.PI * 0.5);

  // Lower magwell dust skirt flange
  addMesh(root, trackGeo(new THREE.BoxGeometry(0.0355, 0.005, 0.086)), darkTrimMat, 0, 0.047, -0.125);

  // Ribbed Stamped Top Dust Cover (smooth rounded crown curving into rear button)
  const dustShape = new THREE.Shape();
  dustShape.moveTo(-0.018, 0.095);
  dustShape.lineTo(0.165, 0.095);
  dustShape.lineTo(0.165, 0.112);
  dustShape.quadraticCurveTo(0.055, 0.119, -0.008, 0.104);
  dustShape.lineTo(-0.018, 0.095);
  addMesh(root, createSideExtrude(dustShape, 0.031, 0.0048, 0.0032, 4), steelMat, 0, 0, 0);

  // 4 Raised stamped dust cover ribs with subtle metallic top sheen
  const ribGeo = trackGeo(new THREE.BoxGeometry(0.036, 0.0028, 0.0065));
  const ribHighlightGeo = trackGeo(new THREE.BoxGeometry(0.026, 0.0008, 0.0025));
  for (let i = 0; i < 4; i++) {
    const rz = -0.014 - i * 0.031;
    addMesh(root, ribGeo, darkTrimMat, 0, 0.115, rz);
    addMesh(root, ribHighlightGeo, edgeWearMat, 0, 0.1168, rz);
  }
  // Rear recoil spring release button & locking shroud
  addMesh(root, trackGeo(new THREE.BoxGeometry(0.011, 0.010, 0.014)), darkTrimMat, 0, 0.098, 0.022);
  addMesh(root, trackGeo(new THREE.BoxGeometry(0.009, 0.003, 0.006)), edgeWearMat, 0, 0.102, 0.026);

  // Detailed Right-Side Safety / Fire Selector Lever (+X)
  addMesh(root, trackGeo(new THREE.BoxGeometry(0.0032, 0.0115, 0.096)), darkTrimMat, 0.0192, 0.074, -0.059, -0.06, 0, 0);
  addMesh(
    root,
    trackGeo(new THREE.CylinderGeometry(0.0056, 0.0056, 0.0055, 14)),
    darkTrimMat,
    0.0192,
    0.071,
    -0.014,
    0,
    0,
    Math.PI * 0.5
  );
  // Selector finger shelf lip & notch detent
  addMesh(root, trackGeo(new THREE.BoxGeometry(0.0085, 0.0055, 0.018)), edgeWearMat, 0.0222, 0.075, -0.102);

  // Authentic Left-Side Warsaw Pact Optic Dovetail Rail (-X) with 3 steel rivets
  addMesh(root, trackGeo(new THREE.BoxGeometry(0.0052, 0.0145, 0.092)), darkTrimMat, -0.0192, 0.067, -0.048);
  addMesh(root, trackGeo(new THREE.BoxGeometry(0.0028, 0.004, 0.092)), edgeWearMat, -0.0206, 0.073, -0.048);
  for (let i = 0; i < 3; i++) {
    addMesh(root, rivetGeo, edgeWearMat, -0.0218, 0.067, -0.022 - i * 0.026);
  }

  // Dark recessed ejection port cutout
  addMesh(root, trackGeo(new THREE.BoxGeometry(0.004, 0.0165, 0.084)), boreDarkMat, 0.0172, 0.094, -0.078);

  // =========================================================================
  // 3. BRUSHED CHROME BOLT CARRIER & BENT CHARGING HANDLE (#8C9296, Animated)
  // =========================================================================
  const boltGroup = new THREE.Group();
  boltGroup.name = 'AK47BoltCarrier';
  root.add(boltGroup);

  addMesh(boltGroup, trackGeo(new THREE.BoxGeometry(0.013, 0.014, 0.080)), boltChromeMat, 0.016, 0.094, -0.078);
  // Machined lightning groove along visible bolt carrier face
  addMesh(boltGroup, trackGeo(new THREE.BoxGeometry(0.003, 0.0045, 0.052)), darkTrimMat, 0.022, 0.094, -0.072);
  // Bent charging handle stem + tapered fluted knob
  addMesh(boltGroup, trackGeo(new THREE.BoxGeometry(0.023, 0.0075, 0.011)), boltChromeMat, 0.029, 0.093, -0.092);
  addMesh(boltGroup, trackGeo(new THREE.CylinderGeometry(0.0062, 0.0046, 0.013, 14)), boltChromeMat, 0.0395, 0.099, -0.092, 0, 0, -0.22);

  // =========================================================================
  // 4. DIAMOND-CHECKERED BAKELITE PISTOL GRIP (#A0522D, Pivot at exact 0,0,0)
  // =========================================================================
  const gripShape = new THREE.Shape();
  gripShape.moveTo(-0.002, 0.048);
  gripShape.lineTo(0.030, 0.048);
  gripShape.lineTo(0.000, -0.056);
  gripShape.quadraticCurveTo(-0.018, -0.065, -0.036, -0.054);
  gripShape.lineTo(-0.002, 0.048);
  addMesh(root, createSideExtrude(gripShape, 0.025, 0.004, 0.0032, 4), bakeliteMat, 0, 0, 0);

  // Beveled top steel ferrule collar + bottom grip plate + hex screw
  addMesh(root, trackGeo(new THREE.BoxGeometry(0.028, 0.0065, 0.038)), darkTrimMat, 0, 0.046, -0.014);
  addMesh(root, trackGeo(new THREE.BoxGeometry(0.0245, 0.0065, 0.033)), darkTrimMat, 0, -0.058, 0.018, -0.34, 0, 0);
  addMesh(root, trackGeo(new THREE.CylinderGeometry(0.0032, 0.0032, 0.003, 6)), boltChromeMat, 0, -0.061, 0.019, -0.34, 0, 0);

  // =========================================================================
  // 5. BEVELED TRIGGER GUARD, CURVED TRIGGER & MAGAZINE RELEASE PADDLE
  // =========================================================================
  addMesh(root, trackGeo(new THREE.BoxGeometry(0.016, 0.0035, 0.066)), darkTrimMat, 0, 0.0465, -0.060);
  addMesh(root, trackGeo(new THREE.BoxGeometry(0.014, 0.034, 0.0045)), darkTrimMat, 0, 0.032, -0.082, 0.25, 0, 0);
  addMesh(root, trackGeo(new THREE.BoxGeometry(0.014, 0.0045, 0.052)), darkTrimMat, 0, 0.015, -0.058);
  addMesh(root, trackGeo(new THREE.BoxGeometry(0.014, 0.032, 0.0045)), darkTrimMat, 0, 0.032, -0.032);

  // Curved brushed-steel trigger blade
  const trigShape = new THREE.Shape();
  trigShape.moveTo(0.044, 0.048);
  trigShape.quadraticCurveTo(0.050, 0.033, 0.042, 0.022);
  trigShape.lineTo(0.037, 0.023);
  trigShape.quadraticCurveTo(0.044, 0.033, 0.039, 0.048);
  trigShape.closePath();
  addMesh(root, createSideExtrude(trigShape, 0.0065, 0.0012, 0.001, 2), edgeWearMat, 0, 0, 0);

  // Magazine release paddle + housing ears + cross-pin
  addMesh(root, trackGeo(new THREE.BoxGeometry(0.013, 0.025, 0.0042)), darkTrimMat, 0, 0.034, -0.089, -0.18, 0, 0);
  addMesh(root, trackGeo(new THREE.CylinderGeometry(0.002, 0.002, 0.018, 8)), edgeWearMat, 0, 0.042, -0.088, 0, 0, Math.PI * 0.5);

  // =========================================================================
  // 6. CURVED 30-ROUND STEEL MAGAZINE (#383E40, Ribs, Lugs, Weld Seam & Brass Round)
  // =========================================================================
  const magGroup = new THREE.Group();
  magGroup.name = 'AK47CurvedMagazine';
  magGroup.position.set(0, 0.046, -0.125);
  root.add(magGroup);

  const magShape = new THREE.Shape();
  magShape.moveTo(-0.034, 0.012);
  magShape.lineTo(0.034, 0.012);
  magShape.quadraticCurveTo(0.056, -0.072, 0.132, -0.150);
  magShape.lineTo(0.074, -0.178);
  magShape.quadraticCurveTo(-0.004, -0.098, -0.034, 0.012);
  const magBody = addMesh(
    magGroup,
    createSideExtrude(magShape, 0.025, 0.003, 0.0022, 3),
    magMat,
    0,
    0,
    0
  );
  magBody.name = 'AK47MagBody';

  // 5 Crisp stamped side reinforcement ribs with worn edge accents
  const ribCurvePts: Array<[number, number, number]> = [
    [-0.032, -0.018, 0.18],
    [-0.042, -0.052, 0.34],
    [-0.058, -0.088, 0.50],
    [-0.080, -0.122, 0.64],
    [-0.102, -0.148, 0.72],
  ];
  const magRibGeo = trackGeo(new THREE.BoxGeometry(0.0298, 0.0058, 0.056));
  for (const [mz, my, rx] of ribCurvePts) {
    addMesh(magGroup, magRibGeo, darkTrimMat, 0, my, mz, rx, 0, 0);
  }
  // Vertical rear locking spine seam + front steel locking lug
  addMesh(magGroup, trackGeo(new THREE.BoxGeometry(0.007, 0.012, 0.008)), edgeWearMat, 0, 0.006, 0.035);
  addMesh(magGroup, trackGeo(new THREE.BoxGeometry(0.012, 0.009, 0.010)), edgeWearMat, 0, 0.002, -0.038);
  // Thick flared bottom floorplate + locking detent button
  addMesh(magGroup, trackGeo(new THREE.BoxGeometry(0.030, 0.009, 0.069)), darkTrimMat, 0, -0.166, -0.104, 0.44, 0, 0);
  addMesh(magGroup, trackGeo(new THREE.CylinderGeometry(0.0032, 0.0032, 0.005, 8)), edgeWearMat, 0, -0.171, -0.108, 0.44, 0, 0);

  // Gleaming 7.62×39mm brass case & copper bullet tucked visibly inside feed lips!
  addMesh(magGroup, trackGeo(new THREE.CylinderGeometry(0.0046, 0.0052, 0.036, 10)), brassMat, 0, 0.013, 0.002, Math.PI * 0.5, 0, 0);
  addMesh(magGroup, trackGeo(new THREE.ConeGeometry(0.0044, 0.018, 10)), copperBulletMat, 0, 0.013, -0.024, -Math.PI * 0.5, 0, 0);

  // =========================================================================
  // 7. HEAVY REAR TANGENT SIGHT BLOCK (Cross-pins, ramp, slider & handguard latch)
  // =========================================================================
  const rsbShape = new THREE.Shape();
  rsbShape.moveTo(0.180, 0.072);
  rsbShape.lineTo(0.232, 0.072);
  rsbShape.lineTo(0.228, 0.124);
  rsbShape.lineTo(0.194, 0.124);
  rsbShape.lineTo(0.180, 0.112);
  rsbShape.closePath();
  addMesh(root, createSideExtrude(rsbShape, 0.0285, 0.002, 0.0016, 2), steelMat, 0, 0, 0);

  // Cross-pins securing sight block to barrel
  addMesh(root, trackGeo(new THREE.CylinderGeometry(0.002, 0.002, 0.031, 8)), edgeWearMat, 0, 0.088, -0.205, 0, 0, Math.PI * 0.5);
  // Numbered tangent rear sight leaf, sliding collar & V-notch ears
  addMesh(root, trackGeo(new THREE.BoxGeometry(0.0155, 0.006, 0.046)), darkTrimMat, 0, 0.126, -0.205, 0.06, 0, 0);
  addMesh(root, trackGeo(new THREE.BoxGeometry(0.0185, 0.0065, 0.010)), edgeWearMat, 0, 0.127, -0.214);
  addMesh(root, trackGeo(new THREE.BoxGeometry(0.005, 0.0075, 0.008)), darkTrimMat, 0.0055, 0.130, -0.188);
  addMesh(root, trackGeo(new THREE.BoxGeometry(0.005, 0.0075, 0.008)), darkTrimMat, -0.0055, 0.130, -0.188);
  // Upper gas tube locking lever on right side (+X)
  addMesh(root, trackGeo(new THREE.BoxGeometry(0.004, 0.018, 0.008)), edgeWearMat, 0.016, 0.114, -0.222, 0.35, 0, 0);

  // =========================================================================
  // 8. SCULPTED LAMINATED WOOD HANDGUARDS (Twin vents, crimped ferrules & latch)
  // =========================================================================
  const lhgShape = new THREE.Shape();
  lhgShape.moveTo(0.190, 0.056);
  lhgShape.lineTo(0.342, 0.062);
  lhgShape.lineTo(0.342, 0.094);
  lhgShape.lineTo(0.190, 0.094);
  lhgShape.closePath();
  addMesh(root, createSideExtrude(lhgShape, 0.032, 0.0065, 0.0048, 4), woodMat, 0, 0, 0);

  // Recessed dark cooling vent slots (left & right pill cutouts)
  const ventGeo = trackGeo(new THREE.BoxGeometry(0.0412, 0.0078, 0.048));
  addMesh(root, ventGeo, boreDarkMat, 0, 0.088, -0.268);
  // Stamped steel retaining ferrules + right-side latch lever
  addMesh(root, trackGeo(new THREE.BoxGeometry(0.0365, 0.0385, 0.0125)), darkTrimMat, 0, 0.078, -0.346);
  addMesh(root, trackGeo(new THREE.BoxGeometry(0.0365, 0.0365, 0.0085)), darkTrimMat, 0, 0.078, -0.188);
  addMesh(root, trackGeo(new THREE.BoxGeometry(0.005, 0.011, 0.014)), edgeWearMat, 0.0195, 0.078, -0.344);

  // Rounded laminated upper wooden gas tube cover
  const uhgGeo = trackGeo(new THREE.CylinderGeometry(0.0148, 0.0148, 0.116, 18));
  addMesh(root, uhgGeo, woodMat, 0, 0.112, -0.282, Math.PI * 0.5, 0, 0);
  addMesh(root, trackGeo(new THREE.BoxGeometry(0.030, 0.003, 0.120)), boreDarkMat, 0, 0.099, -0.282);

  // Crimped steel gas tube ferrule collars
  const ferruleRingGeo = trackGeo(new THREE.CylinderGeometry(0.0162, 0.0162, 0.0125, 18));
  addMesh(root, ferruleRingGeo, darkTrimMat, 0, 0.112, -0.222, Math.PI * 0.5, 0, 0);
  addMesh(root, ferruleRingGeo, darkTrimMat, 0, 0.112, -0.340, Math.PI * 0.5, 0, 0);

  // =========================================================================
  // 9. GAS SYSTEM, STEPPED 415 mm BARREL, CLEANING ROD, FRONT SIGHT & SLANT BRAKE
  // =========================================================================
  addMesh(
    root,
    trackGeo(new THREE.CylinderGeometry(0.0098, 0.0098, 0.068, 16)),
    steelMat,
    0,
    AK47_RIFLE_DIMENSIONS.gasTubeCenterY,
    -0.365,
    Math.PI * 0.5,
    0,
    0
  );

  // 45° Angled Gas Block with dual cross-pins & gas vent ports
  const gbShape = new THREE.Shape();
  gbShape.moveTo(0.382, 0.072);
  gbShape.lineTo(0.422, 0.072);
  gbShape.lineTo(0.408, 0.124);
  gbShape.lineTo(0.382, 0.124);
  gbShape.closePath();
  addMesh(root, createSideExtrude(gbShape, 0.0205, 0.002, 0.0016, 2), steelMat, 0, 0, 0);
  addMesh(root, trackGeo(new THREE.CylinderGeometry(0.0018, 0.0018, 0.025, 8)), edgeWearMat, 0, 0.088, -0.392, 0, 0, Math.PI * 0.5);
  addMesh(root, trackGeo(new THREE.CylinderGeometry(0.0018, 0.0018, 0.025, 8)), edgeWearMat, 0, 0.088, -0.412, 0, 0, Math.PI * 0.5);

  // Front sling swivel loop on LEFT side (-X) of handguard retainer
  addMesh(root, swivelLoopGeo, edgeWearMat, -0.0225, 0.076, -0.346, 0.15, 0, 0.15);

  // Machined T-slot bayonet lug under gas block
  addMesh(root, trackGeo(new THREE.BoxGeometry(0.012, 0.012, 0.028)), darkTrimMat, 0, 0.067, -0.412);
  addMesh(root, trackGeo(new THREE.BoxGeometry(0.015, 0.004, 0.020)), edgeWearMat, 0, 0.062, -0.412);

  // Stepped Heavy 415 mm Gunmetal Blued Steel Barrel (chamber swell + main tube)
  const barrelLen = 0.395;
  addMesh(
    root,
    trackGeo(new THREE.CylinderGeometry(0.0112, 0.012, 0.068, 18)),
    darkTrimMat,
    0,
    AK47_RIFLE_DIMENSIONS.boreCenterY,
    -0.234,
    Math.PI * 0.5,
    0,
    0
  );
  addMesh(
    root,
    trackGeo(new THREE.CylinderGeometry(0.0086, 0.0102, barrelLen, 20)),
    steelMat,
    0,
    AK47_RIFLE_DIMENSIONS.boreCenterY,
    -0.200 - barrelLen * 0.5,
    Math.PI * 0.5,
    0,
    0
  );

  // Threaded under-barrel cleaning rod + slotted knurled jag tip
  const rodLen = 0.255;
  addMesh(
    root,
    trackGeo(new THREE.CylinderGeometry(0.0028, 0.0028, rodLen, 10)),
    boltChromeMat,
    0,
    0.070,
    -0.340 - rodLen * 0.5,
    Math.PI * 0.5,
    0,
    0
  );
  addMesh(
    root,
    trackGeo(new THREE.CylinderGeometry(0.0046, 0.0038, 0.018, 12)),
    darkTrimMat,
    0,
    0.070,
    -0.556,
    Math.PI * 0.5,
    0,
    0
  );

  // Tall Winged Hooded Front Sight Tower with cross-pins, elevation drum & fine post
  const fsbShape = new THREE.Shape();
  fsbShape.moveTo(0.536, 0.072);
  fsbShape.lineTo(0.578, 0.072);
  fsbShape.lineTo(0.568, 0.130);
  fsbShape.lineTo(0.548, 0.130);
  fsbShape.closePath();
  addMesh(root, createSideExtrude(fsbShape, 0.0185, 0.0018, 0.0016, 2), steelMat, 0, 0, 0);

  // Front sight base barrel collar, cross-pins & windage drum
  addMesh(
    root,
    trackGeo(new THREE.CylinderGeometry(0.0128, 0.0128, 0.044, 16)),
    darkTrimMat,
    0,
    AK47_RIFLE_DIMENSIONS.boreCenterY,
    -0.557,
    Math.PI * 0.5,
    0,
    0
  );
  addMesh(
    root,
    trackGeo(new THREE.CylinderGeometry(0.0048, 0.0048, 0.022, 12)),
    edgeWearMat,
    0,
    0.128,
    -0.558,
    0,
    0,
    Math.PI * 0.5
  );
  // Protective U-shaped front sight wings (left & right arched ears)
  const earGeo = trackGeo(new THREE.BoxGeometry(0.0032, 0.024, 0.018));
  addMesh(root, earGeo, darkTrimMat, 0.0085, 0.140, -0.558);
  addMesh(root, earGeo, darkTrimMat, -0.0085, 0.140, -0.558);
  // Fine central elevation-adjustable front sight post
  addMesh(root, trackGeo(new THREE.CylinderGeometry(0.0014, 0.0016, 0.019, 10)), boltChromeMat, 0, 0.138, -0.558);
  // Muzzle detent retaining pin poking above front sight shoulder
  addMesh(root, trackGeo(new THREE.CylinderGeometry(0.0018, 0.0018, 0.008, 8)), edgeWearMat, 0, 0.097, -0.583, Math.PI * 0.5, 0, 0);

  // Iconic AKM Slant Muzzle Brake / Compensator (-0.585 -> -0.615 m exact = 880 mm total)
  addMesh(
    root,
    trackGeo(new THREE.CylinderGeometry(0.0104, 0.0108, 0.028, 18)),
    darkTrimMat,
    0,
    AK47_RIFLE_DIMENSIONS.boreCenterY,
    -0.598,
    Math.PI * 0.5,
    0,
    0
  );
  addMesh(
    root,
    trackGeo(new THREE.BoxGeometry(0.018, 0.012, 0.010)),
    edgeWearMat,
    0.002,
    AK47_RIFLE_DIMENSIONS.boreCenterY - 0.004,
    -0.610,
    -0.35,
    0.25,
    0
  );
  // Hollow carbon-fouled bore opening at exact z = -0.615 m
  addMesh(
    root,
    trackGeo(new THREE.CylinderGeometry(0.0048, 0.0048, 0.007, 14)),
    boreDarkMat,
    0,
    AK47_RIFLE_DIMENSIONS.boreCenterY,
    AK47_RIFLE_DIMENSIONS.muzzleTipZ + 0.002,
    Math.PI * 0.5,
    0,
    0
  );

  root.userData.blueprintWeaponId = 'ak47';
  root.userData.exactOriginPivot = true;

  const dispose = () => {
    for (let i = 0; i < geometries.length; i++) geometries[i].dispose();
    for (let i = 0; i < materials.length; i++) materials[i].dispose();
    for (let i = 0; i < textures.length; i++) textures[i].dispose();
  };

  return {
    root,
    gripPivot,
    buttstockShoulderAnchor,
    leftHandSupportGrip,
    muzzlePoint,
    ejectionPoint,
    boltGroup,
    magGroup,
    topRailY: AK47_RIFLE_DIMENSIONS.topRailY,
    topRailZ: AK47_RIFLE_DIMENSIONS.topRailZ,
    dispose,
  };
}
