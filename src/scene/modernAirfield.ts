import * as THREE from 'three';
import { BoxCollider2D, SolidBox3D, registerBoxOBB } from './campAssets';
import {
  AIRFIELD_APRON_BOUNDS,
  BLACKHAWK_HELIPAD_CENTERS,
  BLACKHAWK_HELIPAD_DIAMETER,
  CAMP_CENTER_X,
  CAMP_GATE_ROAD_WIDTH,
  CAMP_NS_ROAD_WIDTH,
  CAMP_NS_ROAD_X,
  CAMP_PERIMETER_MAX_X,
  CAMP_PERIMETER_MAX_Z,
  CAMP_PERIMETER_MIN_X,
  CAMP_PERIMETER_MIN_Z,
  CONTROL_STATION_BOUNDS,
  CURVED_HIGHWAY_WIDTH,
  DRONE_LAUNCH_PAD_BOUNDS,
  HANGAR_CENTER_X_LIST,
  HANGAR_DEPTH_X,
  HANGAR_FRONT_Z,
  HANGAR_PEAK_HEIGHT_Y,
  HANGAR_WIDTH_Z,
  HUMVEE_YARD_BOUNDS,
  OSPREY_HELIPAD_CENTERS,
  OSPREY_HELIPAD_DIAMETER,
  ROUNDABOUT_CENTER,
  ROUNDABOUT_INNER_RADIUS,
  ROUNDABOUT_OUTER_RADIUS,
  RUNWAY_CENTER_X,
  RUNWAY_CENTER_Z,
  RUNWAY_HALF_LENGTH,
  RUNWAY_HALF_WIDTH,
  RUNWAY_SHOULDER_WIDTH,
  TAXIWAY_CONNECTOR_WIDTH,
  TAXIWAY_CONNECTOR_Z,
  YELLOW_GUIDE_LINE_WIDTH,
  getCurvedDesertRoadZ,
  isOnCentralAirfieldPavement,
} from './terrain';
import { applySquadSurfaceShader } from './worldTextures';

export const HANGAR_FLOOR_TOP_Y = 0.04;

function createSeededRandom(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function isPavedAirfieldPoint(x: number, z: number): boolean {
  return isOnCentralAirfieldPavement(x, z);
}

function buildAsphaltTileTextures(
  maxAnisotropy: number,
  baseHex: string,
  baseShade: number,
  seed: number
): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const S = 512;
  const rand = createSeededRandom(seed);
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d')!;
  const hc = document.createElement('canvas');
  hc.width = S;
  hc.height = S;
  const hCtx = hc.getContext('2d')!;

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, S, S);
  hCtx.fillStyle = '#808080';
  hCtx.fillRect(0, 0, S, S);

  for (let i = 0; i < 6000; i++) {
    const x = rand() * S;
    const y = rand() * S;
    const r = 0.9 + rand() * 2.1;
    const shade = baseShade + Math.floor((rand() - 0.5) * 28);
    ctx.fillStyle = `rgb(${shade}, ${shade + 1}, ${shade + 3})`;
    ctx.fillRect(x, y, r, r);
    const hv = 96 + Math.floor(rand() * 72);
    hCtx.fillStyle = `rgb(${hv}, ${hv}, ${hv})`;
    hCtx.fillRect(x, y, r, r);
  }
  ctx.strokeStyle = 'rgba(20, 22, 24, 0.45)';
  ctx.lineWidth = 1.5;
  for (let k = 0; k < 10; k++) {
    let cx = rand() * S;
    let cy = rand() * S;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    for (let s = 0; s < 6; s++) {
      cx += (rand() - 0.5) * 32;
      cy += (rand() - 0.5) * 32;
      ctx.lineTo(cx, cy);
    }
    ctx.stroke();
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = maxAnisotropy;

  const bumpMap = new THREE.CanvasTexture(hc);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.anisotropy = maxAnisotropy;
  return { map, bumpMap };
}

function buildRunwayNumberTexture(label: string, maxAnisotropy: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#e8e5dc';
  ctx.font = 'bold 168px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 128, 132);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function buildCircularHelipadTexture(
  maxAnisotropy: number,
  ringColor: string,
  showInnerDashed: boolean
): THREE.CanvasTexture {
  const S = 512;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d')!;
  const cx = S * 0.5;
  const cy = S * 0.5;

  ctx.fillStyle = 'rgba(72, 74, 72, 0.34)';
  ctx.beginPath();
  ctx.arc(cx, cy, 240, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = ringColor;
  ctx.lineWidth = 18;
  ctx.beginPath();
  ctx.arc(cx, cy, 224, 0, Math.PI * 2);
  ctx.stroke();

  if (showInnerDashed) {
    ctx.strokeStyle = '#d9a42a';
    ctx.lineWidth = 8;
    ctx.setLineDash([28, 22]);
    ctx.beginPath();
    ctx.arc(cx, cy, 192, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  ctx.fillStyle = '#ece9e0';
  ctx.fillRect(cx - 86, cy - 104, 34, 208);
  ctx.fillRect(cx + 52, cy - 104, 34, 208);
  ctx.fillRect(cx - 86, cy - 18, 172, 36);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function buildHangarBaySignTexture(numberText: string, maxAnisotropy: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 96;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#24292e';
  ctx.fillRect(0, 0, 256, 96);
  ctx.strokeStyle = '#d1a226';
  ctx.lineWidth = 6;
  ctx.strokeRect(4, 4, 248, 88);
  ctx.fillStyle = '#f0ece1';
  ctx.font = 'bold 50px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(numberText, 128, 50);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function buildReinforcedConcreteTextures(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const S = 512;
  const rand = createSeededRandom(32098);
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d')!;
  const hc = document.createElement('canvas');
  hc.width = S;
  hc.height = S;
  const hCtx = hc.getContext('2d')!;

  ctx.fillStyle = '#a8a090';
  ctx.fillRect(0, 0, S, S);
  hCtx.fillStyle = '#9a9a9a';
  hCtx.fillRect(0, 0, S, S);

  const tiles = 4;
  const step = S / tiles;
  for (let ty = 0; ty < tiles; ty++) {
    for (let tx = 0; tx < tiles; tx++) {
      const tone = 158 + Math.floor((rand() - 0.5) * 14);
      ctx.fillStyle = `rgb(${tone + 4}, ${tone + 1}, ${tone - 6})`;
      ctx.fillRect(tx * step + 2, ty * step + 2, step - 4, step - 4);
    }
  }
  ctx.strokeStyle = 'rgba(54, 49, 41, 0.45)';
  ctx.lineWidth = 3;
  hCtx.strokeStyle = '#383838';
  hCtx.lineWidth = 4;
  for (let i = 0; i <= tiles; i++) {
    const p = i * step;
    ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, S); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(S, p); ctx.stroke();
    hCtx.beginPath(); hCtx.moveTo(p, 0); hCtx.lineTo(p, S); hCtx.stroke();
    hCtx.beginPath(); hCtx.moveTo(0, p); hCtx.lineTo(S, p); hCtx.stroke();
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = maxAnisotropy;

  const bumpMap = new THREE.CanvasTexture(hc);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.anisotropy = maxAnisotropy;
  return { map, bumpMap };
}

function buildCorrugatedSteelTextures(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const S = 512;
  const rand = createSeededRandom(44004);
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d')!;
  const hc = document.createElement('canvas');
  hc.width = S;
  hc.height = S;
  const hCtx = hc.getContext('2d')!;

  const ribs = 24;
  const ribW = S / ribs;
  for (let i = 0; i < ribs; i++) {
    const x0 = i * ribW;
    const grad = ctx.createLinearGradient(x0, 0, x0 + ribW, 0);
    grad.addColorStop(0.0, '#72797e');
    grad.addColorStop(0.28, '#9aa2a8');
    grad.addColorStop(0.55, '#a8b0b5');
    grad.addColorStop(0.84, '#80888d');
    grad.addColorStop(1.0, '#62696e');
    ctx.fillStyle = grad;
    ctx.fillRect(x0, 0, ribW + 0.5, S);

    const hGrad = hCtx.createLinearGradient(x0, 0, x0 + ribW, 0);
    hGrad.addColorStop(0.0, '#444444');
    hGrad.addColorStop(0.5, '#e8e8e8');
    hGrad.addColorStop(1.0, '#444444');
    hCtx.fillStyle = hGrad;
    hCtx.fillRect(x0, 0, ribW + 0.5, S);
  }
  for (let i = 0; i < 1000; i++) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(182, 165, 134, 0.08)' : 'rgba(40, 44, 48, 0.09)';
    ctx.fillRect(rand() * S, rand() * S, 2 + rand() * 3, 2 + rand() * 4);
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = maxAnisotropy;

  const bumpMap = new THREE.CanvasTexture(hc);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.anisotropy = maxAnisotropy;
  return { map, bumpMap };
}

function buildRubberSkidTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  for (const ox of [54, 92, 164, 202]) {
    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0.0, 'rgba(15, 16, 18, 0)');
    grad.addColorStop(0.25, 'rgba(15, 16, 18, 0.45)');
    grad.addColorStop(0.75, 'rgba(15, 16, 18, 0.34)');
    grad.addColorStop(1.0, 'rgba(15, 16, 18, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(ox - 10, 0, 20, 256);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createRoundedRectShape(w: number, d: number, r: number): THREE.Shape {
  const hw = w * 0.5;
  const hd = d * 0.5;
  const cr = Math.min(r, hw * 0.45, hd * 0.45);
  const s = new THREE.Shape();
  s.moveTo(-hw + cr, -hd);
  s.lineTo(hw - cr, -hd);
  s.quadraticCurveTo(hw, -hd, hw, -hd + cr);
  s.lineTo(hw, hd - cr);
  s.quadraticCurveTo(hw, hd, hw - cr, hd);
  s.lineTo(-hw + cr, hd);
  s.quadraticCurveTo(-hw, hd, -hw, hd - cr);
  s.lineTo(-hw, -hd + cr);
  s.quadraticCurveTo(-hw, -hd, -hw + cr, -hd);
  return s;
}

export interface ModernAirfieldHandle {
  group: THREE.Group;
  updateLights: (nightFactor: number) => void;
  dispose: () => void;
}

/**
 * Unified 450m × 320m Regular Army Base ground infrastructure (image_e4381605_7e16860e.jpg):
 * - West Runway 01/19 (272m×30m) + 3 flared asphalt taxiway connectors
 * - Rounded central 2×3 Concrete Aviation & Vehicle Apron with crisp lighter bay pads:
 *   NW/SW: 4× F-16 | NC: 2× UH-60 | SC: 4× MQ-9 | NE: 2× V-22 | SE: 4× M1 Abrams
 * - North row: ATC Tower pad + 2 large south-facing arched Hangars (35m×22m)
 * - East side: Gate boulevard, Humvee motor pool (4× stalls), Drone Launcher pad
 * - Curved desert highway + palm-lined Entry Roundabout connecting straight to Grand City
 */
export function createCentralAirfield(
  maxAnisotropy: number,
  boxColliders?: BoxCollider2D[],
  bulletBoxes?: SolidBox3D[]
): ModernAirfieldHandle {
  const group = new THREE.Group();
  group.name = 'regular_army_base_450x320';

  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const texs: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => { geos.push(g); return g; };
  const trackMat = <T extends THREE.Material>(m: T): T => { mats.push(m); return m; };
  const trackTex = <T extends THREE.Texture>(t: T): T => { texs.push(t); return t; };

  const runwayTex = buildAsphaltTileTextures(maxAnisotropy, '#383c40', 56, 16036);
  const campRoadTex = buildAsphaltTileTextures(maxAnisotropy, '#5a5650', 90, 22411);
  const shoulderTex = buildAsphaltTileTextures(maxAnisotropy, '#4d4f52', 78, 17777);
  const concreteTex = buildReinforcedConcreteTextures(maxAnisotropy);
  const steelTex = buildCorrugatedSteelTextures(maxAnisotropy);

  trackTex(runwayTex.map); trackTex(runwayTex.bumpMap);
  trackTex(campRoadTex.map); trackTex(campRoadTex.bumpMap);
  trackTex(shoulderTex.map); trackTex(shoulderTex.bumpMap);
  trackTex(concreteTex.map); trackTex(concreteTex.bumpMap);
  trackTex(steelTex.map); trackTex(steelTex.bumpMap);

  const makeSquadAsphaltMat = (
    pair: { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture },
    repX: number,
    repY: number,
    tintHex: number,
    polyUnit: number,
    blendBase: boolean
  ) => {
    const map = pair.map.clone();
    map.repeat.set(repX, repY);
    map.needsUpdate = true;
    const bumpMap = pair.bumpMap.clone();
    bumpMap.repeat.set(repX, repY);
    bumpMap.needsUpdate = true;
    trackTex(map); trackTex(bumpMap);
    const mat = trackMat(
      new THREE.MeshStandardMaterial({
        map,
        bumpMap,
        bumpScale: 0.05,
        roughness: 0.9,
        metalness: 0.04,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: polyUnit,
      })
    );
    applySquadSurfaceShader(mat, 'asphalt', {
      tint: tintHex,
      freq: 0.15,
      blendWithExistingColor: blendBase,
      cacheTag: `air-asph-${tintHex}`,
    });
    return mat;
  };

  const makeConcreteMat = (repX: number, repY: number, polyUnit = -1, tintHex = 0xcec6b7) => {
    const m = concreteTex.map.clone();
    m.repeat.set(repX, repY);
    m.needsUpdate = true;
    const bm = concreteTex.bumpMap.clone();
    bm.repeat.set(repX, repY);
    bm.needsUpdate = true;
    trackTex(m); trackTex(bm);
    const mat = trackMat(
      new THREE.MeshStandardMaterial({
        map: m,
        bumpMap: bm,
        bumpScale: 0.045,
        roughness: 0.87,
        metalness: 0.04,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: polyUnit,
      })
    );
    applySquadSurfaceShader(mat, 'wall', {
      tint: tintHex,
      freq: 0.16,
      baseDustHeight: 0,
      blendWithExistingColor: true,
      cacheTag: `camp-conc-${tintHex}`,
    });
    return mat;
  };

  const squadRoadMat = makeSquadAsphaltMat(campRoadTex, 6, 1, 0x9c968b, -1, false);
  const runwayAsphaltMat = makeSquadAsphaltMat(runwayTex, 2.5, 28, 0x5c6166, -2, true);
  const taxiAsphaltMat = makeSquadAsphaltMat(runwayTex, 1.8, 12, 0x62676d, -2, true);
  const shoulderMat = makeSquadAsphaltMat(shoulderTex, 0.5, 22, 0x7e7d78, -1, true);
  const apronMat = makeConcreteMat(14, 10, -1, 0xcac3b6);
  const baySlabMat = makeConcreteMat(5, 5, -2, 0xd8d2c6);
  const curbLineMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x868178,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -2,
    })
  );

  const gravelPadMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xc2b08e,
      roughness: 0.96,
      metalness: 0.02,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  applySquadSurfaceShader(gravelPadMat, 'ground', {
    tint: 0xd0be9d,
    freq: 0.14,
    baseDustHeight: 0,
    cacheTag: 'camp-gravel-pad',
  });

  // Compacted desert dirt road material (with subtle twin tire ruts along U)
  let dirtRoadTex: THREE.CanvasTexture | null = null;
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      // Base warm sandy desert dirt
      ctx.fillStyle = '#c8a06d';
      ctx.fillRect(0, 0, 128, 128);

      // Subtle lighter dusty shoulders at road edges (V near 0 and 1)
      const edgeTop = ctx.createLinearGradient(0, 0, 0, 18);
      edgeTop.addColorStop(0, 'rgba(216, 186, 140, 0.72)');
      edgeTop.addColorStop(1, 'rgba(216, 186, 140, 0)');
      ctx.fillStyle = edgeTop;
      ctx.fillRect(0, 0, 128, 18);
      const edgeBot = ctx.createLinearGradient(0, 110, 0, 128);
      edgeBot.addColorStop(0, 'rgba(216, 186, 140, 0)');
      edgeBot.addColorStop(1, 'rgba(216, 186, 140, 0.72)');
      ctx.fillStyle = edgeBot;
      ctx.fillRect(0, 110, 128, 18);

      // Soft twin compacted tire ruts running along U
      const drawRut = (cy: number, h: number) => {
        const g = ctx.createLinearGradient(0, cy - h, 0, cy + h);
        g.addColorStop(0, 'rgba(155, 116, 72, 0)');
        g.addColorStop(0.5, 'rgba(146, 108, 66, 0.42)');
        g.addColorStop(1, 'rgba(155, 116, 72, 0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, cy - h, 128, h * 2);
      };
      drawRut(41, 11);
      drawRut(87, 11);

      // Subtle dry center sand ridge
      const midG = ctx.createLinearGradient(0, 54, 0, 74);
      midG.addColorStop(0, 'rgba(215, 182, 134, 0)');
      midG.addColorStop(0.5, 'rgba(215, 182, 134, 0.28)');
      midG.addColorStop(1, 'rgba(215, 182, 134, 0)');
      ctx.fillStyle = midG;
      ctx.fillRect(0, 54, 128, 20);

      // Deterministic fine gravel & dust mottling
      let seed = 4219;
      const rand = () => {
        seed = (seed * 16807) % 2147483647;
        return (seed - 1) / 2147483646;
      };
      for (let i = 0; i < 420; i++) {
        const px = rand() * 128;
        const py = rand() * 128;
        const r = 0.7 + rand() * 1.9;
        ctx.fillStyle =
          rand() > 0.48
            ? `rgba(170, 132, 86, ${(0.12 + rand() * 0.16).toFixed(2)})`
            : `rgba(218, 188, 142, ${(0.10 + rand() * 0.15).toFixed(2)})`;
        ctx.fillRect(px, py, r, r);
      }
    }
    dirtRoadTex = trackTex(new THREE.CanvasTexture(canvas));
    dirtRoadTex.wrapS = THREE.RepeatWrapping;
    dirtRoadTex.wrapT = THREE.RepeatWrapping;
    dirtRoadTex.colorSpace = THREE.SRGBColorSpace;
    dirtRoadTex.anisotropy = Math.min(4, maxAnisotropy);
  }

  const dirtRoadMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: dirtRoadTex ? 0xffffff : 0xc8a06d,
      map: dirtRoadTex ?? undefined,
      roughness: 0.97,
      metalness: 0.0,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -2,
    })
  );

  const islandGrassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x6f7c4e,
      roughness: 0.95,
      metalness: 0.02,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
  );

  const whitePaintMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe6e3dc,
      roughness: 0.86,
      metalness: 0.02,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -3,
    })
  );
  const yellowPaintMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xdca824,
      roughness: 0.84,
      metalness: 0.03,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -4,
    })
  );

  const addFlatRect = (
    cx: number,
    cz: number,
    w: number,
    d: number,
    y: number,
    mat: THREE.Material
  ) => {
    const g = trackGeo(new THREE.PlaneGeometry(w, d));
    g.rotateX(-Math.PI * 0.5);
    const m = new THREE.Mesh(g, mat);
    m.position.set(cx, y, cz);
    m.receiveShadow = false;
    group.add(m);
    return m;
  };

  const addRoundedPad = (
    cx: number,
    cz: number,
    w: number,
    d: number,
    radius: number,
    y: number,
    mat: THREE.Material
  ) => {
    const shape = createRoundedRectShape(w, d, radius);
    const g = trackGeo(new THREE.ShapeGeometry(shape, 10));
    g.rotateX(-Math.PI * 0.5);
    const m = new THREE.Mesh(g, mat);
    m.position.set(cx, y, cz);
    m.receiveShadow = false;
    group.add(m);
    return m;
  };

  const campW = CAMP_PERIMETER_MAX_X - CAMP_PERIMETER_MIN_X; // 450m
  const campD = CAMP_PERIMETER_MAX_Z - CAMP_PERIMETER_MIN_Z; // 320m

  // Compacted base ground inside the 450m × 320m reinforced perimeter wall
  addFlatRect(CAMP_CENTER_X, 0, campW - 2, campD - 2, 0.012, gravelPadMat);

  // =========================================================================
  // 1. WEST RUNWAY 01 / 19 (272m × 30m) + 3m SHOULDERS + 3 FLARED TURNOFFS
  // =========================================================================
  const runwayWidth = RUNWAY_HALF_WIDTH * 2; // 30m
  const runwayLength = RUNWAY_HALF_LENGTH * 2; // 272m
  const gW = YELLOW_GUIDE_LINE_WIDTH;

  addFlatRect(RUNWAY_CENTER_X, RUNWAY_CENTER_Z, runwayWidth, runwayLength, 0.026, runwayAsphaltMat);
  addFlatRect(RUNWAY_CENTER_X - RUNWAY_HALF_WIDTH - RUNWAY_SHOULDER_WIDTH * 0.5, 0, RUNWAY_SHOULDER_WIDTH, runwayLength, 0.022, shoulderMat);
  addFlatRect(RUNWAY_CENTER_X + RUNWAY_HALF_WIDTH + RUNWAY_SHOULDER_WIDTH * 0.5, 0, RUNWAY_SHOULDER_WIDTH, runwayLength, 0.022, shoulderMat);

  const skidTex = trackTex(buildRubberSkidTexture(maxAnisotropy));
  const skidMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: skidTex,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -2,
    })
  );
  addFlatRect(RUNWAY_CENTER_X, -76, 14, 52, 0.028, skidMat);
  addFlatRect(RUNWAY_CENTER_X, 76, 14, 52, 0.028, skidMat);

  // Runway edge lines & threshold piano keys
  addFlatRect(RUNWAY_CENTER_X - (RUNWAY_HALF_WIDTH - 0.8), 0, 0.45, runwayLength - 8, 0.031, whitePaintMat);
  addFlatRect(RUNWAY_CENTER_X + (RUNWAY_HALF_WIDTH - 0.8), 0, 0.45, runwayLength - 8, 0.031, whitePaintMat);
  for (const endSign of [-1, 1]) {
    const keyZ = endSign * (RUNWAY_HALF_LENGTH - 12);
    for (const bx of [-11.4, -8.2, -5.0, -2.0, 2.0, 5.0, 8.2, 11.4]) {
      addFlatRect(RUNWAY_CENTER_X + bx, keyZ, 1.6, 16, 0.032, whitePaintMat);
    }
  }

  // Runway Numbers: 01 (North) & 19 (South) matching the schematic!
  const tex01 = trackTex(buildRunwayNumberTexture('01', maxAnisotropy));
  const tex19 = trackTex(buildRunwayNumberTexture('19', maxAnisotropy));
  const numGeo = trackGeo(new THREE.PlaneGeometry(11, 14));
  numGeo.rotateX(-Math.PI * 0.5);
  const numNorth = new THREE.Mesh(
    numGeo,
    trackMat(new THREE.MeshBasicMaterial({ map: tex01, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }))
  );
  numNorth.position.set(RUNWAY_CENTER_X, 0.034, -RUNWAY_HALF_LENGTH + 34);
  const numSouth = new THREE.Mesh(
    numGeo,
    trackMat(new THREE.MeshBasicMaterial({ map: tex19, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }))
  );
  numSouth.position.set(RUNWAY_CENTER_X, 0.034, RUNWAY_HALF_LENGTH - 34);
  numSouth.rotation.y = Math.PI;
  group.add(numNorth, numSouth);

  // Dashed white runway centerline
  const dashStep = 20;
  const dashCount = Math.floor((runwayLength - 92) / dashStep) + 1;
  const dashGeo = trackGeo(new THREE.PlaneGeometry(0.65, 11));
  dashGeo.rotateX(-Math.PI * 0.5);
  const dashInst = new THREE.InstancedMesh(dashGeo, whitePaintMat, dashCount);
  const dummy = new THREE.Object3D();
  let dIdx = 0;
  for (let z = -RUNWAY_HALF_LENGTH + 48; z <= RUNWAY_HALF_LENGTH - 48 && dIdx < dashCount; z += dashStep) {
    dummy.position.set(RUNWAY_CENTER_X, 0.031, z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    dashInst.setMatrixAt(dIdx++, dummy.matrix);
  }
  dashInst.count = dIdx;
  dashInst.instanceMatrix.needsUpdate = true;
  dashInst.computeBoundingSphere();
  group.add(dashInst);

  // 3 Flared Taxiway Turnoffs connecting Runway east edge (-455) directly into Central Apron (-418)
  const connStartX = RUNWAY_CENTER_X + RUNWAY_HALF_WIDTH; // -455
  const connEndX = AIRFIELD_APRON_BOUNDS.minX + 6; // -412
  const connSpanX = connEndX - connStartX;
  const connMidX = (connStartX + connEndX) * 0.5;
  for (const cz of TAXIWAY_CONNECTOR_Z) {
    const connW = cz === 0 ? TAXIWAY_CONNECTOR_WIDTH + 2 : TAXIWAY_CONNECTOR_WIDTH;
    addFlatRect(connMidX, cz, connSpanX + 2, connW, 0.025, taxiAsphaltMat);
    addFlatRect(connMidX, cz, connSpanX, gW, 0.034, yellowPaintMat);
    // Double hold-short bars near runway edge
    addFlatRect(connStartX + 6.5, cz, gW, connW - 2, 0.034, yellowPaintMat);
    addFlatRect(connStartX + 7.2, cz, gW, connW - 2, 0.034, yellowPaintMat);
    // Curved shoulder fillets flaring onto the runway (matching schematic curves)
    for (const s of [-1, 1]) {
      const flare = new THREE.Shape();
      flare.moveTo(0, 0);
      flare.lineTo(14, 0);
      flare.quadraticCurveTo(2, 2, 0, 14);
      flare.closePath();
      const fGeo = trackGeo(new THREE.ShapeGeometry(flare, 8));
      fGeo.rotateX(-Math.PI * 0.5);
      const fMesh = new THREE.Mesh(fGeo, taxiAsphaltMat);
      fMesh.position.set(connStartX, 0.024, cz + s * (connW * 0.5));
      fMesh.scale.z = s;
      group.add(fMesh);
    }
  }

  // =========================================================================
  // 2. CENTRAL 2×3 ROUNDED CONCRETE AVIATION & VEHICLE APRON
  //    X: -418..-158 (260m) | Z: -98..+100 (198m)
  // =========================================================================
  const apronW = AIRFIELD_APRON_BOUNDS.maxX - AIRFIELD_APRON_BOUNDS.minX;
  const apronD = AIRFIELD_APRON_BOUNDS.maxZ - AIRFIELD_APRON_BOUNDS.minZ;
  const apronCx = (AIRFIELD_APRON_BOUNDS.minX + AIRFIELD_APRON_BOUNDS.maxX) * 0.5;
  const apronCz = (AIRFIELD_APRON_BOUNDS.minZ + AIRFIELD_APRON_BOUNDS.maxZ) * 0.5;

  addRoundedPad(apronCx, apronCz, apronW, apronD, 22, 0.022, apronMat);

  // Inner lighter rounded concrete parking bays (exact 2 rows × 3 columns grid!)
  const baySpecs: ReadonlyArray<{ cx: number; cz: number; w: number; d: number }> = [
    // North Row (NW F-16 | NC Black Hawk | NE Osprey)
    { cx: -380, cz: -52, w: 66, d: 78 },
    { cx: -296, cz: -52, w: 72, d: 78 },
    { cx: -206, cz: -52, w: 80, d: 78 },
    // South Row (SW F-16 | SC MQ-9 Reaper | SE M1 Abrams)
    { cx: -380, cz: 53, w: 66, d: 82 },
    { cx: -296, cz: 53, w: 72, d: 82 },
    { cx: -206, cz: 53, w: 80, d: 82 },
  ];
  for (const bay of baySpecs) {
    addRoundedPad(bay.cx, bay.cz, bay.w, bay.d, 10, 0.026, baySlabMat);
  }

  // Yellow taxi lane centerlines separating the rows & columns cleanly
  addFlatRect(apronCx, 0, apronW - 8, 0.28, 0.032, yellowPaintMat);
  for (const lx of [-342, -252]) {
    addFlatRect(lx, 0, 0.28, apronD - 18, 0.032, yellowPaintMat);
  }

  // Circular Helipad markings: 2× UH-60 Black Hawk (NC) & 2× V-22 Osprey (NE)
  const bhPadTex = trackTex(buildCircularHelipadTexture(maxAnisotropy, '#ebe8e0', false));
  const bhPadGeo = trackGeo(new THREE.PlaneGeometry(BLACKHAWK_HELIPAD_DIAMETER, BLACKHAWK_HELIPAD_DIAMETER));
  bhPadGeo.rotateX(-Math.PI * 0.5);
  const bhPadMat = trackMat(new THREE.MeshBasicMaterial({ map: bhPadTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }));
  for (const pad of BLACKHAWK_HELIPAD_CENTERS) {
    const m = new THREE.Mesh(bhPadGeo, bhPadMat);
    m.position.set(pad.x, 0.038, pad.z);
    group.add(m);
  }

  const osPadTex = trackTex(buildCircularHelipadTexture(maxAnisotropy, '#ebe8e0', true));
  const osPadGeo = trackGeo(new THREE.PlaneGeometry(OSPREY_HELIPAD_DIAMETER, OSPREY_HELIPAD_DIAMETER));
  osPadGeo.rotateX(-Math.PI * 0.5);
  const osPadMat = trackMat(new THREE.MeshBasicMaterial({ map: osPadTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }));
  for (const pad of OSPREY_HELIPAD_CENTERS) {
    const m = new THREE.Mesh(osPadGeo, osPadMat);
    m.position.set(pad.x, 0.038, pad.z);
    group.add(m);
  }

  // 4× M1 Abrams Tank Parking Bay Stripes (SE Central Apron Bay, facing East)
  for (let i = 0; i <= 4; i++) {
    addFlatRect(-206, 17 + i * 18, 22, 0.24, 0.035, yellowPaintMat);
  }
  addFlatRect(-218, 53, 0.24, 72, 0.035, yellowPaintMat);

  // =========================================================================
  // 3. NORTH ROW PADS (ATC Complex + Two Hangar Aprons) & EAST SUPPORT ROADS
  // =========================================================================
  // ATC concrete pad
  addFlatRect(CONTROL_STATION_BOUNDS.cx, CONTROL_STATION_BOUNDS.cz, CONTROL_STATION_BOUNDS.w, CONTROL_STATION_BOUNDS.d, 0.024, makeConcreteMat(4.5, 3, -1, 0xcac2b4));

  // Concrete apron strips joining the 2 south-facing hangars down into the main apron
  for (const hx of HANGAR_CENTER_X_LIST) {
    addFlatRect(hx, -108, HANGAR_WIDTH_Z + 10, 26, 0.023, apronMat);
    addFlatRect(hx, -106, gW, 28, HANGAR_FLOOR_TOP_Y + 0.008, yellowPaintMat);
  }

  // East Main Gate Boulevard (apron right edge -158 straight out East Gate -75)
  addFlatRect(-117, 0, 88, CAMP_GATE_ROAD_WIDTH, 0.025, squadRoadMat);
  for (let x = -150; x <= -82; x += 12) {
    addFlatRect(x, 0, 4.8, 0.24, 0.033, whitePaintMat);
  }

  // North-South Support Road linking NE comms/warehouse, Main Gate, Motor Pool & South Fuel Depot
  addFlatRect(CAMP_NS_ROAD_X, 0, CAMP_NS_ROAD_WIDTH, 286, 0.024, squadRoadMat);

  // Mobile Shahed Launcher concrete pad north of Main Gate Road
  addFlatRect(DRONE_LAUNCH_PAD_BOUNDS.cx, DRONE_LAUNCH_PAD_BOUNDS.cz, DRONE_LAUNCH_PAD_BOUNDS.w, DRONE_LAUNCH_PAD_BOUNDS.d, 0.025, makeConcreteMat(3, 2, -1, 0xbcae94));

  // East-South Motor Pool: 4× HMMWV concrete pad & bay stripes
  addFlatRect(HUMVEE_YARD_BOUNDS.cx, HUMVEE_YARD_BOUNDS.cz, HUMVEE_YARD_BOUNDS.w, HUMVEE_YARD_BOUNDS.d, 0.024, baySlabMat);
  for (let i = 0; i <= 4; i++) {
    addFlatRect(HUMVEE_YARD_BOUNDS.cx, 21 + i * 14, 18, 0.22, 0.034, yellowPaintMat);
  }
  addFlatRect(HUMVEE_YARD_BOUNDS.cx - 9.5, 49, 0.22, 56, 0.034, curbLineMat);

  // South Row Support Pad Strip (3× Barracks Tents + Ops + Fuel Depot)
  addFlatRect(-272, 134, 310, 32, 0.02, makeConcreteMat(18, 2.5, -1, 0xc3b7a0));

  // =========================================================================
  // 4. TWO LARGE ARCHED STEEL AIRCRAFT HANGARS (01 & 02)
  //    35m wide (X) × 22m deep (Z) × 9.5m peak — OPENING SOUTH (+Z) onto Apron!
  // =========================================================================
  const steelShellMap = steelTex.map.clone();
  steelShellMap.repeat.set(0.22, 0.22);
  steelShellMap.needsUpdate = true;
  const steelShellBump = steelTex.bumpMap.clone();
  steelShellBump.repeat.set(0.22, 0.22);
  steelShellBump.needsUpdate = true;
  trackTex(steelShellMap); trackTex(steelShellBump);

  const hangarOuterMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: steelShellMap,
      bumpMap: steelShellBump,
      bumpScale: 0.06,
      roughness: 0.66,
      metalness: 0.3,
      side: THREE.DoubleSide,
    })
  );
  const hangarRibMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x3b4248, roughness: 0.62, metalness: 0.45 }));
  const hangarFloorMat = makeConcreteMat(HANGAR_WIDTH_Z / 7, HANGAR_DEPTH_X / 7, -2);
  const hangarLightMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xf4ecd2 }));
  const hazardYellowMat = trackMat(new THREE.MeshLambertMaterial({ color: 0xdca824 }));

  const halfW = HANGAR_WIDTH_Z * 0.5; // 17.5m
  const wallT = 0.55;
  const eaveY = 4.6;
  const archRiseOuter = HANGAR_PEAK_HEIGHT_Y - eaveY;
  const innerHalfW = halfW - wallT;
  const archRiseInner = archRiseOuter - wallT;
  const arcSegs = 28;

  const shellShape = new THREE.Shape();
  shellShape.moveTo(-halfW, 0);
  shellShape.lineTo(-halfW, eaveY);
  for (let i = 0; i <= arcSegs; i++) {
    const theta = Math.PI - (i / arcSegs) * Math.PI;
    shellShape.lineTo(Math.cos(theta) * halfW, eaveY + Math.sin(theta) * archRiseOuter);
  }
  shellShape.lineTo(halfW, 0);
  shellShape.lineTo(innerHalfW, 0);
  shellShape.lineTo(innerHalfW, eaveY);
  for (let i = 0; i <= arcSegs; i++) {
    const theta = (i / arcSegs) * Math.PI;
    shellShape.lineTo(Math.cos(theta) * innerHalfW, eaveY + Math.sin(theta) * archRiseInner);
  }
  shellShape.lineTo(-innerHalfW, 0);
  shellShape.closePath();

  // Extrude along -Z so open mouth sits cleanly at local Z = 0 facing South (+Z)
  const shellGeo = trackGeo(
    new THREE.ExtrudeGeometry(shellShape, { depth: HANGAR_DEPTH_X, bevelEnabled: false, curveSegments: arcSegs })
  );
  shellGeo.translate(0, 0, -HANGAR_DEPTH_X);

  const ribOuterHalf = halfW + 0.28;
  const ribOuterRise = archRiseOuter + 0.28;
  const ribShape = new THREE.Shape();
  ribShape.moveTo(-ribOuterHalf, 0);
  ribShape.lineTo(-ribOuterHalf, eaveY);
  for (let i = 0; i <= arcSegs; i++) {
    const theta = Math.PI - (i / arcSegs) * Math.PI;
    ribShape.lineTo(Math.cos(theta) * ribOuterHalf, eaveY + Math.sin(theta) * ribOuterRise);
  }
  ribShape.lineTo(ribOuterHalf, 0);
  ribShape.lineTo(halfW - 0.04, 0);
  ribShape.lineTo(halfW - 0.04, eaveY);
  for (let i = 0; i <= arcSegs; i++) {
    const theta = (i / arcSegs) * Math.PI;
    ribShape.lineTo(Math.cos(theta) * (halfW - 0.04), eaveY + Math.sin(theta) * (archRiseOuter - 0.04));
  }
  ribShape.lineTo(-(halfW - 0.04), 0);
  ribShape.closePath();
  const ribGeo = trackGeo(
    new THREE.ExtrudeGeometry(ribShape, { depth: 0.44, bevelEnabled: false, curveSegments: arcSegs })
  );
  ribGeo.translate(0, 0, -0.44);

  const backWallShape = new THREE.Shape();
  backWallShape.moveTo(-innerHalfW - 0.1, 0);
  backWallShape.lineTo(-innerHalfW - 0.1, eaveY);
  for (let i = 0; i <= arcSegs; i++) {
    const theta = Math.PI - (i / arcSegs) * Math.PI;
    backWallShape.lineTo(Math.cos(theta) * (innerHalfW + 0.1), eaveY + Math.sin(theta) * (archRiseInner + 0.1));
  }
  backWallShape.lineTo(innerHalfW + 0.1, 0);
  backWallShape.closePath();
  const backWallGeo = trackGeo(
    new THREE.ExtrudeGeometry(backWallShape, { depth: 0.5, bevelEnabled: false, curveSegments: arcSegs })
  );
  backWallGeo.translate(0, 0, -HANGAR_DEPTH_X);

  const floorGeo = trackGeo(new THREE.BoxGeometry(HANGAR_WIDTH_Z, HANGAR_FLOOR_TOP_Y, HANGAR_DEPTH_X));
  const lightBarGeo = trackGeo(new THREE.BoxGeometry(0.45, 0.14, 6.2));
  const bumperGeo = trackGeo(new THREE.BoxGeometry(0.55, 1.45, 0.55));
  const signGeo = trackGeo(new THREE.PlaneGeometry(4.4, 1.55));
  const rearBeamGeo = trackGeo(new THREE.BoxGeometry(HANGAR_WIDTH_Z - 1.2, 0.36, 0.32));
  const ribZOffsets = [0, -5.5, -11.0, -16.5, -HANGAR_DEPTH_X + 0.45];

  for (let hIdx = 0; hIdx < HANGAR_CENTER_X_LIST.length; hIdx++) {
    const hx = HANGAR_CENTER_X_LIST[hIdx];
    const label = `0${hIdx + 1}`;
    const hGrp = new THREE.Group();
    hGrp.name = `arched_hangar_${label}`;
    hGrp.position.set(hx, 0, HANGAR_FRONT_Z);

    const floor = new THREE.Mesh(floorGeo, hangarFloorMat);
    floor.position.set(0, HANGAR_FLOOR_TOP_Y * 0.5, -HANGAR_DEPTH_X * 0.5);
    hGrp.add(floor);

    hGrp.add(new THREE.Mesh(shellGeo, hangarOuterMat));
    for (let r = 0; r < ribZOffsets.length; r++) {
      const rib = new THREE.Mesh(ribGeo, hangarRibMat);
      rib.position.z = ribZOffsets[r];
      hGrp.add(rib);
    }
    hGrp.add(new THREE.Mesh(backWallGeo, hangarOuterMat));

    for (const by of [2.4, 4.8]) {
      const beam = new THREE.Mesh(rearBeamGeo, hangarRibMat);
      beam.position.set(0, by, -HANGAR_DEPTH_X + 0.6);
      hGrp.add(beam);
    }
    for (const side of [-1, 1]) {
      const bumper = new THREE.Mesh(bumperGeo, hazardYellowMat);
      bumper.position.set(side * (halfW - 0.32), 0.725, 0.1);
      hGrp.add(bumper);
    }
    for (const lx of [-7.0, 0, 7.0]) {
      for (const lz of [-6.0, -15.0]) {
        const bar = new THREE.Mesh(lightBarGeo, hangarLightMat);
        bar.position.set(lx, 7.8, lz);
        hGrp.add(bar);
      }
    }

    const sTex = trackTex(buildHangarBaySignTexture(`H-${label}`, maxAnisotropy));
    const sMat = trackMat(new THREE.MeshBasicMaterial({ map: sTex }));
    const sign = new THREE.Mesh(signGeo, sMat);
    sign.position.set(0, HANGAR_PEAK_HEIGHT_Y - 1.0, 0.25);
    hGrp.add(sign);

    group.add(hGrp);

    if (boxColliders && bulletBoxes) {
      const midZ = HANGAR_FRONT_Z - HANGAR_DEPTH_X * 0.5;
      registerBoxOBB(boxColliders, bulletBoxes, hx - (halfW - wallT * 0.5), eaveY * 0.5, midZ, wallT + 0.15, eaveY + 1.4, HANGAR_DEPTH_X, 0, true);
      registerBoxOBB(boxColliders, bulletBoxes, hx + (halfW - wallT * 0.5), eaveY * 0.5, midZ, wallT + 0.15, eaveY + 1.4, HANGAR_DEPTH_X, 0, true);
      registerBoxOBB(boxColliders, bulletBoxes, hx, HANGAR_PEAK_HEIGHT_Y * 0.5, HANGAR_FRONT_Z - HANGAR_DEPTH_X + 0.25, HANGAR_WIDTH_Z, HANGAR_PEAK_HEIGHT_Y, 0.6, 0, true);
    }
  }

  // =========================================================================
  // 5. CURVED DESERT DIRT ROAD ("طريق ترابي للمدينة") + GREEN ROUNDABOUT
  // =========================================================================
  {
    const segs = 36;
    const x0 = CAMP_PERIMETER_MAX_X - 1; // -76
    const x1 = ROUNDABOUT_CENTER.x - ROUNDABOUT_OUTER_RADIUS + 3.5;
    const halfW2 = CURVED_HIGHWAY_WIDTH * 0.5;
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const x = x0 + (x1 - x0) * t;
      const z = getCurvedDesertRoadZ(x);
      const xNext = x0 + (x1 - x0) * Math.min(1, t + 0.01);
      const zNext = getCurvedDesertRoadZ(xNext);
      const dx = xNext - x;
      const dz = zNext - z;
      const len = Math.hypot(dx, dz) || 1;
      const nx = -dz / len;
      const nz = dx / len;
      pos.push(x + nx * halfW2, 0.03, z + nz * halfW2);
      pos.push(x - nx * halfW2, 0.03, z - nz * halfW2);
      uv.push(t * 14, 0);
      uv.push(t * 14, 1);
      if (i < segs) {
        const b = i * 2;
        idx.push(b, b + 1, b + 2);
        idx.push(b + 1, b + 3, b + 2);
      }
    }
    const roadGeo = trackGeo(new THREE.BufferGeometry());
    roadGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    roadGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    roadGeo.setIndex(idx);
    roadGeo.computeVertexNormals();
    const roadMesh = new THREE.Mesh(roadGeo, dirtRoadMat);
    roadMesh.receiveShadow = false;
    group.add(roadMesh);

    const ringGeo = trackGeo(new THREE.RingGeometry(ROUNDABOUT_INNER_RADIUS, ROUNDABOUT_OUTER_RADIUS, 40));
    ringGeo.rotateX(-Math.PI * 0.5);
    const ringMesh = new THREE.Mesh(ringGeo, dirtRoadMat);
    ringMesh.position.set(ROUNDABOUT_CENTER.x, 0.03, ROUNDABOUT_CENTER.z);
    group.add(ringMesh);

    const islandGeo = trackGeo(new THREE.CylinderGeometry(ROUNDABOUT_INNER_RADIUS, ROUNDABOUT_INNER_RADIUS + 0.35, 0.32, 32));
    const islandMesh = new THREE.Mesh(islandGeo, islandGrassMat);
    islandMesh.position.set(ROUNDABOUT_CENTER.x, 0.16, ROUNDABOUT_CENTER.z);
    group.add(islandMesh);

    const curbGeo = trackGeo(new THREE.TorusGeometry(ROUNDABOUT_INNER_RADIUS + 0.12, 0.22, 6, 36));
    curbGeo.rotateX(Math.PI * 0.5);
    const curbMesh = new THREE.Mesh(curbGeo, makeConcreteMat(4, 1, -2));
    curbMesh.position.set(ROUNDABOUT_CENTER.x, 0.16, ROUNDABOUT_CENTER.z);
    group.add(curbMesh);

    // Smooth desert dirt connector from Roundabout straight into Grand City West Entrance
    const connStartX = ROUNDABOUT_CENTER.x + ROUNDABOUT_OUTER_RADIUS - 3.5;
    const connEndX = 152;
    const connSegs = 12;
    const cPos: number[] = [];
    const cUv: number[] = [];
    const cIdx: number[] = [];
    const cHalfW = 7.5;
    for (let i = 0; i <= connSegs; i++) {
      const t = i / connSegs;
      const x = connStartX + (connEndX - connStartX) * t;
      const s = t * t * (3 - 2 * t);
      const z = ROUNDABOUT_CENTER.z * (1 - s);
      const tNext = Math.min(1, t + 0.05);
      const zNext = ROUNDABOUT_CENTER.z * (1 - tNext * tNext * (3 - 2 * tNext));
      const dx = (connEndX - connStartX) * 0.05;
      const dz = zNext - z;
      const len = Math.hypot(dx, dz) || 1;
      const nx = -dz / len;
      const nz = dx / len;
      cPos.push(x + nx * cHalfW, 0.029, z + nz * cHalfW);
      cPos.push(x - nx * cHalfW, 0.029, z - nz * cHalfW);
      cUv.push(t * 4, 0);
      cUv.push(t * 4, 1);
      if (i < connSegs) {
        const b = i * 2;
        cIdx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
      }
    }
    const connGeo = trackGeo(new THREE.BufferGeometry());
    connGeo.setAttribute('position', new THREE.Float32BufferAttribute(cPos, 3));
    connGeo.setAttribute('uv', new THREE.Float32BufferAttribute(cUv, 2));
    connGeo.setIndex(cIdx);
    connGeo.computeVertexNormals();
    const connMesh = new THREE.Mesh(connGeo, dirtRoadMat);
    connMesh.receiveShadow = false;
    group.add(connMesh);
  }

  // =========================================================================
  // 6. RUNWAY EDGE LIGHTS (Instanced)
  // =========================================================================
  const markerPositions: Array<{ x: number; z: number; kind: 'white' | 'amber' | 'green' }> = [];
  for (let z = -RUNWAY_HALF_LENGTH + 8; z <= RUNWAY_HALF_LENGTH - 8; z += 26) {
    const kind: 'white' | 'amber' = Math.abs(z) >= RUNWAY_HALF_LENGTH * 0.72 ? 'amber' : 'white';
    markerPositions.push({ x: RUNWAY_CENTER_X - RUNWAY_HALF_WIDTH - RUNWAY_SHOULDER_WIDTH - 0.5, z, kind });
    const inConnector = TAXIWAY_CONNECTOR_Z.some((cz) => Math.abs(z - cz) <= 13);
    if (!inConnector) {
      markerPositions.push({ x: RUNWAY_CENTER_X + RUNWAY_HALF_WIDTH + RUNWAY_SHOULDER_WIDTH + 0.5, z, kind });
    }
  }
  for (const endZ of [-RUNWAY_HALF_LENGTH - 0.6, RUNWAY_HALF_LENGTH + 0.6]) {
    for (let ox = -12; ox <= 12; ox += 4) {
      markerPositions.push({ x: RUNWAY_CENTER_X + ox, z: endZ, kind: 'green' });
    }
  }

  const housingGeo = trackGeo(new THREE.CylinderGeometry(0.14, 0.19, 0.24, 7));
  const housingMat = trackMat(new THREE.MeshLambertMaterial({ color: 0x2b3138 }));
  const lensGeo = trackGeo(new THREE.SphereGeometry(0.12, 7, 6));
  const lensMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xffffff }));
  const housingInst = new THREE.InstancedMesh(housingGeo, housingMat, markerPositions.length);
  const lensInst = new THREE.InstancedMesh(lensGeo, lensMat, markerPositions.length);
  const colorWhite = new THREE.Color(0xeef4f8);
  const colorAmber = new THREE.Color(0xe3a42a);
  const colorGreen = new THREE.Color(0x2ec264);

  for (let i = 0; i < markerPositions.length; i++) {
    const mp = markerPositions[i];
    dummy.position.set(mp.x, 0.12, mp.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    housingInst.setMatrixAt(i, dummy.matrix);
    dummy.position.set(mp.x, 0.27, mp.z);
    dummy.updateMatrix();
    lensInst.setMatrixAt(i, dummy.matrix);
    lensInst.setColorAt(i, mp.kind === 'amber' ? colorAmber : mp.kind === 'green' ? colorGreen : colorWhite);
  }
  housingInst.instanceMatrix.needsUpdate = true;
  lensInst.instanceMatrix.needsUpdate = true;
  if (lensInst.instanceColor) lensInst.instanceColor.needsUpdate = true;
  housingInst.computeBoundingSphere();
  lensInst.computeBoundingSphere();
  group.add(housingInst, lensInst);

  return {
    group,
    updateLights: (_nightFactor: number) => {},
    dispose: () => {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      texs.forEach((t) => t.dispose());
    },
  };
}

export function createModernAirfield(
  maxAnisotropy: number,
  boxColliders?: BoxCollider2D[],
  bulletBoxes?: SolidBox3D[]
): ModernAirfieldHandle {
  return createCentralAirfield(maxAnisotropy, boxColliders, bulletBoxes);
}
