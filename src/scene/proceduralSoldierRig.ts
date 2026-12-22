import * as THREE from 'three';
import { UNIFORM_COLORS, normalizeUniformColorId } from '../multiplayer/roomLogic';
import { UniformColorId } from '../types/controls';
import { getDesertSoldierPbrLibrary } from './desertCamoPbr';

/**
 * Procedural Low-Poly Tactical Soldier Rig (Exact 1.85m Metric Height, Boots Flat at Y = 0.00).
 * Reference Sheet Landmarks: Knees 0.50m | Belt/Waist 1.00m | Shoulders ~1.50m | Helmet Crest 1.85m.
 * Coordinate space: -Z forward, +X right, +Y up.
 * Matches the stylized low-poly desert aesthetic of the 22 weapons and the Humvee.
 *
 * Attachment Nodes:
 *   - Spine2 -> WeaponAnchor (upright horizontal World-Forward weapon mount)
 *   - Spine2 -> RightShoulderLauncherMount (right shoulder clearance mount for RPG-7 / Javelin)
 *   - RightHand -> RightHandGrip (exact palm contact center, 0.068m forward of wrist)
 *   - LeftHand -> LeftHandGrip (exact palm contact center, 0.068m forward of wrist)
 */

export const PROCEDURAL_SOLDIER_HEIGHT_M = 1.85;
export const PROCEDURAL_DESERT_CAMO_PRIMARY = 0x8c7a5b;
export const PROCEDURAL_DESERT_CAMO_SECONDARY = 0x5c523e;
export const PROCEDURAL_SOLDIER_ROUGHNESS = 0.85;
export const PROCEDURAL_PALM_CENTER_DIST_M = 0.068;

export interface ProceduralHandRig {
  wrist: THREE.Group;
  gripNode: THREE.Group;
  fingersPivot: THREE.Group;
  fingersTipPivot: THREE.Group;
  thumbPivot: THREE.Group;
  thumbTipPivot: THREE.Group;
  setCurl: (fingerRad: number, thumbRad: number) => void;
}

export interface ProceduralSoldierRig {
  root: THREE.Group;
  hips: THREE.Group;
  spine: THREE.Group;
  spine2: THREE.Group;
  neck: THREE.Group;
  head: THREE.Group;
  leftShoulder: THREE.Group;
  leftArm: THREE.Group;
  leftForeArm: THREE.Group;
  leftHand: ProceduralHandRig;
  rightShoulder: THREE.Group;
  rightArm: THREE.Group;
  rightForeArm: THREE.Group;
  rightHand: ProceduralHandRig;
  leftUpLeg: THREE.Group;
  leftLeg: THREE.Group;
  leftFoot: THREE.Group;
  rightUpLeg: THREE.Group;
  rightLeg: THREE.Group;
  rightFoot: THREE.Group;
  weaponAnchor: THREE.Group;
  rightShoulderLauncherMount: THREE.Group;
  armorGroup: THREE.Group;
  backpackGroup: THREE.Group;
  headHideGroup: THREE.Group;
  upperArmLenM: number;
  foreArmLenM: number;
  thighLenM: number;
  shinLenM: number;
  hipsRestY: number;
  setUniformColor: (colorId: UniformColorId) => void;
  setEquipment: (hasArmor: boolean, hasBackpack: boolean) => void;
  setHeadVisible: (visible: boolean) => void;
  dispose: () => void;
}

function getCamoPalette(colorId: UniformColorId) {
  const id = normalizeUniformColorId(colorId);
  if (id === 'desert') {
    return {
      primary: 0x8c7a5b,
      secondary: 0x5c523e,
      highlight: 0xa29070,
      shadow: 0x4b4232,
      vest: 0x5c523e,
      vestDark: 0x453d2e,
      helmet: 0x5c523e,
      goggleStrap: 0x3f392e,
      boots: 0x4f4232,
    };
  }
  const base = UNIFORM_COLORS.find((u) => u.id === id) ?? UNIFORM_COLORS[0];
  const c = new THREE.Color(base.suitHex);
  const darker = new THREE.Color(base.armorHex ?? base.pouchHex);
  const lighter = c.clone().lerp(new THREE.Color(0xc8bfa8), 0.16);
  const deep = darker.clone().multiplyScalar(0.72);
  return {
    primary: c.getHex(),
    secondary: darker.getHex(),
    highlight: lighter.getHex(),
    shadow: deep.getHex(),
    vest: new THREE.Color(base.armorHex).getHex(),
    vestDark: new THREE.Color(base.pouchHex).getHex(),
    helmet: new THREE.Color(base.helmetHex).getHex(),
    goggleStrap: 0x2f2c27,
    boots: 0x3b3329,
  };
}

function createDesertCamoTexture(
  palette: ReturnType<typeof getCamoPalette>
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext?.('2d');
  if (!ctx) return null;

  const toHex = (n: number) => `#${n.toString(16).padStart(6, '0')}`;
  ctx.fillStyle = toHex(palette.primary);
  ctx.fillRect(0, 0, 256, 256);

  // Crisp low-poly geometric desert splinter camo blotches (deterministic PRNG)
  let seed = 4219;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const shades = [palette.secondary, palette.highlight, palette.shadow, palette.secondary];
  for (let i = 0; i < 48; i++) {
    ctx.fillStyle = toHex(shades[i % shades.length]);
    const cx = rand() * 256;
    const cy = rand() * 256;
    const rx = 16 + rand() * 34;
    const ry = 10 + rand() * 24;
    const sides = 5 + Math.floor(rand() * 3);
    ctx.beginPath();
    for (let s = 0; s < sides; s++) {
      const a = (s / sides) * Math.PI * 2 + rand() * 0.4;
      const rMod = 0.65 + rand() * 0.55;
      const px = cx + Math.cos(a) * rx * rMod;
      const py = cy + Math.sin(a) * ry * rMod;
      if (s === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    if (typeof ctx.closePath === 'function') ctx.closePath();
    ctx.fill();
  }

  // Subtle fabric weave lines
  ctx.strokeStyle = 'rgba(0,0,0,0.06)';
  ctx.lineWidth = 1;
  for (let y = 0; y < 256; y += 8) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(256, y);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1.5, 1.5);
  tex.needsUpdate = true;
  return tex;
}

export function createProceduralSoldierRig(
  initialUniform: UniformColorId = 'desert'
): ProceduralSoldierRig {
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  let camoTexture: THREE.CanvasTexture | null = null;

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  const initNormalized = normalizeUniformColorId(initialUniform);
  const initPalette = getCamoPalette(initNormalized);
  const desertLib = getDesertSoldierPbrLibrary();
  const isInitialDesert = initNormalized === 'desert';
  let ownedCamoTexture: THREE.CanvasTexture | null = null;
  if (!(isInitialDesert && desertLib)) {
    ownedCamoTexture = createDesertCamoTexture(initPalette);
  }
  camoTexture = isInitialDesert && desertLib ? desertLib.uniform.albedoMap : ownedCamoTexture;

  // Core matte tactical PBR materials (roughness: 0.85 per desert camo spec)
  const uniformMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: camoTexture ? 0xffffff : initPalette.primary,
      map: camoTexture,
      normalMap: desertLib ? desertLib.uniform.normalMap : null,
      roughnessMap: desertLib ? desertLib.uniform.roughnessMap : null,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughness: PROCEDURAL_SOLDIER_ROUGHNESS,
      metalness: 0.04,
      envMapIntensity: 0.32,
      flatShading: !desertLib,
    })
  );
  const uniformAccentMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: initPalette.secondary,
      normalMap: desertLib ? desertLib.vest.normalMap : null,
      roughnessMap: desertLib ? desertLib.vest.roughnessMap : null,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughness: PROCEDURAL_SOLDIER_ROUGHNESS,
      metalness: 0.05,
      envMapIntensity: 0.34,
      flatShading: !desertLib,
    })
  );
  const vestMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: initPalette.vest,
      normalMap: desertLib ? desertLib.vest.normalMap : null,
      roughnessMap: desertLib ? desertLib.vest.roughnessMap : null,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughness: PROCEDURAL_SOLDIER_ROUGHNESS,
      metalness: 0.07,
      envMapIntensity: 0.36,
      flatShading: !desertLib,
    })
  );
  const vestDarkMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: initPalette.vestDark,
      normalMap: desertLib ? desertLib.vest.normalMap : null,
      roughnessMap: desertLib ? desertLib.vest.roughnessMap : null,
      normalScale: new THREE.Vector2(0.9, 0.9),
      roughness: 0.86,
      metalness: 0.09,
      envMapIntensity: 0.36,
      flatShading: !desertLib,
    })
  );
  const helmetMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: initPalette.helmet,
      normalMap: desertLib ? desertLib.helmet.normalMap : null,
      roughnessMap: desertLib ? desertLib.helmet.roughnessMap : null,
      normalScale: new THREE.Vector2(0.72, 0.72),
      roughness: 0.82,
      metalness: 0.1,
      envMapIntensity: 0.44,
      flatShading: !desertLib,
    })
  );
  const strapMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: initPalette.goggleStrap,
      normalMap: desertLib ? desertLib.vest.normalMap : null,
      normalScale: new THREE.Vector2(0.65, 0.65),
      roughness: 0.88,
      metalness: 0.05,
      flatShading: !desertLib,
    })
  );
  const gearDarkMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x33302b,
      normalMap: desertLib ? desertLib.vest.normalMap : null,
      normalScale: new THREE.Vector2(0.6, 0.6),
      roughness: 0.8,
      metalness: 0.18,
      flatShading: !desertLib,
    })
  );
  const metalMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x2a2d30,
      roughness: 0.48,
      metalness: 0.62,
      flatShading: true,
    })
  );
  const lensMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1a2630,
      roughness: 0.22,
      metalness: 0.45,
      flatShading: true,
    })
  );
  const bootMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: initPalette.boots,
      normalMap: desertLib ? desertLib.boots.normalMap : null,
      roughnessMap: desertLib ? desertLib.boots.roughnessMap : null,
      normalScale: new THREE.Vector2(0.8, 0.8),
      roughness: 0.86,
      metalness: 0.1,
      envMapIntensity: 0.46,
      flatShading: !desertLib,
    })
  );
  const skinMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xc59b7c,
      roughness: 0.82,
      metalness: 0.02,
      flatShading: true,
    })
  );
  const eyeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x201c18,
      roughness: 0.6,
      metalness: 0.05,
      flatShading: true,
    })
  );

  const mkMesh = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    name?: string
  ): THREE.Mesh => {
    const m = new THREE.Mesh(trackGeo(geo), mat);
    if (name) m.name = name;
    m.castShadow = false;
    m.receiveShadow = false;
    m.userData.ignoreRaycast = true;
    return m;
  };

  // Root hierarchy (-Z forward, +X right, +Y up)
  const root = new THREE.Group();
  root.name = 'proceduralTacticalSoldier';
  root.userData.ignoreRaycast = true;

  const hipsRestY = 0.96;
  const hips = new THREE.Group();
  hips.name = 'Hips';
  hips.position.set(0, hipsRestY, 0);
  root.add(hips);

  // Pelvis block + heavy utility belt centered right around 1.00m landmark
  const pelvis = mkMesh(new THREE.BoxGeometry(0.32, 0.148, 0.205), uniformMat, 'Pelvis');
  pelvis.position.set(0, 0.01, 0);
  hips.add(pelvis);

  const belt = mkMesh(new THREE.BoxGeometry(0.345, 0.052, 0.228), gearDarkMat, 'UtilityBelt');
  belt.position.set(0, 0.046, 0);
  hips.add(belt);

  const buckle = mkMesh(new THREE.BoxGeometry(0.074, 0.056, 0.03), metalMat, 'BeltBuckle');
  buckle.position.set(0, 0.046, -0.116);
  hips.add(buckle);

  // Side hip utility pouches
  const hipPouchL = mkMesh(new THREE.BoxGeometry(0.06, 0.098, 0.095), vestDarkMat, 'HipPouchL');
  hipPouchL.position.set(-0.19, 0.022, -0.01);
  const hipPouchR = mkMesh(new THREE.BoxGeometry(0.06, 0.088, 0.086), vestDarkMat, 'HipPouchR');
  hipPouchR.position.set(0.19, 0.026, 0.01);
  hips.add(hipPouchL, hipPouchR);

  // Lower Spine
  const spine = new THREE.Group();
  spine.name = 'Spine';
  spine.position.set(0, 0.09, 0);
  hips.add(spine);

  const abdomen = mkMesh(new THREE.BoxGeometry(0.312, 0.192, 0.2), uniformMat, 'Abdomen');
  abdomen.position.set(0, 0.098, 0);
  spine.add(abdomen);

  // Upper Chest (Spine2)
  const spine2 = new THREE.Group();
  spine2.name = 'Spine2';
  spine2.position.set(0, 0.215, 0); // World Y = 0.960 + 0.090 + 0.215 = 1.265m
  spine.add(spine2);

  // Broad bulky upper torso matching reference infantry sheet
  const chest = mkMesh(new THREE.BoxGeometry(0.405, 0.268, 0.228), uniformMat, 'Chest');
  chest.position.set(0, 0.112, 0);
  spine2.add(chest);

  const chestCollar = mkMesh(
    new THREE.CylinderGeometry(0.096, 0.116, 0.058, 8),
    uniformAccentMat,
    'ShirtCollar'
  );
  chestCollar.position.set(0, 0.248, 0);
  spine2.add(chestCollar);

  // ---- TACTICAL COMBAT VEST (Heavy Plate Carrier + Mag Pouches + Radio + Shoulder Straps) ----
  const armorGroup = new THREE.Group();
  armorGroup.name = 'TacticalVestGroup';
  spine2.add(armorGroup);

  const frontPlate = mkMesh(new THREE.BoxGeometry(0.326, 0.27, 0.066), vestMat, 'VestFrontPlate');
  frontPlate.position.set(0, 0.098, -0.118);
  const frontBevel = mkMesh(new THREE.BoxGeometry(0.276, 0.06, 0.056), vestDarkMat, 'VestUpperPanel');
  frontBevel.position.set(0, 0.194, -0.132);
  frontBevel.rotation.x = 0.28;
  const backPlate = mkMesh(new THREE.BoxGeometry(0.326, 0.275, 0.06), vestMat, 'VestBackPlate');
  backPlate.position.set(0, 0.098, 0.116);

  const cummerbundL = mkMesh(new THREE.BoxGeometry(0.06, 0.158, 0.262), vestDarkMat, 'CummerbundL');
  cummerbundL.position.set(-0.188, 0.032, 0);
  const cummerbundR = mkMesh(new THREE.BoxGeometry(0.06, 0.158, 0.262), vestDarkMat, 'CummerbundR');
  cummerbundR.position.set(0.188, 0.032, 0);

  const strapL = mkMesh(new THREE.BoxGeometry(0.078, 0.05, 0.248), vestDarkMat, 'VestStrapL');
  strapL.position.set(-0.142, 0.244, 0);
  const strapR = mkMesh(new THREE.BoxGeometry(0.078, 0.05, 0.248), vestDarkMat, 'VestStrapR');
  strapR.position.set(0.142, 0.244, 0);

  // Subtle low-profile chest collar guard
  const neckGuard = mkMesh(
    new THREE.CylinderGeometry(0.122, 0.138, 0.046, 8, 1, true, Math.PI * 0.2, Math.PI * 1.6),
    vestDarkMat,
    'NeckGuard'
  );
  neckGuard.position.set(0, 0.25, 0.005);

  // Velcro morale patch strip on chest front
  const velcroPatch = mkMesh(new THREE.BoxGeometry(0.126, 0.046, 0.014), strapMat, 'ChestPatch');
  velcroPatch.position.set(0.02, 0.178, -0.156);

  // 3 Heavy Front Rifle Magazine Pouches + flaps
  for (let i = -1; i <= 1; i++) {
    const pouch = mkMesh(new THREE.BoxGeometry(0.076, 0.132, 0.058), vestDarkMat, `MagPouch_${i + 1}`);
    pouch.position.set(i * 0.092, 0.032, -0.164);
    const flap = mkMesh(new THREE.BoxGeometry(0.08, 0.05, 0.062), uniformAccentMat, `MagFlap_${i + 1}`);
    flap.position.set(i * 0.092, 0.084, -0.166);
    armorGroup.add(pouch, flap);
  }

  // Tactical radio + antenna on upper-left chest
  const radioBody = mkMesh(new THREE.BoxGeometry(0.05, 0.104, 0.044), gearDarkMat, 'RadioBody');
  radioBody.position.set(-0.135, 0.164, -0.146);
  const radioAntenna = mkMesh(new THREE.CylinderGeometry(0.0045, 0.0065, 0.17, 6), metalMat, 'RadioAntenna');
  radioAntenna.position.set(-0.142, 0.27, -0.146);
  radioAntenna.rotation.z = 0.08;

  // Smoke grenade pouch on front right
  const grenade = mkMesh(new THREE.CylinderGeometry(0.025, 0.025, 0.096, 7), uniformAccentMat, 'SmokeGrenade');
  grenade.position.set(0.142, 0.144, -0.144);

  armorGroup.add(
    frontPlate,
    frontBevel,
    backPlate,
    cummerbundL,
    cummerbundR,
    strapL,
    strapR,
    neckGuard,
    velcroPatch,
    radioBody,
    radioAntenna,
    grenade
  );

  // ---- TACTICAL ASSAULT BACKPACK ----
  const backpackGroup = new THREE.Group();
  backpackGroup.name = 'TacticalBackpackGroup';
  backpackGroup.position.set(0, 0.105, 0.185);
  spine2.add(backpackGroup);

  const packMain = mkMesh(new THREE.BoxGeometry(0.26, 0.34, 0.125), vestMat, 'PackMain');
  const packLower = mkMesh(new THREE.BoxGeometry(0.225, 0.135, 0.055), vestDarkMat, 'PackLowerPocket');
  packLower.position.set(0, -0.075, 0.072);
  const packTop = mkMesh(new THREE.BoxGeometry(0.21, 0.09, 0.045), vestDarkMat, 'PackTopPocket');
  packTop.position.set(0, 0.085, 0.068);
  const packSideL = mkMesh(new THREE.BoxGeometry(0.055, 0.17, 0.075), uniformAccentMat, 'PackSideL');
  packSideL.position.set(-0.148, -0.02, 0.0);
  const packSideR = mkMesh(new THREE.BoxGeometry(0.055, 0.17, 0.075), uniformAccentMat, 'PackSideR');
  packSideR.position.set(0.148, -0.02, 0.0);
  const packBedroll = mkMesh(new THREE.CylinderGeometry(0.046, 0.046, 0.25, 8), strapMat, 'PackBedroll');
  packBedroll.rotation.z = Math.PI / 2;
  packBedroll.position.set(0, -0.185, 0.035);
  const packStrapL = mkMesh(new THREE.BoxGeometry(0.028, 0.345, 0.018), gearDarkMat, 'PackStrapL');
  packStrapL.position.set(-0.085, 0, 0.066);
  const packStrapR = mkMesh(new THREE.BoxGeometry(0.028, 0.345, 0.018), gearDarkMat, 'PackStrapR');
  packStrapR.position.set(0.085, 0, 0.066);
  const packHandle = mkMesh(new THREE.BoxGeometry(0.095, 0.022, 0.025), gearDarkMat, 'PackHandle');
  packHandle.position.set(0, 0.18, 0.01);

  backpackGroup.add(
    packMain,
    packLower,
    packTop,
    packSideL,
    packSideR,
    packBedroll,
    packStrapL,
    packStrapR,
    packHandle
  );

  // ---- EXACT ATTACHMENT NODES ON SPINE2 ----
  const weaponAnchor = new THREE.Group();
  weaponAnchor.name = 'WeaponAnchor';
  spine2.add(weaponAnchor);

  // Right shoulder mount specifically cleared above shoulder pad & away from helmet for RPG-7 / Javelin
  const rightShoulderLauncherMount = new THREE.Group();
  rightShoulderLauncherMount.name = 'RightShoulderLauncherMount';
  rightShoulderLauncherMount.position.set(0.17, 0.21, -0.16);
  spine2.add(rightShoulderLauncherMount);

  // ---- NECK, HEAD, TACTICAL HELMET & PROTECTIVE GOGGLES ----
  const neck = new THREE.Group();
  neck.name = 'Neck';
  neck.position.set(0, 0.26, 0); // World Y = 1.525m (shoulders sit right around 1.50m)
  spine2.add(neck);

  const headHideGroup = new THREE.Group();
  headHideGroup.name = 'HeadHideGroup';
  neck.add(headHideGroup);

  const neckMesh = mkMesh(new THREE.CylinderGeometry(0.064, 0.074, 0.098, 8), skinMat, 'NeckMesh');
  neckMesh.position.set(0, 0.032, 0);
  headHideGroup.add(neckMesh);

  const head = new THREE.Group();
  head.name = 'Head';
  head.position.set(0, 0.1, -0.005); // World Y = 1.625m
  headHideGroup.add(head);

  // Angular low-poly face & skull
  const skull = mkMesh(new THREE.BoxGeometry(0.172, 0.198, 0.19), skinMat, 'HeadSkull');
  skull.position.set(0, 0.035, 0);
  const jaw = mkMesh(new THREE.BoxGeometry(0.15, 0.07, 0.158), skinMat, 'HeadJaw');
  jaw.position.set(0, -0.05, -0.01);
  const nose = mkMesh(new THREE.BoxGeometry(0.028, 0.044, 0.032), skinMat, 'Nose');
  nose.position.set(0, 0.015, -0.103);
  const brow = mkMesh(new THREE.BoxGeometry(0.154, 0.02, 0.022), gearDarkMat, 'Brow');
  brow.position.set(0, 0.062, -0.098);
  const eyeL = mkMesh(new THREE.BoxGeometry(0.03, 0.016, 0.012), eyeMat, 'EyeL');
  eyeL.position.set(-0.038, 0.04, -0.098);
  const eyeR = mkMesh(new THREE.BoxGeometry(0.03, 0.016, 0.012), eyeMat, 'EyeR');
  eyeR.position.set(0.038, 0.04, -0.098);
  const neckGaiter = mkMesh(new THREE.BoxGeometry(0.16, 0.062, 0.168), uniformAccentMat, 'FaceMask');
  neckGaiter.position.set(0, -0.048, -0.012);
  head.add(skull, jaw, nose, brow, eyeL, eyeR, neckGaiter);

  // Tactical High-Cut Ballistic Helmet (crest at exact World Y = 1.850m)
  const helmetShell = mkMesh(
    new THREE.SphereGeometry(0.136, 10, 7, 0, Math.PI * 2, 0, Math.PI * 0.62),
    helmetMat,
    'HelmetShell'
  );
  helmetShell.scale.set(0.98, 0.99, 1.09);
  helmetShell.position.set(0, 0.088, 0.005);
  head.add(helmetShell);

  const helmetRim = mkMesh(new THREE.BoxGeometry(0.25, 0.03, 0.264), helmetMat, 'HelmetRim');
  helmetRim.position.set(0, 0.092, 0.006);
  head.add(helmetRim);

  // Rear nape cover + counterweight pouch
  const helmetRear = mkMesh(new THREE.BoxGeometry(0.202, 0.098, 0.068), helmetMat, 'HelmetRear');
  helmetRear.position.set(0, 0.055, 0.12);
  const counterWeight = mkMesh(new THREE.BoxGeometry(0.11, 0.054, 0.038), vestDarkMat, 'HelmetWeight');
  counterWeight.position.set(0, 0.052, 0.158);
  head.add(helmetRear, counterWeight);

  // Tactical Comms Headset earcups & boom mic matching reference sheet
  const earCupL = mkMesh(new THREE.BoxGeometry(0.036, 0.078, 0.072), vestDarkMat, 'HeadsetCupL');
  earCupL.position.set(-0.112, 0.025, 0.004);
  const earCupR = mkMesh(new THREE.BoxGeometry(0.036, 0.078, 0.072), vestDarkMat, 'HeadsetCupR');
  earCupR.position.set(0.112, 0.025, 0.004);
  const boomMic = mkMesh(new THREE.BoxGeometry(0.012, 0.012, 0.098), gearDarkMat, 'HeadsetMic');
  boomMic.position.set(-0.082, -0.022, -0.055);
  boomMic.rotation.y = 0.55;
  head.add(earCupL, earCupR, boomMic);

  // Front NVG mounting shroud (top reaches exact Y = 1.850m)
  const nvgMount = mkMesh(new THREE.BoxGeometry(0.058, 0.054, 0.032), gearDarkMat, 'HelmetNVGMount');
  nvgMount.position.set(0, 0.15, -0.13);
  nvgMount.rotation.x = -0.35;
  const helmetCrownCap = mkMesh(new THREE.BoxGeometry(0.068, 0.022, 0.088), vestDarkMat, 'HelmetTopCap');
  helmetCrownCap.position.set(0, 0.214, 0.005); // 1.625 + 0.214 + 0.011 = 1.850m exact!
  head.add(nvgMount, helmetCrownCap);

  // Side ARC rails
  const railL = mkMesh(new THREE.BoxGeometry(0.018, 0.028, 0.138), gearDarkMat, 'HelmetRailL');
  railL.position.set(-0.132, 0.095, -0.005);
  const railR = mkMesh(new THREE.BoxGeometry(0.018, 0.028, 0.138), gearDarkMat, 'HelmetRailR');
  railR.position.set(0.132, 0.095, -0.005);
  head.add(railL, railR);

  // Protective Tactical Goggles resting cleanly on helmet brow + elastic strap around helmet
  const gogglesGroup = new THREE.Group();
  gogglesGroup.name = 'ProtectiveGoggles';
  gogglesGroup.position.set(0, 0.102, -0.14);
  gogglesGroup.rotation.x = -0.18;
  const goggleFrame = mkMesh(new THREE.BoxGeometry(0.194, 0.066, 0.038), gearDarkMat, 'GoggleFrame');
  const goggleLensL = mkMesh(new THREE.BoxGeometry(0.08, 0.046, 0.014), lensMat, 'GoggleLensL');
  goggleLensL.position.set(-0.045, 0, -0.017);
  const goggleLensR = mkMesh(new THREE.BoxGeometry(0.08, 0.046, 0.014), lensMat, 'GoggleLensR');
  goggleLensR.position.set(0.045, 0, -0.017);
  const goggleBridge = mkMesh(new THREE.BoxGeometry(0.016, 0.032, 0.018), gearDarkMat, 'GoggleBridge');
  goggleBridge.position.set(0, -0.006, -0.018);
  gogglesGroup.add(goggleFrame, goggleLensL, goggleLensR, goggleBridge);
  head.add(gogglesGroup);

  const goggleStrap = mkMesh(new THREE.BoxGeometry(0.264, 0.032, 0.26), strapMat, 'GoggleStrap');
  goggleStrap.position.set(0, 0.108, 0.012);
  head.add(goggleStrap);

  // Chin strap along cheeks
  const chinL = mkMesh(new THREE.BoxGeometry(0.012, 0.13, 0.016), strapMat, 'ChinStrapL');
  chinL.position.set(-0.092, -0.002, -0.02);
  chinL.rotation.z = -0.14;
  const chinR = mkMesh(new THREE.BoxGeometry(0.012, 0.13, 0.016), strapMat, 'ChinStrapR');
  chinR.position.set(0.092, -0.002, -0.02);
  chinR.rotation.z = 0.14;
  head.add(chinL, chinR);

  // ---- HELPER: ARTICULATED LOW-POLY ARM + GLOVED HAND ----
  const upperArmLenM = 0.275;
  const foreArmLenM = 0.255;

  const buildArm = (side: 'left' | 'right') => {
    const sign = side === 'right' ? 1 : -1;
    const label = side === 'right' ? 'Right' : 'Left';

    const shoulder = new THREE.Group();
    shoulder.name = `${label}Shoulder`;
    shoulder.position.set(sign * 0.108, 0.198, 0); // World Y = 1.463m (top of shoulder ~1.51m)
    spine2.add(shoulder);

    // Sculpted broader shoulder/trapezius bridge prevents empty/flattened shoulder gap when arm swings
    const trapBridge = mkMesh(
      new THREE.BoxGeometry(0.168, 0.102, 0.162),
      uniformMat,
      `${label}TrapBridge`
    );
    trapBridge.position.set(sign * 0.072, 0.006, 0);
    shoulder.add(trapBridge);

    const arm = new THREE.Group();
    arm.name = `${label}Arm`;
    arm.position.set(sign * 0.148, -0.012, 0); // World X = ±0.256m
    shoulder.add(arm);

    // Rounded heavy deltoid shoulder cap & tactical shoulder pad
    const deltoidCap = mkMesh(
      new THREE.SphereGeometry(0.084, 8, 6),
      uniformMat,
      `${label}Deltoid`
    );
    deltoidCap.scale.set(1.04, 1.06, 1.0);
    arm.add(deltoidCap);

    const shoulderArmor = mkMesh(
      new THREE.BoxGeometry(0.042, 0.128, 0.14),
      vestDarkMat,
      `${label}ShoulderPad`
    );
    shoulderArmor.position.set(sign * 0.074, -0.025, 0);
    shoulderArmor.rotation.z = -sign * 0.18;
    arm.add(shoulderArmor);

    // Thicker upper arm extending straight DOWN (-Y) in clean rest pose
    const upperMesh = mkMesh(
      new THREE.BoxGeometry(0.114, upperArmLenM - 0.018, 0.116),
      uniformMat,
      `${label}UpperArmMesh`
    );
    upperMesh.position.set(0, -upperArmLenM * 0.5, 0);
    arm.add(upperMesh);

    const sleeveCuff = mkMesh(
      new THREE.BoxGeometry(0.122, 0.04, 0.124),
      uniformAccentMat,
      `${label}SleeveCuff`
    );
    sleeveCuff.position.set(0, -upperArmLenM + 0.045, 0);
    arm.add(sleeveCuff);

    const foreArm = new THREE.Group();
    foreArm.name = `${label}ForeArm`;
    foreArm.position.set(0, -upperArmLenM, 0);
    arm.add(foreArm);

    const elbowCap = mkMesh(
      new THREE.SphereGeometry(0.058, 7, 6),
      gearDarkMat,
      `${label}ElbowPad`
    );
    elbowCap.position.set(0, 0, 0.014);
    foreArm.add(elbowCap);

    const foreMesh = mkMesh(
      new THREE.BoxGeometry(0.094, foreArmLenM - 0.025, 0.098),
      uniformMat,
      `${label}ForeArmMesh`
    );
    foreMesh.position.set(0, -foreArmLenM * 0.5, 0);
    foreArm.add(foreMesh);

    if (side === 'left') {
      // Tactical field watch on left wrist
      const watchStrap = mkMesh(new THREE.BoxGeometry(0.086, 0.022, 0.09), gearDarkMat, 'WristWatch');
      watchStrap.position.set(0, -foreArmLenM + 0.045, 0);
      const watchFace = mkMesh(new THREE.BoxGeometry(0.03, 0.026, 0.022), metalMat, 'WatchFace');
      watchFace.position.set(0, -foreArmLenM + 0.045, -0.042);
      foreArm.add(watchStrap, watchFace);
    }

    // Gloved Hand (rest pose: fingers extend along -Y, palm faces inward toward -sign*X, thumb forward -Z!)
    const wrist = new THREE.Group();
    wrist.name = `${label}Hand`;
    wrist.position.set(0, -foreArmLenM, 0);
    foreArm.add(wrist);

    const gloveCuff = mkMesh(new THREE.BoxGeometry(0.068, 0.036, 0.078), gearDarkMat, `${label}GloveCuff`);
    gloveCuff.position.set(0, -0.008, 0);
    wrist.add(gloveCuff);

    const palmBlock = mkMesh(new THREE.BoxGeometry(0.038, 0.074, 0.076), gearDarkMat, `${label}Palm`);
    palmBlock.position.set(0, -0.048, 0);
    wrist.add(palmBlock);

    const knuckleArmor = mkMesh(new THREE.BoxGeometry(0.016, 0.022, 0.074), metalMat, `${label}Knuckles`);
    knuckleArmor.position.set(sign * 0.019, -0.074, 0);
    wrist.add(knuckleArmor);

    // Exact Grip Anchor inside center of palm (0.068m from wrist)
    const gripNode = new THREE.Group();
    gripNode.name = `${label}HandGrip`;
    gripNode.position.set(-sign * 0.01, -PROCEDURAL_PALM_CENTER_DIST_M, 0);
    wrist.add(gripNode);

    // Articulated 4-finger curl cluster (curls cleanly INWARD around Z axis toward palm!)
    const fingersPivot = new THREE.Group();
    fingersPivot.name = `${label}Fingers`;
    fingersPivot.position.set(0, -0.084, 0);
    wrist.add(fingersPivot);

    const fingersProx = mkMesh(new THREE.BoxGeometry(0.028, 0.042, 0.072), gearDarkMat, `${label}FingersProx`);
    fingersProx.position.set(0, -0.018, 0);
    fingersPivot.add(fingersProx);

    const fingersTipPivot = new THREE.Group();
    fingersTipPivot.name = `${label}FingersTip`;
    fingersTipPivot.position.set(0, -0.038, 0);
    fingersPivot.add(fingersTipPivot);

    const fingersDist = mkMesh(new THREE.BoxGeometry(0.024, 0.036, 0.068), gearDarkMat, `${label}FingersDist`);
    fingersDist.position.set(0, -0.016, 0);
    fingersTipPivot.add(fingersDist);

    // Articulated thumb on forward edge (-Z) curling inward across grip
    const thumbPivot = new THREE.Group();
    thumbPivot.name = `${label}Thumb`;
    thumbPivot.position.set(-sign * 0.004, -0.038, -0.038);
    wrist.add(thumbPivot);

    const thumbProx = mkMesh(new THREE.BoxGeometry(0.022, 0.038, 0.022), gearDarkMat, `${label}ThumbProx`);
    thumbProx.position.set(0, -0.018, -0.006);
    thumbPivot.add(thumbProx);

    const thumbTipPivot = new THREE.Group();
    thumbTipPivot.name = `${label}ThumbTip`;
    thumbTipPivot.position.set(0, -0.034, -0.01);
    thumbPivot.add(thumbTipPivot);

    const thumbDist = mkMesh(new THREE.BoxGeometry(0.019, 0.028, 0.019), gearDarkMat, `${label}ThumbDist`);
    thumbDist.position.set(0, -0.013, -0.002);
    thumbTipPivot.add(thumbDist);

    // Check curl sign in rest pose:
    //   Right hand (sign=+1): palm faces -X, fingers hang along -Y.
    //     Rotating around +Z by -angle moves -Y -> -X (INTO palm)! Wait: verify!
    //     Rz(θ) * (0,-1,0) = (sin θ, -cos θ, 0). So for -X (inward), RIGHT needs NEGATIVE θ (-1 * angle)!
    //   Left hand (sign=-1): palm faces +X, fingers hang along -Y.
    //     Rz(θ) * (0,-1,0) = (sin θ, -cos θ, 0). So for +X (inward), LEFT needs POSITIVE θ (+1 * angle)!
    const curlSign = side === 'right' ? -1 : 1;
    const setCurl = (fingerRad: number, thumbRad: number) => {
      const f = THREE.MathUtils.clamp(fingerRad, 0, 1.55);
      const t = THREE.MathUtils.clamp(thumbRad, 0, 1.45);
      fingersPivot.rotation.z = curlSign * f * 0.85;
      fingersTipPivot.rotation.z = curlSign * f * 0.92;
      thumbPivot.rotation.z = curlSign * t * 0.55;
      thumbPivot.rotation.x = -0.35 * t;
      thumbTipPivot.rotation.z = curlSign * t * 0.55;
    };

    // Start in a clean slight combat curl
    setCurl(0.45, 0.35);

    const handRig: ProceduralHandRig = {
      wrist,
      gripNode,
      fingersPivot,
      fingersTipPivot,
      thumbPivot,
      thumbTipPivot,
      setCurl,
    };

    return { shoulder, arm, foreArm, hand: handRig };
  };

  const leftArmRig = buildArm('left');
  const rightArmRig = buildArm('right');

  // ---- HELPER: ARTICULATED BULKY LOW-POLY LEGS, KNEEPADS (Y=0.50m) & COMBAT BOOTS (Y=0.00m) ----
  const thighLenM = 0.44;
  const shinLenM = 0.435;

  const buildLeg = (side: 'left' | 'right') => {
    const sign = side === 'right' ? 1 : -1;
    const label = side === 'right' ? 'Right' : 'Left';

    const upLeg = new THREE.Group();
    upLeg.name = `${label}UpLeg`;
    upLeg.position.set(sign * 0.118, -0.02, 0); // World Y = 0.960 - 0.02 = 0.940m
    hips.add(upLeg);

    const thighMesh = mkMesh(
      new THREE.BoxGeometry(0.154, thighLenM, 0.164),
      uniformMat,
      `${label}ThighMesh`
    );
    thighMesh.position.set(0, -thighLenM * 0.5, 0);
    upLeg.add(thighMesh);

    // Side cargo pocket on both thighs
    const cargoPocket = mkMesh(
      new THREE.BoxGeometry(0.032, 0.145, 0.115),
      uniformAccentMat,
      `${label}CargoPocket`
    );
    cargoPocket.position.set(sign * 0.084, -0.205, 0);
    upLeg.add(cargoPocket);

    if (side === 'right') {
      // Tactical drop-leg pistol holster on right thigh
      const holsterStrap = mkMesh(new THREE.BoxGeometry(0.164, 0.026, 0.174), gearDarkMat, 'HolsterStrap');
      holsterStrap.position.set(0, -0.178, 0);
      const holsterBody = mkMesh(new THREE.BoxGeometry(0.048, 0.155, 0.096), gearDarkMat, 'HolsterBody');
      holsterBody.position.set(0.094, -0.184, -0.012);
      upLeg.add(holsterStrap, holsterBody);
    }

    const leg = new THREE.Group();
    leg.name = `${label}Leg`;
    leg.position.set(0, -thighLenM, 0); // World Y = 0.940 - 0.440 = 0.500m exact!
    upLeg.add(leg);

    const kneePad = mkMesh(
      new THREE.BoxGeometry(0.122, 0.108, 0.054),
      gearDarkMat,
      `${label}KneePad`
    );
    kneePad.position.set(0, 0.004, -0.078);
    const kneeStrap = mkMesh(
      new THREE.BoxGeometry(0.14, 0.028, 0.144),
      strapMat,
      `${label}KneeStrap`
    );
    kneeStrap.position.set(0, 0.004, 0);
    leg.add(kneePad, kneeStrap);

    const shinMesh = mkMesh(
      new THREE.BoxGeometry(0.128, shinLenM - 0.04, 0.138),
      uniformMat,
      `${label}ShinMesh`
    );
    shinMesh.position.set(0, -shinLenM * 0.5 + 0.015, 0);
    leg.add(shinMesh);

    const ankleY = -shinLenM; // World Y = 0.500 - 0.435 = 0.065m
    const foot = new THREE.Group();
    foot.name = `${label}Foot`;
    foot.position.set(0, ankleY, 0);
    leg.add(foot);

    // Combat boot: upper shaft + toe box + treaded sole flush with exact World Y = 0.000m
    const bootShaft = mkMesh(new THREE.BoxGeometry(0.118, 0.088, 0.124), bootMat, `${label}BootShaft`);
    bootShaft.position.set(0, 0.022, 0.005);
    const bootFoot = mkMesh(new THREE.BoxGeometry(0.118, 0.056, 0.236), bootMat, `${label}BootFoot`);
    bootFoot.position.set(0, -0.022, -0.048);
    const bootSole = mkMesh(new THREE.BoxGeometry(0.124, 0.018, 0.246), gearDarkMat, `${label}BootSole`);
    bootSole.position.set(0, -0.056, -0.048); // Bottom = 0.065 - 0.056 - 0.009 = 0.000m exact!
    foot.add(bootShaft, bootFoot, bootSole);

    return { upLeg, leg, foot };
  };

  const leftLegRig = buildLeg('left');
  const rightLegRig = buildLeg('right');

  const setUniformColor = (colorId: UniformColorId) => {
    const normalized = normalizeUniformColorId(colorId);
    const pal = getCamoPalette(normalized);
    if (normalized === 'desert' && desertLib) {
      if (ownedCamoTexture) {
        ownedCamoTexture.dispose();
        ownedCamoTexture = null;
      }
      camoTexture = desertLib.uniform.albedoMap;
      uniformMat.map = camoTexture;
      uniformMat.color.setHex(0xffffff);
    } else {
      const nextTex = createDesertCamoTexture(pal);
      if (nextTex) {
        if (ownedCamoTexture) ownedCamoTexture.dispose();
        ownedCamoTexture = nextTex;
        camoTexture = nextTex;
        uniformMat.map = camoTexture;
        uniformMat.color.setHex(0xffffff);
      } else {
        uniformMat.map = null;
        uniformMat.color.setHex(pal.primary);
      }
    }
    uniformMat.needsUpdate = true;
    uniformAccentMat.color.setHex(pal.secondary);
    vestMat.color.setHex(pal.vest);
    vestDarkMat.color.setHex(pal.vestDark);
    helmetMat.color.setHex(pal.helmet);
    strapMat.color.setHex(pal.goggleStrap);
    bootMat.color.setHex(pal.boots);
  };

  const setEquipment = (hasArmor: boolean, hasBackpack: boolean) => {
    armorGroup.visible = hasArmor;
    backpackGroup.visible = hasBackpack;
  };

  const setHeadVisible = (visible: boolean) => {
    headHideGroup.visible = visible;
  };

  const dispose = () => {
    if (ownedCamoTexture) {
      ownedCamoTexture.dispose();
      ownedCamoTexture = null;
    }
    camoTexture = null;
    geometries.forEach((g) => g.dispose());
    materials.forEach((m) => m.dispose());
  };

  return {
    root,
    hips,
    spine,
    spine2,
    neck,
    head,
    leftShoulder: leftArmRig.shoulder,
    leftArm: leftArmRig.arm,
    leftForeArm: leftArmRig.foreArm,
    leftHand: leftArmRig.hand,
    rightShoulder: rightArmRig.shoulder,
    rightArm: rightArmRig.arm,
    rightForeArm: rightArmRig.foreArm,
    rightHand: rightArmRig.hand,
    leftUpLeg: leftLegRig.upLeg,
    leftLeg: leftLegRig.leg,
    leftFoot: leftLegRig.foot,
    rightUpLeg: rightLegRig.upLeg,
    rightLeg: rightLegRig.leg,
    rightFoot: rightLegRig.foot,
    weaponAnchor,
    rightShoulderLauncherMount,
    armorGroup,
    backpackGroup,
    headHideGroup,
    upperArmLenM,
    foreArmLenM,
    thighLenM,
    shinLenM,
    hipsRestY,
    setUniformColor,
    setEquipment,
    setHeadVisible,
    dispose,
  };
}
