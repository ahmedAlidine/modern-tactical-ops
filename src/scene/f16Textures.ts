import * as THREE from 'three';

function createSeededRandom(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export interface F16MaterialBundle {
  airframeMat: THREE.MeshLambertMaterial;
  airframeLightMat: THREE.MeshLambertMaterial;
  radomeMat: THREE.MeshLambertMaterial;
  tailFinMat: THREE.MeshLambertMaterial;
  lowVisDecalMat: THREE.MeshLambertMaterial;
  intakeInsideMat: THREE.MeshBasicMaterial;
  nozzleShroudMat: THREE.MeshLambertMaterial;
  nozzlePetalMat: THREE.MeshLambertMaterial;
  nozzleInnerMat: THREE.MeshLambertMaterial;
  canopyGlassMat: THREE.MeshBasicMaterial;
  canopyRimMat: THREE.MeshLambertMaterial;
  gunmetalMat: THREE.MeshLambertMaterial;
  gearStrutMat: THREE.MeshLambertMaterial;
  tireMat: THREE.MeshLambertMaterial;
  rimMat: THREE.MeshLambertMaterial;
  missileBodyMat: THREE.MeshLambertMaterial;
  missileTipMat: THREE.MeshLambertMaterial;
  missileDarkMat: THREE.MeshLambertMaterial;
  cockpitDarkMat: THREE.MeshLambertMaterial;
  pilotSuitMat: THREE.MeshLambertMaterial;
  pilotGloveMat: THREE.MeshLambertMaterial;
  pilotHelmetMat: THREE.MeshLambertMaterial;
  pilotVisorMat: THREE.MeshBasicMaterial;
  textures: THREE.Texture[];
  materials: THREE.Material[];
  dispose: () => void;
}

/**
 * Generates high-resolution procedural PBR maps matching the attached F-16 Fighting Falcon
 * blueprint & 3/4 photograph: two-tone tactical ghost gray camo, rectangular spine maintenance
 * panels, flush rivets, dark dielectric radome, low-vis tail/wing roundel, titanium
 * turkey-feather nozzle, and gold-smoked frameless bubble canopy glass (only transparent part).
 */
export function createF16MaterialBundle(maxAnisotropy = 4): F16MaterialBundle {
  const anisotropy = Math.max(1, Math.min(maxAnisotropy, 8));
  const rand = createSeededRandom(160784);
  const textures: THREE.Texture[] = [];
  const materials: THREE.Material[] = [];

  const trackTex = (t: THREE.CanvasTexture, srgb = false) => {
    t.anisotropy = anisotropy;
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.needsUpdate = true;
    textures.push(t);
    return t;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  // =========================================================================
  // 1. Airframe Two-Tone Tactical Ghost Gray PBR Map Set (1024 x 1024)
  //    Matches FS 36375 light ghost gray & FS 36118/36270 gunship gray camo
  // =========================================================================
  const sz = 1024;
  const aC = document.createElement('canvas');
  const bC = document.createElement('canvas');
  aC.width = bC.width = sz;
  aC.height = bC.height = sz;
  const aCtx = aC.getContext('2d')!;
  const bCtx = bC.getContext('2d')!;

  // Base Stealth Ghost Gray (#5a636c target palette)
  aCtx.fillStyle = '#626b74';
  aCtx.fillRect(0, 0, sz, sz);
  bCtx.fillStyle = 'rgb(128,128,128)';
  bCtx.fillRect(0, 0, sz, sz);

  // Two-tone disruptive stealth ghost gray camouflage patches
  const camoBlotches: Array<[number, number, number, number, number, string]> = [
    [0.18, 0.22, 0.28, 0.19, 0.22, '#515a63'],
    [0.72, 0.24, 0.26, 0.2, -0.18, '#4d565f'],
    [0.45, 0.56, 0.3, 0.18, 0.12, '#5a636c'],
    [0.82, 0.78, 0.22, 0.17, 0.28, '#4c545c'],
    [0.14, 0.8, 0.24, 0.18, -0.24, '#545d66'],
  ];
  for (const [nx, ny, rx, ry, rot, col] of camoBlotches) {
    aCtx.fillStyle = col;
    for (const ox of [-sz, 0, sz]) {
      for (const oy of [-sz, 0, sz]) {
        aCtx.save();
        aCtx.translate(nx * sz + ox, ny * sz + oy);
        aCtx.rotate(rot);
        aCtx.beginPath();
        aCtx.ellipse(0, 0, rx * sz, ry * sz, 0, 0, Math.PI * 2);
        aCtx.fill();
        aCtx.restore();
      }
    }
  }

  // Subtle brushed dust / tactical wear grain
  for (let i = 0; i < 650; i++) {
    const x = rand() * sz;
    const y = rand() * sz;
    const w = 10 + rand() * 34;
    const h = 4 + rand() * 14;
    const bright = rand() > 0.5;
    aCtx.fillStyle = bright
      ? `rgba(218, 224, 228, ${0.03 + rand() * 0.045})`
      : `rgba(54, 60, 66, ${0.04 + rand() * 0.06})`;
    aCtx.fillRect(x, y, w, h);
  }

  // Signature F-16 Dorsal Panel Seams & Flush Access Hatches
  const stepX = 128;
  const stepY = 128;
  for (let x = 0; x <= sz; x += stepX) {
    aCtx.strokeStyle = 'rgba(46, 52, 58, 0.58)';
    aCtx.lineWidth = 2.0;
    aCtx.beginPath();
    aCtx.moveTo(x, 0);
    aCtx.lineTo(x, sz);
    aCtx.stroke();

    bCtx.strokeStyle = 'rgb(74,74,74)';
    bCtx.lineWidth = 2.4;
    bCtx.beginPath();
    bCtx.moveTo(x, 0);
    bCtx.lineTo(x, sz);
    bCtx.stroke();

    const gL = aCtx.createLinearGradient(x - 10, 0, x + 10, 0);
    gL.addColorStop(0, 'rgba(54,60,66,0)');
    gL.addColorStop(0.5, 'rgba(46,52,58,0.18)');
    gL.addColorStop(1, 'rgba(54,60,66,0)');
    aCtx.fillStyle = gL;
    aCtx.fillRect(x - 10, 0, 20, sz);
  }
  for (let y = 0; y <= sz; y += stepY) {
    aCtx.strokeStyle = 'rgba(46, 52, 58, 0.55)';
    aCtx.lineWidth = 1.9;
    aCtx.beginPath();
    aCtx.moveTo(0, y);
    aCtx.lineTo(sz, y);
    aCtx.stroke();

    bCtx.strokeStyle = 'rgb(76,76,76)';
    bCtx.lineWidth = 2.2;
    bCtx.beginPath();
    bCtx.moveTo(0, y);
    bCtx.lineTo(sz, y);
    bCtx.stroke();

    if ((y / stepY) % 2 === 0) {
      aCtx.fillStyle = 'rgba(218, 224, 230, 0.045)';
      aCtx.fillRect(0, y, sz, stepY);
    }
  }

  // Distinct rounded rectangular maintenance hatches (seen prominently on F-16 top & side)
  for (let gx = 0; gx < sz; gx += stepX) {
    for (let gy = 0; gy < sz; gy += stepY) {
      if (rand() > 0.34) {
        const hx = gx + 18 + rand() * 18;
        const hy = gy + 16 + rand() * 18;
        const hw = 44 + rand() * 34;
        const hh = 28 + rand() * 24;
        aCtx.strokeStyle = 'rgba(42, 48, 54, 0.64)';
        aCtx.lineWidth = 1.9;
        aCtx.beginPath();
        aCtx.roundRect(hx, hy, hw, hh, 5);
        aCtx.stroke();
        bCtx.strokeStyle = 'rgb(70,70,70)';
        bCtx.lineWidth = 2.0;
        bCtx.beginPath();
        bCtx.roundRect(hx, hy, hw, hh, 5);
        bCtx.stroke();

        for (const [dx, dy] of [
          [hx + 5, hy + 5],
          [hx + hw - 5, hy + 5],
          [hx + 5, hy + hh - 5],
          [hx + hw - 5, hy + hh - 5],
        ]) {
          aCtx.fillStyle = 'rgba(44,50,56,0.62)';
          aCtx.beginPath();
          aCtx.arc(dx, dy, 1.7, 0, Math.PI * 2);
          aCtx.fill();
        }
      }
      for (let rx = gx + 16; rx < gx + stepX; rx += 22) {
        aCtx.fillStyle = 'rgba(50, 56, 62, 0.38)';
        aCtx.fillRect(rx, gy + 5, 2.2, 2.2);
        aCtx.fillRect(rx, gy + stepY - 7, 2.2, 2.2);
      }
    }
  }

  // Subtle trailing hydraulic/airflow streaks
  for (let i = 0; i < 24; i++) {
    const sx = rand() * sz;
    const sy = rand() * sz;
    const len = 45 + rand() * 90;
    const grad = aCtx.createLinearGradient(sx, sy, sx, sy + len);
    grad.addColorStop(0, 'rgba(54, 58, 64, 0.16)');
    grad.addColorStop(1, 'rgba(54, 58, 64, 0)');
    aCtx.fillStyle = grad;
    aCtx.fillRect(sx - 2, sy, 3 + rand() * 4, len);
  }

  // Low-vis gray scuff/bare metal micro-scratches
  for (let i = 0; i < 40; i++) {
    const x1 = rand() * sz;
    const y1 = rand() * sz;
    const x2 = x1 + (rand() - 0.5) * 32;
    const y2 = y1 + (rand() - 0.5) * 32;
    aCtx.strokeStyle = 'rgba(220, 226, 232, 0.38)';
    aCtx.lineWidth = 1.0;
    aCtx.beginPath();
    aCtx.moveTo(x1, y1);
    aCtx.lineTo(x2, y2);
    aCtx.stroke();
  }

  const airframeMap = trackTex(new THREE.CanvasTexture(aC), true);
  const airframeBump = trackTex(new THREE.CanvasTexture(bC));

  const airframeMat = trackMat(
    new THREE.MeshLambertMaterial({
      map: airframeMap,
      bumpMap: airframeBump,
      bumpScale: 0.022,
      transparent: false,
      opacity: 1.0,
      depthWrite: true,
      depthTest: true,
      side: THREE.FrontSide,
    })
  );

  // Slightly lighter underside & ventral skin (100% solid opaque)
  const airframeLightMat = trackMat(
    new THREE.MeshLambertMaterial({
      color: 0xe2e8f0,
      map: airframeMap,
      bumpMap: airframeBump,
      bumpScale: 0.016,
      transparent: false,
      opacity: 1.0,
      depthWrite: true,
      depthTest: true,
      side: THREE.FrontSide,
    })
  );

  // =========================================================================
  // 2. Matte Dark Dielectric Radome (Nose Cone) with Lightning Strips
  // =========================================================================
  const rdC = document.createElement('canvas');
  rdC.width = 512;
  rdC.height = 512;
  const rdCtx = rdC.getContext('2d')!;
  const rdGrad = rdCtx.createLinearGradient(0, 0, 0, 512);
  rdGrad.addColorStop(0, '#5a6168');
  rdGrad.addColorStop(0.55, '#727980');
  rdGrad.addColorStop(1, '#828a91');
  rdCtx.fillStyle = rdGrad;
  rdCtx.fillRect(0, 0, 512, 512);
  rdCtx.strokeStyle = 'rgba(205, 212, 218, 0.34)';
  rdCtx.lineWidth = 2;
  for (let i = 0; i < 6; i++) {
    const lx = (i + 0.5) * (512 / 6);
    rdCtx.beginPath();
    rdCtx.moveTo(lx, 60);
    rdCtx.lineTo(lx, 490);
    rdCtx.stroke();
  }
  const radomeTex = trackTex(new THREE.CanvasTexture(rdC), true);
  radomeTex.wrapS = THREE.RepeatWrapping;
  radomeTex.wrapT = THREE.ClampToEdgeWrapping;
  const radomeMat = trackMat(
    new THREE.MeshLambertMaterial({
      map: radomeTex,
      transparent: false,
      opacity: 1.0,
      depthWrite: true,
      depthTest: true,
      side: THREE.FrontSide,
    })
  );

  // =========================================================================
  // 3. Single Tall Vertical Tail Fin Texture with Camo Blotches & Markings
  // =========================================================================
  const tfC = document.createElement('canvas');
  tfC.width = 512;
  tfC.height = 512;
  const tfCtx = tfC.getContext('2d')!;
  tfCtx.fillStyle = '#5a636c';
  tfCtx.fillRect(0, 0, 512, 512);
  // Two-tone tactical stealth ghost camo bands & blotches
  tfCtx.fillStyle = '#4c545c';
  tfCtx.beginPath();
  tfCtx.moveTo(0, 0);
  tfCtx.lineTo(512, 0);
  tfCtx.lineTo(512, 128);
  tfCtx.lineTo(0, 82);
  tfCtx.closePath();
  tfCtx.fill();
  tfCtx.save();
  tfCtx.translate(235, 240);
  tfCtx.rotate(-0.35);
  tfCtx.beginPath();
  tfCtx.ellipse(0, 0, 86, 52, 0, 0, Math.PI * 2);
  tfCtx.fill();
  tfCtx.restore();
  // Diagonal rudder panel line & horizontal seams
  tfCtx.strokeStyle = 'rgba(46, 52, 58, 0.6)';
  tfCtx.lineWidth = 3;
  tfCtx.beginPath();
  tfCtx.moveTo(0, 82);
  tfCtx.lineTo(512, 128);
  tfCtx.moveTo(0, 290);
  tfCtx.lineTo(512, 310);
  tfCtx.moveTo(356, 60);
  tfCtx.lineTo(392, 512);
  tfCtx.stroke();
  // Low-visibility tactical stencil band
  tfCtx.fillStyle = 'rgba(84, 92, 100, 0.78)';
  tfCtx.beginPath();
  tfCtx.arc(205, 258, 36, 0, Math.PI * 2);
  tfCtx.fill();
  tfCtx.strokeStyle = 'rgba(56, 62, 68, 0.65)';
  tfCtx.lineWidth = 3;
  tfCtx.stroke();
  const tailFinTex = trackTex(new THREE.CanvasTexture(tfC), true);
  tailFinTex.wrapS = THREE.ClampToEdgeWrapping;
  tailFinTex.wrapT = THREE.ClampToEdgeWrapping;
  const tailFinMat = trackMat(
    new THREE.MeshLambertMaterial({
      map: tailFinTex,
      bumpMap: airframeBump,
      bumpScale: 0.015,
      transparent: false,
      opacity: 1.0,
      depthWrite: true,
      depthTest: true,
      side: THREE.FrontSide,
    })
  );

  // Opaque Low-Vis Star-and-Bar Wing Decal Material (alphaTest cutout, zero transparency)
  const dcC = document.createElement('canvas');
  dcC.width = 256;
  dcC.height = 128;
  const dcCtx = dcC.getContext('2d')!;
  dcCtx.clearRect(0, 0, 256, 128);
  dcCtx.fillStyle = '#5c646d';
  dcCtx.fillRect(16, 46, 224, 36);
  dcCtx.fillStyle = '#8b949d';
  dcCtx.fillRect(22, 52, 212, 24);
  dcCtx.fillStyle = '#5c646d';
  dcCtx.beginPath();
  dcCtx.arc(128, 64, 46, 0, Math.PI * 2);
  dcCtx.fill();
  dcCtx.fillStyle = '#9aa3ac';
  dcCtx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? 38 : 15;
    const ang = -Math.PI / 2 + (i * Math.PI) / 5;
    const px = 128 + Math.cos(ang) * r;
    const py = 64 + Math.sin(ang) * r;
    if (i === 0) dcCtx.moveTo(px, py);
    else dcCtx.lineTo(px, py);
  }
  dcCtx.closePath();
  dcCtx.fill();
  const decalTex = trackTex(new THREE.CanvasTexture(dcC), true);
  decalTex.wrapS = THREE.ClampToEdgeWrapping;
  decalTex.wrapT = THREE.ClampToEdgeWrapping;
  const lowVisDecalMat = trackMat(
    new THREE.MeshLambertMaterial({
      map: decalTex,
      alphaTest: 0.5,
      transparent: false,
      opacity: 1.0,
      depthWrite: true,
      depthTest: true,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );

  // =========================================================================
  // 4. Titanium Variable Exhaust Nozzle Petals (Turkey Feathers) & Shroud
  // =========================================================================
  const nzC = document.createElement('canvas');
  nzC.width = 512;
  nzC.height = 256;
  const nzCtx = nzC.getContext('2d')!;
  const nzGrad = nzCtx.createLinearGradient(0, 0, 0, 256);
  nzGrad.addColorStop(0, '#5a5f66');
  nzGrad.addColorStop(0.32, '#43464b');
  nzGrad.addColorStop(0.72, '#34302d');
  nzGrad.addColorStop(1, '#231f1d');
  nzCtx.fillStyle = nzGrad;
  nzCtx.fillRect(0, 0, 512, 256);
  // Heat-blued titanium / bronze-amber iridescence along exhaust leaves
  nzCtx.fillStyle = 'rgba(138, 110, 78, 0.28)';
  nzCtx.fillRect(0, 75, 512, 135);
  const petalW = 512 / 16;
  for (let i = 0; i < 16; i++) {
    const px = i * petalW;
    nzCtx.fillStyle = i % 2 === 0 ? 'rgba(220,225,230,0.1)' : 'rgba(15,16,18,0.28)';
    nzCtx.fillRect(px + 2, 0, petalW - 4, 256);
    nzCtx.fillStyle = '#0e0f11';
    nzCtx.fillRect(px, 0, 3.2, 256);
    nzCtx.fillStyle = 'rgba(195,200,206,0.34)';
    nzCtx.fillRect(px + 8, 28, petalW - 16, 4);
  }
  const nozzleTex = trackTex(new THREE.CanvasTexture(nzC), true);
  nozzleTex.wrapS = THREE.RepeatWrapping;
  nozzleTex.wrapT = THREE.ClampToEdgeWrapping;

  const nozzleShroudMat = trackMat(
    new THREE.MeshLambertMaterial({
      color: 0x6c737b,
      transparent: false,
      opacity: 1.0,
      depthWrite: true,
      depthTest: true,
      side: THREE.FrontSide,
    })
  );
  const nozzlePetalMat = trackMat(
    new THREE.MeshLambertMaterial({
      map: nozzleTex,
      transparent: false,
      opacity: 1.0,
      depthWrite: true,
      depthTest: true,
      side: THREE.FrontSide,
    })
  );
  const nozzleInnerMat = trackMat(
    new THREE.MeshLambertMaterial({
      color: 0x171414,
      emissive: 0x240e03,
      emissiveIntensity: 0.2,
      transparent: false,
      opacity: 1.0,
      depthWrite: true,
      depthTest: true,
      side: THREE.DoubleSide,
    })
  );

  // =========================================================================
  // 5. Frameless Bubble Canopy Glass
  // =========================================================================
  const canopyGlassMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x111827,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  const canopyRimMat = trackMat(
    new THREE.MeshLambertMaterial({
      color: 0x3b4248,
      transparent: false,
      opacity: 1.0,
      depthWrite: true,
      depthTest: true,
    })
  );

  // =========================================================================
  // 6. Supporting Metallic, Rubber, Ordnance & Cockpit Crew Materials (Opaque)
  // =========================================================================
  const intakeInsideMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x111827,
      transparent: false,
      opacity: 1.0,
      depthWrite: true,
      side: THREE.DoubleSide,
    })
  );
  const gunmetalMat = trackMat(
    new THREE.MeshLambertMaterial({
      color: 0x242526,
      transparent: false,
      opacity: 1.0,
      depthWrite: true,
    })
  );
  const gearStrutMat = trackMat(
    new THREE.MeshLambertMaterial({
      color: 0xc2c8ce,
      transparent: false,
      opacity: 1.0,
      depthWrite: true,
    })
  );
  const tireMat = trackMat(
    new THREE.MeshLambertMaterial({
      color: 0x242526,
      transparent: false,
      opacity: 1.0,
      depthWrite: true,
    })
  );
  const rimMat = trackMat(
    new THREE.MeshLambertMaterial({
      color: 0xaab2ba,
      transparent: false,
      opacity: 1.0,
      depthWrite: true,
    })
  );
  const missileBodyMat = trackMat(
    new THREE.MeshLambertMaterial({
      color: 0xcbd2d9,
      transparent: false,
      opacity: 1.0,
      depthWrite: true,
    })
  );
  const missileTipMat = trackMat(
    new THREE.MeshLambertMaterial({
      color: 0x8d959e,
      transparent: false,
      opacity: 1.0,
      depthWrite: true,
    })
  );
  const missileDarkMat = trackMat(
    new THREE.MeshLambertMaterial({
      color: 0x353b42,
      transparent: false,
      opacity: 1.0,
      depthWrite: true,
    })
  );
  const cockpitDarkMat = trackMat(
    new THREE.MeshLambertMaterial({
      color: 0x111827,
      transparent: false,
      opacity: 1.0,
      depthWrite: true,
    })
  );
  const pilotSuitMat = trackMat(
    new THREE.MeshLambertMaterial({
      color: 0x535c47,
      transparent: false,
      opacity: 1.0,
      depthWrite: true,
    })
  );
  const pilotGloveMat = trackMat(
    new THREE.MeshLambertMaterial({
      color: 0x242526,
      transparent: false,
      opacity: 1.0,
      depthWrite: true,
    })
  );
  const pilotHelmetMat = trackMat(
    new THREE.MeshLambertMaterial({
      color: 0x4e555c,
      transparent: false,
      opacity: 1.0,
      depthWrite: true,
    })
  );
  const pilotVisorMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x111827,
      transparent: false,
      opacity: 1.0,
      depthWrite: true,
    })
  );

  return {
    airframeMat,
    airframeLightMat,
    radomeMat,
    tailFinMat,
    lowVisDecalMat,
    intakeInsideMat,
    nozzleShroudMat,
    nozzlePetalMat,
    nozzleInnerMat,
    canopyGlassMat,
    canopyRimMat,
    gunmetalMat,
    gearStrutMat,
    tireMat,
    rimMat,
    missileBodyMat,
    missileTipMat,
    missileDarkMat,
    cockpitDarkMat,
    pilotSuitMat,
    pilotGloveMat,
    pilotHelmetMat,
    pilotVisorMat,
    textures,
    materials,
    dispose: () => {
      textures.forEach((t) => t.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}

/**
 * Live F-16 Holographic Head-Up Display (HUD) Canvas Drawer.
 * Matches attached F-16 cockpit reference photo: top compass tape, moving horizon &
 * pitch ladder, left vertical airspeed tape/box, right vertical altitude tape/box,
 * center flight-path vector, and selected guided missile status.
 */
export function drawF16LiveHud(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  speedKmh: number,
  altitudeM: number,
  headingDeg: number,
  pitchRad: number,
  rollRad: number,
  gearDown: boolean,
  missileLabel: string,
  missileCount: number,
  lockLabel: string
) {
  ctx.clearRect(0, 0, w, h);

  const cx = w * 0.5;
  const cy = h * 0.52;
  const green = '#6ee7b7';
  ctx.strokeStyle = green;
  ctx.fillStyle = green;
  ctx.lineWidth = 2.4;
  ctx.shadowColor = '#22c55e';
  ctx.shadowBlur = 4;

  // Center Flight-Path Vector & Gun Cross
  ctx.beginPath();
  ctx.arc(cx, cy, 8, 0, Math.PI * 2);
  ctx.moveTo(cx - 18, cy);
  ctx.lineTo(cx - 8, cy);
  ctx.moveTo(cx + 8, cy);
  ctx.lineTo(cx + 18, cy);
  ctx.moveTo(cx, cy - 8);
  ctx.lineTo(cx, cy - 16);
  ctx.stroke();

  // Moving Pitch Ladder & Horizon Line
  ctx.save();
  ctx.beginPath();
  ctx.rect(cx - 110, cy - 118, 220, 232);
  ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate(-rollRad);
  const pitchShift = THREE.MathUtils.clamp(pitchRad * 185, -80, 80);
  ctx.translate(0, pitchShift);

  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(-88, 0);
  ctx.lineTo(-22, 0);
  ctx.moveTo(22, 0);
  ctx.lineTo(88, 0);
  ctx.stroke();

  ctx.font = 'bold 13px monospace';
  ctx.textAlign = 'center';
  for (const deg of [-20, -10, 10, 20]) {
    const ry = -deg * 3.0;
    ctx.setLineDash(deg < 0 ? [5, 4] : []);
    ctx.beginPath();
    ctx.moveTo(-46, ry);
    ctx.lineTo(-18, ry);
    ctx.lineTo(-18, ry + (deg > 0 ? 6 : -6));
    ctx.moveTo(46, ry);
    ctx.lineTo(18, ry);
    ctx.lineTo(18, ry + (deg > 0 ? 6 : -6));
    ctx.stroke();
    ctx.fillText(String(Math.abs(deg)), -60, ry + 4);
    ctx.fillText(String(Math.abs(deg)), 60, ry + 4);
  }
  ctx.setLineDash([]);
  ctx.restore();

  // Top Compass Heading Scale (25 / 30 / 35 style)
  const hdgNorm = ((Math.round(headingDeg) % 360) + 360) % 360;
  ctx.lineWidth = 2;
  ctx.font = 'bold 15px monospace';
  ctx.textAlign = 'center';
  ctx.beginPath();
  ctx.moveTo(cx - 96, 46);
  ctx.lineTo(cx + 96, 46);
  ctx.stroke();
  for (let off = -3; off <= 3; off++) {
    const tx = cx + off * 28;
    ctx.beginPath();
    ctx.moveTo(tx, 46);
    ctx.lineTo(tx, off === 0 ? 58 : 53);
    ctx.stroke();
    if (off % 2 === 0 && off !== 0) {
      const hTick = ((Math.round((hdgNorm + off * 10) / 10) % 36) + 36) % 36;
      ctx.font = 'bold 12px monospace';
      ctx.fillText(String(hTick).padStart(2, '0'), tx, 38);
    }
  }
  ctx.strokeRect(cx - 28, 16, 56, 23);
  ctx.font = 'bold 15px monospace';
  ctx.fillText(String(hdgNorm).padStart(3, '0'), cx, 33);
  // Triangle pointer below center tick
  ctx.beginPath();
  ctx.moveTo(cx, 59);
  ctx.lineTo(cx - 5, 67);
  ctx.lineTo(cx + 5, 67);
  ctx.closePath();
  ctx.stroke();

  // Left Airspeed Scale Tape + Box
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(92, cy - 95);
  ctx.lineTo(92, cy + 95);
  ctx.stroke();
  for (let t = -3; t <= 3; t++) {
    const ty = cy + t * 26;
    ctx.beginPath();
    ctx.moveTo(84, ty);
    ctx.lineTo(92, ty);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(6, 78, 59, 0.35)';
  ctx.fillRect(14, cy - 17, 68, 34);
  ctx.strokeRect(14, cy - 17, 68, 34);
  ctx.fillStyle = green;
  ctx.textAlign = 'right';
  ctx.font = 'bold 19px monospace';
  ctx.fillText(String(speedKmh), 75, cy + 7);
  ctx.font = 'bold 11px monospace';
  ctx.fillText('KM/H', 75, cy + 31);

  // Right Altitude Scale Tape + Box
  ctx.beginPath();
  ctx.moveTo(w - 92, cy - 95);
  ctx.lineTo(w - 92, cy + 95);
  ctx.stroke();
  for (let t = -3; t <= 3; t++) {
    const ty = cy + t * 26;
    ctx.beginPath();
    ctx.moveTo(w - 92, ty);
    ctx.lineTo(w - 84, ty);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(6, 78, 59, 0.35)';
  ctx.fillRect(w - 82, cy - 17, 68, 34);
  ctx.strokeRect(w - 82, cy - 17, 68, 34);
  ctx.fillStyle = green;
  ctx.textAlign = 'left';
  ctx.font = 'bold 19px monospace';
  ctx.fillText(String(altitudeM), w - 76, cy + 7);
  ctx.font = 'bold 11px monospace';
  ctx.fillText('ALT M', w - 76, cy + 31);

  // Bottom Status Row
  ctx.font = 'bold 13px monospace';
  ctx.textAlign = 'left';
  ctx.fillText(gearDown ? 'GEAR DN' : 'GEAR UP', 20, h - 18);
  ctx.fillText(`${missileLabel} ${missileCount}`, 20, h - 36);
  ctx.textAlign = 'right';
  ctx.fillText(lockLabel || 'ARM RDY', w - 20, h - 18);
  ctx.shadowBlur = 0;
}

/**
 * Center Integrated Control Panel (ICP) Illuminated Green Keypad Texture.
 */
export function drawF16IcpTexture(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  isAirMode: boolean
) {
  ctx.fillStyle = '#181c20';
  ctx.fillRect(0, 0, w, h);

  // Brushed housing bezel
  ctx.strokeStyle = '#38414a';
  ctx.lineWidth = 6;
  ctx.strokeRect(6, 6, w - 12, h - 12);

  // Top Row: 5 circular/oval green-rimmed mode buttons (COM1, COM2, IFF, LIST, A-A/A-G)
  const topLabels = ['COM1', 'COM2', 'IFF', 'LIST', isAirMode ? 'A-A' : 'A-G'];
  for (let i = 0; i < 5; i++) {
    const bx = 56 + i * 96;
    const by = 48;
    const active = i === 4;
    ctx.fillStyle = active ? '#113a24' : '#0c1014';
    ctx.strokeStyle = active ? '#4ade80' : '#2d7a4f';
    ctx.lineWidth = active ? 3.5 : 2.2;
    ctx.beginPath();
    ctx.arc(bx, by, 26, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = active ? '#86efac' : '#4ade80';
    ctx.font = 'bold 14px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(topLabels[i], bx, by + 5);
  }

  // Main 3x4 Backlit Green Keypad + Side Function Keys
  const keyRows = [
    ['1', '2', '3', 'RCL'],
    ['4', '5', '6', 'ENTR'],
    ['7', '8', '9', 'WX'],
    ['*', '0', 'CLR', 'DRIFT'],
  ];
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      const kw = c === 3 ? 84 : 74;
      const kh = 54;
      const kx = 42 + c * 92 + (c === 3 ? 18 : 0);
      const ky = 98 + r * 66;
      ctx.fillStyle = '#12181d';
      ctx.fillRect(kx, ky, kw, kh);
      ctx.strokeStyle = '#2b6b46';
      ctx.lineWidth = 2;
      ctx.strokeRect(kx, ky, kw, kh);
      ctx.fillStyle = '#4ade80';
      ctx.font = c === 3 ? 'bold 15px monospace' : 'bold 21px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(keyRows[r][c], kx + kw * 0.5, ky + kh * 0.64);
    }
  }

  // Right vertical green rotary markings
  ctx.fillStyle = '#22c55e';
  ctx.font = 'bold 12px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('HUD', w - 42, 130);
  ctx.fillText('BRT', w - 42, 225);
  ctx.fillText('GAIN', w - 42, 315);
}

/**
 * Live Left MFD: Crisp Green Circular Tactical Radar matching attached photo.
 */
export function drawF16RadarMfd(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  sweepPhase: number,
  headingDeg: number,
  isAirMode: boolean,
  blips: Array<{ dx: number; dz: number; isAir: boolean }> = []
) {
  ctx.fillStyle = '#031108';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#166534';
  ctx.lineWidth = 3;
  ctx.strokeRect(3, 3, w - 6, h - 6);

  const cx = w * 0.5;
  const cy = h * 0.52;
  const maxR = Math.min(w, h) * 0.38;

  // Outer compass tick ring & concentric green circles
  ctx.strokeStyle = 'rgba(74, 222, 128, 0.55)';
  ctx.lineWidth = 1.6;
  for (const frac of [0.35, 0.68, 1.0]) {
    ctx.beginPath();
    ctx.arc(cx, cy, maxR * frac, 0, Math.PI * 2);
    ctx.stroke();
  }
  for (let i = 0; i < 24; i++) {
    const ang = (i / 24) * Math.PI * 2;
    const r0 = maxR * (i % 3 === 0 ? 0.88 : 0.94);
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(ang) * r0, cy + Math.sin(ang) * r0);
    ctx.lineTo(cx + Math.cos(ang) * maxR, cy + Math.sin(ang) * maxR);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(cx - maxR, cy);
  ctx.lineTo(cx + maxR, cy);
  ctx.moveTo(cx, cy - maxR);
  ctx.lineTo(cx, cy + maxR);
  ctx.stroke();

  // Rotating green sweep line & soft sector
  const sweepAng = sweepPhase % (Math.PI * 2);
  ctx.strokeStyle = '#4ade80';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(sweepAng) * maxR, cy + Math.sin(sweepAng) * maxR);
  ctx.stroke();

  // Live Radar Blips (relative to aircraft nose)
  for (let i = 0; i < blips.length; i++) {
    const b = blips[i];
    const bx = THREE.MathUtils.clamp(cx + b.dx * maxR, cx - maxR + 6, cx + maxR - 6);
    const by = THREE.MathUtils.clamp(cy + b.dz * maxR, cy - maxR + 6, cy + maxR - 6);
    ctx.fillStyle = b.isAir ? '#4ade80' : '#facc15';
    if (b.isAir) {
      ctx.fillRect(bx - 4, by - 4, 8, 8);
    } else {
      ctx.beginPath();
      ctx.arc(bx, by, 4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Ownship center green cross
  ctx.fillStyle = '#86efac';
  ctx.beginPath();
  ctx.moveTo(cx, cy - 7);
  ctx.lineTo(cx + 6, cy + 5);
  ctx.lineTo(cx - 6, cy + 5);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#4ade80';
  ctx.font = 'bold 14px monospace';
  ctx.textAlign = 'left';
  ctx.fillText(isAirMode ? 'FCR A/A' : 'FCR A/G', 10, 22);
  ctx.textAlign = 'right';
  ctx.fillText(`HDG ${String(Math.round(headingDeg)).padStart(3, '0')}`, w - 10, 22);
  ctx.textAlign = 'left';
  ctx.fillText('RDR 40NM', 10, h - 10);
}

/**
 * Live Right MFD: F-16 Wireframe Silhouette + Guided Missiles + "FLARES: X" Readout.
 */
export function drawF16SmsMfd(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  throttle: number,
  aim9xLeft: number,
  agm65Left: number,
  flaresLeft: number,
  selectedMissileType: 'aim9x' | 'agm65'
) {
  ctx.fillStyle = '#031108';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#166534';
  ctx.lineWidth = 3;
  ctx.strokeRect(3, 3, w - 6, h - 6);

  const cx = w * 0.5;
  const cy = h * 0.42;

  // Top Header Labels
  ctx.fillStyle = '#4ade80';
  ctx.font = 'bold 14px monospace';
  ctx.textAlign = 'left';
  ctx.fillText('SMS', 10, 22);
  ctx.textAlign = 'right';
  ctx.fillText(`THR ${Math.round(throttle * 100)}%`, w - 10, 22);

  // Top-Down Green Wireframe F-16 Silhouette (matching reference photo!)
  ctx.strokeStyle = '#4ade80';
  ctx.lineWidth = 2.0;
  ctx.beginPath();
  // Nose -> strakes -> wings -> tail -> nozzle
  ctx.moveTo(cx, cy - 52);
  ctx.lineTo(cx + 11, cy - 26);
  ctx.lineTo(cx + 16, cy - 12);
  ctx.lineTo(cx + 66, cy + 16);
  ctx.lineTo(cx + 66, cy + 28);
  ctx.lineTo(cx + 15, cy + 22);
  ctx.lineTo(cx + 13, cy + 36);
  ctx.lineTo(cx + 34, cy + 48);
  ctx.lineTo(cx + 34, cy + 56);
  ctx.lineTo(cx + 9, cy + 51);
  ctx.lineTo(cx + 7, cy + 59);
  ctx.lineTo(cx - 7, cy + 59);
  ctx.lineTo(cx - 9, cy + 51);
  ctx.lineTo(cx - 34, cy + 56);
  ctx.lineTo(cx - 34, cy + 48);
  ctx.lineTo(cx - 13, cy + 36);
  ctx.lineTo(cx - 15, cy + 22);
  ctx.lineTo(cx - 66, cy + 28);
  ctx.lineTo(cx - 66, cy + 16);
  ctx.lineTo(cx - 16, cy - 12);
  ctx.lineTo(cx - 11, cy - 26);
  ctx.closePath();
  ctx.stroke();

  // Center fuselage spine & canopy wireframe lines
  ctx.beginPath();
  ctx.moveTo(cx, cy - 36);
  ctx.lineTo(cx, cy + 52);
  ctx.stroke();

  // Active missile highlight on wingtips (AIM-9X) / inner pylons (AGM-65)
  ctx.font = 'bold 13px monospace';
  ctx.textAlign = 'left';
  ctx.fillStyle = selectedMissileType === 'aim9x' ? '#86efac' : '#22c55e';
  ctx.fillText(
    `${selectedMissileType === 'aim9x' ? '>' : ' '}AIM-9X: ${aim9xLeft}/2`,
    12,
    46
  );
  ctx.textAlign = 'right';
  ctx.fillStyle = selectedMissileType === 'agm65' ? '#86efac' : '#22c55e';
  ctx.fillText(
    `${selectedMissileType === 'agm65' ? '>' : ' '}AGM-65: ${agm65Left}/4`,
    w - 12,
    46
  );

  // Prominent FLARES Counter matching reference photo ("FLARES: 4")
  ctx.textAlign = 'center';
  ctx.fillStyle = flaresLeft > 0 ? '#4ade80' : '#ef4444';
  ctx.font = 'bold 24px monospace';
  ctx.fillText(`FLARES: ${flaresLeft}`, cx, h - 30);

  ctx.fillStyle = '#22c55e';
  ctx.font = 'bold 12px monospace';
  ctx.fillText('M61  RDY · CHAFF/FLR', cx, h - 10);
}

/**
 * Center Console Analog Gauges Texture (2 upper round dials + 1 lower Attitude Director Indicator).
 */
export function drawF16CenterGauges(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  speedKmh: number,
  throttle: number,
  pitchRad: number,
  rollRad: number
) {
  ctx.fillStyle = '#181c21';
  ctx.fillRect(0, 0, w, h);

  const drawRoundNeedleDial = (
    cx: number,
    cy: number,
    r: number,
    normVal: number,
    label: string,
    subLabel: string
  ) => {
    ctx.fillStyle = '#0c0f12';
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#3f4752';
    ctx.lineWidth = 4;
    ctx.stroke();

    // Crisp dial ticks
    ctx.strokeStyle = '#e2e8f0';
    for (let i = 0; i <= 10; i++) {
      const a = Math.PI * 0.75 + (i / 10) * Math.PI * 1.5;
      const rIn = r * (i % 2 === 0 ? 0.72 : 0.8);
      ctx.lineWidth = i % 2 === 0 ? 2.4 : 1.4;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * rIn, cy + Math.sin(a) * rIn);
      ctx.lineTo(cx + Math.cos(a) * (r * 0.9), cy + Math.sin(a) * (r * 0.9));
      ctx.stroke();
    }

    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 14px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(label, cx, cy - r * 0.25);
    ctx.fillStyle = '#4ade80';
    ctx.font = 'bold 13px monospace';
    ctx.fillText(subLabel, cx, cy + r * 0.56);

    // Needle
    const nAng =
      Math.PI * 0.75 + THREE.MathUtils.clamp(normVal, 0, 1) * Math.PI * 1.5;
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(cx - Math.cos(nAng) * 10, cy - Math.sin(nAng) * 10);
    ctx.lineTo(cx + Math.cos(nAng) * (r * 0.74), cy + Math.sin(nAng) * (r * 0.74));
    ctx.stroke();

    ctx.fillStyle = '#64748b';
    ctx.beginPath();
    ctx.arc(cx, cy, 7, 0, Math.PI * 2);
    ctx.fill();
  };

  // Upper Two Analog Gauges (Left: IAS/Mach, Right: RPM/Thrust)
  drawRoundNeedleDial(
    w * 0.27,
    h * 0.24,
    w * 0.2,
    speedKmh / 620,
    'IAS',
    `${speedKmh}`
  );
  drawRoundNeedleDial(
    w * 0.73,
    h * 0.24,
    w * 0.2,
    throttle,
    'RPM',
    `${Math.round(throttle * 100)}%`
  );

  // Lower Center Analog Gauge: Attitude Director Indicator (ADI Sphere) + Side Tapes
  const ax = w * 0.5;
  const ay = h * 0.69;
  const ar = w * 0.23;

  ctx.save();
  ctx.beginPath();
  ctx.arc(ax, ay, ar, 0, Math.PI * 2);
  ctx.clip();

  ctx.translate(ax, ay);
  ctx.rotate(-rollRad);
  const py = THREE.MathUtils.clamp(pitchRad * 85, -ar * 0.7, ar * 0.7);
  ctx.fillStyle = '#0ea5e9';
  ctx.fillRect(-ar * 1.6, -ar * 1.6, ar * 3.2, ar * 1.6 + py);
  ctx.fillStyle = '#3f2e1d';
  ctx.fillRect(-ar * 1.6, py, ar * 3.2, ar * 1.8);

  // White artificial horizon & pitch rungs
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(-ar * 1.4, py);
  ctx.lineTo(ar * 1.4, py);
  ctx.stroke();
  ctx.lineWidth = 1.6;
  for (const off of [-24, -12, 12, 24]) {
    ctx.beginPath();
    ctx.moveTo(-18, py + off);
    ctx.lineTo(18, py + off);
    ctx.stroke();
  }
  ctx.restore();

  // ADI outer bezel & fixed yellow aircraft chevron
  ctx.strokeStyle = '#475569';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(ax, ay, ar, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = '#fbbf24';
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.moveTo(ax - 26, ay);
  ctx.lineTo(ax - 8, ay);
  ctx.lineTo(ax, ay + 7);
  ctx.lineTo(ax + 8, ay);
  ctx.lineTo(ax + 26, ay);
  ctx.stroke();

  // Flanking vertical AOA / VVI analog tape bars matching photo
  for (const sx of [-1, 1]) {
    const tx = ax + sx * (ar + 32);
    ctx.fillStyle = '#0b0e12';
    ctx.fillRect(tx - 12, ay - ar * 0.85, 24, ar * 1.7);
    ctx.strokeStyle = '#3f4752';
    ctx.lineWidth = 2;
    ctx.strokeRect(tx - 12, ay - ar * 0.85, 24, ar * 1.7);
    ctx.strokeStyle = '#e2e8f0';
    for (let k = -4; k <= 4; k++) {
      const ty = ay + k * 15;
      ctx.beginPath();
      ctx.moveTo(tx - 8, ty);
      ctx.lineTo(tx + 4, ty);
      ctx.stroke();
    }
  }
}

/**
 * Upper-Right Eyebrow Green DED Display Strip & Side Backup Gauges Texture.
 */
export function drawF16DedStrip(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  speedKmh: number,
  altM: number,
  missileLabel: string
) {
  ctx.fillStyle = '#090e0c';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#2d3748';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, w - 4, h - 4);
  ctx.fillStyle = '#4ade80';
  ctx.font = 'bold 18px monospace';
  ctx.textAlign = 'left';
  ctx.fillText(`NAV  ${missileLabel}  RDY`, 12, 30);
  ctx.fillText(`IAS ${String(speedKmh).padStart(3, '0')}   ALT ${altM}M`, 12, 58);
  ctx.fillStyle = '#22c55e';
  ctx.font = 'bold 14px monospace';
  ctx.fillText('RWR: ACTIVE   ECM: STBY', 12, 84);
}

