import * as THREE from 'three';
import { SolidBox3D } from './campAssets';
import { groundHeightAt } from './terrain';
import { AircraftCameraMode, AircraftMissileType } from '../types/controls';
import {
  createF16MaterialBundle,
  drawF16CenterGauges,
  drawF16DedStrip,
  drawF16IcpTexture,
  drawF16LiveHud,
  drawF16RadarMfd,
  drawF16SmsMfd,
} from './f16Textures';

/**
 * Compatibility export kept for any caller referencing weathering hook.
 */
export function applyP40RealisticWeathering(
  _target: THREE.Object3D,
  _maxAnisotropy = 4
): () => void {
  return () => {};
}

export interface P40FlightConfig {
  id: number;
  homeX: number;
  homeZ: number;
  homeYaw: number;
  maxAnisotropy?: number;
}

export interface P40FlightInput {
  delta: number;
  elapsed: number;
  throttle: number; // 0..1
  pitchInput: number; // -1 (dive) .. +1 (climb)
  rollInput: number; // -1 (bank left) .. +1 (bank right)
  gearDown: boolean;
  isPlayerControlled: boolean;
  cameraMode: AircraftCameraMode;
  worldColliders: SolidBox3D[];
  otherAircrafts: P40AircraftInstance[];
  damageSpeedScale?: number;
  selectedMissileType?: AircraftMissileType;
  lockLabel?: string;
  radarBlips?: Array<{ dx: number; dz: number; isAir: boolean }>;
  onCrash?: (pos: THREE.Vector3) => void;
  onTouchdown?: (speedMs: number) => void;
}

export interface P40AircraftInstance {
  id: number;
  root: THREE.Group;
  cockpitCamMount: THREE.Object3D;
  chaseCamTarget: THREE.Object3D;
  mgMuzzles: THREE.Object3D[];
  rocketHardpoints: THREE.Object3D[];
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  yaw: number;
  pitch: number;
  roll: number;
  speed: number;
  throttle: number;
  gearDown: boolean;
  gearDeploy: number;
  rocketsLeft: number;
  maxRockets: number;
  selectedMissileType: AircraftMissileType;
  aim9xLeft: number;
  maxAim9x: number;
  agm65Left: number;
  maxAgm65: number;
  flaresLeft: number;
  maxFlares: number;
  flareRefillSecondsLeft: number;
  mgCooldown: number;
  nextMgIdx: number;
  rocketReloadTimer: number;
  isGrounded: boolean;
  isManned: boolean;
  readonly fuelPct: number;
  readonly isStalling: boolean;
  readonly isOutOfAirspace: boolean;
  readonly isRefueling: boolean;
  homeX: number;
  homeZ: number;
  homeYaw: number;
  colliderBox: SolidBox3D;
  update: (input: P40FlightInput) => void;
  applyRemoteState: (state: {
    x: number;
    y: number;
    z: number;
    yaw: number;
    pitch: number;
    roll: number;
    speed: number;
    throttle: number;
    gearDown: boolean;
    manned: boolean;
    delta: number;
  }) => void;
  setDestroyedState: (destroyed: boolean) => void;
  toggleMissileType: () => AircraftMissileType;
  consumeGuidedMissile: (
    type: AircraftMissileType
  ) => { origin: THREE.Vector3; dir: THREE.Vector3 } | null;
  consumeRocket: () => { origin: THREE.Vector3; dir: THREE.Vector3 } | null;
  consumeMgRound: () => { origin: THREE.Vector3; dir: THREE.Vector3 } | null;
  consumeFlareSalvo: (consume?: boolean) => {
    leftOrigin: THREE.Vector3;
    rightOrigin: THREE.Vector3;
    aftDir: THREE.Vector3;
    rightDir: THREE.Vector3;
    upDir: THREE.Vector3;
    carrierVel: THREE.Vector3;
  } | null;
  stopImmediately: () => void;
  resetToHome: () => void;
  dispose: () => void;
}

// Pre-allocated math helpers (zero per-frame GC allocations)
const _fwd = new THREE.Vector3();
const _up = new THREE.Vector3();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
const _quat = new THREE.Quaternion();
const _invQuat = new THREE.Quaternion();
const _tmpOrigin = new THREE.Vector3();
const _tmpDir = new THREE.Vector3();
const _boxLocal = new THREE.Vector3();
const _pushOut = new THREE.Vector3();

// Exact F-16 Fighting Falcon physical dimensions matching attached blueprint:
// Length: 15.06 m (-7.53 nose pitot tip .. +7.53 nozzle lip)
// Wingspan: 9.96 m (-4.98 port AIM-120 fin .. +4.98 starboard AIM-120 fin)
// Height: 4.88 m (ground y=0 at tricycle tires .. y=4.88 top tip of vertical fin)
const CG_HEIGHT_ON_GEAR = 1.62;
const CG_HEIGHT_BELLY = 0.85;
const PARKED_PITCH = 0.0; // Tricycle gear rests level!
const MAX_SPEED = 112; // Exciting smooth jet top speed (~403 km/h arcade display)
const STALL_SPEED = 18;
const AIRSPACE_HALF_EXTENT = 1200;
const AIRSPACE_MAX_ALT = 450;

/**
 * Helper: Builds a smoothly lofted tubular/blended fuselage geometry from axial stations.
 * Each station specifies [z, halfWidth, yTop, yBottom, chineFlare].
 * Watertight end caps and outward-facing winding ensure solid opaque rendering with FrontSide.
 */
function buildLoftedFuselageGeo(
  stations: Array<[number, number, number, number, number]>,
  radialSegs = 28,
  capFront = true,
  capRear = true
): THREE.BufferGeometry {
  const numStations = stations.length;
  const cols = radialSegs + 1;
  const extraCaps = (capFront ? 1 : 0) + (capRear ? 1 : 0);
  const positions = new Float32Array((numStations * cols + extraCaps) * 3);
  const uvs = new Float32Array((numStations * cols + extraCaps) * 2);
  const indices: number[] = [];

  for (let s = 0; s < numStations; s++) {
    const [z, hw, yTop, yBot, chine] = stations[s];
    const v = s / (numStations - 1);
    const yMid = 0.5 * (yTop + yBot);
    const rTop = Math.max(0.01, yTop - yMid);
    const rBot = Math.max(0.01, yMid - yBot);

    for (let i = 0; i <= radialSegs; i++) {
      const u = i / radialSegs;
      const theta = u * Math.PI * 2; // 0 = bottom, PI/2 = right, PI = top, 3PI/2 = left
      const sinT = Math.sin(theta);
      const cosT = Math.cos(theta);

      // Subtle F-16 horizontal chine/strake bulge near mid-equator (|sinT| close to 1)
      const chineBoost = 1.0 + chine * Math.pow(Math.abs(sinT), 3.0) * (1.0 - Math.abs(cosT) * 0.55);
      const x = sinT * hw * chineBoost;
      // Subtract cosT so cosT = +1 -> yBot and cosT = -1 -> yTop (complete closed cross-section)
      const y = yMid - (cosT >= 0 ? rBot : rTop) * cosT;

      const idx = s * cols + i;
      positions[idx * 3] = x;
      positions[idx * 3 + 1] = y;
      positions[idx * 3 + 2] = z;
      uvs[idx * 2] = u;
      uvs[idx * 2 + 1] = v * 2.5;
    }
  }

  for (let s = 0; s < numStations - 1; s++) {
    for (let i = 0; i < radialSegs; i++) {
      const a = s * cols + i;
      const b = a + 1;
      const c = (s + 1) * cols + i;
      const d = c + 1;
      // Outward-facing CCW winding
      indices.push(a, b, c, b, d, c);
    }
  }

  let capVertexCursor = numStations * cols;
  if (capFront) {
    const [z0, , yTop0, yBot0] = stations[0];
    const yMid0 = 0.5 * (yTop0 + yBot0);
    const cIdx = capVertexCursor++;
    positions[cIdx * 3] = 0;
    positions[cIdx * 3 + 1] = yMid0;
    positions[cIdx * 3 + 2] = z0;
    uvs[cIdx * 2] = 0.5;
    uvs[cIdx * 2 + 1] = 0;
    for (let i = 0; i < radialSegs; i++) {
      indices.push(cIdx, i + 1, i);
    }
  }
  if (capRear) {
    const last = numStations - 1;
    const [zL, , yTopL, yBotL] = stations[last];
    const yMidL = 0.5 * (yTopL + yBotL);
    const cIdx = capVertexCursor++;
    const base = last * cols;
    positions[cIdx * 3] = 0;
    positions[cIdx * 3 + 1] = yMidL;
    positions[cIdx * 3 + 2] = zL;
    uvs[cIdx * 2] = 0.5;
    uvs[cIdx * 2 + 1] = 1;
    for (let i = 0; i < radialSegs; i++) {
      indices.push(cIdx, base + i, base + i + 1);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Helper: Builds a thin NACA-profile beveled extruded wing or stabilator surface lying in XZ plane.
 */
function buildSweptAirfoilGeo(
  pointsXZ: Array<[number, number]>,
  thickness: number
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  // Shape uses (x, y) -> after rotateX(Math.PI/2), shape Y maps directly to +Z!
  shape.moveTo(pointsXZ[0][0], pointsXZ[0][1]);
  for (let i = 1; i < pointsXZ.length; i++) {
    shape.lineTo(pointsXZ[i][0], pointsXZ[i][1]);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness * 0.55,
    bevelEnabled: true,
    bevelThickness: thickness * 0.25,
    bevelSize: 0.045,
    bevelSegments: 2,
    curveSegments: 6,
  });
  geo.rotateX(Math.PI / 2);
  // Center thickness around y = 0
  geo.translate(0, thickness * 0.275, 0);
  // Normalize planar UVs so panel lines map cleanly
  const pos = geo.attributes.position;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    uv[i * 2] = (pos.getX(i) + 5.0) * 0.14;
    uv[i * 2 + 1] = (pos.getZ(i) + 4.0) * 0.14;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Helper: Builds a swept vertical fin / rudder silhouette lying in YZ plane (extruded along X).
 */
function buildVerticalSurfaceGeo(
  pointsZY: Array<[number, number]>,
  thickness: number
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  // We map shape (x -> -z, y -> y) then rotateY(Math.PI/2) so shape X -> -Z and shape Y -> +Y!
  shape.moveTo(-pointsZY[0][0], pointsZY[0][1]);
  for (let i = 1; i < pointsZY.length; i++) {
    shape.lineTo(-pointsZY[i][0], pointsZY[i][1]);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: thickness * 0.35,
    bevelSize: 0.035,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -thickness * 0.5);
  geo.rotateY(Math.PI / 2);
  // Compute clean 0..1 UVs matching tailFinTex (u: front->rear Z, v: bottom->top Y)
  const pos = geo.attributes.position;
  let minZ = Infinity;
  let maxZ = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < pos.count; i++) {
    const z = pos.getZ(i);
    const y = pos.getY(i);
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  const spanZ = Math.max(0.01, maxZ - minZ);
  const spanY = Math.max(0.01, maxY - minY);
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    uv[i * 2] = (pos.getZ(i) - minZ) / spanZ;
    uv[i * 2 + 1] = 1 - (pos.getY(i) - minY) / spanY;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Helper: Builds a detailed missile (AIM-120 AMRAAM or AGM/AIM-9) facing -Z forward.
 */
function buildMissileAssembly(
  length: number,
  radius: number,
  bodyMat: THREE.Material,
  tipMat: THREE.Material,
  darkMat: THREE.Material,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  isHeavy = false
): THREE.Group {
  const g = new THREE.Group();

  const body = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(radius, radius, length * 0.78, 12)),
    bodyMat
  );
  body.rotation.x = Math.PI / 2;
  body.position.z = length * 0.08;
  body.castShadow = false;
  g.add(body);

  const nose = new THREE.Mesh(
    trackGeo(new THREE.ConeGeometry(radius, length * 0.24, 12)),
    tipMat
  );
  nose.rotation.x = -Math.PI / 2;
  nose.position.z = -length * 0.42;
  g.add(nose);

  // Dark warhead & rocket motor stripes
  const stripeGeo = trackGeo(new THREE.CylinderGeometry(radius * 1.02, radius * 1.02, 0.09, 12));
  const stripe1 = new THREE.Mesh(stripeGeo, darkMat);
  stripe1.rotation.x = Math.PI / 2;
  stripe1.position.z = -length * 0.16;
  const stripe2 = new THREE.Mesh(stripeGeo, darkMat);
  stripe2.rotation.x = Math.PI / 2;
  stripe2.position.z = length * 0.28;
  g.add(stripe1, stripe2);

  // Rear nozzle cap
  const exhaustCap = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(radius * 0.78, radius * 0.96, 0.08, 10)),
    darkMat
  );
  exhaustCap.rotation.x = Math.PI / 2;
  exhaustCap.position.z = length * 0.48;
  g.add(exhaustCap);

  // Cruciform forward delta fins & rear control fins
  const fFinGeo = trackGeo(new THREE.BoxGeometry(radius * (isHeavy ? 4.4 : 3.8), 0.016, length * 0.11));
  const rFinGeo = trackGeo(new THREE.BoxGeometry(radius * (isHeavy ? 5.1 : 4.2), 0.018, length * 0.14));
  for (let i = 0; i < 2; i++) {
    const fFin = new THREE.Mesh(fFinGeo, darkMat);
    fFin.position.z = -length * 0.08;
    fFin.rotation.z = i === 0 ? Math.PI * 0.25 : -Math.PI * 0.25;
    const rFin = new THREE.Mesh(rFinGeo, tipMat);
    rFin.position.z = length * 0.38;
    rFin.rotation.z = i === 0 ? Math.PI * 0.25 : -Math.PI * 0.25;
    g.add(fFin, rFin);
  }

  return g;
}

/**
 * Helper: Builds a treaded rubber aircraft tire with alloy rim & hub cap.
 */
function buildAircraftWheel(
  radius: number,
  width: number,
  tireMat: THREE.Material,
  rimMat: THREE.Material,
  darkMat: THREE.Material,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T
): THREE.Group {
  const wg = new THREE.Group();
  const tire = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(radius, radius, width, 20)),
    tireMat
  );
  tire.rotation.z = Math.PI / 2;
  tire.castShadow = false;
  wg.add(tire);

  const shoulderGeo = trackGeo(new THREE.TorusGeometry(radius * 0.84, width * 0.16, 8, 20));
  for (const sx of [-1, 1]) {
    const s = new THREE.Mesh(shoulderGeo, tireMat);
    s.rotation.y = Math.PI / 2;
    s.position.x = sx * width * 0.34;
    wg.add(s);
  }

  const rim = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(radius * 0.56, radius * 0.56, width * 1.04, 16)),
    rimMat
  );
  rim.rotation.z = Math.PI / 2;
  wg.add(rim);

  const hub = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(radius * 0.22, radius * 0.22, width * 1.12, 12)),
    darkMat
  );
  hub.rotation.z = Math.PI / 2;
  wg.add(hub);

  return wg;
}

export function createP40Aircraft(config: P40FlightConfig): P40AircraftInstance {
  const root = new THREE.Group();
  root.name = `f16_falcon_${config.id}`;

  const matBundle = createF16MaterialBundle(config.maxAnisotropy ?? 4);
  const disposables = {
    geos: [] as THREE.BufferGeometry[],
    mats: [] as THREE.Material[],
    texs: [] as THREE.Texture[],
  };
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposables.geos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposables.mats.push(m);
    return m;
  };
  const trackTex = <T extends THREE.Texture>(t: T): T => {
    disposables.texs.push(t);
    return t;
  };

  const airframe = new THREE.Group();
  root.add(airframe);

  // =========================================================================
  // 1. EXACT F-16 BLENDED WING-BODY FUSELAGE (Total Length 15.06m: z = -7.53..+7.53)
  // =========================================================================
  // [z, halfWidth, yTop, yBottom, chineFlare]
  const fuselageGeo = trackGeo(
    buildLoftedFuselageGeo(
      [
        [-5.18, 0.44, 0.34, -0.34, 0.04], // radome seam
        [-4.55, 0.56, 0.46, -0.44, 0.08], // forward avionics bay
        [-3.82, 0.65, 0.48, -0.5, 0.22],  // cockpit front edge / LEX starts
        [-2.45, 0.78, 0.34, -0.5, 0.38],  // recessed cockpit well so HUD/MFDs sit cleanly inside
        [-1.05, 0.96, 0.38, -0.48, 0.44], // rear canopy / wide wing-body blend
        [0.45, 1.06, 0.62, -0.46, 0.36],  // dorsal spine behind bubble canopy
        [1.95, 1.08, 0.58, -0.45, 0.28],  // mid body over wing root
        [3.55, 0.94, 0.52, -0.42, 0.22],  // aft fuselage tapering toward tail
        [5.05, 0.74, 0.44, -0.38, 0.14],  // aft engine bay fairing
        [6.18, 0.58, 0.38, -0.38, 0.04],  // circular nozzle mounting collar
      ],
      30
    )
  );
  const fuselageMesh = new THREE.Mesh(fuselageGeo, matBundle.airframeMat);
  fuselageMesh.castShadow = false;
  fuselageMesh.receiveShadow = false;
  airframe.add(fuselageMesh);

  // Dorsal spine ridge (smooth aero spine behind bubble canopy into vertical tail root)
  const spineGeo = trackGeo(
    buildLoftedFuselageGeo(
      [
        [-0.08, 0.36, 1.02, 0.5, 0.05],
        [0.85, 0.34, 0.94, 0.48, 0.05],
        [2.25, 0.3, 0.82, 0.44, 0.04],
        [3.6, 0.27, 0.72, 0.4, 0.04],
        [5.35, 0.24, 0.62, 0.34, 0.02],
      ],
      16
    )
  );
  const spineMesh = new THREE.Mesh(spineGeo, matBundle.airframeMat);
  spineMesh.castShadow = false;
  spineMesh.receiveShadow = false;
  airframe.add(spineMesh);

  // Conical Ogive Dielectric Radome (z = -5.18 .. -7.08) + Stainless Pitot Probe (to -7.53)
  const radomeGeo = trackGeo(
    buildLoftedFuselageGeo(
      [
        [-7.08, 0.022, 0.018, -0.018, 0.0],
        [-6.65, 0.14, 0.11, -0.11, 0.0],
        [-6.12, 0.27, 0.21, -0.21, 0.02],
        [-5.62, 0.37, 0.29, -0.29, 0.03],
        [-5.18, 0.44, 0.34, -0.34, 0.04],
      ],
      24
    )
  );
  const radomeMesh = new THREE.Mesh(radomeGeo, matBundle.radomeMat);
  radomeMesh.castShadow = false;
  radomeMesh.receiveShadow = false;
  airframe.add(radomeMesh);

  // Pitot tip extending nose to exact z = -7.53 m
  const pitotBase = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.011, 0.02, 0.24, 8)),
    matBundle.gunmetalMat
  );
  pitotBase.rotation.x = -Math.PI / 2;
  pitotBase.position.set(0, 0, -7.2);
  const pitotTip = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.005, 0.011, 0.24, 8)),
    matBundle.rimMat
  );
  pitotTip.rotation.x = -Math.PI / 2;
  pitotTip.position.set(0, 0, -7.41);
  airframe.add(pitotBase, pitotTip);

  // 4 Signature F-16 IFF "Bird Slicer" Antennas ahead of canopy windshield
  const iffGeo = trackGeo(new THREE.BoxGeometry(0.016, 0.075, 0.14));
  for (let i = 0; i < 4; i++) {
    const xOff = -0.19 + i * 0.126;
    const iff = new THREE.Mesh(iffGeo, matBundle.canopyRimMat);
    iff.position.set(xOff, 0.49, -4.62);
    airframe.add(iff);
  }

  // Left Wing-Root M61 Vulcan 20mm Rotary Cannon Muzzle Fairing (real F-16 port side!)
  const gunBlister = new THREE.Mesh(
    trackGeo(new THREE.CapsuleGeometry(0.095, 0.68, 6, 12)),
    matBundle.airframeMat
  );
  gunBlister.rotation.x = Math.PI / 2;
  gunBlister.position.set(-0.74, 0.26, -2.02);
  gunBlister.scale.set(0.85, 1.0, 0.72);
  airframe.add(gunBlister);
  const gunPort = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.052, 0.052, 0.18, 12)),
    matBundle.intakeInsideMat
  );
  gunPort.rotation.x = Math.PI / 2;
  gunPort.position.set(-0.74, 0.26, -2.42);
  airframe.add(gunPort);

  // Recessed M61 Vulcan Muzzle Anchor (plus right-side twin alignment for balanced bursts)
  const mgMuzzles: THREE.Object3D[] = [];
  const gunMuzzleL = new THREE.Object3D();
  gunMuzzleL.position.set(-0.74, 0.26, -2.55);
  airframe.add(gunMuzzleL);
  mgMuzzles.push(gunMuzzleL);

  // =========================================================================
  // 2. SIGNATURE F-16 VENTRAL "SMILEY" CHIN AIR INTAKE (z = -4.18 .. +1.25)
  // =========================================================================
  const intakeGroup = new THREE.Group();
  airframe.add(intakeGroup);

  const intakeBodyGeo = trackGeo(
    buildLoftedFuselageGeo(
      [
        [-4.12, 0.56, -0.3, -0.9, 0.18],  // sharp forward lip
        [-3.45, 0.61, -0.32, -0.96, 0.16], // wide duct nacelle
        [-2.1, 0.62, -0.34, -0.98, 0.14],  // nose wheel well bulge
        [0.15, 0.58, -0.34, -0.94, 0.1],   // mid ventral duct
        [2.6, 0.52, -0.3, -0.78, 0.06],    // blends cleanly into aft fuselage
        [4.8, 0.44, -0.22, -0.56, 0.02],
      ],
      24
    )
  );
  const intakeBody = new THREE.Mesh(intakeBodyGeo, matBundle.airframeLightMat);
  intakeBody.castShadow = false;
  intakeBody.receiveShadow = false;
  intakeGroup.add(intakeBody);

  // Dark smiling compressor intake mouth cavity (signature F-16 front view!)
  const intakeMouthGeo = trackGeo(new THREE.ShapeGeometry(
    (() => {
      const sh = new THREE.Shape();
      sh.moveTo(-0.48, 0.18);
      sh.quadraticCurveTo(0, 0.25, 0.48, 0.18);
      sh.quadraticCurveTo(0.56, -0.02, 0.38, -0.22);
      sh.quadraticCurveTo(0, -0.34, -0.38, -0.22);
      sh.quadraticCurveTo(-0.56, -0.02, -0.48, 0.18);
      return sh;
    })(),
    18
  ));
  const intakeMouth = new THREE.Mesh(intakeMouthGeo, matBundle.intakeInsideMat);
  intakeMouth.position.set(0, -0.61, -4.135);
  intakeGroup.add(intakeMouth);

  // Intake splitter plate bridging chin duct to forward fuselage belly
  const splitterPlate = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.76, 0.12, 0.44)),
    matBundle.airframeMat
  );
  splitterPlate.position.set(0, -0.34, -4.16);
  intakeGroup.add(splitterPlate);

  // Sleek front chin lip ring framing the intake opening
  const intakeLip = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.46, 0.048, 10, 24)),
    matBundle.airframeLightMat
  );
  intakeLip.scale.set(1.16, 0.62, 1.0);
  intakeLip.position.set(0, -0.6, -4.12);
  intakeGroup.add(intakeLip);

  // =========================================================================
  // 3. CROPPED DELTA MAIN WINGS (EXACT 9.96m SPAN) + FLAPERONS + MISSILES
  // =========================================================================
  const makeWingHalf = (side: -1 | 1) => {
    const wg = new THREE.Group();
    const s = side;
    const wingGeo = trackGeo(
      buildSweptAirfoilGeo(
        [
          [s * 0.9, -0.82],   // root leading edge
          [s * 4.46, 2.06],   // tip leading edge
          [s * 4.46, 2.9],    // tip trailing edge
          [s * 0.9, 3.0],     // root trailing edge
        ],
        0.135
      )
    );
    const wingMesh = new THREE.Mesh(wingGeo, matBundle.airframeMat);
    wingMesh.castShadow = false;
    wingMesh.receiveShadow = false;
    wg.add(wingMesh);

    // Subtle underside lighter skin plate
    const bellyWing = new THREE.Mesh(
      trackGeo(
        buildSweptAirfoilGeo(
          [
            [s * 0.98, -0.55],
            [s * 4.3, 2.1],
            [s * 4.3, 2.75],
            [s * 0.98, 2.86],
          ],
          0.04
        )
      ),
      matBundle.airframeLightMat
    );
    bellyWing.position.y = -0.055;
    wg.add(bellyWing);

    // Opaque Low-vis US star-and-bar roundel decal patch on upper wing surface
    const decalDisc = new THREE.Mesh(
      trackGeo(new THREE.PlaneGeometry(0.95, 0.48)),
      matBundle.lowVisDecalMat
    );
    decalDisc.rotation.x = -Math.PI / 2;
    decalDisc.position.set(s * 2.72, 0.092, 1.98);
    wg.add(decalDisc);

    // Articulated Flaperon Control Surface along trailing edge
    const flaperonPivot = new THREE.Group();
    flaperonPivot.position.set(s * 2.68, 0.0, 2.95);
    const flapGeo = trackGeo(new THREE.BoxGeometry(2.68, 0.068, 0.42));
    const flap = new THREE.Mesh(flapGeo, matBundle.airframeMat);
    flap.position.set(0, 0, 0.16);
    flap.castShadow = false;
    flaperonPivot.add(flap);
    wg.add(flaperonPivot);

    // Wingtip 16S210 Launch Rail + AIM-120 AMRAAM (total span to outer fin = ±4.98m -> 9.96m EXACT!)
    const tipRail = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.11, 0.14, 2.18)),
      matBundle.missileDarkMat
    );
    tipRail.position.set(s * 4.54, 0.01, 2.26);
    tipRail.castShadow = false;
    wg.add(tipRail);

    const tipMissile = buildMissileAssembly(
      3.15,
      0.095,
      matBundle.missileBodyMat,
      matBundle.missileTipMat,
      matBundle.missileDarkMat,
      trackGeo,
      false
    );
    tipMissile.position.set(s * 4.7, 0.01, 2.16);
    wg.add(tipMissile);

    // Subtle Wingtip Navigation Lights (Red port, Green starboard)
    const navLight = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.06, 0.055, 0.14)),
      trackMat(
        new THREE.MeshBasicMaterial({
          color: s < 0 ? 0xef4444 : 0x22c55e,
        })
      )
    );
    navLight.position.set(s * 4.49, 0.055, 1.82);
    wg.add(navLight);

    // Underwing Inner & Outer Weapon Pylons
    const innerPylon = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.11, 0.28, 1.35)),
      matBundle.airframeLightMat
    );
    innerPylon.position.set(s * 2.35, -0.18, 1.98);
    wg.add(innerPylon);

    const outerPylon = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.095, 0.25, 1.18)),
      matBundle.airframeLightMat
    );
    outerPylon.position.set(s * 3.44, -0.16, 2.18);
    wg.add(outerPylon);

    airframe.add(wg);
    return { flaperonPivot };
  };

  const leftWing = makeWingHalf(-1);
  const rightWing = makeWingHalf(1);

  // 4 Launchable Underwing Missiles / Rockets mapped to rocketHardpoints
  const rocketHardpoints: THREE.Object3D[] = [];
  const hpConfigs: Array<{ x: number; y: number; z: number; heavy: boolean }> = [
    { x: -2.35, y: -0.38, z: 1.86, heavy: true },
    { x: 2.35, y: -0.38, z: 1.86, heavy: true },
    { x: -3.44, y: -0.35, z: 2.04, heavy: false },
    { x: 3.44, y: -0.35, z: 2.04, heavy: false },
  ];
  for (const hp of hpConfigs) {
    const rocketGroup = new THREE.Group();
    rocketGroup.position.set(hp.x, hp.y, hp.z);
    const msl = buildMissileAssembly(
      hp.heavy ? 2.68 : 2.32,
      hp.heavy ? 0.11 : 0.082,
      matBundle.missileBodyMat,
      matBundle.missileTipMat,
      matBundle.missileDarkMat,
      trackGeo,
      hp.heavy
    );
    rocketGroup.add(msl);
    airframe.add(rocketGroup);
    rocketHardpoints.push(rocketGroup);
  }

  // =========================================================================
  // 4. AFT FUSELAGE, VERTICAL STABILIZER, HORIZONTAL TAILPLANES & VENTRAL FINS
  //    (Replicated accurately from the attached F-16 Aft Fuselage blueprint)
  // =========================================================================
  const vFinGeo = trackGeo(
    buildVerticalSurfaceGeo(
      [
        [2.32, 0.52],  // root leading edge
        [5.66, 3.26],  // swept tip front (1.62 + 3.26 = 4.88 m!)
        [7.02, 3.26],  // tip rear
        [6.74, 0.62],  // base trailing edge
        [5.96, 0.44],  // parabrake housing step
      ],
      0.16
    )
  );
  const vFinMesh = new THREE.Mesh(vFinGeo, matBundle.tailFinMat);
  vFinMesh.castShadow = false;
  vFinMesh.receiveShadow = false;
  airframe.add(vFinMesh);

  // Sculpted Parabrake / ECM Dorsal Base Housing extending over the nozzle collar
  const tailPodGeo = trackGeo(
    buildVerticalSurfaceGeo(
      [
        [2.9, 0.46],
        [3.35, 0.72],
        [6.95, 0.7],
        [7.16, 0.58],
        [7.16, 0.36],
        [6.35, 0.34],
        [2.9, 0.36],
      ],
      0.34
    )
  );
  const tailPod = new THREE.Mesh(tailPodGeo, matBundle.airframeMat);
  tailPod.castShadow = false;
  tailPod.receiveShadow = false;
  airframe.add(tailPod);

  // Rear RWR / Parabrake end cap plate directly above exhaust nozzle
  const tailPodCap = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.28, 0.22, 0.1)),
    matBundle.gunmetalMat
  );
  tailPodCap.position.set(0, 0.48, 7.18);
  airframe.add(tailPodCap);

  // Top Vertical Stabilizer Tip Fairing & Forward Antenna Pitot + Anti-Collision Beacon
  const topTipCap = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.14, 0.08, 1.38)),
    matBundle.canopyRimMat
  );
  topTipCap.position.set(0, 3.27, 6.34);
  airframe.add(topTipCap);

  const tailTipProbe = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.014, 0.022, 0.32, 8)),
    matBundle.gunmetalMat
  );
  tailTipProbe.rotation.x = Math.PI / 2;
  tailTipProbe.position.set(0, 3.27, 5.54);
  airframe.add(tailTipProbe);

  const tailBeacon = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.07, 0.09, 0.16)),
    trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xef4444,
        transparent: false,
        opacity: 1.0,
        depthWrite: true,
      })
    )
  );
  tailBeacon.position.set(0, 3.28, 6.96);
  airframe.add(tailBeacon);

  // Articulated Rudder inset cleanly along trailing edge above parabrake housing
  const rudderPivot = new THREE.Group();
  rudderPivot.position.set(0, 1.92, 6.46);
  const rudderMesh = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.08, 2.15, 0.46)),
    matBundle.airframeLightMat
  );
  rudderMesh.position.set(0, 0.04, 0.22);
  rudderMesh.rotation.x = -0.14;
  rudderMesh.castShadow = false;
  rudderPivot.add(rudderMesh);
  airframe.add(rudderPivot);

  // Twin Swept Trapezoidal Ventral Fins splayed outward/downward beneath aft engine bay
  const ventralFinGeo = trackGeo(
    buildVerticalSurfaceGeo(
      [
        [4.28, 0.02],
        [4.96, -0.44],
        [6.08, -0.44],
        [6.28, 0.02],
      ],
      0.055
    )
  );
  for (const sx of [-1, 1]) {
    const vf = new THREE.Mesh(ventralFinGeo, matBundle.airframeLightMat);
    vf.position.set(sx * 0.45, -0.34, 0);
    vf.rotation.z = sx * -0.56; // ~32 deg outward-downward splay matching rear view
    vf.castShadow = false;
    vf.receiveShadow = false;
    airframe.add(vf);
  }

  // All-Moving Horizontal Stabilators (Tailplanes) with slight F-16 anhedral
  const elevatorPivot = new THREE.Group();
  elevatorPivot.position.set(0, -0.04, 5.5);
  for (const s of [-1, 1] as const) {
    const stabGeo = trackGeo(
      buildSweptAirfoilGeo(
        [
          [s * 0.56, -0.96],
          [s * 2.82, 0.38],
          [s * 2.82, 0.98],
          [s * 0.56, 1.12],
        ],
        0.09
      )
    );
    const stab = new THREE.Mesh(stabGeo, matBundle.airframeMat);
    stab.rotation.z = s * -0.11; // Subtle downward anhedral matching top rear view
    stab.castShadow = false;
    stab.receiveShadow = false;
    elevatorPivot.add(stab);
  }
  airframe.add(elevatorPivot);

  // =========================================================================
  // 5. DETAILED CONVERGENT-DIVERGENT TITANIUM EXHAUST NOZZLE (Turkey Feathers)
  // =========================================================================
  const nozzleGroup = new THREE.Group();
  nozzleGroup.position.set(0, -0.02, 0);
  airframe.add(nozzleGroup);

  // Aft Fuselage Tapered Collar & Stepped Actuator Shroud Ring
  const aftCollar = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.56, 0.61, 0.46, 28, 1, false)),
    matBundle.airframeMat
  );
  aftCollar.rotation.x = Math.PI / 2;
  aftCollar.position.set(0, 0, 6.26);
  aftCollar.castShadow = false;
  nozzleGroup.add(aftCollar);

  const nozzleShroud = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.52, 0.57, 0.34, 28, 1, false)),
    matBundle.nozzleShroudMat
  );
  nozzleShroud.rotation.x = Math.PI / 2;
  nozzleShroud.position.set(0, 0, 6.54);
  nozzleShroud.castShadow = false;
  nozzleGroup.add(nozzleShroud);

  // Core Tapered Nozzle Barrel
  const nozzleOuter = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.46, 0.53, 0.98, 28, 1, false)),
    matBundle.nozzlePetalMat
  );
  nozzleOuter.rotation.x = Math.PI / 2;
  nozzleOuter.position.set(0, 0, 7.04); // reaches exact z = 7.53m
  nozzleOuter.castShadow = false;
  nozzleGroup.add(nozzleOuter);

  // 16 Individual Sculpted Overlapping "Turkey Feather" Petals & Actuator Ribs
  const petalGeo = trackGeo(new THREE.BoxGeometry(0.185, 0.036, 0.94));
  const ribGeo = trackGeo(new THREE.BoxGeometry(0.05, 0.055, 0.28));
  const numPetals = 16;
  for (let i = 0; i < numPetals; i++) {
    const angle = (i / numPetals) * Math.PI * 2;
    const isOuterLayer = i % 2 === 0;
    const baseR = isOuterLayer ? 0.515 : 0.495;

    const petalCarrier = new THREE.Group();
    petalCarrier.rotation.z = angle;

    const petal = new THREE.Mesh(petalGeo, matBundle.nozzlePetalMat);
    petal.position.set(0, baseR, 7.05);
    petal.rotation.x = 0.075; // Converges smoothly inward toward rear nozzle lip
    petal.castShadow = false;
    petalCarrier.add(petal);

    const hingeRib = new THREE.Mesh(ribGeo, matBundle.nozzleShroudMat);
    hingeRib.position.set(0, 0.555, 6.56);
    petalCarrier.add(hingeRib);

    nozzleGroup.add(petalCarrier);
  }

  // Recessed Dark Soot-Black Exhaust Liner & Flameholder Ring (visible from rear)
  const nozzleInner = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.44, 0.39, 0.96, 24, 1, true)),
    matBundle.nozzleInnerMat
  );
  nozzleInner.rotation.x = Math.PI / 2;
  nozzleInner.position.set(0, 0, 7.05);
  nozzleGroup.add(nozzleInner);

  const turbineDisc = new THREE.Mesh(
    trackGeo(new THREE.CircleGeometry(0.41, 20)),
    matBundle.nozzleInnerMat
  );
  turbineDisc.position.set(0, 0, 6.62);
  nozzleGroup.add(turbineDisc);

  // Concentric Glowing Afterburner Flameholder Rings, Mach Shock Rings & Tailcone inside throat
  const nozzleGlowMat = trackMat(
    new THREE.MeshLambertMaterial({
      color: 0x3b2314,
      emissive: 0xf97316,
      emissiveIntensity: 0.25,
    })
  );
  const flameRingOuter = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.28, 0.022, 8, 20)),
    nozzleGlowMat
  );
  flameRingOuter.position.set(0, 0, 6.72);
  const flameRingInner = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.15, 0.018, 8, 16)),
    nozzleGlowMat
  );
  flameRingInner.position.set(0, 0, 6.72);
  const flameCone = new THREE.Mesh(
    trackGeo(new THREE.ConeGeometry(0.11, 0.28, 12)),
    nozzleGlowMat
  );
  flameCone.rotation.x = Math.PI / 2;
  flameCone.position.set(0, 0, 6.76);
  const turbineGlowDisc = new THREE.Mesh(
    trackGeo(new THREE.CircleGeometry(0.39, 18)),
    nozzleGlowMat
  );
  turbineGlowDisc.position.set(0, 0, 6.64);
  nozzleGroup.add(flameRingOuter, flameRingInner, flameCone, turbineGlowDisc);

  // Dynamic Orange (Cruise) -> Electric Blue (Afterburner) Multi-Layered Plume + Shock Diamonds
  const afterburnerOuterMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xf97316,
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  const afterburnerMidMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xfb923c,
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  const afterburnerCoreMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xfef08a,
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  const shockRingMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );

  const afterburnerOuterCone = new THREE.Mesh(
    trackGeo(new THREE.ConeGeometry(0.42, 2.75, 18, 1, true)),
    afterburnerOuterMat
  );
  afterburnerOuterCone.rotation.x = Math.PI / 2;
  afterburnerOuterCone.position.set(0, -0.02, 8.9);
  afterburnerOuterCone.visible = false;
  afterburnerOuterCone.userData.jokrIgnore = true;
  airframe.add(afterburnerOuterCone);

  const afterburnerMidCone = new THREE.Mesh(
    trackGeo(new THREE.ConeGeometry(0.32, 1.95, 16, 1, true)),
    afterburnerMidMat
  );
  afterburnerMidCone.rotation.x = Math.PI / 2;
  afterburnerMidCone.position.set(0, -0.02, 8.45);
  afterburnerMidCone.visible = false;
  afterburnerMidCone.userData.jokrIgnore = true;
  airframe.add(afterburnerMidCone);

  const afterburnerCoreCone = new THREE.Mesh(
    trackGeo(new THREE.ConeGeometry(0.2, 1.25, 14, 1, true)),
    afterburnerCoreMat
  );
  afterburnerCoreCone.rotation.x = Math.PI / 2;
  afterburnerCoreCone.position.set(0, -0.02, 8.1);
  afterburnerCoreCone.visible = false;
  afterburnerCoreCone.userData.jokrIgnore = true;
  airframe.add(afterburnerCoreCone);

  const shockDiamonds: THREE.Mesh[] = [];
  const shockGeo = trackGeo(new THREE.RingGeometry(0.06, 0.22, 14));
  for (let sd = 0; sd < 3; sd++) {
    const ring = new THREE.Mesh(shockGeo, shockRingMat);
    ring.position.set(0, -0.02, 8.0 + sd * 0.72);
    ring.visible = false;
    ring.userData.jokrIgnore = true;
    airframe.add(ring);
    shockDiamonds.push(ring);
  }

  const _abOrangeColor = new THREE.Color(0xf97316);
  const _abBlueColor = new THREE.Color(0x38bdf8);
  const _abMidOrange = new THREE.Color(0xfb923c);
  const _abMidBlue = new THREE.Color(0x60a5fa);
  const _abCoreYellow = new THREE.Color(0xfef08a);
  const _abCoreCyan = new THREE.Color(0xe0f2fe);

  // =========================================================================
  // 6. RETRACTABLE TRICYCLE LANDING GEAR (Flush on y = -1.62!)
  // =========================================================================
  // A. Nose Gear (z = -3.38)
  const noseGearPivot = new THREE.Group();
  noseGearPivot.position.set(0, -0.62, -3.38);

  const noseStrut = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.055, 0.068, 0.88, 14)),
    matBundle.gearStrutMat
  );
  noseStrut.position.set(0, -0.44, 0);
  noseStrut.castShadow = false;
  noseGearPivot.add(noseStrut);

  const noseBrace = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.028, 0.028, 0.62, 10)),
    matBundle.gearStrutMat
  );
  noseBrace.position.set(0, -0.26, -0.2);
  noseBrace.rotation.x = 0.68;
  noseGearPivot.add(noseBrace);

  const noseDoor = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.045, 0.56, 0.92)),
    matBundle.airframeLightMat
  );
  noseDoor.position.set(0.32, -0.22, -0.06);
  noseDoor.rotation.z = 0.08;
  noseGearPivot.add(noseDoor);

  const noseLightMat = trackMat(
    new THREE.MeshBasicMaterial({ color: 0xfff8dc })
  );
  const noseTaxiLamp = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.14, 0.06, 0.04)),
    noseLightMat
  );
  noseTaxiLamp.position.set(0, -0.24, -0.11);
  noseGearPivot.add(noseTaxiLamp);

  const noseWheel = buildAircraftWheel(
    0.26,
    0.16,
    matBundle.tireMat,
    matBundle.rimMat,
    matBundle.gunmetalMat,
    trackGeo
  );
  noseWheel.position.set(0, -0.74, 0.06); // bottom touches -0.62 - 0.74 - 0.26 = -1.62 EXACT!
  noseGearPivot.add(noseWheel);
  airframe.add(noseGearPivot);

  // B. Twin Main Landing Gear (flaring outward from ventral fuselage bays, z = +0.58)
  const makeMainGear = (side: -1 | 1) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.52, -0.44, 0.58);

    const strut = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.072, 0.086, 1.08, 14)),
      matBundle.gearStrutMat
    );
    strut.position.set(side * 0.36, -0.42, 0);
    strut.rotation.z = side * 0.58;
    strut.castShadow = false;
    pivot.add(strut);

    const brace = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.036, 0.036, 0.74, 10)),
      matBundle.gearStrutMat
    );
    brace.position.set(side * 0.16, -0.26, 0.24);
    brace.rotation.x = -0.58;
    brace.rotation.z = side * 0.22;
    pivot.add(brace);

    const bayDoor = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.055, 0.72, 1.38)),
      matBundle.airframeLightMat
    );
    bayDoor.position.set(side * 0.78, -0.34, 0.04);
    bayDoor.rotation.z = side * -0.42;
    pivot.add(bayDoor);

    const mainWheel = buildAircraftWheel(
      0.38,
      0.26,
      matBundle.tireMat,
      matBundle.rimMat,
      matBundle.gunmetalMat,
      trackGeo
    );
    mainWheel.position.set(side * 0.68, -0.8, 0.0); // bottom touches -0.44 - 0.80 - 0.38 = -1.62 EXACT!
    pivot.add(mainWheel);

    airframe.add(pivot);
    return pivot;
  };
  const leftGearPivot = makeMainGear(-1);
  const rightGearPivot = makeMainGear(1);

  // =========================================================================
  // 7. FRAMELESS BUBBLE CANOPY + PHOTO-ACCURATE F-16 COCKPIT & LIVE AVIONICS
  // =========================================================================
  const cockpitGroup = new THREE.Group();
  cockpitGroup.position.set(0, 0, -2.05);
  airframe.add(cockpitGroup);

  const greenGlowMat = trackMat(
    new THREE.MeshBasicMaterial({ color: 0x4ade80 })
  );
  const redButtonMat = trackMat(
    new THREE.MeshLambertMaterial({
      color: 0xdc2626,
    })
  );
  const consolePanelMat = trackMat(
    new THREE.MeshLambertMaterial({
      color: 0x262c34,
    })
  );

  // Cockpit Tub Floor & Side Armrest Consoles
  const tubFloor = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.96, 0.14, 2.42)),
    matBundle.cockpitDarkMat
  );
  tubFloor.position.set(0, 0.18, -0.18);
  cockpitGroup.add(tubFloor);

  for (const sx of [-1, 1]) {
    const consoleWall = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.28, 0.32, 2.05)),
      matBundle.cockpitDarkMat
    );
    consoleWall.position.set(sx * 0.43, 0.36, -0.15);
    cockpitGroup.add(consoleWall);

    // Side Console Panel Top Plate with backlit green switch dots
    const consolePlate = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.22, 0.025, 1.35)),
      consolePanelMat
    );
    consolePlate.position.set(sx * 0.41, 0.525, -0.25);
    cockpitGroup.add(consolePlate);

    for (let k = 0; k < 4; k++) {
      const sw = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.025, 0.008, 0.014)),
        greenGlowMat
      );
      sw.position.set(sx * 0.36, 0.54, -0.45 - k * 0.11);
      cockpitGroup.add(sw);
    }

    // Sleek Low-Profile Canopy Rail Sill (leaves full panoramic peripheral view!)
    const sill = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.065, 0.065, 2.58)),
      matBundle.canopyRimMat
    );
    sill.position.set(sx * 0.55, 0.62, 0.02);
    cockpitGroup.add(sill);

    // Sloped Canopy Sill Coaming Cheeks matching reference photo angles
    const cheek = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.14, 0.24, 0.46)),
      matBundle.cockpitDarkMat
    );
    cheek.position.set(sx * 0.41, 0.66, -0.88);
    cheek.rotation.z = sx * 0.48;
    cockpitGroup.add(cheek);
  }

  // ACES II Ejection Seat Backrest & Headrest (far behind cockpit camera)
  const seatBack = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.46, 0.7, 0.16)),
    matBundle.cockpitDarkMat
  );
  seatBack.position.set(0, 0.64, 0.52);
  seatBack.rotation.x = -0.45;
  cockpitGroup.add(seatBack);
  const seatHeadrest = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.32, 0.24, 0.14)),
    matBundle.gunmetalMat
  );
  seatHeadrest.position.set(0, 0.98, 0.66);
  seatHeadrest.rotation.x = -0.45;
  cockpitGroup.add(seatHeadrest);

  // Sculpted Chamfered F-16 Instrument Pedestal & Glare Shield (No boxy cowl arch!)
  const mainDashBlock = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.84, 0.42, 0.26)),
    matBundle.cockpitDarkMat
  );
  mainDashBlock.position.set(0, 0.46, -1.03);
  cockpitGroup.add(mainDashBlock);

  const centerPedestal = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.32, 0.34, 0.22)),
    matBundle.cockpitDarkMat
  );
  centerPedestal.position.set(0, 0.68, -1.01);
  cockpitGroup.add(centerPedestal);

  const hudGlareTop = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.33, 0.035, 0.28)),
    matBundle.gunmetalMat
  );
  hudGlareTop.position.set(0, 0.835, -0.99);
  cockpitGroup.add(hudGlareTop);

  // Rudder Pedals in lower footwell (visible cleanly at bottom center)
  for (const sx of [-1, 1]) {
    const pedal = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.08, 0.11, 0.035)),
      matBundle.gunmetalMat
    );
    pedal.position.set(sx * 0.13, 0.28, -0.88);
    pedal.rotation.x = -0.35;
    cockpitGroup.add(pedal);
  }

  // Live Canvas-Driven Left MFD (Circular Green Radar) & Right MFD (F-16 Silhouette + FLARES)
  const radarCanvas = document.createElement('canvas');
  radarCanvas.width = 256;
  radarCanvas.height = 256;
  const radarCtx = radarCanvas.getContext('2d')!;
  const radarTex = trackTex(new THREE.CanvasTexture(radarCanvas));
  radarTex.colorSpace = THREE.SRGBColorSpace;

  const smsCanvas = document.createElement('canvas');
  smsCanvas.width = 256;
  smsCanvas.height = 256;
  const smsCtx = smsCanvas.getContext('2d')!;
  const smsTex = trackTex(new THREE.CanvasTexture(smsCanvas));
  smsTex.colorSpace = THREE.SRGBColorSpace;

  const osbBtnGeo = trackGeo(new THREE.BoxGeometry(0.014, 0.014, 0.012));
  const mountPhotoMfd = (mx: number, mTex: THREE.CanvasTexture) => {
    const mfdGroup = new THREE.Group();
    mfdGroup.position.set(mx, 0.455, -0.902);
    cockpitGroup.add(mfdGroup);

    const bezel = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.225, 0.225, 0.022)),
      matBundle.gunmetalMat
    );
    mfdGroup.add(bezel);

    const screen = new THREE.Mesh(
      trackGeo(new THREE.PlaneGeometry(0.178, 0.178)),
      trackMat(new THREE.MeshBasicMaterial({ map: mTex }))
    );
    screen.position.z = 0.012;
    mfdGroup.add(screen);

    // 20 Physical 3D OSB Tactile Buttons around the MFD bezel (5 per side)
    for (let b = 0; b < 5; b++) {
      const off = (b - 2) * 0.034;
      const topBtn = new THREE.Mesh(osbBtnGeo, consolePanelMat);
      topBtn.position.set(off, 0.1, 0.012);
      const botBtn = new THREE.Mesh(osbBtnGeo, consolePanelMat);
      botBtn.position.set(off, -0.1, 0.012);
      const leftBtn = new THREE.Mesh(osbBtnGeo, consolePanelMat);
      leftBtn.position.set(-0.1, off, 0.012);
      const rightBtn = new THREE.Mesh(osbBtnGeo, consolePanelMat);
      rightBtn.position.set(0.1, off, 0.012);
      mfdGroup.add(topBtn, botBtn, leftBtn, rightBtn);
    }
  };
  mountPhotoMfd(-0.245, radarTex);
  mountPhotoMfd(0.245, smsTex);

  // Center ICP (Integrated Control Panel) w/ Green Illuminated Keypad + Side Thumbwheels
  const icpCanvas = document.createElement('canvas');
  icpCanvas.width = 512;
  icpCanvas.height = 384;
  const icpCtx = icpCanvas.getContext('2d')!;
  const icpTex = trackTex(new THREE.CanvasTexture(icpCanvas));
  icpTex.colorSpace = THREE.SRGBColorSpace;

  const icpBezel = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.275, 0.205, 0.028)),
    matBundle.gunmetalMat
  );
  icpBezel.position.set(0, 0.695, -0.905);
  cockpitGroup.add(icpBezel);

  const icpScreen = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(0.252, 0.186)),
    trackMat(new THREE.MeshBasicMaterial({ map: icpTex }))
  );
  icpScreen.position.set(0, 0.695, -0.889);
  cockpitGroup.add(icpScreen);

  // Left & Right Grooved Thumbwheels flanking the ICP
  const wheelGeo = trackGeo(new THREE.CylinderGeometry(0.014, 0.014, 0.036, 10));
  for (const sx of [-1, 1]) {
    for (const wy of [0.655, 0.735]) {
      const wheel = new THREE.Mesh(wheelGeo, consolePanelMat);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(sx * 0.135, wy, -0.892);
      cockpitGroup.add(wheel);
    }
  }

  // Three Center Analog Circular Gauges (2 upper IAS/RPM dials + 1 lower ADI sphere)
  const centerGaugesCanvas = document.createElement('canvas');
  centerGaugesCanvas.width = 256;
  centerGaugesCanvas.height = 320;
  const centerGaugesCtx = centerGaugesCanvas.getContext('2d')!;
  const centerGaugesTex = trackTex(new THREE.CanvasTexture(centerGaugesCanvas));
  centerGaugesTex.colorSpace = THREE.SRGBColorSpace;

  const centerGaugesPanel = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.22, 0.25, 0.022)),
    matBundle.gunmetalMat
  );
  centerGaugesPanel.position.set(0, 0.445, -0.904);
  cockpitGroup.add(centerGaugesPanel);

  const centerGaugesFace = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(0.205, 0.238)),
    trackMat(new THREE.MeshBasicMaterial({ map: centerGaugesTex }))
  );
  centerGaugesFace.position.set(0, 0.445, -0.891);
  cockpitGroup.add(centerGaugesFace);

  // Subtle 3D metallic bezel rings over the 3 center analog gauges
  const upperDialRingGeo = trackGeo(new THREE.TorusGeometry(0.042, 0.0045, 6, 20));
  for (const dx of [-0.048, 0.048]) {
    const ring = new THREE.Mesh(upperDialRingGeo, matBundle.gunmetalMat);
    ring.position.set(dx, 0.506, -0.888);
    cockpitGroup.add(ring);
  }
  const adiRing = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.048, 0.0055, 6, 22)),
    matBundle.gunmetalMat
  );
  adiRing.position.set(0, 0.396, -0.888);
  cockpitGroup.add(adiRing);

  // Upper-Right DED Status Strip + Left Eyebrow Warning Indicator + Right Backup Dials
  const dedCanvas = document.createElement('canvas');
  dedCanvas.width = 256;
  dedCanvas.height = 96;
  const dedCtx = dedCanvas.getContext('2d')!;
  const dedTex = trackTex(new THREE.CanvasTexture(dedCanvas));
  dedTex.colorSpace = THREE.SRGBColorSpace;

  const dedBezel = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.21, 0.078, 0.024)),
    matBundle.gunmetalMat
  );
  dedBezel.position.set(0.245, 0.675, -0.908);
  cockpitGroup.add(dedBezel);
  const dedFace = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(0.194, 0.064)),
    trackMat(new THREE.MeshBasicMaterial({ map: dedTex }))
  );
  dedFace.position.set(0.245, 0.675, -0.894);
  cockpitGroup.add(dedFace);

  // Left Eyebrow Circular Radar Threat Bezel matching photo
  const leftEyebrowBezel = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.21, 0.085, 0.024)),
    matBundle.gunmetalMat
  );
  leftEyebrowBezel.position.set(-0.245, 0.675, -0.908);
  cockpitGroup.add(leftEyebrowBezel);
  const rwrMiniScope = new THREE.Mesh(
    trackGeo(new THREE.RingGeometry(0.015, 0.032, 18)),
    greenGlowMat
  );
  rwrMiniScope.position.set(-0.21, 0.675, -0.893);
  cockpitGroup.add(rwrMiniScope);

  // Stacked Right Instrument Column Backup Mini-Gauges (matching photo right column)
  const miniDialGeo = trackGeo(new THREE.CylinderGeometry(0.024, 0.024, 0.014, 14));
  for (let d = 0; d < 4; d++) {
    const md = new THREE.Mesh(miniDialGeo, matBundle.gunmetalMat);
    md.rotation.x = Math.PI / 2;
    md.position.set(0.382, 0.36 + d * 0.062, -0.896);
    cockpitGroup.add(md);
  }

  // Arched-Top Wide-Angle Transparent Green HUD Combiner Glass (exact photo silhouette!)
  const hudCanvas = document.createElement('canvas');
  hudCanvas.width = 512;
  hudCanvas.height = 448;
  const hudCtx = hudCanvas.getContext('2d')!;
  const hudTex = trackTex(new THREE.CanvasTexture(hudCanvas));
  hudTex.colorSpace = THREE.SRGBColorSpace;

  const hudArchShape = new THREE.Shape();
  const hw = 0.165;
  const hh = 0.255;
  hudArchShape.moveTo(-hw, -hh * 0.5);
  hudArchShape.lineTo(hw, -hh * 0.5);
  hudArchShape.lineTo(hw, hh * 0.38);
  hudArchShape.absarc(0, hh * 0.38, hw, 0, Math.PI, false);
  hudArchShape.closePath();

  const hudGlass = new THREE.Mesh(
    trackGeo(new THREE.ShapeGeometry(hudArchShape, 24)),
    trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x34d399,
        transparent: true,
        opacity: 0.13,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    )
  );
  hudGlass.position.set(0, 0.96, -0.96);
  hudGlass.rotation.x = 0.15;
  hudGlass.renderOrder = 2;
  cockpitGroup.add(hudGlass);

  // Sleek HUD Side Struts + Lower Outer HUD Sensor Blocks (visible in photo!)
  const hudFrameGeo = trackGeo(new THREE.BoxGeometry(0.015, 0.24, 0.022));
  const hudSensorGeo = trackGeo(new THREE.BoxGeometry(0.032, 0.055, 0.045));
  for (const sx of [-1, 1]) {
    const post = new THREE.Mesh(hudFrameGeo, matBundle.gunmetalMat);
    post.position.set(sx * 0.172, 0.96, -0.96);
    post.rotation.x = 0.15;
    cockpitGroup.add(post);

    const sensorPod = new THREE.Mesh(hudSensorGeo, matBundle.gunmetalMat);
    sensorPod.position.set(sx * 0.205, 0.865, -0.95);
    cockpitGroup.add(sensorPod);
  }

  const hudDisplayPlane = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(0.325, 0.285)),
    trackMat(
      new THREE.MeshBasicMaterial({
        map: hudTex,
        transparent: true,
        opacity: 0.98,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    )
  );
  hudDisplayPlane.position.set(0, 0.985, -0.946);
  hudDisplayPlane.rotation.x = 0.15;
  hudDisplayPlane.renderOrder = 4;
  cockpitGroup.add(hudDisplayPlane);

  // Unobstructed Right-Hand HOTAS Side-Stick w/ Red Weapon Button & Pleated Boot (No arm meshes!)
  const stickBase = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.052, 0.068, 0.08, 12)),
    consolePanelMat
  );
  stickBase.position.set(0.355, 0.45, -0.58);
  cockpitGroup.add(stickBase);

  const stickPivot = new THREE.Group();
  stickPivot.position.set(0.355, 0.48, -0.58);
  cockpitGroup.add(stickPivot);

  const stickShaft = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.018, 0.026, 0.12, 8)),
    matBundle.gunmetalMat
  );
  stickShaft.position.y = 0.06;
  stickPivot.add(stickShaft);

  const stickGrip = new THREE.Mesh(
    trackGeo(new THREE.CapsuleGeometry(0.026, 0.105, 5, 10)),
    matBundle.cockpitDarkMat
  );
  stickGrip.position.set(0, 0.155, -0.01);
  stickGrip.rotation.x = 0.2;
  stickPivot.add(stickGrip);

  const stickHeadCap = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.054, 0.042, 0.058)),
    matBundle.gunmetalMat
  );
  stickHeadCap.position.set(0, 0.225, -0.025);
  stickHeadCap.rotation.x = 0.18;
  stickPivot.add(stickHeadCap);

  // Iconic Red Weapon Release / Missile Fire Button on Top-Left of Side-Stick Head
  const stickRedBtn = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.0085, 0.0085, 0.012, 10)),
    redButtonMat
  );
  stickRedBtn.rotation.x = Math.PI / 2;
  stickRedBtn.position.set(-0.014, 0.232, 0.008);
  stickPivot.add(stickRedBtn);

  // Grey Trim Hat Switch beside Red Button
  const stickTrimHat = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.012, 0.012, 0.012, 8)),
    matBundle.rimMat
  );
  stickTrimHat.rotation.x = Math.PI / 2;
  stickTrimHat.position.set(0.012, 0.23, 0.008);
  stickPivot.add(stickTrimHat);

  // Unobstructed Left-Hand HOTAS Throttle Quadrant (No arm meshes!)
  const throttleHousing = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.14, 0.065, 0.28)),
    consolePanelMat
  );
  throttleHousing.position.set(-0.355, 0.45, -0.60);
  cockpitGroup.add(throttleHousing);

  const throttleLeverPivot = new THREE.Group();
  throttleLeverPivot.position.set(-0.355, 0.47, -0.60);
  cockpitGroup.add(throttleLeverPivot);

  const tArmMesh = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.024, 0.145, 0.032)),
    matBundle.gunmetalMat
  );
  tArmMesh.position.y = 0.072;
  const tHandle = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.024, 0.024, 0.115, 10)),
    matBundle.cockpitDarkMat
  );
  tHandle.rotation.z = Math.PI / 2;
  tHandle.position.set(0.015, 0.148, -0.005);
  const tDetentCap = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.042, 0.04, 0.056)),
    matBundle.gunmetalMat
  );
  tDetentCap.position.set(0.055, 0.15, 0.0);
  throttleLeverPivot.add(tArmMesh, tHandle, tDetentCap);

  // External Pilot Torso & Flight Helmet (visible ONLY in Chase View, completely hidden in Cockpit View)
  const externalPilotGroup = new THREE.Group();
  externalPilotGroup.position.set(0, 0.84, 0.22);
  const pTorso = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.18, 0.2, 0.42, 10)),
    matBundle.pilotSuitMat
  );
  pTorso.position.y = -0.14;
  const pHelmet = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.165, 14, 12)),
    matBundle.pilotHelmetMat
  );
  pHelmet.position.set(0, 0.16, 0);
  const pVisor = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.142, 12, 10, 0, Math.PI * 2, 0.2, 1.2)),
    matBundle.pilotVisorMat
  );
  pVisor.position.set(0, 0.16, -0.05);
  pVisor.rotation.x = -Math.PI * 0.45;
  externalPilotGroup.add(pTorso, pHelmet, pVisor);
  cockpitGroup.add(externalPilotGroup);

  // Crystal-Clear Frameless One-Piece Bubble Canopy (Zero overhead arch!)
  const canopyGeo = trackGeo(
    buildLoftedFuselageGeo(
      [
        [-2.08, 0.08, 0.62, 0.52, 0.0],
        [-1.6, 0.34, 0.94, 0.54, 0.02],
        [-0.95, 0.48, 1.24, 0.55, 0.04],
        [-0.25, 0.52, 1.36, 0.55, 0.05],
        [0.45, 0.49, 1.32, 0.55, 0.04],
        [1.18, 0.42, 1.18, 0.54, 0.03],
        [1.92, 0.32, 0.98, 0.52, 0.02],
      ],
      28
    )
  );
  const bubbleCanopy = new THREE.Mesh(canopyGeo, matBundle.canopyGlassMat);
  bubbleCanopy.renderOrder = 3;
  cockpitGroup.add(bubbleCanopy);

  // Cockpit Camera Mount: Positioned to frame HUD center, ICP + Dual MFDs + 3 Center Gauges,
  // Left Throttle Handle, Right Red-Button Side-Stick, and unobstructed bubble sky view!
  const cockpitCamMount = new THREE.Object3D();
  cockpitCamMount.position.set(0, 0.95, -0.24);
  cockpitCamMount.rotation.x = -0.15;
  cockpitGroup.add(cockpitCamMount);

  const chaseCamTarget = new THREE.Object3D();
  chaseCamTarget.position.set(0, 1.2, 0.5);
  airframe.add(chaseCamTarget);

  // Pre-draw initial Avionics Canvases
  drawF16RadarMfd(radarCtx, 256, 256, 0, 0, true, []);
  drawF16SmsMfd(smsCtx, 256, 256, 0, 2, 4, 4, 'aim9x');
  drawF16LiveHud(hudCtx, 512, 448, 0, 0, 0, 0, 0, true, 'AIM-9X', 2, '');
  drawF16IcpTexture(icpCtx, 512, 384, true);
  drawF16CenterGauges(centerGaugesCtx, 256, 320, 0, 0, 0, 0);
  drawF16DedStrip(dedCtx, 256, 96, 0, 0, 'AIM-9X');
  radarTex.needsUpdate = true;
  smsTex.needsUpdate = true;
  hudTex.needsUpdate = true;
  icpTex.needsUpdate = true;
  centerGaugesTex.needsUpdate = true;
  dedTex.needsUpdate = true;

  // =========================================================================
  // 8. SMOOTH, EASY MOBILE JET FLIGHT PHYSICS & STATE
  // =========================================================================
  const position = new THREE.Vector3(
    config.homeX,
    groundHeightAt(config.homeX, config.homeZ) + CG_HEIGHT_ON_GEAR,
    config.homeZ
  );
  const velocity = new THREE.Vector3();
  let yaw = config.homeYaw;
  let pitch = PARKED_PITCH;
  let roll = 0;
  let speed = 0;
  let throttle = 0;
  let gearDown = true;
  let gearDeploy = 1;
  let abTime = 0;
  let hudRefreshAccum = 0;
  const MAX_AIM9X = 2;
  const MAX_AGM65 = 4;
  let selectedMissileType: AircraftMissileType = 'aim9x';
  let aim9xLeft = MAX_AIM9X;
  let agm65Left = MAX_AGM65;
  let mgCooldown = 0;
  let nextMgIdx = 0;
  let rocketReloadTimer = 0;
  let isGrounded = true;
  let isManned = false;
  let smoothStickPitch = 0;
  let smoothStickRoll = 0;
  let idleSettled = false;
  let lastIcpAirMode: boolean | null = true;

  // Accurate bounding box covering 15.06m length x 9.96m span x 4.88m height
  const colliderBox: SolidBox3D = {
    center: position.clone(),
    invQuat: new THREE.Quaternion(),
    halfExtents: new THREE.Vector3(4.95, 1.65, 7.2),
    radiusSq: 4.95 * 4.95 + 1.65 * 1.65 + 7.2 * 7.2,
    isMetal: true,
  };

  const syncTransform = () => {
    _euler.set(pitch, yaw, roll, 'YXZ');
    _quat.setFromEuler(_euler);
    root.position.copy(position);
    root.quaternion.copy(_quat);
    colliderBox.center.copy(position);
    _invQuat.copy(_quat).invert();
    colliderBox.invQuat.copy(_invQuat);
  };
  syncTransform();

  const updateVisualSubsystems = (
    delta: number,
    cameraMode: AircraftCameraMode,
    effectiveThrottle: number,
    activeMissileType: AircraftMissileType = selectedMissileType,
    lockLabel = '',
    radarBlips: Array<{ dx: number; dz: number; isAir: boolean }> = []
  ) => {
    // 1. Retractable Tricycle Landing Gear
    gearDeploy = THREE.MathUtils.damp(gearDeploy, gearDown ? 1 : 0, 4.5, delta);
    const retractAngle = (1 - gearDeploy) * 1.48;
    noseGearPivot.rotation.x = -retractAngle;
    leftGearPivot.rotation.z = retractAngle * 0.92;
    rightGearPivot.rotation.z = -retractAngle * 0.92;
    const gearVisible = gearDeploy > 0.06;
    noseGearPivot.visible = gearVisible;
    leftGearPivot.visible = gearVisible;
    rightGearPivot.visible = gearVisible;

    // 2. Dynamic Jet Nozzle Glow & Orange-Cruise -> Electric-Blue Afterburner Flame
    const abStrength = isManned
      ? THREE.MathUtils.clamp((effectiveThrottle - 0.05) / 0.95, 0, 1)
      : 0;
    const afterburnerStage = isManned
      ? THREE.MathUtils.clamp((effectiveThrottle - 0.72) / 0.28, 0, 1)
      : 0;
    abTime = (abTime + delta * (18.0 + afterburnerStage * 18.0)) % (Math.PI * 2);
    const flicker =
      afterburnerStage > 0.05
        ? 0.9 + Math.sin(abTime * 5.2) * 0.07 + Math.cos(abTime * 9.1) * 0.04
        : 0.95 + Math.sin(abTime * 2.8) * 0.05;
    const jitterX =
      afterburnerStage > 0.05 ? Math.sin(abTime * 11.3) * 0.018 * afterburnerStage : 0;
    const jitterY =
      afterburnerStage > 0.05 ? Math.cos(abTime * 13.7) * 0.018 * afterburnerStage : 0;
    const abActive = abStrength > 0.02;

    nozzleGlowMat.emissive.lerpColors(_abOrangeColor, _abBlueColor, afterburnerStage);
    nozzleGlowMat.emissiveIntensity = abActive
      ? 0.75 + abStrength * 1.4 + afterburnerStage * 1.6
      : 0.15;

    afterburnerOuterCone.visible = abActive;
    afterburnerMidCone.visible = abActive;
    afterburnerCoreCone.visible = abActive;
    for (let sd = 0; sd < shockDiamonds.length; sd++) {
      shockDiamonds[sd].visible = afterburnerStage > 0.12;
    }

    if (abActive) {
      afterburnerOuterMat.color.lerpColors(_abOrangeColor, _abBlueColor, afterburnerStage);
      afterburnerMidMat.color.lerpColors(_abMidOrange, _abMidBlue, afterburnerStage);
      afterburnerCoreMat.color.lerpColors(_abCoreYellow, _abCoreCyan, afterburnerStage);

      const lenScale =
        (0.28 + abStrength * 0.65 + afterburnerStage * 0.95) * flicker;
      const radScale = 0.76 + abStrength * 0.22 + afterburnerStage * 0.16;

      afterburnerOuterMat.opacity = Math.min(
        0.88,
        (0.32 + abStrength * 0.42 + afterburnerStage * 0.18) * flicker
      );
      afterburnerMidMat.opacity = Math.min(
        0.92,
        (0.38 + abStrength * 0.48) * flicker
      );
      afterburnerCoreMat.opacity = Math.min(
        0.98,
        (0.42 + abStrength * 0.56) * flicker
      );
      shockRingMat.opacity = afterburnerStage * 0.72 * flicker;

      afterburnerOuterCone.scale.set(radScale, lenScale, radScale);
      afterburnerOuterCone.position.set(jitterX, -0.02 + jitterY, 7.42 + 1.375 * lenScale);
      afterburnerMidCone.scale.set(radScale * 0.92, lenScale * 0.84, radScale * 0.92);
      afterburnerMidCone.position.set(jitterX, -0.02 + jitterY, 7.42 + 0.975 * lenScale * 0.84);
      afterburnerCoreCone.scale.set(radScale * 0.84, lenScale * 0.65, radScale * 0.84);
      afterburnerCoreCone.position.set(jitterX, -0.02 + jitterY, 7.42 + 0.625 * lenScale * 0.65);

      for (let sd = 0; sd < shockDiamonds.length; sd++) {
        const ring = shockDiamonds[sd];
        const ringZ = 7.75 + sd * (0.48 + afterburnerStage * 0.34) * flicker;
        const ringS = Math.max(0.45, 1.0 - sd * 0.22) * (0.85 + afterburnerStage * 0.25);
        ring.position.set(jitterX * 0.6, -0.02 + jitterY * 0.6, ringZ);
        ring.scale.set(ringS, ringS, 1);
      }
    }

    // 3. HOTAS Side-Stick, Throttle Quadrant, Flaperons, Stabilators & Rudder
    stickPivot.rotation.x = -smoothStickPitch * 0.22;
    stickPivot.rotation.z = -smoothStickRoll * 0.24;
    throttleLeverPivot.rotation.x = -0.35 + effectiveThrottle * 0.75;

    rightWing.flaperonPivot.rotation.x = -smoothStickRoll * 0.45;
    leftWing.flaperonPivot.rotation.x = smoothStickRoll * 0.45;
    elevatorPivot.rotation.x = -smoothStickPitch * 0.36;
    rudderPivot.rotation.y = -smoothStickRoll * 0.34;

    // 4. Live Cockpit HUD, ICP, Dual MFDs, 3 Center Gauges & DED (only when visible in cockpit, ~10 Hz)
    externalPilotGroup.visible = isManned && cameraMode === 'chase';
    if (isManned && cameraMode === 'cockpit') {
      hudRefreshAccum += delta;
      if (hudRefreshAccum >= 0.1) {
        hudRefreshAccum = 0;
        const speedKmh = Math.round(speed * 3.6);
        const altM = Math.max(0, Math.round(position.y - groundHeightAt(position.x, position.z)));
        const hdgDeg = ((-THREE.MathUtils.radToDeg(yaw) % 360) + 360) % 360;
        const isAirMode = activeMissileType === 'aim9x';
        const missileLabel = isAirMode ? 'AIM-9X' : 'AGM-65';
        const missileCount = isAirMode ? aim9xLeft : agm65Left;

        drawF16RadarMfd(
          radarCtx,
          256,
          256,
          abTime * 0.25,
          hdgDeg,
          isAirMode,
          radarBlips
        );
        drawF16SmsMfd(
          smsCtx,
          256,
          256,
          effectiveThrottle,
          aim9xLeft,
          agm65Left,
          flareCharges,
          activeMissileType
        );
        drawF16LiveHud(
          hudCtx,
          512,
          448,
          speedKmh,
          altM,
          hdgDeg,
          pitch,
          roll,
          gearDown,
          missileLabel,
          missileCount,
          lockLabel
        );
        drawF16CenterGauges(
          centerGaugesCtx,
          256,
          320,
          speedKmh,
          effectiveThrottle,
          pitch,
          roll
        );
        drawF16DedStrip(dedCtx, 256, 96, speedKmh, altM, missileLabel);

        radarTex.needsUpdate = true;
        smsTex.needsUpdate = true;
        hudTex.needsUpdate = true;
        centerGaugesTex.needsUpdate = true;
        dedTex.needsUpdate = true;

        if (lastIcpAirMode !== isAirMode) {
          lastIcpAirMode = isAirMode;
          drawF16IcpTexture(icpCtx, 512, 384, isAirMode);
          icpTex.needsUpdate = true;
        }
      }
    }
  };

  const stopImmediately = () => {
    throttle = 0;
    speed = 0;
    velocity.set(0, 0, 0);
    isManned = false;
    smoothStickPitch = 0;
    smoothStickRoll = 0;
    if (isGrounded) {
      roll = 0;
      pitch = PARKED_PITCH;
    }
    syncTransform();
    updateVisualSubsystems(0, 'chase', 0);
  };

  const MAX_FLARES = 4;
  const FLARE_REFILL_SEC = 12;
  let flareCharges = 4;
  let flareRefillTimer = 0;
  let fuelPct = 100;
  let isStalling = false;
  let isOutOfAirspace = false;
  let isRefueling = false;

  const resetToHome = () => {
    position.set(
      config.homeX,
      groundHeightAt(config.homeX, config.homeZ) + CG_HEIGHT_ON_GEAR,
      config.homeZ
    );
    velocity.set(0, 0, 0);
    yaw = config.homeYaw;
    pitch = PARKED_PITCH;
    roll = 0;
    speed = 0;
    throttle = 0;
    gearDown = true;
    gearDeploy = 1;
    selectedMissileType = 'aim9x';
    aim9xLeft = MAX_AIM9X;
    agm65Left = MAX_AGM65;
    rocketReloadTimer = 0;
    flareCharges = 4;
    flareRefillTimer = 0;
    fuelPct = 100;
    isStalling = false;
    isOutOfAirspace = false;
    isRefueling = false;
    isGrounded = true;
    isManned = false;
    smoothStickPitch = 0;
    smoothStickRoll = 0;
    rocketHardpoints.forEach((rp) => {
      rp.visible = true;
    });
    idleSettled = false;
    syncTransform();
  };

  const update = (input: P40FlightInput) => {
    if (!root.visible) return;
    const dt = Math.min(input.delta, 0.05);
    mgCooldown = Math.max(0, mgCooldown - dt);
    if (input.selectedMissileType) {
      selectedMissileType = input.selectedMissileType;
    }

    // Refill 1 flare charge every 12 seconds up to 4 max
    if (flareCharges < MAX_FLARES) {
      flareRefillTimer += dt;
      if (flareRefillTimer >= FLARE_REFILL_SEC) {
        flareRefillTimer -= FLARE_REFILL_SEC;
        flareCharges = Math.min(MAX_FLARES, flareCharges + 1);
      }
    } else {
      flareRefillTimer = 0;
    }

    // Auto-rearm underwing missiles when parked slowly
    if (isGrounded && speed < 3 && (aim9xLeft < MAX_AIM9X || agm65Left < MAX_AGM65)) {
      rocketReloadTimer += dt;
      if (rocketReloadTimer >= 2.2) {
        rocketReloadTimer = 0;
        aim9xLeft = MAX_AIM9X;
        agm65Left = MAX_AGM65;
        rocketHardpoints.forEach((rp) => {
          rp.visible = true;
        });
      }
    } else {
      rocketReloadTimer = 0;
    }

    if (!input.isPlayerControlled) {
      isStalling = false;
      isOutOfAirspace = false;
      isRefueling = false;
      if (
        idleSettled &&
        isGrounded &&
        mgCooldown === 0 &&
        flareCharges >= MAX_FLARES &&
        aim9xLeft >= MAX_AIM9X &&
        agm65Left >= MAX_AGM65
      ) {
        return;
      }
      isManned = false;
      throttle = 0;
      smoothStickPitch = THREE.MathUtils.damp(smoothStickPitch, 0, 7, dt);
      smoothStickRoll = THREE.MathUtils.damp(smoothStickRoll, 0, 7, dt);

      if (!isGrounded) {
        idleSettled = false;
        velocity.y -= 9.81 * dt;
        position.addScaledVector(velocity, dt);
        pitch = THREE.MathUtils.damp(pitch, -0.22, 1.5, dt);
        roll = THREE.MathUtils.damp(roll, 0, 3.0, dt);
        const floorY =
          groundHeightAt(position.x, position.z) +
          (gearDown ? CG_HEIGHT_ON_GEAR : CG_HEIGHT_BELLY);
        if (position.y <= floorY) {
          position.y = floorY;
          isGrounded = true;
          velocity.set(0, 0, 0);
          speed = 0;
          pitch = PARKED_PITCH;
          roll = 0;
        }
      } else {
        speed = 0;
        velocity.set(0, 0, 0);
        position.y =
          groundHeightAt(position.x, position.z) +
          (gearDown ? CG_HEIGHT_ON_GEAR : CG_HEIGHT_BELLY);
        pitch = PARKED_PITCH;
        roll = 0;
      }

      syncTransform();
      updateVisualSubsystems(dt, input.cameraMode, 0);
      if (
        isGrounded &&
        Math.abs(smoothStickPitch) < 0.002 &&
        Math.abs(smoothStickRoll) < 0.002 &&
        Math.abs(gearDeploy - (gearDown ? 1 : 0)) < 0.005
      ) {
        smoothStickPitch = 0;
        smoothStickRoll = 0;
        idleSettled = true;
      }
      return;
    }

    idleSettled = false;
    isManned = true;
    gearDown = input.gearDown;
    smoothStickPitch = THREE.MathUtils.damp(smoothStickPitch, input.pitchInput, 5.5, dt);
    smoothStickRoll = THREE.MathUtils.damp(smoothStickRoll, input.rollInput, 5.5, dt);

    _euler.set(pitch, yaw, roll, 'YXZ');
    _quat.setFromEuler(_euler);
    _fwd.set(0, 0, -1).applyQuaternion(_quat).normalize();
    _up.set(0, 1, 0).applyQuaternion(_quat).normalize();

    const groundH = groundHeightAt(position.x, position.z);
    const contactOffset = gearDown ? CG_HEIGHT_ON_GEAR : CG_HEIGHT_BELLY;
    const minGroundY = groundH + contactOffset;
    const altAGL = position.y - minGroundY;

    // Low-altitude flyover / parked refuel & rearm over Southern or Northern airfield/base
    const overFriendlyRunway =
      Math.abs(position.x) <= 185 &&
      ((position.z >= 310 && position.z <= 498) ||
        (position.z <= -310 && position.z >= -498)) &&
      altAGL < 18;
    isRefueling =
      overFriendlyRunway &&
      (fuelPct < 99.8 ||
        aim9xLeft < MAX_AIM9X ||
        agm65Left < MAX_AGM65 ||
        flareCharges < MAX_FLARES);
    if (overFriendlyRunway) {
      fuelPct = Math.min(100, fuelPct + 28 * dt);
      if (
        aim9xLeft < MAX_AIM9X ||
        agm65Left < MAX_AGM65 ||
        flareCharges < MAX_FLARES
      ) {
        rocketReloadTimer += dt;
        if (rocketReloadTimer >= 1.2) {
          rocketReloadTimer = 0;
          aim9xLeft = MAX_AIM9X;
          agm65Left = MAX_AGM65;
          flareCharges = MAX_FLARES;
          rocketHardpoints.forEach((rp) => {
            rp.visible = true;
          });
        }
      }
    } else if (!isGrounded || input.throttle > 0.05) {
      const burnRate = 0.24 + THREE.MathUtils.clamp(input.throttle, 0, 1) * 0.92;
      fuelPct = Math.max(0, fuelPct - burnRate * dt);
    }

    throttle = fuelPct > 0.1 ? THREE.MathUtils.clamp(input.throttle, 0, 1) : 0;

    const dmgScale = THREE.MathUtils.clamp(input.damageSpeedScale ?? 1, 0.45, 1);
    const maxDamagedSpeed = MAX_SPEED * dmgScale;

    if (isGrounded) {
      isStalling = false;
      isOutOfAirspace = false;
      if (throttle <= 0.015) {
        speed = Math.max(0, speed - 20.0 * dt);
      } else {
        const thrustAccel = throttle * 38.0 * dmgScale;
        const rollingDrag = 0.03 * speed + 0.3;
        const aeroDrag = 0.0016 * speed * speed;
        speed = THREE.MathUtils.clamp(
          speed + (thrustAccel - rollingDrag - aeroDrag) * dt,
          0,
          maxDamagedSpeed
        );
      }

      // Smooth nosewheel steering on runway
      if (speed > 0.35) {
        const steerFactor = THREE.MathUtils.clamp(speed / 12, 0.25, 0.9);
        yaw -= smoothStickRoll * 0.65 * steerFactor * dt;
      }

      // Smooth F-16 runway rotation & liftoff
      const wantsClimb = throttle > 0.25 && input.pitchInput > 0.1 && speed >= STALL_SPEED;
      const highSpeedLiftoff = throttle >= 0.78 && speed >= 32 && input.pitchInput >= -0.05;

      if (wantsClimb || highSpeedLiftoff) {
        isGrounded = false;
        pitch = Math.max(pitch, 0.16);
        velocity.copy(_fwd).multiplyScalar(Math.max(speed, 22));
        velocity.y = Math.max(velocity.y, 4.8);
        position.y = Math.max(position.y, minGroundY + 0.24);
      } else {
        pitch = THREE.MathUtils.damp(
          pitch,
          Math.max(0, smoothStickPitch) * 0.09 * THREE.MathUtils.clamp(speed / 18, 0, 1),
          7,
          dt
        );
        roll = THREE.MathUtils.damp(roll, 0, 10, dt);

        const groundFwdX = -Math.sin(yaw);
        const groundFwdZ = -Math.cos(yaw);
        position.x += groundFwdX * speed * dt;
        position.z += groundFwdZ * speed * dt;
        position.y = groundHeightAt(position.x, position.z) + contactOffset;
        velocity.set(groundFwdX * speed, 0, groundFwdZ * speed);
      }
    } else {
      // Lift & Stall physics: climbing drains speed, diving gains speed
      const cruiseTargetSpeed =
        fuelPct <= 0.1
          ? 12
          : 16 + throttle * Math.max(12, maxDamagedSpeed - 16);
      const speedAdjust = (cruiseTargetSpeed - speed) * 1.35 - _fwd.y * 9.5;
      speed = THREE.MathUtils.clamp(speed + speedAdjust * dt, 10, maxDamagedSpeed);
      isStalling = speed < STALL_SPEED;

      if (isStalling) {
        pitch = THREE.MathUtils.damp(pitch, -0.34, 2.8, dt);
      } else if (Math.abs(input.pitchInput) >= 0.06 || Math.abs(smoothStickPitch) >= 0.05) {
        pitch += smoothStickPitch * 0.54 * dt;
      } else {
        pitch = THREE.MathUtils.damp(pitch, 0.02, 3.2, dt);
      }

      if (Math.abs(input.rollInput) >= 0.06 || Math.abs(smoothStickRoll) >= 0.05) {
        roll += -smoothStickRoll * 0.88 * dt;
      } else {
        roll = THREE.MathUtils.damp(roll, 0, 4.8, dt);
      }

      pitch = THREE.MathUtils.clamp(pitch, -0.46, 0.48);
      roll = THREE.MathUtils.clamp(roll, -0.58, 0.58);
      yaw += Math.sin(roll) * 0.88 * dt;

      // Expanded +-1200m Airspace with Smooth Auto U-Turn (no invisible wall)
      isOutOfAirspace =
        Math.abs(position.x) > AIRSPACE_HALF_EXTENT ||
        Math.abs(position.z) > AIRSPACE_HALF_EXTENT;
      if (isOutOfAirspace) {
        const toCenterYaw = Math.atan2(position.x, position.z);
        const diff = Math.atan2(Math.sin(toCenterYaw - yaw), Math.cos(toCenterYaw - yaw));
        yaw += Math.sign(diff || 1) * Math.min(Math.abs(diff), 1.35 * dt);
        roll = THREE.MathUtils.damp(roll, -Math.sign(diff || 1) * 0.44, 4.5, dt);
        pitch = THREE.MathUtils.damp(pitch, 0.04, 3.0, dt);
      }

      _euler.set(pitch, yaw, roll, 'YXZ');
      _quat.setFromEuler(_euler);
      _fwd.set(0, 0, -1).applyQuaternion(_quat).normalize();
      _up.set(0, 1, 0).applyQuaternion(_quat).normalize();

      const sinkBias = isStalling
        ? -7.5
        : throttle < 0.15
          ? -2.8 * (1 - throttle / 0.15)
          : 0.25;
      const targetVertVel = _fwd.y * speed + sinkBias;

      velocity.x = THREE.MathUtils.damp(velocity.x, _fwd.x * speed, 5.5, dt);
      velocity.z = THREE.MathUtils.damp(velocity.z, _fwd.z * speed, 5.5, dt);
      velocity.y = THREE.MathUtils.damp(velocity.y, targetVertVel, 4.6, dt);
      position.addScaledVector(velocity, dt);

      if (position.y > AIRSPACE_MAX_ALT) {
        position.y = AIRSPACE_MAX_ALT;
        velocity.y = Math.min(0, velocity.y);
        pitch = Math.min(pitch, 0);
      }
      if (
        Math.abs(position.x) > AIRSPACE_HALF_EXTENT + 260 ||
        Math.abs(position.z) > AIRSPACE_HALF_EXTENT + 260
      ) {
        position.x = THREE.MathUtils.clamp(
          position.x,
          -(AIRSPACE_HALF_EXTENT + 260),
          AIRSPACE_HALF_EXTENT + 260
        );
        position.z = THREE.MathUtils.clamp(
          position.z,
          -(AIRSPACE_HALF_EXTENT + 260),
          AIRSPACE_HALF_EXTENT + 260
        );
      }

      const newFloorY = groundHeightAt(position.x, position.z) + contactOffset;
      if (position.y <= newFloorY) {
        const safeLanding =
          velocity.y > -13.0 &&
          Math.abs(roll) < 0.65 &&
          pitch > -0.45 &&
          pitch < 0.55;

        if (safeLanding) {
          position.y = newFloorY;
          isGrounded = true;
          roll = 0;
          pitch = PARKED_PITCH;
          input.onTouchdown?.(speed);
        } else {
          position.y = newFloorY;
          input.onCrash?.(position);
          resetToHome();
          updateVisualSubsystems(dt, input.cameraMode, 0);
          return;
        }
      }
    }

    // World Structure & Other Aircraft Collisions
    for (let i = 0; i < input.worldColliders.length; i++) {
      const box = input.worldColliders[i];
      if (position.distanceToSquared(box.center) > box.radiusSq + 40) continue;
      _boxLocal.copy(position).sub(box.center).applyQuaternion(box.invQuat);
      const padX = box.halfExtents.x + 2.2;
      const padY = box.halfExtents.y + 1.1;
      const padZ = box.halfExtents.z + 2.5;
      if (
        Math.abs(_boxLocal.x) < padX &&
        Math.abs(_boxLocal.y) < padY &&
        Math.abs(_boxLocal.z) < padZ
      ) {
        if (isGrounded && speed < 14) {
          _pushOut.copy(_boxLocal);
          if (Math.abs(_pushOut.x) > Math.abs(_pushOut.z)) {
            _pushOut.set(Math.sign(_pushOut.x || 1) * (padX - Math.abs(_boxLocal.x)), 0, 0);
          } else {
            _pushOut.set(0, 0, Math.sign(_pushOut.z || 1) * (padZ - Math.abs(_boxLocal.z)));
          }
          _pushOut.applyQuaternion(_invQuat.copy(box.invQuat).invert());
          position.x += _pushOut.x;
          position.z += _pushOut.z;
          speed *= 0.25;
        } else {
          input.onCrash?.(position);
          resetToHome();
          updateVisualSubsystems(dt, input.cameraMode, 0);
          return;
        }
      }
    }

    for (let i = 0; i < input.otherAircrafts.length; i++) {
      const other = input.otherAircrafts[i];
      if (other.id === config.id || !other.root.visible) continue;
      const dx = position.x - other.position.x;
      const dy = position.y - other.position.y;
      const dz = position.z - other.position.z;
      const distSq = dx * dx + dy * dy + dz * dz;
      if (distSq < 46 && Math.abs(dy) < 2.6) {
        if (speed < 12) {
          const dist = Math.max(0.2, Math.sqrt(distSq));
          const push = (6.8 - dist) / dist;
          position.x += dx * push;
          position.z += dz * push;
          speed *= 0.3;
        } else {
          input.onCrash?.(position);
          resetToHome();
          updateVisualSubsystems(dt, input.cameraMode, 0);
          return;
        }
      }
    }

    if (altAGL < 1.2) {
      position.x = THREE.MathUtils.clamp(position.x, -2100, 2100);
      position.z = THREE.MathUtils.clamp(position.z, -2100, 2100);
    }

    syncTransform();
    updateVisualSubsystems(
      dt,
      input.cameraMode,
      throttle,
      selectedMissileType,
      input.lockLabel ?? '',
      input.radarBlips ?? []
    );
  };

  // M61 Vulcan 20mm Rotary Cannon burst (~1200 RPM crisp fire)
  const consumeMgRound = (): { origin: THREE.Vector3; dir: THREE.Vector3 } | null => {
    if (mgCooldown > 0) return null;
    mgCooldown = 0.05;
    root.updateMatrixWorld(true);
    const muzzle = mgMuzzles[nextMgIdx % mgMuzzles.length];
    nextMgIdx = (nextMgIdx + 1) % mgMuzzles.length;
    muzzle.getWorldPosition(_tmpOrigin);
    _euler.set(pitch, yaw, roll, 'YXZ');
    _quat.setFromEuler(_euler);
    _tmpDir.set(0, 0, -1).applyQuaternion(_quat).normalize();
    return { origin: _tmpOrigin.clone(), dir: _tmpDir.clone() };
  };

  const toggleMissileType = (): AircraftMissileType => {
    selectedMissileType = selectedMissileType === 'aim9x' ? 'agm65' : 'aim9x';
    return selectedMissileType;
  };

  const consumeGuidedMissile = (
    type: AircraftMissileType
  ): { origin: THREE.Vector3; dir: THREE.Vector3 } | null => {
    if (type === 'aim9x') {
      if (aim9xLeft <= 0) return null;
      const railIdx = MAX_AIM9X - aim9xLeft;
      aim9xLeft -= 1;
      const hp = rocketHardpoints[Math.min(railIdx, rocketHardpoints.length - 1)];
      root.updateMatrixWorld(true);
      hp.getWorldPosition(_tmpOrigin);
      if (rocketHardpoints[railIdx]) rocketHardpoints[railIdx].visible = false;
    } else {
      if (agm65Left <= 0) return null;
      const pylonIdx = 2 + ((MAX_AGM65 - agm65Left) % 2);
      agm65Left -= 1;
      const hp = rocketHardpoints[Math.min(pylonIdx, rocketHardpoints.length - 1)];
      root.updateMatrixWorld(true);
      hp.getWorldPosition(_tmpOrigin);
      if (agm65Left <= 1 && rocketHardpoints[pylonIdx]) {
        rocketHardpoints[pylonIdx].visible = false;
      }
    }
    _euler.set(pitch, yaw, roll, 'YXZ');
    _quat.setFromEuler(_euler);
    _tmpDir.set(0, 0, -1).applyQuaternion(_quat).normalize();
    return { origin: _tmpOrigin.clone(), dir: _tmpDir.clone() };
  };

  const consumeRocket = (): { origin: THREE.Vector3; dir: THREE.Vector3 } | null =>
    consumeGuidedMissile(selectedMissileType);

  const consumeFlareSalvo = (consume = true) => {
    if (consume) {
      if (flareCharges <= 0) return null;
      flareCharges -= 1;
    }
    root.updateMatrixWorld(true);
    _euler.set(pitch, yaw, roll, 'YXZ');
    _quat.setFromEuler(_euler);
    const leftOrigin = new THREE.Vector3(-0.68, -0.18, 5.15).applyMatrix4(
      root.matrixWorld
    );
    const rightOrigin = new THREE.Vector3(0.68, -0.18, 5.15).applyMatrix4(
      root.matrixWorld
    );
    const aftDir = new THREE.Vector3(0, -0.22, 1)
      .normalize()
      .applyQuaternion(_quat)
      .normalize();
    const rightDir = new THREE.Vector3(1, 0, 0).applyQuaternion(_quat).normalize();
    const upDir = new THREE.Vector3(0, 1, 0).applyQuaternion(_quat).normalize();
    const carrierVel = new THREE.Vector3(0, 0, -1)
      .applyQuaternion(_quat)
      .multiplyScalar(speed);
    return { leftOrigin, rightOrigin, aftDir, rightDir, upDir, carrierVel };
  };

  const dispose = () => {
    matBundle.dispose();
    disposables.geos.forEach((g) => g.dispose());
    disposables.mats.forEach((m) => m.dispose());
    disposables.texs.forEach((t) => t.dispose());
  };

  const applyRemoteState = (state: {
    x: number;
    y: number;
    z: number;
    yaw: number;
    pitch: number;
    roll: number;
    speed: number;
    throttle: number;
    gearDown: boolean;
    manned: boolean;
    delta: number;
  }) => {
    idleSettled = false;
    const dt = Math.min(state.delta, 0.05);
    const alpha = 1 - Math.exp(-14 * dt);
    position.x = THREE.MathUtils.lerp(position.x, state.x, alpha);
    position.y = THREE.MathUtils.lerp(position.y, state.y, alpha);
    position.z = THREE.MathUtils.lerp(position.z, state.z, alpha);
    const yawDiff = Math.atan2(Math.sin(state.yaw - yaw), Math.cos(state.yaw - yaw));
    yaw += yawDiff * alpha;
    pitch = THREE.MathUtils.lerp(pitch, state.pitch, alpha);
    roll = THREE.MathUtils.lerp(roll, state.roll, alpha);
    speed = state.speed;
    throttle = state.throttle;
    gearDown = state.gearDown;
    isManned = state.manned || state.throttle > 0.04;
    isGrounded = position.y - groundHeightAt(position.x, position.z) < 2.2;
    syncTransform();
    updateVisualSubsystems(dt, 'chase', throttle);
  };

  const setDestroyedState = (destroyed: boolean) => {
    root.visible = !destroyed;
    if (destroyed) {
      isManned = false;
      speed = 0;
      throttle = 0;
      externalPilotGroup.visible = false;
      colliderBox.center.set(position.x, -500, position.z);
    } else {
      idleSettled = false;
      syncTransform();
    }
  };

  return {
    id: config.id,
    root,
    cockpitCamMount,
    chaseCamTarget,
    mgMuzzles,
    rocketHardpoints,
    position,
    velocity,
    get yaw() {
      return yaw;
    },
    get pitch() {
      return pitch;
    },
    get roll() {
      return roll;
    },
    get speed() {
      return speed;
    },
    get throttle() {
      return throttle;
    },
    get gearDown() {
      return gearDown;
    },
    get gearDeploy() {
      return gearDeploy;
    },
    get rocketsLeft() {
      return selectedMissileType === 'aim9x' ? aim9xLeft : agm65Left;
    },
    get maxRockets() {
      return selectedMissileType === 'aim9x' ? MAX_AIM9X : MAX_AGM65;
    },
    get selectedMissileType() {
      return selectedMissileType;
    },
    get aim9xLeft() {
      return aim9xLeft;
    },
    maxAim9x: MAX_AIM9X,
    get agm65Left() {
      return agm65Left;
    },
    maxAgm65: MAX_AGM65,
    get flaresLeft() {
      return flareCharges;
    },
    maxFlares: MAX_FLARES,
    get flareRefillSecondsLeft() {
      return flareCharges < MAX_FLARES
        ? Math.max(1, Math.ceil(FLARE_REFILL_SEC - flareRefillTimer))
        : 0;
    },
    mgCooldown,
    nextMgIdx,
    rocketReloadTimer,
    get isGrounded() {
      return isGrounded;
    },
    get isManned() {
      return isManned;
    },
    get fuelPct() {
      return fuelPct;
    },
    get isStalling() {
      return isStalling;
    },
    get isOutOfAirspace() {
      return isOutOfAirspace;
    },
    get isRefueling() {
      return isRefueling;
    },
    homeX: config.homeX,
    homeZ: config.homeZ,
    homeYaw: config.homeYaw,
    colliderBox,
    update,
    applyRemoteState,
    setDestroyedState,
    toggleMissileType,
    consumeGuidedMissile,
    consumeRocket,
    consumeMgRound,
    consumeFlareSalvo,
    stopImmediately,
    resetToHome,
    dispose,
  };
}
