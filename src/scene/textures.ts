import * as THREE from 'three';
import { fetchAssetBlobUrlSmart } from '../utils/offlineAssetCache';

function createSeededRandom(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export interface ProceduralTextureSet {
  anisotropy: number;
  groundAlbedo: THREE.CanvasTexture;
  groundBump: THREE.CanvasTexture;
  tireTrackMap: THREE.CanvasTexture;
  chainLinkMap: THREE.CanvasTexture;
  armorAlbedo: THREE.CanvasTexture;
  armorBump: THREE.CanvasTexture;
  armorRoughness: THREE.CanvasTexture;
  steelAlbedo: THREE.CanvasTexture;
  steelBump: THREE.CanvasTexture;
  steelRoughness: THREE.CanvasTexture;
  concreteAlbedo: THREE.CanvasTexture;
  concreteBump: THREE.CanvasTexture;
  concreteRoughness: THREE.CanvasTexture;
  cinderAlbedo: THREE.CanvasTexture;
  cinderBump: THREE.CanvasTexture;
  brickAlbedo: THREE.CanvasTexture;
  brickBump: THREE.CanvasTexture;
  crateAlbedo: THREE.CanvasTexture;
  crateBump: THREE.CanvasTexture;
  crateRoughness: THREE.CanvasTexture;
  sandbagAlbedo: THREE.CanvasTexture;
  sandbagBump: THREE.CanvasTexture;
  sandbagRoughness: THREE.CanvasTexture;
  tentCanvasAlbedo: THREE.CanvasTexture;
  tentCanvasBump: THREE.CanvasTexture;
  tentCanvasRoughness: THREE.CanvasTexture;
  rubberAlbedo: THREE.CanvasTexture;
  rubberBump: THREE.CanvasTexture;
  rubberRoughness: THREE.CanvasTexture;
  leatherAlbedo: THREE.CanvasTexture;
  leatherBump: THREE.CanvasTexture;
  leatherRoughness: THREE.CanvasTexture;
  dustSprite: THREE.CanvasTexture;
  dispose: () => void;
}

export function createProceduralTextures(
  maxAnisotropy: number,
  options?: { lowEnd?: boolean }
): ProceduralTextureSet {
  const lowEnd = Boolean(options?.lowEnd);
  const anisotropy = Math.max(1, maxAnisotropy || 1);
  const rand = createSeededRandom(48271);

  // =========================================================================
  // 1. Procedural Desert Sand & Bump Map (1024x1024 seamless CanvasTexture)
  //    Base #D2B892, gradients #C4A77D & #DEC8A4, Gaussian grains #8C7758/#A68F6D,
  //    sinusoidal armored tracks #B3966E @ alpha 0.35
  // =========================================================================
  const groundSize = 1024;
  const gCanvas = document.createElement('canvas');
  gCanvas.width = groundSize;
  gCanvas.height = groundSize;
  const gCtx = gCanvas.getContext('2d')!;
  const gImg = gCtx.createImageData(groundSize, groundSize);
  const gData = gImg.data;

  const bCanvas = document.createElement('canvas');
  bCanvas.width = groundSize;
  bCanvas.height = groundSize;
  const bCtx = bCanvas.getContext('2d')!;
  const bImg = bCtx.createImageData(groundSize, groundSize);
  const bData = bImg.data;

  const TAU = Math.PI * 2;
  const invSize = 1 / groundSize;

  const sin1U = new Float32Array(groundSize);
  const cos1U = new Float32Array(groundSize);
  const sin2U = new Float32Array(groundSize);
  const cos2U = new Float32Array(groundSize);
  const sin3U = new Float32Array(groundSize);
  const cos3U = new Float32Array(groundSize);
  const sin5U = new Float32Array(groundSize);
  const cos5U = new Float32Array(groundSize);

  for (let i = 0; i < groundSize; i++) {
    const a = i * invSize * TAU;
    sin1U[i] = Math.sin(a);
    cos1U[i] = Math.cos(a);
    sin2U[i] = Math.sin(a * 2);
    cos2U[i] = Math.cos(a * 2);
    sin3U[i] = Math.sin(a * 3);
    cos3U[i] = Math.cos(a * 3);
    sin5U[i] = Math.sin(a * 5);
    cos5U[i] = Math.cos(a * 5);
  }

  let lcg = 742913 >>> 0;
  const fastRand = () => {
    lcg = (lcg * 1664525 + 1013904223) >>> 0;
    return lcg / 4294967296;
  };

  for (let y = 0; y < groundSize; y++) {
    const v = y * invSize;
    const s1V = sin1U[y];
    const c1V = cos1U[y];
    const s2V = sin2U[y];
    const c2V = cos2U[y];
    const s3V = sin3U[y];
    const c3V = cos3U[y];
    const s5V = sin5U[y];
    const c5V = cos5U[y];

    const rowBase = y * groundSize;
    for (let x = 0; x < groundSize; x++) {
      const u = x * invSize;
      const s1U = sin1U[x];
      const c1U = cos1U[x];
      const s2U = sin2U[x];
      const c2U = cos2U[x];
      const s3U = sin3U[x];
      const c3U = cos3U[x];
      const s5U = sin5U[x];
      const c5U = cos5U[x];

      const fieldA =
        s1U * c1V * 0.44 +
        c2U * s1V * 0.3 +
        (s1U * s2V + c1U * c2V) * 0.2;
      const fieldB =
        s3U * c2V * 0.24 -
        c3U * s3V * 0.18 +
        s5U * c5V * 0.14;
      const mottle = smoothstep(0.18, 0.82, 0.5 + fieldA * 0.45 + fieldB * 0.35);

      const rippleWave =
        Math.sin((u * 14 + v * 7 + s1V * 0.22) * TAU) * 0.55 +
        Math.cos((u * 22 - v * 13 + c2U * 0.16) * TAU) * 0.35;

      const microNoise = fastRand();

      // Procedural desert sand gradients centered on #C8B088 (200,176,136) with subtle warm variation
      const crest = Math.max(0, Math.min(1, 0.5 + rippleWave * 0.38));
      const warmMix = smoothstep(0.08, 0.92, mottle);
      // #B59B72 (181,155,114) -> #C8B088 (200,176,136) -> #D2BC96 (210,188,150)
      const sandR = 183 + warmMix * 17 + crest * 10 + (microNoise - 0.5) * 12;
      const sandG = 158 + warmMix * 18 + crest * 11 + (microNoise - 0.5) * 11;
      const sandB = 118 + warmMix * 18 + crest * 11 + (microNoise - 0.5) * 9;
      const r = Math.max(132, Math.min(255, Math.round(sandR)));
      const g = Math.max(114, Math.min(255, Math.round(sandG)));
      const b = Math.max(88, Math.min(255, Math.round(sandB)));

      const idx4 = (rowBase + x) * 4;
      gData[idx4] = r;
      gData[idx4 + 1] = g;
      gData[idx4 + 2] = b;
      gData[idx4 + 3] = 255;

      const bumpVal = Math.max(
        38,
        Math.min(226, Math.round(128 + rippleWave * 26 + (microNoise - 0.5) * 40))
      );
      bData[idx4] = bumpVal;
      bData[idx4 + 1] = bumpVal;
      bData[idx4 + 2] = bumpVal;
      bData[idx4 + 3] = 255;
    }
  }

  gCtx.putImageData(gImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);

  // Gaussian-distributed sand grains & small desert pebbles (#7D6E5D & #A6967E)
  const gaussianRand = () => {
    const u1 = Math.max(1e-7, rand());
    const u2 = rand();
    return Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(TAU * u2);
  };
  const grainColors = ['#7D6E5D', '#A6967E'] as const;
  const clusterCount = lowEnd ? 32 : 64;
  const grainsPerCluster = lowEnd ? 40 : 75;
  for (let cl = 0; cl < clusterCount; cl++) {
    const cx = rand() * groundSize;
    const cy = rand() * groundSize;
    const sigma = 26 + rand() * 38;
    for (let i = 0; i < grainsPerCluster; i++) {
      const px = ((cx + gaussianRand() * sigma) % groundSize + groundSize) % groundSize;
      const py = ((cy + gaussianRand() * sigma) % groundSize + groundSize) % groundSize;
      const pr = Math.max(0.7, 1.35 + Math.abs(gaussianRand()) * 0.95);
      const isDarkPebble = rand() < 0.45;
      gCtx.globalAlpha = 0.45 + rand() * 0.35;
      gCtx.fillStyle = grainColors[isDarkPebble ? 0 : 1];
      gCtx.beginPath();
      gCtx.ellipse(px, py, pr, pr * 0.76, rand() * Math.PI, 0, Math.PI * 2);
      gCtx.fill();

      bCtx.fillStyle = isDarkPebble ? 'rgba(64, 64, 64, 0.42)' : 'rgba(208, 208, 208, 0.36)';
      bCtx.beginPath();
      bCtx.ellipse(px, py, pr, pr * 0.76, 0, 0, Math.PI * 2);
      bCtx.fill();
    }
  }
  gCtx.globalAlpha = 1;

  // Curved armored tire/track ruts using sinusoidal curves x(t) = x0 + A * sin(omega * t)
  // Packed dirt vehicle track ruts (#9E825E)
  gCtx.strokeStyle = '#9E825E';
  gCtx.globalAlpha = 0.46;
  bCtx.strokeStyle = 'rgba(72, 72, 72, 0.38)';
  const trackPaths = [
    { x0: 0.22 * groundSize, amp: 24, omega: TAU / groundSize, phase: 0.4, pairGap: 18 },
    { x0: 0.68 * groundSize, amp: -30, omega: (TAU * 2) / groundSize, phase: 1.2, pairGap: 20 },
  ];
  for (let pIdx = 0; pIdx < trackPaths.length; pIdx++) {
    const tp = trackPaths[pIdx];
    for (const laneOffset of [-tp.pairGap * 0.5, tp.pairGap * 0.5]) {
      gCtx.lineWidth = 7.5;
      bCtx.lineWidth = 8.5;
      gCtx.beginPath();
      bCtx.beginPath();
      const segs = 48;
      for (let s = 0; s <= segs; s++) {
        const ty = (s / segs) * groundSize;
        const tx = tp.x0 + laneOffset + tp.amp * Math.sin(tp.omega * ty + tp.phase);
        if (s === 0) {
          gCtx.moveTo(tx, ty);
          bCtx.moveTo(tx, ty);
        } else {
          gCtx.lineTo(tx, ty);
          bCtx.lineTo(tx, ty);
        }
      }
      gCtx.stroke();
      bCtx.stroke();

      // Subtle tread lugs perpendicular along the sinusoidal track
      gCtx.lineWidth = 2.0;
      bCtx.lineWidth = 2.2;
      for (let s = 0; s < segs; s++) {
        const ty = ((s + 0.5) / segs) * groundSize;
        const tx = tp.x0 + laneOffset + tp.amp * Math.sin(tp.omega * ty + tp.phase);
        gCtx.beginPath();
        gCtx.moveTo(tx - 4.2, ty);
        gCtx.lineTo(tx + 4.2, ty + 1.5);
        gCtx.stroke();
        bCtx.beginPath();
        bCtx.moveTo(tx - 4.2, ty);
        bCtx.lineTo(tx + 4.2, ty + 1.5);
        bCtx.stroke();
      }
    }
  }
  gCtx.globalAlpha = 1;

  const groundAlbedo = new THREE.CanvasTexture(gCanvas);
  groundAlbedo.colorSpace = THREE.SRGBColorSpace;
  groundAlbedo.wrapS = THREE.RepeatWrapping;
  groundAlbedo.wrapT = THREE.RepeatWrapping;
  groundAlbedo.repeat.set(68, 68);
  groundAlbedo.generateMipmaps = true;
  groundAlbedo.anisotropy = anisotropy;

  const groundBump = new THREE.CanvasTexture(bCanvas);
  groundBump.colorSpace = THREE.NoColorSpace;
  groundBump.wrapS = THREE.RepeatWrapping;
  groundBump.wrapT = THREE.RepeatWrapping;
  groundBump.repeat.set(68, 68);
  groundBump.generateMipmaps = true;
  groundBump.anisotropy = anisotropy;

  // =========================================================================
  // 1c. Muddy Tire & Tank Track Stamp Texture
  // =========================================================================
  const tW = 128;
  const tH = 256;
  const ttCanvas = document.createElement('canvas');
  ttCanvas.width = tW;
  ttCanvas.height = tH;
  const ttCtx = ttCanvas.getContext('2d')!;
  ttCtx.clearRect(0, 0, tW, tH);

  const stripGrad = ttCtx.createLinearGradient(0, 0, tW, 0);
  stripGrad.addColorStop(0, 'rgba(158, 139, 110, 0)');
  stripGrad.addColorStop(0.2, 'rgba(116, 100, 78, 0.44)');
  stripGrad.addColorStop(0.5, 'rgba(74, 64, 51, 0.58)');
  stripGrad.addColorStop(0.8, 'rgba(116, 100, 78, 0.44)');
  stripGrad.addColorStop(1, 'rgba(158, 139, 110, 0)');
  ttCtx.fillStyle = stripGrad;
  ttCtx.fillRect(0, 0, tW, tH);

  ttCtx.fillStyle = 'rgba(74, 64, 51, 0.62)';
  for (let row = 8; row < tH - 8; row += 22) {
    ttCtx.beginPath();
    ttCtx.moveTo(22, row);
    ttCtx.lineTo(64, row + 11);
    ttCtx.lineTo(106, row);
    ttCtx.lineTo(106, row + 8);
    ttCtx.lineTo(64, row + 19);
    ttCtx.lineTo(22, row + 8);
    ttCtx.closePath();
    ttCtx.fill();
  }

  ttCtx.globalCompositeOperation = 'destination-in';
  const vFade = ttCtx.createLinearGradient(0, 0, 0, tH);
  vFade.addColorStop(0, 'rgba(255,255,255,0)');
  vFade.addColorStop(0.18, 'rgba(255,255,255,1)');
  vFade.addColorStop(0.82, 'rgba(255,255,255,1)');
  vFade.addColorStop(1, 'rgba(255,255,255,0)');
  ttCtx.fillStyle = vFade;
  ttCtx.fillRect(0, 0, tW, tH);
  ttCtx.globalCompositeOperation = 'source-over';

  const tireTrackMap = new THREE.CanvasTexture(ttCanvas);
  tireTrackMap.colorSpace = THREE.SRGBColorSpace;
  tireTrackMap.generateMipmaps = true;
  tireTrackMap.anisotropy = anisotropy;

  // 2. Galvanized Chain-Link Fence Mesh Texture
  const meshSize = 256;
  const mCanvas = document.createElement('canvas');
  mCanvas.width = meshSize;
  mCanvas.height = meshSize;
  const mCtx = mCanvas.getContext('2d')!;
  mCtx.clearRect(0, 0, meshSize, meshSize);

  const cells = 8;
  const step = meshSize / cells;

  const drawDiamondGrid = (
    strokeStyle: string,
    lineWidth: number,
    offsetX = 0,
    offsetY = 0
  ) => {
    mCtx.strokeStyle = strokeStyle;
    mCtx.lineWidth = lineWidth;
    mCtx.lineCap = 'round';
    mCtx.lineJoin = 'round';

    for (let i = -cells; i <= cells * 2; i++) {
      const startX = i * step + offsetX;
      mCtx.beginPath();
      mCtx.moveTo(startX, -step + offsetY);
      mCtx.lineTo(startX + meshSize + step * 2, meshSize + step + offsetY);
      mCtx.stroke();

      mCtx.beginPath();
      mCtx.moveTo(startX, meshSize + step + offsetY);
      mCtx.lineTo(startX + meshSize + step * 2, -step + offsetY);
      mCtx.stroke();
    }
  };

  drawDiamondGrid('rgba(42, 46, 52, 0.85)', 4.2, 1.2, 1.2);
  drawDiamondGrid('#b8c0c8', 2.8, 0, 0);
  drawDiamondGrid('#e2e8f0', 1.1, -0.5, -0.5);

  const chainLinkMap = new THREE.CanvasTexture(mCanvas);
  chainLinkMap.colorSpace = THREE.SRGBColorSpace;
  chainLinkMap.wrapS = THREE.RepeatWrapping;
  chainLinkMap.wrapT = THREE.RepeatWrapping;
  chainLinkMap.generateMipmaps = true;
  chainLinkMap.anisotropy = anisotropy;

  const makeTex = (
    canvas: HTMLCanvasElement,
    isColor: boolean,
    repeatX = 1,
    repeatY = 1
  ) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.generateMipmaps = true;
    tex.anisotropy = anisotropy;
    return tex;
  };

  const subSize = lowEnd ? 256 : 512;
  const subStep = subSize / 4;

  // 3a. Neutral High-Key Painted Armor Metal PBR (Vehicles multiply #6e6854 / #535c47 cleanly)
  const armSize = subSize;
  const aCan = document.createElement('canvas');
  const abCan = document.createElement('canvas');
  const arCan = document.createElement('canvas');
  aCan.width = abCan.width = arCan.width = armSize;
  aCan.height = abCan.height = arCan.height = armSize;
  const aCtx = aCan.getContext('2d')!;
  const abCtx = abCan.getContext('2d')!;
  const arCtx = arCan.getContext('2d')!;

  aCtx.fillStyle = '#ebebea';
  aCtx.fillRect(0, 0, armSize, armSize);
  abCtx.fillStyle = 'rgb(128,128,128)';
  abCtx.fillRect(0, 0, armSize, armSize);
  arCtx.fillStyle = 'rgb(148,148,148)';
  arCtx.fillRect(0, 0, armSize, armSize);

  const armorMottleCount = lowEnd ? 240 : 650;
  for (let i = 0; i < armorMottleCount; i++) {
    const x = rand() * armSize;
    const y = rand() * armSize;
    const w = 4 + rand() * 20;
    const h = 3 + rand() * 11;
    const light = rand() > 0.5;
    aCtx.fillStyle = light
      ? `rgba(255,255,252,${0.03 + rand() * 0.04})`
      : `rgba(60,58,54,${0.03 + rand() * 0.05})`;
    abCtx.fillStyle = light ? 'rgba(148,148,148,0.14)' : 'rgba(108,108,108,0.14)';
    arCtx.fillStyle = light ? 'rgba(170,170,170,0.16)' : 'rgba(116,116,116,0.16)';
    aCtx.fillRect(x, y, w, h);
    abCtx.fillRect(x, y, w, h);
    arCtx.fillRect(x, y, w, h);
  }

  for (let p = 0; p <= armSize; p += subStep) {
    const aoH = aCtx.createLinearGradient(0, p - 8, 0, p + 8);
    aoH.addColorStop(0, 'rgba(20,18,16,0)');
    aoH.addColorStop(0.5, 'rgba(20,18,16,0.22)');
    aoH.addColorStop(1, 'rgba(20,18,16,0)');
    aCtx.fillStyle = aoH;
    aCtx.fillRect(0, p - 8, armSize, 16);

    aCtx.strokeStyle = 'rgba(24,22,20,0.52)';
    aCtx.lineWidth = 1.6;
    aCtx.beginPath();
    aCtx.moveTo(0, p);
    aCtx.lineTo(armSize, p);
    aCtx.stroke();

    abCtx.strokeStyle = 'rgb(64,64,64)';
    abCtx.lineWidth = 2;
    abCtx.beginPath();
    abCtx.moveTo(0, p);
    abCtx.lineTo(armSize, p);
    abCtx.stroke();

    for (let rx = 8; rx < armSize; rx += 18) {
      if (rand() > 0.62) {
        aCtx.fillStyle = `rgba(118, 66, 36, ${0.18 + rand() * 0.2})`;
        aCtx.beginPath();
        aCtx.ellipse(rx, p + (rand() - 0.5) * 4, 4 + rand() * 5, 1.5 + rand() * 2.5, 0, 0, Math.PI * 2);
        aCtx.fill();
        arCtx.fillStyle = 'rgba(225,225,225,0.45)';
        arCtx.fillRect(rx - 3, p - 2, 6, 4);
      }
      aCtx.fillStyle = 'rgba(235,235,232,0.34)';
      aCtx.beginPath();
      aCtx.arc(rx, p + 6, 1.7, 0, Math.PI * 2);
      aCtx.fill();
      abCtx.fillStyle = 'rgb(208,208,208)';
      abCtx.beginPath();
      abCtx.arc(rx, p + 6, 1.7, 0, Math.PI * 2);
      abCtx.fill();
      arCtx.fillStyle = 'rgb(74,74,74)';
      arCtx.beginPath();
      arCtx.arc(rx, p + 6, 1.7, 0, Math.PI * 2);
      arCtx.fill();
    }
  }
  for (let p = 0; p <= armSize; p += subStep) {
    aCtx.strokeStyle = 'rgba(24,22,20,0.45)';
    aCtx.lineWidth = 1.5;
    aCtx.beginPath();
    aCtx.moveTo(p, 0);
    aCtx.lineTo(p, armSize);
    aCtx.stroke();
    abCtx.strokeStyle = 'rgb(70,70,70)';
    abCtx.lineWidth = 1.8;
    abCtx.beginPath();
    abCtx.moveTo(p, 0);
    abCtx.lineTo(p, armSize);
    abCtx.stroke();
  }

  for (let i = 0; i < 64; i++) {
    const sx = rand() * armSize;
    const sy = rand() * armSize;
    const ang = rand() * Math.PI * 2;
    const len = 5 + rand() * 20;
    aCtx.strokeStyle = `rgba(230, 232, 235, ${0.24 + rand() * 0.28})`;
    aCtx.lineWidth = 0.8 + rand() * 1.1;
    aCtx.beginPath();
    aCtx.moveTo(sx, sy);
    aCtx.lineTo(sx + Math.cos(ang) * len, sy + Math.sin(ang) * len);
    aCtx.stroke();
    arCtx.strokeStyle = 'rgb(52,52,52)';
    arCtx.lineWidth = 1.4;
    arCtx.beginPath();
    arCtx.moveTo(sx, sy);
    arCtx.lineTo(sx + Math.cos(ang) * len, sy + Math.sin(ang) * len);
    arCtx.stroke();
    abCtx.strokeStyle = 'rgb(96,96,96)';
    abCtx.lineWidth = 1.2;
    abCtx.beginPath();
    abCtx.moveTo(sx, sy);
    abCtx.lineTo(sx + Math.cos(ang) * len, sy + Math.sin(ang) * len);
    abCtx.stroke();
  }

  // Lower-edge damp mud splatter (instead of desert sand)
  const armorMud = aCtx.createLinearGradient(0, 0, 0, armSize);
  armorMud.addColorStop(0, 'rgba(92,85,76,0)');
  armorMud.addColorStop(0.76, 'rgba(92,85,76,0.06)');
  armorMud.addColorStop(1, 'rgba(92,85,76,0.22)');
  aCtx.fillStyle = armorMud;
  aCtx.fillRect(0, 0, armSize, armSize);

  const armorAlbedo = makeTex(aCan, true);
  const armorBump = makeTex(abCan, false);
  const armorRoughness = makeTex(arCan, false);

  // 3b. Galvanized & Corrugated Steel PBR
  const sSize = subSize;
  const sCanvas = document.createElement('canvas');
  const stBCanvas = document.createElement('canvas');
  const srCanvas = document.createElement('canvas');
  sCanvas.width = stBCanvas.width = srCanvas.width = sSize;
  sCanvas.height = stBCanvas.height = srCanvas.height = sSize;
  const sCtx = sCanvas.getContext('2d')!;
  const stBCtx = stBCanvas.getContext('2d')!;
  const srCtx = srCanvas.getContext('2d')!;
  sCtx.fillStyle = '#a2a7ad';
  sCtx.fillRect(0, 0, sSize, sSize);
  stBCtx.fillStyle = 'rgb(128,128,128)';
  stBCtx.fillRect(0, 0, sSize, sSize);
  srCtx.fillStyle = 'rgb(112,112,112)';
  srCtx.fillRect(0, 0, sSize, sSize);

  for (let x = 0; x < sSize; x += 16) {
    const ribGrad = sCtx.createLinearGradient(x, 0, x + 16, 0);
    ribGrad.addColorStop(0, 'rgba(30,35,40,0.18)');
    ribGrad.addColorStop(0.45, 'rgba(235,242,248,0.16)');
    ribGrad.addColorStop(1, 'rgba(30,35,40,0.18)');
    sCtx.fillStyle = ribGrad;
    sCtx.fillRect(x, 0, 16, sSize);

    const bGrad = stBCtx.createLinearGradient(x, 0, x + 16, 0);
    bGrad.addColorStop(0, 'rgb(88,88,88)');
    bGrad.addColorStop(0.5, 'rgb(180,180,180)');
    bGrad.addColorStop(1, 'rgb(88,88,88)');
    stBCtx.fillStyle = bGrad;
    stBCtx.fillRect(x, 0, 16, sSize);
  }
  const steelNoiseCount = lowEnd ? 180 : 480;
  for (let i = 0; i < steelNoiseCount; i++) {
    const x = rand() * sSize;
    const y = rand() * sSize;
    const w = 4 + rand() * 18;
    const h = 1.5 + rand() * 3.5;
    const rust = rand() < 0.18;
    sCtx.fillStyle = rust
      ? `rgba(116, 62, 34, ${0.16 + rand() * 0.22})`
      : rand() > 0.5
        ? `rgba(225, 232, 238, ${0.06 + rand() * 0.08})`
        : `rgba(52, 58, 66, ${0.06 + rand() * 0.1})`;
    sCtx.fillRect(x, y, w, h);
    srCtx.fillStyle = rust ? 'rgba(218,218,218,0.45)' : 'rgba(90,90,90,0.22)';
    srCtx.fillRect(x, y, w, h);
  }
  const mudGrad = sCtx.createLinearGradient(0, 0, 0, sSize);
  mudGrad.addColorStop(0, 'rgba(255,255,255,0.03)');
  mudGrad.addColorStop(0.8, 'rgba(92, 85, 76, 0.09)');
  mudGrad.addColorStop(1, 'rgba(72, 66, 58, 0.28)');
  sCtx.fillStyle = mudGrad;
  sCtx.fillRect(0, 0, sSize, sSize);

  const steelAlbedo = makeTex(sCanvas, true);
  const steelBump = makeTex(stBCanvas, false);
  const steelRoughness = makeTex(srCanvas, false);

  // 4. High-Detail Weathered Concrete & Stucco Wall PBR
  //    Balanced high-key neutral luminance (~#e6e2da) so graded concrete tints (#B0A390, #9C9283, #7D7468) render accurately
  const cSize = lowEnd ? 512 : 1024;
  const cCanvas = document.createElement('canvas');
  const cbCanvas = document.createElement('canvas');
  const crCanvas = document.createElement('canvas');
  cCanvas.width = cbCanvas.width = crCanvas.width = cSize;
  cCanvas.height = cbCanvas.height = crCanvas.height = cSize;
  const cCtx = cCanvas.getContext('2d')!;
  const cbCtx = cbCanvas.getContext('2d')!;
  const crCtx = crCanvas.getContext('2d')!;

  cCtx.fillStyle = '#ece6dc';
  cCtx.fillRect(0, 0, cSize, cSize);
  cbCtx.fillStyle = 'rgb(128,128,128)';
  cbCtx.fillRect(0, 0, cSize, cSize);
  crCtx.fillStyle = 'rgb(228,228,228)';
  crCtx.fillRect(0, 0, cSize, cSize);

  // Cast-concrete formwork panels + tie-rod holes + recessed seam lines
  const pRows = 8;
  const pCols = 4;
  const pH = cSize / pRows;
  const pW = cSize / pCols;
  for (let row = 0; row < pRows; row++) {
    const stagger = row % 2 === 1 ? pW * 0.5 : 0;
    for (let col = -1; col <= pCols; col++) {
      const px = col * pW + stagger;
      const py = row * pH;
      const shade = 216 + Math.floor((rand() - 0.5) * 26);
      cCtx.fillStyle = `rgb(${shade + 2}, ${shade}, ${shade - 4})`;
      cCtx.fillRect(px + 2, py + 2, pW - 4, pH - 4);
      cCtx.strokeStyle = 'rgba(72, 66, 58, 0.36)';
      cCtx.lineWidth = Math.max(1.5, cSize / 512);
      cCtx.strokeRect(px + 1, py + 1, pW - 2, pH - 2);

      const bVal = 148 + Math.floor((rand() - 0.5) * 24);
      cbCtx.fillStyle = `rgb(${bVal},${bVal},${bVal})`;
      cbCtx.fillRect(px + 2, py + 2, pW - 4, pH - 4);
      cbCtx.strokeStyle = 'rgb(52,52,52)';
      cbCtx.lineWidth = Math.max(2, cSize / 380);
      cbCtx.strokeRect(px + 1, py + 1, pW - 2, pH - 2);

      // Tie-rod dimples on formwork corners
      for (const ox of [0.18, 0.82]) {
        const tx = px + pW * ox;
        const ty = py + pH * 0.5;
        cCtx.fillStyle = 'rgba(60, 55, 48, 0.42)';
        cCtx.beginPath();
        cCtx.arc(tx, ty, cSize * 0.0045, 0, Math.PI * 2);
        cCtx.fill();
        cbCtx.fillStyle = 'rgb(42,42,42)';
        cbCtx.beginPath();
        cbCtx.arc(tx, ty, cSize * 0.005, 0, Math.PI * 2);
        cbCtx.fill();
      }
    }
  }

  // Weathered plaster patches & chipped spalling
  for (let p = 0; p < 28; p++) {
    const px = rand() * cSize;
    const py = rand() * cSize;
    const pr = (cSize / 512) * (16 + rand() * 38);
    const dark = rand() > 0.45;
    const pGrad = cCtx.createRadialGradient(px, py, 2, px, py, pr);
    pGrad.addColorStop(
      0,
      dark ? 'rgba(92, 84, 72, 0.25)' : 'rgba(242, 238, 228, 0.22)'
    );
    pGrad.addColorStop(1, 'rgba(180, 174, 164, 0)');
    cCtx.fillStyle = pGrad;
    cCtx.beginPath();
    cCtx.arc(px, py, pr, 0, Math.PI * 2);
    cCtx.fill();
  }

  // Vertical rainwater runoff streaks & soot staining
  for (let s = 0; s < 36; s++) {
    const sx = rand() * cSize;
    const sy = rand() * cSize * 0.65;
    const len = (cSize / 512) * (28 + rand() * 190);
    const w = (cSize / 512) * (4 + rand() * 12);
    const sGrad = cCtx.createLinearGradient(sx, sy, sx, sy + len);
    sGrad.addColorStop(0, 'rgba(54, 48, 42, 0.26)');
    sGrad.addColorStop(1, 'rgba(54, 48, 42, 0)');
    cCtx.fillStyle = sGrad;
    cCtx.fillRect(sx, sy, w, len);
  }

  // Aggregate pitting & crisp bump grain
  const concreteSpecks = lowEnd ? 1200 : 4200;
  for (let i = 0; i < concreteSpecks; i++) {
    const x = rand() * cSize;
    const y = rand() * cSize;
    const r = (cSize / 512) * (0.9 + rand() * 2.2);
    const dark = rand() > 0.44;
    cCtx.fillStyle = dark
      ? `rgba(68, 62, 54, ${0.14 + rand() * 0.16})`
      : `rgba(246, 242, 234, ${0.12 + rand() * 0.14})`;
    cCtx.fillRect(x, y, r, r);
    const bv = dark ? Math.floor(68 + rand() * 34) : Math.floor(168 + rand() * 36);
    cbCtx.fillStyle = `rgba(${bv},${bv},${bv},0.46)`;
    cbCtx.fillRect(x, y, r, r);
  }

  // Branching structural concrete cracks
  cCtx.strokeStyle = 'rgba(44, 40, 35, 0.62)';
  cbCtx.strokeStyle = 'rgb(22,22,22)';
  cCtx.lineWidth = Math.max(1.2, cSize / 560);
  cbCtx.lineWidth = Math.max(1.8, cSize / 420);
  for (let c = 0; c < 18; c++) {
    let cx = rand() * cSize;
    let cy = rand() * cSize;
    cCtx.beginPath();
    cbCtx.beginPath();
    cCtx.moveTo(cx, cy);
    cbCtx.moveTo(cx, cy);
    for (let seg = 0; seg < 7; seg++) {
      cx += (rand() - 0.5) * (cSize * 0.055);
      cy += (cSize * 0.02) + rand() * (cSize * 0.04);
      cCtx.lineTo(cx, cy);
      cbCtx.lineTo(cx, cy);
      if (seg === 3 && rand() > 0.45) {
        const bx = cx + (rand() - 0.5) * (cSize * 0.05);
        const by = cy + (cSize * 0.03);
        cCtx.lineTo(bx, by);
        cbCtx.lineTo(bx, by);
        cCtx.moveTo(cx, cy);
        cbCtx.moveTo(cx, cy);
      }
    }
    cCtx.stroke();
    cbCtx.stroke();
  }

  const concreteAlbedo = makeTex(cCanvas, true);
  const concreteBump = makeTex(cbCanvas, false);
  const concreteRoughness = makeTex(crCanvas, false);

  // 4b. High-Res Procedural Concrete Cinder Blocks & Cracks (1024px)
  const cbSize = lowEnd ? 512 : 1024;
  const cinCan = document.createElement('canvas');
  const cinBCan = document.createElement('canvas');
  cinCan.width = cinBCan.width = cbSize;
  cinCan.height = cinBCan.height = cbSize;
  const cinCtx = cinCan.getContext('2d')!;
  const cinBCtx = cinBCan.getContext('2d')!;

  // Deep recessed mortar bed
  cinCtx.fillStyle = '#75716b';
  cinCtx.fillRect(0, 0, cbSize, cbSize);
  cinBCtx.fillStyle = 'rgb(34,34,34)';
  cinBCtx.fillRect(0, 0, cbSize, cbSize);

  const cRows = 12;
  const cCols = 6;
  const cRowH = cbSize / cRows;
  const cColW = cbSize / cCols;
  const mortarPx = Math.max(2, Math.round(cbSize / 160));

  for (let row = 0; row < cRows; row++) {
    const stagger = row % 2 === 1 ? cColW * 0.5 : 0;
    for (let col = -1; col <= cCols; col++) {
      const bx = col * cColW + stagger;
      const by = row * cRowH;
      const tone = 212 + Math.floor((rand() - 0.5) * 30);
      cinCtx.fillStyle = `rgb(${tone + 3}, ${tone}, ${tone - 4})`;
      cinCtx.fillRect(
        bx + mortarPx,
        by + mortarPx,
        cColW - mortarPx * 2,
        cRowH - mortarPx * 2
      );

      // Highlight top bevel & shadow bottom bevel on each block
      cinCtx.fillStyle = 'rgba(255, 252, 245, 0.16)';
      cinCtx.fillRect(bx + mortarPx, by + mortarPx, cColW - mortarPx * 2, Math.max(2, mortarPx * 0.9));
      cinCtx.fillStyle = 'rgba(40, 36, 32, 0.22)';
      cinCtx.fillRect(
        bx + mortarPx,
        by + cRowH - mortarPx * 1.9,
        cColW - mortarPx * 2,
        Math.max(2, mortarPx * 0.9)
      );

      // Raised block face in bump map with crisp chamfer
      const bTone = 192 + Math.floor((rand() - 0.5) * 28);
      cinBCtx.fillStyle = `rgb(${bTone},${bTone},${bTone})`;
      cinBCtx.fillRect(
        bx + mortarPx + 1,
        by + mortarPx + 1,
        cColW - mortarPx * 2 - 2,
        cRowH - mortarPx * 2 - 2
      );
    }
  }

  // Porous concrete aggregate speckles
  const cinSpecks = lowEnd ? 1200 : 4500;
  for (let i = 0; i < cinSpecks; i++) {
    const sx = rand() * cbSize;
    const sy = rand() * cbSize;
    const sr = (cbSize / 512) * (0.9 + rand() * 2.1);
    const dark = rand() > 0.44;
    cinCtx.fillStyle = dark
      ? `rgba(68, 66, 62, ${0.14 + rand() * 0.16})`
      : `rgba(244, 240, 232, ${0.12 + rand() * 0.14})`;
    cinCtx.fillRect(sx, sy, sr, sr);
    cinBCtx.fillStyle = dark ? 'rgba(64,64,64,0.46)' : 'rgba(230,230,230,0.34)';
    cinBCtx.fillRect(sx, sy, sr, sr);
  }

  // Chipped spall patches & weathering streaks
  for (let s = 0; s < 38; s++) {
    const sx = rand() * cbSize;
    const sy = rand() * cbSize * 0.7;
    const len = (cbSize / 512) * (24 + rand() * 170);
    const w = (cbSize / 512) * (5 + rand() * 14);
    const grad = cinCtx.createLinearGradient(sx, sy, sx, sy + len);
    grad.addColorStop(0, 'rgba(42, 40, 38, 0.28)');
    grad.addColorStop(1, 'rgba(42, 40, 38, 0)');
    cinCtx.fillStyle = grad;
    cinCtx.fillRect(sx, sy, w, len);
  }

  // Branching cracks across cinder blocks & mortar joints
  cinCtx.strokeStyle = 'rgba(32, 30, 28, 0.74)';
  cinBCtx.strokeStyle = 'rgb(16, 16, 16)';
  cinCtx.lineWidth = Math.max(1.3, cbSize / 480);
  cinBCtx.lineWidth = Math.max(2.0, cbSize / 340);
  for (let c = 0; c < 22; c++) {
    let cx = rand() * cbSize;
    let cy = rand() * cbSize;
    cinCtx.beginPath();
    cinBCtx.beginPath();
    cinCtx.moveTo(cx, cy);
    cinBCtx.moveTo(cx, cy);
    for (let seg = 0; seg < 7; seg++) {
      cx += (rand() - 0.5) * (cbSize * 0.055);
      cy += (cbSize * 0.022) + rand() * (cbSize * 0.042);
      cinCtx.lineTo(cx, cy);
      cinBCtx.lineTo(cx, cy);
      if (seg === 3 && rand() > 0.4) {
        const bx = cx + (rand() - 0.5) * (cbSize * 0.045);
        const by = cy + (cbSize * 0.028);
        cinCtx.lineTo(bx, by);
        cinBCtx.lineTo(bx, by);
        cinCtx.moveTo(cx, cy);
        cinBCtx.moveTo(cx, cy);
      }
    }
    cinCtx.stroke();
    cinBCtx.stroke();
  }

  const cinderAlbedo = makeTex(cinCan, true, 1, 1);
  const cinderBump = makeTex(cinBCan, false, 1, 1);

  // 4c. High-Res Procedural Desert Brick & Plaster (Residential Houses & Walls)
  const brCan = document.createElement('canvas');
  const brBCan = document.createElement('canvas');
  brCan.width = brBCan.width = cbSize;
  brCan.height = brBCan.height = cbSize;
  const brCtx = brCan.getContext('2d')!;
  const brBCtx = brBCan.getContext('2d')!;

  // Warm sandy mortar background
  brCtx.fillStyle = '#c9b495';
  brCtx.fillRect(0, 0, cbSize, cbSize);
  brBCtx.fillStyle = 'rgb(74,74,74)';
  brBCtx.fillRect(0, 0, cbSize, cbSize);

  const bRows = 16;
  const bCols = 8;
  const bRowH = cbSize / bRows;
  const bColW = cbSize / bCols;
  const bMortar = Math.max(2, Math.round(cbSize / 170));

  for (let row = 0; row < bRows; row++) {
    const stagger = row % 2 === 1 ? bColW * 0.5 : 0;
    for (let col = -1; col <= bCols; col++) {
      const bx = col * bColW + stagger;
      const by = row * bRowH;
      const huePick = rand();
      const baseR = huePick < 0.34 ? 214 : huePick < 0.68 ? 196 : 224;
      const baseG = huePick < 0.34 ? 176 : huePick < 0.68 ? 154 : 190;
      const baseB = huePick < 0.34 ? 132 : huePick < 0.68 ? 112 : 146;
      const jit = Math.floor((rand() - 0.5) * 18);
      brCtx.fillStyle = `rgb(${baseR + jit}, ${baseG + jit}, ${baseB + jit})`;
      brCtx.fillRect(
        bx + bMortar,
        by + bMortar,
        bColW - bMortar * 2,
        bRowH - bMortar * 2
      );

      const bv = 168 + Math.floor((rand() - 0.5) * 30);
      brBCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
      brBCtx.fillRect(
        bx + bMortar,
        by + bMortar,
        bColW - bMortar * 2,
        bRowH - bMortar * 2
      );
    }
  }

  // Eroded desert mud-plaster patches partially coating brick walls
  for (let p = 0; p < 16; p++) {
    const px = rand() * cbSize;
    const py = rand() * cbSize;
    const pr = 24 + rand() * 58;
    const pGrad = brCtx.createRadialGradient(px, py, 2, px, py, pr);
    pGrad.addColorStop(0, 'rgba(226, 206, 174, 0.55)');
    pGrad.addColorStop(0.65, 'rgba(218, 194, 158, 0.32)');
    pGrad.addColorStop(1, 'rgba(218, 194, 158, 0)');
    brCtx.fillStyle = pGrad;
    brCtx.beginPath();
    brCtx.arc(px, py, pr, 0, Math.PI * 2);
    brCtx.fill();

    const pbGrad = brBCtx.createRadialGradient(px, py, 2, px, py, pr);
    pbGrad.addColorStop(0, 'rgba(205, 205, 205, 0.45)');
    pbGrad.addColorStop(1, 'rgba(205, 205, 205, 0)');
    brBCtx.fillStyle = pbGrad;
    brBCtx.beginPath();
    brBCtx.arc(px, py, pr, 0, Math.PI * 2);
    brBCtx.fill();
  }

  // Fine sand grit across bricks & plaster
  for (let i = 0; i < (lowEnd ? 600 : 1800); i++) {
    const sx = rand() * cbSize;
    const sy = rand() * cbSize;
    const sr = 1 + rand() * 2;
    brCtx.fillStyle = rand() > 0.5 ? 'rgba(255,244,220,0.13)' : 'rgba(92,70,46,0.14)';
    brCtx.fillRect(sx, sy, sr, sr);
    brBCtx.fillStyle = rand() > 0.5 ? 'rgba(200,200,200,0.22)' : 'rgba(96,96,96,0.24)';
    brBCtx.fillRect(sx, sy, sr, sr);
  }

  const brickAlbedo = makeTex(brCan, true, 1, 1);
  const brickBump = makeTex(brBCan, false, 1, 1);

  // 5. Military Wooden Ammo Crate PBR
  const wSize = subSize;
  const wCanvas = document.createElement('canvas');
  const wbCanvas = document.createElement('canvas');
  const wrCanvas = document.createElement('canvas');
  wCanvas.width = wbCanvas.width = wrCanvas.width = wSize;
  wCanvas.height = wbCanvas.height = wrCanvas.height = wSize;
  const wCtx = wCanvas.getContext('2d')!;
  const wbCtx = wbCanvas.getContext('2d')!;
  const wrCtx = wrCanvas.getContext('2d')!;
  wCtx.fillStyle = '#755e43';
  wCtx.fillRect(0, 0, wSize, wSize);
  wbCtx.fillStyle = 'rgb(134,134,134)';
  wbCtx.fillRect(0, 0, wSize, wSize);
  wrCtx.fillStyle = 'rgb(206,206,206)';
  wrCtx.fillRect(0, 0, wSize, wSize);
  const crateScale = wSize / 512;
  const seamPx = Math.max(3, Math.round(6 * crateScale));
  for (let p = 0; p < 5; p++) {
    const py = p * (wSize / 5);
    wCtx.fillStyle = p % 2 === 0 ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.05)';
    wCtx.fillRect(0, py, wSize, wSize / 5);
    wCtx.fillStyle = 'rgba(28, 20, 12, 0.55)';
    wCtx.fillRect(0, py, wSize, seamPx);
    wbCtx.fillStyle = 'rgb(52,52,52)';
    wbCtx.fillRect(0, py, wSize, seamPx);
  }
  const crateGrainCount = lowEnd ? 240 : 650;
  for (let i = 0; i < crateGrainCount; i++) {
    const gx = rand() * wSize;
    const gy = rand() * wSize;
    const gw = (16 + rand() * 38) * crateScale;
    wCtx.fillStyle = 'rgba(42, 30, 16, 0.16)';
    wCtx.fillRect(gx, gy, gw, 2);
    wbCtx.fillStyle = 'rgba(104,104,104,0.32)';
    wbCtx.fillRect(gx, gy, gw, 2);
  }
  const borderLw = Math.round(32 * crateScale);
  const halfBorder = borderLw / 2;
  const cornerSz = Math.round(55 * crateScale);
  wCtx.strokeStyle = '#3f311f';
  wCtx.lineWidth = borderLw;
  wCtx.strokeRect(halfBorder, halfBorder, wSize - borderLw, wSize - borderLw);
  wCtx.fillStyle = '#262928';
  wrCtx.fillStyle = 'rgb(96,96,96)';
  for (const [cx, cy] of [
    [0, 0],
    [wSize - cornerSz, 0],
    [0, wSize - cornerSz],
    [wSize - cornerSz, wSize - cornerSz],
  ]) {
    wCtx.fillRect(cx, cy, cornerSz, cornerSz);
    wrCtx.fillRect(cx, cy, cornerSz, cornerSz);
  }
  const crateAlbedo = makeTex(wCanvas, true);
  const crateBump = makeTex(wbCanvas, false);
  const crateRoughness = makeTex(wrCanvas, false);

  // 6. Woven Burlap Sandbag PBR
  const sbSize = subSize;
  const sbCanvas = document.createElement('canvas');
  const sbbCanvas = document.createElement('canvas');
  const sbrCanvas = document.createElement('canvas');
  sbCanvas.width = sbbCanvas.width = sbrCanvas.width = sbSize;
  sbCanvas.height = sbbCanvas.height = sbrCanvas.height = sbSize;
  const sbCtx = sbCanvas.getContext('2d')!;
  const sbbCtx = sbbCanvas.getContext('2d')!;
  const sbrCtx = sbrCanvas.getContext('2d')!;
  sbCtx.fillStyle = '#8b806e';
  sbCtx.fillRect(0, 0, sbSize, sbSize);
  sbbCtx.fillStyle = 'rgb(128,128,128)';
  sbbCtx.fillRect(0, 0, sbSize, sbSize);
  sbrCtx.fillStyle = 'rgb(236,236,236)';
  sbrCtx.fillRect(0, 0, sbSize, sbSize);
  for (let y = 0; y < sbSize; y += 6) {
    sbCtx.fillStyle = y % 12 === 0 ? 'rgba(45, 34, 20, 0.14)' : 'rgba(215, 205, 190, 0.09)';
    sbCtx.fillRect(0, y, sbSize, 3);
    sbbCtx.fillStyle = y % 12 === 0 ? 'rgb(94,94,94)' : 'rgb(164,164,164)';
    sbbCtx.fillRect(0, y, sbSize, 3);
  }
  for (let x = 0; x < sbSize; x += 6) {
    sbCtx.fillStyle = x % 12 === 0 ? 'rgba(45, 34, 20, 0.12)' : 'rgba(215, 205, 190, 0.08)';
    sbCtx.fillRect(x, 0, 3, sbSize);
    sbbCtx.fillStyle = x % 12 === 0 ? 'rgba(90,90,90,0.45)' : 'rgba(170,170,170,0.45)';
    sbbCtx.fillRect(x, 0, 3, sbSize);
  }
  const sandbagAlbedo = makeTex(sbCanvas, true);
  const sandbagBump = makeTex(sbbCanvas, false);
  const sandbagRoughness = makeTex(sbrCanvas, false);

  // 7. Military Heavy Weathered Tent & Truck Canvas PBR (neutral tintable)
  const tSize = subSize;
  const tCanvas = document.createElement('canvas');
  const tbCanvas = document.createElement('canvas');
  const trCanvas = document.createElement('canvas');
  tCanvas.width = tbCanvas.width = trCanvas.width = tSize;
  tCanvas.height = tbCanvas.height = trCanvas.height = tSize;
  const tCtx = tCanvas.getContext('2d')!;
  const tbCtx = tbCanvas.getContext('2d')!;
  const trCtx = trCanvas.getContext('2d')!;
  tCtx.fillStyle = '#dad8d0';
  tCtx.fillRect(0, 0, tSize, tSize);
  tbCtx.fillStyle = 'rgb(128,128,128)';
  tbCtx.fillRect(0, 0, tSize, tSize);
  trCtx.fillStyle = 'rgb(228,228,228)';
  trCtx.fillRect(0, 0, tSize, tSize);
  for (let i = 0; i < tSize; i += 6) {
    tbCtx.fillStyle = i % 12 === 0 ? 'rgba(155,155,155,0.45)' : 'rgba(102,102,102,0.45)';
    tbCtx.fillRect(i, 0, 3, tSize);
    tbCtx.fillRect(0, i, tSize, 3);
  }
  const tentWeatherCount = lowEnd ? 240 : 650;
  for (let i = 0; i < tentWeatherCount; i++) {
    tCtx.fillStyle =
      i % 2 === 0 ? 'rgba(55, 50, 45, 0.08)' : 'rgba(235, 232, 224, 0.07)';
    tCtx.fillRect(rand() * tSize, rand() * tSize, 10 + rand() * 26, 4 + rand() * 12);
  }
  tCtx.strokeStyle = 'rgba(40, 36, 30, 0.32)';
  tCtx.lineWidth = 3;
  for (let sx = subStep; sx < tSize; sx += subStep) {
    tCtx.beginPath();
    tCtx.moveTo(sx, 0);
    tCtx.lineTo(sx, tSize);
    tCtx.stroke();
    tbCtx.strokeStyle = 'rgb(76,76,76)';
    tbCtx.lineWidth = 3.5;
    tbCtx.beginPath();
    tbCtx.moveTo(sx, 0);
    tbCtx.lineTo(sx, tSize);
    tbCtx.stroke();
  }
  const tentMud = tCtx.createLinearGradient(0, 0, 0, tSize);
  tentMud.addColorStop(0, 'rgba(92,85,76,0)');
  tentMud.addColorStop(0.78, 'rgba(92,85,76,0.08)');
  tentMud.addColorStop(1, 'rgba(92,85,76,0.24)');
  tCtx.fillStyle = tentMud;
  tCtx.fillRect(0, 0, tSize, tSize);

  const tentCanvasAlbedo = makeTex(tCanvas, true, 2, 2);
  const tentCanvasBump = makeTex(tbCanvas, false, 2, 2);
  const tentCanvasRoughness = makeTex(trCanvas, false, 2, 2);

  // 7b. Muddy Off-Road Tire Rubber Tread PBR (#242526 tintable)
  const ruSize = subSize;
  const ruCan = document.createElement('canvas');
  const rubCan = document.createElement('canvas');
  const rurCan = document.createElement('canvas');
  ruCan.width = rubCan.width = rurCan.width = ruSize;
  ruCan.height = rubCan.height = rurCan.height = ruSize;
  const ruCtx = ruCan.getContext('2d')!;
  const rubCtx = rubCan.getContext('2d')!;
  const rurCtx = rurCan.getContext('2d')!;
  ruCtx.fillStyle = '#dcdcdc';
  ruCtx.fillRect(0, 0, ruSize, ruSize);
  rubCtx.fillStyle = 'rgb(110,110,110)';
  rubCtx.fillRect(0, 0, ruSize, ruSize);
  rurCtx.fillStyle = 'rgb(218,218,218)';
  rurCtx.fillRect(0, 0, ruSize, ruSize);
  for (let y = 0; y < ruSize; y += 28) {
    ruCtx.fillStyle = 'rgba(130, 122, 112, 0.34)';
    ruCtx.fillRect(0, y, ruSize, 8);
    ruCtx.fillStyle = '#989a9c';
    ruCtx.fillRect(0, y + 8, ruSize, 16);
    rubCtx.fillStyle = 'rgb(208,208,208)';
    rubCtx.fillRect(0, y + 8, ruSize, 16);
    rurCtx.fillStyle = 'rgb(176,176,176)';
    rurCtx.fillRect(0, y + 8, ruSize, 16);
  }
  const rubberAlbedo = makeTex(ruCan, true, 2, 2);
  const rubberBump = makeTex(rubCan, false, 2, 2);
  const rubberRoughness = makeTex(rurCan, false, 2, 2);

  // 7c. Pebbled Tactical Leather PBR
  const lSize = subSize;
  const lCan = document.createElement('canvas');
  const lbCan = document.createElement('canvas');
  const lrCan = document.createElement('canvas');
  lCan.width = lbCan.width = lrCan.width = lSize;
  lCan.height = lbCan.height = lrCan.height = lSize;
  const lCtx = lCan.getContext('2d')!;
  const lbCtx = lbCan.getContext('2d')!;
  const lrCtx = lrCan.getContext('2d')!;
  lCtx.fillStyle = '#6f482c';
  lCtx.fillRect(0, 0, lSize, lSize);
  lbCtx.fillStyle = 'rgb(128,128,128)';
  lbCtx.fillRect(0, 0, lSize, lSize);
  lrCtx.fillStyle = 'rgb(154,154,154)';
  lrCtx.fillRect(0, 0, lSize, lSize);
  const leatherPebbles = lowEnd ? 360 : 1000;
  for (let i = 0; i < leatherPebbles; i++) {
    const lx = rand() * lSize;
    const ly = rand() * lSize;
    const lr = 1.5 + rand() * 3.5;
    const bright = rand() > 0.5;
    lCtx.fillStyle = bright ? 'rgba(164,118,82,0.16)' : 'rgba(54,32,18,0.18)';
    lCtx.beginPath();
    lCtx.arc(lx, ly, lr, 0, Math.PI * 2);
    lCtx.fill();
    lbCtx.fillStyle = bright ? 'rgba(170,170,170,0.4)' : 'rgba(92,92,92,0.4)';
    lbCtx.beginPath();
    lbCtx.arc(lx, ly, lr, 0, Math.PI * 2);
    lbCtx.fill();
  }
  const leatherAlbedo = makeTex(lCan, true);
  const leatherBump = makeTex(lbCan, false);
  const leatherRoughness = makeTex(lrCan, false);

  // 8. Neutral Winter Dust & Smoke Sprite
  const dCanvas = document.createElement('canvas');
  dCanvas.width = 64;
  dCanvas.height = 64;
  const dCtx = dCanvas.getContext('2d')!;
  const rad = dCtx.createRadialGradient(32, 32, 0, 32, 32, 32);
  rad.addColorStop(0, 'rgba(218, 222, 226, 0.85)');
  rad.addColorStop(0.45, 'rgba(182, 186, 190, 0.35)');
  rad.addColorStop(1, 'rgba(156, 160, 164, 0)');
  dCtx.fillStyle = rad;
  dCtx.fillRect(0, 0, 64, 64);

  const dustSprite = new THREE.CanvasTexture(dCanvas);
  dustSprite.colorSpace = THREE.SRGBColorSpace;
  dustSprite.generateMipmaps = true;
  dustSprite.anisotropy = anisotropy;

  return {
    anisotropy,
    groundAlbedo,
    groundBump,
    tireTrackMap,
    chainLinkMap,
    armorAlbedo,
    armorBump,
    armorRoughness,
    steelAlbedo,
    steelBump,
    steelRoughness,
    concreteAlbedo,
    concreteBump,
    concreteRoughness,
    cinderAlbedo,
    cinderBump,
    brickAlbedo,
    brickBump,
    crateAlbedo,
    crateBump,
    crateRoughness,
    sandbagAlbedo,
    sandbagBump,
    sandbagRoughness,
    tentCanvasAlbedo,
    tentCanvasBump,
    tentCanvasRoughness,
    rubberAlbedo,
    rubberBump,
    rubberRoughness,
    leatherAlbedo,
    leatherBump,
    leatherRoughness,
    dustSprite,
    dispose: () => {
      groundAlbedo.dispose();
      groundBump.dispose();
      tireTrackMap.dispose();
      chainLinkMap.dispose();
      armorAlbedo.dispose();
      armorBump.dispose();
      armorRoughness.dispose();
      steelAlbedo.dispose();
      steelBump.dispose();
      steelRoughness.dispose();
      concreteAlbedo.dispose();
      concreteBump.dispose();
      concreteRoughness.dispose();
      cinderAlbedo.dispose();
      cinderBump.dispose();
      brickAlbedo.dispose();
      brickBump.dispose();
      crateAlbedo.dispose();
      crateBump.dispose();
      crateRoughness.dispose();
      sandbagAlbedo.dispose();
      sandbagBump.dispose();
      sandbagRoughness.dispose();
      tentCanvasAlbedo.dispose();
      tentCanvasBump.dispose();
      tentCanvasRoughness.dispose();
      rubberAlbedo.dispose();
      rubberBump.dispose();
      rubberRoughness.dispose();
      leatherAlbedo.dispose();
      leatherBump.dispose();
      leatherRoughness.dispose();
      dustSprite.dispose();
    },
  };
}

/**
 * Loads an image texture (.png/.jpg/.webp) offline-first via ObjectURL backed by
 * ModernOpsFullCacheDB so Android WebView never hits CORS errors.
 */
export async function loadCachedTextureSmart(
  localPath: string,
  remoteUrl: string
): Promise<THREE.Texture | null> {
  const objectUrl = await fetchAssetBlobUrlSmart(localPath, remoteUrl, {
    kind: 'image',
  });
  if (!objectUrl) return null;
  try {
    const loader = new THREE.TextureLoader();
    const tex = await loader.loadAsync(objectUrl);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  } catch {
    return null;
  }
}
