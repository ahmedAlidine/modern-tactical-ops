import * as THREE from 'three';

/**
 * Real-world metric blueprint dimensions for the M4A1 Carbine (Scale Reference 1.0 = 0.84 m).
 *
 * Internal model coordinate system (matches game weapon convention):
 *   - Right Hand Primary Grip (`gripPivot`) is at EXACT (0, 0, 0)
 *   - +X = Right Axis
 *   - +Y = Up Axis
 *   - -Z = Forward Aim Axis (muzzle points toward -Z; when mounted inside
 *          `handGripSocket.weaponMount` with Y=180°, muzzle points strictly along
 *          `handGripSocket` +Z Forward Aim Axis matching the rigging blueprint)
 */
export const M4A1_CARBINE_DIMENSIONS = {
  totalLengthM: 0.79,
  buttstockRearZ: 0.235,
  muzzleTipZ: -0.555,
  boreCenterY: 0.088,
  railTopY: 0.121,
  buttstockShoulderAnchor: { x: 0, y: 0.072, z: 0.23 },
  leftHandSupportGrip: { x: -0.012, y: 0.044, z: -0.25 },
  muzzlePoint: { x: 0, y: 0.088, z: -0.555 },
  ejectionPoint: { x: 0.028, y: 0.092, z: -0.056 },
  magWellCenter: { x: 0, y: 0.026, z: -0.118 },
} as const;

export interface M4A1CarbineRig {
  /** Root THREE.Group anchored with Right Hand Primary Grip at exact (0, 0, 0). */
  root: THREE.Group;
  /** Exact (0, 0, 0) pivot placed inside the soldier's right palm. */
  gripPivot: THREE.Object3D;
  /** Rear buttpad contact point tucked into the soldier's right shoulder pocket. */
  buttstockShoulderAnchor: THREE.Object3D;
  /** Support-hand anchor cradling directly underneath the quad-rail handguard. */
  leftHandSupportGrip: THREE.Object3D;
  /** Muzzle bore exit point for flash, tracers, and ballistics. */
  muzzlePoint: THREE.Object3D;
  /** Right-side ejection port opening for spent brass casings. */
  ejectionPoint: THREE.Object3D;
  /** Detachable arched carry handle with A2 rear sight drums (hidden when custom optic is mounted). */
  carryHandleGroup: THREE.Group;
  /** Curved 30-round STANAG magazine group (animated during reload). */
  magGroup: THREE.Group;
  /** Bolt carrier + rear T-latch charging handle group (animated on fire/reload). */
  boltGroup: THREE.Group;
  /** Top Picatinny rail height for co-witness optics alignment. */
  topRailY: number;
  /** Center Z coordinate along the flat-top receiver rail. */
  topRailZ: number;
  /** Frees all allocated geometries, materials, and procedural textures. */
  dispose: () => void;
}

function createProceduralCanvasTexture(
  width: number,
  height: number,
  isColor: boolean,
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
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Adds machined Picatinny MIL-STD-1913 teeth along Z at a specified Y/X offset.
 */
function addPicatinnyRailTeeth(
  parent: THREE.Object3D,
  geoTracker: THREE.BufferGeometry[],
  mat: THREE.Material,
  opts: {
    axis: 'top' | 'bottom' | 'left' | 'right';
    x: number;
    y: number;
    zStart: number;
    zEnd: number;
    step: number;
    toothLen: number;
    toothWidth: number;
    toothDepth: number;
  }
): void {
  const zMin = Math.min(opts.zStart, opts.zEnd);
  const zMax = Math.max(opts.zStart, opts.zEnd);
  const count = Math.max(1, Math.floor((zMax - zMin) / opts.step));
  const geo =
    opts.axis === 'top' || opts.axis === 'bottom'
      ? new THREE.BoxGeometry(opts.toothWidth, opts.toothDepth, opts.toothLen)
      : new THREE.BoxGeometry(opts.toothDepth, opts.toothWidth, opts.toothLen);
  geoTracker.push(geo);

  const inst = new THREE.InstancedMesh(geo, mat, count);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < count; i++) {
    const z = zMin + (i + 0.5) * opts.step;
    dummy.position.set(opts.x, opts.y, z);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    inst.setMatrixAt(i, dummy.matrix);
  }
  inst.instanceMatrix.needsUpdate = true;
  inst.computeBoundingSphere();
  parent.add(inst);
}

/**
 * Builds the blueprint-accurate procedural 3D M4A1 Carbine (0.84 m, scale 1.0)
 * using composite metallic/polymer PBR materials matching the rigging reference:
 *   1. Collapsible M4 Waffle Buttstock + Buffer Tube + Shoulder Anchor
 *   2. Forged Upper & Lower Receivers + Brass Deflector + Forward Assist + Dust Cover
 *   3. Detachable Carry Handle + A2 Rear Sight Drums
 *   4. A2 Ribbed Pistol Grip centered at exact (0, 0, 0) (`gripPivot`)
 *   5. Curved 30-round STANAG Magazine (`magGroup`)
 *   6. KAC M4 Quad-Rail Handguard + Vented Panels + `leftHandSupportGrip`
 *   7. Triangular A-Frame Front Sight Post (FSP) + Bayonet Lug + Sling Swivel
 *   8. Stepped M4 Profile Barrel (M203 notch) + Slotted A2 Birdcage Flash Hider
 */
export function createM4A1Carbine(options?: { name?: string }): M4A1CarbineRig {
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };
  const trackTex = <T extends THREE.Texture | null>(t: T): T => {
    if (t) textures.push(t);
    return t;
  };

  // --- Procedural PBR Surface Textures (Node-safe) ---
  const anodizedAlbedoTex = trackTex(
    createProceduralCanvasTexture(256, 256, true, (ctx, w, h) => {
      ctx.fillStyle = '#444d58';
      ctx.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 2) {
        const shift = ((y * 7 + 3) % 11) - 5;
        ctx.fillStyle =
          shift > 0 ? 'rgba(155,172,192,0.08)' : 'rgba(22,26,32,0.10)';
        ctx.fillRect(0, y, w, 1);
      }
      for (let i = 0; i < 240; i++) {
        const rx = (i * 59) % w;
        const ry = (i * 37) % h;
        ctx.fillStyle =
          i % 3 === 0 ? 'rgba(135,150,168,0.09)' : 'rgba(24,28,34,0.08)';
        ctx.fillRect(rx, ry, 18, 2);
      }
    })
  );

  const gripKnurlBumpTex = trackTex(
    createProceduralCanvasTexture(128, 128, false, (ctx, w, h) => {
      ctx.fillStyle = '#808080';
      ctx.fillRect(0, 0, w, h);
      // Diamond checkering + horizontal grip ribs
      ctx.strokeStyle = '#b6b6b6';
      ctx.lineWidth = 2;
      for (let y = 0; y < h; y += 8) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }
      ctx.strokeStyle = '#525252';
      ctx.lineWidth = 1;
      for (let i = -h; i < w + h; i += 12) {
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i + h, h);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(i + h, 0);
        ctx.lineTo(i, h);
        ctx.stroke();
      }
    })
  );

  const magSteelTex = trackTex(
    createProceduralCanvasTexture(128, 128, true, (ctx, w, h) => {
      ctx.fillStyle = '#2d333b';
      ctx.fillRect(0, 0, w, h);
      for (let x = 0; x < w; x += 4) {
        ctx.fillStyle =
          x % 8 === 0 ? 'rgba(115,130,148,0.08)' : 'rgba(12,15,19,0.12)';
        ctx.fillRect(x, 0, 2, h);
      }
      // Subtle magazine handling wear along edges
      ctx.fillStyle = 'rgba(135,148,162,0.10)';
      ctx.fillRect(0, 0, w, 6);
      ctx.fillRect(0, h - 8, w, 8);
    })
  );

  // --- Calibrated PBR Materials (distinct roughness & metalness contrast >= 0.25) ---
  const anodizedRecMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: anodizedAlbedoTex ? 0xffffff : 0x444d58,
      map: anodizedAlbedoTex ?? undefined,
      roughness: 0.38,
      metalness: 0.74,
    })
  );
  const parkerizedSteelMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x2a3038,
      roughness: 0.32,
      metalness: 0.86,
    })
  );
  const chromeBoltMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x8b949f,
      roughness: 0.24,
      metalness: 0.92,
    })
  );
  const mattePolymerMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x262b32,
      bumpMap: gripKnurlBumpTex ?? undefined,
      bumpScale: 0.0025,
      roughness: 0.82,
      metalness: 0.08,
    })
  );
  const rubberButtMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1a1e23,
      bumpMap: gripKnurlBumpTex ?? undefined,
      bumpScale: 0.003,
      roughness: 0.92,
      metalness: 0.04,
    })
  );
  const stanagMagMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: magSteelTex ? 0xffffff : 0x39414b,
      map: magSteelTex ?? undefined,
      roughness: 0.46,
      metalness: 0.68,
    })
  );
  const slotRecessMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x121519,
      roughness: 0.94,
      metalness: 0.14,
    })
  );

  // --- Root & Exact Blueprint Rigging Anchors ---
  const root = new THREE.Group();
  root.name = options?.name ?? 'M4A1Carbine';

  // 1. Right Hand Primary Grip Pivot at EXACT (0, 0, 0)
  const gripPivot = new THREE.Object3D();
  gripPivot.name = 'RightHandPrimaryGrip';
  gripPivot.position.set(0, 0, 0);
  root.add(gripPivot);

  // 2. Buttstock Shoulder Anchor at rear buttpad curve
  const buttstockShoulderAnchor = new THREE.Object3D();
  buttstockShoulderAnchor.name = 'ButtstockShoulderAnchor';
  buttstockShoulderAnchor.position.set(
    M4A1_CARBINE_DIMENSIONS.buttstockShoulderAnchor.x,
    M4A1_CARBINE_DIMENSIONS.buttstockShoulderAnchor.y,
    M4A1_CARBINE_DIMENSIONS.buttstockShoulderAnchor.z
  );
  root.add(buttstockShoulderAnchor);

  // 3. Left Hand Support Grip directly underneath the quad-rail handguard
  const leftHandSupportGrip = new THREE.Object3D();
  leftHandSupportGrip.name = 'LeftHandSupportGrip';
  leftHandSupportGrip.position.set(
    M4A1_CARBINE_DIMENSIONS.leftHandSupportGrip.x,
    M4A1_CARBINE_DIMENSIONS.leftHandSupportGrip.y,
    M4A1_CARBINE_DIMENSIONS.leftHandSupportGrip.z
  );
  root.add(leftHandSupportGrip);

  // 4. Muzzle Point (front exit of A2 birdcage flash hider)
  const muzzlePoint = new THREE.Object3D();
  muzzlePoint.name = 'muzzlePoint';
  muzzlePoint.position.set(
    M4A1_CARBINE_DIMENSIONS.muzzlePoint.x,
    M4A1_CARBINE_DIMENSIONS.muzzlePoint.y,
    M4A1_CARBINE_DIMENSIONS.muzzlePoint.z
  );
  root.add(muzzlePoint);

  // 5. Ejection Point (right-side dust cover)
  const ejectionPoint = new THREE.Object3D();
  ejectionPoint.name = 'ejectionPoint';
  ejectionPoint.position.set(
    M4A1_CARBINE_DIMENSIONS.ejectionPoint.x,
    M4A1_CARBINE_DIMENSIONS.ejectionPoint.y,
    M4A1_CARBINE_DIMENSIONS.ejectionPoint.z
  );
  root.add(ejectionPoint);

  const boreY = M4A1_CARBINE_DIMENSIONS.boreCenterY;

  // =========================================================================
  // 1. PISTOL GRIP & TRIGGER GROUP (Centered exactly around (0, 0, 0))
  // =========================================================================
  const gripGroup = new THREE.Group();
  gripGroup.name = 'PistolGrip';
  root.add(gripGroup);

  const gripShape = new THREE.Shape();
  gripShape.moveTo(-0.022, 0.045);
  gripShape.lineTo(0.022, 0.045);
  gripShape.lineTo(0.042, -0.056);
  gripShape.lineTo(0.004, -0.062);
  gripShape.lineTo(-0.004, -0.022);
  gripShape.lineTo(-0.015, -0.006); // A2 finger nub
  gripShape.lineTo(-0.008, 0.012);
  gripShape.lineTo(-0.022, 0.045);

  const gripGeo = trackGeo(
    new THREE.ExtrudeGeometry(gripShape, {
      depth: 0.028,
      bevelEnabled: true,
      bevelThickness: 0.004,
      bevelSize: 0.003,
      bevelSegments: 2,
    })
  );
  // Rotate so shape's X runs along +Z (rearward) and extrusion centers on X=0
  gripGeo.translate(0, 0, -0.014);
  gripGeo.rotateY(-Math.PI / 2);
  const pistolGripMesh = new THREE.Mesh(gripGeo, mattePolymerMat);
  pistolGripMesh.position.set(0, 0.004, 0.0);
  gripGroup.add(pistolGripMesh);

  // Grip cap at bottom
  const gripCap = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.032, 0.008, 0.04)),
    rubberButtMat
  );
  gripCap.position.set(0, -0.056, 0.022);
  gripCap.rotation.x = 0.14;
  gripGroup.add(gripCap);

  // Trigger guard loop & curved trigger shoe (just forward of grip pivot)
  const triggerGuardLower = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.013, 0.005, 0.06)),
    parkerizedSteelMat
  );
  triggerGuardLower.position.set(0, 0.021, -0.046);
  const triggerGuardFront = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.013, 0.022, 0.006)),
    parkerizedSteelMat
  );
  triggerGuardFront.position.set(0, 0.031, -0.074);
  const triggerShoe = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.005, 0.021, 0.007)),
    parkerizedSteelMat
  );
  triggerShoe.position.set(0, 0.035, -0.038);
  triggerShoe.rotation.x = 0.28;
  gripGroup.add(triggerGuardLower, triggerGuardFront, triggerShoe);

  // =========================================================================
  // 2. UPPER & LOWER RECEIVERS (Forged M4A1 Flat-Top Receiver)
  // =========================================================================
  const receiverGroup = new THREE.Group();
  receiverGroup.name = 'MainReceiver';
  root.add(receiverGroup);

  // Lower receiver core
  const lowerRec = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.038, 0.038, 0.196)),
    anodizedRecMat
  );
  lowerRec.position.set(0, 0.062, -0.055);
  receiverGroup.add(lowerRec);

  // Flared STANAG Magwell
  const magwell = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.04, 0.05, 0.074)),
    anodizedRecMat
  );
  magwell.position.set(0, 0.044, -0.118);
  const magwellLip = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.044, 0.008, 0.079)),
    parkerizedSteelMat
  );
  magwellLip.position.set(0, 0.019, -0.118);
  receiverGroup.add(magwell, magwellLip);

  // Upper receiver cylindrical-top profile
  const upperRecBox = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.04, 0.038, 0.205)),
    anodizedRecMat
  );
  upperRecBox.position.set(0, boreY + 0.002, -0.056);
  const upperRecCrown = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.019, 0.019, 0.205, 14)),
    anodizedRecMat
  );
  upperRecCrown.rotation.x = Math.PI / 2;
  upperRecCrown.position.set(0, boreY + 0.011, -0.056);
  receiverGroup.add(upperRecBox, upperRecCrown);

  // Flat-top MIL-STD-1913 receiver rail base & teeth
  const upperRailBase = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.021, 0.009, 0.194)),
    parkerizedSteelMat
  );
  upperRailBase.position.set(0, M4A1_CARBINE_DIMENSIONS.railTopY - 0.004, -0.055);
  receiverGroup.add(upperRailBase);
  addPicatinnyRailTeeth(receiverGroup, geometries, parkerizedSteelMat, {
    axis: 'top',
    x: 0,
    y: M4A1_CARBINE_DIMENSIONS.railTopY + 0.002,
    zStart: -0.145,
    zEnd: 0.036,
    step: 0.012,
    toothLen: 0.006,
    toothWidth: 0.0215,
    toothDepth: 0.0045,
  });

  // Right-side Ejection Port, Hinged Dust Cover, Shell Deflector & Forward Assist
  const ejectionPort = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.006, 0.018, 0.068)),
    slotRecessMat
  );
  ejectionPort.position.set(0.02, boreY + 0.004, -0.056);
  const dustCover = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.004, 0.016, 0.066)),
    parkerizedSteelMat
  );
  dustCover.position.set(0.025, boreY - 0.008, -0.056);
  dustCover.rotation.z = -0.35;
  const brassDeflector = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.014, 0.022, 0.022)),
    anodizedRecMat
  );
  brassDeflector.position.set(0.022, boreY + 0.003, -0.004);
  brassDeflector.rotation.y = 0.25;
  const forwardAssistHousing = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.008, 0.009, 0.034, 12)),
    anodizedRecMat
  );
  forwardAssistHousing.rotation.x = Math.PI / 2;
  forwardAssistHousing.rotation.y = -0.22;
  forwardAssistHousing.position.set(0.024, boreY + 0.001, 0.024);
  const forwardAssistPlunger = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.0055, 0.0055, 0.01, 10)),
    parkerizedSteelMat
  );
  forwardAssistPlunger.rotation.x = Math.PI / 2;
  forwardAssistPlunger.rotation.y = -0.22;
  forwardAssistPlunger.position.set(0.028, boreY + 0.001, 0.043);
  receiverGroup.add(
    ejectionPort,
    dustCover,
    brassDeflector,
    forwardAssistHousing,
    forwardAssistPlunger
  );

  // Fire selector switch, magazine catch & takedown pins
  const selectorL = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.007, 0.007, 0.02)),
    parkerizedSteelMat
  );
  selectorL.position.set(-0.021, 0.06, 0.01);
  const magCatch = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.006, 0.011, 0.014)),
    parkerizedSteelMat
  );
  magCatch.position.set(0.021, 0.056, -0.095);
  const boltCatch = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.006, 0.022, 0.01)),
    parkerizedSteelMat
  );
  boltCatch.position.set(-0.021, 0.064, -0.088);
  receiverGroup.add(selectorL, magCatch, boltCatch);

  // Animated Bolt Carrier & Rear T-Latch Charging Handle
  const boltGroup = new THREE.Group();
  boltGroup.name = 'BoltGroup';
  const boltCarrier = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.01, 0.016, 0.064)),
    chromeBoltMat
  );
  boltCarrier.position.set(0.017, boreY + 0.004, -0.056);
  const chargingStem = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.014, 0.009, 0.028)),
    parkerizedSteelMat
  );
  chargingStem.position.set(0, boreY + 0.022, 0.044);
  const chargingTLatch = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.036, 0.01, 0.012)),
    parkerizedSteelMat
  );
  chargingTLatch.position.set(0, boreY + 0.022, 0.054);
  boltGroup.add(boltCarrier, chargingStem, chargingTLatch);
  root.add(boltGroup);

  // =========================================================================
  // 3. DETACHABLE CARRY HANDLE & A2 REAR SIGHT (Signature M4A1 silhouette!)
  // =========================================================================
  const carryHandleGroup = new THREE.Group();
  carryHandleGroup.name = 'CarryHandle';
  const chBaseY = M4A1_CARBINE_DIMENSIONS.railTopY + 0.004;

  const chShape = new THREE.Shape();
  chShape.moveTo(-0.082, 0);
  chShape.lineTo(0.082, 0);
  chShape.lineTo(0.082, 0.041);
  chShape.lineTo(0.052, 0.045);
  chShape.lineTo(-0.068, 0.042);
  chShape.lineTo(-0.082, 0.006);
  chShape.lineTo(-0.082, 0);

  // Iconic hollow sighting/carry tunnel cutout
  const chHole = new THREE.Path();
  chHole.moveTo(-0.055, 0.009);
  chHole.lineTo(0.044, 0.009);
  chHole.lineTo(0.044, 0.029);
  chHole.lineTo(-0.045, 0.029);
  chHole.lineTo(-0.055, 0.009);
  chShape.holes.push(chHole);

  const chGeo = trackGeo(
    new THREE.ExtrudeGeometry(chShape, {
      depth: 0.02,
      bevelEnabled: true,
      bevelThickness: 0.002,
      bevelSize: 0.0015,
      bevelSegments: 1,
    })
  );
  chGeo.translate(0, 0, -0.01);
  chGeo.rotateY(-Math.PI / 2);
  const chMesh = new THREE.Mesh(chGeo, anodizedRecMat);
  chMesh.position.set(0, chBaseY, -0.046);
  carryHandleGroup.add(chMesh);

  // Rear A2 Aperture ears + elevation & windage drums
  const earL = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.005, 0.016, 0.022)),
    parkerizedSteelMat
  );
  earL.position.set(-0.01, chBaseY + 0.045, 0.026);
  const earR = earL.clone();
  earR.position.x = 0.01;
  const windageKnob = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.0075, 0.0075, 0.012, 12)),
    parkerizedSteelMat
  );
  windageKnob.rotation.z = Math.PI / 2;
  windageKnob.position.set(0.016, chBaseY + 0.04, 0.026);
  const elevDrum = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.0085, 0.0085, 0.009, 12)),
    parkerizedSteelMat
  );
  elevDrum.position.set(0, chBaseY + 0.028, 0.028);
  carryHandleGroup.add(earL, earR, windageKnob, elevDrum);

  // Twin left-side clamping thumb-nuts
  for (const nutZ of [-0.092, 0.002]) {
    const nut = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.0085, 0.0085, 0.01, 10)),
      parkerizedSteelMat
    );
    nut.rotation.z = Math.PI / 2;
    nut.position.set(-0.018, chBaseY + 0.005, nutZ);
    carryHandleGroup.add(nut);
  }
  root.add(carryHandleGroup);

  // =========================================================================
  // 4. COLLAPSIBLE M4 WAFFLE BUTTSTOCK & BUFFER TUBE (+0.045 to +0.285)
  // =========================================================================
  const stockGroup = new THREE.Group();
  stockGroup.name = 'Buttstock';
  root.add(stockGroup);

  // Receiver end plate + castle nut
  const endPlate = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.036, 0.036, 0.008)),
    parkerizedSteelMat
  );
  endPlate.position.set(0, boreY - 0.002, 0.046);
  const castleNut = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.0185, 0.0185, 0.014, 12)),
    parkerizedSteelMat
  );
  castleNut.rotation.x = Math.PI / 2;
  castleNut.position.set(0, boreY - 0.001, 0.056);
  stockGroup.add(endPlate, castleNut);

  // Cylindrical anodized buffer tube (collapsed Position-1 tactical length)
  const bufferTube = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.0155, 0.0155, 0.155, 16)),
    anodizedRecMat
  );
  bufferTube.rotation.x = Math.PI / 2;
  bufferTube.position.set(0, boreY - 0.001, 0.136);
  stockGroup.add(bufferTube);

  // Telescoping M4 Waffle Carbine Stock Body (collapsed tactical Position-1, rear edge +0.235)
  const stockShape = new THREE.Shape();
  stockShape.moveTo(0.092, 0.021);
  stockShape.lineTo(0.223, 0.021);
  stockShape.lineTo(0.223, -0.092);
  stockShape.lineTo(0.194, -0.092);
  stockShape.lineTo(0.112, -0.018);
  stockShape.lineTo(0.092, -0.018);
  stockShape.lineTo(0.092, 0.021);

  // Skeletal waffle window cutout
  const stockCut = new THREE.Path();
  stockCut.moveTo(0.132, -0.012);
  stockCut.lineTo(0.196, -0.012);
  stockCut.lineTo(0.196, -0.064);
  stockCut.lineTo(0.132, -0.012);
  stockShape.holes.push(stockCut);

  const stockGeo = trackGeo(
    new THREE.ExtrudeGeometry(stockShape, {
      depth: 0.03,
      bevelEnabled: true,
      bevelThickness: 0.003,
      bevelSize: 0.0025,
      bevelSegments: 2,
    })
  );
  stockGeo.translate(0, 0, -0.015);
  stockGeo.rotateY(-Math.PI / 2);
  const stockMesh = new THREE.Mesh(stockGeo, mattePolymerMat);
  stockMesh.position.set(0, boreY - 0.002, 0);
  stockGroup.add(stockMesh);

  // Adjustment lever underneath buffer tube
  const adjLever = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.014, 0.012, 0.064)),
    mattePolymerMat
  );
  adjLever.position.set(0, boreY - 0.028, 0.14);
  adjLever.rotation.x = 0.08;
  stockGroup.add(adjLever);

  // Ribbed rubber buttpad at compact ButtstockShoulderAnchor rear edge (+0.235)
  const buttPad = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.036, 0.116, 0.016)),
    rubberButtMat
  );
  buttPad.position.set(0, boreY - 0.037, 0.227);
  stockGroup.add(buttPad);

  // Waffle grid relief bars on both stock faces
  for (let i = 0; i < 3; i++) {
    const bar = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.039, 0.005, 0.04)),
      parkerizedSteelMat
    );
    bar.position.set(0, boreY - 0.026 - i * 0.016, 0.194);
    stockGroup.add(bar);
  }

  // =========================================================================
  // 5. CURVED 30-ROUND STANAG MAGAZINE (`magGroup`)
  // =========================================================================
  const magGroup = new THREE.Group();
  magGroup.name = 'Magazine';
  magGroup.position.set(
    M4A1_CARBINE_DIMENSIONS.magWellCenter.x,
    M4A1_CARBINE_DIMENSIONS.magWellCenter.y,
    M4A1_CARBINE_DIMENSIONS.magWellCenter.z
  );

  // Build authentic curved banana STANAG magazine profile in YZ plane
  const magShape = new THREE.Shape();
  magShape.moveTo(-0.031, 0.022);
  magShape.lineTo(0.031, 0.022);
  magShape.lineTo(0.031, -0.048);
  magShape.quadraticCurveTo(0.024, -0.105, 0.006, -0.148);
  magShape.lineTo(-0.056, -0.132);
  magShape.quadraticCurveTo(-0.038, -0.095, -0.031, -0.048);
  magShape.lineTo(-0.031, 0.022);

  const magGeo = trackGeo(
    new THREE.ExtrudeGeometry(magShape, {
      depth: 0.023,
      bevelEnabled: true,
      bevelThickness: 0.002,
      bevelSize: 0.0015,
      bevelSegments: 1,
    })
  );
  magGeo.translate(0, 0, -0.0115);
  magGeo.rotateY(-Math.PI / 2);
  const magBody = new THREE.Mesh(magGeo, stanagMagMat);
  magGroup.add(magBody);

  // Stamped floorplate at base of curved magazine
  const magFloor = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.029, 0.009, 0.068)),
    parkerizedSteelMat
  );
  magFloor.position.set(0, -0.141, -0.025);
  magFloor.rotation.x = 0.25;
  magGroup.add(magFloor);

  // Twin vertical stamped reinforcing ribs on each side
  for (const side of [-1, 1]) {
    for (const rz of [-0.01, 0.012]) {
      const rib = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.003, 0.088, 0.006)),
        parkerizedSteelMat
      );
      rib.position.set(side * 0.0135, -0.058, rz - 0.004);
      rib.rotation.x = 0.14;
      magGroup.add(rib);
    }
  }
  root.add(magGroup);

  // =========================================================================
  // 6. KAC M4 QUAD-RAIL HANDGUARD (-0.158 to -0.342)
  // =========================================================================
  const handguardGroup = new THREE.Group();
  handguardGroup.name = 'QuadRailHandguard';
  root.add(handguardGroup);

  // Delta ring collar (tapered barrel nut lock ring against upper receiver)
  const deltaRing = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.025, 0.0285, 0.024, 18)),
    parkerizedSteelMat
  );
  deltaRing.rotation.x = Math.PI / 2;
  deltaRing.position.set(0, boreY, -0.166);
  const frontHgCap = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.024, 0.024, 0.008, 18)),
    parkerizedSteelMat
  );
  frontHgCap.rotation.x = Math.PI / 2;
  frontHgCap.position.set(0, boreY, -0.34);
  handguardGroup.add(deltaRing, frontHgCap);

  // Inner vented cylindrical heatshield core
  const hgCore = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.023, 0.023, 0.168, 18)),
    slotRecessMat
  );
  hgCore.rotation.x = Math.PI / 2;
  hgCore.position.set(0, boreY, -0.254);
  handguardGroup.add(hgCore);

  // Outer anodized aluminum shroud frame rings
  for (let i = 0; i < 8; i++) {
    const z = -0.184 - i * 0.02;
    const ribRing = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.024, 0.0032, 6, 16)),
      anodizedRecMat
    );
    ribRing.position.set(0, boreY, z);
    handguardGroup.add(ribRing);
  }

  // Quad Picatinny rail spine strips (Top / Bottom / Left / Right)
  const hgRailLen = 0.166;
  const hgMidZ = -0.254;
  const railTop = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.02, 0.009, hgRailLen)),
    parkerizedSteelMat
  );
  railTop.position.set(0, boreY + 0.027, hgMidZ);
  const railBot = railTop.clone();
  railBot.position.set(0, boreY - 0.027, hgMidZ);
  const railLeft = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.009, 0.02, hgRailLen)),
    parkerizedSteelMat
  );
  railLeft.position.set(-0.027, boreY, hgMidZ);
  const railRight = railLeft.clone();
  railRight.position.x = 0.027;
  handguardGroup.add(railTop, railBot, railLeft, railRight);

  // Machined Picatinny teeth on all 4 quad rails
  addPicatinnyRailTeeth(handguardGroup, geometries, anodizedRecMat, {
    axis: 'top',
    x: 0,
    y: boreY + 0.0325,
    zStart: -0.334,
    zEnd: -0.174,
    step: 0.0115,
    toothLen: 0.006,
    toothWidth: 0.0205,
    toothDepth: 0.004,
  });
  addPicatinnyRailTeeth(handguardGroup, geometries, anodizedRecMat, {
    axis: 'bottom',
    x: 0,
    y: boreY - 0.0325,
    zStart: -0.334,
    zEnd: -0.174,
    step: 0.0115,
    toothLen: 0.006,
    toothWidth: 0.0205,
    toothDepth: 0.004,
  });
  addPicatinnyRailTeeth(handguardGroup, geometries, anodizedRecMat, {
    axis: 'left',
    x: -0.0325,
    y: boreY,
    zStart: -0.334,
    zEnd: -0.174,
    step: 0.0115,
    toothLen: 0.006,
    toothWidth: 0.0205,
    toothDepth: 0.004,
  });
  addPicatinnyRailTeeth(handguardGroup, geometries, anodizedRecMat, {
    axis: 'right',
    x: 0.0325,
    y: boreY,
    zStart: -0.334,
    zEnd: -0.174,
    step: 0.0115,
    toothLen: 0.006,
    toothWidth: 0.0205,
    toothDepth: 0.004,
  });

  // Compact polymer ribbed rail covers flanking support grip zone
  for (const side of [-1, 1]) {
    const panel = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.006, 0.019, 0.092)),
      mattePolymerMat
    );
    panel.position.set(side * 0.032, boreY, -0.252);
    handguardGroup.add(panel);
  }

  // =========================================================================
  // 7. A-FRAME TRIANGULAR FRONT SIGHT POST (FSP) (-0.345 to -0.39)
  // =========================================================================
  const fspGroup = new THREE.Group();
  fspGroup.name = 'FrontSightPost';

  const fspShape = new THREE.Shape();
  fspShape.moveTo(-0.028, -0.014);
  fspShape.lineTo(0.024, -0.014);
  fspShape.lineTo(0.014, 0.056);
  fspShape.lineTo(-0.004, 0.072);
  fspShape.lineTo(-0.016, 0.072);
  fspShape.lineTo(-0.028, -0.014);

  // Classic hollow triangle center window inside A-frame
  const fspHole = new THREE.Path();
  fspHole.moveTo(-0.012, 0.014);
  fspHole.lineTo(0.008, 0.014);
  fspHole.lineTo(-0.002, 0.044);
  fspHole.lineTo(-0.012, 0.014);
  fspShape.holes.push(fspHole);

  const fspGeo = trackGeo(
    new THREE.ExtrudeGeometry(fspShape, {
      depth: 0.014,
      bevelEnabled: true,
      bevelThickness: 0.0015,
      bevelSize: 0.0012,
      bevelSegments: 1,
    })
  );
  fspGeo.translate(0, 0, -0.007);
  fspGeo.rotateY(-Math.PI / 2);
  const fspTower = new THREE.Mesh(fspGeo, parkerizedSteelMat);
  fspTower.position.set(0, boreY, -0.368);
  fspGroup.add(fspTower);

  // Protective front sight ears & aiming post pin
  for (const side of [-1, 1]) {
    const fspEar = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.0035, 0.016, 0.012)),
      parkerizedSteelMat
    );
    fspEar.position.set(side * 0.009, boreY + 0.078, -0.358);
    fspGroup.add(fspEar);
  }
  const fspPin = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.0016, 0.0022, 0.014, 8)),
    parkerizedSteelMat
  );
  fspPin.position.set(0, boreY + 0.076, -0.358);
  // Bayonet lug + sling swivel ring under gas block
  const bayonetLug = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.011, 0.014, 0.018)),
    parkerizedSteelMat
  );
  bayonetLug.position.set(0, boreY - 0.022, -0.356);
  const slingSwivel = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.011, 0.002, 6, 12)),
    parkerizedSteelMat
  );
  slingSwivel.rotation.y = Math.PI / 2;
  slingSwivel.position.set(0, boreY - 0.031, -0.376);
  fspGroup.add(fspPin, bayonetLug, slingSwivel);
  root.add(fspGroup);

  // =========================================================================
  // 8. STEPPED M4 BARREL (M203 Cutout) & A2 BIRDCAGE FLASH HIDER
  // =========================================================================
  const barrelGroup = new THREE.Group();
  barrelGroup.name = 'Barrel';
  root.add(barrelGroup);

  // Rear barrel segment inside handguard to FSP
  const barrelRear = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.01, 0.0105, 0.22, 16)),
    parkerizedSteelMat
  );
  barrelRear.rotation.x = Math.PI / 2;
  barrelRear.position.set(0, boreY, -0.265);

  // Exposed barrel segment ahead of FSP with iconic M203 cutout step
  const barrelMid = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.0092, 0.0092, 0.056, 16)),
    parkerizedSteelMat
  );
  barrelMid.rotation.x = Math.PI / 2;
  barrelMid.position.set(0, boreY, -0.415);

  const m203Notch = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.0074, 0.0074, 0.022, 16)),
    parkerizedSteelMat
  );
  m203Notch.rotation.x = Math.PI / 2;
  m203Notch.position.set(0, boreY, -0.454);

  const barrelFront = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.0094, 0.0094, 0.036, 16)),
    parkerizedSteelMat
  );
  barrelFront.rotation.x = Math.PI / 2;
  barrelFront.position.set(0, boreY, -0.483);

  const crushWasher = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.0112, 0.0102, 0.006, 14)),
    chromeBoltMat
  );
  crushWasher.rotation.x = Math.PI / 2;
  crushWasher.position.set(0, boreY, -0.504);

  barrelGroup.add(barrelRear, barrelMid, m203Notch, barrelFront, crushWasher);

  // Slotted A2 Birdcage Flash Hider (-0.507 to -0.555)
  const flashHiderGroup = new THREE.Group();
  flashHiderGroup.name = 'FlashHider';
  const fhBody = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.0115, 0.0115, 0.048, 16)),
    parkerizedSteelMat
  );
  fhBody.rotation.x = Math.PI / 2;
  fhBody.position.set(0, boreY, -0.531);
  flashHiderGroup.add(fhBody);

  // 5 radial birdcage vent slots around the flash hider
  for (let i = 0; i < 5; i++) {
    const angle = (i / 5) * Math.PI * 1.4 - Math.PI * 0.7;
    const slot = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.0038, 0.004, 0.022)),
      slotRecessMat
    );
    slot.position.set(
      Math.sin(angle) * 0.0112,
      boreY + Math.cos(angle) * 0.0112,
      -0.534
    );
    slot.rotation.z = -angle;
    flashHiderGroup.add(slot);
  }
  // Dark recessed muzzle bore crown at exact tip (-0.555)
  const boreHole = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.0052, 0.0052, 0.006, 12)),
    slotRecessMat
  );
  boreHole.rotation.x = Math.PI / 2;
  boreHole.position.set(0, boreY, -0.5535);
  flashHiderGroup.add(boreHole);
  root.add(flashHiderGroup);

  const dispose = (): void => {
    geometries.forEach((g) => g.dispose());
    materials.forEach((m) => m.dispose());
    textures.forEach((t) => t.dispose());
  };

  return {
    root,
    gripPivot,
    buttstockShoulderAnchor,
    leftHandSupportGrip,
    muzzlePoint,
    ejectionPoint,
    carryHandleGroup,
    magGroup,
    boltGroup,
    topRailY: M4A1_CARBINE_DIMENSIONS.railTopY,
    topRailZ: -0.055,
    dispose,
  };
}
