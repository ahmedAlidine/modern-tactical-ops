import * as THREE from 'three';
import { BoxCollider2D, SolidBox3D, registerBoxOBB } from './campAssets';
import {
  CITY_CENTER_X,
  CITY_GRID_HALF_SPAN_X,
  REBEL_CAMP_BOUNDS,
  groundHeightAt,
} from './terrain';
import { applySquadSurfaceShader } from './worldTextures';

export interface RebelCampHandle {
  group: THREE.Group;
  shootableTargets: THREE.Object3D[];
  update: (elapsed: number) => void;
  dispose: () => void;
}

function createCorrugatedMetalTexture(baseHex: string, darkHex: string, highlightHex: string): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const w = 128;
  const h = 128;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, w, h);
  for (let x = 0; x < w; x += 8) {
    ctx.fillStyle = highlightHex;
    ctx.globalAlpha = 0.28;
    ctx.fillRect(x, 0, 2, h);
    ctx.fillStyle = darkHex;
    ctx.globalAlpha = 0.36;
    ctx.fillRect(x + 4, 0, 3, h);
  }
  ctx.globalAlpha = 1;
  const dust = ctx.createLinearGradient(0, h * 0.55, 0, h);
  dust.addColorStop(0, 'rgba(180,152,110,0)');
  dust.addColorStop(1, 'rgba(180,152,110,0.38)');
  ctx.fillStyle = dust;
  ctx.fillRect(0, h * 0.55, w, h * 0.45);
  ctx.fillStyle = 'rgba(40,46,52,0.28)';
  ctx.fillRect(0, Math.floor(h * 0.5), w, 2);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 1);
  return tex;
}

function createCamoNetTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const s = 128;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#6A654A';
  ctx.fillRect(0, 0, s, s);
  const cols = ['#56523B', '#7C7452', '#8E7D5C', '#484532'];
  for (let i = 0; i < 90; i++) {
    ctx.fillStyle = cols[i % cols.length];
    ctx.globalAlpha = 0.72;
    ctx.fillRect((i * 37) % s, (i * 61) % s, 10 + (i % 14), 8 + ((i * 3) % 12));
  }
  ctx.globalAlpha = 1;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createRoadRibbonGeo(
  points: ReadonlyArray<[number, number]>,
  width: number,
  yOffset: number,
  samplesPerCurve = 20,
  snapToGround = true
): THREE.BufferGeometry {
  const vecs = points.map(([x, z]) => new THREE.Vector3(x, 0, z));
  const curve = new THREE.CatmullRomCurve3(vecs, false, 'catmullrom', 0.35);
  const totalSegs = Math.max(8, (points.length - 1) * samplesPerCurve);
  const sampled = curve.getPoints(totalSegs);
  const halfW = width * 0.5;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  let dist = 0;

  for (let i = 0; i < sampled.length; i++) {
    const p = sampled[i];
    if (i > 0) dist += p.distanceTo(sampled[i - 1]);
    const prev = sampled[Math.max(0, i - 1)];
    const next = sampled[Math.min(sampled.length - 1, i + 1)];
    const tx = next.x - prev.x;
    const tz = next.z - prev.z;
    const tLen = Math.hypot(tx, tz) || 1;
    const nx = -tz / tLen;
    const nz = tx / tLen;

    const lx = p.x + nx * halfW;
    const lz = p.z + nz * halfW;
    const rx = p.x - nx * halfW;
    const rz = p.z - nz * halfW;

    const ly = (snapToGround ? Math.max(0, groundHeightAt(lx, lz)) : 0) + yOffset;
    const ry = (snapToGround ? Math.max(0, groundHeightAt(rx, rz)) : 0) + yOffset;

    positions.push(lx, ly, lz, rx, ry, rz);
    uvs.push(0, dist / width, 1, dist / width);
    if (i < sampled.length - 1) {
      const base = i * 2;
      indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function createBatteredBermGeo(length: number, height: number, baseWidth: number, topWidth: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-baseWidth * 0.5, 0);
  shape.lineTo(baseWidth * 0.5, 0);
  shape.lineTo(topWidth * 0.5, height);
  shape.lineTo(-topWidth * 0.5, height);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: length, bevelEnabled: false, steps: 1 });
  geo.translate(0, 0, -length * 0.5);
  geo.rotateY(Math.PI * 0.5);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds the East Highway Connector ("طريق معسكر المتمردين شرقاً"), branching desert dirt
 * tracks, and the fortified Rebel Camp ("معسكر المتمردين") centered on REBEL_CAMP_BOUNDS.
 */
export function buildRebelCampAndEastCity(
  boxColliders: BoxCollider2D[],
  bulletBoxes: SolidBox3D[]
): RebelCampHandle {
  const group = new THREE.Group();
  group.name = 'rebel_camp_and_east_highway';

  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const texs: THREE.Texture[] = [];
  const shootableTargets: THREE.Object3D[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => { geos.push(g); return g; };
  const trackMat = <T extends THREE.Material>(m: T): T => { mats.push(m); return m; };
  const trackTex = <T extends THREE.Texture>(t: T): T => { texs.push(t); return t; };

  const { minX, maxX, minZ, maxZ, cx: rCx, cz: rCz } = REBEL_CAMP_BOUNDS;
  const campShiftX = rCx - 680; // Dynamic offset so every interior coordinate tracks REBEL_CAMP_BOUNDS
  const cityEastEdgeX = CITY_CENTER_X + CITY_GRID_HALF_SPAN_X; // 900

  // --- Shared Squad-Textured Materials ---
  const asphaltMat = trackMat(new THREE.MeshStandardMaterial({
    color: 0xffffff, roughness: 0.9, metalness: 0.03,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2,
  }));
  applySquadSurfaceShader(asphaltMat, 'asphalt', { tint: 0xd0d4d8, freq: 0.16, cacheTag: 'rebel-east-asphalt' });

  const roadStripeMat = trackMat(new THREE.MeshBasicMaterial({
    color: 0xdcd5bf, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
  }));

  const dirtTrackMat = trackMat(new THREE.MeshStandardMaterial({
    color: 0xffffff, roughness: 0.96, metalness: 0.0,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  }));
  applySquadSurfaceShader(dirtTrackMat, 'ground', { tint: 0xd2b890, freq: 0.125, macroStrength: 0.16, cacheTag: 'rebel-dirt-track' });

  const courtyardDustMat = trackMat(new THREE.MeshStandardMaterial({
    color: 0xffffff, roughness: 0.96, metalness: 0.0,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  }));
  applySquadSurfaceShader(courtyardDustMat, 'ground', { tint: 0xc5a87e, freq: 0.11, macroStrength: 0.15, cacheTag: 'rebel-courtyard' });

  const bermMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.97, metalness: 0.0 }));
  applySquadSurfaceShader(bermMat, 'ground', { tint: 0xba9c72, freq: 0.15, macroStrength: 0.18, cacheTag: 'rebel-berm' });

  const mudBrickMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, metalness: 0.02 }));
  applySquadSurfaceShader(mudBrickMat, 'wall', { tint: 0xd7c1a0, freq: 0.24, baseDustHeight: 2.2, cacheTag: 'rebel-mudbrick' });

  const plasterMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0.03 }));
  applySquadSurfaceShader(plasterMat, 'wall', { tint: 0xc8c0b0, freq: 0.22, baseDustHeight: 1.9, cacheTag: 'rebel-plaster' });

  const ochreWallMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, metalness: 0.02 }));
  applySquadSurfaceShader(ochreWallMat, 'wall', { tint: 0xc8a77b, freq: 0.25, baseDustHeight: 2.2, cacheTag: 'rebel-ochre' });

  const roofConcreteMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xb3a794, roughness: 0.94, metalness: 0.02 }));
  applySquadSurfaceShader(roofConcreteMat, 'wall', { tint: 0xb8aa95, freq: 0.26, baseDustHeight: 0, cacheTag: 'rebel-roof' });

  const blueTex = createCorrugatedMetalTexture('#607587', '#3E4F5C', '#869CAE');
  if (blueTex) trackTex(blueTex);
  const warehouseWallMat = trackMat(new THREE.MeshStandardMaterial({
    color: blueTex ? 0xffffff : 0x607587, map: blueTex ?? undefined, roughness: 0.62, metalness: 0.36,
  }));
  const warehouseRoofMat = trackMat(new THREE.MeshStandardMaterial({
    color: 0x4b5e6d, roughness: 0.56, metalness: 0.42, side: THREE.DoubleSide,
  }));
  const steelFrameMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x3b4046, roughness: 0.68, metalness: 0.55 }));
  const openingDarkMat = trackMat(new THREE.MeshBasicMaterial({ color: 0x1e1d1b }));
  const sandbagMat = trackMat(new THREE.MeshLambertMaterial({ color: 0xab9775 }));
  const hescoMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x9c896a, roughness: 0.95, metalness: 0.05 }));
  const timberMat = trackMat(new THREE.MeshLambertMaterial({ color: 0x6c5338 }));
  const rustMetalMat = trackMat(new THREE.MeshLambertMaterial({ color: 0x6f5544 }));
  const crateWoodMat = trackMat(new THREE.MeshLambertMaterial({ color: 0x967c56 }));
  const drumRustMat = trackMat(new THREE.MeshLambertMaterial({ color: 0x7e4a34 }));
  const drumBlueMat = trackMat(new THREE.MeshLambertMaterial({ color: 0x3a5d7c }));
  const tireMat = trackMat(new THREE.MeshLambertMaterial({ color: 0x242423 }));
  const flagMat = trackMat(new THREE.MeshLambertMaterial({ color: 0x3c342b, side: THREE.DoubleSide }));
  const camoTex = createCamoNetTexture();
  if (camoTex) trackTex(camoTex);
  const camoNetMat = trackMat(new THREE.MeshLambertMaterial({
    color: camoTex ? 0xffffff : 0x6a654a, map: camoTex ?? undefined, side: THREE.DoubleSide,
  }));

  // =========================================================================
  // 1. EAST HIGHWAY CONNECTOR ("طريق معسكر المتمردين شرقاً") + DIRT APPROACH
  // =========================================================================
  const eastJoinX = cityEastEdgeX + 34; // Exact handoff where Grand City's E-W spine ends (X = 934)
  const highwayEndX = minX - 18;
  const highwayLen = highwayEndX - eastJoinX;
  if (highwayLen > 20) {
    const hwMesh = new THREE.Mesh(
      trackGeo(new THREE.PlaneGeometry(highwayLen, 16)),
      asphaltMat
    );
    hwMesh.rotation.x = -Math.PI * 0.5;
    hwMesh.position.set(eastJoinX + highwayLen * 0.5, 0.028, 0);
    group.add(hwMesh);

    const stripe = new THREE.Mesh(
      trackGeo(new THREE.PlaneGeometry(highwayLen - 4, 0.3)),
      roadStripeMat
    );
    stripe.rotation.x = -Math.PI * 0.5;
    stripe.position.set(eastJoinX + highwayLen * 0.5, 0.038, 0);
    group.add(stripe);

    // Flaring Y-junction asphalt spurs feeding the north and south dirt flanks
    const yForks: ReadonlyArray<ReadonlyArray<[number, number]>> = [
      [[eastJoinX + 36, -4], [minX - 24, -26]],
      [[eastJoinX + 36, 4], [minX - 24, 26]],
    ];
    for (const forkPts of yForks) {
      group.add(new THREE.Mesh(trackGeo(createRoadRibbonGeo(forkPts, 10.5, 0.027, 10, true)), asphaltMat));
    }
  }

  const dirtRoutes: ReadonlyArray<{ pts: Array<[number, number]>; w: number }> = [
    { pts: [[minX - 64, 0], [minX - 28, 0], [minX + 60, 0], [minX + 126, 0]], w: 10.0 },
    { pts: [[minX - 24, -26], [minX - 10, -90], [minX + 32, -104], [maxX - 32, -104], [maxX + 12, -88], [maxX + 20, 0], [maxX + 12, 88]], w: 7.4 },
    { pts: [[minX - 24, 26], [minX - 10, 90], [minX + 32, 104], [rCx, 104], [maxX - 30, 104], [maxX + 12, 88]], w: 7.4 },
    { pts: [[rCx, 106], [rCx, 82]], w: 9.0 },
    { pts: [[rCx, 104], [rCx - 34, 180], [rCx - 66, 275]], w: 6.2 },
    { pts: [[rCx, 104], [rCx + 52, 170], [rCx + 102, 255]], w: 6.2 },
    { pts: [[rCx - 4, 0], [rCx, 42], [rCx, 85]], w: 8.5 },
  ];
  for (const r of dirtRoutes) {
    group.add(new THREE.Mesh(trackGeo(createRoadRibbonGeo(r.pts, r.w, 0.036, 18, true)), dirtTrackMat));
  }

  const stagingPad = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(22, 24)), dirtTrackMat);
  stagingPad.rotation.x = -Math.PI * 0.5;
  stagingPad.position.set(minX - 22, 0.028, 0);
  group.add(stagingPad);

  // =========================================================================
  // 2. FORTIFIED REBEL CAMP ("معسكر المتمردين")
  // =========================================================================
  const campW = maxX - minX;
  const campD = maxZ - minZ;

  const campGround = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(campW - 6, campD - 6)), courtyardDustMat);
  campGround.rotation.x = -Math.PI * 0.5;
  campGround.position.set(rCx, 0.02, rCz);
  group.add(campGround);

  const bermH = 3.6;
  const bermBaseW = 9.2;
  const bermTopW = 3.4;
  const addBermSegment = (ax: number, az: number, bx: number, bz: number) => {
    const len = Math.hypot(bx - ax, bz - az);
    if (len < 1) return;
    const mx = (ax + bx) * 0.5;
    const mz = (az + bz) * 0.5;
    const rotY = -Math.atan2(bz - az, bx - ax);

    const berm = new THREE.Mesh(trackGeo(createBatteredBermGeo(len + 1.8, bermH, bermBaseW, bermTopW)), bermMat);
    berm.position.set(mx, 0, mz);
    berm.rotation.y = rotY;
    group.add(berm);
    shootableTargets.push(berm);

    const parapet = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(len, 0.55, 1.35)), sandbagMat);
    parapet.position.set(mx, bermH + 0.25, mz);
    parapet.rotation.y = rotY;
    group.add(parapet);

    registerBoxOBB(boxColliders, bulletBoxes, mx, (bermH + 0.5) * 0.5, mz, len, bermH + 0.5, bermBaseW * 0.65, rotY, false, true);
  };

  const ch = 14;
  addBermSegment(minX + ch, minZ, maxX - ch, minZ);
  addBermSegment(maxX, minZ + ch, maxX, maxZ - ch);
  addBermSegment(minX, minZ + ch, minX, -10);
  addBermSegment(minX, 10, minX, maxZ - ch);
  addBermSegment(minX + ch, maxZ, rCx - 10, maxZ);
  addBermSegment(rCx + 10, maxZ, maxX - ch, maxZ);
  addBermSegment(minX, minZ + ch, minX + ch, minZ);
  addBermSegment(maxX - ch, minZ, maxX, minZ + ch);
  addBermSegment(maxX, maxZ - ch, maxX - ch, maxZ);
  addBermSegment(minX + ch, maxZ, minX, maxZ - ch);

  const chicaneSpecs: ReadonlyArray<[number, number, number, number, number]> = [
    [579 + campShiftX, -9.5, 2.2, 7.5, 0],
    [579 + campShiftX, 9.5, 2.2, 7.5, 0],
    [601 + campShiftX, -13.5, 6.5, 2.0, 0.25],
    [601 + campShiftX, 13.5, 6.5, 2.0, -0.25],
    [rCx - 10, 91, 2.0, 6.0, 0],
    [rCx + 10, 91, 2.0, 6.0, 0],
  ];
  for (const [bx, bz, bw, bd, ry] of chicaneSpecs) {
    const h = 2.1;
    const mesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(bw, h, bd)), hescoMat);
    mesh.position.set(bx, h * 0.5, bz);
    mesh.rotation.y = ry;
    group.add(mesh);
    shootableTargets.push(mesh);
    registerBoxOBB(boxColliders, bulletBoxes, bx, h * 0.5, bz, bw, h, bd, ry, false, true);
  }

  for (const [px, pz, rotY] of [
    [minX + 14, minZ + 14, Math.PI * 0.25],
    [maxX - 14, minZ + 14, -Math.PI * 0.25],
    [maxX - 14, maxZ - 14, -Math.PI * 0.75],
    [minX + 14, maxZ - 14, Math.PI * 0.75],
  ] as const) {
    const post = new THREE.Group();
    post.position.set(px, 0, pz);
    post.rotation.y = rotY;
    const base = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(5.6, 2.6, 5.6)), bermMat);
    base.position.y = 1.3;
    const parapet = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(6.0, 1.15, 6.0)), sandbagMat);
    parapet.position.y = 3.15;
    const roof = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(6.4, 0.25, 6.4)), rustMetalMat);
    roof.position.y = 5.4;
    post.add(base, parapet, roof);
    for (const sx of [-2.4, 2.4]) {
      for (const sz of [-2.4, 2.4]) {
        const leg = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.26, 2.8, 0.26)), timberMat);
        leg.position.set(sx, 4.0, sz);
        post.add(leg);
      }
    }
    group.add(post);
    shootableTargets.push(base, parapet);
    registerBoxOBB(boxColliders, bulletBoxes, px, 2.7, pz, 5.8, 5.4, 5.8, rotY, false, true);
  }

  // Hero Landmark: Large Blue-Grey Corrugated Metal Warehouse
  const whX = 728 + campShiftX;
  const whZ = 0;
  const whW = 26;
  const whD = 36;
  const whH = 6.2;
  const whPeak = 8.4;
  const whT = 0.55;
  const whGroup = new THREE.Group();
  whGroup.position.set(whX, 0, whZ);
  const whSlab = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(whW + 2, 0.14, whD + 2)), roofConcreteMat);
  whSlab.position.y = 0.04;
  whGroup.add(whSlab);
  const whBack = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(whT, whH, whD)), warehouseWallMat);
  whBack.position.set(whW * 0.5 - whT * 0.5, whH * 0.5, 0);
  const whNorth = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(whW, whH, whT)), warehouseWallMat);
  whNorth.position.set(0, whH * 0.5, -whD * 0.5 + whT * 0.5);
  const whSouth = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(whW, whH, whT)), warehouseWallMat);
  whSouth.position.set(0, whH * 0.5, whD * 0.5 - whT * 0.5);
  const wingZ = (whD - 16) * 0.5;
  const whFrontN = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(whT, whH, wingZ)), warehouseWallMat);
  whFrontN.position.set(-whW * 0.5 + whT * 0.5, whH * 0.5, -whD * 0.5 + wingZ * 0.5);
  const whFrontS = whFrontN.clone();
  whFrontS.position.z = whD * 0.5 - wingZ * 0.5;
  const whHeader = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(whT, 1.35, 16)), warehouseWallMat);
  whHeader.position.set(-whW * 0.5 + whT * 0.5, whH - 0.675, 0);
  whGroup.add(whBack, whNorth, whSouth, whFrontN, whFrontS, whHeader);
  shootableTargets.push(whBack, whNorth, whSouth, whFrontN, whFrontS, whHeader);
  const slopeLen = Math.hypot(whW * 0.5 + 0.8, whPeak - whH);
  const slopeAng = Math.atan2(whPeak - whH, whW * 0.5 + 0.8);
  const roofPanelGeo = trackGeo(new THREE.BoxGeometry(slopeLen, 0.22, whD + 1.4));
  const roofW = new THREE.Mesh(roofPanelGeo, warehouseRoofMat);
  roofW.position.set(-whW * 0.25, (whH + whPeak) * 0.5, 0);
  roofW.rotation.z = slopeAng;
  const roofE = new THREE.Mesh(roofPanelGeo, warehouseRoofMat);
  roofE.position.set(whW * 0.25, (whH + whPeak) * 0.5, 0);
  roofE.rotation.z = -slopeAng;
  whGroup.add(roofW, roofE);
  const colGeo = trackGeo(new THREE.BoxGeometry(0.42, whH, 0.42));
  for (const sx of [-whW * 0.5 + 0.35, 0, whW * 0.5 - 0.35]) {
    for (const sz of [-whD * 0.5 + 0.35, whD * 0.5 - 0.35]) {
      const col = new THREE.Mesh(colGeo, steelFrameMat);
      col.position.set(sx, whH * 0.5, sz);
      whGroup.add(col);
    }
  }
  const doorLeafGeo = trackGeo(new THREE.BoxGeometry(0.28, whH - 1.4, 5.2));
  for (const s of [-1, 1]) {
    const dl = new THREE.Mesh(doorLeafGeo, steelFrameMat);
    dl.position.set(-whW * 0.5 - 0.15, (whH - 1.4) * 0.5, s * 10.6);
    whGroup.add(dl);
  }
  for (const [ix, iz, iw, ih, id] of [
    [7, -11, 3.2, 1.8, 3.8], [8, -5, 2.4, 1.5, 2.6], [7, 10, 3.6, 2.0, 3.2],
    [0, -14, 4.0, 1.2, 1.8], [0, 14, 4.0, 1.2, 1.8],
  ] as const) {
    const cr = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(iw, ih, id)), crateWoodMat);
    cr.position.set(ix, ih * 0.5 + 0.08, iz);
    whGroup.add(cr);
    registerBoxOBB(boxColliders, bulletBoxes, whX + ix, ih * 0.5, whZ + iz, iw, ih, id, 0, false, true);
  }
  group.add(whGroup);
  registerBoxOBB(boxColliders, bulletBoxes, whX + whW * 0.5 - whT * 0.5, whH * 0.5, whZ, whT, whH, whD, 0, true, true);
  registerBoxOBB(boxColliders, bulletBoxes, whX, whH * 0.5, whZ - whD * 0.5 + whT * 0.5, whW, whH, whT, 0, true, true);
  registerBoxOBB(boxColliders, bulletBoxes, whX, whH * 0.5, whZ + whD * 0.5 - whT * 0.5, whW, whH, whT, 0, true, true);
  registerBoxOBB(boxColliders, bulletBoxes, whX - whW * 0.5 + whT * 0.5, whH * 0.5, whZ - whD * 0.5 + wingZ * 0.5, whT, whH, wingZ, 0, true, true);
  registerBoxOBB(boxColliders, bulletBoxes, whX - whW * 0.5 + whT * 0.5, whH * 0.5, whZ + whD * 0.5 - wingZ * 0.5, whT, whH, wingZ, 0, true, true);

  const addCompoundBuilding = (cx: number, cz: number, w: number, d: number, h: number, rotY: number, wallMat: THREE.Material, withWallYard = false) => {
    const bGroup = new THREE.Group();
    bGroup.position.set(cx, 0, cz);
    bGroup.rotation.y = rotY;
    const body = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, h, d)), wallMat);
    body.position.y = h * 0.5;
    bGroup.add(body);
    shootableTargets.push(body);
    const roof = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w - 0.5, 0.25, d - 0.5)), roofConcreteMat);
    roof.position.y = h + 0.05;
    bGroup.add(roof);
    const pH = 0.72, pT = 0.35;
    const pN = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, pH, pT)), wallMat);
    pN.position.set(0, h + pH * 0.5, -d * 0.5 + pT * 0.5);
    const pS = pN.clone(); pS.position.z = d * 0.5 - pT * 0.5;
    const pW = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(pT, pH, d - pT * 2)), wallMat);
    pW.position.set(-w * 0.5 + pT * 0.5, h + pH * 0.5, 0);
    const pE = pW.clone(); pE.position.x = w * 0.5 - pT * 0.5;
    bGroup.add(pN, pS, pW, pE);
    const door = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(Math.min(2.0, w * 0.22), 2.4, 0.14)), openingDarkMat);
    door.position.set(0, 1.2, d * 0.5 + 0.02);
    bGroup.add(door);
    if (withWallYard) {
      const yH = 2.1, yT = 0.42, yardD = 5.5;
      const yF = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w * 0.65, yH, yT)), wallMat);
      yF.position.set(-w * 0.175, yH * 0.5, d * 0.5 + yardD);
      const yL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(yT, yH, yardD)), wallMat);
      yL.position.set(-w * 0.5 + yT * 0.5, yH * 0.5, d * 0.5 + yardD * 0.5);
      const yR = yL.clone(); yR.position.x = w * 0.5 - yT * 0.5;
      bGroup.add(yF, yL, yR);
      shootableTargets.push(yF, yL, yR);
    }
    group.add(bGroup);
    registerBoxOBB(boxColliders, bulletBoxes, cx, h * 0.5, cz, w, h, d, rotY, false, true);
  };

  addCompoundBuilding(628 + campShiftX, -50, 14, 10, 5.2, 0.08, mudBrickMat, true);
  addCompoundBuilding(662 + campShiftX, -55, 12, 12, 4.6, -0.06, plasterMat, false);
  addCompoundBuilding(696 + campShiftX, -53, 14, 10, 5.8, 0.04, ochreWallMat, true);
  addCompoundBuilding(732 + campShiftX, -52, 15, 11, 4.3, -0.05, mudBrickMat, false);
  addCompoundBuilding(616 + campShiftX, -24, 9, 8, 3.6, 0.03, plasterMat, false);
  addCompoundBuilding(616 + campShiftX, 24, 9, 8, 3.6, -0.04, mudBrickMat, false);
  addCompoundBuilding(630 + campShiftX, 52, 14, 11, 5.4, -0.07, ochreWallMat, true);
  addCompoundBuilding(655 + campShiftX, 46, 10, 9, 4.0, 0.06, plasterMat, false);
  addCompoundBuilding(706 + campShiftX, 46, 12, 9, 4.3, -0.05, mudBrickMat, false);
  addCompoundBuilding(736 + campShiftX, 52, 14, 11, 5.6, 0.05, plasterMat, false);

  // Camo shelters
  for (const [sx, sz, sw, sd, ry] of [
    [664 + campShiftX, -22, 11, 8.5, 0.1],
    [648 + campShiftX, 22, 10, 7.5, -0.14],
  ] as const) {
    const sh = new THREE.Group();
    sh.position.set(sx, 0, sz);
    sh.rotation.y = ry;
    const canopy = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(sw, 0.18, sd)), camoNetMat);
    canopy.position.y = 3.2;
    sh.add(canopy);
    for (const px of [-sw * 0.45, sw * 0.45]) {
      for (const pz of [-sd * 0.45, sd * 0.45]) {
        const pole = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.11, 0.11, 3.2, 6)), steelFrameMat);
        pole.position.set(px, 1.6, pz);
        sh.add(pole);
      }
    }
    group.add(sh);
  }

  // Props (Instanced crates, drums, tires)
  const dummy = new THREE.Object3D();
  const crateSpots: ReadonlyArray<[number, number, number, number]> = [
    [638, -28, 0.2, 1.2], [639.8, -27.2, 0.1, 1.0], [694, -18, 0.15, 1.3],
    [708, 26, 0.3, 1.2], [658, 12, 0.1, 1.0], [612, -14, 0, 1.1],
    [612, 14, 0.2, 1.0], [672, 68, -0.1, 1.2], [689, 68, 0.25, 1.1],
  ];
  const crateInst = new THREE.InstancedMesh(trackGeo(new THREE.BoxGeometry(1.5, 1.15, 1.25)), crateWoodMat, crateSpots.length);
  crateSpots.forEach(([x, z, ry, sc], i) => {
    dummy.position.set(x + campShiftX, 0.575 * sc, z);
    dummy.rotation.set(0, ry, 0);
    dummy.scale.setScalar(sc);
    dummy.updateMatrix();
    crateInst.setMatrixAt(i, dummy.matrix);
  });
  crateInst.instanceMatrix.needsUpdate = true;
  group.add(crateInst);

  const drumGeo = trackGeo(new THREE.CylinderGeometry(0.32, 0.32, 0.92, 10));
  const rustDrumSpots: ReadonlyArray<[number, number]> = [
    [644, -22], [644.9, -22.5], [704, -24], [704.9, -24.4], [624, 18], [698, 22],
  ];
  const rustInst = new THREE.InstancedMesh(drumGeo, drumRustMat, rustDrumSpots.length);
  rustDrumSpots.forEach(([x, z], i) => {
    dummy.position.set(x + campShiftX, 0.46, z);
    dummy.rotation.set(0, i * 0.7, 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    rustInst.setMatrixAt(i, dummy.matrix);
  });
  rustInst.instanceMatrix.needsUpdate = true;
  group.add(rustInst);

  const blueDrumSpots: ReadonlyArray<[number, number]> = [[706, -12], [706.8, -12.6], [668, 30], [668.9, 30.2]];
  const blueInst = new THREE.InstancedMesh(drumGeo, drumBlueMat, blueDrumSpots.length);
  blueDrumSpots.forEach(([x, z], i) => {
    dummy.position.set(x + campShiftX, 0.46, z);
    dummy.rotation.set(0, i * 0.9, 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    blueInst.setMatrixAt(i, dummy.matrix);
  });
  blueInst.instanceMatrix.needsUpdate = true;
  group.add(blueInst);

  const tireGeo = trackGeo(new THREE.TorusGeometry(0.42, 0.16, 6, 12));
  const tireSpots: ReadonlyArray<[number, number, number]> = [
    [597, -9.8, 0.16], [597, -9.8, 0.48], [597, 9.8, 0.16], [597, 9.8, 0.48],
    [674, 80, 0.16], [686, 80, 0.16],
  ];
  const tireInst = new THREE.InstancedMesh(tireGeo, tireMat, tireSpots.length);
  tireSpots.forEach(([x, z, y], i) => {
    dummy.position.set(x + campShiftX, y, z);
    dummy.rotation.set(Math.PI * 0.5, 0, i * 0.5);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    tireInst.setMatrixAt(i, dummy.matrix);
  });
  tireInst.instanceMatrix.needsUpdate = true;
  group.add(tireInst);

  // Flagpole
  const poleX = 676 + campShiftX;
  const poleZ = -8;
  const poleMesh = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.09, 0.16, 11.5, 8)), steelFrameMat);
  poleMesh.position.set(poleX, 5.75, poleZ);
  group.add(poleMesh);
  const poleBase = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(1.1, 1.35, 0.5, 8)), sandbagMat);
  poleBase.position.set(poleX, 0.25, poleZ);
  group.add(poleBase);
  const flagGeo = trackGeo(new THREE.PlaneGeometry(3.4, 1.9, 6, 1));
  flagGeo.translate(1.7, 0, 0);
  const flagBasePos = new Float32Array((flagGeo.attributes.position as THREE.BufferAttribute).array);
  const flagMesh = new THREE.Mesh(flagGeo, flagMat);
  flagMesh.position.set(poleX, 10.35, poleZ);
  group.add(flagMesh);

  const update = (elapsed: number) => {
    const posAttr = flagGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < posAttr.count; i++) {
      const bx = flagBasePos[i * 3];
      const by = flagBasePos[i * 3 + 1];
      const weight = Math.max(0, bx / 3.4);
      posAttr.setXYZ(i, bx, by + Math.cos(elapsed * 3.1 - bx * 1.2) * 0.05 * weight, Math.sin(elapsed * 4.4 - bx * 1.9) * 0.26 * weight);
    }
    posAttr.needsUpdate = true;
  };

  const dispose = () => {
    geos.forEach((g) => g.dispose());
    mats.forEach((m) => m.dispose());
    texs.forEach((t) => t.dispose());
  };

  return { group, shootableTargets, update, dispose };
}
