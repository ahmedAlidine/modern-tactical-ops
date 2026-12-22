import * as THREE from 'three';

export type P40MaterialPart =
  | 'camo'
  | 'fuselage'
  | 'nose'
  | 'belly'
  | 'spinner'
  | 'propBlade'
  | 'canopyFrame'
  | 'canopyGlass'
  | 'exhaust';

interface WeatheringMaps {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
}

export interface P40WeatheringBundle {
  anisotropy: number;
  materials: Record<P40MaterialPart, THREE.Material>;
  textures: THREE.Texture[];
  refCount: number;
}

let cachedBundle: P40WeatheringBundle | null = null;

function createSeededRandom(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function makeQuadContexts(w: number, h: number, downscaleHalf = false) {
  const pw = downscaleHalf ? Math.max(1, Math.round(w * 0.5)) : w;
  const ph = downscaleHalf ? Math.max(1, Math.round(h * 0.5)) : h;
  const cAlbedo = document.createElement('canvas');
  const cBump = document.createElement('canvas');
  cAlbedo.width = cBump.width = pw;
  cAlbedo.height = cBump.height = ph;

  const aCtx = cAlbedo.getContext('2d')!;
  const bCtx = cBump.getContext('2d')!;

  if (downscaleHalf) {
    aCtx.scale(0.5, 0.5);
    bCtx.scale(0.5, 0.5);
  }

  bCtx.fillStyle = 'rgb(128, 128, 128)';
  bCtx.fillRect(0, 0, w, h);

  return { cAlbedo, cBump, aCtx, bCtx };
}

function finalizeQuadTextures(
  canvases: ReturnType<typeof makeQuadContexts>,
  repeatWrap: boolean,
  anisotropy: number,
  trackedTextures: THREE.Texture[]
): WeatheringMaps {
  const configure = (canvas: HTMLCanvasElement, isColor: boolean) => {
    const tex = new THREE.CanvasTexture(canvas);
    if (isColor) {
      tex.colorSpace = THREE.SRGBColorSpace;
    }
    if (repeatWrap) {
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
    } else {
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.ClampToEdgeWrapping;
    }
    tex.generateMipmaps = true;
    tex.anisotropy = anisotropy;
    trackedTextures.push(tex);
    return tex;
  };

  return {
    map: configure(canvases.cAlbedo, true),
    bumpMap: configure(canvases.cBump, false),
  };
}

/**
 * Draws organic sun-bleached desert mottling & micro-grain into albedo + bump + roughness.
 */
function paintSurfaceWeatherGrain(
  ctxSet: ReturnType<typeof makeQuadContexts>,
  w: number,
  h: number,
  rand: () => number,
  speckCount: number,
  seamless = true
) {
  const { aCtx, bCtx } = ctxSet;
  for (let i = 0; i < speckCount; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const rw = 2 + rand() * 14;
    const rh = 1.5 + rand() * 6;
    const light = rand() > 0.5;
    aCtx.fillStyle = light
      ? `rgba(222, 204, 170, ${0.03 + rand() * 0.05})`
      : `rgba(42, 34, 24, ${0.03 + rand() * 0.06})`;
    bCtx.fillStyle = light ? 'rgba(148, 148, 148, 0.16)' : 'rgba(108, 108, 108, 0.16)';

    const oxs = seamless && x + rw > w ? [0, -w] : [0];
    const oys = seamless && y + rh > h ? [0, -h] : [0];
    for (const ox of oxs) {
      for (const oy of oys) {
        aCtx.fillRect(x + ox, y + oy, rw, rh);
        bCtx.fillRect(x + ox, y + oy, rw, rh);
      }
    }
  }
}

function paintPanelsAndRivets(
  ctxSet: ReturnType<typeof makeQuadContexts>,
  w: number,
  h: number,
  stepX: number,
  stepY: number,
  rand: () => number,
  rivetSpacing = 14
) {
  const { aCtx, bCtx } = ctxSet;

  const drawSeam = (x1: number, y1: number, x2: number, y2: number) => {
    aCtx.strokeStyle = 'rgba(228, 214, 186, 0.14)';
    aCtx.lineWidth = 2.6;
    aCtx.beginPath();
    aCtx.moveTo(x1 + 1, y1 + 1);
    aCtx.lineTo(x2 + 1, y2 + 1);
    aCtx.stroke();

    aCtx.strokeStyle = 'rgba(26, 20, 14, 0.56)';
    aCtx.lineWidth = 1.8;
    aCtx.beginPath();
    aCtx.moveTo(x1, y1);
    aCtx.lineTo(x2, y2);
    aCtx.stroke();

    bCtx.strokeStyle = 'rgb(38, 38, 38)';
    bCtx.lineWidth = 2.6;
    bCtx.beginPath();
    bCtx.moveTo(x1, y1);
    bCtx.lineTo(x2, y2);
    bCtx.stroke();
  };

  const drawRivetDot = (rx: number, ry: number, rRadius = 1.9) => {
    if (rx < 0 || rx >= w || ry < 0 || ry >= h) return;
    aCtx.fillStyle = 'rgba(28, 22, 16, 0.58)';
    aCtx.beginPath();
    aCtx.arc(rx, ry, rRadius + 0.8, 0, Math.PI * 2);
    aCtx.fill();

    aCtx.fillStyle = rand() > 0.28 ? 'rgba(208, 212, 215, 0.78)' : 'rgba(136, 102, 72, 0.72)';
    aCtx.beginPath();
    aCtx.arc(rx - 0.3, ry - 0.3, rRadius, 0, Math.PI * 2);
    aCtx.fill();

    bCtx.fillStyle = 'rgb(248, 248, 248)';
    bCtx.beginPath();
    bCtx.arc(rx, ry, rRadius + 0.35, 0, Math.PI * 2);
    bCtx.fill();
  };

  for (let y = 0; y <= h; y += stepY) {
    drawSeam(0, y, w, y);
    for (let x = rivetSpacing * 0.5; x < w; x += rivetSpacing) {
      const jx = (rand() - 0.5) * 0.8;
      drawRivetDot(x + jx, y - 5.5);
      drawRivetDot(x + jx, y + 5.5);
    }
  }

  for (let x = 0; x <= w; x += stepX) {
    drawSeam(x, 0, x, h);
    for (let y = rivetSpacing * 0.5; y < h; y += rivetSpacing) {
      const jy = (rand() - 0.5) * 0.8;
      drawRivetDot(x - 5.5, y + jy);
      drawRivetDot(x + 5.5, y + jy);
    }
  }

  // Mid-panel rib rivet rows
  for (let y = stepY * 0.5; y < h; y += stepY) {
    for (let x = rivetSpacing; x < w; x += rivetSpacing * 1.35) {
      drawRivetDot(x, y, 1.55);
    }
  }
}

/**
 * Draws realistic rust corrosion blooms near panel edges, corners, and joints.
 */
function paintRustBlooms(
  ctxSet: ReturnType<typeof makeQuadContexts>,
  w: number,
  h: number,
  anchors: Array<[number, number]>,
  rand: () => number,
  scale = 1
) {
  const { aCtx, bCtx } = ctxSet;
  for (const [ax, ay] of anchors) {
    const blobs = 4 + Math.floor(rand() * 5);
    for (let b = 0; b < blobs; b++) {
      const ox = ax + (rand() - 0.5) * 34 * scale;
      const oy = ay + (rand() - 0.5) * 28 * scale;
      const rad = (6 + rand() * 18) * scale;

      const grad = aCtx.createRadialGradient(ox, oy, rad * 0.15, ox, oy, rad);
      grad.addColorStop(0, `rgba(74, 30, 12, ${0.58 + rand() * 0.25})`);
      grad.addColorStop(0.5, `rgba(122, 56, 22, ${0.42 + rand() * 0.2})`);
      grad.addColorStop(1, 'rgba(138, 72, 32, 0)');
      aCtx.fillStyle = grad;
      aCtx.beginPath();
      aCtx.arc(ox, oy, rad, 0, Math.PI * 2);
      aCtx.fill();

      for (let p = 0; p < 12; p++) {
        const px = ox + (rand() - 0.5) * rad * 1.2;
        const py = oy + (rand() - 0.5) * rad * 1.2;
        const pr = 1 + rand() * 2.4;
        bCtx.fillStyle = rand() > 0.45 ? 'rgba(65, 65, 65, 0.5)' : 'rgba(175, 175, 175, 0.45)';
        bCtx.fillRect(px, py, pr, pr);
      }
    }
  }
}

function paintMetallicScratches(
  ctxSet: ReturnType<typeof makeQuadContexts>,
  w: number,
  h: number,
  rand: () => number,
  scratchCount: number,
  chipCount: number
) {
  const { aCtx, bCtx } = ctxSet;

  for (let i = 0; i < scratchCount; i++) {
    const x1 = rand() * w;
    const y1 = rand() * h;
    const angle = (rand() - 0.5) * 0.9;
    const len = 12 + rand() * 52;
    const x2 = x1 + Math.cos(angle) * len;
    const y2 = y1 + Math.sin(angle) * len;
    const width = 0.8 + rand() * 1.9;

    aCtx.strokeStyle = 'rgba(34, 28, 22, 0.45)';
    aCtx.lineWidth = width + 1.4;
    aCtx.lineCap = 'round';
    aCtx.beginPath();
    aCtx.moveTo(x1, y1);
    aCtx.lineTo(x2, y2);
    aCtx.stroke();

    aCtx.strokeStyle = rand() > 0.35 ? '#d4dbe2' : '#bcc5ce';
    aCtx.lineWidth = width;
    aCtx.beginPath();
    aCtx.moveTo(x1, y1);
    aCtx.lineTo(x2, y2);
    aCtx.stroke();

    bCtx.strokeStyle = 'rgb(92, 92, 92)';
    bCtx.lineWidth = width + 0.6;
    bCtx.beginPath();
    bCtx.moveTo(x1, y1);
    bCtx.lineTo(x2, y2);
    bCtx.stroke();
  }

  for (let i = 0; i < chipCount; i++) {
    const cx = rand() * w;
    const cy = rand() * h;
    const rx = 3 + rand() * 11;
    const ry = 2 + rand() * 6;
    const rot = rand() * Math.PI;

    aCtx.fillStyle = 'rgba(36, 30, 22, 0.45)';
    aCtx.beginPath();
    aCtx.ellipse(cx + 1, cy + 1, rx + 1.1, ry + 1.1, rot, 0, Math.PI * 2);
    aCtx.fill();

    aCtx.fillStyle = '#cdd5dd';
    aCtx.beginPath();
    aCtx.ellipse(cx, cy, rx, ry, rot, 0, Math.PI * 2);
    aCtx.fill();

    bCtx.fillStyle = 'rgb(98, 98, 98)';
    bCtx.beginPath();
    bCtx.ellipse(cx, cy, rx, ry, rot, 0, Math.PI * 2);
    bCtx.fill();
  }
}

/**
 * Paints seamless weathered desert-sand & faded olive-green camouflage base.
 */
function paintDesertOliveCamoBase(
  aCtx: CanvasRenderingContext2D,
  w: number,
  h: number,
  rand: () => number
) {
  // Base low-visibility F-35 / F-16 stealth gunship gray (Have Glass V)
  aCtx.fillStyle = '#5a636e';
  aCtx.fillRect(0, 0, w, h);

  // Subtle metallic RAM coating sheen modulation
  for (let i = 0; i < 40; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const r = 40 + rand() * 88;
    aCtx.fillStyle =
      rand() > 0.5 ? 'rgba(62, 70, 80, 0.22)' : 'rgba(118, 128, 140, 0.16)';
    for (const ox of [-w, 0, w]) {
      for (const oy of [-h, 0, h]) {
        aCtx.beginPath();
        aCtx.arc(x + ox, y + oy, r, 0, Math.PI * 2);
        aCtx.fill();
      }
    }
  }

  // Angular low-vis stealth radar-absorbent sawtooth seam bands
  const patches = [
    [0.14, 0.16, 0.24, 0.15, 0.12, '#474f5a'],
    [0.7, 0.2, 0.26, 0.16, -0.1, '#3e4650'],
    [0.36, 0.54, 0.27, 0.14, 0.08, '#6c7682'],
    [0.84, 0.72, 0.22, 0.18, 0.18, '#4a525d'],
    [0.14, 0.82, 0.2, 0.13, -0.14, '#707b87'],
  ] as const;

  for (const [nx, ny, nrx, nry, rot, col] of patches) {
    const cx = nx * w;
    const cy = ny * h;
    const rx = nrx * w;
    const ry = nry * h;
    aCtx.fillStyle = col;
    for (const ox of [-w, 0, w]) {
      for (const oy of [-h, 0, h]) {
        aCtx.save();
        aCtx.translate(cx + ox, cy + oy);
        aCtx.rotate(rot);
        aCtx.fillRect(-rx, -ry * 0.65, rx * 2, ry * 1.3);
        aCtx.restore();
      }
    }
  }

  // Crisp light-gray RAM panel edge tape lines
  aCtx.strokeStyle = 'rgba(138, 148, 160, 0.45)';
  aCtx.lineWidth = 4;
  for (let y = 128; y < h; y += 256) {
    aCtx.beginPath();
    aCtx.moveTo(0, y);
    aCtx.lineTo(w, y);
    aCtx.stroke();
  }
}

function buildP40WeatheringBundle(maxAnisotropy: number): P40WeatheringBundle {
  const anisotropy = Math.max(1, Math.min(maxAnisotropy, 4));
  const rand = createSeededRandom(194207);
  const trackedTextures: THREE.Texture[] = [];

  // =========================================================================
  // 1. Upper Wings & Tail Weathering Texture Set (512 x 512)
  // =========================================================================
  const camoCtx = makeQuadContexts(1024, 1024, true);
  paintDesertOliveCamoBase(camoCtx.aCtx, 1024, 1024, rand);
  paintSurfaceWeatherGrain(camoCtx, 1024, 1024, rand, 650, true);
  paintPanelsAndRivets(camoCtx, 1024, 1024, 256, 256, rand, 28);

  const camoRustAnchors: Array<[number, number]> = [];
  for (let gx = 0; gx <= 1024; gx += 256) {
    for (let gy = 0; gy <= 1024; gy += 256) {
      if (rand() > 0.35) camoRustAnchors.push([gx, gy]);
    }
  }
  paintRustBlooms(camoCtx, 1024, 1024, camoRustAnchors, rand, 1.1);
  paintMetallicScratches(camoCtx, 1024, 1024, rand, 45, 22);
  const camoMaps = finalizeQuadTextures(camoCtx, true, anisotropy, trackedTextures);

  const camoMat = new THREE.MeshLambertMaterial({
    ...camoMaps,
    bumpScale: 0.032,
    transparent: false,
    opacity: 1.0,
    depthWrite: true,
    depthTest: true,
    side: THREE.DoubleSide,
  });

  // =========================================================================
  // 2. Main & Rear Fuselage Skin (512 x 512)
  //    u=0/1 is BOTTOM belly, u=0.5 is TOP spine
  // =========================================================================
  const fuseCtx = makeQuadContexts(1024, 1024, true);
  paintDesertOliveCamoBase(fuseCtx.aCtx, 1024, 1024, rand);

  // Cool stealth-gray lower belly wrapping u in [0..0.16] and [0.84..1.0]
  const paintBellyHalf = (startX: number, endX: number) => {
    const width = endX - startX;
    fuseCtx.aCtx.fillStyle = '#747e8a';
    fuseCtx.aCtx.fillRect(startX, 0, width, 1024);
    const edgeX = startX === 0 ? endX : startX;
    fuseCtx.aCtx.strokeStyle = 'rgba(56, 64, 74, 0.55)';
    fuseCtx.aCtx.lineWidth = 5;
    fuseCtx.aCtx.beginPath();
    fuseCtx.aCtx.moveTo(edgeX, 0);
    fuseCtx.aCtx.lineTo(edgeX, 1024);
    fuseCtx.aCtx.stroke();
  };
  paintBellyHalf(0, 168);
  paintBellyHalf(856, 1024);

  // Low-visibility modern tactical squadron star/bar stencil on rear fuselage flanks
  for (const fx of [282, 742]) {
    fuseCtx.aCtx.save();
    fuseCtx.aCtx.strokeStyle = 'rgba(203, 213, 225, 0.65)';
    fuseCtx.aCtx.fillStyle = 'rgba(30, 41, 59, 0.72)';
    fuseCtx.aCtx.lineWidth = 2.6;
    fuseCtx.aCtx.beginPath();
    fuseCtx.aCtx.arc(fx, 542, 18, 0, Math.PI * 2);
    fuseCtx.aCtx.fill();
    fuseCtx.aCtx.stroke();
    fuseCtx.aCtx.fillStyle = 'rgba(56, 189, 248, 0.75)';
    fuseCtx.aCtx.fillRect(fx - 26, 538, 12, 8);
    fuseCtx.aCtx.fillRect(fx + 14, 538, 12, 8);
    fuseCtx.aCtx.beginPath();
    fuseCtx.aCtx.arc(fx, 542, 5, 0, Math.PI * 2);
    fuseCtx.aCtx.fill();
    fuseCtx.aCtx.restore();
  }

  paintSurfaceWeatherGrain(fuseCtx, 1024, 1024, rand, 600, true);
  paintPanelsAndRivets(fuseCtx, 1024, 1024, 128, 170, rand, 26);
  paintRustBlooms(
    fuseCtx,
    1024,
    1024,
    [
      [168, 170],
      [856, 170],
      [512, 340],
      [256, 510],
      [768, 510],
      [384, 680],
      [640, 680],
      [128, 850],
      [896, 850],
    ],
    rand,
    1.05
  );
  paintMetallicScratches(fuseCtx, 1024, 1024, rand, 44, 20);
  const fuseMaps = finalizeQuadTextures(fuseCtx, true, anisotropy, trackedTextures);

  const fuselageMat = new THREE.MeshLambertMaterial({
    ...fuseMaps,
    bumpScale: 0.032,
    transparent: false,
    opacity: 1.0,
    depthWrite: true,
    depthTest: true,
    side: THREE.DoubleSide,
  });

  // =========================================================================
  // 3. Nose Shark-Mouth Cowling, Angry Eyes & Exhaust Soot Streaks (512 x 512)
  // =========================================================================
  const noseCtx = makeQuadContexts(1024, 1024, true);
  const na = noseCtx.aCtx;
  const nb = noseCtx.bCtx;

  na.fillStyle = '#5a636e';
  na.fillRect(0, 0, 1024, 1024);

  // Low-vis stealth RAM nose panels wrapping cleanly around top crown (u=0 / u=1)
  na.fillStyle = '#3e4650';
  na.fillRect(0, 740, 1024, 284);
  na.fillStyle = '#6c7682';
  for (const [cx, cy, rw, rh] of [
    [160, 320, 140, 220],
    [864, 320, 140, 220],
    [0, 220, 120, 240],
    [904, 220, 120, 240],
  ] as const) {
    na.fillRect(cx, cy, rw, rh);
  }

  // Light tactical underside chin & stealth gray belly seam
  na.fillStyle = '#747e8a';
  na.fillRect(368, 0, 288, 1024);
  na.strokeStyle = 'rgba(148, 163, 184, 0.45)';
  na.lineWidth = 4;
  na.strokeRect(368, 0, 288, 1024);

  // Sharp cowling grain, panel seams, Dzus fasteners & rivets
  paintSurfaceWeatherGrain(noseCtx, 1024, 1024, rand, 520, false);
  paintPanelsAndRivets(noseCtx, 1024, 1024, 128, 170, rand, 24);

  // Forward intake lip metallic paint-wear (around y = 970..1024 right behind spinner)
  for (let x = 0; x < 1024; x += 22) {
    const chW = 6 + rand() * 14;
    const chH = 8 + rand() * 24;
    na.fillStyle = '#cdd5dd';
    na.fillRect(x, 1024 - chH, chW, chH);
  }

  // Perforated 5x3 Cooling Louver Holes on both forward cowling cheeks
  for (const louvU of [214, 810]) {
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 5; col++) {
        const lx = louvU + (row - 1) * 11;
        const ly = 884 + col * 22;
        na.fillStyle = '#181410';
        na.beginPath();
        na.ellipse(lx, ly, 3.2, 5.2, 0, 0, Math.PI * 2);
        na.fill();
        nb.fillStyle = 'rgb(30, 30, 30)';
        nb.beginPath();
        nb.ellipse(lx, ly, 3.6, 5.6, 0, 0, Math.PI * 2);
        nb.fill();
      }
    }
  }

  // Long dark Exhaust Soot & Oil Grime Streaks trailing rearward (toward y=0)
  for (const exU of [206, 818]) {
    const sootGrad = na.createLinearGradient(exU, 850, exU, 0);
    sootGrad.addColorStop(0, 'rgba(18, 15, 13, 0.88)');
    sootGrad.addColorStop(0.35, 'rgba(26, 21, 17, 0.82)');
    sootGrad.addColorStop(0.75, 'rgba(38, 30, 24, 0.62)');
    sootGrad.addColorStop(1, 'rgba(48, 38, 30, 0.36)');

    na.save();
    na.fillStyle = sootGrad;
    na.beginPath();
    na.moveTo(exU - 16, 824);
    na.quadraticCurveTo(exU - 28, 430, exU - 42, 0);
    na.lineTo(exU + 46, 0);
    na.quadraticCurveTo(exU + 28, 430, exU + 16, 824);
    na.closePath();
    na.fill();

    for (let s = 0; s < 6; s++) {
      const sy = 804 - s * 112;
      na.fillStyle = '#14100d';
      na.beginPath();
      na.ellipse(exU, sy, 10, 24, 0, 0, Math.PI * 2);
      na.fill();

      const pGrad = na.createLinearGradient(exU, sy, exU, Math.max(0, sy - 220));
      pGrad.addColorStop(0, 'rgba(12, 10, 9, 0.78)');
      pGrad.addColorStop(1, 'rgba(38, 28, 20, 0)');
      na.fillStyle = pGrad;
      na.beginPath();
      na.moveTo(exU - 9, sy);
      na.lineTo(exU - 18, Math.max(0, sy - 220));
      na.lineTo(exU + 18, Math.max(0, sy - 220));
      na.lineTo(exU + 9, sy);
      na.closePath();
      na.fill();

      nb.fillStyle = 'rgb(228, 228, 228)';
      nb.beginPath();
      nb.ellipse(exU, sy, 11, 26, 0, 0, Math.PI * 2);
      nb.fill();
    }
    na.restore();
  }

  // Modern F-35 / F-16 Low-Vis Tactical Nose Stripe, Intake Danger Triangles & Formation Slit Lights
  for (const side of ['left', 'right'] as const) {
    const sx = side === 'left' ? 304 : 720;
    na.save();
    // Subtle amber/cyan intake caution chevron
    na.strokeStyle = 'rgba(245, 158, 11, 0.82)';
    na.lineWidth = 4;
    na.beginPath();
    na.moveTo(sx - 28, 650);
    na.lineTo(sx, 686);
    na.lineTo(sx + 28, 650);
    na.stroke();

    // Glowing low-vis slime formation strip light
    na.fillStyle = 'rgba(134, 239, 172, 0.82)';
    na.fillRect(sx - 44, 520, 88, 9);
    na.strokeStyle = '#1e293b';
    na.lineWidth = 2;
    na.strokeRect(sx - 44, 520, 88, 9);

    // Sawtooth RAM access panel outline
    na.strokeStyle = 'rgba(203, 213, 225, 0.42)';
    na.lineWidth = 3;
    na.strokeRect(sx - 64, 340, 128, 140);

    // Minimalist tactical nose code
    na.fillStyle = 'rgba(226, 232, 240, 0.72)';
    na.font = 'bold 34px monospace';
    na.textAlign = 'center';
    na.fillText('F-35', sx, 424);
    na.restore();
  }

  // Rust spots & realistic weathering scratches OVER shark mouth & eyes for authentic battle wear
  paintRustBlooms(
    noseCtx,
    1024,
    1024,
    [
      [128, 256],
      [896, 256],
      [256, 512],
      [768, 512],
      [384, 768],
      [640, 768],
      [512, 256],
    ],
    rand,
    0.9
  );
  paintMetallicScratches(noseCtx, 1024, 1024, rand, 42, 18);

  const noseMaps = finalizeQuadTextures(noseCtx, false, anisotropy, trackedTextures);
  const noseSharkMat = new THREE.MeshLambertMaterial({
    ...noseMaps,
    bumpScale: 0.03,
    transparent: false,
    opacity: 1.0,
    depthWrite: true,
    depthTest: true,
    side: THREE.DoubleSide,
  });

  // =========================================================================
  // 4. Low-Vis Stealth Gray Underside Skin (1024 x 1024)
  // =========================================================================
  const bellyCtx = makeQuadContexts(1024, 1024, true);
  bellyCtx.aCtx.fillStyle = '#747e8a';
  bellyCtx.aCtx.fillRect(0, 0, 1024, 1024);
  paintSurfaceWeatherGrain(bellyCtx, 1024, 1024, rand, 480, true);
  paintPanelsAndRivets(bellyCtx, 1024, 1024, 128, 170, rand, 26);

  for (let i = 0; i < 16; i++) {
    const ox = rand() * 1024;
    const oy = rand() * 1024;
    const oGrad = bellyCtx.aCtx.createLinearGradient(ox, oy, ox, oy + 120);
    oGrad.addColorStop(0, 'rgba(34, 28, 22, 0.34)');
    oGrad.addColorStop(1, 'rgba(34, 28, 22, 0)');
    bellyCtx.aCtx.fillStyle = oGrad;
    bellyCtx.aCtx.fillRect(ox - 3, oy, 6 + rand() * 8, 120);
  }
  paintRustBlooms(
    bellyCtx,
    1024,
    1024,
    [
      [256, 256],
      [768, 512],
      [512, 768],
      [192, 832],
    ],
    rand,
    0.85
  );
  paintMetallicScratches(bellyCtx, 1024, 1024, rand, 36, 16);
  const bellyMaps = finalizeQuadTextures(bellyCtx, true, anisotropy, trackedTextures);

  const bellyBlueMat = new THREE.MeshLambertMaterial({
    ...bellyMaps,
    bumpScale: 0.026,
    transparent: false,
    opacity: 1.0,
    depthWrite: true,
    depthTest: true,
    side: THREE.DoubleSide,
  });

  // =========================================================================
  // 5. Matte Tactical Gunmetal Canopy Frame & Cockpit Tub (1024 x 1024)
  // =========================================================================
  const frameCtx = makeQuadContexts(1024, 1024, true);
  frameCtx.aCtx.fillStyle = '#252c34';
  frameCtx.aCtx.fillRect(0, 0, 1024, 1024);
  paintSurfaceWeatherGrain(frameCtx, 1024, 1024, rand, 460, true);
  paintPanelsAndRivets(frameCtx, 1024, 1024, 128, 128, rand, 28);
  paintRustBlooms(
    frameCtx,
    1024,
    1024,
    [
      [128, 128],
      [512, 256],
      [840, 384],
      [256, 640],
      [768, 768],
      [512, 896],
    ],
    rand,
    1.15
  );
  paintMetallicScratches(frameCtx, 1024, 1024, rand, 45, 20);
  const frameMaps = finalizeQuadTextures(frameCtx, true, anisotropy, trackedTextures);

  const canopyFrameMat = new THREE.MeshLambertMaterial({
    ...frameMaps,
    bumpScale: 0.03,
    transparent: false,
    opacity: 1.0,
    depthWrite: true,
    depthTest: true,
    side: THREE.DoubleSide,
  });

  // =========================================================================
  // 6. Stealth Radar-Absorbent Nose Radome (1024 x 1024)
  // =========================================================================
  const spinCtx = makeQuadContexts(1024, 1024, true);
  spinCtx.aCtx.fillStyle = '#343b44';
  spinCtx.aCtx.fillRect(0, 0, 1024, 1024);
  paintSurfaceWeatherGrain(spinCtx, 1024, 1024, rand, 360, true);
  paintPanelsAndRivets(spinCtx, 1024, 1024, 256, 256, rand, 32);
  paintMetallicScratches(spinCtx, 1024, 1024, rand, 42, 18);
  paintRustBlooms(spinCtx, 1024, 1024, [[512, 840], [256, 880]], rand, 0.8);
  const spinMaps = finalizeQuadTextures(spinCtx, true, anisotropy, trackedTextures);

  const spinnerSandMat = new THREE.MeshLambertMaterial({
    ...spinMaps,
    bumpScale: 0.024,
    transparent: false,
    opacity: 1.0,
    depthWrite: true,
    depthTest: true,
    side: THREE.DoubleSide,
  });

  // =========================================================================
  // 7. Chipped Propeller Blade Metal (512 x 512)
  // =========================================================================
  const propCtx = makeQuadContexts(512, 512);
  propCtx.aCtx.fillStyle = '#1c1e22';
  propCtx.aCtx.fillRect(0, 0, 512, 512);
  paintMetallicScratches(propCtx, 512, 512, rand, 48, 22);
  const propMaps = finalizeQuadTextures(propCtx, true, anisotropy, trackedTextures);

  const propBlackMat = new THREE.MeshLambertMaterial({
    ...propMaps,
    bumpScale: 0.016,
    transparent: false,
    opacity: 1.0,
    depthWrite: true,
    depthTest: true,
    side: THREE.DoubleSide,
  });

  // =========================================================================
  // 8. Heat-Stained Titanium Stealth Exhaust Nozzle (512 x 512)
  // =========================================================================
  const exhCtx = makeQuadContexts(512, 512);
  exhCtx.aCtx.fillStyle = '#2b2f38';
  exhCtx.aCtx.fillRect(0, 0, 512, 512);
  paintRustBlooms(exhCtx, 512, 512, [[160, 180], [360, 340]], rand, 1.4);
  const exhMaps = finalizeQuadTextures(exhCtx, true, anisotropy, trackedTextures);

  const exhaustMat = new THREE.MeshLambertMaterial({
    ...exhMaps,
    bumpScale: 0.025,
    transparent: false,
    opacity: 1.0,
    depthWrite: true,
    depthTest: true,
    side: THREE.DoubleSide,
  });

  // =========================================================================
  // 9. Independent Tinted Canopy Glass Material
  // =========================================================================
  const canopyGlassMat = new THREE.MeshBasicMaterial({
    color: 0xd4ab52,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
    depthTest: true,
    side: THREE.DoubleSide,
  });

  return {
    anisotropy,
    materials: {
      camo: camoMat,
      fuselage: fuselageMat,
      nose: noseSharkMat,
      belly: bellyBlueMat,
      spinner: spinnerSandMat,
      propBlade: propBlackMat,
      canopyFrame: canopyFrameMat,
      canopyGlass: canopyGlassMat,
      exhaust: exhaustMat,
    },
    textures: trackedTextures,
    refCount: 0,
  };
}

function acquireWeatheringBundle(maxAnisotropy: number): P40WeatheringBundle {
  const clampedAniso = Math.max(1, Math.min(maxAnisotropy, 4));
  if (!cachedBundle) {
    cachedBundle = buildP40WeatheringBundle(clampedAniso);
  }
  cachedBundle.refCount += 1;
  return cachedBundle;
}

export function releaseP40WeatheringBundle() {
  if (!cachedBundle) return;
  cachedBundle.refCount = Math.max(0, cachedBundle.refCount - 1);
  if (cachedBundle.refCount === 0) {
    Object.values(cachedBundle.materials).forEach((m) => m.dispose());
    cachedBundle.textures.forEach((t) => t.dispose());
    cachedBundle = null;
  }
}

/**
 * Unified P-40 Realistic Weathering & PBR Upgrade Function.
 * Traverses any P-40 airframe or scene graph and applies high-res weathered camouflage,
 * rust, bare-metal scratches, rivets (bumpMap/roughnessMap/metalnessMap), shark-mouth
 * exhaust soot, rusted olive canopy framing, and reflective cockpit glass WITHOUT altering geometry.
 */
export function applyP40RealisticWeathering(
  target: THREE.Object3D,
  maxAnisotropy = 4
): () => void {
  const bundle = acquireWeatheringBundle(maxAnisotropy);
  let appliedAny = false;

  target.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const parts = mesh.userData?.p40Parts as P40MaterialPart[] | undefined;
    if (parts && parts.length > 0) {
      mesh.material = parts.map((p) => bundle.materials[p]);
      appliedAny = true;
      return;
    }
    const part = mesh.userData?.p40Part as P40MaterialPart | undefined;
    if (!part) return;
    const nextMat = bundle.materials[part];
    if (nextMat && mesh.material !== nextMat) {
      mesh.material = nextMat;
      appliedAny = true;
    } else if (nextMat && mesh.material === nextMat) {
      appliedAny = true;
    }
  });

  let released = false;
  return () => {
    if (released) return;
    released = true;
    if (appliedAny || bundle.refCount > 0) {
      releaseP40WeatheringBundle();
    }
  };
}
