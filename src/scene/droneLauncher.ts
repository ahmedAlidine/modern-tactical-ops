import * as THREE from 'three';
import { groundHeightAt } from './terrain';
import {
  AirAssetCloneHandle,
  SHAHED_CELL_HEIGHT_M,
  SHAHED_CELL_LENGTH_M,
  SHAHED_CELL_WIDTH_M,
  cloneNormalizedAirAsset,
  loadShahedTemplate,
} from './hostedAirAssets';
import {
  ExtractedAirframeRotors,
  findEmbeddedGlbRotors,
} from './glbRotorExtractor';

export interface DroneLauncherInstance {
  root: THREE.Group;
  position: THREE.Vector3;
  yaw: number;
  maxDrones: number;
  dronesRemaining: number;
  refillSecondsLeft: number;
  setDronesRemaining: (count: number) => void;
  getSlotLaunchTransform: (
    slotIndex: number,
    outPos: THREE.Vector3,
    outDir: THREE.Vector3,
    outQuat: THREE.Quaternion
  ) => void;
  update: (delta: number, elapsed: number) => void;
  dispose: () => void;
}

export interface FlyingDroneModel {
  root: THREE.Group;
  propeller: THREE.Group;
  fpvCameraMount: THREE.Object3D;
  spinRotors: (delta: number, speedRadSec: number, blurOpacity?: number) => void;
  setControlSurfaces: (leftElevonRad: number, rightElevonRad: number, rudderRad: number) => void;
  dispose: () => void;
}

function createHazardPadTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  // Reinforced concrete slab base
  ctx.fillStyle = '#474c52';
  ctx.fillRect(0, 0, 256, 256);

  // Subtle concrete grain
  for (let i = 0; i < 900; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const s = 1 + Math.random() * 2.5;
    const v = 58 + Math.floor(Math.random() * 34);
    ctx.fillStyle = `rgb(${v},${v + 2},${v + 4})`;
    ctx.fillRect(x, y, s, s);
  }

  // Yellow & black perimeter hazard stripe border
  ctx.save();
  ctx.lineWidth = 14;
  ctx.strokeStyle = '#d4a017';
  ctx.strokeRect(10, 10, 236, 236);
  ctx.strokeStyle = '#1d2024';
  ctx.setLineDash([14, 14]);
  ctx.strokeRect(10, 10, 236, 236);
  ctx.restore();

  // Tactical stencil markings
  ctx.fillStyle = 'rgba(230, 234, 240, 0.55)';
  ctx.font = 'bold 22px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('UAV LAUNCH', 128, 48);
  ctx.font = 'bold 16px monospace';
  ctx.fillText('DELTA-3', 128, 222);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Shared procedural Delta-Wing Loitering Munition Drone (approx. 2.1m length, 2.5m wingspan)
 * Oriented with NOSE pointing along -Z so lookAt / camera mount match Three.js convention.
 */
export function buildDeltaWingDroneMesh(
  trackGeo: (g: THREE.BufferGeometry) => THREE.BufferGeometry,
  trackMat: (m: THREE.Material) => THREE.Material
): { group: THREE.Group; propeller: THREE.Group; fpvMount: THREE.Object3D } {
  const group = new THREE.Group();

  const bodyMat = trackMat(
    new THREE.MeshLambertMaterial({
      color: 0x5f666c, // Tactical matte grey composite
    })
  );
  const darkCarbonMat = trackMat(
    new THREE.MeshLambertMaterial({
      color: 0x20252a,
    })
  );
  const stripeMat = trackMat(
    new THREE.MeshLambertMaterial({
      color: 0xc2410c, // High-vis orange munition band
    })
  );
  const lensMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x0b1d26,
    })
  );

  // 1. Sculpted Delta-Wing Planform (ExtrudeGeometry with subtle bevel)
  const wingShape = new THREE.Shape();
  wingShape.moveTo(0, -1.02); // Nose root (mapped to -Z after rotateX)
  wingShape.lineTo(1.22, 0.72); // Right trailing wingtip
  wingShape.lineTo(0.28, 0.88); // Right engine root
  wingShape.lineTo(-0.28, 0.88); // Left engine root
  wingShape.lineTo(-1.22, 0.72); // Left trailing wingtip
  wingShape.closePath();

  const wingGeo = trackGeo(
    new THREE.ExtrudeGeometry(wingShape, {
      depth: 0.085,
      bevelEnabled: true,
      bevelThickness: 0.02,
      bevelSize: 0.02,
      bevelSegments: 2,
    })
  );
  wingGeo.rotateX(Math.PI / 2);
  wingGeo.translate(0, 0.05, 0);
  const wingMesh = new THREE.Mesh(wingGeo, bodyMat);
  wingMesh.castShadow = false;
  wingMesh.receiveShadow = false;
  group.add(wingMesh);

  // 2. Central Cylindrical Warhead Fuselage & Tapered Nose Cone
  const fuselageGeo = trackGeo(new THREE.CylinderGeometry(0.135, 0.16, 1.55, 14));
  fuselageGeo.rotateX(Math.PI / 2);
  const fuselage = new THREE.Mesh(fuselageGeo, bodyMat);
  fuselage.position.set(0, 0.075, 0.02);
  fuselage.castShadow = false;
  group.add(fuselage);

  const noseGeo = trackGeo(new THREE.ConeGeometry(0.135, 0.44, 14));
  noseGeo.rotateX(-Math.PI / 2);
  const nose = new THREE.Mesh(noseGeo, darkCarbonMat);
  nose.position.set(0, 0.075, -0.97);
  group.add(nose);

  // FPV Optical Camera Pod at very tip of nose
  const camPod = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.052, 0.062, 0.09, 12)),
    darkCarbonMat
  );
  camPod.rotation.x = Math.PI / 2;
  camPod.position.set(0, 0.065, -1.16);
  const camLens = new THREE.Mesh(
    trackGeo(new THREE.CircleGeometry(0.042, 12)),
    lensMat
  );
  camLens.rotation.y = Math.PI;
  camLens.position.set(0, 0.065, -1.206);
  group.add(camPod, camLens);

  // Warhead orange identification stripe
  const band = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.144, 0.146, 0.11, 14)),
    stripeMat
  );
  band.rotation.x = Math.PI / 2;
  band.position.set(0, 0.075, -0.58);
  group.add(band);

  // 3. Swept Twin Wingtip Winglets (characteristic loitering munition silhouette)
  const finShape = new THREE.Shape();
  finShape.moveTo(0, 0);
  finShape.lineTo(0.42, 0);
  finShape.lineTo(0.28, 0.34);
  finShape.lineTo(0.12, 0.34);
  finShape.closePath();
  const finGeo = trackGeo(
    new THREE.ExtrudeGeometry(finShape, {
      depth: 0.022,
      bevelEnabled: false,
    })
  );
  finGeo.rotateY(-Math.PI / 2);
  for (const side of [-1, 1]) {
    const fin = new THREE.Mesh(finGeo, darkCarbonMat);
    fin.position.set(side * 1.16, 0.06, 0.36);
    fin.castShadow = false;
    group.add(fin);
  }

  // 4. Rear Pusher Motor Housing + Spinning Twin-Blade Propeller
  const motorHousing = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.095, 0.145, 0.24, 12)),
    darkCarbonMat
  );
  motorHousing.rotation.x = Math.PI / 2;
  motorHousing.position.set(0, 0.075, 0.89);
  group.add(motorHousing);

  // Empty anchor group (no procedural propeller blades — original GLB propeller is used)
  const propeller = new THREE.Group();
  propeller.position.set(0, 0.075, 1.035);
  group.add(propeller);

  // Subtle dorsal GPS dome
  const gpsDome = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.06, 0.075, 0.04, 10)),
    darkCarbonMat
  );
  gpsDome.position.set(0, 0.21, -0.1);
  group.add(gpsDome);

  // First-person FPV camera mount right ahead of the nose lens
  const fpvMount = new THREE.Object3D();
  fpvMount.position.set(0, 0.14, -1.26);
  group.add(fpvMount);

  return { group, propeller, fpvMount };
}

export function createFlyingDroneModel(): FlyingDroneModel {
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

  const wrapper = new THREE.Group();
  wrapper.name = 'flying_shahed_136_drone';
  const { group: placeholder, propeller: fallbackProp, fpvMount } = buildDeltaWingDroneMesh(
    trackGeo,
    trackMat
  );
  // Keep uniform proportions on instant delta-wing fallback while GLB loads
  placeholder.scale.setScalar(1.0);
  placeholder.position.set(0, -0.1, 0);
  fallbackProp.visible = false; // replaced by unified Shahed-136 rear pusher assembly below

  // Lift fpvMount to wrapper level so nose camera mount sits just ahead of the Shahed-136 nose
  const sharedFpvMount = new THREE.Object3D();
  sharedFpvMount.position.set(0, 0.08, -1.89);
  void fpvMount;
  wrapper.add(placeholder);
  wrapper.add(sharedFpvMount);

  // --- Shared Articulated Shahed-136 Control Surfaces (attached to wrapper so they work with GLB & fallback) ---
  const surfaceMat = trackMat(
    new THREE.MeshLambertMaterial({
      color: 0x3a4046,
    })
  );
  const hingeAccentMat = trackMat(
    new THREE.MeshLambertMaterial({
      color: 0xd96b27, // Subtle high-vis orange trailing edge / tip trim so deflections read clearly
    })
  );
  const carbonDarkMat = trackMat(
    new THREE.MeshLambertMaterial({
      color: 0x1c2026,
    })
  );

  // 1) Twin Differential Trailing-Edge Elevons (hinged at leading edge, flap trails toward +Z)
  const elevonWidth = 0.72;
  const elevonChord = 0.24;
  const elevonThick = 0.042;
  const elevonGeo = trackGeo(new THREE.BoxGeometry(elevonWidth, elevonThick, elevonChord));
  const elevonTrimGeo = trackGeo(new THREE.BoxGeometry(elevonWidth, elevonThick + 0.008, 0.045));
  const hingePinGeo = trackGeo(new THREE.CylinderGeometry(0.018, 0.018, elevonWidth + 0.04, 8));
  hingePinGeo.rotateZ(Math.PI * 0.5);

  const buildElevonPivot = (sideX: number) => {
    const pivot = new THREE.Group();
    pivot.position.set(sideX, -0.02, 1.42);
    const flap = new THREE.Mesh(elevonGeo, surfaceMat);
    flap.position.set(0, 0, elevonChord * 0.5);
    const trim = new THREE.Mesh(elevonTrimGeo, hingeAccentMat);
    trim.position.set(0, 0, elevonChord - 0.02);
    const pin = new THREE.Mesh(hingePinGeo, carbonDarkMat);
    pivot.add(pin, flap, trim);
    return pivot;
  };
  const leftElevonPivot = buildElevonPivot(-0.68);
  const rightElevonPivot = buildElevonPivot(0.68);
  wrapper.add(leftElevonPivot, rightElevonPivot);

  // 2) Twin Vertical Wingtip Fin Rudders (hinged at leading edge, pivot around local Y)
  const rudderHeight = 0.36;
  const rudderChord = 0.17;
  const rudderThick = 0.028;
  const rudderGeo = trackGeo(new THREE.BoxGeometry(rudderThick, rudderHeight, rudderChord));
  const rudderTrimGeo = trackGeo(new THREE.BoxGeometry(rudderThick + 0.008, rudderHeight, 0.036));

  const buildRudderPivot = (sideX: number) => {
    const pivot = new THREE.Group();
    pivot.position.set(sideX, 0.04, 1.32);
    const fin = new THREE.Mesh(rudderGeo, surfaceMat);
    fin.position.set(0, 0, rudderChord * 0.5);
    const trim = new THREE.Mesh(rudderTrimGeo, hingeAccentMat);
    trim.position.set(0, 0, rudderChord - 0.018);
    pivot.add(fin, trim);
    return pivot;
  };
  const leftRudderPivot = buildRudderPivot(-1.22);
  const rightRudderPivot = buildRudderPivot(1.22);
  wrapper.add(leftRudderPivot, rightRudderPivot);

  // Empty rear propeller anchor (ZERO procedural blades or blur discs — uses original GLB propeller only)
  const rearPropGroup = new THREE.Group();
  rearPropGroup.position.set(0, 0.0, 1.79);
  wrapper.add(rearPropGroup);

  let disposed = false;
  let glbHandle: AirAssetCloneHandle | null = null;
  let embeddedRotors: ExtractedAirframeRotors | null = null;

  void loadShahedTemplate().then((template) => {
    if (disposed || !template) return;
    const cloned = cloneNormalizedAirAsset(template);
    // Center vertically around fuselage axis so pitch/roll bank smoothly in flight
    cloned.group.position.set(0, -0.275, 0);

    // Bind ONLY the original embedded GLB rear pusher propeller pivot
    embeddedRotors = findEmbeddedGlbRotors(cloned.group);

    glbHandle = cloned;
    placeholder.visible = false;
    wrapper.add(cloned.group);
  });

  const spinRotors = (delta: number, speedRadSec: number, _blurOpacity?: number) => {
    if (!embeddedRotors) return;
    const step = delta * speedRadSec;
    for (let i = 0; i < embeddedRotors.pusherProps.length; i++) {
      embeddedRotors.pusherProps[i].rotation.z += step;
    }
  };

  const setControlSurfaces = (
    leftElevonRad: number,
    rightElevonRad: number,
    rudderRad: number
  ) => {
    // Trailing edge extends along +Z, so negative rotation.x raises the trailing edge UP
    leftElevonPivot.rotation.x = -leftElevonRad;
    rightElevonPivot.rotation.x = -rightElevonRad;
    // Positive rotation.y moves trailing edge toward +X (right turn)
    leftRudderPivot.rotation.y = rudderRad;
    rightRudderPivot.rotation.y = rudderRad;
  };

  return {
    root: wrapper,
    propeller: rearPropGroup,
    fpvCameraMount: sharedFpvMount,
    spinRotors,
    setControlSurfaces,
    dispose: () => {
      disposed = true;
      embeddedRotors = null;
      if (glbHandle) {
        wrapper.remove(glbHandle.group);
        glbHandle.dispose();
        glbHandle = null;
      }
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      texs.forEach((t) => t.dispose());
    },
  };
}

/**
 * Creates the full-scale 8×8 tactical Shahed-136 Mobile Multi-Tier Launch Platform
 * matching the reference photo and exact blueprint dimensions:
 * - Drone: 3.5m length × 2.5m wingspan × 0.55m height (hosted shahed-136.glb)
 * - Launch rack cell: 3.8m length × 2.7m width × 0.75m tier height (2 bays × 3 tiers = 6 cells)
 */
export function createDroneLauncher(
  worldX: number,
  worldZ: number,
  yaw: number
): DroneLauncherInstance {
  const root = new THREE.Group();
  root.name = 'shahed_136_launcher_8x8';
  const baseY = groundHeightAt(worldX, worldZ);
  root.position.set(worldX, baseY, worldZ);
  root.rotation.y = yaw;

  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const texs: THREE.Texture[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => { geos.push(g); return g; };
  const trackMat = <T extends THREE.Material>(m: T): T => { mats.push(m); return m; };

  // Authentic desert-tan tactical military palette matching reference photo
  const tanArmorMat = trackMat(new THREE.MeshLambertMaterial({ color: 0xc4ab82 }));
  const tanFrameMat = trackMat(new THREE.MeshLambertMaterial({ color: 0xb19972 }));
  const tanDarkMat = trackMat(new THREE.MeshLambertMaterial({ color: 0x8a7757 }));
  const chassisDarkMat = trackMat(new THREE.MeshLambertMaterial({ color: 0x3b3831 }));
  const rubberTireMat = trackMat(new THREE.MeshLambertMaterial({ color: 0x222324 }));
  const wheelHubMat = trackMat(new THREE.MeshLambertMaterial({ color: 0xa7906c }));
  const apuOliveMat = trackMat(new THREE.MeshLambertMaterial({ color: 0x5c6048 }));
  const glassMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x2a3b47, roughness: 0.2, metalness: 0.6 }));
  const railAlloyMat = trackMat(new THREE.MeshLambertMaterial({ color: 0x7b7468 }));
  const pistonChromeMat = trackMat(new THREE.MeshLambertMaterial({ color: 0xd8dce0 }));
  const taillightMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xd93829 }));
  const headlightMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xfff3cf }));
  const amberStrobeMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xf59e0b }));
  const beaconMat = trackMat(new THREE.MeshLambertMaterial({
    color: 0x22c55e,
    emissive: 0x16a34a,
    emissiveIntensity: 1.15,
  }));

  // Helper to place a bar cleanly between two 3D points (for braces & hydraulic cylinders)
  const addStrut = (
    parent: THREE.Object3D,
    a: THREE.Vector3,
    b: THREE.Vector3,
    radius: number,
    mat: THREE.Material,
    radialSegs = 8
  ) => {
    const dir = new THREE.Vector3().subVectors(b, a);
    const len = dir.length();
    if (len < 0.01) return;
    const mesh = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(radius, radius, len, radialSegs)), mat);
    mesh.position.copy(a).addScaledVector(dir, 0.5);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    parent.add(mesh);
    return mesh;
  };

  // 1. Reinforced Concrete Hazard Pad sized for the 10.2m × 2.7m 8×8 truck
  const padH = 0.16;
  const padTex = createHazardPadTexture();
  texs.push(padTex);
  const padMat = trackMat(new THREE.MeshLambertMaterial({ map: padTex }));
  const pad = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(5.2, padH, 12.6)), padMat);
  pad.position.set(0, padH * 0.5, 0);
  root.add(pad);

  // 2. Heavy 8×8 Tactical Truck Chassis & Wheels (all 8 tires resting flush on y = padH)
  const wheelRadius = 0.62;
  const wheelWidth = 0.44;
  const wheelY = padH + wheelRadius;
  const axleZs = [-3.85, -2.30, 1.55, 3.10];

  const tireGeo = trackGeo(new THREE.CylinderGeometry(wheelRadius, wheelRadius, wheelWidth, 16));
  tireGeo.rotateZ(Math.PI * 0.5);
  const hubGeo = trackGeo(new THREE.CylinderGeometry(wheelRadius * 0.52, wheelRadius * 0.52, wheelWidth + 0.04, 12));
  hubGeo.rotateZ(Math.PI * 0.5);
  const lugGeo = trackGeo(new THREE.CylinderGeometry(0.18, 0.22, wheelWidth + 0.09, 8));
  lugGeo.rotateZ(Math.PI * 0.5);

  for (const az of axleZs) {
    for (const side of [-1, 1]) {
      const wx = side * 1.18;
      const tire = new THREE.Mesh(tireGeo, rubberTireMat);
      tire.position.set(wx, wheelY, az);
      const hub = new THREE.Mesh(hubGeo, wheelHubMat);
      hub.position.set(wx, wheelY, az);
      const lug = new THREE.Mesh(lugGeo, chassisDarkMat);
      lug.position.set(wx, wheelY, az);
      root.add(tire, hub, lug);
    }
    const axleBeam = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.3, 0.22, 0.22)), chassisDarkMat);
    axleBeam.position.set(0, wheelY, az);
    root.add(axleBeam);
  }

  // Main twin steel chassis frame rails
  for (const sx of [-0.52, 0.52]) {
    const rail = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.24, 0.34, 9.8)), chassisDarkMat);
    rail.position.set(sx, 1.24, 0.05);
    root.add(rail);
  }

  // Underbody fuel tanks & compressed air cylinders between axles 2 and 3
  for (const side of [-1, 1]) {
    const tank = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.62, 0.52, 1.45)), tanDarkMat);
    tank.position.set(side * 1.02, 1.08, -0.35);
    root.add(tank);
    for (const oz of [-1.25, 0.58]) {
      const airTank = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.12, 0.12, 0.55, 8)), chassisDarkMat);
      airTank.rotation.z = Math.PI * 0.5;
      airTank.position.set(side * 1.08, 0.96, oz);
      root.add(airTank);
    }
  }

  // 3. Armored Flat-Front Desert Cab (Z = -4.95 .. -2.95)
  const cabBody = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.54, 1.98, 2.02)), tanArmorMat);
  cabBody.position.set(0, 2.42, -3.96);
  root.add(cabBody);

  // Armored sloped nose visor + front heavy bumper + headlights
  const bumper = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.68, 0.48, 0.42)), tanDarkMat);
  bumper.position.set(0, 1.38, -5.02);
  root.add(bumper);
  for (const side of [-1, 1]) {
    const hl = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.32, 0.16, 0.06)), headlightMat);
    hl.position.set(side * 0.92, 1.42, -5.24);
    root.add(hl);
    // Side mirror bracket
    const mirror = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.12, 0.44, 0.18)), chassisDarkMat);
    mirror.position.set(side * 1.44, 2.68, -4.55);
    root.add(mirror);
    // Door glass
    const sideWin = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.06, 0.62, 0.96)), glassMat);
    sideWin.position.set(side * 1.27, 2.74, -4.18);
    root.add(sideWin);
  }
  // Armored split windshield
  for (const side of [-1, 1]) {
    const ws = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.98, 0.62, 0.08)), glassMat);
    ws.position.set(side * 0.54, 2.76, -4.98);
    root.add(ws);
  }
  // Roof hatch & amber beacon strobe
  const hatch = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.72, 0.12, 0.72)), tanFrameMat);
  hatch.position.set(0.35, 3.45, -3.72);
  const strobe = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.08, 0.09, 0.18, 10)), amberStrobeMat);
  strobe.position.set(-0.55, 3.50, -3.65);
  // Vertical exhaust snorkel behind cab
  const exhaust = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.09, 0.11, 2.25, 10)), chassisDarkMat);
  exhaust.position.set(-1.32, 2.55, -3.02);
  root.add(hatch, strobe, exhaust);

  // 4. Generator / APU Equipment Cage behind Cab (Z = -2.85 .. -1.05)
  const apuBox = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.15, 1.08, 1.55)), tanFrameMat);
  apuBox.position.set(0, 2.02, -1.96);
  const apuEngine = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.92, 0.78, 0.85)), apuOliveMat);
  apuEngine.position.set(-0.42, 2.02, -1.98);
  const ctrlPanel = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.68, 0.62, 0.42)), tanDarkMat);
  ctrlPanel.position.set(0.72, 2.10, -1.42);
  const statusLed = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.28, 0.08, 0.04)), beaconMat);
  statusLed.position.set(0.72, 2.28, -1.20);
  // Spare wheel stowed upright behind cab
  const spareTire = new THREE.Mesh(tireGeo, rubberTireMat);
  spareTire.position.set(0, 2.86, -2.62);
  spareTire.rotation.y = Math.PI * 0.5;
  spareTire.scale.setScalar(0.88);
  root.add(apuBox, apuEngine, ctrlPanel, statusLed, spareTire);

  // 5. Heavy Reinforced Rear Flatbed Deck (Z = -1.0 .. +5.05)
  const deckY = 1.48;
  const deck = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.74, 0.22, 6.08)), tanArmorMat);
  deck.position.set(0, deckY, 2.02);
  root.add(deck);
  // Rear underride bumper & taillights
  const rearBar = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.68, 0.24, 0.22)), tanDarkMat);
  rearBar.position.set(0, 0.92, 5.02);
  root.add(rearBar);
  for (const side of [-1, 1]) {
    const tl = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.36, 0.14, 0.06)), taillightMat);
    tl.position.set(side * 1.04, 1.32, 5.08);
    root.add(tl);
    // Rear mudguard fenders
    const fender = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.56, 0.08, 3.0)), tanDarkMat);
    fender.position.set(side * 1.18, 1.36, 2.32);
    root.add(fender);
  }

  // 4 Deployed Hydraulic Outrigger Stabilizer Jacks grounded flush on y = padH
  for (const oz of [-1.72, 4.18]) {
    for (const side of [-1, 1]) {
      const ox = side * 1.56;
      const outArm = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.45, 0.20, 0.26)), tanDarkMat);
      outArm.position.set(side * 1.35, 1.36, oz);
      const jackBody = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.095, 0.105, 0.85, 10)), tanDarkMat);
      jackBody.position.set(ox, 1.02, oz);
      const jackRod = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.065, 0.065, 0.56, 8)), pistonChromeMat);
      jackRod.position.set(ox, padH + 0.30, oz);
      const footPad = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.24, 0.28, 0.08, 12)), tanFrameMat);
      footPad.position.set(ox, padH + 0.04, oz);
      root.add(outArm, jackBody, jackRod, footPad);
    }
  }

  // 6. Elevated Multi-Tier Steel Lattice Launch Rack (EXACT BLUEPRINT DIMENSIONS!)
  //    2 longitudinal bays (2 × 3.8m = 7.6m) × 1 width (2.7m) × 3 vertical tiers (3 × 0.75m = 2.25m)
  const cellL = SHAHED_CELL_LENGTH_M; // 3.8m
  const cellW = SHAHED_CELL_WIDTH_M;  // 2.7m
  const cellH = SHAHED_CELL_HEIGHT_M; // 0.75m
  const totalL = cellL * 2;           // 7.6m
  const totalH = cellH * 3;           // 2.25m
  const halfW = cellW * 0.5;          // 1.35m

  const rackPivot = new THREE.Group();
  rackPivot.position.set(0, deckY + 0.18, 4.10);
  const LAUNCH_ELEVATION = 0.305; // ~17.5 degrees skyward tilt toward -Z (matching photo)
  rackPivot.rotation.x = LAUNCH_ELEVATION;
  root.add(rackPivot);

  // Rear flatbed pivot brackets
  for (const sx of [-1.05, 1.05]) {
    const brk = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.22, 0.36, 0.42)), tanDarkMat);
    brk.position.set(sx, deckY + 0.18, 4.10);
    root.add(brk);
  }

  const tubeT = 0.085;
  // 6 vertical posts (front, center divider, rear × left/right)
  for (const sz of [0, -cellL, -totalL]) {
    for (const sx of [-halfW, halfW]) {
      const post = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(tubeT, totalH + tubeT, tubeT)), tanFrameMat);
      post.position.set(sx, totalH * 0.5, sz);
      rackPivot.add(post);
    }
  }
  // 4 tier levels: longitudinal side beams + transverse cross-beams + inner launch guide rails
  for (let t = 0; t <= 3; t++) {
    const ty = t * cellH;
    for (const sx of [-halfW, halfW]) {
      const longBeam = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(tubeT, tubeT, totalL + tubeT)), tanFrameMat);
      longBeam.position.set(sx, ty, -totalL * 0.5);
      rackPivot.add(longBeam);
    }
    for (const sz of [0, -cellL, -totalL]) {
      const crossBeam = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(cellW + tubeT, tubeT, tubeT)), tanFrameMat);
      crossBeam.position.set(0, ty, sz);
      rackPivot.add(crossBeam);
    }
    if (t < 3) {
      // Twin inner launch guide rails running along the floor of each cell tier
      for (const rx of [-0.36, 0.36]) {
        const gRail = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.06, 0.06, totalL - 0.12)), railAlloyMat);
        gRail.position.set(rx, ty + 0.05, -totalL * 0.5);
        rackPivot.add(gRail);
      }
      // Subtle diagonal side bracing struts on rear & front bays
      for (const sx of [-halfW, halfW]) {
        addStrut(
          rackPivot,
          new THREE.Vector3(sx, ty, 0),
          new THREE.Vector3(sx, ty + cellH, -cellL * 0.32),
          0.028,
          tanDarkMat,
          6
        );
        addStrut(
          rackPivot,
          new THREE.Vector3(sx, ty, -cellL),
          new THREE.Vector3(sx, ty + cellH, -cellL - cellL * 0.32),
          0.028,
          tanDarkMat,
          6
        );
      }
    }
  }

  // Twin Hydraulic Lifting Cylinders linking Flatbed Deck -> Elevated Rack Underside
  root.updateMatrixWorld(true);
  for (const px of [-0.95, 0.95]) {
    const startPt = new THREE.Vector3(px, deckY + 0.12, 0.72);
    const localEnd = new THREE.Vector3(px, 0.0, -3.55);
    const endPt = localEnd.clone().applyMatrix4(rackPivot.matrix);
    const midPt = startPt.clone().lerp(endPt, 0.58);
    addStrut(root, startPt, midPt, 0.115, tanDarkMat, 12);
    addStrut(root, midPt.clone().lerp(startPt, 0.12), endPt, 0.068, pistonChromeMat, 10);
  }

  // 7. Six Loaded Hosted Shahed-136 GLB Drones inside the exact 2×3 cell grid!
  //    Each cell: 3.8m × 2.7m × 0.75m | Each Shahed: 3.5m × 2.5m × 0.55m
  const slotDefs: ReadonlyArray<{ tier: number; bayZ: number; offsetX: number }> = [
    { tier: 0, bayZ: -cellL * 0.5, offsetX: 0.0 },
    { tier: 0, bayZ: -cellL * 1.5, offsetX: 0.0 },
    { tier: 1, bayZ: -cellL * 0.5, offsetX: 0.0 },
    { tier: 1, bayZ: -cellL * 1.5, offsetX: 0.0 },
    { tier: 2, bayZ: -cellL * 0.5, offsetX: 0.0 },
    { tier: 2, bayZ: -cellL * 1.5, offsetX: 0.0 },
  ];

  const MAX_DRONES = slotDefs.length; // 6
  const slotDrones: THREE.Group[] = [];
  const slotLaunchOrigins: THREE.Object3D[] = [];
  const slotGlbHandles: AirAssetCloneHandle[] = [];
  let launcherDisposed = false;

  for (let i = 0; i < MAX_DRONES; i++) {
    const s = slotDefs[i];
    const sy = s.tier * cellH + 0.09;

    const launchAnchor = new THREE.Object3D();
    launchAnchor.position.set(s.offsetX, sy + 0.28, s.bayZ);
    rackPivot.add(launchAnchor);
    slotLaunchOrigins.push(launchAnchor);

    const slotHolder = new THREE.Group();
    slotHolder.position.set(s.offsetX, sy, s.bayZ);
    rackPivot.add(slotHolder);

    // Lightweight instant delta-wing placeholder (uniform scale) while GLB loads
    const { group: placeholder } = buildDeltaWingDroneMesh(trackGeo, trackMat);
    placeholder.scale.setScalar(1.0);
    placeholder.position.set(0, 0.08, 0);
    slotHolder.add(placeholder);
    slotDrones.push(slotHolder);
  }

  // Pull the real hosted Shahed-136 GLB and swap all 6 cells to exact blueprint dimensions!
  void loadShahedTemplate().then((template) => {
    if (launcherDisposed || !template) return;
    for (let i = 0; i < slotDrones.length; i++) {
      const slotHolder = slotDrones[i];
      const fallback = slotHolder.children[0];
      if (fallback) fallback.visible = false;
      const cloned = cloneNormalizedAirAsset(template);
      slotHolder.add(cloned.group);
      slotGlbHandles.push(cloned);
    }
  });

  const _tmpForward = new THREE.Vector3();
  const state: DroneLauncherInstance = {
    root,
    position: new THREE.Vector3(worldX, baseY, worldZ),
    yaw,
    maxDrones: MAX_DRONES,
    dronesRemaining: MAX_DRONES,
    refillSecondsLeft: 0,
    setDronesRemaining: (count: number) => {
      const clamped = Math.max(0, Math.min(MAX_DRONES, count));
      state.dronesRemaining = clamped;
      for (let i = 0; i < MAX_DRONES; i++) {
        slotDrones[i].visible = i < clamped;
      }
      if (clamped > 0) {
        beaconMat.color.setHex(0x22c55e);
        beaconMat.emissive.setHex(0x16a34a);
      } else {
        beaconMat.color.setHex(0xf59e0b);
        beaconMat.emissive.setHex(0xd97706);
      }
    },
    getSlotLaunchTransform: (slotIndex, outPos, outDir, outQuat) => {
      root.updateMatrixWorld(true);
      const anchor = slotLaunchOrigins[Math.max(0, Math.min(MAX_DRONES - 1, slotIndex))];
      anchor.getWorldPosition(outPos);
      anchor.getWorldQuaternion(outQuat);
      _tmpForward.set(0, 0, -1).applyQuaternion(outQuat).normalize();
      outDir.copy(_tmpForward);
    },
    update: (delta: number, elapsed: number) => {
      // Subtle pulsing amber strobe atop armored cab
      const strobeOn = Math.sin(elapsed * 6.5) > 0.25;
      amberStrobeMat.color.setHex(strobeOn ? 0xffb321 : 0x6e470b);

      if (state.dronesRemaining === 0) {
        if (state.refillSecondsLeft <= 0) {
          state.refillSecondsLeft = 30;
        }
        state.refillSecondsLeft = Math.max(0, state.refillSecondsLeft - delta);
        if (state.refillSecondsLeft <= 0) {
          state.setDronesRemaining(MAX_DRONES);
        }
      }
    },
    dispose: () => {
      launcherDisposed = true;
      for (let i = 0; i < slotGlbHandles.length; i++) {
        slotGlbHandles[i].dispose();
      }
      slotGlbHandles.length = 0;
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      texs.forEach((t) => t.dispose());
    },
  };

  return state;
}
