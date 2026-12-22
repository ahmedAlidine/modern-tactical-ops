import * as THREE from 'three';
import { BoxCollider2D, CircleCollider2D, SolidBox3D, registerBoxOBB } from './campAssets';
import { CITY_CENTER_X, ROUNDABOUT_CENTER, groundHeightAt, isInsideCentralAirfield, isInsideRebelCamp } from './terrain';
import { WalkableSurfaceRecord } from './spatialGrid';
import { applySquadSurfaceShader } from './worldTextures';
import {
  buildEnterableCivicBlueprint,
  buildResidentialHouseBlueprint,
  registerEnterableBlueprintInstance,
} from './grandCityBuildings';
import {
  GroundVegetationSpot,
  createHostedFoliageSystem,
  createLushGrassAndPlantsLayer,
} from './hostedFoliage';
import { FoliagePlacement, generateSquadFoliageLayout } from './squadFoliageLayout';
import type { CitySectorTarget, DestroyedCityBuild } from './destroyedCity';

/**
 * Exact tilt angle (~25.2 deg) matching the rotated urban grid of "المدينة الكبيرة"
 * in the master blueprint (image_cd0b472a_bf2294cb.jpg):
 * - West palm-lined avenue runs NNW → SSE (dX/dZ > 0)
 * - Cross avenues run WSW → ENE (dZ/dX < 0)
 */
export const GRAND_CITY_TILT_RAD = 0.44;
const COS_T = Math.cos(GRAND_CITY_TILT_RAD);
const SIN_T = Math.sin(GRAND_CITY_TILT_RAD);

/** Converts tilted city-grid local coords (ux, uz) to city-relative (lx, lz). */
export function cityGridToLocal(ux: number, uz: number): { x: number; z: number } {
  return {
    x: ux * COS_T + uz * SIN_T,
    z: -ux * SIN_T + uz * COS_T,
  };
}

/** Converts city-relative (lx, lz) into tilted city-grid local coords (ux, uz). */
export function localToCityGrid(lx: number, lz: number): { u: number; v: number } {
  return {
    u: lx * COS_T - lz * SIN_T,
    v: lx * SIN_T + lz * COS_T,
  };
}

function createSeededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function createCorrugatedTex(
  baseHex: string,
  darkHex: string,
  lightHex: string
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 128, 128);
  for (let x = 0; x < 128; x += 8) {
    ctx.fillStyle = lightHex;
    ctx.globalAlpha = 0.28;
    ctx.fillRect(x, 0, 2, 128);
    ctx.fillStyle = darkHex;
    ctx.globalAlpha = 0.34;
    ctx.fillRect(x + 4, 0, 3, 128);
  }
  ctx.globalAlpha = 1;
  const dust = ctx.createLinearGradient(0, 72, 0, 128);
  dust.addColorStop(0, 'rgba(182,154,114,0)');
  dust.addColorStop(1, 'rgba(182,154,114,0.34)');
  ctx.fillStyle = dust;
  ctx.fillRect(0, 72, 128, 56);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 1);
  return tex;
}

function createRibbonGeo(
  points: ReadonlyArray<[number, number]>,
  width: number,
  y: number,
  samplesPerSeg = 18
): THREE.BufferGeometry {
  const vecs = points.map(([x, z]) => new THREE.Vector3(x, 0, z));
  const curve = new THREE.CatmullRomCurve3(vecs, false, 'catmullrom', 0.35);
  const segs = Math.max(8, (points.length - 1) * samplesPerSeg);
  const sampled = curve.getPoints(segs);
  const hw = width * 0.5;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  let d = 0;
  for (let i = 0; i < sampled.length; i++) {
    const p = sampled[i];
    if (i > 0) d += p.distanceTo(sampled[i - 1]);
    const prev = sampled[Math.max(0, i - 1)];
    const next = sampled[Math.min(sampled.length - 1, i + 1)];
    const tx = next.x - prev.x;
    const tz = next.z - prev.z;
    const len = Math.hypot(tx, tz) || 1;
    const nx = -tz / len;
    const nz = tx / len;
    pos.push(p.x + nx * hw, y, p.z + nz * hw, p.x - nx * hw, y, p.z - nz * hw);
    uv.push(0, d / width, 1, d / width);
    if (i < sampled.length - 1) {
      const b = i * 2;
      idx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Exact replica of "المدينة الكبيرة" (Center) from the master blueprint
 * (public/assets/aistudio/image_cd0b472a_bf2294cb.jpg):
 * - Diagonal (~25.2°) urban street grid with sweeping radial highways (NW, NE, SE, SW)
 * - Palm-lined West Boulevard feeding cleanly off the Entry Roundabout (zero overlap!)
 * - Grand Central Spine highway straight East into the Rebel Camp Y-junction
 * - Large Central-North Public Park with X-shaped stone paths, fountain & palm rings
 * - Southern Green Park Plaza & neighborhood courtyard oases
 * - Dense instanced walled sandstone/ochre/plaster residential blocks
 * - Multi-story central commercial/civic buildings along the spine
 * - East industrial warehouses, silos & shipping containers facing the Rebel Camp
 */
export function buildGrandCity(): DestroyedCityBuild {
  const root = new THREE.Group();
  root.name = 'grand_city_master_replica';

  const ox = CITY_CENTER_X; // 500
  const cityGroup = new THREE.Group();
  cityGroup.position.set(ox, 0, 0);
  root.add(cityGroup);

  // Tilted local grid container for authentic diagonal urban layout
  const gridGroup = new THREE.Group();
  gridGroup.rotation.y = GRAND_CITY_TILT_RAD;
  cityGroup.add(gridGroup);

  const boxColliders: BoxCollider2D[] = [];
  const circleColliders: CircleCollider2D[] = [];
  const bulletBoxes: SolidBox3D[] = [];
  const cameraBoxes: SolidBox3D[] = [];
  const walkables: WalkableSurfaceRecord[] = [];
  const shootableTargets: THREE.Object3D[] = [];

  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const texs: THREE.Texture[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    mats.push(m);
    return m;
  };
  const trackTex = <T extends THREE.Texture>(t: T): T => {
    texs.push(t);
    return t;
  };

  const rand = createSeededRandom(20261224);

  // =========================================================================
  // 0. SHARED PBR MATERIALS (Warm Desert Sandstone, Asphalt, Parks, Steel)
  // =========================================================================
  const asphaltMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.9,
      metalness: 0.03,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -2,
    })
  );
  applySquadSurfaceShader(asphaltMat, 'asphalt', {
    tint: 0xc9ced6,
    freq: 0.145,
    cacheTag: 'gc2-asphalt',
  });

  const secondaryRoadMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.93,
      metalness: 0.02,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  applySquadSurfaceShader(secondaryRoadMat, 'asphalt', {
    tint: 0xd4cfc4,
    freq: 0.17,
    cacheTag: 'gc2-sec-road',
  });

  const dirtTrackMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.97,
      metalness: 0.0,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  applySquadSurfaceShader(dirtTrackMat, 'ground', {
    tint: 0xd2b890,
    freq: 0.125,
    macroStrength: 0.15,
    cacheTag: 'gc2-dirt-track',
  });

  const urbanGroundMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.95,
      metalness: 0.01,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  applySquadSurfaceShader(urbanGroundMat, 'ground', {
    tint: 0xded1b7,
    freq: 0.14,
    cacheTag: 'gc2-urban-ground',
  });

  const sidewalkMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.94,
      metalness: 0.02,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  applySquadSurfaceShader(sidewalkMat, 'wall', {
    tint: 0xd7cfbf,
    freq: 0.28,
    baseDustHeight: 0,
    cacheTag: 'gc2-sidewalk',
  });

  const wallSandMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, metalness: 0.02 })
  );
  applySquadSurfaceShader(wallSandMat, 'wall', {
    tint: 0xe3d1b3,
    freq: 0.24,
    baseDustHeight: 2.0,
    cacheTag: 'gc2-wall-sand',
  });

  const wallOchreMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, metalness: 0.02 })
  );
  applySquadSurfaceShader(wallOchreMat, 'wall', {
    tint: 0xd3b88e,
    freq: 0.25,
    baseDustHeight: 2.2,
    cacheTag: 'gc2-wall-ochre',
  });

  const wallPlasterMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0.03 })
  );
  applySquadSurfaceShader(wallPlasterMat, 'wall', {
    tint: 0xd2cab9,
    freq: 0.22,
    baseDustHeight: 1.8,
    cacheTag: 'gc2-wall-plaster',
  });

  const roofMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, metalness: 0.02 })
  );
  applySquadSurfaceShader(roofMat, 'wall', {
    tint: 0xc2b29a,
    freq: 0.26,
    baseDustHeight: 0,
    cacheTag: 'gc2-roof',
  });

  const wallLowMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.94, metalness: 0.02 })
  );
  applySquadSurfaceShader(wallLowMat, 'wall', {
    tint: 0xc8b99f,
    freq: 0.25,
    baseDustHeight: 1.4,
    cacheTag: 'gc2-wall-low',
  });

  const trimMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0.03 })
  );
  applySquadSurfaceShader(trimMat, 'wall', {
    tint: 0x9e907a,
    freq: 0.3,
    baseDustHeight: 0.8,
    cacheTag: 'gc2-trim',
  });

  const civicStoneMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, metalness: 0.05 })
  );
  applySquadSurfaceShader(civicStoneMat, 'wall', {
    tint: 0xebe4d6,
    freq: 0.2,
    baseDustHeight: 1.5,
    cacheTag: 'gc2-civic',
  });

  const grassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.96,
      metalness: 0.0,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  applySquadSurfaceShader(grassMat, 'ground', {
    tint: 0x5c8539,
    freq: 0.18,
    macroStrength: 0.18,
    cacheTag: 'gc2-lawn-dark',
  });
  const grassLightMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.95,
      metalness: 0.0,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  applySquadSurfaceShader(grassLightMat, 'ground', {
    tint: 0x7aa348,
    freq: 0.21,
    macroStrength: 0.16,
    cacheTag: 'gc2-lawn-light',
  });
  const parkPathMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xded1b7,
      roughness: 0.96,
      metalness: 0.0,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
  );
  const waterMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x4b9aa8, roughness: 0.18, metalness: 0.35 })
  );
  const stripeMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xe2dbc6,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -4,
    })
  );
  const darkOpeningMat = trackMat(new THREE.MeshBasicMaterial({ color: 0x22201d }));
  const domeMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xeee7d9, roughness: 0.72, metalness: 0.1 })
  );

  const blueSteelTex = createCorrugatedTex('#5F7588', '#3F4F5E', '#87A0B5');
  const rustSteelTex = createCorrugatedTex('#865643', '#5C3A2C', '#AB745E');
  const greySteelTex = createCorrugatedTex('#7A8084', '#555A5E', '#9EA4A8');
  if (blueSteelTex) trackTex(blueSteelTex);
  if (rustSteelTex) trackTex(rustSteelTex);
  if (greySteelTex) trackTex(greySteelTex);

  const whBlueMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: blueSteelTex ? 0xffffff : 0x5f7588,
      map: blueSteelTex ?? undefined,
      roughness: 0.62,
      metalness: 0.35,
    })
  );
  const whRustMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: rustSteelTex ? 0xffffff : 0x865643,
      map: rustSteelTex ?? undefined,
      roughness: 0.66,
      metalness: 0.3,
    })
  );
  const whGreyMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: greySteelTex ? 0xffffff : 0x7a8084,
      map: greySteelTex ?? undefined,
      roughness: 0.64,
      metalness: 0.32,
    })
  );
  const roofDarkMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x4b5c69, roughness: 0.56, metalness: 0.4 })
  );
  const roofRustMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x6c4334, roughness: 0.62, metalness: 0.32 })
  );
  const steelFrameMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x3b4046, roughness: 0.68, metalness: 0.55 })
  );
  const siloMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xd0d0cc, roughness: 0.52, metalness: 0.25 })
  );
  const awningMats = [0xb35d42, 0xc79c52, 0xd8cdb6, 0x4d6c80].map((c) =>
    trackMat(new THREE.MeshLambertMaterial({ color: c }))
  );
  const containerMats = [0x4c6244, 0x3d5c78, 0x8a4834, 0xa8926d, 0x6c7073].map((c) =>
    trackMat(new THREE.MeshStandardMaterial({ color: c, roughness: 0.72, metalness: 0.25 }))
  );

  // Foliage collectors (converted to world coords & rendered via hosted GLB InstancedMeshes)
  const palmSpots: Array<{ x: number; z: number; h: number; yaw: number; lean: number }> = [];
  const treeSpots: Array<{ x: number; z: number; h: number; r: number }> = [];
  const cityGrassSpots: GroundVegetationSpot[] = [];
  const cityBushSpots: GroundVegetationSpot[] = [];

  // Building footprint registries so NO palm, tree, bush, or grass ever overlaps a house/building
  const gridFootprints: Array<{ ux: number; uz: number; hx: number; hz: number }> = [];
  const worldFootprints: Array<{ lx: number; lz: number; hx: number; hz: number }> = [];

  const isClearOfBuildingsLocal = (lx: number, lz: number, pad: number): boolean => {
    for (let i = 0; i < worldFootprints.length; i++) {
      const f = worldFootprints[i];
      if (Math.abs(lx - f.lx) < f.hx + pad && Math.abs(lz - f.lz) < f.hz + pad) return false;
    }
    const g = localToCityGrid(lx, lz);
    for (let i = 0; i < gridFootprints.length; i++) {
      const f = gridFootprints[i];
      if (Math.abs(g.u - f.ux) < f.hx + pad && Math.abs(g.v - f.uz) < f.hz + pad) return false;
    }
    return true;
  };

  const addWorldPalm = (lx: number, lz: number, h: number, lean = 0.06) => {
    palmSpots.push({ x: lx, z: lz, h, yaw: rand() * Math.PI * 2, lean });
  };
  const addGridPalm = (ux: number, uz: number, h: number, lean = 0.06) => {
    const p = cityGridToLocal(ux, uz);
    addWorldPalm(p.x, p.z, h, lean);
  };
  const addGridTree = (ux: number, uz: number, h: number, r: number) => {
    const p = cityGridToLocal(ux, uz);
    treeSpots.push({ x: p.x, z: p.z, h, r });
  };
  const addGridGrass = (ux: number, uz: number, scale = 1.0) => {
    const p = cityGridToLocal(ux, uz);
    cityGrassSpots.push({
      x: ox + p.x,
      y: 0.02,
      z: p.z,
      scale,
      yaw: rand() * Math.PI * 2,
      tintIndex: Math.floor(rand() * 5),
    });
  };
  const addGridBush = (ux: number, uz: number, scale = 1.0) => {
    const p = cityGridToLocal(ux, uz);
    cityBushSpots.push({
      x: ox + p.x,
      y: 0.02,
      z: p.z,
      scale,
      yaw: rand() * Math.PI * 2,
      tintIndex: Math.floor(rand() * 4),
    });
  };

  // Helpers to add flat planes on cityGroup (world-aligned) or gridGroup (tilted)
  const addFlat = (
    parent: THREE.Group,
    x: number,
    z: number,
    w: number,
    d: number,
    y: number,
    mat: THREE.Material,
    rotY = 0
  ) => {
    const m = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(w, d)), mat);
    m.rotation.x = -Math.PI * 0.5;
    if (rotY !== 0) m.rotation.z = rotY;
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  };

  // Solid building placed in tilted city-grid coordinates (ux, uz) with exact world OBB collider
  const addGridBuilding = (
    ux: number,
    uz: number,
    w: number,
    d: number,
    h: number,
    mat: THREE.Material,
    opts?: { parapet?: boolean; windows?: boolean; awning?: boolean; metal?: boolean; localRot?: number }
  ) => {
    const localRot = opts?.localRot ?? 0;
    const g = new THREE.Group();
    g.position.set(ux, 0, uz);
    g.rotation.y = localRot;

    const body = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, h, d)), mat);
    body.position.y = h * 0.5;
    g.add(body);
    shootableTargets.push(body);

    if (opts?.parapet !== false) {
      const cap = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w + 0.12, 0.22, d + 0.12)), roofMat);
      cap.position.y = h + 0.06;
      g.add(cap);
      const pH = 0.62;
      const pT = 0.3;
      const pN = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, pH, pT)), mat);
      pN.position.set(0, h + pH * 0.5, -d * 0.5 + pT * 0.5);
      const pS = pN.clone();
      pS.position.z = d * 0.5 - pT * 0.5;
      const pW = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(pT, pH, d - pT * 2)), mat);
      pW.position.set(-w * 0.5 + pT * 0.5, h + pH * 0.5, 0);
      const pE = pW.clone();
      pE.position.x = w * 0.5 - pT * 0.5;
      g.add(pN, pS, pW, pE);
    }

    if (opts?.windows) {
      const floors = Math.max(1, Math.floor((h - 1.5) / 3.2));
      const cols = Math.max(1, Math.floor((w - 2.6) / 4.2));
      const winGeo = trackGeo(new THREE.BoxGeometry(1.4, 1.2, 0.14));
      for (let f = 0; f < floors; f++) {
        const wy = 2.0 + f * 3.1;
        if (wy + 0.8 > h) break;
        for (let c = 0; c < cols; c++) {
          const wx = -((cols - 1) * 3.8) * 0.5 + c * 3.8;
          const wf = new THREE.Mesh(winGeo, darkOpeningMat);
          wf.position.set(wx, wy, d * 0.5 + 0.02);
          const wb = wf.clone();
          wb.position.z = -d * 0.5 - 0.02;
          g.add(wf, wb);
        }
      }
    }

    if (opts?.awning) {
      const aw = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(w * 0.86, 0.18, 2.1)),
        awningMats[Math.floor(rand() * awningMats.length)]
      );
      aw.position.set(0, 3.0, d * 0.5 + 0.95);
      aw.rotation.x = 0.22;
      g.add(aw);
    }

    gridGroup.add(g);
    const lp = cityGridToLocal(ux, uz);
    registerBoxOBB(
      boxColliders,
      bulletBoxes,
      ox + lp.x,
      h * 0.5,
      lp.z,
      w,
      h,
      d,
      GRAND_CITY_TILT_RAD + localRot,
      Boolean(opts?.metal),
      true
    );
  };

  // Corrugated steel warehouse placed in city-relative world coordinates (lx, lz)
  const addWorldWarehouse = (
    lx: number,
    lz: number,
    w: number,
    d: number,
    h: number,
    rotY: number,
    wallMat: THREE.Material,
    roofMaterial: THREE.Material
  ) => {
    const g = new THREE.Group();
    g.position.set(lx, 0, lz);
    g.rotation.y = rotY;
    const body = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, h, d)), wallMat);
    body.position.y = h * 0.5;
    g.add(body);
    shootableTargets.push(body);

    const peak = h + Math.min(3.0, d * 0.12);
    const slope = Math.hypot(d * 0.5 + 0.6, peak - h);
    const ang = Math.atan2(peak - h, d * 0.5 + 0.6);
    const rGeo = trackGeo(new THREE.BoxGeometry(w + 1.0, 0.24, slope));
    const rN = new THREE.Mesh(rGeo, roofMaterial);
    rN.position.set(0, (h + peak) * 0.5, -d * 0.25);
    rN.rotation.x = -ang;
    const rS = new THREE.Mesh(rGeo, roofMaterial);
    rS.position.set(0, (h + peak) * 0.5, d * 0.25);
    rS.rotation.x = ang;
    g.add(rN, rS);

    const bayGeo = trackGeo(new THREE.BoxGeometry(5.2, Math.min(4.5, h - 0.8), 0.18));
    const bays = Math.max(1, Math.floor((w - 6) / 9));
    for (let i = 0; i < bays; i++) {
      const bx = -((bays - 1) * 8.5) * 0.5 + i * 8.5;
      const b = new THREE.Mesh(bayGeo, steelFrameMat);
      b.position.set(bx, Math.min(4.5, h - 0.8) * 0.5, d * 0.5 + 0.03);
      g.add(b);
    }

    cityGroup.add(g);
    const cosW = Math.abs(Math.cos(rotY));
    const sinW = Math.abs(Math.sin(rotY));
    worldFootprints.push({
      lx,
      lz,
      hx: (w * cosW + d * sinW) * 0.5,
      hz: (w * sinW + d * cosW) * 0.5,
    });
    registerBoxOBB(boxColliders, bulletBoxes, ox + lx, h * 0.5, lz, w, h, d, rotY, true, true);
  };

  // =========================================================================
  // 1. URBAN BASE & MASTER HIGHWAY NETWORK (Exact image_cd0b472a_bf2294cb.jpg)
  // =========================================================================
  // Subtle compacted gravel floor under the diagonal city core (kept safely east of the Roundabout!)
  const basePlate = addFlat(gridGroup, 0, -4, 590, 560, 0.012, urbanGroundMat);
  basePlate.name = 'grand_city_urban_pad';

  // Rotated Grid Avenues (narrowed close-quarters urban streets)
  const GRID_AV_U = [-285, -185, -88, 0, 96, 192, 285] as const;
  const GRID_AV_V = [-265, -172, -80, 14, 108, 200, 272] as const;

  const getAvUWidth = (au: number): number => (au === -285 ? 7.0 : au === 0 || au === 192 ? 5.8 : 4.2);
  const getAvVWidth = (av: number): number => (av === -80 || av === 14 ? 5.6 : 4.2);

  const isClearOfNarrowRoadsLocal = (lx: number, lz: number, pad: number): boolean => {
    if (Math.abs(lz) < 4.0 + pad) return false;
    if (Math.hypot(lx, lz) < 16.5 + pad) return false;
    const g = localToCityGrid(lx, lz);
    for (let i = 0; i < GRID_AV_U.length; i++) {
      const au = GRID_AV_U[i];
      if (Math.abs(g.u - au) < getAvUWidth(au) * 0.5 + pad) return false;
    }
    for (let i = 0; i < GRID_AV_V.length; i++) {
      const av = GRID_AV_V[i];
      if (Math.abs(g.v - av) < getAvVWidth(av) * 0.5 + pad) return false;
    }
    return true;
  };

  for (const au of GRID_AV_U) {
    const isWestBlvd = au === -285;
    const isMainNS = au === 0 || au === 192;
    const w = getAvUWidth(au);
    const len = isWestBlvd ? 640 : 560;
    addFlat(gridGroup, au, 0, w, len, 0.025, isWestBlvd || isMainNS ? asphaltMat : secondaryRoadMat);
    if (isWestBlvd || isMainNS) {
      addFlat(gridGroup, au, 0, 0.24, len - 12, 0.034, stripeMat);
    }
  }

  for (const av of GRID_AV_V) {
    const isSpine = av === -80 || av === 14;
    const w = getAvVWidth(av);
    addFlat(gridGroup, 0, av, 590, w, 0.026, isSpine ? asphaltMat : secondaryRoadMat);
    if (isSpine) {
      addFlat(gridGroup, 0, av, 570, 0.24, 0.035, stripeMat);
    }
  }

  // Hero Palm-Lined Rows flanking the West Bounding Boulevard (safely outside narrow 7.0m roadway)
  for (let pz = -260; pz <= 250; pz += 36) {
    if (Math.abs(pz - 14) < 28) continue;
    addGridPalm(-292, pz, 11.4 + rand() * 2.8, 0.05);
    addGridPalm(-278, pz, 11.0 + rand() * 2.8, 0.05);
  }

  // Grand Central East-West Spine Highway (narrowed to 7.2m, connects Entry Roundabout <-> Rebel Camp Y-Junction)
  addFlat(cityGroup, 26, 0, 816, 7.2, 0.028, asphaltMat);
  addFlat(cityGroup, 26, 0, 790, 0.2, 0.036, stripeMat);

  // Compact Central Tactical Plaza at B = world (500, 0) / local (0, 0)
  const plazaDisc = new THREE.Mesh(
    trackGeo(new THREE.CircleGeometry(16, 28)),
    asphaltMat
  );
  plazaDisc.rotation.x = -Math.PI * 0.5;
  plazaDisc.position.set(0, 0.03, 0);
  cityGroup.add(plazaDisc);
  const plazaRing = new THREE.Mesh(
    trackGeo(new THREE.RingGeometry(15.5, 18.5, 28)),
    sidewalkMat
  );
  plazaRing.rotation.x = -Math.PI * 0.5;
  plazaRing.position.set(0, 0.029, 0);
  cityGroup.add(plazaRing);

  // Iconic Diagonal Sweeping Outer Highways (narrowed to 6.8m)
  const outerHighways: ReadonlyArray<ReadonlyArray<[number, number]>> = [
    // NW Highway exiting top-left of city
    [[-285, -240], [-360, -340], [-450, -470]],
    // SE Highway exiting bottom-right of city
    [[145, 225], [220, 345], [295, 470]],
    // NE Highway sweeping toward north desert & Rebel Camp north flank
    [[110, -140], [260, -240], [420, -355], [560, -455]],
    // East connector sweeping gently across industrial edge straight into Rebel Camp road
    [[260, 0], [360, 0], [460, 0]],
  ];
  for (const pts of outerHighways) {
    cityGroup.add(new THREE.Mesh(trackGeo(createRibbonGeo(pts, 6.8, 0.027, 14)), asphaltMat));
    cityGroup.add(new THREE.Mesh(trackGeo(createRibbonGeo(pts, 0.2, 0.036, 14)), stripeMat));
  }

  // Sweeping Desert Dirt Loop Tracks (narrowed to 5.0m)
  const desertDirtLoops: ReadonlyArray<ReadonlyArray<[number, number]>> = [
    [[-348, 12], [-290, 125], [-265, 235], [-295, 370]],
    [[-160, 290], [40, 315], [265, 265], [405, 160], [500, 95]],
    [[375, -255], [435, -135], [480, -35]],
  ];
  for (const pts of desertDirtLoops) {
    cityGroup.add(new THREE.Mesh(trackGeo(createRibbonGeo(pts, 5.0, 0.023, 14)), dirtTrackMat));
  }

  // Smooth desert dirt tie-in from Entry Roundabout east rim to West Spine
  const entryTiePts: ReadonlyArray<[number, number]> = [
    [ROUNDABOUT_CENTER.x - ox + 16, ROUNDABOUT_CENTER.z],
    [-372, 6],
    [-335, 0],
  ];
  cityGroup.add(new THREE.Mesh(trackGeo(createRibbonGeo(entryTiePts, 8.5, 0.028, 10)), dirtTrackMat));

  // =========================================================================
  // 2. SIGNATURE GREEN PARKS (Matching the lush central & south parks in image!)
  // =========================================================================
  const buildOasisPark = (
    ux: number,
    uz: number,
    w: number,
    d: number,
    withFountain: boolean
  ) => {
    addFlat(gridGroup, ux, uz, w, d, 0.024, grassMat);
    addFlat(gridGroup, ux, uz, w - 6, d - 6, 0.026, grassLightMat);
    // Stone cross walking paths + diagonal X promenade
    addFlat(gridGroup, ux, uz, w - 2, 5.2, 0.032, parkPathMat);
    addFlat(gridGroup, ux, uz, 5.2, d - 2, 0.032, parkPathMat);
    const diagLen = Math.hypot(w, d) * 0.88;
    const diagAng = Math.atan2(d, w);
    addFlat(gridGroup, ux, uz, diagLen, 4.0, 0.033, parkPathMat, diagAng);
    addFlat(gridGroup, ux, uz, diagLen, 4.0, 0.033, parkPathMat, -diagAng);

    if (withFountain) {
      const pRing = new THREE.Mesh(trackGeo(new THREE.RingGeometry(8.5, 14, 28)), parkPathMat);
      pRing.rotation.x = -Math.PI * 0.5;
      pRing.position.set(ux, 0.036, uz);
      gridGroup.add(pRing);

      const fRim = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(6.8, 7.2, 0.8, 22)),
        civicStoneMat
      );
      fRim.position.set(ux, 0.4, uz);
      gridGroup.add(fRim);
      const fWater = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(5.9, 5.9, 0.24, 20)),
        waterMat
      );
      fWater.position.set(ux, 0.72, uz);
      gridGroup.add(fWater);

      const fw = cityGridToLocal(ux, uz);
      circleColliders.push({ cx: ox + fw.x, cz: fw.z, radius: 7.0 });
    }

    // Perimeter hosted palms, shade trees, lush grass tufts (ثيل) & small leafy shrubs inside the park
    const rings = 12;
    for (let i = 0; i < rings; i++) {
      const a = (i / rings) * Math.PI * 2;
      const px = ux + Math.cos(a) * (w * 0.37);
      const pz = uz + Math.sin(a) * (d * 0.37);
      addGridPalm(px, pz, 11.2 + rand() * 3.4, 0.065);
      addGridBush(px + Math.cos(a + 0.2) * 2.4, pz + Math.sin(a + 0.2) * 2.4, 0.9 + rand() * 0.45);
    }
    for (let i = 0; i < 14; i++) {
      const tx = ux + (rand() - 0.5) * (w - 14);
      const tz = uz + (rand() - 0.5) * (d - 14);
      if (withFountain && Math.hypot(tx - ux, tz - uz) < 13) continue;
      addGridTree(tx, tz, 7.6 + rand() * 3.0, 3.1 + rand() * 1.1);
    }
    for (let i = 0; i < 58; i++) {
      const gx = ux + (rand() - 0.5) * (w - 5);
      const gz = uz + (rand() - 0.5) * (d - 5);
      if (withFountain && Math.hypot(gx - ux, gz - uz) < 9.5) continue;
      addGridGrass(gx, gz, 0.85 + rand() * 0.7);
    }
    for (let i = 0; i < 14; i++) {
      const bx = ux + (rand() - 0.5) * (w - 8);
      const bz = uz + (rand() - 0.5) * (d - 8);
      if (withFountain && Math.hypot(bx - ux, bz - uz) < 11.5) continue;
      addGridBush(bx, bz, 0.72 + rand() * 0.65);
    }
  };

  // Large Central-North Main Park (iconic centerpiece in image_cd0b472a_bf2294cb.jpg!)
  buildOasisPark(-40, -126, 80, 74, true);
  // Southern Green Plaza Park
  buildOasisPark(48, 154, 78, 74, true);
  // East Courtyard Oasis Park
  buildOasisPark(144, -126, 72, 70, false);
  // SW Neighborhood Garden Park
  buildOasisPark(-136, 154, 74, 72, false);

  // =========================================================================
  // 3. CIVIC / GOVERNMENT LANDMARK & MARKET BLOCKS (along Central Spine)
  // =========================================================================
  // Iconic Enterable Domed Civic Building north of the Central Plaza (doors, real hollow windows, interior U-stairs to walkable roof!)
  const civicBp = buildEnterableCivicBlueprint(56, 30, 2, 4.0);
  trackGeo(civicBp.wallGeo);
  trackGeo(civicBp.slabGeo);
  trackGeo(civicBp.trimGeo);

  const civicGroup = new THREE.Group();
  civicGroup.position.set(48, 0, -126);
  const civicWalls = new THREE.Mesh(civicBp.wallGeo, civicStoneMat);
  const civicSlabs = new THREE.Mesh(civicBp.slabGeo, roofMat);
  const civicTrim = new THREE.Mesh(civicBp.trimGeo, trimMat);
  civicGroup.add(civicWalls, civicSlabs, civicTrim);
  shootableTargets.push(civicWalls);

  const domePos = new THREE.Group();
  domePos.position.set(0, civicBp.roofY, 0);
  const drum = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(8.5, 9.0, 2.8, 18)), civicStoneMat);
  drum.position.y = 1.4;
  const dome = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(8.2, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.5)),
    domeMat
  );
  dome.position.y = 2.6;
  domePos.add(drum, dome);
  civicGroup.add(domePos);
  gridGroup.add(civicGroup);

  const civicLp = cityGridToLocal(48, -126);
  gridFootprints.push({ ux: 48, uz: -126, hx: 28.0, hz: 15.0 });
  registerEnterableBlueprintInstance(
    civicBp,
    ox + civicLp.x,
    civicLp.z,
    GRAND_CITY_TILT_RAD,
    boxColliders,
    bulletBoxes,
    walkables
  );
  // Subtle green plaza lawn flanking the civic building
  addFlat(gridGroup, 48, -104, 52, 12, 0.024, grassMat);
  for (let i = 0; i < 24; i++) {
    addGridGrass(48 + (rand() - 0.5) * 48, -104 + (rand() - 0.5) * 10, 0.8 + rand() * 0.55);
  }
  for (let i = 0; i < 8; i++) {
    addGridBush(48 + (rand() - 0.5) * 44, -104 + (rand() - 0.5) * 8, 0.75 + rand() * 0.45);
  }

  // Twin animated ceremonial flags flanking the civic courtyard
  const flagRedMat = trackMat(new THREE.MeshLambertMaterial({ color: 0x9b312d, side: THREE.DoubleSide }));
  const flagGreenMat = trackMat(new THREE.MeshLambertMaterial({ color: 0x2e5b44, side: THREE.DoubleSide }));
  const flagMeshes: Array<{ geo: THREE.BufferGeometry; base: Float32Array; phase: number }> = [];
  for (const [fx, fm, ph] of [[36, flagRedMat, 0], [60, flagGreenMat, 1.5]] as const) {
    const pole = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.11, 0.16, 11.5, 8)), steelFrameMat);
    pole.position.set(fx, 5.75, -104);
    gridGroup.add(pole);
    const fGeo = trackGeo(new THREE.PlaneGeometry(3.6, 2.1, 6, 1));
    fGeo.translate(1.8, 0, 0);
    const fMesh = new THREE.Mesh(fGeo, fm);
    fMesh.position.set(fx, 10.4, -104);
    gridGroup.add(fMesh);
    flagMeshes.push({
      geo: fGeo,
      base: new Float32Array((fGeo.attributes.position as THREE.BufferAttribute).array),
      phase: ph,
    });
  }

  // =========================================================================
  // 4. ENTERABLE WALLED SANDSTONE URBAN HOUSES (Doors, Windows on ALL 4 walls,
  //    Interior Concrete U-Stairs to Walkable Roof, Hosted Realistic Wall Texture!)
  // =========================================================================
  const house1Bp = buildResidentialHouseBlueprint('gc_house_1f', 12.4, 10.8, 1, 3.6);
  const house2Bp = buildResidentialHouseBlueprint('gc_house_2f', 13.2, 11.4, 2, 3.6);
  trackGeo(house1Bp.wallGeo);
  trackGeo(house1Bp.slabGeo);
  trackGeo(house1Bp.trimGeo);
  trackGeo(house2Bp.wallGeo);
  trackGeo(house2Bp.slabGeo);
  trackGeo(house2Bp.trimGeo);

  interface HouseInstSpec {
    ux: number;
    uz: number;
    floors: 1 | 2;
    localRot: number;
    matIdx: number;
    withWallYard: boolean;
  }
  const houses: HouseInstSpec[] = [];

  const isReservedParkOrLandmark = (ux: number, uz: number): boolean => {
    // 4 main parks + civic building block
    if (Math.abs(ux - -40) < 46 && Math.abs(uz - -126) < 44) return true;
    if (Math.abs(ux - 48) < 46 && Math.abs(uz - -126) < 44) return true;
    if (Math.abs(ux - 48) < 46 && Math.abs(uz - 154) < 44) return true;
    if (Math.abs(ux - 144) < 44 && Math.abs(uz - -126) < 42) return true;
    if (Math.abs(ux - -136) < 44 && Math.abs(uz - 154) < 42) return true;
    return false;
  };

  const isClearOfWorldHighways = (ux: number, uz: number, pad = 12): boolean => {
    const lp = cityGridToLocal(ux, uz);
    const wx = ox + lp.x;
    const wz = lp.z;

    // Entry Roundabout + west gateway clearance (never block Regular Forces highway!)
    if (Math.hypot(wx - ROUNDABOUT_CENTER.x, wz - ROUNDABOUT_CENTER.z) < 42) return false;
    if (wx < 148) return false; // Clean apron east of the roundabout
    if (wx > 812) return false; // Clean industrial/east exit corridor

    // Grand Central E-W Spine Highway (narrowed to 7.2m) & compact Central Plaza B (r=16m)
    if (Math.abs(wz) < 6.0 + pad * 0.5) return false;
    if (Math.hypot(lp.x, lp.z) < 24) return false;

    // Capture Point A (118, 8) and C (836, 0) sightlines
    if (Math.hypot(wx - 118, wz - 8) < 28) return false;
    if (Math.hypot(wx - 836, wz) < 32) return false;

    // Keep within crisp city bounds
    if (Math.abs(wz) > 330) return false;
    return true;
  };

  // Populate each grid block between narrowed avenues with densely packed row-houses & tight alleys
  const uRanges: ReadonlyArray<[number, number]> = [
    [-280, -188.6],
    [-181.4, -91.6],
    [-84.4, -4.4],
    [4.4, 92.4],
    [99.6, 187.6],
    [196.4, 281.4],
  ];
  const vRanges: ReadonlyArray<[number, number]> = [
    [-261.4, -175.6],
    [-168.4, -84.3],
    [-75.7, 9.7],
    [18.3, 104.4],
    [111.6, 196.4],
    [203.6, 268.4],
  ];

  for (const [u0, u1] of uRanges) {
    for (const [v0, v1] of vRanges) {
      const bcu = (u0 + u1) * 0.5;
      const bcv = (v0 + v1) * 0.5;
      if (isReservedParkOrLandmark(bcu, bcv)) continue;

      const stepU = 13.8;
      const stepV = 13.8;
      const blockW = u1 - u0;
      const blockD = v1 - v0;
      const cols = Math.max(1, Math.min(6, Math.floor((blockW - 13.4) / stepU) + 1));
      const rows = Math.max(1, Math.min(5, Math.floor((blockD - 13.4) / stepV) + 1));
      const startU = bcu - ((cols - 1) * stepU) * 0.5;
      const startV = bcv - ((rows - 1) * stepV) * 0.5;

      for (let ci = 0; ci < cols; ci++) {
        for (let ri = 0; ri < rows; ri++) {
          const ux = startU + ci * stepU;
          const uz = startV + ri * stepV;
          const jx = ux + (rand() - 0.5) * 0.25;
          const jz = uz + (rand() - 0.5) * 0.25;
          if (!isClearOfWorldHighways(jx, jz, 5)) continue;
          const nearSpine = Math.abs(cityGridToLocal(jx, jz).z) < 95;
          const floors: 1 | 2 = nearSpine ? (rand() > 0.35 ? 2 : 1) : (rand() > 0.7 ? 2 : 1);
          // Orient front door outward toward nearest avenue/street
          const distN = Math.abs(jz - v0);
          const distS = Math.abs(v1 - jz);
          const distW = Math.abs(jx - u0);
          const distE = Math.abs(u1 - jx);
          const minEdge = Math.min(distN, distS, distW, distE);
          let localRot = 0; // +Z (South)
          if (minEdge === distN) localRot = Math.PI; // -Z (North)
          else if (minEdge === distE) localRot = Math.PI * 0.5; // +X (East)
          else if (minEdge === distW) localRot = -Math.PI * 0.5; // -X (West)

          const bpRef = floors === 2 ? house2Bp : house1Bp;
          const rot90 = Math.abs(Math.sin(localRot)) > 0.5;
          const hx = (rot90 ? bpRef.depth : bpRef.width) * 0.5;
          const hz = (rot90 ? bpRef.width : bpRef.depth) * 0.5;
          gridFootprints.push({ ux: jx, uz: jz, hx, hz });

          houses.push({
            ux: jx,
            uz: jz,
            floors,
            localRot,
            matIdx: Math.floor(rand() * 3),
            withWallYard: false,
          });
          // Sparse grass tufts & small shrubs kept light for mobile perf and clean tight alleys
          if (rand() > 0.78) {
            addGridGrass(jx + (rand() - 0.5) * 8, jz + (rand() > 0.5 ? hz + 0.6 : -hz - 0.6), 0.75 + rand() * 0.35);
          }
          if (rand() > 0.88) {
            addGridBush(jx + (rand() > 0.5 ? hx + 0.7 : -hx - 0.7), jz + (rand() - 0.5) * 4, 0.58 + rand() * 0.28);
          }
        }
      }
    }
  }

  // Batch enterable houses cleanly into InstancedMeshes per blueprint & hosted wall tint (tiny draw-call count!)
  const houseMats = [wallSandMat, wallOchreMat, wallPlasterMat];
  const dummy = new THREE.Object3D();

  for (const [floors, bp] of [
    [1, house1Bp],
    [2, house2Bp],
  ] as const) {
    const bpHouses = houses.filter((h) => h.floors === floors);
    if (bpHouses.length === 0) continue;

    // Shared slab & trim InstancedMeshes (all use hosted realistic concrete shader!)
    const slabInst = new THREE.InstancedMesh(bp.slabGeo, roofMat, bpHouses.length);
    const trimInst = new THREE.InstancedMesh(bp.trimGeo, trimMat, bpHouses.length);
    bpHouses.forEach((h, i) => {
      dummy.position.set(h.ux, 0, h.uz);
      dummy.rotation.set(0, h.localRot, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      slabInst.setMatrixAt(i, dummy.matrix);
      trimInst.setMatrixAt(i, dummy.matrix);

      const lp = cityGridToLocal(h.ux, h.uz);
      registerEnterableBlueprintInstance(
        bp,
        ox + lp.x,
        lp.z,
        GRAND_CITY_TILT_RAD + h.localRot,
        boxColliders,
        bulletBoxes,
        walkables
      );
    });
    slabInst.instanceMatrix.needsUpdate = true;
    trimInst.instanceMatrix.needsUpdate = true;
    slabInst.computeBoundingSphere();
    trimInst.computeBoundingSphere();
    slabInst.matrixAutoUpdate = false;
    trimInst.matrixAutoUpdate = false;
    slabInst.updateMatrix();
    trimInst.updateMatrix();
    gridGroup.add(slabInst, trimInst);
    shootableTargets.push(slabInst);

    // Wall meshes split into the 3 hosted realistic wall tint variations
    for (let mIdx = 0; mIdx < 3; mIdx++) {
      const subset = bpHouses.filter((h) => h.matIdx === mIdx);
      if (subset.length === 0) continue;
      const wallInst = new THREE.InstancedMesh(bp.wallGeo, houseMats[mIdx], subset.length);
      subset.forEach((h, i) => {
        dummy.position.set(h.ux, 0, h.uz);
        dummy.rotation.set(0, h.localRot, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        wallInst.setMatrixAt(i, dummy.matrix);
      });
      wallInst.instanceMatrix.needsUpdate = true;
      wallInst.computeBoundingSphere();
      wallInst.matrixAutoUpdate = false;
      wallInst.updateMatrix();
      gridGroup.add(wallInst);
      shootableTargets.push(wallInst);
    }
  }

  // Split low courtyard walls WITH wide 3.4m open gate directly facing the house front door!
  const yardHouses = houses.filter((h) => h.withWallYard);
  if (yardHouses.length > 0) {
    const unitBoxGeo = trackGeo(new THREE.BoxGeometry(1, 1, 1));
    const wallInst = new THREE.InstancedMesh(unitBoxGeo, wallLowMat, yardHouses.length * 2);
    let wi = 0;
    yardHouses.forEach((h) => {
      const bp = h.floors === 2 ? house2Bp : house1Bp;
      const frontDist = bp.depth * 0.5 + 1.8;
      const segW = 3.6;
      const cosR = Math.cos(h.localRot);
      const sinR = Math.sin(h.localRot);
      for (const side of [-1, 1]) {
        const lx = side * 3.5 + (side === 1 ? 0.6 : -0.2);
        const lz = frontDist;
        const ux = h.ux + lx * cosR + lz * sinR;
        const uz = h.uz - lx * sinR + lz * cosR;
        dummy.position.set(ux, 0.72, uz);
        dummy.rotation.set(0, h.localRot, 0);
        dummy.scale.set(segW, 1.44, 0.34);
        dummy.updateMatrix();
        wallInst.setMatrixAt(wi++, dummy.matrix);

        const wp = cityGridToLocal(ux, uz);
        registerBoxOBB(
          boxColliders,
          bulletBoxes,
          ox + wp.x,
          0.72,
          wp.z,
          segW,
          1.44,
          0.34,
          GRAND_CITY_TILT_RAD + h.localRot,
          false,
          true
        );
      }
    });
    wallInst.instanceMatrix.needsUpdate = true;
    wallInst.computeBoundingSphere();
    wallInst.matrixAutoUpdate = false;
    wallInst.updateMatrix();
    gridGroup.add(wallInst);
  }

  // =========================================================================
  // 5. EAST INDUSTRIAL & WAREHOUSES EDGE (Facing the Rebel Camp Corridor!)
  // =========================================================================
  addWorldWarehouse(338, -68, 42, 24, 8.2, 0.08, whBlueMat, roofDarkMat);
  addWorldWarehouse(342, -118, 30, 36, 7.8, -0.05, whRustMat, roofRustMat);
  addWorldWarehouse(336, 68, 40, 26, 8.4, -0.06, whGreyMat, roofDarkMat);
  addWorldWarehouse(344, 122, 34, 30, 7.8, 0.05, whBlueMat, roofDarkMat);

  // Two cylindrical industrial silos + iconic water tower on the NE flank
  for (const [sx, sz] of [[372, 102], [392, 102]] as const) {
    const silo = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(7.2, 7.2, 10.6, 16)), siloMat);
    silo.position.set(sx, 5.3, sz);
    cityGroup.add(silo);
    shootableTargets.push(silo);
    worldFootprints.push({ lx: sx, lz: sz, hx: 7.4, hz: 7.4 });
    circleColliders.push({ cx: ox + sx, cz: sz, radius: 7.4 });
  }
  const wtX = 290;
  const wtZ = -215;
  const wtTank = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(6.8, 5.8, 7.2, 16)), siloMat);
  wtTank.position.set(wtX, 19.5, wtZ);
  cityGroup.add(wtTank);
  const wtCap = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(7.0, 2.4, 16)), siloMat);
  wtCap.position.set(wtX, 24.3, wtZ);
  cityGroup.add(wtCap);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const leg = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.42, 0.55, 16.5, 6)), steelFrameMat);
    leg.position.set(wtX + Math.cos(a) * 4.4, 8.25, wtZ + Math.sin(a) * 4.4);
    cityGroup.add(leg);
  }
  worldFootprints.push({ lx: wtX, lz: wtZ, hx: 7.0, hz: 7.0 });
  circleColliders.push({ cx: ox + wtX, cz: wtZ, radius: 5.2 });

  // Shipping containers lining the east industrial yard
  const contGeo = trackGeo(new THREE.BoxGeometry(12.0, 2.7, 2.6));
  const contSpots: ReadonlyArray<[number, number, number, number]> = [
    [306, -54, 0, 0], [306, -49.5, 0, 1], [306, 52, 0.1, 2],
    [372, -52, Math.PI * 0.5, 3], [378, -52, Math.PI * 0.5, 4],
    [372, 48, Math.PI * 0.5, 0], [378, 48, Math.PI * 0.5, 1],
  ];
  contSpots.forEach(([cx, cz, ry, ci]) => {
    const m = new THREE.Mesh(contGeo, containerMats[ci % containerMats.length]);
    m.position.set(cx, 1.35, cz);
    m.rotation.y = ry;
    cityGroup.add(m);
    shootableTargets.push(m);
    const cosC = Math.abs(Math.cos(ry));
    const sinC = Math.abs(Math.sin(ry));
    worldFootprints.push({
      lx: cx,
      lz: cz,
      hx: (12.0 * cosC + 2.6 * sinC) * 0.5,
      hz: (12.0 * sinC + 2.6 * cosC) * 0.5,
    });
    registerBoxOBB(boxColliders, bulletBoxes, ox + cx, 1.35, cz, 12.0, 2.7, 2.6, ry, true, true);
  });

  // Scattered oasis palms framing the narrowed Central E-W Spine Highway & outer city border
  for (let wx = -290; wx <= 360; wx += 52) {
    if (Math.abs(wx) < 36) continue;
    addWorldPalm(wx, -10.5, 10.6 + rand() * 2.6, 0.04);
    addWorldPalm(wx + 26, 10.5, 10.4 + rand() * 2.6, 0.04);
  }
  for (let i = 0; i < 20; i++) {
    const ang = (i / 20) * Math.PI * 2;
    const rx = Math.cos(ang) * (310 + rand() * 55);
    const rz = Math.sin(ang) * (275 + rand() * 48);
    if (Math.abs(rz) < 28) continue;
    addWorldPalm(rx, rz, 10.2 + rand() * 3.5, 0.08);
  }

  // =========================================================================
  // 6. HOSTED GLB TREES, PALMS & LUSH RURAL GRASS / SMALL PLANTS (ZERO procedural cones/spheres!)
  //    Pulls palm_tree_realistic.glb, realistic_tree.glb, tree_low_poly_lowpoly.glb
  //    from GitHub hosting across the ENTIRE city + around BOTH military camps!
  // =========================================================================
  const outerLayout = generateSquadFoliageLayout();
  const combinedPalms: FoliagePlacement[] = [...outerLayout.palms];
  const combinedTree1: FoliagePlacement[] = [...outerLayout.tree1];
  const combinedTree2: FoliagePlacement[] = [...outerLayout.tree2];
  const combinedRealisticTrees: FoliagePlacement[] = [...outerLayout.realisticTrees];

  // Add all Grand City internal palms ONLY when clear of buildings and narrow asphalt roads
  for (const p of palmSpots) {
    if (!isClearOfBuildingsLocal(p.x, p.z, 3.8)) continue;
    if (!isClearOfNarrowRoadsLocal(p.x, p.z, 2.0)) continue;
    combinedPalms.push({
      species: 'palm',
      zone: 'city_edge',
      x: ox + p.x,
      y: groundHeightAt(ox + p.x, p.z),
      z: p.z,
      heightM: p.h,
      yaw: p.yaw,
      leanX: p.lean * 0.7,
      leanZ: p.lean * 0.45,
      trunkRadius: Math.max(0.28, p.h * 0.024),
      tintIndex: Math.floor(rand() * 4),
    });
  }

  // Add all Grand City internal trees ONLY when clear of buildings and narrow asphalt roads
  for (const t of treeSpots) {
    if (!isClearOfBuildingsLocal(t.x, t.z, 4.6)) continue;
    if (!isClearOfNarrowRoadsLocal(t.x, t.z, 2.4)) continue;
    const r = rand();
    const wx = ox + t.x;
    const wz = t.z;
    const species = r < 0.45 ? 'realisticTree' : r < 0.75 ? 'tree1' : 'tree2';
    const rec: FoliagePlacement = {
      species,
      zone: 'city_edge',
      x: wx,
      y: groundHeightAt(wx, wz),
      z: wz,
      heightM: t.h,
      yaw: rand() * Math.PI * 2,
      leanX: (rand() - 0.5) * 0.06,
      leanZ: (rand() - 0.5) * 0.06,
      trunkRadius: Math.max(0.32, t.h * 0.04),
      tintIndex: Math.floor(rand() * 4),
    };
    if (species === 'realisticTree') combinedRealisticTrees.push(rec);
    else if (species === 'tree1') combinedTree1.push(rec);
    else combinedTree2.push(rec);
  }

  const hostedFoliage = createHostedFoliageSystem({
    placements: [...combinedPalms, ...combinedTree1, ...combinedTree2, ...combinedRealisticTrees],
    palms: combinedPalms,
    tree1: combinedTree1,
    tree2: combinedTree2,
    realisticTrees: combinedRealisticTrees,
  });
  // hostedFoliage positions are in world coords, so attach directly to root (outside cityGroup's ox shift!)
  root.add(hostedFoliage.root);

  // Subtle green rural meadow turf strips surrounding BOTH camps & highway approaches
  const addWorldMeadow = (wx: number, wz: number, w: number, d: number, y = 0.015) => {
    const m = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(w, d)), grassMat);
    m.rotation.x = -Math.PI * 0.5;
    m.position.set(wx, y, wz);
    root.add(m);
  };
  // Lush grass belts framing Regular Army Base (-525..-75, -160..+160)
  addWorldMeadow(-300, -196, 490, 56, 0.014);
  addWorldMeadow(-300, 196, 490, 56, 0.014);
  addWorldMeadow(-558, 0, 52, 340, 0.014);
  // Lush grass belts framing Rebel Camp (East side)
  addWorldMeadow(1095, -182, 350, 56, 0.014);
  addWorldMeadow(1095, 182, 350, 56, 0.014);
  addWorldMeadow(1262, 0, 54, 340, 0.014);

  // Filter city grass tufts & bushes so zero foliage spawns inside any building footprint
  const allGrassSpots: GroundVegetationSpot[] = cityGrassSpots.filter((g) =>
    isClearOfBuildingsLocal(g.x - ox, g.z, 0.8)
  );
  const allBushSpots: GroundVegetationSpot[] = cityBushSpots.filter((b) =>
    isClearOfBuildingsLocal(b.x - ox, b.z, 1.5)
  );

  const pushOuterGroundVeg = (wx: number, wz: number, grassCount: number, bushCount: number, spread: number) => {
    if (isInsideCentralAirfield(wx, wz, 8) || isInsideRebelCamp(wx, wz, 10)) return;
    if (Math.abs(wz) < 12 && wx > -75 && wx < 940) return; // keep highway asphalt clear
    const gy = groundHeightAt(wx, wz);
    for (let i = 0; i < grassCount; i++) {
      const ang = rand() * Math.PI * 2;
      const dist = rand() * spread;
      const gx = wx + Math.cos(ang) * dist;
      const gz = wz + Math.sin(ang) * dist;
      if (isInsideCentralAirfield(gx, gz, 5) || isInsideRebelCamp(gx, gz, 6)) continue;
      if (!isClearOfBuildingsLocal(gx - ox, gz, 0.8)) continue;
      allGrassSpots.push({
        x: gx,
        y: groundHeightAt(gx, gz),
        z: gz,
        scale: 0.9 + rand() * 0.85,
        yaw: rand() * Math.PI * 2,
        tintIndex: Math.floor(rand() * 5),
      });
    }
    for (let i = 0; i < bushCount; i++) {
      const ang = rand() * Math.PI * 2;
      const dist = 1.6 + rand() * (spread * 0.8);
      const bx = wx + Math.cos(ang) * dist;
      const bz = wz + Math.sin(ang) * dist;
      if (isInsideCentralAirfield(bx, bz, 6) || isInsideRebelCamp(bx, bz, 7)) continue;
      if (!isClearOfBuildingsLocal(bx - ox, bz, 1.5)) continue;
      allBushSpots.push({
        x: bx,
        y: gy,
        z: bz,
        scale: 0.72 + rand() * 0.65,
        yaw: rand() * Math.PI * 2,
        tintIndex: Math.floor(rand() * 4),
      });
    }
  };

  // Clump grass & small plants naturally around outer hosted tree trunks (trimmed for smooth mobile framerate)
  for (let i = 0; i < outerLayout.placements.length; i++) {
    const p = outerLayout.placements[i];
    pushOuterGroundVeg(p.x, p.z, 2, i % 3 === 0 ? 1 : 0, 5.5);
  }
  for (let x = -540; x <= -80; x += 32) {
    pushOuterGroundVeg(x, -188 - rand() * 18, 3, 1, 14);
    pushOuterGroundVeg(x, 188 + rand() * 18, 3, 1, 14);
  }
  for (let x = 930; x <= 1250; x += 32) {
    pushOuterGroundVeg(x, -176 - rand() * 18, 3, 1, 14);
    pushOuterGroundVeg(x, 176 + rand() * 18, 3, 1, 14);
  }

  const grassLayer = createLushGrassAndPlantsLayer(allGrassSpots, allBushSpots);
  root.add(grassLayer.root);

  // Freeze static container matrices for lower mobile CPU traversal overhead
  gridGroup.matrixAutoUpdate = false;
  gridGroup.updateMatrix();
  cityGroup.matrixAutoUpdate = false;
  cityGroup.updateMatrix();

  const sectorTargets: CitySectorTarget[] = [
    { name: 'بوابة المدينة والدوار الغربي', x: 118, z: 8 },
    { name: 'الساحة المركزية - المدينة الكبيرة', x: ox, z: 0 },
    { name: 'الحديقة المركزية', x: ox - 88, z: -96 },
    { name: 'الحي الجنوبي والحديقة', x: ox + 108, z: 120 },
    { name: 'المنطقة الصناعية والمخازن', x: ox + 340, z: -68 },
    { name: 'الحي الشرقي - طريق المتمردين', x: 836, z: 0 },
  ];

  let lastFlagUpdate = -1;
  const update = (elapsed: number, windStrength: number) => {
    hostedFoliage.update(elapsed, windStrength);
    grassLayer.update(elapsed, windStrength);
    if (elapsed - lastFlagUpdate < 0.066) return;
    lastFlagUpdate = elapsed;
    for (const fl of flagMeshes) {
      const attr = fl.geo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < attr.count; i++) {
        const bx = fl.base[i * 3];
        const by = fl.base[i * 3 + 1];
        const w = Math.max(0, bx / 3.6);
        attr.setXYZ(
          i,
          bx,
          by + Math.cos(elapsed * 3.0 + fl.phase - bx) * 0.05 * w,
          Math.sin(elapsed * 4.5 + fl.phase - bx * 1.8) * 0.28 * w
        );
      }
      attr.needsUpdate = true;
    }
  };

  const dispose = () => {
    hostedFoliage.dispose();
    grassLayer.dispose();
    geos.forEach((g) => g.dispose());
    mats.forEach((m) => m.dispose());
    texs.forEach((t) => t.dispose());
  };

  return {
    root,
    boxColliders,
    circleColliders,
    bulletBoxes,
    cameraBoxes,
    walkables,
    shootableTargets,
    sectorTargets,
    update,
    dispose,
  };
}
