import * as THREE from 'three';
import { findSoldierRightHandBone } from './weaponAutoCalibration';

/**
 * Exact metric dimensions (meters) for the procedural sci-fi targeting tool.
 * Follows the game's standard coordinate system:
 *   - Forward aiming axis: -Z (muzzle / emitter / effectPoint face -Z)
 *   - Up axis: +Y
 *   - Right axis: +X
 *   - Pivot & right-hand grip center: EXACT local (0, 0, 0)
 */
export const SCI_FI_TARGETING_TOOL_DIMENSIONS = {
  /** Local grip palm origin — MUST remain exact (0, 0, 0) so the hand wraps with zero offset. */
  gripOrigin: { x: 0, y: 0, z: 0 },
  /** Centerline height (Y) of the optical emitter cylinder and receiver bore axis. */
  boreAxisY: 0.098,
  /** Front aperture tip of the ForwardExtension along -Z (where effectPoint sits). */
  effectPointZ: -0.445,
  /** Rear buttpad face along +Z. */
  rearButtpadZ: 0.302,
  /** Total metric length along Z (~0.75 m, matching compact tactical carbines/designators). */
  totalLengthM: 0.747,
  /** Forward support-hand grip pad (left hand IK rest target relative to (0, 0, 0)). */
  leftGripLocal: { x: -0.01, y: 0.034, z: -0.148 },
  /** Top optical turret objective lens center height. */
  opticCenterY: 0.194,
} as const;

export interface SciFiTargetingToolOptions {
  /** Optional custom name for the root pivot group. Defaults to 'SciFiTargetingTool'. */
  name?: string;
  /** Optional primary cyan accent hex color for optical ring & status strips. */
  accentColor?: number;
  /** Optional uniform scale multiplier (defaults to 1.0 real-world meters). */
  scale?: number;
}

export interface SciFiTargetingToolModel {
  /** Root pivot group whose origin (0, 0, 0) is the exact right-hand palm grip center. */
  root: THREE.Group;
  /** 1. Main Body: beveled dark metallic/tech chassis, rail, optic turret, cooling vents & telemetry pod. */
  mainBody: THREE.Group;
  /** 2. Forward Extension: cylindrical collimator/emitter shroud aimed strictly along -Z. */
  forwardExtension: THREE.Group;
  /** 3. Rear Support: balanced rear stock/arm brace extending along +Z. */
  rearSupport: THREE.Group;
  /** 4. Grip & Pivot: ergonomic pistol grip, trigger guard & trigger centered strictly at (0, 0, 0). */
  gripPivot: THREE.Group;
  /** 5. FX anchor at the front aperture facing -Z for beams, flashes, and targeting pulses. */
  effectPoint: THREE.Object3D;
  /** Support-hand (left hand) anchor pad beneath the forward receiver for 2-bone IK. */
  leftGripPoint: THREE.Object3D;
  /** Primary coated optical turret lens mesh. */
  opticLens: THREE.Mesh;
  /** Updates subtle optical/telemetry emissive pulse without allocating objects. */
  updatePulse: (elapsedSec: number, isAiming?: boolean) => void;
  /**
   * Attaches the tool root directly at (0, 0, 0) onto a soldier's RightHand bone/socket.
   * Returns the matched bone/socket (or null if none was found on `soldierRoot`).
   */
  attachToRightHand: (
    soldierRoot: THREE.Object3D,
    options?: { replaceExisting?: boolean }
  ) => THREE.Object3D | null;
  /** Releases all geometries, materials, and canvas textures allocated by this tool. */
  dispose: () => void;
}

function createProceduralCanvasTexture(
  width: number,
  height: number,
  colorSpace: THREE.ColorSpace,
  paint: (ctx: CanvasRenderingContext2D, w: number, h: number) => void
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  paint(ctx, width, height);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = colorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

function configureTechMesh(mesh: THREE.Mesh, name?: string): THREE.Mesh {
  if (name) mesh.name = name;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.userData.ignoreRaycast = true;
  return mesh;
}

/**
 * Builds a complete, game-ready 3D procedural sci-fi targeting tool using Three.js
 * geometries and calibrated metallic/tactical MeshStandardMaterial finishes.
 *
 * Coordinate convention (identical to the game's original weapons):
 *   - Forward aiming axis: -Z
 *   - Up axis: +Y
 *   - Right axis: +X
 *   - Root pivot & hand grip meeting point: EXACT (0, 0, 0)
 */
export function createSciFiTargetingTool(
  options: SciFiTargetingToolOptions = {}
): SciFiTargetingToolModel {
  const accentHex = options.accentColor ?? 0x18c4df;
  const rootScale =
    typeof options.scale === 'number' && Number.isFinite(options.scale) && options.scale > 0
      ? options.scale
      : 1;

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(geo: T): T => {
    geometries.push(geo);
    return geo;
  };
  const trackMat = <T extends THREE.Material>(mat: T): T => {
    materials.push(mat);
    return mat;
  };
  const trackTex = (tex: THREE.CanvasTexture | null): THREE.CanvasTexture | undefined => {
    if (!tex) return undefined;
    textures.push(tex);
    return tex;
  };

  // --- Procedural Micro-Detail Maps (Node-safe: gracefully omitted in headless unit tests) ---
  const brushedMetalMap = trackTex(
    createProceduralCanvasTexture(256, 256, THREE.SRGBColorSpace, (ctx, w, h) => {
      ctx.fillStyle = '#252b34';
      ctx.fillRect(0, 0, w, h);
      // Brushed alloy grain lines
      for (let y = 0; y < h; y += 2) {
        const shade = ((y * 19) % 13) - 6;
        ctx.fillStyle = shade >= 0 ? 'rgba(130,148,172,0.065)' : 'rgba(10,12,16,0.09)';
        ctx.fillRect(0, y, w, 1);
      }
      // Subtle machined tech panel seams
      ctx.strokeStyle = 'rgba(12,15,20,0.65)';
      ctx.lineWidth = 2;
      ctx.strokeRect(10, 10, w - 20, h - 20);
      ctx.beginPath();
      ctx.moveTo(10, h * 0.52);
      ctx.lineTo(w - 10, h * 0.52);
      ctx.moveTo(w * 0.34, 10);
      ctx.lineTo(w * 0.34, h * 0.52);
      ctx.moveTo(w * 0.68, h * 0.52);
      ctx.lineTo(w * 0.68, h - 10);
      ctx.stroke();
      // Fine bevel highlight lines along seams
      ctx.strokeStyle = 'rgba(148,163,184,0.16)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(12, h * 0.52 + 2);
      ctx.lineTo(w - 12, h * 0.52 + 2);
      ctx.stroke();
      // Stencil micro calibration ticks
      ctx.fillStyle = 'rgba(186,204,224,0.22)';
      for (let i = 0; i < 6; i++) {
        ctx.fillRect(24 + i * 12, h - 28, 6, 3);
      }
    })
  );

  const techBumpMap = trackTex(
    createProceduralCanvasTexture(256, 256, THREE.NoColorSpace, (ctx, w, h) => {
      ctx.fillStyle = '#808080';
      ctx.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 2) {
        const v = 120 + ((y * 7) % 16);
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect(0, y, w, 1);
      }
      ctx.strokeStyle = '#383838';
      ctx.lineWidth = 3;
      ctx.strokeRect(10, 10, w - 20, h - 20);
      ctx.beginPath();
      ctx.moveTo(10, h * 0.52);
      ctx.lineTo(w - 10, h * 0.52);
      ctx.stroke();
    })
  );

  const gripRibBumpMap = trackTex(
    createProceduralCanvasTexture(128, 128, THREE.NoColorSpace, (ctx, w, h) => {
      ctx.fillStyle = '#787878';
      ctx.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 8) {
        ctx.fillStyle = '#b4b4b4';
        ctx.fillRect(0, y, w, 3);
        ctx.fillStyle = '#404040';
        ctx.fillRect(0, y + 3, w, 2);
      }
      for (let x = 0; x < w; x += 10) {
        ctx.fillStyle = 'rgba(200,200,200,0.22)';
        ctx.fillRect(x, 0, 2, h);
      }
    })
  );

  // --- Calibrated Metallic & Tech PBR Materials (MeshStandardMaterial) ---
  const chassisMat = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'SciFiTool_ChassisAlloy',
      color: brushedMetalMap ? 0xdbe2ec : 0x252b34,
      map: brushedMetalMap,
      bumpMap: techBumpMap,
      bumpScale: 0.0028,
      roughness: 0.34,
      metalness: 0.74,
      envMapIntensity: 1.05,
    })
  );

  const armorMat = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'SciFiTool_CarbonArmor',
      color: 0x1a1f27,
      bumpMap: techBumpMap,
      bumpScale: 0.002,
      roughness: 0.58,
      metalness: 0.28,
      envMapIntensity: 0.9,
    })
  );

  const steelMat = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'SciFiTool_AnodizedSteel',
      color: 0x4c5666,
      roughness: 0.28,
      metalness: 0.84,
      envMapIntensity: 1.15,
    })
  );

  const titaniumMat = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'SciFiTool_BrushedTitanium',
      color: 0x8e99aa,
      roughness: 0.25,
      metalness: 0.86,
      envMapIntensity: 1.18,
    })
  );

  const copperMat = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'SciFiTool_CopperCalibration',
      color: 0xb8813a,
      roughness: 0.29,
      metalness: 0.82,
      envMapIntensity: 1.1,
    })
  );

  const rubberMat = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'SciFiTool_TacticalRubber',
      color: 0x14181e,
      bumpMap: gripRibBumpMap,
      bumpScale: 0.004,
      roughness: 0.86,
      metalness: 0.05,
    })
  );

  const boreDarkMat = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'SciFiTool_InternalBore',
      color: 0x0b0e12,
      roughness: 0.92,
      metalness: 0.15,
    })
  );

  const emitterGlowMat = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'SciFiTool_EmitterCore',
      color: accentHex,
      emissive: new THREE.Color(accentHex),
      emissiveIntensity: 1.35,
      roughness: 0.18,
      metalness: 0.12,
    })
  );

  const opticGlassMat = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'SciFiTool_OpticSapphire',
      color: 0x0c2d4a,
      emissive: new THREE.Color(0x0ea5e9),
      emissiveIntensity: 0.62,
      roughness: 0.08,
      metalness: 0.35,
      envMapIntensity: 1.4,
    })
  );

  const statusAmberMat = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'SciFiTool_StatusAmber',
      color: 0xd97706,
      emissive: new THREE.Color(0xf59e0b),
      emissiveIntensity: 0.95,
      roughness: 0.24,
      metalness: 0.1,
    })
  );

  // --- Root Pivot Group (local origin 0,0,0 = soldier right-hand palm grip center) ---
  const root = new THREE.Group();
  root.name = options.name ?? 'SciFiTargetingTool';
  root.position.set(0, 0, 0);
  root.rotation.set(0, 0, 0);
  if (rootScale !== 1) root.scale.setScalar(rootScale);

  const boreY = SCI_FI_TARGETING_TOOL_DIMENSIONS.boreAxisY;

  // =========================================================================
  // 4. GRIP & PIVOT (Exact origin 0, 0, 0 — centered inside soldier's palm)
  // =========================================================================
  const gripPivot = new THREE.Group();
  gripPivot.name = 'GripPivot';
  gripPivot.position.set(0, 0, 0);
  root.add(gripPivot);

  // Main ergonomic grip core centered symmetrically on (0, 0, 0)
  const gripCoreGeo = trackGeo(new THREE.BoxGeometry(0.032, 0.118, 0.044));
  const gripCore = configureTechMesh(new THREE.Mesh(gripCoreGeo, rubberMat), 'GripCore');
  gripCore.position.set(0, 0, 0);
  gripCore.rotation.x = 0.16;
  gripPivot.add(gripCore);

  // Contoured side grip cheek panels hugging (0, 0, 0)
  const gripCheekGeo = trackGeo(new THREE.BoxGeometry(0.036, 0.088, 0.034));
  const gripCheek = configureTechMesh(new THREE.Mesh(gripCheekGeo, armorMat), 'GripCheeks');
  gripCheek.position.set(0, 0.002, 0.002);
  gripCheek.rotation.x = 0.16;
  gripPivot.add(gripCheek);

  // Front finger-groove horizontal ridges
  const ridgeGeo = trackGeo(new THREE.BoxGeometry(0.03, 0.007, 0.007));
  for (let i = 0; i < 4; i++) {
    const t = i - 1.5;
    const ridge = configureTechMesh(new THREE.Mesh(ridgeGeo, rubberMat), `GripRidge_${i}`);
    ridge.position.set(0, t * 0.022, -0.022 - t * 0.003);
    ridge.rotation.x = 0.16;
    gripPivot.add(ridge);
  }

  // Flared metallic mag/battery heel cap below the palm
  const gripBaseGeo = trackGeo(new THREE.BoxGeometry(0.04, 0.015, 0.052));
  const gripBase = configureTechMesh(new THREE.Mesh(gripBaseGeo, steelMat), 'GripBaseCap');
  gripBase.position.set(0, -0.062, 0.01);
  gripBase.rotation.x = 0.16;
  gripPivot.add(gripBase);

  // Trigger guard bow forward of grip (cleanly connecting grip front to main body)
  const guardBottomGeo = trackGeo(new THREE.BoxGeometry(0.018, 0.007, 0.086));
  const guardBottom = configureTechMesh(new THREE.Mesh(guardBottomGeo, steelMat), 'TriggerGuardBottom');
  guardBottom.position.set(0, 0.012, -0.06);
  gripPivot.add(guardBottom);

  const guardFrontGeo = trackGeo(new THREE.BoxGeometry(0.018, 0.05, 0.009));
  const guardFront = configureTechMesh(new THREE.Mesh(guardFrontGeo, steelMat), 'TriggerGuardFront');
  guardFront.position.set(0, 0.036, -0.1);
  guardFront.rotation.x = -0.18;
  gripPivot.add(guardFront);

  // Curved metallic trigger blade inside the guard
  const triggerGeo = trackGeo(new THREE.BoxGeometry(0.008, 0.028, 0.01));
  const triggerBlade = configureTechMesh(new THREE.Mesh(triggerGeo, titaniumMat), 'TriggerBlade');
  triggerBlade.position.set(0, 0.038, -0.043);
  triggerBlade.rotation.x = 0.34;
  gripPivot.add(triggerBlade);

  // Ambidextrous selector/lock switch near thumb arc
  const selectorGeo = trackGeo(new THREE.CylinderGeometry(0.007, 0.007, 0.048, 12));
  selectorGeo.rotateZ(Math.PI / 2);
  const selector = configureTechMesh(new THREE.Mesh(selectorGeo, copperMat), 'SafetySelector');
  selector.position.set(0, 0.055, 0.018);
  gripPivot.add(selector);

  // =========================================================================
  // 1. MAIN BODY (Sculpted dark metallic/tech receiver, optics & telemetry)
  // =========================================================================
  const mainBody = new THREE.Group();
  mainBody.name = 'MainBody';
  mainBody.position.set(0, 0, 0);
  root.add(mainBody);

  // Beveled primary receiver silhouette extruded along X then centered on X = 0
  const bodyShape = new THREE.Shape();
  bodyShape.moveTo(-0.182, 0.062); // front lower edge (-Z mapped via rotateY)
  bodyShape.lineTo(-0.172, 0.145); // front upper bevel
  bodyShape.lineTo(-0.088, 0.156); // forward deck rise
  bodyShape.lineTo(0.118, 0.156); // rear deck top
  bodyShape.lineTo(0.146, 0.128); // rear chamfer
  bodyShape.lineTo(0.146, 0.068); // rear lower vertical
  bodyShape.lineTo(0.118, 0.054); // rear underside taper
  bodyShape.lineTo(-0.145, 0.054); // lower receiver belly
  bodyShape.closePath();

  const bodyExtrudeGeo = trackGeo(
    new THREE.ExtrudeGeometry(bodyShape, {
      depth: 0.056,
      bevelEnabled: true,
      bevelThickness: 0.007,
      bevelSize: 0.006,
      bevelSegments: 2,
    })
  );
  // Center along Z, then map shape's +X to -Z so front bevel points straight forward (-Z)
  bodyExtrudeGeo.translate(0, 0, -0.028);
  bodyExtrudeGeo.rotateY(-Math.PI / 2);
  const receiverCore = configureTechMesh(
    new THREE.Mesh(bodyExtrudeGeo, chassisMat),
    'ReceiverCore'
  );
  mainBody.add(receiverCore);

  // Lower spine frame bridging grip top to forward support hand-rest
  const spineGeo = trackGeo(new THREE.BoxGeometry(0.052, 0.026, 0.304));
  const spine = configureTechMesh(new THREE.Mesh(spineGeo, armorMat), 'LowerReceiverSpine');
  spine.position.set(0, 0.056, -0.022);
  mainBody.add(spine);

  // Side armored cheek cowls (±X) with recessed ventilation louvers
  const sideCowlGeo = trackGeo(new THREE.BoxGeometry(0.014, 0.062, 0.215));
  const louverSlatGeo = trackGeo(new THREE.BoxGeometry(0.017, 0.006, 0.024));
  const stripGlowGeo = trackGeo(new THREE.BoxGeometry(0.005, 0.006, 0.088));
  const boltGeo = trackGeo(new THREE.CylinderGeometry(0.0045, 0.0045, 0.006, 6));
  boltGeo.rotateZ(Math.PI / 2);

  for (const side of [-1, 1] as const) {
    const cowl = configureTechMesh(new THREE.Mesh(sideCowlGeo, armorMat), `SideCowl_${side > 0 ? 'R' : 'L'}`);
    cowl.position.set(side * 0.036, 0.102, -0.024);
    mainBody.add(cowl);

    // 4 angled cooling louver slats near the front half of each side cowl
    for (let i = 0; i < 4; i++) {
      const slat = configureTechMesh(
        new THREE.Mesh(louverSlatGeo, steelMat),
        `CoolingLouver_${side > 0 ? 'R' : 'L'}_${i}`
      );
      slat.position.set(side * 0.037, 0.104 + (i - 1.5) * 0.012, -0.1);
      slat.rotation.x = 0.28;
      mainBody.add(slat);
    }

    // Recessed cyan power/lock-status strip along the mid chassis flank
    const glowStrip = configureTechMesh(
      new THREE.Mesh(stripGlowGeo, emitterGlowMat),
      `StatusStrip_${side > 0 ? 'R' : 'L'}`
    );
    glowStrip.position.set(side * 0.0425, 0.088, 0.02);
    mainBody.add(glowStrip);

    // Hex fastener bolts anchoring the side armor plates
    for (const bz of [-0.145, -0.035, 0.082]) {
      const bolt = configureTechMesh(
        new THREE.Mesh(boltGeo, titaniumMat),
        `FastenerBolt_${side > 0 ? 'R' : 'L'}_${bz.toFixed(2)}`
      );
      bolt.position.set(side * 0.043, 0.122, bz);
      mainBody.add(bolt);
    }
  }

  // Right-side telemetry rangefinder pod
  const podGroup = new THREE.Group();
  podGroup.name = 'TelemetryPod';
  podGroup.position.set(0.052, 0.108, -0.068);
  mainBody.add(podGroup);

  const podBodyGeo = trackGeo(new THREE.BoxGeometry(0.026, 0.044, 0.086));
  podGroup.add(configureTechMesh(new THREE.Mesh(podBodyGeo, steelMat), 'TelemetryPodHousing'));

  const podLensGeo = trackGeo(new THREE.CylinderGeometry(0.012, 0.012, 0.01, 16));
  podLensGeo.rotateX(Math.PI / 2);
  const podLens = configureTechMesh(new THREE.Mesh(podLensGeo, opticGlassMat), 'RangefinderLens');
  podLens.position.set(0, 0.004, -0.042);
  podGroup.add(podLens);

  const statusDotGeo = trackGeo(new THREE.BoxGeometry(0.005, 0.006, 0.011));
  const amberDot = configureTechMesh(new THREE.Mesh(statusDotGeo, statusAmberMat), 'TelemetryAmberLed');
  amberDot.position.set(0.013, -0.008, 0.02);
  podGroup.add(amberDot);

  // Left-side power-cell cartridge bay
  const cellGeo = trackGeo(new THREE.BoxGeometry(0.022, 0.04, 0.074));
  const powerCell = configureTechMesh(new THREE.Mesh(cellGeo, steelMat), 'PowerCellBay');
  powerCell.position.set(-0.049, 0.098, 0.03);
  mainBody.add(powerCell);

  const cellBandGeo = trackGeo(new THREE.BoxGeometry(0.025, 0.007, 0.012));
  const cellBand = configureTechMesh(new THREE.Mesh(cellBandGeo, copperMat), 'PowerCellLatch');
  cellBand.position.set(-0.049, 0.114, 0.056);
  mainBody.add(cellBand);

  // Top machined tactical sensor rail with slotted Picatinny teeth
  const railBaseGeo = trackGeo(new THREE.BoxGeometry(0.034, 0.009, 0.24));
  const railBase = configureTechMesh(new THREE.Mesh(railBaseGeo, steelMat), 'TopSensorRail');
  railBase.position.set(0, 0.16, -0.022);
  mainBody.add(railBase);

  const railToothGeo = trackGeo(new THREE.BoxGeometry(0.038, 0.006, 0.011));
  for (let i = 0; i < 9; i++) {
    const tooth = configureTechMesh(new THREE.Mesh(railToothGeo, titaniumMat), `RailTooth_${i}`);
    tooth.position.set(0, 0.166, -0.128 + i * 0.026);
    mainBody.add(tooth);
  }

  // Elevated electro-optical targeting turret housing atop the rail
  const turretGroup = new THREE.Group();
  turretGroup.name = 'TargetingOpticTurret';
  turretGroup.position.set(0, SCI_FI_TARGETING_TOOL_DIMENSIONS.opticCenterY, -0.02);
  mainBody.add(turretGroup);

  const turretMountGeo = trackGeo(new THREE.BoxGeometry(0.046, 0.022, 0.072));
  const turretMount = configureTechMesh(new THREE.Mesh(turretMountGeo, armorMat), 'TurretMountBase');
  turretMount.position.set(0, -0.022, 0);
  turretGroup.add(turretMount);

  const turretBodyGeo = trackGeo(new THREE.BoxGeometry(0.052, 0.044, 0.098));
  const turretBody = configureTechMesh(new THREE.Mesh(turretBodyGeo, chassisMat), 'TurretBody');
  turretGroup.add(turretBody);

  // Protective angled sun-hood framing the sapphire lens on -Z
  const hoodTopGeo = trackGeo(new THREE.BoxGeometry(0.054, 0.007, 0.032));
  const hoodTop = configureTechMesh(new THREE.Mesh(hoodTopGeo, armorMat), 'OpticSunHood');
  hoodTop.position.set(0, 0.023, -0.058);
  hoodTop.rotation.x = 0.08;
  turretGroup.add(hoodTop);

  // Front circular bezel & coated sapphire targeting lens facing -Z
  const lensBezelGeo = trackGeo(new THREE.TorusGeometry(0.017, 0.004, 12, 24));
  const lensBezel = configureTechMesh(new THREE.Mesh(lensBezelGeo, copperMat), 'OpticCopperBezel');
  lensBezel.position.set(0, 0.001, -0.051);
  turretGroup.add(lensBezel);

  const opticLensGeo = trackGeo(new THREE.CylinderGeometry(0.016, 0.016, 0.008, 24));
  opticLensGeo.rotateX(Math.PI / 2);
  const opticLens = configureTechMesh(new THREE.Mesh(opticLensGeo, opticGlassMat), 'OpticObjectiveLens');
  opticLens.position.set(0, 0.001, -0.049);
  turretGroup.add(opticLens);

  // Rear eyepiece ring facing the soldier (+Z)
  const eyepieceGeo = trackGeo(new THREE.CylinderGeometry(0.015, 0.017, 0.022, 20));
  eyepieceGeo.rotateX(Math.PI / 2);
  const eyepiece = configureTechMesh(new THREE.Mesh(eyepieceGeo, rubberMat), 'OpticEyepiece');
  eyepiece.position.set(0, 0.001, 0.056);
  turretGroup.add(eyepiece);

  // Knurled elevation (top) and windage (right) calibration dial drums
  const dialGeo = trackGeo(new THREE.CylinderGeometry(0.011, 0.011, 0.014, 16));
  const elevDial = configureTechMesh(new THREE.Mesh(dialGeo, titaniumMat), 'ElevationDial');
  elevDial.position.set(0, 0.027, 0.005);
  turretGroup.add(elevDial);

  const windDialGeo = trackGeo(new THREE.CylinderGeometry(0.01, 0.01, 0.014, 16));
  windDialGeo.rotateZ(Math.PI / 2);
  const windDial = configureTechMesh(new THREE.Mesh(windDialGeo, titaniumMat), 'WindageDial');
  windDial.position.set(0.032, 0.002, 0.006);
  turretGroup.add(windDial);

  // Forward lower support pad / angled hand-stop (left-hand IK anchor)
  const foregripGeo = trackGeo(new THREE.BoxGeometry(0.046, 0.022, 0.076));
  const foregripPad = configureTechMesh(new THREE.Mesh(foregripGeo, rubberMat), 'ForwardSupportPad');
  foregripPad.position.set(0, 0.036, -0.145);
  mainBody.add(foregripPad);

  const leftGripPoint = new THREE.Object3D();
  leftGripPoint.name = 'leftGripPoint';
  leftGripPoint.position.set(
    SCI_FI_TARGETING_TOOL_DIMENSIONS.leftGripLocal.x,
    SCI_FI_TARGETING_TOOL_DIMENSIONS.leftGripLocal.y,
    SCI_FI_TARGETING_TOOL_DIMENSIONS.leftGripLocal.z
  );
  mainBody.add(leftGripPoint);

  // =========================================================================
  // 2. FORWARD EXTENSION (Precision cylindrical emitter aligned strictly to -Z)
  // =========================================================================
  const forwardExtension = new THREE.Group();
  forwardExtension.name = 'ForwardExtension';
  forwardExtension.position.set(0, boreY, -0.18);
  root.add(forwardExtension);

  // Stepped octagonal mounting collar flush against the receiver front bulkhead
  const collarGeo = trackGeo(new THREE.CylinderGeometry(0.034, 0.038, 0.044, 8));
  collarGeo.rotateX(Math.PI / 2);
  const collar = configureTechMesh(new THREE.Mesh(collarGeo, steelMat), 'BarrelLockCollar');
  collar.position.set(0, 0, -0.022);
  forwardExtension.add(collar);

  // Main cylindrical outer emitter shroud aligned dead-straight along -Z
  const shroudGeo = trackGeo(new THREE.CylinderGeometry(0.026, 0.028, 0.19, 24));
  shroudGeo.rotateX(Math.PI / 2);
  const shroud = configureTechMesh(new THREE.Mesh(shroudGeo, chassisMat), 'EmitterShroud');
  shroud.position.set(0, 0, -0.132);
  forwardExtension.add(shroud);

  // Circumferential machined harmonic cooling fins along the cylinder
  const finRingGeo = trackGeo(new THREE.TorusGeometry(0.028, 0.0042, 10, 24));
  for (let i = 0; i < 4; i++) {
    const fin = configureTechMesh(new THREE.Mesh(finRingGeo, titaniumMat), `CoolingFinRing_${i}`);
    fin.position.set(0, 0, -0.072 - i * 0.036);
    forwardExtension.add(fin);
  }

  // Copper calibration band near the muzzle tip
  const muzzleCopperGeo = trackGeo(new THREE.CylinderGeometry(0.029, 0.029, 0.016, 24));
  muzzleCopperGeo.rotateX(Math.PI / 2);
  const muzzleCopper = configureTechMesh(new THREE.Mesh(muzzleCopperGeo, copperMat), 'CalibrationBand');
  muzzleCopper.position.set(0, 0, -0.214);
  forwardExtension.add(muzzleCopper);

  // Twin parallel lateral stabilizer guide rods flanking the cylindrical barrel
  const rodGeo = trackGeo(new THREE.CylinderGeometry(0.005, 0.005, 0.218, 12));
  rodGeo.rotateX(Math.PI / 2);
  for (const side of [-1, 1] as const) {
    const rod = configureTechMesh(
      new THREE.Mesh(rodGeo, titaniumMat),
      `StabilizerRod_${side > 0 ? 'R' : 'L'}`
    );
    rod.position.set(side * 0.035, 0, -0.128);
    forwardExtension.add(rod);
  }

  // Front machined crown bezel ring
  const crownGeo = trackGeo(new THREE.CylinderGeometry(0.031, 0.027, 0.036, 24, 1, true));
  crownGeo.rotateX(Math.PI / 2);
  const crown = configureTechMesh(new THREE.Mesh(crownGeo, steelMat), 'EmitterCrownBezel');
  crown.material = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'SciFiTool_EmitterCrownMat',
      color: 0x4c5666,
      roughness: 0.28,
      metalness: 0.84,
      side: THREE.DoubleSide,
    })
  );
  crown.position.set(0, 0, -0.244);
  forwardExtension.add(crown);

  // Front flat crown cap framing the dark aperture
  const crownFaceGeo = trackGeo(new THREE.RingGeometry(0.017, 0.031, 24));
  const crownFace = configureTechMesh(new THREE.Mesh(crownFaceGeo, titaniumMat), 'EmitterCrownFace');
  crownFace.position.set(0, 0, -0.262);
  crownFace.rotation.y = Math.PI; // normal faces straight forward (-Z)
  forwardExtension.add(crownFace);

  // Recessed dark collimator inner bore + glowing cyan focal ring inside the tip
  const innerBoreGeo = trackGeo(new THREE.CylinderGeometry(0.0165, 0.0165, 0.06, 20));
  innerBoreGeo.rotateX(Math.PI / 2);
  const innerBore = configureTechMesh(new THREE.Mesh(innerBoreGeo, boreDarkMat), 'InnerCollimatorBore');
  innerBore.position.set(0, 0, -0.232);
  forwardExtension.add(innerBore);

  const focalRingGeo = trackGeo(new THREE.TorusGeometry(0.0145, 0.0028, 10, 24));
  const focalRing = configureTechMesh(new THREE.Mesh(focalRingGeo, emitterGlowMat), 'EmitterFocalRing');
  focalRing.position.set(0, 0, -0.256);
  forwardExtension.add(focalRing);

  // =========================================================================
  // 3. REAR SUPPORT (Balanced arm/shoulder brace extending along +Z)
  // =========================================================================
  const rearSupport = new THREE.Group();
  rearSupport.name = 'RearSupport';
  rearSupport.position.set(0, 0, 0.146);
  root.add(rearSupport);

  // Machined rear hinge block connecting cleanly to main receiver back
  const hingeGeo = trackGeo(new THREE.BoxGeometry(0.044, 0.062, 0.03));
  const hinge = configureTechMesh(new THREE.Mesh(hingeGeo, steelMat), 'RearHingeBlock');
  hinge.position.set(0, 0.098, 0.015);
  rearSupport.add(hinge);

  const hingePinGeo = trackGeo(new THREE.CylinderGeometry(0.008, 0.008, 0.056, 12));
  const hingePin = configureTechMesh(new THREE.Mesh(hingePinGeo, titaniumMat), 'RearHingePin');
  hingePin.position.set(0, 0.098, 0.02);
  rearSupport.add(hingePin);

  // Upper horizontal structural spine bar
  const upperBarGeo = trackGeo(new THREE.BoxGeometry(0.028, 0.02, 0.132));
  const upperBar = configureTechMesh(new THREE.Mesh(upperBarGeo, chassisMat), 'RearUpperStrut');
  upperBar.position.set(0, 0.118, 0.088);
  rearSupport.add(upperBar);

  // Contoured matte rubber cheek rest resting atop the upper bar
  const cheekRestGeo = trackGeo(new THREE.BoxGeometry(0.034, 0.016, 0.092));
  const cheekRest = configureTechMesh(new THREE.Mesh(cheekRestGeo, rubberMat), 'RearCheekRest');
  cheekRest.position.set(0, 0.132, 0.086);
  rearSupport.add(cheekRest);

  // Angled lower truss brace balancing silhouette against forearm/shoulder line
  const lowerBarGeo = trackGeo(new THREE.BoxGeometry(0.024, 0.018, 0.142));
  const lowerBar = configureTechMesh(new THREE.Mesh(lowerBarGeo, armorMat), 'RearLowerBrace');
  lowerBar.position.set(0, 0.054, 0.082);
  lowerBar.rotation.x = 0.28;
  rearSupport.add(lowerBar);

  // Diagonal truss reinforcement cross-rib inside the rear frame window
  const ribGeo = trackGeo(new THREE.BoxGeometry(0.02, 0.012, 0.072));
  const crossRib = configureTechMesh(new THREE.Mesh(ribGeo, steelMat), 'RearTrussCrossRib');
  crossRib.position.set(0, 0.086, 0.095);
  crossRib.rotation.x = -0.85;
  rearSupport.add(crossRib);

  // Contoured rubberized buttpad at rear extremity (+Z)
  const buttBackPlateGeo = trackGeo(new THREE.BoxGeometry(0.038, 0.126, 0.014));
  const buttPlate = configureTechMesh(new THREE.Mesh(buttBackPlateGeo, steelMat), 'RearButtPlate');
  buttPlate.position.set(0, 0.072, 0.145);
  rearSupport.add(buttPlate);

  const buttPadGeo = trackGeo(new THREE.BoxGeometry(0.042, 0.132, 0.016));
  const buttPad = configureTechMesh(new THREE.Mesh(buttPadGeo, rubberMat), 'RearButtPad');
  buttPad.position.set(0, 0.072, 0.156 - 0.008); // rear outer face at local z ≈ +0.156 -> root z = +0.302
  buttPad.position.z = 0.148;
  rearSupport.add(buttPad);

  // Subtle horizontal grip ribs on the back face of the buttpad
  const buttRibGeo = trackGeo(new THREE.BoxGeometry(0.043, 0.006, 0.004));
  for (let i = 0; i < 6; i++) {
    const rib = configureTechMesh(new THREE.Mesh(buttRibGeo, armorMat), `ButtPadRib_${i}`);
    rib.position.set(0, 0.022 + i * 0.02, 0.157);
    rearSupport.add(rib);
  }

  // =========================================================================
  // 5. EFFECT POINT (THREE.Object3D at front aperture pointing along -Z)
  // =========================================================================
  const effectPoint = new THREE.Object3D();
  effectPoint.name = 'effectPoint';
  effectPoint.position.set(0, boreY, SCI_FI_TARGETING_TOOL_DIMENSIONS.effectPointZ);
  effectPoint.rotation.set(0, 0, 0); // local -Z aligns identically with gameplay forward axis
  root.add(effectPoint);

  const updatePulse = (elapsedSec: number, isAiming = false): void => {
    const t = Number.isFinite(elapsedSec) ? elapsedSec : 0;
    const base = isAiming ? 1.85 : 1.15;
    const amp = isAiming ? 0.55 : 0.25;
    const wave = Math.sin(t * (isAiming ? 6.5 : 2.8));
    emitterGlowMat.emissiveIntensity = base + amp * wave;
    opticGlassMat.emissiveIntensity = (isAiming ? 0.92 : 0.55) + 0.14 * wave;
    statusAmberMat.emissiveIntensity = 0.72 + 0.35 * Math.max(0, Math.sin(t * 4.2));
  };

  const attachToRightHand = (
    soldierRoot: THREE.Object3D,
    attachOptions: { replaceExisting?: boolean } = {}
  ): THREE.Object3D | null => {
    const rightHand = findSoldierRightHandBone(soldierRoot);
    if (!rightHand) {
      return null;
    }
    if (attachOptions.replaceExisting !== false) {
      const stale: THREE.Object3D[] = [];
      for (const child of rightHand.children) {
        if (child.name === root.name && child !== root) {
          stale.push(child);
        }
      }
      for (const node of stale) {
        rightHand.remove(node);
      }
    }
    root.position.set(0, 0, 0);
    root.rotation.set(0, 0, 0);
    rightHand.add(root);
    root.updateMatrixWorld(true);
    return rightHand;
  };

  const dispose = (): void => {
    if (root.parent) {
      root.parent.remove(root);
    }
    for (const geo of geometries) {
      geo.dispose();
    }
    for (const mat of materials) {
      mat.dispose();
    }
    for (const tex of textures) {
      tex.dispose();
    }
    geometries.length = 0;
    materials.length = 0;
    textures.length = 0;
  };

  root.updateMatrixWorld(true);

  return {
    root,
    mainBody,
    forwardExtension,
    rearSupport,
    gripPivot,
    effectPoint,
    leftGripPoint,
    opticLens,
    updatePulse,
    attachToRightHand,
    dispose,
  };
}
