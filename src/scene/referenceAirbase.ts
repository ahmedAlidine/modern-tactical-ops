import * as THREE from 'three';
import {
  BoxCollider2D,
  CampAssetPalette,
  SolidBox3D,
  registerBoxOBB,
} from './campAssets';
import {
  AMMO_BUNKER_POS,
  ATC_TOWER_POS,
  BARRACKS_TENT_CENTERS,
  CAMP_PERIMETER_MAX_X,
  CAMP_PERIMETER_MAX_Z,
  CAMP_PERIMETER_MIN_X,
  CAMP_PERIMETER_MIN_Z,
  CONTROL_STATION_BOUNDS,
  EAST_WAREHOUSE_BOUNDS,
  FUEL_DEPOT_BOUNDS,
  NE_COMMS_POS,
  SOUTH_OPS_SHACK_BOUNDS,
} from './terrain';
import { applySquadSurfaceShader } from './worldTextures';

function createHescoCanvasTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const s = 128;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const ctx = c.getContext('2d');
  if (!ctx) return null;

  const g = ctx.createLinearGradient(0, 0, 0, s);
  g.addColorStop(0, '#B5A386');
  g.addColorStop(0.5, '#A08F72');
  g.addColorStop(1, '#8C7C62');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s, s);
  ctx.strokeStyle = 'rgba(54, 52, 46, 0.62)';
  ctx.lineWidth = 2.2;
  const step = s / 6;
  for (let i = 0; i <= 6; i++) {
    const p = i * step;
    ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, s); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(s, p); ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

export interface ReferenceAirbaseFortificationsHandle {
  group: THREE.Group;
  update: (elapsed: number) => void;
  dispose: () => void;
}

/**
 * Structures & fortifications for the unified 450m × 320m Regular Army Military Base
 * (exact replica of tactical schematic image_e4381605_7e16860e.jpg):
 * - Single reinforced concrete T-Wall perimeter with razor wire (East gate opening Z=-12..+12)
 * - Dual concrete gate guardhouses + overhead checkpoint awning + jersey barriers
 * - Tall Air Traffic Control Tower (ATC) + low ops annex + red/blue containers (NW row)
 * - NE Communications lattice mast + parabolic sat dish + generator shack
 * - East Side pitched-roof storage warehouse
 * - 3× Olive Green military Barracks / Operations ridge tents (South row)
 * - South Support Ops building + Fuel Storage Deposit (cylindrical tanks + shed)
 * - SE reinforced Ammunition Bunker beside Watchtower W3
 */
export function buildIntegratedCampStructures(
  p: CampAssetPalette,
  boxColliders: BoxCollider2D[],
  bulletBoxes: SolidBox3D[]
): ReferenceAirbaseFortificationsHandle {
  const group = new THREE.Group();
  group.name = 'regular_army_base_structures';

  const extraTexs: THREE.Texture[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => p.trackGeo(g);
  const trackMat = <T extends THREE.Material>(m: T): T => p.trackMat(m);

  const hescoTex = createHescoCanvasTexture();
  if (hescoTex) extraTexs.push(hescoTex);
  const hescoMat = trackMat(new THREE.MeshLambertMaterial({ color: hescoTex ? 0xffffff : 0xa08f72, map: hescoTex }));
  const hescoTopMat = trackMat(new THREE.MeshLambertMaterial({ color: 0xb29e7f }));
  const wireMat = trackMat(new THREE.MeshBasicMaterial({ color: 0x5c5b57 }));
  const steelMastMat = trackMat(new THREE.MeshLambertMaterial({ color: 0x7a8084 }));
  const steelRoofMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x6f797e, roughness: 0.62, metalness: 0.34 }));
  const steelWallMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x9aa19d, roughness: 0.72, metalness: 0.25 }));
  const dishWhiteMat = trackMat(new THREE.MeshLambertMaterial({ color: 0xdcd7cc }));
  const beaconMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xff3b2f }));
  const lampGlowMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xfff0c8 }));
  const yellowBoxMat = trackMat(new THREE.MeshLambertMaterial({ color: 0xd19a28 }));
  const tentCanvasMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x5b634a, roughness: 0.92, metalness: 0.02 }));
  const tentTrimMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x454c38, roughness: 0.9, metalness: 0.03 }));
  const containerRedMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x8f4137, roughness: 0.76, metalness: 0.22 }));
  const containerBlueMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x3b5873, roughness: 0.76, metalness: 0.22 }));
  const fuelTankMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xc2c6c4, roughness: 0.54, metalness: 0.42 }));

  const hqWallMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xd2c8b6, roughness: 0.88, metalness: 0.04 }));
  applySquadSurfaceShader(hqWallMat, 'wall', { tint: 0xe6dcc9, freq: 0.24, baseDustHeight: 1.8, cacheTag: 'hq-wall-tri' });
  const hqRoofMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x847d72, roughness: 0.9, metalness: 0.05 }));
  applySquadSurfaceShader(hqRoofMat, 'wall', { tint: 0x989184, freq: 0.26, baseDustHeight: 0, cacheTag: 'hq-roof-tri' });

  const addTWallRun = (
    ax: number,
    az: number,
    bx: number,
    bz: number,
    height = 3.8,
    withRazorWire = true
  ) => {
    const cx = (ax + bx) * 0.5;
    const cz = (az + bz) * 0.5;
    const dx = bx - ax;
    const dz = bz - az;
    const len = Math.hypot(dx, dz);
    if (len < 0.5) return;
    const yaw = Math.atan2(-dz, dx);

    const segGrp = new THREE.Group();
    segGrp.position.set(cx, 0, cz);
    segGrp.rotation.y = yaw;

    const foot = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(len, 0.36, 1.3)), p.concreteMat);
    foot.position.y = 0.18;
    const slab = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(len, height - 0.2, 0.52)), p.concreteMat);
    slab.position.y = 0.2 + (height - 0.2) * 0.5;
    const cap = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(len + 0.04, 0.18, 0.62)), p.sandbagMat);
    cap.position.y = height - 0.04;
    segGrp.add(foot, slab, cap);

    if (withRazorWire) {
      const wireRailGeo = trackGeo(new THREE.BoxGeometry(len, 0.05, 0.05));
      for (const [wy, wz] of [[height + 0.22, -0.14], [height + 0.48, 0.0], [height + 0.72, 0.14]] as const) {
        const rail = new THREE.Mesh(wireRailGeo, wireMat);
        rail.position.set(0, wy, wz);
        segGrp.add(rail);
      }
      const stakeGeo = trackGeo(new THREE.BoxGeometry(0.06, 0.82, 0.06));
      const stakeCount = Math.max(2, Math.floor(len / 20) + 1);
      for (let i = 0; i < stakeCount; i++) {
        const stake = new THREE.Mesh(stakeGeo, p.gunmetal);
        stake.position.set(-len * 0.5 + (len * i) / Math.max(1, stakeCount - 1), height + 0.36, 0);
        stake.rotation.x = 0.2;
        segGrp.add(stake);
      }
    }

    group.add(segGrp);
    registerBoxOBB(boxColliders, bulletBoxes, cx, height * 0.5, cz, len, height, 0.95, yaw, false);
  };

  const addHescoLine = (ax: number, az: number, bx: number, bz: number, size = 1.9, height = 2.05) => {
    const cx = (ax + bx) * 0.5;
    const cz = (az + bz) * 0.5;
    const dx = bx - ax;
    const dz = bz - az;
    const len = Math.hypot(dx, dz);
    const count = Math.max(1, Math.round(len / size));
    const yaw = Math.atan2(-dz, dx);
    const lineGrp = new THREE.Group();
    lineGrp.position.set(cx, 0, cz);
    lineGrp.rotation.y = yaw;
    const unitGeo = trackGeo(new THREE.BoxGeometry(size * 0.96, height, size * 0.92));
    const capGeo = trackGeo(new THREE.BoxGeometry(size * 0.9, 0.14, size * 0.86));
    for (let i = 0; i < count; i++) {
      const lx = -len * 0.5 + (i + 0.5) * (len / count);
      const cell = new THREE.Mesh(unitGeo, hescoMat);
      cell.position.set(lx, height * 0.5, 0);
      const top = new THREE.Mesh(capGeo, hescoTopMat);
      top.position.set(lx, height + 0.04, 0);
      lineGrp.add(cell, top);
    }
    group.add(lineGrp);
    registerBoxOBB(boxColliders, bulletBoxes, cx, height * 0.5, cz, len, height, size, yaw, false);
  };

  const addJerseyBarrier = (x: number, z: number, yaw = 0, len = 3.2) => {
    const jGrp = new THREE.Group();
    jGrp.position.set(x, 0, z);
    jGrp.rotation.y = yaw;
    const base = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(len, 0.42, 0.68)), p.concreteMat);
    base.position.y = 0.21;
    const top = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(len, 0.62, 0.32)), p.concreteMat);
    top.position.y = 0.72;
    jGrp.add(base, top);
    group.add(jGrp);
    registerBoxOBB(boxColliders, bulletBoxes, x, 0.52, z, len, 1.05, 0.7, yaw, false);
  };

  // =========================================================================
  // 1. UNIFIED 450m × 320m REINFORCED SECURITY PERIMETER WALL (X: -525..-75, Z: -160..+160)
  // =========================================================================
  const minX = CAMP_PERIMETER_MIN_X;
  const maxX = CAMP_PERIMETER_MAX_X;
  const minZ = CAMP_PERIMETER_MIN_Z;
  const maxZ = CAMP_PERIMETER_MAX_Z;

  addTWallRun(minX, minZ, maxX, minZ, 4.0, true); // North
  addTWallRun(minX, maxZ, maxX, maxZ, 4.0, true); // South
  addTWallRun(minX, minZ, minX, maxZ, 4.0, true); // West (solid behind Runway 01/19!)
  // East wall split cleanly around Main Entrance Gate & Checkpoint (Z = -12..+12)
  addTWallRun(maxX, minZ, maxX, -12, 4.0, true);
  addTWallRun(maxX, 12, maxX, maxZ, 4.0, true);

  // Main Entrance Gate & Checkpoint (dual guardhouses + overhead canopy + HESCO wings)
  addHescoLine(maxX + 2.4, -22, maxX + 2.4, -12.6, 1.9, 2.15);
  addHescoLine(maxX + 2.4, 12.6, maxX + 2.4, 22, 1.9, 2.15);
  addJerseyBarrier(maxX + 7.5, -7.2, Math.PI * 0.5 - 0.1, 3.4);
  addJerseyBarrier(maxX + 7.5, 7.2, Math.PI * 0.5 + 0.1, 3.4);

  for (const s of [-1, 1]) {
    const gx = maxX - 5.0;
    const gz = s * 14.5;
    const gh = new THREE.Group();
    gh.position.set(gx, 0, gz);
    gh.add(new THREE.Mesh(trackGeo(new THREE.BoxGeometry(8.5, 3.6, 5.2)), hqWallMat).translateY(1.8));
    gh.add(new THREE.Mesh(trackGeo(new THREE.BoxGeometry(9.2, 0.32, 5.8)), hqRoofMat).translateY(3.75));
    gh.add(new THREE.Mesh(trackGeo(new THREE.BoxGeometry(8.6, 0.9, 3.4)), p.canopyGlass).translateY(2.35));
    group.add(gh);
    registerBoxOBB(boxColliders, bulletBoxes, gx, 1.9, gz, 8.6, 3.8, 5.3, 0, true);

    const pole = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.09, 0.14, 9.0, 7)), steelMastMat);
    pole.position.set(maxX - 9.0, 4.5, s * 10.6);
    const arm = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.12, 0.12, 1.8)), steelMastMat);
    arm.position.set(maxX - 9.0, 8.9, s * 9.8);
    const lamp = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.36, 0.16, 0.6)), lampGlowMat);
    lamp.position.set(maxX - 9.0, 8.8, s * 9.0);
    group.add(pole, arm, lamp);
  }
  const ctrlBox = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.65, 1.35, 0.65)), yellowBoxMat);
  ctrlBox.position.set(maxX - 2.2, 0.67, -9.2);
  group.add(ctrlBox);

  // =========================================================================
  // 2. AIR TRAFFIC CONTROL TOWER (ATC) + OPS ANNEX + SHIPPING CONTAINERS (NW)
  // =========================================================================
  {
    const tx = ATC_TOWER_POS.x;
    const tz = ATC_TOWER_POS.z;
    const tower = new THREE.Group();
    tower.position.set(tx, 0, tz);

    // Base podium + octagonal shaft + observation cab + roof radome
    const base = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(11.5, 4.5, 11.5)), hqWallMat);
    base.position.y = 2.25;
    const shaft = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(3.8, 4.9, 13.5, 8)), hqWallMat);
    shaft.position.y = 11.2;
    const collar = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(6.6, 4.3, 1.6, 8)), hqRoofMat);
    collar.position.y = 18.6;
    const cabGlass = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(6.2, 5.7, 3.6, 8)), p.canopyGlass);
    cabGlass.position.y = 21.1;
    const cabRoof = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(7.0, 6.8, 0.8, 8)), hqRoofMat);
    cabRoof.position.y = 23.3;
    const antennaMast = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.12, 0.22, 6.5, 6)), steelMastMat);
    antennaMast.position.y = 26.8;
    const beacon = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.28, 8, 8)), beaconMat);
    beacon.position.y = 30.2;
    tower.add(base, shaft, collar, cabGlass, cabRoof, antennaMast, beacon);

    // Exterior balcony rail posts
    const rail = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(6.8, 6.8, 0.18, 8)), steelMastMat);
    rail.position.y = 19.5;
    tower.add(rail);
    group.add(tower);
    registerBoxOBB(boxColliders, bulletBoxes, tx, 11.5, tz, 11.5, 23.5, 11.5, 0, true);

    // Attached 2-story Ops Annex east of ATC Tower
    const ax = CONTROL_STATION_BOUNDS.cx + 12;
    const az = CONTROL_STATION_BOUNDS.cz;
    const annex = new THREE.Group();
    annex.position.set(ax, 0, az);
    annex.add(new THREE.Mesh(trackGeo(new THREE.BoxGeometry(18, 5.2, 10.5)), hqWallMat).translateY(2.6));
    annex.add(new THREE.Mesh(trackGeo(new THREE.BoxGeometry(18.6, 0.35, 11.1)), hqRoofMat).translateY(5.35));
    annex.add(new THREE.Mesh(trackGeo(new THREE.BoxGeometry(15.5, 1.1, 10.6)), p.canopyGlass).translateY(3.1));
    group.add(annex);
    registerBoxOBB(boxColliders, bulletBoxes, ax, 2.7, az, 18.2, 5.4, 10.7, 0, true);

    // Red & Blue Shipping Containers stacked south-east of ATC annex (matching schematic!)
    for (const [cx, cz, mat] of [
      [ax + 2, az + 9.2, containerRedMat],
      [ax + 9.2, az + 9.2, containerBlueMat],
    ] as const) {
      const box = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(6.2, 2.6, 2.6)), mat);
      box.position.set(cx, 1.3, cz);
      group.add(box);
      registerBoxOBB(boxColliders, bulletBoxes, cx, 1.3, cz, 6.2, 2.6, 2.6, 0, true);
    }
  }

  // =========================================================================
  // 3. NE COMMUNICATIONS / RADAR CORNER (Lattice Mast + Parabolic Dish + Shack)
  // =========================================================================
  {
    const cx = NE_COMMS_POS.x;
    const cz = NE_COMMS_POS.z;
    const shack = new THREE.Group();
    shack.position.set(cx - 8, 0, cz + 14);
    shack.add(new THREE.Mesh(trackGeo(new THREE.BoxGeometry(11, 3.4, 7.5)), p.oliveMetal).translateY(1.7));
    shack.add(new THREE.Mesh(trackGeo(new THREE.BoxGeometry(11.4, 0.25, 7.9)), hqRoofMat).translateY(3.5));
    group.add(shack);
    registerBoxOBB(boxColliders, bulletBoxes, cx - 8, 1.8, cz + 14, 11.2, 3.6, 7.7, 0, true);

    // 22m Lattice Radio Tower
    const tower = new THREE.Group();
    tower.position.set(cx - 4, 0, cz - 4);
    const towerH = 22.0;
    const baseHalf = 1.8;
    const topHalf = 0.5;
    const legGeo = trackGeo(new THREE.CylinderGeometry(0.07, 0.11, towerH + 0.5, 6));
    for (const [lcx, lcz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const pBot = new THREE.Vector3(lcx * baseHalf, 0, lcz * baseHalf);
      const pTop = new THREE.Vector3(lcx * topHalf, towerH, lcz * topHalf);
      const leg = new THREE.Mesh(legGeo, steelMastMat);
      leg.position.copy(pBot).add(pTop).multiplyScalar(0.5);
      leg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), pTop.clone().sub(pBot).normalize());
      tower.add(leg);
    }
    for (let t = 1; t <= 7; t++) {
      const frac = t / 7;
      const y = frac * towerH;
      const half = THREE.MathUtils.lerp(baseHalf, topHalf, frac);
      const ringGeo = trackGeo(new THREE.BoxGeometry(half * 2, 0.09, 0.09));
      for (const side of [-1, 1]) {
        const bZ = new THREE.Mesh(ringGeo, steelMastMat);
        bZ.position.set(0, y, side * half);
        const bX = new THREE.Mesh(ringGeo, steelMastMat);
        bX.rotation.y = Math.PI * 0.5;
        bX.position.set(side * half, y, 0);
        tower.add(bZ, bX);
      }
    }
    tower.add(new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.04, 0.06, 4.5, 6)), steelMastMat).translateY(towerH + 2.25));
    tower.add(new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.22, 8, 8)), beaconMat).translateY(towerH + 4.5));
    group.add(tower);
    registerBoxOBB(boxColliders, bulletBoxes, cx - 4, 2.5, cz - 4, 3.8, 5.0, 3.8, 0, true);

    // Large Parabolic Radar Dish
    const dg = new THREE.Group();
    dg.position.set(cx + 10, 0, cz - 2);
    dg.rotation.y = -0.6;
    dg.add(new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.35, 0.55, 3.4, 10)), steelMastMat).translateY(1.7));
    const bowl = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(3.2, 0.6, 1.1, 16)), dishWhiteMat);
    bowl.position.set(0, 4.2, 0.4);
    bowl.rotation.x = 0.85;
    dg.add(bowl);
    group.add(dg);
    registerBoxOBB(boxColliders, bulletBoxes, cx + 10, 2.0, cz - 2, 3.5, 4.0, 3.5, 0, true);
  }

  // =========================================================================
  // 4. EAST SIDE PITCHED-ROOF STORAGE WAREHOUSE (north of Main Gate road)
  // =========================================================================
  {
    const { cx, cz, w, d } = EAST_WAREHOUSE_BOUNDS;
    const h = 6.2;
    const wg = new THREE.Group();
    wg.position.set(cx, 0, cz);
    wg.add(new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, h, d)), steelWallMat).translateY(h * 0.5));
    const slopeLen = Math.hypot(w * 0.5 + 0.8, 2.1);
    const slopeAng = Math.atan2(2.1, w * 0.5 + 0.8);
    const rGeo = trackGeo(new THREE.BoxGeometry(slopeLen, 0.25, d + 1.2));
    const rL = new THREE.Mesh(rGeo, steelRoofMat);
    rL.position.set(-w * 0.25, h + 1.0, 0);
    rL.rotation.z = slopeAng;
    const rR = new THREE.Mesh(rGeo, steelRoofMat);
    rR.position.set(w * 0.25, h + 1.0, 0);
    rR.rotation.z = -slopeAng;
    wg.add(rL, rR);
    group.add(wg);
    registerBoxOBB(boxColliders, bulletBoxes, cx, h * 0.5, cz, w + 0.4, h + 2.0, d + 0.4, 0, true);
  }

  // =========================================================================
  // 5. SOUTH ROW: 3× MILITARY BARRACKS / OPERATIONS TENTS
  // =========================================================================
  for (const tent of BARRACKS_TENT_CENTERS) {
    const tg = new THREE.Group();
    tg.position.set(tent.x, 0, tent.z);
    const hw = tent.w * 0.5;
    const hd = tent.d * 0.5;
    const shape = new THREE.Shape();
    shape.moveTo(-hd, 0);
    shape.lineTo(-hd, 3.0);
    shape.lineTo(0, 6.4);
    shape.lineTo(hd, 3.0);
    shape.lineTo(hd, 0);
    shape.closePath();
    const tentGeo = trackGeo(new THREE.ExtrudeGeometry(shape, { depth: tent.w, bevelEnabled: false }));
    tentGeo.rotateY(Math.PI * 0.5);
    tentGeo.translate(-hw, 0, 0);
    tg.add(new THREE.Mesh(tentGeo, tentCanvasMat));

    // Ridge beam & tension straps
    tg.add(new THREE.Mesh(trackGeo(new THREE.BoxGeometry(tent.w + 0.4, 0.26, 0.4)), tentTrimMat).translateY(6.4));
    for (let sx = -hw + 5; sx <= hw - 5; sx += 8) {
      tg.add(new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.32, 3.1, tent.d + 0.24)), tentTrimMat).translateX(sx).translateY(1.55));
    }
    group.add(tg);
    registerBoxOBB(boxColliders, bulletBoxes, tent.x, 2.8, tent.z, tent.w, 5.6, tent.d, 0, true);
  }

  // South Support Ops / Maintenance Shack
  {
    const { cx, cz, w, d } = SOUTH_OPS_SHACK_BOUNDS;
    const sg = new THREE.Group();
    sg.position.set(cx, 0, cz);
    sg.add(new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, 4.4, d)), hqWallMat).translateY(2.2));
    sg.add(new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w + 0.6, 0.35, d + 0.6)), hqRoofMat).translateY(4.55));
    sg.add(new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w - 3, 1.0, d + 0.1)), p.canopyGlass).translateY(2.8));
    group.add(sg);
    registerBoxOBB(boxColliders, bulletBoxes, cx, 2.3, cz, w + 0.2, 4.6, d + 0.2, 0, true);
  }

  // =========================================================================
  // 6. FUEL STORAGE DEPOSIT (Cylindrical Tanks + Manifold Shed)
  // =========================================================================
  {
    const { cx, cz, w, d } = FUEL_DEPOT_BOUNDS;
    const fg = new THREE.Group();
    fg.position.set(cx, 0, cz);
    // Long low depot building on front/south + 3 elevated horizontal fuel tanks behind/above
    fg.add(new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, 4.6, d * 0.56)), steelWallMat).translateZ(d * 0.18).translateY(2.3));
    fg.add(new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w + 0.8, 0.36, d * 0.62)), steelRoofMat).translateZ(d * 0.18).translateY(4.75));
    const tankGeo = trackGeo(new THREE.CylinderGeometry(2.1, 2.1, 11.2, 16));
    tankGeo.rotateZ(Math.PI * 0.5);
    for (const tx of [-13, 0, 13]) {
      const tank = new THREE.Mesh(tankGeo, fuelTankMat);
      tank.position.set(tx, 2.5, -d * 0.3);
      fg.add(tank);
    }
    group.add(fg);
    registerBoxOBB(boxColliders, bulletBoxes, cx, 2.4, cz, w + 0.5, 4.8, d + 0.5, 0, true);
  }

  // =========================================================================
  // 7. SE AMMUNITION BUNKER (Reinforced low concrete bunker beside Watchtower W3)
  // =========================================================================
  {
    const bx = AMMO_BUNKER_POS.x;
    const bz = AMMO_BUNKER_POS.z;
    const bunker = new THREE.Group();
    bunker.position.set(bx, 0, bz);
    bunker.add(new THREE.Mesh(trackGeo(new THREE.BoxGeometry(16, 3.6, 11)), p.concreteMat).translateY(1.8));
    bunker.add(new THREE.Mesh(trackGeo(new THREE.BoxGeometry(17.2, 0.5, 12.2)), hescoTopMat).translateY(3.85));
    bunker.add(new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.2, 2.6, 0.3)), p.gunmetal).translateZ(-5.55).translateY(1.3));
    group.add(bunker);
    registerBoxOBB(boxColliders, bulletBoxes, bx, 2.0, bz, 16.4, 4.0, 11.4, 0, true);
  }

  return {
    group,
    update: (elapsed: number) => {
      beaconMat.color.setHex(Math.sin(elapsed * 3.8) > 0.5 ? 0xff3b2f : 0x4d1814);
    },
    dispose: () => {
      for (let i = 0; i < extraTexs.length; i++) extraTexs[i].dispose();
    },
  };
}

export function buildReferenceAirbaseFortifications(
  p: CampAssetPalette,
  boxColliders: BoxCollider2D[],
  bulletBoxes: SolidBox3D[],
  _mirrorZ = false
): ReferenceAirbaseFortificationsHandle {
  return buildIntegratedCampStructures(p, boxColliders, bulletBoxes);
}
