import * as THREE from 'three';
import { BoxCollider2D, CircleCollider2D, SolidBox3D } from './campAssets';
import { CollisionSegment } from './campFence';
import { P40AircraftInstance } from './p40Aircraft';
import { GroundVehicleKind, JeepCameraMode } from '../types/controls';
import { WORLD_BOUNDARY, driveableHeightAt, isOnAsphaltSurface } from './terrain';
import { SPATIAL_QUERY_RADIUS_M, WorldSpatialGrid } from './spatialGrid';
import { ProceduralTextureSet } from './textures';
import {
  HUMVEE_PHYSICS_SPEC,
  computeOffRoadBounce,
  computeVehiclePitchAndRoll,
  resolveElasticWallSlide,
  stepVehicleLongitudinal,
  stepVehicleSteering,
} from './vehiclePhysics';
import {
  DESERT_VEHICLE_COLORS,
  HumveeGlbParts,
  cloneHumveeGlbParts,
  whenHumveeGlbReady,
} from './vehicleGlbCache';
import {
  createBftGpsTexture,
  createDustyGlassEdgeTexture,
  createStowagePack,
  createVehicleDustAndExhaustSystem,
  createWhipAntenna,
} from './vehicleSquadDetails';

export interface ReconJeepConfig {
  id: number;
  homeX: number;
  homeZ: number;
  homeYaw: number;
  textures?: ProceduralTextureSet;
}

export interface GroundVehicleUpdateInput {
  delta: number;
  elapsed: number;
  throttleInput: number; // 0..1 forward
  brakeInput: number; // 0..1 brake / reverse
  steerInput: number; // -1 (left) .. +1 (right)
  mgAimYawOffset: number;
  mgAimPitch: number;
  isPlayerControlled: boolean;
  cameraMode: JeepCameraMode;
  spatialGrid?: WorldSpatialGrid;
  worldSegments: CollisionSegment[];
  worldBoxes: BoxCollider2D[];
  worldCircles: CircleCollider2D[];
  aircrafts: P40AircraftInstance[];
  otherJeeps: GroundVehicleInstance[];
  damageSpeedScale?: number;
}

export type ReconJeepUpdateInput = GroundVehicleUpdateInput;

export interface GroundVehicleInstance {
  id: number;
  kind: GroundVehicleKind;
  displayName: string;
  weaponType: 'mg' | 'cannon' | 'none';
  collisionRadius: number;
  halfW: number;
  halfD: number;
  exitOffset: number;
  chaseDist: number;
  chaseHeight: number;
  root: THREE.Group;
  driverCamMount: THREE.Object3D;
  gunnerCamMount?: THREE.Object3D;
  mgMuzzle: THREE.Object3D;
  position: THREE.Vector3;
  yaw: number;
  speed: number; // signed m/s (+ forward, - reverse)
  steerAngle: number;
  turretYaw?: number;
  gunPitch?: number;
  lightsOn: boolean;
  isManned: boolean;
  homeX: number;
  homeZ: number;
  homeYaw: number;
  colliderBox: SolidBox3D;
  getWheelWorldPoints: (out: THREE.Vector3[]) => void;
  getHeadlightAnchors: (
    leftPos: THREE.Vector3,
    rightPos: THREE.Vector3,
    leftTarget: THREE.Vector3,
    rightTarget: THREE.Vector3
  ) => void;
  setLights: (on: boolean) => void;
  setGunnerThermalHide?: (hide: boolean) => void;
  isGlbReady?: () => boolean;
  consumeMgRound: () => { origin: THREE.Vector3; dir: THREE.Vector3 } | null;
  getDroneLaunchTransform?: (
    outPos: THREE.Vector3,
    outDir: THREE.Vector3,
    outQuat: THREE.Quaternion
  ) => void;
  setDroneRackLoaded?: (loaded: boolean) => void;
  triggerDroneLaunchWarning?: () => void;
  update: (input: GroundVehicleUpdateInput) => void;
  applyRemoteState: (state: {
    x: number;
    y: number;
    z: number;
    yaw: number;
    speed: number;
    steerAngle: number;
    turretYaw?: number;
    gunPitch?: number;
    lightsOn: boolean;
    manned: boolean;
    delta: number;
  }) => void;
  setDestroyedState: (destroyed: boolean) => void;
  stopImmediately: () => void;
  setPose?: (x: number, z: number, yawVal: number) => void;
  resetToHome: () => void;
  dispose: () => void;
}

export type ReconJeepInstance = GroundVehicleInstance;

const _tmpOrigin = new THREE.Vector3();
const _tmpDir = new THREE.Vector3();
const _tmpQuat = new THREE.Quaternion();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
const _steerRes = {
  currentSteer: 0,
  angularVelocity: 0,
  steeringWheelRotZ: 0,
  frontWheelRotY: 0,
};
const _tiltRes = {
  targetPitch: 0,
  targetRoll: 0,
};
const _slideRes = {
  vx: 0,
  vz: 0,
  collidedIntoWall: false,
};

interface SharedJeepResources {
  refCount: number;
  materials: THREE.Material[];
  textures: THREE.Texture[];
  oliveMat: THREE.MeshStandardMaterial;
  darkOliveMat: THREE.MeshStandardMaterial;
  chassisSteelMat: THREE.MeshStandardMaterial;
  gunMetalMat: THREE.MeshStandardMaterial;
  tireMat: THREE.MeshStandardMaterial;
  canvasSeatMat: THREE.MeshStandardMaterial;
  glassMat: THREE.MeshStandardMaterial;
  dashMat: THREE.MeshLambertMaterial;
  speedoMat: THREE.MeshLambertMaterial;
  fuelMat: THREE.MeshLambertMaterial;
  tempMat: THREE.MeshLambertMaterial;
  ampMat: THREE.MeshLambertMaterial;
  gloveLeatherMat: THREE.MeshLambertMaterial;
  gloveStrapMat: THREE.MeshLambertMaterial;
  skinMat: THREE.MeshLambertMaterial;
  sleeveMat: THREE.MeshLambertMaterial;
  needleMat: THREE.MeshBasicMaterial;
}

const jeepResourceCache = new WeakMap<ProceduralTextureSet, SharedJeepResources>();

function createJeepDashboardTexture(): THREE.CanvasTexture {
  const w = 1024;
  const h = 320;
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.scale(512 / w, 256 / h);

  // Matte military olive-drab metal dash background
  ctx.fillStyle = '#4c5439';
  ctx.fillRect(0, 0, w, h);

  // Subtle grime & chipped edge wear
  for (let i = 0; i < 600; i++) {
    const x = (i * 193) % w;
    const y = (i * 89) % h;
    ctx.fillStyle = i % 3 === 0 ? 'rgba(28,32,20,0.22)' : 'rgba(130,136,102,0.12)';
    ctx.fillRect(x, y, 6 + (i % 18), 2 + (i % 5));
  }

  // White Stencil Labels for Knobs & Switches
  ctx.fillStyle = '#e8e3ce';
  ctx.font = 'bold 17px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('IGNITION', 175, 132);
  ctx.fillText('LIGHTS', 240, 245);
  ctx.fillText('CHOKE', 360, 128);
  ctx.fillText('STARTER', 392, 245);
  ctx.fillText('THROTTLE', 462, 168);
  ctx.fillText('HORN', 525, 250);
  ctx.fillText('PANEL LIGHTS', 665, 112);

  // Riveted Military Warning & Spec Brass Plates on right glovebox
  const drawPlate = (px: number, py: number, pw: number, ph: number, lines: string[]) => {
    ctx.fillStyle = '#24271f';
    ctx.fillRect(px, py, pw, ph);
    ctx.strokeStyle = '#9ca187';
    ctx.lineWidth = 3;
    ctx.strokeRect(px, py, pw, ph);

    ctx.fillStyle = '#c8c3ac';
    for (const rx of [px + 8, px + pw - 8]) {
      for (const ry of [py + 8, py + ph - 8]) {
        ctx.beginPath();
        ctx.arc(rx, ry, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.fillStyle = '#e5dfc6';
    ctx.font = 'bold 12px monospace';
    ctx.textAlign = 'center';
    lines.forEach((ln, idx) => {
      ctx.fillText(ln, px + pw / 2, py + 24 + idx * 17);
    });
  };

  drawPlate(715, 145, 135, 92, ['JLTV MRAP 4x4', 'ARMORED TACTICAL', 'MAX 80 KM/H', 'LOCK 4WD / RWS']);
  drawPlate(862, 145, 135, 92, ['WARNING', 'BALLISTIC ARMOR', '.50 CAL TURRET', 'SMOKE READY']);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  return tex;
}

function createGaugeFaceTexture(
  kind: 'speedo' | 'fuel' | 'temp' | 'amp'
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#181b16';
  ctx.beginPath();
  ctx.arc(128, 128, 124, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#9ba189';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.arc(128, 128, 118, 0, Math.PI * 2);
  ctx.stroke();

  const ticks = kind === 'speedo' ? 12 : 6;
  for (let i = 0; i <= ticks; i++) {
    const a = Math.PI * 0.78 + (i / ticks) * Math.PI * 1.44;
    const r0 = i % 2 === 0 ? 80 : 90;
    ctx.strokeStyle = '#f2edd7';
    ctx.lineWidth = i % 2 === 0 ? 4 : 2.5;
    ctx.beginPath();
    ctx.moveTo(128 + Math.cos(a) * r0, 128 + Math.sin(a) * r0);
    ctx.lineTo(128 + Math.cos(a) * 105, 128 + Math.sin(a) * 105);
    ctx.stroke();

    if (kind === 'speedo' && i % 2 === 0) {
      ctx.fillStyle = '#f2edd7';
      ctx.font = 'bold 20px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(i * 10), 128 + Math.cos(a) * 62, 128 + Math.sin(a) * 62);
    }
  }

  ctx.fillStyle = '#d6cf9f';
  ctx.font = 'bold 18px monospace';
  ctx.textAlign = 'center';
  ctx.fillText(
    kind === 'speedo'
      ? 'KM/H'
      : kind === 'fuel'
        ? 'FUEL'
        : kind === 'temp'
          ? 'TEMP'
          : 'AMPS',
    128,
    180
  );

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  return tex;
}

function resolveSegment(
  px: number,
  pz: number,
  radius: number,
  seg: CollisionSegment
): [number, number] {
  const abx = seg.bx - seg.ax;
  const abz = seg.bz - seg.az;
  const lenSq = abx * abx + abz * abz;
  if (lenSq < 1e-6) return [px, pz];
  const t = Math.max(0, Math.min(1, ((px - seg.ax) * abx + (pz - seg.az) * abz) / lenSq));
  const cx = seg.ax + abx * t;
  const cz = seg.az + abz * t;
  const dx = px - cx;
  const dz = pz - cz;
  const distSq = dx * dx + dz * dz;
  const minDist = radius + seg.thickness * 0.5;
  if (distSq < minDist * minDist) {
    const d = Math.sqrt(distSq);
    if (d > 1e-5) {
      const push = minDist - d;
      return [px + (dx / d) * push, pz + (dz / d) * push];
    }
    return [px, pz + minDist];
  }
  return [px, pz];
}

function resolveBox2D(
  px: number,
  pz: number,
  radius: number,
  box: BoxCollider2D
): [number, number] {
  const dx = px - box.cx;
  const dz = pz - box.cz;
  const cos = Math.cos(box.rotY);
  const sin = Math.sin(box.rotY);
  const lx = dx * cos - dz * sin;
  const lz = dx * sin + dz * cos;
  const clampedX = Math.max(-box.halfW, Math.min(box.halfW, lx));
  const clampedZ = Math.max(-box.halfD, Math.min(box.halfD, lz));
  const diffX = lx - clampedX;
  const diffZ = lz - clampedZ;
  const distSq = diffX * diffX + diffZ * diffZ;
  if (distSq >= radius * radius) return [px, pz];

  let pushLx = 0;
  let pushLz = 0;
  if (distSq > 1e-6) {
    const dist = Math.sqrt(distSq);
    const push = radius - dist;
    pushLx = (diffX / dist) * push;
    pushLz = (diffZ / dist) * push;
  } else {
    const penX = box.halfW - Math.abs(lx);
    const penZ = box.halfD - Math.abs(lz);
    if (penX < penZ) pushLx = (lx >= 0 ? 1 : -1) * (penX + radius);
    else pushLz = (lz >= 0 ? 1 : -1) * (penZ + radius);
  }
  return [px + (pushLx * cos + pushLz * sin), pz + (-pushLx * sin + pushLz * cos)];
}

function resolveCircle2D(
  px: number,
  pz: number,
  radius: number,
  c: CircleCollider2D
): [number, number] {
  const dx = px - c.cx;
  const dz = pz - c.cz;
  const minD = radius + c.radius;
  const dSq = dx * dx + dz * dz;
  if (dSq >= minD * minD) return [px, pz];
  const d = Math.sqrt(dSq);
  if (d > 1e-5) {
    const push = minD - d;
    return [px + (dx / d) * push, pz + (dz / d) * push];
  }
  return [px, pz + minD];
}

export function createReconJeep(config: ReconJeepConfig): ReconJeepInstance {
  const root = new THREE.Group();
  const chassisAlignGroup = new THREE.Group();
  const bodyTiltGroup = new THREE.Group();
  const interiorCockpitGroup = new THREE.Group();
  interiorCockpitGroup.visible = false;
  root.add(chassisAlignGroup);
  chassisAlignGroup.add(bodyTiltGroup);
  bodyTiltGroup.add(interiorCockpitGroup);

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
  const trackTex = <T extends THREE.Texture>(t: T): T => {
    textures.push(t);
    return t;
  };

  const texSet = config.textures;

  const createJeepSharedResources = (
    ts?: ProceduralTextureSet
  ): SharedJeepResources => {
    const sharedMats: THREE.Material[] = [];
    const sharedTexs: THREE.Texture[] = [];
    const sMat = <T extends THREE.Material>(m: T): T => {
      sharedMats.push(m);
      return m;
    };
    const sTex = <T extends THREE.Texture>(t: T): T => {
      sharedTexs.push(t);
      return t;
    };

    const dashTex = sTex(createJeepDashboardTexture());
    const speedoTex = sTex(createGaugeFaceTexture('speedo'));
    const fuelTex = sTex(createGaugeFaceTexture('fuel'));
    const tempTex = sTex(createGaugeFaceTexture('temp'));
    const ampTex = sTex(createGaugeFaceTexture('amp'));

    const makeGaugeMat = (tex: THREE.CanvasTexture) =>
      sMat(
        new THREE.MeshLambertMaterial({
          map: tex,
          emissive: 0x6ee7a0,
          emissiveMap: tex,
          emissiveIntensity: 0.56,
        })
      );

    return {
      refCount: 0,
      materials: sharedMats,
      textures: sharedTexs,
      oliveMat: sMat(
        new THREE.MeshStandardMaterial({
          color: ts?.armorAlbedo ? 0xe5dac0 : DESERT_VEHICLE_COLORS.hullTan,
          roughness: 0.9,
          metalness: 0.1,
          map: ts?.armorAlbedo ?? null,
          bumpMap: ts?.armorBump ?? null,
          bumpScale: 0.018,
          envMapIntensity: 0.65,
        })
      ),
      darkOliveMat: sMat(
        new THREE.MeshStandardMaterial({
          color: ts?.armorAlbedo ? 0xd9cbb0 : DESERT_VEHICLE_COLORS.hullAccent,
          roughness: 0.9,
          metalness: 0.1,
          map: ts?.armorAlbedo ?? null,
          bumpMap: ts?.armorBump ?? null,
          bumpScale: 0.016,
          envMapIntensity: 0.65,
        })
      ),
      chassisSteelMat: sMat(
        new THREE.MeshStandardMaterial({
          color: DESERT_VEHICLE_COLORS.gunmetalSteel,
          roughness: 0.6,
          metalness: 0.7,
          bumpMap: ts?.steelBump ?? null,
          bumpScale: 0.012,
          envMapIntensity: 0.95,
        })
      ),
      gunMetalMat: sMat(
        new THREE.MeshStandardMaterial({
          color: DESERT_VEHICLE_COLORS.weaponBlack,
          roughness: 0.6,
          metalness: 0.7,
          bumpMap: ts?.steelBump ?? null,
          bumpScale: 0.01,
          envMapIntensity: 0.95,
        })
      ),
      tireMat: sMat(
        new THREE.MeshStandardMaterial({
          color: ts?.rubberAlbedo ? 0xd8d2c8 : DESERT_VEHICLE_COLORS.tireRubber,
          roughness: 0.95,
          metalness: 0.05,
          map: ts?.rubberAlbedo ?? null,
          bumpMap: ts?.rubberBump ?? null,
          bumpScale: 0.024,
          envMapIntensity: 0.55,
        })
      ),
      canvasSeatMat: sMat(
        new THREE.MeshStandardMaterial({
          color: ts?.tentCanvasAlbedo ? 0xd9cbb0 : DESERT_VEHICLE_COLORS.hullAccent,
          roughness: 0.9,
          metalness: 0.1,
          map: ts?.tentCanvasAlbedo ?? null,
          bumpMap: ts?.tentCanvasBump ?? null,
          bumpScale: 0.018,
          envMapIntensity: 0.55,
        })
      ),
      glassMat: sMat(
        new THREE.MeshStandardMaterial({
          color: DESERT_VEHICLE_COLORS.armoredGlass,
          roughness: 0.15,
          metalness: 0.1,
          transparent: true,
          opacity: 0.75,
          side: THREE.DoubleSide,
          depthWrite: false,
          envMapIntensity: 1.0,
        })
      ),
      dashMat: sMat(
        new THREE.MeshLambertMaterial({
          map: dashTex,
          bumpMap: ts?.armorBump ?? null,
          bumpScale: 0.01,
        })
      ),
      speedoMat: makeGaugeMat(speedoTex),
      fuelMat: makeGaugeMat(fuelTex),
      tempMat: makeGaugeMat(tempTex),
      ampMat: makeGaugeMat(ampTex),
      gloveLeatherMat: sMat(
        new THREE.MeshLambertMaterial({
          color: ts ? 0xd2beaa : 0x6b472b,
          map: ts?.leatherAlbedo ?? null,
          bumpMap: ts?.leatherBump ?? null,
          bumpScale: 0.016,
        })
      ),
      gloveStrapMat: sMat(
        new THREE.MeshLambertMaterial({
          color: 0x6f4a2e,
          map: ts?.leatherAlbedo ?? null,
          bumpMap: ts?.leatherBump ?? null,
          bumpScale: 0.015,
        })
      ),
      skinMat: sMat(
        new THREE.MeshLambertMaterial({
          color: 0xc29270,
        })
      ),
      sleeveMat: sMat(
        new THREE.MeshLambertMaterial({
          color: 0x6b744f,
          map: ts?.tentCanvasAlbedo ?? null,
          bumpMap: ts?.tentCanvasBump ?? null,
          bumpScale: 0.014,
        })
      ),
      needleMat: sMat(new THREE.MeshBasicMaterial({ color: 0xff6238 })),
    };
  };

  let sharedRes: SharedJeepResources | undefined;
  if (texSet) {
    sharedRes = jeepResourceCache.get(texSet);
    if (!sharedRes) {
      sharedRes = createJeepSharedResources(texSet);
      jeepResourceCache.set(texSet, sharedRes);
    }
    sharedRes.refCount++;
  } else {
    sharedRes = createJeepSharedResources(undefined);
    sharedRes.refCount = 1;
  }

  const {
    oliveMat,
    darkOliveMat,
    chassisSteelMat,
    gunMetalMat,
    tireMat,
    canvasSeatMat,
    glassMat,
    dashMat,
    speedoMat,
    fuelMat,
    tempMat,
    ampMat,
    gloveLeatherMat,
    gloveStrapMat,
    skinMat,
    sleeveMat,
    needleMat,
  } = sharedRes;

  const headlightLensMat = trackMat(
    new THREE.MeshLambertMaterial({
      color: 0xf4f0d8,
      emissive: 0xffe4a0,
      emissiveIntensity: 0.12,
    })
  );
  const brakeLightMat = trackMat(
    new THREE.MeshLambertMaterial({
      color: 0x4b1111,
      emissive: 0xff2a1a,
      emissiveIntensity: 0.14,
    })
  );
  const whipDarkMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: DESERT_VEHICLE_COLORS.weaponBlack,
      roughness: 0.6,
      metalness: 0.7,
      envMapIntensity: 0.95,
    })
  );
  const bftTex = createBftGpsTexture();
  if (bftTex) trackTex(bftTex);
  const bftScreenMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: bftTex ?? undefined,
      color: bftTex ? 0xffffff : 0x16a34a,
    })
  );
  const glassDustTex = createDustyGlassEdgeTexture();
  if (glassDustTex) trackTex(glassDustTex);
  const glassDustMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: glassDustTex ?? undefined,
      color: 0xffffff,
      transparent: true,
      opacity: glassDustTex ? 0.55 : 0.0,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  const radioGreenLedMat = trackMat(
    new THREE.MeshBasicMaterial({ color: 0x4ade80 })
  );
  // Dedicated opaque DoubleSide matte desert armor materials for airtight first-person Humvee cabin
  const cabArmorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: texSet?.armorAlbedo ? 0xe5dac0 : DESERT_VEHICLE_COLORS.hullTan,
      roughness: 0.9,
      metalness: 0.1,
      map: texSet?.armorAlbedo ?? null,
      bumpMap: texSet?.armorBump ?? null,
      bumpScale: 0.016,
      side: THREE.DoubleSide,
      envMapIntensity: 0.65,
    })
  );
  const cabDarkArmorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: DESERT_VEHICLE_COLORS.hullAccent,
      roughness: 0.9,
      metalness: 0.1,
      side: THREE.DoubleSide,
      envMapIntensity: 0.65,
    })
  );
  const cabHoodMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: texSet?.armorAlbedo ? 0xe5dac0 : DESERT_VEHICLE_COLORS.hullTan,
      roughness: 0.9,
      metalness: 0.1,
      map: texSet?.armorAlbedo ?? null,
      bumpMap: texSet?.armorBump ?? null,
      bumpScale: 0.018,
      side: THREE.DoubleSide,
      envMapIntensity: 0.65,
    })
  );
  const humveeExteriorAddons = new THREE.Group();
  bodyTiltGroup.add(humveeExteriorAddons);

  const dustSystem = createVehicleDustAndExhaustSystem({
    dustEmitters: [
      [-0.96, 0.2, 1.82],
      [0.96, 0.2, 1.82],
    ],
    exhaustEmitters: [[0.82, 0.52, 2.24]],
    dustSize: 1.05,
    maxParticles: 34,
  });
  root.add(dustSystem.points);

  // =========================================================================
  // 1. HEADLIGHT MARKERS & FIRST-PERSON TRANSPARENT WINDSHIELD COCKPIT
  // =========================================================================
  const hlPosMarkers: THREE.Object3D[] = [];
  const hlTargetMarkers: THREE.Object3D[] = [];
  for (const hx of [-0.68, 0.68]) {
    const posMarker = new THREE.Object3D();
    posMarker.position.set(hx, 0.92, -2.38);
    const targetMarker = new THREE.Object3D();
    targetMarker.position.set(hx * 0.85, 0.3, -24);
    bodyTiltGroup.add(posMarker, targetMarker);
    hlPosMarkers.push(posMarker);
    hlTargetMarkers.push(targetMarker);
  }

  // Interior-only Armored Windshield Frame + Transparent Glass + Wipers (visible only in 1st-person driver view)
  const windshieldGroup = new THREE.Group();
  windshieldGroup.position.set(0, 1.08, -0.68);
  windshieldGroup.rotation.x = 0.32;
  interiorCockpitGroup.add(windshieldGroup);

  const wsBottom = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.62, 0.075, 0.06)),
    darkOliveMat
  );
  wsBottom.position.set(0, 0.03, 0);
  const wsTop = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.62, 0.08, 0.06)),
    darkOliveMat
  );
  wsTop.position.set(0, 0.56, 0);
  const wsLeft = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.08, 0.56, 0.06)),
    darkOliveMat
  );
  wsLeft.position.set(-0.77, 0.295, 0);
  const wsRight = wsLeft.clone();
  wsRight.position.x = 0.77;
  const wsDivider = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.06, 0.52, 0.055)),
    darkOliveMat
  );
  wsDivider.position.set(0, 0.295, 0);
  windshieldGroup.add(wsBottom, wsTop, wsLeft, wsRight, wsDivider);

  for (const gx of [-0.38, 0.38]) {
    const pane = new THREE.Mesh(
      trackGeo(new THREE.PlaneGeometry(0.68, 0.44)),
      glassMat
    );
    pane.position.set(gx, 0.295, 0);
    windshieldGroup.add(pane);

    const dustOverlay = new THREE.Mesh(
      trackGeo(new THREE.PlaneGeometry(0.68, 0.44)),
      glassDustMat
    );
    dustOverlay.position.set(gx, 0.295, 0.004);
    windshieldGroup.add(dustOverlay);
  }

  const wiperPivots: THREE.Group[] = [];
  for (const wx of [-0.34, 0.38]) {
    const wp = new THREE.Group();
    wp.position.set(wx, 0.52, 0.035);
    const arm = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.014, 0.24, 0.014)),
      chassisSteelMat
    );
    arm.position.set(0, -0.11, 0);
    arm.rotation.z = -0.36;
    wp.add(arm);
    windshieldGroup.add(wp);
    wiperPivots.push(wp);
  }

  const buildSeat = (sx: number, sz: number) => {
    const g = new THREE.Group();
    g.position.set(sx, 0.62, sz);
    const frameBase = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.48, 0.1, 0.48)),
      chassisSteelMat
    );
    const cushion = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.46, 0.09, 0.46)),
      canvasSeatMat
    );
    cushion.position.y = 0.08;
    const backrest = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.46, 0.52, 0.09)),
      canvasSeatMat
    );
    backrest.position.set(0, 0.36, 0.2);
    backrest.rotation.x = 0.12;
    g.add(frameBase, cushion, backrest);
    return g;
  };
  interiorCockpitGroup.add(buildSeat(-0.4, 0.14), buildSeat(0.4, 0.14));

  // Complete airtight armored interior cabin shell (eliminates hollow/transparent edges in 1st-person view)
  const cabShell = new THREE.Group();
  // Cabin floor pan & raised central drivetrain tunnel
  const cabFloor = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.88, 0.08, 1.80)),
    cabDarkArmorMat
  );
  cabFloor.position.set(0, 0.45, 0.08);
  const cabTunnel = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.32, 0.24, 1.72)),
    cabArmorMat
  );
  cabTunnel.position.set(0, 0.56, 0.06);
  // Lower firewall / footwell bulkhead closing gap beneath dashboard
  const cabFirewall = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.86, 0.72, 0.08)),
    cabDarkArmorMat
  );
  cabFirewall.position.set(0, 0.78, -0.68);
  // Solid rear bulkhead behind driver & passenger seats
  const cabRearWall = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.88, 1.28, 0.08)),
    cabArmorMat
  );
  cabRearWall.position.set(0, 1.07, 0.90);
  // Armored roof headliner & upper visor bar connecting seamlessly to windshield top
  const cabRoof = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.90, 0.08, 1.54)),
    cabDarkArmorMat
  );
  cabRoof.position.set(0, 1.66, 0.18);
  const roofTrimFront = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.86, 0.10, 0.18)),
    cabArmorMat
  );
  roofTrimFront.position.set(0, 1.62, -0.52);
  // Overhead interior rear-view mirror
  const mirrorArm = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.02, 0.08, 0.02)),
    chassisSteelMat
  );
  mirrorArm.position.set(0, 1.56, -0.49);
  const mirrorBox = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.18, 0.055, 0.025)),
    cabDarkArmorMat
  );
  mirrorBox.position.set(0, 1.51, -0.49);

  // Sloped outer desert-tan armored hood visible through lower windshield
  const outerHood = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.82, 0.14, 1.52)),
    cabHoodMat
  );
  outerHood.position.set(0, 0.99, -1.42);
  outerHood.rotation.x = -0.05;
  const hoodLouver = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.76, 0.04, 0.42)),
    cabDarkArmorMat
  );
  hoodLouver.position.set(0, 1.06, -1.46);
  hoodLouver.rotation.x = -0.05;
  const hoodSkirtL = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.14, 0.36, 1.52)),
    cabHoodMat
  );
  hoodSkirtL.position.set(-0.88, 0.86, -1.42);
  const hoodSkirtR = hoodSkirtL.clone();
  hoodSkirtR.position.x = 0.88;

  // Solid left & right armored doors, window frames, A/B pillars & quarter panels
  for (const side of [-1, 1] as const) {
    const sx = side * 0.88;
    // Lower armored door panel (floor up to sill)
    const doorLower = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.09, 0.68, 1.68)),
      cabArmorMat
    );
    doorLower.position.set(sx, 0.78, 0.10);
    // Thick armored door inner rail / armrest
    const doorRail = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.12, 0.06, 1.50)),
      cabDarkArmorMat
    );
    doorRail.position.set(sx - side * 0.03, 1.09, 0.08);
    // Front A-pillar joining windshield side edge cleanly to roof
    const aPillar = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.16, 0.66, 0.16)),
      cabArmorMat
    );
    aPillar.position.set(sx - side * 0.04, 1.36, -0.58);
    aPillar.rotation.x = 0.32;
    // Rear solid armored quarter wall behind door window (blocks rear/side leaks)
    const rearQuarter = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.12, 0.62, 0.62)),
      cabArmorMat
    );
    rearQuarter.position.set(sx, 1.36, 0.60);
    // Upper side door window header bar
    const sideHeader = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.12, 0.09, 1.18)),
      cabDarkArmorMat
    );
    sideHeader.position.set(sx, 1.60, -0.02);
    // Subtle armored side glass strip
    const sideGlass = new THREE.Mesh(
      trackGeo(new THREE.PlaneGeometry(0.86, 0.44)),
      glassMat
    );
    sideGlass.position.set(sx - side * 0.02, 1.35, -0.10);
    sideGlass.rotation.y = Math.PI * 0.5;
    cabShell.add(doorLower, doorRail, aPillar, rearQuarter, sideHeader, sideGlass);
  }
  // Wide front cowl apron behind/under windshield to block any diagonal corner light leak
  const cowlApron = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.90, 0.24, 0.24)),
    cabArmorMat
  );
  cowlApron.position.set(0, 1.00, -0.68);
  cabShell.add(
    cabFloor,
    cabTunnel,
    cabFirewall,
    cabRearWall,
    cabRoof,
    roofTrimFront,
    mirrorArm,
    mirrorBox,
    outerHood,
    hoodLouver,
    hoodSkirtL,
    hoodSkirtR,
    cowlApron
  );
  interiorCockpitGroup.add(cabShell);

  // =========================================================================
  // 2. ROOF-MOUNTED ARMORED REMOTE WEAPON STATION / SHIELDED .50 CAL TURRET
  // =========================================================================
  const turretRing = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.42, 0.45, 0.12, 18)),
    darkOliveMat
  );
  turretRing.position.set(0, 1.75, 0.02);
  bodyTiltGroup.add(turretRing);

  const mgYawPivot = new THREE.Group();
  mgYawPivot.position.set(0, 1.88, 0.02);
  bodyTiltGroup.add(mgYawPivot);

  // 3-Sided Armored Gunner Turret Shield rotating with Turret Ring
  const frontShield = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.56, 0.38, 0.05)),
    darkOliveMat
  );
  frontShield.position.set(0, 0.18, -0.32);
  frontShield.rotation.x = 0.16;
  mgYawPivot.add(frontShield);
  for (const shx of [-0.32, 0.32]) {
    const sideWing = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.05, 0.36, 0.42)),
      darkOliveMat
    );
    sideWing.position.set(shx, 0.18, -0.14);
    sideWing.rotation.y = shx < 0 ? -0.22 : 0.22;
    mgYawPivot.add(sideWing);
  }

  const mgPitchPivot = new THREE.Group();
  mgPitchPivot.position.set(0, 0.22, -0.06);
  mgYawPivot.add(mgPitchPivot);

  const mgBodyPivot = new THREE.Group();
  mgPitchPivot.add(mgBodyPivot);

  const mgReceiver = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.14, 0.16, 0.52)),
    gunMetalMat
  );
  mgBodyPivot.add(mgReceiver);

  const mgBarrelJacket = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.036, 0.04, 0.38, 12)),
    gunMetalMat
  );
  mgBarrelJacket.rotation.x = Math.PI / 2;
  mgBarrelJacket.position.set(0, 0.01, -0.44);
  mgBodyPivot.add(mgBarrelJacket);

  const mgBarrel = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.019, 0.024, 0.68, 12)),
    gunMetalMat
  );
  mgBarrel.rotation.x = Math.PI / 2;
  mgBarrel.position.set(0, 0.01, -0.92);
  mgBodyPivot.add(mgBarrel);

  const mgAmmoBox = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.16, 0.2, 0.26)),
    darkOliveMat
  );
  mgAmmoBox.position.set(0.15, -0.02, -0.02);
  mgBodyPivot.add(mgAmmoBox);

  const mgSpadeGrips = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.18, 0.09, 0.08)),
    chassisSteelMat
  );
  mgSpadeGrips.position.set(0, 0.02, 0.3);
  mgBodyPivot.add(mgSpadeGrips);

  const mgMuzzle = new THREE.Object3D();
  mgMuzzle.position.set(0, 0.01, -1.28);
  mgBodyPivot.add(mgMuzzle);

  const mgFlashMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xffd584,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const mgFlash = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.11, 8, 8)),
    mgFlashMat
  );
  mgFlash.position.copy(mgMuzzle.position);
  mgFlash.visible = false;
  mgBodyPivot.add(mgFlash);

  // =========================================================================
  // 3. DETAILED INTERIOR DASHBOARD, SWITCHES, GEAR SHIFTER & STEERING + HANDS
  // =========================================================================
  const dashPanel = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.46, 0.28, 0.04)),
    dashMat
  );
  dashPanel.position.set(0, 0.88, -0.52);
  interiorCockpitGroup.add(dashPanel);

  // Passenger grab handle on dash
  const grabBar = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.014, 0.014, 0.34, 8)),
    chassisSteelMat
  );
  grabBar.rotation.z = Math.PI / 2;
  grabBar.position.set(0.45, 0.94, -0.45);
  interiorCockpitGroup.add(grabBar);

  // Glowing Tactical Blue Force Tracker (BFT) GPS screen on center-right console mount
  const bftGroup = new THREE.Group();
  bftGroup.position.set(0.14, 1.01, -0.41);
  bftGroup.rotation.set(-0.18, -0.22, 0);
  const bftMount = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.012, 0.016, 0.11, 8)),
    chassisSteelMat
  );
  bftMount.position.set(0, -0.09, -0.02);
  const bftBody = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.24, 0.175, 0.032)),
    gunMetalMat
  );
  const bftScreen = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(0.205, 0.145)),
    bftScreenMat
  );
  bftScreen.position.z = 0.017;
  bftGroup.add(bftMount, bftBody, bftScreen);
  interiorCockpitGroup.add(bftGroup);

  // SINCGARS Tactical Military Radio Box + Handset Cord silhouette
  const radioBox = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.21, 0.13, 0.14)),
    darkOliveMat
  );
  radioBox.position.set(0.12, 0.80, -0.37);
  const radioFace = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.18, 0.08, 0.016)),
    chassisSteelMat
  );
  radioFace.position.set(0.12, 0.80, -0.296);
  const radioLed = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.034, 0.014, 0.008)),
    radioGreenLedMat
  );
  radioLed.position.set(0.075, 0.818, -0.285);
  const radioCord = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.068, 0.006, 6, 14, Math.PI * 1.1)),
    whipDarkMat
  );
  radioCord.position.set(0.21, 0.74, -0.29);
  radioCord.rotation.set(0.25, 0.2, Math.PI * 0.85);
  interiorCockpitGroup.add(radioBox, radioFace, radioLed, radioCord);

  // Speedometer Gauge + Live Rotating Needle
  const speedoRing = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.056, 0.056, 0.022, 20)),
    chassisSteelMat
  );
  speedoRing.rotation.x = Math.PI / 2;
  speedoRing.position.set(-0.18, 0.89, -0.495);
  interiorCockpitGroup.add(speedoRing);

  const speedoFace = new THREE.Mesh(
    trackGeo(new THREE.CircleGeometry(0.05, 20)),
    speedoMat
  );
  speedoFace.position.set(-0.18, 0.89, -0.482);
  interiorCockpitGroup.add(speedoFace);

  const speedoNeedlePivot = new THREE.Group();
  speedoNeedlePivot.position.set(-0.18, 0.89, -0.478);
  interiorCockpitGroup.add(speedoNeedlePivot);
  const needleMesh = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.004, 0.04, 0.003)),
    needleMat
  );
  needleMesh.position.y = 0.018;
  speedoNeedlePivot.add(needleMesh);

  // Fuel, Temp & Ammeter Small Gauges
  const smallGaugeSpecs: Array<[number, number, THREE.Material]> = [
    [-0.27, 0.92, fuelMat],
    [-0.09, 0.92, tempMat],
    [-0.01, 0.86, ampMat],
  ];
  for (const [gx, gy, gMat] of smallGaugeSpecs) {
    const rim = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.032, 0.032, 0.02, 16)),
      chassisSteelMat
    );
    rim.rotation.x = Math.PI / 2;
    rim.position.set(gx, gy, -0.495);
    const face = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(0.028, 16)), gMat);
    face.position.set(gx, gy, -0.483);
    interiorCockpitGroup.add(rim, face);
  }

  // 3D Dashboard Knobs & Toggle Switches (IGNITION, LIGHTS, CHOKE, THROTTLE, STARTER, HORN)
  const knobPositions: Array<[number, number]> = [
    [-0.48, 0.92], // Ignition switch
    [-0.4, 0.84], // Lights pull knob
    [-0.31, 0.84], // Choke
    [-0.22, 0.81], // Starter
    [-0.14, 0.81], // Throttle
    [-0.06, 0.81], // Horn button
    [0.08, 0.93], // Panel Lights
  ];
  for (const [kx, ky] of knobPositions) {
    const stem = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.008, 0.008, 0.025, 8)),
      chassisSteelMat
    );
    stem.rotation.x = Math.PI / 2;
    stem.position.set(kx, ky, -0.49);
    const head = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.015, 0.015, 0.014, 12)),
      gunMetalMat
    );
    head.rotation.x = Math.PI / 2;
    head.position.set(kx, ky, -0.475);
    interiorCockpitGroup.add(stem, head);
  }

  // Floor Pedals (Clutch, Brake, Throttle) + 3-Lever Center Gear Shifter
  for (const px of [-0.46, -0.35, -0.25]) {
    const pedal = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.06, 0.07, 0.02)),
      chassisSteelMat
    );
    pedal.position.set(px, 0.59, -0.46);
    pedal.rotation.x = -0.55;
    interiorCockpitGroup.add(pedal);
  }

  const gearBoot = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.036, 0.062, 0.08, 12)),
    tireMat
  );
  gearBoot.position.set(0, 0.67, -0.26);
  interiorCockpitGroup.add(gearBoot);

  const mainShifterPivot = new THREE.Group();
  mainShifterPivot.position.set(0, 0.68, -0.26);
  interiorCockpitGroup.add(mainShifterPivot);
  const shifterStick = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.01, 0.012, 0.34, 8)),
    chassisSteelMat
  );
  shifterStick.position.set(0, 0.16, 0.03);
  shifterStick.rotation.x = 0.18;
  const shifterKnob = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.024, 10, 10)),
    tireMat
  );
  shifterKnob.position.set(0, 0.33, 0.06);
  mainShifterPivot.add(shifterStick, shifterKnob);

  // Twin Transfer Case 4WD Levers beside main stick
  for (const lx of [-0.075, 0.075]) {
    const auxStick = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.008, 0.009, 0.24, 8)),
      chassisSteelMat
    );
    auxStick.position.set(lx, 0.77, -0.18);
    auxStick.rotation.x = 0.24;
    const auxKnob = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.018, 8, 8)),
      tireMat
    );
    auxKnob.position.set(lx, 0.89, -0.15);
    interiorCockpitGroup.add(auxStick, auxKnob);
  }

  // Steering Column + Steering Wheel + Synchronized Fingerless Gloved Hands
  const steeringColPivot = new THREE.Group();
  steeringColPivot.position.set(-0.36, 0.95, -0.44);
  steeringColPivot.rotation.x = 0.42; // Tilted realistically toward driver chest
  interiorCockpitGroup.add(steeringColPivot);

  const steeringShaft = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.022, 0.024, 0.42, 10)),
    chassisSteelMat
  );
  steeringShaft.rotation.x = Math.PI / 2;
  steeringShaft.position.set(0, 0, -0.05);
  steeringColPivot.add(steeringShaft);

  const steeringWheelPivot = new THREE.Group();
  steeringWheelPivot.position.set(0, 0, 0.14);
  steeringColPivot.add(steeringWheelPivot);

  const wheelRim = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.175, 0.017, 10, 28)),
    darkOliveMat
  );
  steeringWheelPivot.add(wheelRim);

  const wheelHub = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.042, 0.046, 0.04, 14)),
    chassisSteelMat
  );
  wheelHub.rotation.x = Math.PI / 2;
  steeringWheelPivot.add(wheelHub);

  // 3 Steering Wheel Spokes
  for (const ang of [Math.PI * 0.15, Math.PI * 0.85, -Math.PI * 0.5]) {
    const spoke = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.01, 0.011, 0.15, 8)),
      oliveMat
    );
    spoke.rotation.z = ang - Math.PI * 0.5;
    spoke.position.set(Math.cos(ang) * 0.085, Math.sin(ang) * 0.085, 0);
    steeringWheelPivot.add(spoke);
  }

  // First-Person Driver Arms & Brown Fingerless Tactical Gloves gripping 9 & 3 o'clock
  const driverInteriorHandsGroup = new THREE.Group();
  steeringWheelPivot.add(driverInteriorHandsGroup);

  const buildWheelGlovedHand = (side: -1 | 1) => {
    const handGroup = new THREE.Group();
    handGroup.position.set(side * 0.175, 0.01, 0.008);

    // Brown leather fingerless glove palm & back wrap
    const palm = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.056, 0.072, 0.054)),
      gloveLeatherMat
    );
    palm.position.set(side * 0.012, 0, 0.016);
    handGroup.add(palm);

    // Wrist strap & buckle
    const strap = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.062, 0.022, 0.06)),
      gloveStrapMat
    );
    strap.position.set(side * 0.018, -0.028, 0.056);
    handGroup.add(strap);

    // Exposed tan skin thumb & 4 fingerless finger tips curling cleanly around wheel rim
    const thumb = new THREE.Mesh(
      trackGeo(new THREE.CapsuleGeometry(0.011, 0.026, 4, 6)),
      skinMat
    );
    thumb.position.set(-side * 0.016, 0.026, 0.006);
    thumb.rotation.z = side * 0.55;
    handGroup.add(thumb);

    for (let f = 0; f < 4; f++) {
      const fMesh = new THREE.Mesh(
        trackGeo(new THREE.CapsuleGeometry(0.009, 0.024, 4, 6)),
        skinMat
      );
      fMesh.position.set(-side * 0.022, 0.022 - f * 0.016, -0.012);
      fMesh.rotation.z = side * Math.PI * 0.42;
      handGroup.add(fMesh);
    }

    // Exposed tan wrist transitioning into rolled-up Olive Combat Sleeve Forearm
    const wristSkin = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.032, 0.035, 0.08, 10)),
      skinMat
    );
    wristSkin.rotation.x = Math.PI * 0.42;
    wristSkin.rotation.z = -side * 0.25;
    wristSkin.position.set(side * 0.036, -0.055, 0.11);
    handGroup.add(wristSkin);

    const forearmSleeve = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.044, 0.052, 0.28, 12)),
      sleeveMat
    );
    forearmSleeve.rotation.x = Math.PI * 0.36;
    forearmSleeve.rotation.z = -side * 0.38;
    forearmSleeve.position.set(side * 0.095, -0.145, 0.245);
    handGroup.add(forearmSleeve);

    driverInteriorHandsGroup.add(handGroup);
  };
  buildWheelGlovedHand(-1);
  buildWheelGlovedHand(1);

  // Driver Eye Camera Mount (Left-side First-Person Driver View framing windshield + centered steering wheel)
  const driverCamMount = new THREE.Object3D();
  driverCamMount.position.set(-0.36, 1.30, 0.16);
  driverCamMount.rotation.x = -0.09;
  bodyTiltGroup.add(driverCamMount);

  // Simplified 3rd-Person Seated Driver Silhouette (shown only in Chase camera)
  const chaseDriverGroup = new THREE.Group();
  chaseDriverGroup.position.set(-0.36, 0.72, 0.16);
  chaseDriverGroup.visible = false;
  const drvTorso = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.36, 0.46, 0.22)),
    sleeveMat
  );
  drvTorso.position.y = 0.28;
  const drvHead = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.11, 12, 10)),
    skinMat
  );
  drvHead.position.set(0, 0.61, 0);
  const drvHelmet = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.125, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55)),
    oliveMat
  );
  drvHelmet.position.set(0, 0.63, 0);
  chaseDriverGroup.add(drvTorso, drvHead, drvHelmet);
  bodyTiltGroup.add(chaseDriverGroup);

  // =========================================================================
  // 4. REAL HUMVEE GLB INTEGRATION (Exterior + Steerable Wheels)
  // =========================================================================
  let humveeGlb: HumveeGlbParts | null = null;
  let glbDisposed = false;
  let isFirstPersonDriverCam = false;
  let idleSettled = false;

  // Exterior rear stowage cluster (jerrycan, ammo box, rolled tarp), swaying whip antenna & rear brake lights
  const humveeStowage = createStowagePack(
    'humvee',
    trackGeo,
    oliveMat,
    darkOliveMat,
    gunMetalMat,
    canvasSeatMat
  );
  humveeStowage.position.set(0, 1.06, 2.02);
  humveeExteriorAddons.add(humveeStowage);

  const humveeAntenna = createWhipAntenna(
    2.15,
    0.014,
    trackGeo,
    chassisSteelMat,
    whipDarkMat,
    0.6
  );
  humveeAntenna.group.position.set(-0.92, 1.18, 2.06);
  humveeExteriorAddons.add(humveeAntenna.group);

  const jeepBrakeGeo = trackGeo(new THREE.BoxGeometry(0.22, 0.11, 0.06));
  for (const bx of [-0.76, 0.76]) {
    const bLamp = new THREE.Mesh(jeepBrakeGeo, brakeLightMat);
    bLamp.position.set(bx, 0.92, 2.34);
    humveeExteriorAddons.add(bLamp);
  }

  const syncHumveeCamVisibility = (firstPerson: boolean) => {
    isFirstPersonDriverCam = firstPerson;
    interiorCockpitGroup.visible = firstPerson;
    // Keep extra procedural stowage/jerrycan/antenna/brake boxes hidden on the real GLB to prevent floating parts
    humveeExteriorAddons.visible = !firstPerson && !humveeGlb;
    turretRing.visible = !firstPerson;
    mgYawPivot.visible = !firstPerson;
    if (humveeGlb) {
      humveeGlb.bodyGroup.visible = !firstPerson;
      humveeGlb.suspensionGroup.visible = !firstPerson;
    }
  };

  const attachHumveeGlb = (parts: HumveeGlbParts | null) => {
    if (!parts || glbDisposed || humveeGlb) {
      parts?.dispose();
      return;
    }
    humveeGlb = parts;
    chassisAlignGroup.add(parts.suspensionGroup);
    bodyTiltGroup.add(parts.bodyGroup);
    // turretRing height is 0.12m (half 0.06m): sink bottom 0.02m into roof panel so zero gap appears
    turretRing.position.set(0, parts.roofMountY + 0.04, -0.02);
    mgYawPivot.position.set(0, parts.roofMountY + 0.1, -0.02);
    syncHumveeCamVisibility(isFirstPersonDriverCam);
    idleSettled = false;
  };

  attachHumveeGlb(cloneHumveeGlbParts());
  if (!humveeGlb) {
    void whenHumveeGlbReady().then((ready) => {
      if (ready && !glbDisposed && !humveeGlb) {
        attachHumveeGlb(cloneHumveeGlbParts());
      }
    });
  }

  // =========================================================================
  // 5. VEHICLE STATE, DRIVING PHYSICS & COLLISIONS
  // =========================================================================
  const position = new THREE.Vector3(
    config.homeX,
    driveableHeightAt(config.homeX, config.homeZ) + 0.025,
    config.homeZ
  );
  let yaw = config.homeYaw;
  let speed = 0;
  let currentSteer = 0;
  let steerAngle = 0;
  let wheelSpin = 0;
  let distanceTraveled = 0;
  let bounceOffset = 0;
  let slideVx = 0;
  let slideVz = 0;
  let lightsOn = false;
  let isManned = false;
  let mgCooldown = 0;
  let mgFlashTimer = 0;
  let mgRecoilZ = 0;
  let terrainPitchState = 0;
  let terrainRollState = 0;
  let pitchTilt = 0;
  let rollTilt = 0;

  const colliderBox: SolidBox3D = {
    center: new THREE.Vector3(position.x, position.y + 0.95, position.z),
    invQuat: new THREE.Quaternion(),
    halfExtents: new THREE.Vector3(1.08, 0.95, 2.32),
    radiusSq: 7.5,
    isMetal: true,
  };

  const syncTransform = () => {
    root.position.copy(position);
    _euler.set(0, yaw, 0, 'YXZ');
    root.quaternion.setFromEuler(_euler);
    chassisAlignGroup.rotation.set(terrainPitchState, 0, terrainRollState);
    bodyTiltGroup.rotation.set(pitchTilt, 0, rollTilt);
    bodyTiltGroup.position.y = bounceOffset;

    colliderBox.center.set(position.x, position.y + 0.9, position.z);
    colliderBox.invQuat.copy(root.quaternion).invert();
  };
  syncTransform();

  const setLights = (on: boolean) => {
    lightsOn = on;
    headlightLensMat.emissiveIntensity = on ? 2.4 : 0.12;
  };

  const getHeadlightAnchors = (
    leftPos: THREE.Vector3,
    rightPos: THREE.Vector3,
    leftTarget: THREE.Vector3,
    rightTarget: THREE.Vector3
  ) => {
    root.updateMatrixWorld(true);
    hlPosMarkers[0].getWorldPosition(leftPos);
    hlPosMarkers[1].getWorldPosition(rightPos);
    hlTargetMarkers[0].getWorldPosition(leftTarget);
    hlTargetMarkers[1].getWorldPosition(rightTarget);
  };

  const wheelOffsets: Array<[number, number, number]> = [
    [-0.96, 0.02, -1.65],
    [0.96, 0.02, -1.65],
    [-0.96, 0.02, 1.65],
    [0.96, 0.02, 1.65],
  ];

  const getWheelWorldPoints = (out: THREE.Vector3[]) => {
    root.updateMatrixWorld(true);
    for (let i = 0; i < 4; i++) {
      const [wx, wy, wz] = wheelOffsets[i];
      out[i].set(wx, wy, wz).applyMatrix4(chassisAlignGroup.matrixWorld);
    }
  };

  const consumeMgRound = () => {
    if (mgCooldown > 0) return null;
    mgCooldown = 0.092; // ~650 RPM mounted .50 cal M2 RWS
    mgFlashTimer = 0.042;
    mgRecoilZ = 0.045;
    mgFlash.visible = true;
    mgFlash.scale.setScalar(0.95 + Math.random() * 0.45);
    root.updateMatrixWorld(true);
    mgMuzzle.getWorldPosition(_tmpOrigin);
    mgMuzzle.getWorldQuaternion(_tmpQuat);
    _tmpDir.set(0, 0, -1).applyQuaternion(_tmpQuat);
    return { origin: _tmpOrigin.clone(), dir: _tmpDir.clone() };
  };

  const stopImmediately = () => {
    speed = 0;
    currentSteer = 0;
    steerAngle = 0;
    slideVx = 0;
    slideVz = 0;
    bounceOffset = 0;
    isManned = false;
    chaseDriverGroup.visible = false;
    driverInteriorHandsGroup.visible = false;
    syncHumveeCamVisibility(false);
  };

  const setPose = (x: number, z: number, yawVal: number) => {
    position.set(x, driveableHeightAt(x, z) + 0.025, z);
    yaw = yawVal;
    speed = 0;
    currentSteer = 0;
    steerAngle = 0;
    slideVx = 0;
    slideVz = 0;
    bounceOffset = 0;
    terrainPitchState = 0;
    terrainRollState = 0;
    pitchTilt = 0;
    rollTilt = 0;
    idleSettled = false;
    syncTransform();
  };

  const resetToHome = () => {
    position.set(
      config.homeX,
      driveableHeightAt(config.homeX, config.homeZ) + 0.025,
      config.homeZ
    );
    yaw = config.homeYaw;
    speed = 0;
    currentSteer = 0;
    steerAngle = 0;
    distanceTraveled = 0;
    bounceOffset = 0;
    slideVx = 0;
    slideVz = 0;
    terrainPitchState = 0;
    terrainRollState = 0;
    pitchTilt = 0;
    rollTilt = 0;
    mgYawPivot.rotation.y = 0;
    mgPitchPivot.rotation.x = 0;
    setLights(false);
    brakeLightMat.emissiveIntensity = 0.14;
    dustSystem.reset();
    isManned = false;
    chaseDriverGroup.visible = false;
    driverInteriorHandsGroup.visible = false;
    idleSettled = false;
    syncTransform();
  };

  const update = (input: ReconJeepUpdateInput) => {
    if (!root.visible) return;
    const dt = Math.min(input.delta, 0.05);
    isManned = input.isPlayerControlled;
    if (input.isPlayerControlled) {
      idleSettled = false;
    } else if (idleSettled && mgCooldown === 0 && mgFlashTimer <= 0) {
      return;
    }

    if (mgCooldown > 0) mgCooldown = Math.max(0, mgCooldown - dt);
    if (mgFlashTimer > 0) {
      mgFlashTimer -= dt;
      if (mgFlashTimer <= 0) mgFlash.visible = false;
    }
    mgRecoilZ = THREE.MathUtils.damp(mgRecoilZ, 0, 26, dt);
    mgBodyPivot.position.z = mgRecoilZ;

    // Visibility of First-Person Cockpit + Transparent Windshield vs 3rd-Person Humvee GLB shell
    const fpDriver = input.isPlayerControlled && input.cameraMode === 'driver';
    syncHumveeCamVisibility(fpDriver);
    if (input.isPlayerControlled) {
      driverInteriorHandsGroup.visible = fpDriver;
      chaseDriverGroup.visible = !fpDriver;
    } else {
      driverInteriorHandsGroup.visible = false;
      chaseDriverGroup.visible = false;
    }

    // Mounted MG Aim
    mgYawPivot.rotation.y = THREE.MathUtils.damp(
      mgYawPivot.rotation.y,
      input.isPlayerControlled ? input.mgAimYawOffset : 0,
      14,
      dt
    );
    mgPitchPivot.rotation.x = THREE.MathUtils.damp(
      mgPitchPivot.rotation.x,
      input.isPlayerControlled ? input.mgAimPitch : 0,
      14,
      dt
    );

    // Longitudinal acceleration, braking -> reverse, and 60Hz-normalized friction
    const dmgScale = THREE.MathUtils.clamp(input.damageSpeedScale ?? 1, 0.35, 1);
    const prevSpeed = speed;
    if (input.isPlayerControlled) {
      speed = stepVehicleLongitudinal(
        speed,
        input.throttleInput,
        input.brakeInput,
        dt,
        HUMVEE_PHYSICS_SPEC,
        dmgScale
      );
    } else {
      speed = stepVehicleLongitudinal(speed, 0, 0, dt, HUMVEE_PHYSICS_SPEC, dmgScale);
      if (Math.abs(speed) < 0.02) speed = 0;
    }

    // Progressive heavy steering & cockpit linkages
    const targetSteerIn = input.isPlayerControlled ? input.steerInput : 0;
    stepVehicleSteering(
      currentSteer,
      targetSteerIn,
      speed,
      dt,
      HUMVEE_PHYSICS_SPEC,
      _steerRes
    );
    currentSteer = _steerRes.currentSteer;
    steerAngle = _steerRes.frontWheelRotY;
    steeringWheelPivot.rotation.z = _steerRes.steeringWheelRotZ;
    if (humveeGlb) {
      humveeGlb.frontSteerPivots[0].rotation.y = steerAngle;
      humveeGlb.frontSteerPivots[1].rotation.y = steerAngle;
    }

    if (!input.isPlayerControlled && speed === 0) {
      const hCenter = driveableHeightAt(position.x, position.z);
      const targetGroundY = hCenter + 0.025;
      position.y = THREE.MathUtils.damp(position.y, targetGroundY, 16, dt);
      pitchTilt = THREE.MathUtils.damp(pitchTilt, 0, 10, dt);
      rollTilt = THREE.MathUtils.damp(rollTilt, 0, 10, dt);
      bounceOffset = THREE.MathUtils.damp(bounceOffset, 0, 12, dt);
      slideVx = 0;
      slideVz = 0;
      if (
        Math.abs(currentSteer) < 0.002 &&
        Math.abs(mgYawPivot.rotation.y) < 0.002 &&
        Math.abs(mgPitchPivot.rotation.x) < 0.002 &&
        Math.abs(mgRecoilZ) < 0.001 &&
        Math.abs(position.y - targetGroundY) < 0.004 &&
        Math.abs(pitchTilt) < 0.002 &&
        Math.abs(rollTilt) < 0.002 &&
        Math.abs(bounceOffset) < 0.001
      ) {
        currentSteer = 0;
        steerAngle = 0;
        mgYawPivot.rotation.y = 0;
        mgPitchPivot.rotation.x = 0;
        mgRecoilZ = 0;
        position.y = targetGroundY;
        pitchTilt = 0;
        rollTilt = 0;
        bounceOffset = 0;
        idleSettled = true;
      }
      syncTransform();
      return;
    }

    // Smooth heavy yaw integration
    yaw += _steerRes.angularVelocity * dt;

    // Integrate planar velocity & resolve elastic wall-sliding collisions (Restitution = 0.25)
    const fwdX = -Math.sin(yaw);
    const fwdZ = -Math.cos(yaw);
    const slideDecay = Math.exp(-7.5 * dt);
    slideVx *= slideDecay;
    slideVz *= slideDecay;
    if (Math.abs(slideVx) < 0.005) slideVx = 0;
    if (Math.abs(slideVz) < 0.005) slideVz = 0;

    let vx = fwdX * speed + slideVx;
    let vz = fwdZ * speed + slideVz;
    let nextX = position.x + vx * dt;
    let nextZ = position.z + vz * dt;
    let hadCollision = false;

    const applyWallSlide = (rx: number, rz: number) => {
      const pushX = rx - nextX;
      const pushZ = rz - nextZ;
      if (pushX === 0 && pushZ === 0) return;
      resolveElasticWallSlide(
        vx,
        vz,
        pushX,
        pushZ,
        HUMVEE_PHYSICS_SPEC.wallRestitution,
        _slideRes
      );
      if (_slideRes.collidedIntoWall) {
        vx = _slideRes.vx;
        vz = _slideRes.vz;
        hadCollision = true;
      }
      nextX = rx;
      nextZ = rz;
    };

    const jeepRadius = 1.25;
    const nearbySegments = input.spatialGrid
      ? input.spatialGrid.querySegments(nextX, nextZ, SPATIAL_QUERY_RADIUS_M)
      : input.worldSegments;
    const nearbyBoxes = input.spatialGrid
      ? input.spatialGrid.queryBoxes2D(nextX, nextZ, SPATIAL_QUERY_RADIUS_M)
      : input.worldBoxes;
    const nearbyCircles = input.spatialGrid
      ? input.spatialGrid.queryCircles2D(nextX, nextZ, SPATIAL_QUERY_RADIUS_M)
      : input.worldCircles;

    for (let i = 0; i < nearbySegments.length; i++) {
      const seg = nearbySegments[i];
      const midX = (seg.ax + seg.bx) * 0.5;
      const midZ = (seg.az + seg.bz) * 0.5;
      const halfSpan = Math.hypot(seg.bx - seg.ax, seg.bz - seg.az) * 0.5 + 40;
      if (Math.abs(nextX - midX) > halfSpan || Math.abs(nextZ - midZ) > halfSpan) {
        continue;
      }
      const [rx, rz] = resolveSegment(nextX, nextZ, jeepRadius, seg);
      if (rx !== nextX || rz !== nextZ) {
        applyWallSlide(rx, rz);
      }
    }
    for (let i = 0; i < nearbyBoxes.length; i++) {
      const wb = nearbyBoxes[i];
      if (wb.minY !== undefined && wb.minY > 2.2) continue;
      const range = 40 + wb.halfW + wb.halfD;
      if (Math.abs(nextX - wb.cx) > range || Math.abs(nextZ - wb.cz) > range) {
        continue;
      }
      const [rx, rz] = resolveBox2D(nextX, nextZ, jeepRadius, wb);
      if (rx !== nextX || rz !== nextZ) {
        applyWallSlide(rx, rz);
      }
    }
    for (let i = 0; i < nearbyCircles.length; i++) {
      const wc = nearbyCircles[i];
      const range = 40 + wc.radius;
      if (Math.abs(nextX - wc.cx) > range || Math.abs(nextZ - wc.cz) > range) {
        continue;
      }
      const [rx, rz] = resolveCircle2D(nextX, nextZ, jeepRadius, wc);
      if (rx !== nextX || rz !== nextZ) {
        applyWallSlide(rx, rz);
      }
    }
    for (let i = 0; i < input.aircrafts.length; i++) {
      const a = input.aircrafts[i];
      if (!a.root.visible) continue;
      if (a.position.y - driveableHeightAt(a.position.x, a.position.z) > 3.5) continue;
      const [rx, rz] = resolveBox2D(nextX, nextZ, jeepRadius, {
        cx: a.position.x,
        cz: a.position.z,
        halfW: 1.5,
        halfD: 4.5,
        rotY: a.yaw,
      });
      if (rx !== nextX || rz !== nextZ) {
        applyWallSlide(rx, rz);
      }
    }
    for (let i = 0; i < input.otherJeeps.length; i++) {
      const oj = input.otherJeeps[i];
      if (oj.id === config.id || !oj.root.visible) continue;
      const [rx, rz] = resolveCircle2D(nextX, nextZ, jeepRadius, {
        cx: oj.position.x,
        cz: oj.position.z,
        radius: oj.collisionRadius,
      });
      if (rx !== nextX || rz !== nextZ) {
        applyWallSlide(rx, rz);
      }
    }

    if (hadCollision) {
      speed = THREE.MathUtils.clamp(
        vx * fwdX + vz * fwdZ,
        HUMVEE_PHYSICS_SPEC.maxReverseSpeed,
        HUMVEE_PHYSICS_SPEC.maxForwardSpeed
      );
      slideVx = vx - fwdX * speed;
      slideVz = vz - fwdZ * speed;
    }

    nextX = THREE.MathUtils.clamp(nextX, -WORLD_BOUNDARY, WORLD_BOUNDARY);
    nextZ = THREE.MathUtils.clamp(nextZ, -WORLD_BOUNDARY, WORLD_BOUNDARY);
    distanceTraveled += Math.hypot(nextX - position.x, nextZ - position.z);
    position.x = nextX;
    position.z = nextZ;

    // 4-wheel + center terrain & parabolic bridge slope sampling
    const sinY = Math.sin(yaw);
    const cosY = Math.cos(yaw);
    const hFL = driveableHeightAt(nextX - cosY * 0.72 - sinY * 1.16, nextZ + sinY * 0.72 - cosY * 1.16);
    const hFR = driveableHeightAt(nextX + cosY * 0.72 - sinY * 1.16, nextZ - sinY * 0.72 - cosY * 1.16);
    const hRL = driveableHeightAt(nextX - cosY * 0.72 + sinY * 1.08, nextZ + sinY * 0.72 + cosY * 1.08);
    const hRR = driveableHeightAt(nextX + cosY * 0.72 + sinY * 1.08, nextZ - sinY * 0.72 + cosY * 1.08);
    const hCenter = driveableHeightAt(nextX, nextZ);

    const hFront = (hFL + hFR) * 0.5;
    const hRear = (hRL + hRR) * 0.5;
    const hLeft = (hFL + hRL) * 0.5;
    const hRight = (hFR + hRR) * 0.5;

    const avg4 = (hFL + hFR + hRL + hRR) * 0.25;
    const targetGroundY = Math.max(avg4, hCenter) + 0.025;
    position.y = THREE.MathUtils.damp(position.y, targetGroundY, 16, dt);

    const terrainPitch = Math.atan2(hFront - hRear, 2.24);
    const terrainRoll = Math.atan2(hLeft - hRight, 1.44);
    const isOffRoad = !isOnAsphaltSurface(nextX, nextZ);
    const targetBounce = computeOffRoadBounce(
      distanceTraveled,
      isOffRoad,
      speed,
      HUMVEE_PHYSICS_SPEC
    );
    bounceOffset = THREE.MathUtils.damp(bounceOffset, targetBounce, 14, dt);

    computeVehiclePitchAndRoll(
      prevSpeed,
      speed,
      dt,
      currentSteer,
      HUMVEE_PHYSICS_SPEC,
      _tiltRes
    );
    const targetVisualPitch = -_tiltRes.targetPitch + targetBounce * 0.4;

    terrainPitchState = THREE.MathUtils.damp(terrainPitchState, terrainPitch, 12, dt);
    terrainRollState = THREE.MathUtils.damp(terrainRollState, terrainRoll, 12, dt);
    pitchTilt = THREE.MathUtils.damp(pitchTilt, targetVisualPitch, 10, dt);
    rollTilt = THREE.MathUtils.damp(rollTilt, _tiltRes.targetRoll, 10, dt);

    // Wheel rolling rotation (GLB wheelRadius or 0.41m fallback)
    const wheelR = humveeGlb ? humveeGlb.wheelRadius : 0.41;
    wheelSpin -= (speed * dt) / wheelR;
    if (humveeGlb) {
      for (let w = 0; w < 4; w++) {
        humveeGlb.wheelSpinGroups[w].rotation.x = wheelSpin;
      }
    }

    // Live dashboard speedometer needle & gear shifter vibration
    const speedKmh = Math.abs(speed) * 3.6;
    const speedRatio = THREE.MathUtils.clamp(speedKmh / 100, 0, 1);
    speedoNeedlePivot.rotation.z = THREE.MathUtils.lerp(2.2, -2.2, speedRatio);
    mainShifterPivot.rotation.x = speed < -0.3 ? -0.22 : 0.08 + speedRatio * 0.14;
    if (Math.abs(speed) > 0.5) {
      mainShifterPivot.rotation.z = Math.sin(input.elapsed * 32) * 0.012;
    }

    // Windshield wiper gentle vibration when driving
    const wiperJitter = Math.abs(speed) > 2 ? Math.sin(input.elapsed * 16) * 0.008 : 0;
    wiperPivots[0].rotation.z = wiperJitter;
    wiperPivots[1].rotation.z = -wiperJitter;

    // Live brake light glow, flexible whip radio antenna & wheel dust/exhaust plumes
    const braking =
      (input.isPlayerControlled && input.brakeInput > 0.1) || speed < -0.5;
    brakeLightMat.emissiveIntensity = braking ? 2.6 : lightsOn ? 0.55 : 0.14;
    const accel = dt > 1e-4 ? (speed - prevSpeed) / dt : 0;
    humveeAntenna.update(dt, input.elapsed, accel, currentSteer, speed);
    dustSystem.update(
      dt,
      position,
      yaw,
      speed,
      input.isPlayerControlled ? input.throttleInput : 0,
      isManned,
      isOffRoad
    );

    syncTransform();
  };

  const dispose = () => {
    glbDisposed = true;
    humveeGlb?.dispose();
    humveeGlb = null;
    dustSystem.dispose();
    geometries.forEach((g) => g.dispose());
    materials.forEach((m) => m.dispose());
    textures.forEach((t) => t.dispose());
    if (sharedRes) {
      sharedRes.refCount--;
      if (sharedRes.refCount <= 0) {
        sharedRes.materials.forEach((m) => m.dispose());
        sharedRes.textures.forEach((t) => t.dispose());
        if (texSet) jeepResourceCache.delete(texSet);
      }
    }
  };

  const applyRemoteState = (state: {
    x: number;
    y: number;
    z: number;
    yaw: number;
    speed: number;
    steerAngle: number;
    turretYaw?: number;
    gunPitch?: number;
    lightsOn: boolean;
    manned: boolean;
    delta: number;
  }) => {
    idleSettled = false;
    const dt = Math.min(state.delta, 0.05);
    const alpha = 1 - Math.exp(-14 * dt);
    position.x = THREE.MathUtils.lerp(position.x, state.x, alpha);
    const minSafeY = driveableHeightAt(position.x, position.z) + 0.025;
    position.y = Math.max(minSafeY, THREE.MathUtils.lerp(position.y, state.y, alpha));
    position.z = THREE.MathUtils.lerp(position.z, state.z, alpha);
    const diff = Math.atan2(Math.sin(state.yaw - yaw), Math.cos(state.yaw - yaw));
    yaw += diff * alpha;
    speed = state.speed;
    steerAngle = THREE.MathUtils.damp(steerAngle, state.steerAngle, 12, dt);
    currentSteer = -steerAngle / HUMVEE_PHYSICS_SPEC.frontWheelMaxRad;
    if (lightsOn !== state.lightsOn) setLights(state.lightsOn);
    isManned = state.manned;
    driverInteriorHandsGroup.visible = false;
    chaseDriverGroup.visible = state.manned;
    if (typeof state.turretYaw === 'number' && Number.isFinite(state.turretYaw)) {
      const tDiff = Math.atan2(
        Math.sin(state.turretYaw - mgYawPivot.rotation.y),
        Math.cos(state.turretYaw - mgYawPivot.rotation.y)
      );
      mgYawPivot.rotation.y += tDiff * alpha;
    }
    if (typeof state.gunPitch === 'number' && Number.isFinite(state.gunPitch)) {
      mgPitchPivot.rotation.x = THREE.MathUtils.damp(
        mgPitchPivot.rotation.x,
        THREE.MathUtils.clamp(state.gunPitch, -0.35, 0.65),
        12,
        dt
      );
    }
    steeringWheelPivot.rotation.z =
      (steerAngle / HUMVEE_PHYSICS_SPEC.frontWheelMaxRad) *
      HUMVEE_PHYSICS_SPEC.steeringWheelMaxRad;
    syncHumveeCamVisibility(false);
    const wheelR = humveeGlb ? humveeGlb.wheelRadius : 0.41;
    wheelSpin -= (speed * dt) / wheelR;
    if (humveeGlb) {
      for (let w = 0; w < 4; w++) {
        humveeGlb.wheelSpinGroups[w].rotation.x = wheelSpin;
      }
      humveeGlb.frontSteerPivots[0].rotation.y = steerAngle;
      humveeGlb.frontSteerPivots[1].rotation.y = steerAngle;
    }
    syncTransform();
  };

  const setDestroyedState = (destroyed: boolean) => {
    root.visible = !destroyed;
    if (destroyed) {
      isManned = false;
      syncHumveeCamVisibility(false);
      speed = 0;
      dustSystem.reset();
      chaseDriverGroup.visible = false;
      driverInteriorHandsGroup.visible = false;
      colliderBox.center.set(position.x, -500, position.z);
    } else {
      idleSettled = false;
      syncTransform();
    }
  };

  return {
    id: config.id,
    kind: 'jeep',
    displayName: 'مدرعة Humvee التكتيكية',
    weaponType: 'mg',
    collisionRadius: 1.44,
    halfW: 1.08,
    halfD: 2.285,
    exitOffset: 2.0,
    chaseDist: 7.8,
    chaseHeight: 3.6,
    root,
    driverCamMount,
    mgMuzzle,
    position,
    get yaw() {
      return yaw;
    },
    get speed() {
      return speed;
    },
    get steerAngle() {
      return steerAngle;
    },
    get turretYaw() {
      return mgYawPivot.rotation.y;
    },
    get gunPitch() {
      return mgPitchPivot.rotation.x;
    },
    get lightsOn() {
      return lightsOn;
    },
    get isManned() {
      return isManned;
    },
    homeX: config.homeX,
    homeZ: config.homeZ,
    homeYaw: config.homeYaw,
    colliderBox,
    getWheelWorldPoints,
    getHeadlightAnchors,
    setLights,
    isGlbReady: () => Boolean(humveeGlb),
    consumeMgRound,
    update,
    applyRemoteState,
    setDestroyedState,
    stopImmediately,
    setPose,
    resetToHome,
    dispose,
  };
}
