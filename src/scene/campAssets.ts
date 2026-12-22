import * as THREE from 'three';
import { ProceduralTextureSet } from './textures';
import { applySquadSurfaceShader } from './worldTextures';

export interface SolidBox3D {
  center: THREE.Vector3;
  invQuat: THREE.Quaternion;
  halfExtents: THREE.Vector3;
  radiusSq: number;
  isMetal: boolean;
}

export interface BoxCollider2D {
  cx: number;
  cz: number;
  halfW: number;
  halfD: number;
  rotY: number;
  minY?: number;
  topY?: number;
}

export interface CircleCollider2D {
  cx: number;
  cz: number;
  radius: number;
}

export interface CampAssetPalette {
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T;
  trackMat: <T extends THREE.Material>(m: T) => T;
  oliveMetal: THREE.MeshLambertMaterial;
  darkOliveMetal: THREE.MeshLambertMaterial;
  hangarSheet: THREE.MeshLambertMaterial;
  hangarRib: THREE.MeshLambertMaterial;
  concreteMat: THREE.MeshLambertMaterial;
  tentKhaki: THREE.MeshLambertMaterial;
  tentTrim: THREE.MeshLambertMaterial;
  hospitalCanvas: THREE.MeshLambertMaterial;
  redCrossMat: THREE.MeshLambertMaterial;
  woodTimber: THREE.MeshLambertMaterial;
  crateWood: THREE.MeshLambertMaterial;
  sandbagMat: THREE.MeshLambertMaterial;
  gunmetal: THREE.MeshLambertMaterial;
  rubberTire: THREE.MeshLambertMaterial;
  drumRed: THREE.MeshLambertMaterial;
  canopyGlass: THREE.MeshBasicMaterial;
  planeCamoA: THREE.MeshLambertMaterial;
  planeCamoB: THREE.MeshLambertMaterial;
  planeBelly: THREE.MeshLambertMaterial;
  whitePaint: THREE.MeshLambertMaterial;
  redPaint: THREE.MeshLambertMaterial;
  roundelMat: THREE.MeshLambertMaterial;
  darkInteriorMat: THREE.MeshLambertMaterial;
  ropeMat: THREE.MeshLambertMaterial;
  hospitalTrim: THREE.MeshLambertMaterial;
}

function createRoundelTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const c = size / 2;

  ctx.clearRect(0, 0, size, size);
  ctx.fillStyle = '#d4a62a';
  ctx.beginPath();
  ctx.arc(c, c, 60, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#1d3666';
  ctx.beginPath();
  ctx.arc(c, c, 50, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#f2efe4';
  ctx.beginPath();
  ctx.arc(c, c, 32, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#b62626';
  ctx.beginPath();
  ctx.arc(c, c, 15, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createCampAssetPalette(
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  trackMat: <T extends THREE.Material>(m: T) => T,
  trackTex: <T extends THREE.Texture>(t: T) => T,
  sceneTextures?: ProceduralTextureSet
): CampAssetPalette {
  const roundelTex = trackTex(createRoundelTexture());

  return {
    trackGeo,
    trackMat,
    oliveMetal: trackMat(
      new THREE.MeshLambertMaterial({
        color: 0x4b5320,
        map: sceneTextures?.armorAlbedo ?? null,
        bumpMap: sceneTextures?.armorBump ?? null,
        bumpScale: 0.014,
      })
    ),
    darkOliveMetal: trackMat(
      new THREE.MeshLambertMaterial({
        color: 0x3d441a,
        map: sceneTextures?.armorAlbedo ?? null,
        bumpMap: sceneTextures?.armorBump ?? null,
        bumpScale: 0.014,
      })
    ),
    hangarSheet: trackMat(
      new THREE.MeshLambertMaterial({
        map: sceneTextures?.steelAlbedo ?? null,
        bumpMap: sceneTextures?.steelBump ?? null,
        bumpScale: 0.02,
        color: 0x545652,
      })
    ),
    hangarRib: trackMat(
      new THREE.MeshLambertMaterial({
        color: 0x3d3f3b,
        bumpMap: sceneTextures?.steelBump ?? null,
        bumpScale: 0.014,
      })
    ),
    concreteMat: (() => {
      const mat = trackMat(
        new THREE.MeshLambertMaterial({
          map: sceneTextures?.concreteAlbedo ?? null,
          bumpMap: sceneTextures?.concreteBump ?? null,
          bumpScale: 0.024,
          color: 0x9e9990,
        })
      );
      applySquadSurfaceShader(mat, 'wall', {
        tint: 0x9e9990,
        freq: 0.26,
        baseDustHeight: 1.4,
        cacheTag: 'wall-tri-lam-v2',
      });
      return mat;
    })(),
    tentKhaki: trackMat(
      new THREE.MeshLambertMaterial({
        map: sceneTextures?.steelAlbedo ?? null,
        bumpMap: sceneTextures?.steelBump ?? null,
        bumpScale: 0.02,
        color: 0x9e8e72,
      })
    ),
    tentTrim: trackMat(
      new THREE.MeshLambertMaterial({
        map: sceneTextures?.steelAlbedo ?? null,
        bumpMap: sceneTextures?.steelBump ?? null,
        bumpScale: 0.014,
        color: 0x8c7d67,
      })
    ),
    hospitalCanvas: trackMat(
      new THREE.MeshLambertMaterial({
        map: sceneTextures?.steelAlbedo ?? null,
        bumpMap: sceneTextures?.steelBump ?? null,
        bumpScale: 0.014,
        color: 0xe2e7ec,
      })
    ),
    redCrossMat: trackMat(
      new THREE.MeshLambertMaterial({
        color: 0xd12c2c,
      })
    ),
    woodTimber: trackMat(
      new THREE.MeshLambertMaterial({
        color: 0x5c4938,
        bumpMap: sceneTextures?.steelBump ?? null,
        bumpScale: 0.012,
      })
    ),
    crateWood: trackMat(
      new THREE.MeshLambertMaterial({
        map: sceneTextures?.armorAlbedo ?? null,
        bumpMap: sceneTextures?.armorBump ?? null,
        bumpScale: 0.016,
        color: 0x5c4938,
      })
    ),
    sandbagMat: (() => {
      const mat = trackMat(
        new THREE.MeshLambertMaterial({
          map: sceneTextures?.concreteAlbedo ?? null,
          bumpMap: sceneTextures?.concreteBump ?? null,
          bumpScale: 0.02,
          color: 0xc2b088,
        })
      );
      applySquadSurfaceShader(mat, 'wall', {
        tint: 0xc2b088,
        freq: 0.26,
        baseDustHeight: 1.4,
        cacheTag: 'wall-tri-lam-sandbag-v2',
      });
      return mat;
    })(),
    gunmetal: trackMat(
      new THREE.MeshLambertMaterial({
        color: 0x4a4d4e,
        bumpMap: sceneTextures?.steelBump ?? null,
        bumpScale: 0.01,
      })
    ),
    rubberTire: trackMat(
      new THREE.MeshLambertMaterial({
        color: 0x2e2d2b,
        map: sceneTextures?.rubberAlbedo ?? null,
        bumpMap: sceneTextures?.rubberBump ?? null,
        bumpScale: 0.022,
      })
    ),
    drumRed: trackMat(
      new THREE.MeshLambertMaterial({
        color: 0x8c583a,
        bumpMap: sceneTextures?.armorBump ?? null,
        bumpScale: 0.014,
      })
    ),
    canopyGlass: trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x3b627d,
        transparent: true,
        opacity: 0.45,
      })
    ),
    planeCamoA: trackMat(
      new THREE.MeshLambertMaterial({
        color: 0x56606b,
      })
    ),
    planeCamoB: trackMat(
      new THREE.MeshLambertMaterial({
        color: 0x3f4750,
      })
    ),
    planeBelly: trackMat(
      new THREE.MeshLambertMaterial({
        color: 0x76808b,
      })
    ),
    whitePaint: trackMat(
      new THREE.MeshLambertMaterial({
        color: 0xecf0f4,
      })
    ),
    redPaint: trackMat(
      new THREE.MeshLambertMaterial({
        color: 0xd97706,
      })
    ),
    roundelMat: trackMat(
      new THREE.MeshLambertMaterial({
        map: roundelTex,
        transparent: true,
        alphaTest: 0.3,
      })
    ),
    darkInteriorMat: trackMat(
      new THREE.MeshLambertMaterial({
        color: 0x11151b,
        side: THREE.DoubleSide,
      })
    ),
    ropeMat: trackMat(
      new THREE.MeshLambertMaterial({
        color: 0x333c46,
      })
    ),
    hospitalTrim: trackMat(
      new THREE.MeshLambertMaterial({
        color: 0x8d97a2,
      })
    ),
  };
}

export function registerBoxOBB(
  outPlayerBoxes: BoxCollider2D[],
  outBulletBoxes: SolidBox3D[],
  cx: number,
  cy: number,
  cz: number,
  width: number,
  height: number,
  depth: number,
  rotY: number,
  isMetal: boolean,
  includePlayerCollider = true
) {
  if (includePlayerCollider) {
    outPlayerBoxes.push({
      cx,
      cz,
      halfW: width * 0.5,
      halfD: depth * 0.5,
      rotY,
      minY: cy - height * 0.5,
      topY: cy + height * 0.5,
    });
  }
  const q = new THREE.Quaternion().setFromAxisAngle(
    new THREE.Vector3(0, 1, 0),
    rotY
  );
  const halfExtents = new THREE.Vector3(
    width * 0.5,
    height * 0.5,
    depth * 0.5
  );
  outBulletBoxes.push({
    center: new THREE.Vector3(cx, cy, cz),
    invQuat: q.invert(),
    halfExtents,
    radiusSq: halfExtents.lengthSq() + 0.25,
    isMetal,
  });
}

function addCrossEmblem(
  parent: THREE.Group,
  p: CampAssetPalette,
  x: number,
  y: number,
  z: number,
  rotX: number,
  rotY: number,
  rotZ: number,
  size: number
) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.set(rotX, rotY, rotZ);

  const bg = new THREE.Mesh(
    p.trackGeo(new THREE.BoxGeometry(size * 1.25, size * 1.25, 0.03)),
    p.whitePaint
  );
  g.add(bg);

  const barA = new THREE.Mesh(
    p.trackGeo(new THREE.BoxGeometry(size * 0.86, size * 0.28, 0.045)),
    p.redCrossMat
  );
  const barB = new THREE.Mesh(
    p.trackGeo(new THREE.BoxGeometry(size * 0.28, size * 0.86, 0.045)),
    p.redCrossMat
  );
  g.add(barA, barB);
  parent.add(g);
}

function makeWheel(
  p: CampAssetPalette,
  radius: number,
  width: number
): THREE.Group {
  const g = new THREE.Group();
  const tire = new THREE.Mesh(
    p.trackGeo(new THREE.CylinderGeometry(radius, radius, width, 20)),
    p.rubberTire
  );
  tire.rotation.z = Math.PI / 2;
  tire.castShadow = false;
  tire.receiveShadow = false;

  const rim = new THREE.Mesh(
    p.trackGeo(
      new THREE.CylinderGeometry(radius * 0.54, radius * 0.54, width + 0.02, 16)
    ),
    p.darkOliveMetal
  );
  rim.rotation.z = Math.PI / 2;
  g.add(tire, rim);
  return g;
}

/**
 * 1. Corner Watchtower (4m x 4m base, 9m total height)
 */
export function buildWatchtower(p: CampAssetPalette): THREE.Group {
  const group = new THREE.Group();
  const postGeo = p.trackGeo(new THREE.CylinderGeometry(0.11, 0.14, 6.4, 8));
  const corners: Array<[number, number, number, number]> = [
    [-1.7, -1.7, -1.35, -1.35],
    [1.7, -1.7, 1.35, -1.35],
    [-1.7, 1.7, -1.35, 1.35],
    [1.7, 1.7, 1.35, 1.35],
  ];

  // Angled support timber posts + concrete footings
  const footGeo = p.trackGeo(new THREE.BoxGeometry(0.45, 0.28, 0.45));
  for (const [bx, bz, tx, tz] of corners) {
    const foot = new THREE.Mesh(footGeo, p.concreteMat);
    foot.position.set(bx, 0.14, bz);
    foot.castShadow = false;
    foot.receiveShadow = false;
    group.add(foot);

    const pBot = new THREE.Vector3(bx, 0.2, bz);
    const pTop = new THREE.Vector3(tx, 6.3, tz);
    const mid = pBot.clone().add(pTop).multiplyScalar(0.5);
    const post = new THREE.Mesh(postGeo, p.woodTimber);
    post.position.copy(mid);
    post.quaternion.setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      pTop.clone().sub(pBot).normalize()
    );
    post.castShadow = false;
    post.receiveShadow = false;
    group.add(post);
  }

  // Horizontal beams & X-bracing at 3.1m and 6.1m
  for (const levelY of [3.0, 6.1]) {
    const span = levelY < 4 ? 3.05 : 2.75;
    const beamGeo = p.trackGeo(new THREE.BoxGeometry(span, 0.16, 0.16));
    for (const s of [-1, 1]) {
      const bZ = new THREE.Mesh(beamGeo, p.woodTimber);
      bZ.position.set(0, levelY, s * span * 0.5);
      bZ.castShadow = false;
      group.add(bZ);

      const bX = new THREE.Mesh(beamGeo, p.woodTimber);
      bX.rotation.y = Math.PI / 2;
      bX.position.set(s * span * 0.5, levelY, 0);
      bX.castShadow = false;
      group.add(bX);
    }
  }

  // Diagonal cross braces (lower tier)
  const braceGeo = p.trackGeo(new THREE.BoxGeometry(0.09, 4.1, 0.09));
  for (const s of [-1, 1]) {
    const b1 = new THREE.Mesh(braceGeo, p.woodTimber);
    b1.position.set(0, 1.7, s * 1.52);
    b1.rotation.z = 0.65;
    group.add(b1);

    const b2 = new THREE.Mesh(braceGeo, p.woodTimber);
    b2.position.set(s * 1.52, 1.7, 0);
    b2.rotation.x = 0.65;
    group.add(b2);
  }

  // Access Ladder along +Z face
  const ladderRailGeo = p.trackGeo(new THREE.BoxGeometry(0.08, 6.3, 0.08));
  for (const sx of [-0.26, 0.26]) {
    const rail = new THREE.Mesh(ladderRailGeo, p.woodTimber);
    rail.position.set(sx, 3.15, 1.55);
    rail.rotation.x = -0.06;
    group.add(rail);
  }
  const rungGeo = p.trackGeo(new THREE.BoxGeometry(0.54, 0.06, 0.06));
  for (let ry = 0.45; ry <= 5.9; ry += 0.42) {
    const rung = new THREE.Mesh(rungGeo, p.woodTimber);
    rung.position.set(0, ry, 1.72 - ry * 0.06);
    group.add(rung);
  }

  // Observation Deck Floor (3.4m x 3.4m at y=6.2)
  const deck = new THREE.Mesh(
    p.trackGeo(new THREE.BoxGeometry(3.4, 0.22, 3.4)),
    p.woodTimber
  );
  deck.position.y = 6.25;
  deck.castShadow = false;
  deck.receiveShadow = false;
  group.add(deck);

  // Waist-high Cabin Parapet Walls (y=6.35 .. 7.45)
  const wallGeo = p.trackGeo(new THREE.BoxGeometry(3.25, 1.05, 0.14));
  for (const s of [-1, 1]) {
    const wZ = new THREE.Mesh(wallGeo, p.oliveMetal);
    wZ.position.set(0, 6.88, s * 1.56);
    wZ.castShadow = false;
    group.add(wZ);

    const wX = new THREE.Mesh(wallGeo, p.oliveMetal);
    wX.rotation.y = Math.PI / 2;
    wX.position.set(s * 1.56, 6.88, 0);
    wX.castShadow = false;
    group.add(wX);
  }

  // Upper Cabin Roof Posts + Pitched 9m Pyramid Roof
  const roofPostGeo = p.trackGeo(new THREE.BoxGeometry(0.14, 1.35, 0.14));
  for (const sx of [-1.52, 1.52]) {
    for (const sz of [-1.52, 1.52]) {
      const rp = new THREE.Mesh(roofPostGeo, p.woodTimber);
      rp.position.set(sx, 7.75, sz);
      rp.castShadow = false;
      group.add(rp);
    }
  }

  const roof = new THREE.Mesh(
    p.trackGeo(new THREE.BoxGeometry(3.7, 0.22, 3.7)),
    p.hangarRib
  );
  roof.position.y = 8.42;
  roof.castShadow = false;
  roof.receiveShadow = false;
  group.add(roof);

  // Modern Tactical Watchtower Roof Comms Antenna + Aviation Strobe
  const mast = new THREE.Mesh(
    p.trackGeo(new THREE.CylinderGeometry(0.035, 0.055, 1.45, 8)),
    p.gunmetal
  );
  mast.position.set(1.15, 9.22, -1.15);
  group.add(mast);

  const strobe = new THREE.Mesh(
    p.trackGeo(new THREE.SphereGeometry(0.08, 10, 10)),
    p.trackMat(new THREE.MeshBasicMaterial({ color: 0xf59e0b }))
  );
  strobe.position.set(1.15, 9.96, -1.15);
  group.add(strobe);

  // Tinted armored cab window strip around all 4 faces
  const glassBandGeo = p.trackGeo(new THREE.BoxGeometry(3.28, 0.42, 0.08));
  for (const s of [-1, 1]) {
    const gz = new THREE.Mesh(glassBandGeo, p.canopyGlass);
    gz.position.set(0, 7.62, s * 1.56);
    group.add(gz);
    const gx = new THREE.Mesh(glassBandGeo, p.canopyGlass);
    gx.rotation.y = Math.PI / 2;
    gx.position.set(s * 1.56, 7.62, 0);
    group.add(gx);
  }

  return group;
}

/**
 * 2. Main Gate Assembly (10m opening with guard booth, striped boom arm & sandbags)
 */
export function buildMainGateAssembly(p: CampAssetPalette): THREE.Group {
  const group = new THREE.Group();

  // Concrete piers flanking the 10m opening (x = ±5.4)
  const pierGeo = p.trackGeo(new THREE.BoxGeometry(0.85, 2.55, 0.85));
  for (const sx of [-5.4, 5.4]) {
    const pier = new THREE.Mesh(pierGeo, p.concreteMat);
    pier.position.set(sx, 1.275, 0);
    pier.castShadow = false;
    pier.receiveShadow = false;
    group.add(pier);
  }

  // Guard Booth on right side (x = +7.3, z = -0.8)
  const booth = new THREE.Mesh(
    p.trackGeo(new THREE.BoxGeometry(2.4, 2.5, 2.2)),
    p.oliveMetal
  );
  booth.position.set(7.4, 1.25, -0.9);
  booth.castShadow = false;
  booth.receiveShadow = false;
  group.add(booth);

  const boothWindow = new THREE.Mesh(
    p.trackGeo(new THREE.BoxGeometry(1.5, 0.72, 2.26)),
    p.canopyGlass
  );
  boothWindow.position.set(7.4, 1.72, -0.9);
  group.add(boothWindow);

  const boothRoof = new THREE.Mesh(
    p.trackGeo(new THREE.BoxGeometry(2.85, 0.2, 2.65)),
    p.hangarRib
  );
  boothRoof.position.set(7.4, 2.6, -0.9);
  boothRoof.rotation.x = 0.08;
  boothRoof.castShadow = false;
  group.add(boothRoof);

  // Red & White Striped Boom Barrier Arm hinged at right pier (raised 36 deg for unobstructed entry)
  const barrierPivot = new THREE.Group();
  barrierPivot.position.set(5.1, 1.15, 0.05);
  barrierPivot.rotation.z = 0.62;
  const stripeLen = 0.92;
  const stripeGeo = p.trackGeo(new THREE.BoxGeometry(stripeLen, 0.13, 0.11));
  for (let i = 0; i < 10; i++) {
    const seg = new THREE.Mesh(
      stripeGeo,
      i % 2 === 0 ? p.redPaint : p.whitePaint
    );
    seg.position.set(-stripeLen * (i + 0.5), 0, 0);
    seg.castShadow = false;
    barrierPivot.add(seg);
  }
  const counterweight = new THREE.Mesh(
    p.trackGeo(new THREE.BoxGeometry(0.95, 0.32, 0.28)),
    p.gunmetal
  );
  counterweight.position.set(0.5, 0, 0);
  barrierPivot.add(counterweight);
  group.add(barrierPivot);

  // Sandbag Checkpoints flanking gate
  const sandbagsLeft = buildSandbagWall(p, 4.2, 1.05);
  sandbagsLeft.position.set(-7.6, 0, 1.25);
  group.add(sandbagsLeft);

  const sandbagsRight = buildSandbagWall(p, 4.4, 1.05);
  sandbagsRight.position.set(7.6, 0, 1.25);
  group.add(sandbagsRight);

  return group;
}

/**
 * 3. Graded Dirt Runway Markings (130m x 18m)
 */
export function buildRunwayMarkings(p: CampAssetPalette): THREE.Group {
  const group = new THREE.Group();
  const markMat = p.trackMat(
    new THREE.MeshLambertMaterial({
      color: 0xe6dec8,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );

  // Center dashed line along 122m
  const dashGeo = p.trackGeo(new THREE.PlaneGeometry(0.7, 7.5));
  dashGeo.rotateX(-Math.PI / 2);
  for (let z = -54; z <= 54; z += 13.5) {
    const dash = new THREE.Mesh(dashGeo, markMat);
    dash.position.set(0, 0.03, z);
    dash.receiveShadow = false;
    group.add(dash);
  }

  // Threshold Piano Keys at both ends (z = ±62)
  const barGeo = p.trackGeo(new THREE.PlaneGeometry(0.9, 4.5));
  barGeo.rotateX(-Math.PI / 2);
  for (const endZ of [-61.5, 61.5]) {
    for (let x = -6.5; x <= 6.5; x += 2.6) {
      const bar = new THREE.Mesh(barGeo, markMat);
      bar.position.set(x, 0.03, endZ);
      bar.receiveShadow = false;
      group.add(bar);
    }
  }

  // Runway Edge Marker Cones (every 16m along left & right runway edges)
  const coneGeo = p.trackGeo(new THREE.ConeGeometry(0.28, 0.56, 8));
  for (let z = -64; z <= 64; z += 16) {
    for (const ex of [-9.3, 9.3]) {
      const cone = new THREE.Mesh(
        coneGeo,
        Math.abs(z) >= 60 ? p.redPaint : p.whitePaint
      );
      cone.position.set(ex, 0.28, z);
      cone.castShadow = false;
      group.add(cone);
    }
  }

  return group;
}

/**
 * 4. Arched Corrugated Metal Aircraft Hangar (20m deep x 14m wide, open -X front)
 */
export function buildAircraftHangar(p: CampAssetPalette): THREE.Group {
  const group = new THREE.Group();
  const depthX = 20;
  const widthZ = 14;
  const radius = widthZ * 0.5;

  // Concrete apron floor slab
  const slab = new THREE.Mesh(
    p.trackGeo(new THREE.BoxGeometry(depthX + 0.4, 0.1, widthZ + 0.4)),
    p.concreteMat
  );
  slab.position.set(0, 0.05, 0);
  slab.receiveShadow = false;
  group.add(slab);

  // Curved Quonset Arch Roof Shell (DoubleSide thick extruded hollow arc)
  const outerR = radius;
  const innerR = radius - 0.34;
  const archShape = new THREE.Shape();
  archShape.absarc(0, 0, outerR, 0, Math.PI, false);
  archShape.lineTo(-innerR, 0);
  archShape.absarc(0, 0, innerR, Math.PI, 0, true);
  archShape.closePath();

  const shellGeo = p.trackGeo(
    new THREE.ExtrudeGeometry(archShape, {
      depth: depthX,
      bevelEnabled: false,
      curveSegments: 24,
    })
  );
  // Extrude runs along +Z; rotate Y = +PI/2 so arch faces along X and width spans Z
  shellGeo.rotateY(Math.PI / 2);
  shellGeo.translate(-depthX * 0.5, 0.05, 0);

  const shell = new THREE.Mesh(shellGeo, p.hangarSheet);
  shell.castShadow = false;
  shell.receiveShadow = false;
  group.add(shell);

  // Exterior structural arch ribs
  const ribShape = new THREE.Shape();
  ribShape.absarc(0, 0, outerR + 0.14, 0, Math.PI, false);
  ribShape.lineTo(-outerR + 0.06, 0);
  ribShape.absarc(0, 0, outerR - 0.06, Math.PI, 0, true);
  ribShape.closePath();
  const ribGeo = p.trackGeo(
    new THREE.ExtrudeGeometry(ribShape, {
      depth: 0.32,
      bevelEnabled: false,
      curveSegments: 24,
    })
  );
  ribGeo.rotateY(Math.PI / 2);

  for (const rx of [-9.8, -5.0, 0.0, 5.0, 9.8]) {
    const rib = new THREE.Mesh(ribGeo, p.hangarRib);
    rib.position.set(rx - 0.16, 0.05, 0);
    rib.castShadow = false;
    group.add(rib);
  }

  // Closed Back Semi-Circular Wall (+X side at x = +9.8)
  const backShape = new THREE.Shape();
  backShape.absarc(0, 0, outerR - 0.1, 0, Math.PI, false);
  backShape.closePath();
  const backGeo = p.trackGeo(
    new THREE.ExtrudeGeometry(backShape, {
      depth: 0.35,
      bevelEnabled: false,
      curveSegments: 24,
    })
  );
  backGeo.rotateY(Math.PI / 2);
  const backWall = new THREE.Mesh(backGeo, p.hangarRib);
  backWall.position.set(depthX * 0.5 - 0.35, 0.05, 0);
  backWall.castShadow = false;
  backWall.receiveShadow = false;
  group.add(backWall);

  // Interior workbenches & crates tucked cleanly against the back wall
  const bench = new THREE.Mesh(
    p.trackGeo(new THREE.BoxGeometry(1.1, 0.95, 5.2)),
    p.crateWood
  );
  bench.position.set(8.8, 0.52, -2.5);
  bench.castShadow = false;
  bench.receiveShadow = false;
  group.add(bench);

  const innerDrum = new THREE.Mesh(
    p.trackGeo(new THREE.CylinderGeometry(0.32, 0.32, 0.92, 10)),
    p.drumRed
  );
  innerDrum.position.set(8.6, 0.51, 3.2);
  innerDrum.castShadow = false;
  group.add(innerDrum);

  // Modern Overhead Interior Cool-White LED Strip Fixtures inside Steel Hangar
  const ledStripMat = p.trackMat(
    new THREE.MeshBasicMaterial({ color: 0xe6f4ff })
  );
  const ledGeo = p.trackGeo(new THREE.BoxGeometry(16.0, 0.08, 0.24));
  const ledFrameGeo = p.trackGeo(new THREE.BoxGeometry(16.1, 0.12, 0.32));
  for (const lz of [-2.4, 2.4]) {
    const frame = new THREE.Mesh(ledFrameGeo, p.gunmetal);
    frame.position.set(0, 5.95, lz);
    const strip = new THREE.Mesh(ledGeo, ledStripMat);
    strip.position.set(0, 5.88, lz);
    group.add(frame, strip);
  }

  return group;
}


/**
 * 6. Modern Air-Defense Radar Dome & Phased-Array Tower (exact 5m diameter T-wall blast pad)
 */
export function buildFlakGunEmplacement(p: CampAssetPalette): THREE.Group {
  const group = new THREE.Group();

  // Concrete base pad
  const pad = new THREE.Mesh(
    p.trackGeo(new THREE.CylinderGeometry(2.5, 2.6, 0.18, 12)),
    p.concreteMat
  );
  pad.position.y = 0.09;
  pad.receiveShadow = false;
  group.add(pad);

  // Circular ring of angled precast concrete T-wall blast barriers (same 5m footprint)
  const wallSegGeo = p.trackGeo(new THREE.BoxGeometry(1.05, 1.08, 0.28));
  const wallFootGeo = p.trackGeo(new THREE.BoxGeometry(1.05, 0.22, 0.58));
  const ringR = 2.24;
  for (let i = 0; i < 12; i++) {
    const ang = (i / 12) * Math.PI * 2;
    if (Math.abs(Math.atan2(Math.sin(ang), Math.cos(ang))) < 0.35) continue;
    const wall = new THREE.Mesh(wallSegGeo, p.sandbagMat);
    wall.position.set(Math.cos(ang) * ringR, 0.62, Math.sin(ang) * ringR);
    wall.rotation.y = -ang + Math.PI / 2;
    wall.castShadow = false;
    wall.receiveShadow = false;
    group.add(wall);

    const foot = new THREE.Mesh(wallFootGeo, p.concreteMat);
    foot.position.set(Math.cos(ang) * ringR, 0.2, Math.sin(ang) * ringR);
    foot.rotation.y = -ang + Math.PI / 2;
    foot.receiveShadow = false;
    group.add(foot);
  }

  // Modern Radar Equipment Shelter Pedestal
  const baseCabinet = new THREE.Mesh(
    p.trackGeo(new THREE.BoxGeometry(1.75, 1.4, 1.55)),
    p.darkOliveMetal
  );
  baseCabinet.position.y = 0.88;
  baseCabinet.castShadow = false;
  baseCabinet.receiveShadow = false;
  group.add(baseCabinet);

  // Status LED strip on radar cabinet
  const statusStrip = new THREE.Mesh(
    p.trackGeo(new THREE.BoxGeometry(0.9, 0.08, 0.04)),
    p.trackMat(new THREE.MeshBasicMaterial({ color: 0x38bdf8 }))
  );
  statusStrip.position.set(0, 1.32, 0.785);
  group.add(statusStrip);

  // Steel Lattice Neck + Radome Sphere
  const neck = new THREE.Mesh(
    p.trackGeo(new THREE.CylinderGeometry(0.45, 0.62, 0.85, 8)),
    p.gunmetal
  );
  neck.position.y = 1.98;
  neck.castShadow = false;
  group.add(neck);

  // Geodesic Tactical Radome Shell
  const radome = new THREE.Mesh(
    p.trackGeo(new THREE.IcosahedronGeometry(1.18, 2)),
    p.whitePaint
  );
  radome.position.y = 3.22;
  radome.castShadow = false;
  radome.receiveShadow = false;
  group.add(radome);

  // Side Phased-Array Rotating Radar Dish Assembly
  const dishPivot = new THREE.Group();
  dishPivot.position.set(0, 4.55, 0);
  dishPivot.rotation.y = 0.5;
  const bar = new THREE.Mesh(
    p.trackGeo(new THREE.BoxGeometry(2.15, 0.42, 0.16)),
    p.oliveMetal
  );
  bar.castShadow = false;
  const stripe = new THREE.Mesh(
    p.trackGeo(new THREE.BoxGeometry(1.85, 0.12, 0.19)),
    p.redPaint
  );
  const mast = new THREE.Mesh(
    p.trackGeo(new THREE.CylinderGeometry(0.08, 0.12, 0.48, 8)),
    p.gunmetal
  );
  mast.position.y = -0.25;
  dishPivot.add(bar, stripe, mast);
  group.add(dishPivot);
  group.userData.radarDish = dishPivot;

  return group;
}

function buildDetailedCommandTentShell(
  p: CampAssetPalette,
  shellMat: THREE.Material,
  trimMat: THREE.Material,
  isCommandOps: boolean
): THREE.Group {
  const group = new THREE.Group();
  // Exact Specification Sheet Footprint: 10m Length (Z) x 6m Width (X)
  const w = 6.0;
  const d = 10.0;
  const h = 3.15;
  const halfW = w * 0.5;
  const halfD = d * 0.5;

  // Heavy concrete foundation plinth
  const plinth = new THREE.Mesh(
    p.trackGeo(new THREE.BoxGeometry(w + 0.35, 0.14, d + 0.35)),
    p.concreteMat
  );
  plinth.position.y = 0.07;
  plinth.receiveShadow = false;
  group.add(plinth);

  // Main Corrugated Steel Modular Command Shelter Body
  const body = new THREE.Mesh(
    p.trackGeo(new THREE.BoxGeometry(w, h, d)),
    shellMat
  );
  body.position.y = 0.14 + h * 0.5;
  body.castShadow = false;
  body.receiveShadow = false;
  group.add(body);

  // Vertical Container Corrugation Ribs along both 10m side walls
  const ribGeo = p.trackGeo(new THREE.BoxGeometry(0.1, h - 0.25, 0.18));
  for (let rz = -4.2; rz <= 4.21; rz += 0.84) {
    for (const sx of [-1, 1]) {
      const rib = new THREE.Mesh(ribGeo, trimMat);
      rib.position.set(sx * (halfW + 0.04), 0.14 + h * 0.5, rz);
      group.add(rib);
    }
  }

  // Steel Corner Castings & Roof Perimeter Fascia Frame
  const postGeo = p.trackGeo(new THREE.BoxGeometry(0.24, h + 0.12, 0.24));
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const post = new THREE.Mesh(postGeo, trimMat);
      post.position.set(sx * (halfW - 0.06), 0.14 + h * 0.5, sz * (halfD - 0.06));
      group.add(post);
    }
  }
  const roofCap = new THREE.Mesh(
    p.trackGeo(new THREE.BoxGeometry(w + 0.24, 0.18, d + 0.24)),
    trimMat
  );
  roofCap.position.y = 0.14 + h + 0.06;
  roofCap.castShadow = false;
  group.add(roofCap);

  // Reinforced Steel Double Blast Door (+Z front) + Overhang Canopy + Amber/LED Marker Light
  const doorFrame = new THREE.Mesh(
    p.trackGeo(new THREE.BoxGeometry(2.15, 2.38, 0.16)),
    trimMat
  );
  doorFrame.position.set(0, 1.32, halfD + 0.05);
  const doorPanel = new THREE.Mesh(
    p.trackGeo(new THREE.BoxGeometry(1.86, 2.22, 0.18)),
    p.gunmetal
  );
  doorPanel.position.set(0, 1.3, halfD + 0.07);
  const doorSeam = new THREE.Mesh(
    p.trackGeo(new THREE.BoxGeometry(0.05, 2.2, 0.2)),
    trimMat
  );
  doorSeam.position.set(0, 1.3, halfD + 0.08);
  const doorAwning = new THREE.Mesh(
    p.trackGeo(new THREE.BoxGeometry(2.55, 0.1, 0.9)),
    trimMat
  );
  doorAwning.position.set(0, 2.66, halfD + 0.42);
  doorAwning.castShadow = false;
  const doorLight = new THREE.Mesh(
    p.trackGeo(new THREE.BoxGeometry(0.65, 0.07, 0.12)),
    p.trackMat(new THREE.MeshBasicMaterial({ color: isCommandOps ? 0xf59e0b : 0x38bdf8 }))
  );
  doorLight.position.set(0, 2.58, halfD + 0.45);
  group.add(doorFrame, doorPanel, doorSeam, doorAwning, doorLight);

  // Armored Tinted Observation Windows along both 10m flanks
  const winFrameGeo = p.trackGeo(new THREE.BoxGeometry(0.14, 0.78, 1.75));
  const winGlassGeo = p.trackGeo(new THREE.BoxGeometry(0.16, 0.58, 1.56));
  for (const sx of [-1, 1]) {
    for (const wz of [-2.2, 2.2]) {
      const wf = new THREE.Mesh(winFrameGeo, trimMat);
      wf.position.set(sx * (halfW + 0.04), 1.95, wz);
      const wg = new THREE.Mesh(winGlassGeo, p.canopyGlass);
      wg.position.set(sx * (halfW + 0.05), 1.95, wz);
      group.add(wf, wg);
    }
  }

  // Rooftop HVAC AC Unit + Ducting + Comms Mast
  const acBox = new THREE.Mesh(
    p.trackGeo(new THREE.BoxGeometry(1.65, 0.68, 1.25)),
    p.concreteMat
  );
  acBox.position.set(-1.3, 0.14 + h + 0.49, -2.1);
  acBox.castShadow = false;
  const acFan = new THREE.Mesh(
    p.trackGeo(new THREE.CylinderGeometry(0.38, 0.38, 0.1, 12)),
    p.gunmetal
  );
  acFan.position.set(-1.3, 0.14 + h + 0.84, -2.1);
  group.add(acBox, acFan);

  if (isCommandOps) {
    // Tactical Command Satcom Dish & Dual Whip Antennas
    const dishBase = new THREE.Mesh(
      p.trackGeo(new THREE.CylinderGeometry(0.12, 0.18, 0.85, 8)),
      p.gunmetal
    );
    dishBase.position.set(1.5, 0.14 + h + 0.52, -1.6);
    const dish = new THREE.Mesh(
      p.trackGeo(new THREE.CylinderGeometry(0.85, 0.18, 0.25, 16)),
      p.whitePaint
    );
    dish.position.set(1.5, 0.14 + h + 1.0, -1.45);
    dish.rotation.x = 0.72;
    group.add(dishBase, dish);

    for (const ax of [1.8, 2.25]) {
      const ant = new THREE.Mesh(
        p.trackGeo(new THREE.CylinderGeometry(0.025, 0.04, 2.6, 6)),
        p.gunmetal
      );
      ant.position.set(ax, 0.14 + h + 1.35, 3.1);
      group.add(ant);
    }
  }

  return group;
}

/**
 * 7. Modern Tactical Command Ops Shelter (Exact 10m L x 6m W Footprint)
 */
export function buildCommandTent(p: CampAssetPalette): THREE.Group {
  return buildDetailedCommandTentShell(p, p.tentKhaki, p.tentTrim, true);
}

/**
 * 8. Modern Corrugated Steel Barracks / Shipping Container (Exact 6m L x 4m W Footprint)
 */
export function buildSoldierTent(p: CampAssetPalette): THREE.Group {
  const group = new THREE.Group();
  const w = 4.0;
  const d = 6.0;
  const h = 2.85;
  const halfW = w * 0.5;
  const halfD = d * 0.5;

  const plinth = new THREE.Mesh(
    p.trackGeo(new THREE.BoxGeometry(w + 0.28, 0.1, d + 0.28)),
    p.concreteMat
  );
  plinth.position.y = 0.05;
  plinth.receiveShadow = false;
  group.add(plinth);

  const body = new THREE.Mesh(
    p.trackGeo(new THREE.BoxGeometry(w, h, d)),
    p.tentKhaki
  );
  body.position.y = 0.1 + h * 0.5;
  body.castShadow = false;
  body.receiveShadow = false;
  group.add(body);

  // Corrugation steel ribs along both 6m sides
  const ribGeo = p.trackGeo(new THREE.BoxGeometry(0.09, h - 0.22, 0.16));
  for (let rz = -2.4; rz <= 2.41; rz += 0.8) {
    for (const sx of [-1, 1]) {
      const rib = new THREE.Mesh(ribGeo, p.tentTrim);
      rib.position.set(sx * (halfW + 0.03), 0.1 + h * 0.5, rz);
      group.add(rib);
    }
  }

  // Heavy Corner Frame Castings + Roof Trim
  const postGeo = p.trackGeo(new THREE.BoxGeometry(0.22, h + 0.08, 0.22));
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const post = new THREE.Mesh(postGeo, p.tentTrim);
      post.position.set(sx * (halfW - 0.06), 0.1 + h * 0.5, sz * (halfD - 0.06));
      group.add(post);
    }
  }
  const roof = new THREE.Mesh(
    p.trackGeo(new THREE.BoxGeometry(w + 0.16, 0.14, d + 0.16)),
    p.tentTrim
  );
  roof.position.y = 0.1 + h + 0.05;
  roof.castShadow = false;
  group.add(roof);

  // Front Steel Door (+Z) & Tinted Viewport
  const door = new THREE.Mesh(
    p.trackGeo(new THREE.BoxGeometry(1.18, 2.08, 0.12)),
    p.gunmetal
  );
  door.position.set(0, 1.14, halfD + 0.03);
  const windowStrip = new THREE.Mesh(
    p.trackGeo(new THREE.BoxGeometry(0.14, 0.54, 1.35)),
    p.canopyGlass
  );
  windowStrip.position.set(halfW + 0.04, 1.85, 0);
  const windowStripL = windowStrip.clone();
  windowStripL.position.x = -halfW - 0.04;
  group.add(door, windowStrip, windowStripL);

  // Small rooftop AC box
  const ac = new THREE.Mesh(
    p.trackGeo(new THREE.BoxGeometry(1.05, 0.48, 0.85)),
    p.concreteMat
  );
  ac.position.set(0, 0.1 + h + 0.36, -1.6);
  ac.castShadow = false;
  group.add(ac);

  return group;
}

/**
 * 9. Modern Modular Field Hospital Container (Exact 10m L x 6m W Footprint + Red Cross Emblems)
 */
export function buildHospitalTent(p: CampAssetPalette): THREE.Group {
  const group = buildDetailedCommandTentShell(
    p,
    p.hospitalCanvas,
    p.hospitalTrim,
    false
  );

  // Red Cross Emblems on flat roof & walls
  addCrossEmblem(group, p, 0, 3.42, 0.4, -Math.PI / 2, 0, 0, 2.0);
  addCrossEmblem(group, p, -3.05, 1.75, 0, 0, -Math.PI / 2, 0, 1.25);
  addCrossEmblem(group, p, 3.05, 1.75, 0, 0, Math.PI / 2, 0, 1.25);
  addCrossEmblem(group, p, 0, 1.85, -5.06, 0, Math.PI, 0, 1.3);
  addCrossEmblem(group, p, 1.85, 2.15, 5.06, 0, 0, 0, 0.92);

  return group;
}

/**
 * 10. Military Tank (6.6m long x 3.4m wide)
 */
export function buildMilitaryTank(p: CampAssetPalette): THREE.Group {
  const group = new THREE.Group();

  // Tracks & Armored Sponsons
  const trackGeo = p.trackGeo(new THREE.BoxGeometry(0.75, 0.95, 5.9));
  for (const sx of [-1.28, 1.28]) {
    const track = new THREE.Mesh(trackGeo, p.rubberTire);
    track.position.set(sx, 0.48, 0);
    track.castShadow = false;
    track.receiveShadow = false;
    group.add(track);

    const skirt = new THREE.Mesh(
      p.trackGeo(new THREE.BoxGeometry(0.84, 0.42, 6.0)),
      p.darkOliveMetal
    );
    skirt.position.set(sx, 0.85, 0);
    skirt.castShadow = false;
    group.add(skirt);
  }

  // Main Hull + Sloped Front Glacis
  const hull = new THREE.Mesh(
    p.trackGeo(new THREE.BoxGeometry(2.2, 0.88, 5.4)),
    p.oliveMetal
  );
  hull.position.set(0, 0.92, -0.15);
  hull.castShadow = false;
  hull.receiveShadow = false;
  group.add(hull);

  const glacis = new THREE.Mesh(
    p.trackGeo(new THREE.BoxGeometry(2.15, 0.58, 1.35)),
    p.oliveMetal
  );
  glacis.position.set(0, 0.84, 2.55);
  glacis.rotation.x = 0.48;
  glacis.castShadow = false;
  group.add(glacis);

  // Rotating Turret + Cannon Barrel (+Z)
  const turret = new THREE.Mesh(
    p.trackGeo(new THREE.CylinderGeometry(0.95, 1.28, 0.78, 8)),
    p.oliveMetal
  );
  turret.position.set(0, 1.72, 0.15);
  turret.castShadow = false;
  turret.receiveShadow = false;
  group.add(turret);

  const cupola = new THREE.Mesh(
    p.trackGeo(new THREE.CylinderGeometry(0.36, 0.4, 0.25, 8)),
    p.darkOliveMetal
  );
  cupola.position.set(-0.32, 2.18, -0.1);
  group.add(cupola);

  const barrel = new THREE.Mesh(
    p.trackGeo(new THREE.CylinderGeometry(0.085, 0.115, 3.3, 10)),
    p.gunmetal
  );
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 1.72, 2.65);
  barrel.castShadow = false;
  group.add(barrel);

  const muzzleBrake = new THREE.Mesh(
    p.trackGeo(new THREE.CylinderGeometry(0.14, 0.14, 0.28, 10)),
    p.gunmetal
  );
  muzzleBrake.rotation.x = Math.PI / 2;
  muzzleBrake.position.set(0, 1.72, 4.28);
  group.add(muzzleBrake);

  return group;
}

/**
 * 11. Military Willys Jeep (3.7m x 1.8m)
 */
export function buildWillysJeep(p: CampAssetPalette): THREE.Group {
  const group = new THREE.Group();

  // Chassis & Lower Tub
  const tub = new THREE.Mesh(
    p.trackGeo(new THREE.BoxGeometry(1.62, 0.62, 3.45)),
    p.oliveMetal
  );
  tub.position.set(0, 0.66, 0);
  tub.castShadow = false;
  tub.receiveShadow = false;
  group.add(tub);

  // Hood (+Z front)
  const hood = new THREE.Mesh(
    p.trackGeo(new THREE.BoxGeometry(1.36, 0.44, 1.28)),
    p.oliveMetal
  );
  hood.position.set(0, 1.04, 1.05);
  hood.castShadow = false;
  group.add(hood);

  // Windshield Frame
  const frame = new THREE.Mesh(
    p.trackGeo(new THREE.BoxGeometry(1.48, 0.62, 0.08)),
    p.darkOliveMetal
  );
  frame.position.set(0, 1.5, 0.36);
  frame.rotation.x = -0.22;
  frame.castShadow = false;
  group.add(frame);

  const glass = new THREE.Mesh(
    p.trackGeo(new THREE.BoxGeometry(1.3, 0.44, 0.1)),
    p.canopyGlass
  );
  glass.position.set(0, 1.52, 0.36);
  glass.rotation.x = -0.22;
  group.add(glass);

  // Roll Cage / Seats
  const seatGeo = p.trackGeo(new THREE.BoxGeometry(0.52, 0.56, 0.48));
  for (const sx of [-0.38, 0.38]) {
    const seat = new THREE.Mesh(seatGeo, p.tentTrim);
    seat.position.set(sx, 1.12, -0.25);
    group.add(seat);
  }

  // Headlights
  const lampGeo = p.trackGeo(new THREE.CylinderGeometry(0.1, 0.1, 0.08, 10));
  lampGeo.rotateX(Math.PI / 2);
  for (const sx of [-0.46, 0.46]) {
    const lamp = new THREE.Mesh(lampGeo, p.whitePaint);
    lamp.position.set(sx, 0.96, 1.72);
    group.add(lamp);
  }

  // 4 Off-road Wheels + Rear Spare Tire
  for (const sx of [-0.84, 0.84]) {
    for (const sz of [-1.15, 1.18]) {
      const w = makeWheel(p, 0.38, 0.24);
      w.position.set(sx, 0.38, sz);
      group.add(w);
    }
  }
  const spare = makeWheel(p, 0.36, 0.22);
  spare.rotation.y = Math.PI / 2;
  spare.position.set(0, 0.84, -1.84);
  group.add(spare);

  return group;
}

function buildMilitaryTruckCab(p: CampAssetPalette): THREE.Group {
  const cab = new THREE.Group();

  const frame = new THREE.Mesh(
    p.trackGeo(new THREE.BoxGeometry(2.1, 0.32, 6.9)),
    p.gunmetal
  );
  frame.position.set(0, 0.62, 0);
  frame.castShadow = false;
  cab.add(frame);

  const hood = new THREE.Mesh(
    p.trackGeo(new THREE.BoxGeometry(1.95, 0.92, 1.45)),
    p.oliveMetal
  );
  hood.position.set(0, 1.24, 2.65);
  hood.castShadow = false;
  cab.add(hood);

  const cabin = new THREE.Mesh(
    p.trackGeo(new THREE.BoxGeometry(2.15, 1.48, 1.42)),
    p.oliveMetal
  );
  cabin.position.set(0, 1.54, 1.25);
  cabin.castShadow = false;
  cabin.receiveShadow = false;
  cab.add(cabin);

  const windshield = new THREE.Mesh(
    p.trackGeo(new THREE.BoxGeometry(1.88, 0.56, 0.08)),
    p.canopyGlass
  );
  windshield.position.set(0, 1.88, 1.97);
  cab.add(windshield);

  // 6 Heavy Military Wheels (front axle + twin rear axles)
  for (const sx of [-1.08, 1.08]) {
    for (const sz of [2.5, -0.75, -2.15]) {
      const w = makeWheel(p, 0.52, 0.32);
      w.position.set(sx, 0.52, sz);
      cab.add(w);
    }
  }

  return cab;
}

/**
 * 12. Fuel Tanker Truck (7.4m x 2.5m)
 */
export function buildFuelTankerTruck(p: CampAssetPalette): THREE.Group {
  const group = buildMilitaryTruckCab(p);

  const tank = new THREE.Mesh(
    p.trackGeo(new THREE.CylinderGeometry(0.95, 0.95, 4.35, 14)),
    p.darkOliveMetal
  );
  tank.rotation.x = Math.PI / 2;
  tank.position.set(0, 1.72, -1.35);
  tank.castShadow = false;
  tank.receiveShadow = false;
  group.add(tank);

  // Top filler hatches
  const hatchGeo = p.trackGeo(new THREE.CylinderGeometry(0.24, 0.24, 0.14, 10));
  for (const sz of [-0.35, -1.35, -2.35]) {
    const hatch = new THREE.Mesh(hatchGeo, p.gunmetal);
    hatch.position.set(0, 2.7, sz);
    group.add(hatch);
  }

  return group;
}

/**
 * 13. Covered Cargo & Troop Transport Truck (7.2m x 2.5m)
 */
export function buildTroopCargoTruck(p: CampAssetPalette): THREE.Group {
  const group = buildMilitaryTruckCab(p);

  const bed = new THREE.Mesh(
    p.trackGeo(new THREE.BoxGeometry(2.28, 0.65, 4.25)),
    p.oliveMetal
  );
  bed.position.set(0, 1.12, -1.35);
  bed.castShadow = false;
  bed.receiveShadow = false;
  group.add(bed);

  const canopyGeo = p.trackGeo(
    new THREE.CylinderGeometry(1.12, 1.14, 4.22, 10, 1, false, 0, Math.PI)
  );
  canopyGeo.rotateZ(Math.PI / 2);
  canopyGeo.rotateY(Math.PI / 2);
  const canopy = new THREE.Mesh(canopyGeo, p.tentKhaki);
  canopy.position.set(0, 1.44, -1.35);
  canopy.castShadow = false;
  canopy.receiveShadow = false;
  group.add(canopy);

  const canopyWalls = new THREE.Mesh(
    p.trackGeo(new THREE.BoxGeometry(2.26, 0.68, 4.2)),
    p.tentKhaki
  );
  canopyWalls.position.set(0, 1.72, -1.35);
  canopyWalls.castShadow = false;
  group.add(canopyWalls);

  return group;
}

/**
 * 14. Tactical Cover Props: Sculpted Sandbag Wall, Wooden Ammo Crates, Fuel Drums, Campfire, Floodlight
 */
export function buildSandbagWall(
  p: CampAssetPalette,
  length = 3.8,
  height = 1.05
): THREE.Group {
  const group = new THREE.Group();
  const h = Math.max(0.95, height);
  // Precast Modern Concrete T-Wall Blast Barrier (exact length x height footprint)
  const foot = new THREE.Mesh(
    p.trackGeo(new THREE.BoxGeometry(length, 0.22, 0.72)),
    p.concreteMat
  );
  foot.position.y = 0.11;
  foot.castShadow = false;
  foot.receiveShadow = false;
  group.add(foot);

  const slab = new THREE.Mesh(
    p.trackGeo(new THREE.BoxGeometry(length, h - 0.14, 0.28)),
    p.sandbagMat
  );
  slab.position.y = 0.14 + (h - 0.14) * 0.5;
  slab.castShadow = false;
  slab.receiveShadow = false;
  group.add(slab);

  const cap = new THREE.Mesh(
    p.trackGeo(new THREE.BoxGeometry(length + 0.02, 0.1, 0.34)),
    p.concreteMat
  );
  cap.position.y = h - 0.02;
  cap.castShadow = false;
  group.add(cap);

  // Subtle amber tactical safety stripe along top face
  const stripe = new THREE.Mesh(
    p.trackGeo(new THREE.BoxGeometry(length * 0.96, 0.07, 0.35)),
    p.redPaint
  );
  stripe.position.y = h - 0.16;
  group.add(stripe);

  // Vertical joint seams dividing barrier into modular precast slabs
  const seamGeo = p.trackGeo(new THREE.BoxGeometry(0.05, h, 0.32));
  const segs = Math.max(1, Math.floor(length / 1.9));
  for (let i = 1; i < segs; i++) {
    const seam = new THREE.Mesh(seamGeo, p.gunmetal);
    seam.position.set(-length * 0.5 + (length * i) / segs, h * 0.5, 0);
    group.add(seam);
  }

  return group;
}

export function buildCrateCluster(p: CampAssetPalette): THREE.Group {
  const group = new THREE.Group();
  const c1 = new THREE.Mesh(
    p.trackGeo(new THREE.BoxGeometry(1.18, 0.88, 1.05)),
    p.crateWood
  );
  c1.position.set(-0.62, 0.44, 0);
  c1.castShadow = false;
  c1.receiveShadow = false;

  const c2 = new THREE.Mesh(
    p.trackGeo(new THREE.BoxGeometry(1.06, 0.82, 0.98)),
    p.crateWood
  );
  c2.position.set(0.6, 0.41, 0.14);
  c2.rotation.y = 0.2;
  c2.castShadow = false;
  c2.receiveShadow = false;

  const c3 = new THREE.Mesh(
    p.trackGeo(new THREE.BoxGeometry(0.86, 0.54, 0.58)),
    p.darkOliveMetal
  );
  c3.position.set(-0.42, 1.15, 0.05);
  c3.rotation.y = -0.18;
  c3.castShadow = false;
  c3.receiveShadow = false;

  // Small metal ammo box perched beside crates
  const ammoTin = new THREE.Mesh(
    p.trackGeo(new THREE.BoxGeometry(0.46, 0.28, 0.28)),
    p.oliveMetal
  );
  ammoTin.position.set(0.55, 0.96, 0.18);
  ammoTin.rotation.y = 0.35;
  ammoTin.castShadow = false;

  group.add(c1, c2, c3, ammoTin);
  return group;
}

export function buildDrumCluster(p: CampAssetPalette): THREE.Group {
  const group = new THREE.Group();
  const drumGeo = p.trackGeo(new THREE.CylinderGeometry(0.32, 0.32, 0.94, 20));
  const rimGeo = p.trackGeo(new THREE.TorusGeometry(0.325, 0.018, 8, 20));
  rimGeo.rotateX(Math.PI / 2);

  const spots: Array<[number, number, boolean]> = [
    [-0.38, -0.22, true],
    [0.36, -0.18, false],
    [0.02, 0.42, true],
  ];
  for (const [dx, dz, isRed] of spots) {
    const mat = isRed ? p.drumRed : p.oliveMetal;
    const drum = new THREE.Mesh(drumGeo, mat);
    drum.position.set(dx, 0.47, dz);
    drum.castShadow = false;
    drum.receiveShadow = false;
    group.add(drum);

    for (const ry of [0.22, 0.68]) {
      const rib = new THREE.Mesh(rimGeo, p.gunmetal);
      rib.position.set(dx, ry, dz);
      group.add(rib);
    }
  }
  return group;
}

export interface CampfireHandle {
  group: THREE.Group;
  flameGroup: THREE.Group;
  baseIntensity: number;
  worldX: number;
  worldZ: number;
}

export function buildCampfire(
  p: CampAssetPalette,
  glowSprite: THREE.Texture
): CampfireHandle {
  const group = new THREE.Group();

  // Ring of charred stones
  const stoneGeo = p.trackGeo(new THREE.DodecahedronGeometry(0.13, 0));
  stoneGeo.scale(1.15, 0.65, 1.0);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    const s = new THREE.Mesh(stoneGeo, p.concreteMat);
    s.position.set(Math.cos(a) * 0.46, 0.06, Math.sin(a) * 0.46);
    s.rotation.y = a;
    s.receiveShadow = false;
    group.add(s);
  }

  // Crossed firewood logs
  const logGeo = p.trackGeo(new THREE.CylinderGeometry(0.055, 0.065, 0.72, 7));
  for (let i = 0; i < 4; i++) {
    const log = new THREE.Mesh(logGeo, p.woodTimber);
    log.position.set(0, 0.1, 0);
    log.rotation.z = Math.PI * 0.38;
    log.rotation.y = (i * Math.PI) / 2 + 0.3;
    log.castShadow = false;
    group.add(log);
  }

  // Glowing ember coals
  const emberMat = p.trackMat(
    new THREE.MeshBasicMaterial({ color: 0xff5a12 })
  );
  const emberBed = new THREE.Mesh(
    p.trackGeo(new THREE.CircleGeometry(0.32, 10)),
    emberMat
  );
  emberBed.rotation.x = -Math.PI / 2;
  emberBed.position.y = 0.03;
  group.add(emberBed);

  // Flickering flame tongues
  const flameGroup = new THREE.Group();
  flameGroup.position.y = 0.14;
  group.add(flameGroup);

  const flameMatOuter = p.trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xff7b1c,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const flameMatCore = p.trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xffdf80,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );

  const fOuter = new THREE.Mesh(
    p.trackGeo(new THREE.ConeGeometry(0.2, 0.56, 7)),
    flameMatOuter
  );
  fOuter.position.y = 0.22;
  const fInner = new THREE.Mesh(
    p.trackGeo(new THREE.ConeGeometry(0.11, 0.36, 7)),
    flameMatCore
  );
  fInner.position.y = 0.15;
  flameGroup.add(fOuter, fInner);

  const haloMat = p.trackMat(
    new THREE.SpriteMaterial({
      map: glowSprite,
      color: 0xff8f38,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const halo = new THREE.Sprite(haloMat);
  halo.position.y = 0.25;
  halo.scale.set(1.4, 1.4, 1);
  flameGroup.add(halo);

  return { group, flameGroup, baseIntensity: 4.5, worldX: 0, worldZ: 0 };
}

/**
 * 15. Procedural Hesco Bastion Gabion Texture (Compacted Tan Earth + Galvanized Wire Mesh Grid)
 */
export function createHescoGabionTextures(maxAnisotropy = 4): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;

  const h = document.createElement('canvas');
  h.width = size;
  h.height = size;
  const hCtx = h.getContext('2d')!;

  // Woven khaki-tan geotextile fabric liner inside Hesco basket
  ctx.fillStyle = '#c4ab86';
  ctx.fillRect(0, 0, size, size);
  hCtx.fillStyle = '#888888';
  hCtx.fillRect(0, 0, size, size);

  // Subtle fabric creases & compacted sand variation
  let s = 44219;
  const rnd = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
  for (let i = 0; i < 420; i++) {
    const x = rnd() * size;
    const y = rnd() * size;
    const w = 6 + rnd() * 24;
    const ht = 4 + rnd() * 14;
    const v = 165 + Math.floor(rnd() * 38);
    ctx.fillStyle = `rgba(${v}, ${Math.floor(v * 0.87)}, ${Math.floor(v * 0.68)}, 0.18)`;
    ctx.fillRect(x, y, w, ht);
    const hv = 110 + Math.floor(rnd() * 55);
    hCtx.fillStyle = `rgba(${hv},${hv},${hv},0.22)`;
    hCtx.fillRect(x, y, w, ht);
  }

  // Dark upper soil seam & geotextile cuff
  ctx.fillStyle = 'rgba(116, 94, 64, 0.38)';
  ctx.fillRect(0, 0, size, 18);
  ctx.fillRect(0, size - 16, size, 16);

  // Galvanized steel wire mesh cage overlay (4x4 heavy weldmesh grid)
  const step = size / 8;
  ctx.strokeStyle = 'rgba(198, 206, 214, 0.88)';
  ctx.lineWidth = 4;
  hCtx.strokeStyle = 'rgba(245, 245, 245, 0.9)';
  hCtx.lineWidth = 5;
  for (let g = 0; g <= size; g += step) {
    ctx.beginPath();
    ctx.moveTo(g, 0);
    ctx.lineTo(g, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, g);
    ctx.lineTo(size, g);
    ctx.stroke();

    hCtx.beginPath();
    hCtx.moveTo(g, 0);
    hCtx.lineTo(g, size);
    hCtx.stroke();
    hCtx.beginPath();
    hCtx.moveTo(0, g);
    hCtx.lineTo(size, g);
    hCtx.stroke();
  }

  // Vertical spring coil joiner pin along left/right edges
  ctx.fillStyle = '#8b959e';
  ctx.fillRect(0, 0, 7, size);
  ctx.fillRect(size - 7, 0, 7, size);

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = Math.min(4, maxAnisotropy);
  const bumpMap = new THREE.CanvasTexture(h);
  bumpMap.anisotropy = Math.min(4, maxAnisotropy);
  return { map, bumpMap };
}

/**
 * 16. Lightweight Project Reality Main Exit Gate (12m wide open passage with raised boom & checkpoint booth)
 */
export function buildHescoMainGateAssembly(p: CampAssetPalette): THREE.Group {
  const group = new THREE.Group();

  // Steel gate posts flanking the 12m roadway (x = ±6.35)
  const postGeo = p.trackGeo(new THREE.BoxGeometry(0.45, 2.5, 0.45));
  for (const sx of [-6.35, 6.35]) {
    const post = new THREE.Mesh(postGeo, p.gunmetal);
    post.position.set(sx, 1.25, 0);
    post.castShadow = false;
    post.receiveShadow = false;
    group.add(post);
  }

  // Raised Red & White Striped Boom Barrier Arm (unobstructed convoy exit)
  const barrierPivot = new THREE.Group();
  barrierPivot.position.set(6.05, 1.15, 0.05);
  barrierPivot.rotation.z = 0.64;
  const stripeLen = 1.05;
  const stripeGeo = p.trackGeo(new THREE.BoxGeometry(stripeLen, 0.13, 0.11));
  for (let i = 0; i < 10; i++) {
    const seg = new THREE.Mesh(
      stripeGeo,
      i % 2 === 0 ? p.redPaint : p.whitePaint
    );
    seg.position.set(-stripeLen * (i + 0.5), 0, 0);
    seg.castShadow = false;
    barrierPivot.add(seg);
  }
  const counterweight = new THREE.Mesh(
    p.trackGeo(new THREE.BoxGeometry(0.95, 0.32, 0.28)),
    p.gunmetal
  );
  counterweight.position.set(0.55, 0, 0);
  barrierPivot.add(counterweight);
  group.add(barrierPivot);

  return group;
}

/**
 * 17. Lightweight Open-Sided Military Motor Pool Canopy (Canopy on all 4 sides open)
 */
export function buildMotorPoolCanopy(
  p: CampAssetPalette,
  width: number,
  depth: number,
  height = 4.1
): {
  group: THREE.Group;
  posts: Array<{ lx: number; lz: number }>;
} {
  const group = new THREE.Group();
  const halfW = width * 0.5;
  const halfD = depth * 0.5;

  const postGeo = p.trackGeo(new THREE.BoxGeometry(0.22, height, 0.22));
  const footGeo = p.trackGeo(new THREE.BoxGeometry(0.46, 0.14, 0.46));

  // Perimeter tubular steel columns (3 pairs along width for wide spans, 2 pairs for smaller)
  const colsX = width >= 18 ? [-halfW + 0.35, 0, halfW - 0.35] : [-halfW + 0.35, halfW - 0.35];
  const rowsZ = [-halfD + 0.35, halfD - 0.35];
  const posts: Array<{ lx: number; lz: number }> = [];

  for (const lx of colsX) {
    for (const lz of rowsZ) {
      const foot = new THREE.Mesh(footGeo, p.concreteMat);
      foot.position.set(lx, 0.07, lz);
      foot.receiveShadow = false;
      const post = new THREE.Mesh(postGeo, p.gunmetal);
      post.position.set(lx, height * 0.5, lz);
      post.castShadow = false;
      post.receiveShadow = false;
      group.add(foot, post);
      posts.push({ lx, lz });
    }
  }

  // Longitudinal & cross steel truss beams
  const beamXGeo = p.trackGeo(new THREE.BoxGeometry(width - 0.4, 0.2, 0.18));
  for (const lz of rowsZ) {
    const bx = new THREE.Mesh(beamXGeo, p.gunmetal);
    bx.position.set(0, height - 0.1, lz);
    bx.castShadow = false;
    group.add(bx);
  }
  const beamZGeo = p.trackGeo(new THREE.BoxGeometry(0.18, 0.22, depth - 0.4));
  for (const lx of colsX) {
    const bz = new THREE.Mesh(beamZGeo, p.gunmetal);
    bz.position.set(lx, height - 0.05, 0);
    bz.castShadow = false;
    group.add(bz);
  }

  // Lightweight corrugated desert-tan / olive sloped canopy roof (zero side walls)
  const roofMesh = new THREE.Mesh(
    p.trackGeo(new THREE.BoxGeometry(width + 0.9, 0.12, depth + 0.9)),
    p.tentKhaki
  );
  roofMesh.position.set(0, height + 0.14, 0);
  roofMesh.rotation.x = 0.035;
  roofMesh.castShadow = false;
  roofMesh.receiveShadow = false;
  group.add(roofMesh);

  const trimFront = new THREE.Mesh(
    p.trackGeo(new THREE.BoxGeometry(width + 0.96, 0.18, 0.1)),
    p.darkOliveMetal
  );
  trimFront.position.set(0, height + 0.14 - (depth + 0.9) * 0.017, halfD + 0.45);
  const trimBack = trimFront.clone();
  trimBack.position.set(0, height + 0.14 + (depth + 0.9) * 0.017, -halfD - 0.45);
  group.add(trimFront, trimBack);

  return { group, posts };
}
