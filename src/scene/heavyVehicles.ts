import * as THREE from 'three';
import { BoxCollider2D, CircleCollider2D, SolidBox3D } from './campAssets';
import { CollisionSegment } from './campFence';
import { P40AircraftInstance } from './p40Aircraft';
import {
  GroundVehicleInstance,
  GroundVehicleUpdateInput,
} from './reconJeep';
import { WORLD_BOUNDARY, driveableHeightAt, isOnAsphaltSurface } from './terrain';
import { SPATIAL_QUERY_RADIUS_M } from './spatialGrid';
import { ProceduralTextureSet } from './textures';
import { buildDeltaWingDroneMesh } from './droneLauncher';
import {
  computeOffRoadBounce,
  computeVehiclePitchAndRoll,
  getVehiclePhysicsSpec,
  resolveElasticWallSlide,
  stepVehicleLongitudinal,
  stepVehicleSteering,
} from './vehiclePhysics';
import {
  AbramsGlbParts,
  DESERT_VEHICLE_COLORS,
  cloneAbramsGlbParts,
  whenAbramsGlbReady,
} from './vehicleGlbCache';
import {
  WhipAntennaHandle,
  createAbramsFcsTexture,
  createStowagePack,
  createVehicleDustAndExhaustSystem,
  createWhipAntenna,
} from './vehicleSquadDetails';

export type HeavyVehicleKind = 'tank' | 'tanker' | 'cargo' | 'drone_truck';

export interface HeavyVehicleConfig {
  id: number;
  kind: HeavyVehicleKind;
  homeX: number;
  homeZ: number;
  homeYaw: number;
  textures?: ProceduralTextureSet;
}

const _tmpOrigin = new THREE.Vector3();
const _tmpDir = new THREE.Vector3();
const _tmpQuat = new THREE.Quaternion();
const _upAxis = new THREE.Vector3(0, 1, 0);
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

function createGaugeFaceTexture(
  label: string,
  maxNum: number,
  stepNum: number,
  redZoneRatio = 0.85
): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const cx = size / 2;
  const cy = size / 2;

  ctx.fillStyle = '#171b16';
  ctx.beginPath();
  ctx.arc(cx, cy, 122, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#6c7361';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(cx, cy, 118, 0, Math.PI * 2);
  ctx.stroke();

  const startA = Math.PI * 0.78;
  const endA = Math.PI * 2.22;
  const totalTicks = 24;
  for (let i = 0; i <= totalTicks; i++) {
    const t = i / totalTicks;
    const a = startA + t * (endA - startA);
    const isMajor = i % 4 === 0;
    const r0 = isMajor ? 82 : 95;
    const r1 = 108;
    ctx.strokeStyle = t >= redZoneRatio ? '#e57c4b' : '#ebe3c7';
    ctx.lineWidth = isMajor ? 4 : 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
    ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
    ctx.stroke();
  }

  ctx.fillStyle = '#efe8cf';
  ctx.font = 'bold 21px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const steps = Math.round(maxNum / stepNum);
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const a = startA + t * (endA - startA);
    ctx.fillText(String(i * stepNum), cx + Math.cos(a) * 62, cy + Math.sin(a) * 62);
  }

  ctx.fillStyle = '#c8c3a5';
  ctx.font = 'bold 17px monospace';
  ctx.fillText(label, cx, cy + 46);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  return tex;
}

function createHeavyDashTexture(isTank: boolean): THREE.CanvasTexture {
  const w = 1024;
  const h = 320;
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.scale(512 / w, 256 / h);

  ctx.fillStyle = isTank ? '#343a33' : '#4a5338';
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = 'rgba(0,0,0,0.14)';
  for (let i = 0; i < 60; i++) {
    ctx.fillRect((i * 89) % w, (i * 53) % h, 18 + (i % 24), 4);
  }

  ctx.fillStyle = '#252922';
  ctx.strokeStyle = '#6f775d';
  ctx.lineWidth = 3;
  ctx.fillRect(48, 36, 420, 232);
  ctx.strokeRect(48, 36, 420, 232);

  // Modern Digital Spec / Telemetry Plates
  const plates: Array<[number, number, number, number, string, string]> = isTank
    ? [
        [520, 48, 220, 96, 'M1A2 SEP V3', '120MM SMOOTHBORE'],
        [765, 48, 200, 96, 'AGT-1500 TURBINE', 'FLIR · SMOKE · 6X6'],
      ]
    : [
        [520, 48, 220, 96, 'FMTV / HIMARS', '6X6 ARMORED CAB'],
        [765, 48, 200, 96, 'ALLISON 6WD', 'HI / LO / LOCK'],
      ];

  for (const [px, py, pw, ph, title, sub] of plates) {
    ctx.fillStyle = '#1b1d19';
    ctx.fillRect(px, py, pw, ph);
    ctx.strokeStyle = '#b49f71';
    ctx.lineWidth = 3;
    ctx.strokeRect(px, py, pw, ph);
    ctx.fillStyle = '#ebe1c2';
    ctx.font = 'bold 17px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(title, px + pw * 0.5, py + 34);
    ctx.font = '13px monospace';
    ctx.fillStyle = '#cfbea0';
    ctx.fillText(sub, px + pw * 0.5, py + 66);
  }

  ctx.fillStyle = '#eee8d5';
  ctx.font = 'bold 15px monospace';
  ctx.textAlign = 'center';
  const labels: Array<[number, number, string]> = [
    [110, 248, 'POWER'],
    [225, 248, 'LIGHTS'],
    [340, 248, 'THERMAL'],
    [435, 248, 'SMOKE'],
  ];
  for (const [lx, ly, txt] of labels) {
    ctx.fillText(txt, lx, ly);
  }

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
  const t = THREE.MathUtils.clamp(
    ((px - seg.ax) * abx + (pz - seg.az) * abz) / lenSq,
    0,
    1
  );
  const cx = seg.ax + abx * t;
  const cz = seg.az + abz * t;
  const dx = px - cx;
  const dz = pz - cz;
  const minDist = radius + seg.thickness * 0.5;
  const dSq = dx * dx + dz * dz;
  if (dSq < minDist * minDist) {
    const d = Math.sqrt(dSq);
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
  const cx = THREE.MathUtils.clamp(lx, -box.halfW, box.halfW);
  const cz = THREE.MathUtils.clamp(lz, -box.halfD, box.halfD);
  const diffX = lx - cx;
  const diffZ = lz - cz;
  const dSq = diffX * diffX + diffZ * diffZ;
  if (dSq >= radius * radius) return [px, pz];
  let pushLx = 0;
  let pushLz = 0;
  if (dSq > 1e-6) {
    const d = Math.sqrt(dSq);
    const push = radius - d;
    pushLx = (diffX / d) * push;
    pushLz = (diffZ / d) * push;
  } else {
    const penX = box.halfW - Math.abs(lx);
    const penZ = box.halfD - Math.abs(lz);
    if (penX < penZ) {
      pushLx = (lx >= 0 ? 1 : -1) * (penX + radius);
    } else {
      pushLz = (lz >= 0 ? 1 : -1) * (penZ + radius);
    }
  }
  return [
    px + (pushLx * cos + pushLz * sin),
    pz + (-pushLx * sin + pushLz * cos),
  ];
}

function resolveCircle2D(
  px: number,
  pz: number,
  radius: number,
  c: CircleCollider2D
): [number, number] {
  const dx = px - c.cx;
  const dz = pz - c.cz;
  const minDist = radius + c.radius;
  const dSq = dx * dx + dz * dz;
  if (dSq >= minDist * minDist) return [px, pz];
  const d = Math.sqrt(dSq);
  if (d > 1e-5) {
    const push = minDist - d;
    return [px + (dx / d) * push, pz + (dz / d) * push];
  }
  return [px, pz + minDist];
}

interface SharedHeavyResources {
  refCount: number;
  materials: THREE.Material[];
  textures: THREE.Texture[];
  oliveMat: THREE.MeshLambertMaterial;
  darkOliveMat: THREE.MeshLambertMaterial;
  gunmetalMat: THREE.MeshLambertMaterial;
  tireMat: THREE.MeshLambertMaterial;
  khakiCanvasMat: THREE.MeshLambertMaterial;
  glassMat: THREE.MeshBasicMaterial;
  skinMat: THREE.MeshLambertMaterial;
  leatherGloveMat: THREE.MeshLambertMaterial;
  cuffStrapMat: THREE.MeshLambertMaterial;
  sleeveMat: THREE.MeshLambertMaterial;
  helmetMat: THREE.MeshLambertMaterial;
  tempMat: THREE.MeshLambertMaterial;
  needleMat: THREE.MeshLambertMaterial;
  chromeMat: THREE.MeshLambertMaterial;
  tankDashMat: THREE.MeshLambertMaterial;
  truckDashMat: THREE.MeshLambertMaterial;
  tankSpeedoMat: THREE.MeshLambertMaterial;
  truckSpeedoMat: THREE.MeshLambertMaterial;
}

const heavyResourceCache = new WeakMap<ProceduralTextureSet, SharedHeavyResources>();

export function createHeavyVehicle(
  config: HeavyVehicleConfig
): GroundVehicleInstance {
  const isTank = config.kind === 'tank';
  const isTanker = config.kind === 'tanker';
  const isDroneTruck = config.kind === 'drone_truck';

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

  const createHeavySharedResources = (
    ts?: ProceduralTextureSet
  ): SharedHeavyResources => {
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

    const tankDashTex = sTex(createHeavyDashTexture(true));
    const truckDashTex = sTex(createHeavyDashTexture(false));
    const tankSpeedoTex = sTex(createGaugeFaceTexture('KM/H', 50, 10, 0.82));
    const truckSpeedoTex = sTex(createGaugeFaceTexture('MPH', 60, 10, 0.82));
    const tempTex = sTex(createGaugeFaceTexture('TEMP', 120, 40, 0.8));

    return {
      refCount: 0,
      materials: sharedMats,
      textures: sharedTexs,
      oliveMat: sMat(
        new THREE.MeshLambertMaterial({
          color: 0x9e8e72,
          map: ts?.armorAlbedo ?? null,
          bumpMap: ts?.armorBump ?? null,
          bumpScale: 0.02,
        })
      ),
      darkOliveMat: sMat(
        new THREE.MeshLambertMaterial({
          color: 0x7a6d57,
          map: ts?.armorAlbedo ?? null,
          bumpMap: ts?.armorBump ?? null,
          bumpScale: 0.018,
        })
      ),
      gunmetalMat: sMat(
        new THREE.MeshLambertMaterial({
          color: 0x353431,
          bumpMap: ts?.steelBump ?? null,
          bumpScale: 0.012,
        })
      ),
      tireMat: sMat(
        new THREE.MeshLambertMaterial({
          color: 0x2e2d2b,
          map: ts?.rubberAlbedo ?? null,
          bumpMap: ts?.rubberBump ?? null,
          bumpScale: 0.024,
        })
      ),
      khakiCanvasMat: sMat(
        new THREE.MeshLambertMaterial({
          color: 0x7a6d57,
          map: ts?.tentCanvasAlbedo ?? null,
          bumpMap: ts?.tentCanvasBump ?? null,
          bumpScale: 0.018,
        })
      ),
      glassMat: sMat(
        new THREE.MeshBasicMaterial({
          color: 0xa6d0f0,
          transparent: true,
          opacity: 0.12,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      ),
      skinMat: sMat(
        new THREE.MeshLambertMaterial({
          color: 0xd9a786,
        })
      ),
      leatherGloveMat: sMat(
        new THREE.MeshLambertMaterial({
          color: ts ? 0xd0bca8 : 0x6f472d,
          map: ts?.leatherAlbedo ?? null,
          bumpMap: ts?.leatherBump ?? null,
          bumpScale: 0.016,
        })
      ),
      cuffStrapMat: sMat(
        new THREE.MeshLambertMaterial({
          color: 0x6d472e,
          map: ts?.leatherAlbedo ?? null,
          bumpMap: ts?.leatherBump ?? null,
          bumpScale: 0.014,
        })
      ),
      sleeveMat: sMat(
        new THREE.MeshLambertMaterial({
          color: 0x454f59,
          map: ts?.tentCanvasAlbedo ?? null,
          bumpMap: ts?.tentCanvasBump ?? null,
          bumpScale: 0.014,
        })
      ),
      helmetMat: sMat(
        new THREE.MeshLambertMaterial({
          color: 0x363f48,
          map: ts?.armorAlbedo ?? null,
          bumpMap: ts?.armorBump ?? null,
          bumpScale: 0.014,
        })
      ),
      tankDashMat: sMat(
        new THREE.MeshLambertMaterial({
          map: tankDashTex,
          bumpMap: ts?.armorBump ?? null,
          bumpScale: 0.01,
        })
      ),
      truckDashMat: sMat(
        new THREE.MeshLambertMaterial({
          map: truckDashTex,
          bumpMap: ts?.armorBump ?? null,
          bumpScale: 0.01,
        })
      ),
      tankSpeedoMat: sMat(
        new THREE.MeshLambertMaterial({
          map: tankSpeedoTex,
          emissiveMap: tankSpeedoTex,
          emissive: new THREE.Color(0x6ee7a0),
          emissiveIntensity: 0.48,
        })
      ),
      truckSpeedoMat: sMat(
        new THREE.MeshLambertMaterial({
          map: truckSpeedoTex,
          emissiveMap: truckSpeedoTex,
          emissive: new THREE.Color(0x6ee7a0),
          emissiveIntensity: 0.48,
        })
      ),
      tempMat: sMat(
        new THREE.MeshLambertMaterial({
          map: tempTex,
          emissiveMap: tempTex,
          emissive: new THREE.Color(0x6ee7a0),
          emissiveIntensity: 0.44,
        })
      ),
      needleMat: sMat(
        new THREE.MeshLambertMaterial({
          color: 0xff6238,
          emissive: 0xff5a30,
          emissiveIntensity: 0.58,
        })
      ),
      chromeMat: sMat(
        new THREE.MeshLambertMaterial({
          color: 0xadb3b6,
          bumpMap: ts?.steelBump ?? null,
          bumpScale: 0.008,
        })
      ),
    };
  };

  let sharedRes: SharedHeavyResources | undefined;
  if (texSet) {
    sharedRes = heavyResourceCache.get(texSet);
    if (!sharedRes) {
      sharedRes = createHeavySharedResources(texSet);
      heavyResourceCache.set(texSet, sharedRes);
    }
    sharedRes.refCount++;
  } else {
    sharedRes = createHeavySharedResources(undefined);
    sharedRes.refCount = 1;
  }

  const {
    oliveMat,
    darkOliveMat,
    gunmetalMat,
    tireMat,
    khakiCanvasMat,
    glassMat,
    skinMat,
    leatherGloveMat,
    cuffStrapMat,
    sleeveMat,
    helmetMat,
    tempMat,
    needleMat,
    chromeMat,
  } = sharedRes;
  const dashMat = isTank ? sharedRes.tankDashMat : sharedRes.truckDashMat;
  const speedoMat = isTank ? sharedRes.tankSpeedoMat : sharedRes.truckSpeedoMat;

  const headlightLensMat = trackMat(
    new THREE.MeshLambertMaterial({
      color: 0xf7eed4,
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
  const fcsBtnGreenMat = trackMat(
    new THREE.MeshBasicMaterial({ color: 0x4ade80 })
  );
  const fcsBtnAmberMat = trackMat(
    new THREE.MeshBasicMaterial({ color: 0xfbbf24 })
  );
  const fcsScreenTex = createAbramsFcsTexture();
  if (fcsScreenTex) trackTex(fcsScreenTex);
  const fcsScreenMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: fcsScreenTex ?? undefined,
      color: fcsScreenTex ? 0xffffff : 0x16a34a,
    })
  );
  // Dedicated M1 Abrams Desert Hex PBR materials (CARC 686A)
  const tankHullMat = isTank
    ? trackMat(
        new THREE.MeshStandardMaterial({
          color: texSet?.armorAlbedo ? 0xe5dac0 : DESERT_VEHICLE_COLORS.hullTan,
          roughness: 0.9,
          metalness: 0.1,
          map: texSet?.armorAlbedo ?? null,
          bumpMap: texSet?.armorBump ?? null,
          bumpScale: 0.02,
          envMapIntensity: 0.65,
        })
      )
    : oliveMat;
  const tankAccentMat = isTank
    ? trackMat(
        new THREE.MeshStandardMaterial({
          color: texSet?.armorAlbedo ? 0xd9cbb0 : DESERT_VEHICLE_COLORS.hullAccent,
          roughness: 0.9,
          metalness: 0.1,
          map: texSet?.armorAlbedo ?? null,
          bumpMap: texSet?.armorBump ?? null,
          bumpScale: 0.018,
          envMapIntensity: 0.65,
        })
      )
    : darkOliveMat;
  const tankMetalMat = isTank
    ? trackMat(
        new THREE.MeshStandardMaterial({
          color: DESERT_VEHICLE_COLORS.gunmetalSteel,
          roughness: 0.6,
          metalness: 0.7,
          bumpMap: texSet?.steelBump ?? null,
          bumpScale: 0.012,
          envMapIntensity: 0.95,
        })
      )
    : gunmetalMat;
  const whipDarkMat = trackMat(
    isTank
      ? new THREE.MeshStandardMaterial({
          color: DESERT_VEHICLE_COLORS.weaponBlack,
          roughness: 0.6,
          metalness: 0.7,
          envMapIntensity: 0.95,
        })
      : new THREE.MeshLambertMaterial({ color: 0x222520 })
  );
  // Dedicated opaque DoubleSide matte armor materials for airtight Abrams turret interior
  const tankInteriorArmorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: texSet?.armorAlbedo ? 0xd9cbb0 : DESERT_VEHICLE_COLORS.hullAccent,
      roughness: 0.9,
      metalness: 0.1,
      map: texSet?.armorAlbedo ?? null,
      bumpMap: texSet?.armorBump ?? null,
      bumpScale: 0.015,
      side: THREE.DoubleSide,
      envMapIntensity: 0.65,
    })
  );
  const tankInteriorPadMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: DESERT_VEHICLE_COLORS.weaponBlack,
      roughness: 0.6,
      metalness: 0.7,
      side: THREE.DoubleSide,
      envMapIntensity: 0.95,
    })
  );
  const dustSystem = createVehicleDustAndExhaustSystem({
    dustEmitters: isTank
      ? [
          [-1.32, 0.25, 2.35],
          [1.32, 0.25, 2.35],
        ]
      : [
          [-1.08, 0.22, 2.35],
          [1.08, 0.22, 2.35],
        ],
    exhaustEmitters: isTank
      ? [
          [-0.95, 1.05, 3.05],
          [0.95, 1.05, 3.05],
        ]
      : [
          [-0.98, 2.62, -0.44],
          [0.98, 2.62, -0.44],
        ],
    dustSize: isTank ? 1.55 : 1.25,
    maxParticles: isTank ? 44 : 36,
  });
  const antennas: WhipAntennaHandle[] = [];
  const tankInteriorGroup = new THREE.Group();
  tankInteriorGroup.visible = false;
  const tankExteriorTurretAddons = new THREE.Group();

  const root = new THREE.Group();
  const chassisAlignGroup = new THREE.Group();
  const bodyTiltGroup = new THREE.Group();
  root.add(chassisAlignGroup);
  root.add(dustSystem.points);
  chassisAlignGroup.add(bodyTiltGroup);

  const driverCamMount = new THREE.Object3D();
  bodyTiltGroup.add(driverCamMount);
  const gunnerCamMount = new THREE.Object3D();

  const hlPosMarkers: THREE.Object3D[] = [];
  const hlTargetMarkers: THREE.Object3D[] = [];
  const wheelSpinGroups: THREE.Group[] = [];
  const frontSteerPivots: THREE.Group[] = [];
  const wiperPivots: THREE.Group[] = [];
  const driverInteriorHandsGroup = new THREE.Group();
  const chaseDriverGroup = new THREE.Group();
  bodyTiltGroup.add(driverInteriorHandsGroup, chaseDriverGroup);

  // Shared Animated Components
  const speedoNeedlePivot = new THREE.Group();
  const steeringWheelPivot = new THREE.Group();
  const leftTillerPivot = new THREE.Group();
  const rightTillerPivot = new THREE.Group();
  const shifterPivot = new THREE.Group();
  const turretYawPivot = new THREE.Group();
  const gunPitchPivot = new THREE.Group();
  const gunRecoilPivot = new THREE.Group();
  const mgMuzzle = new THREE.Object3D();
  const radarDishPivot = new THREE.Group();
  const launchBeaconMat = trackMat(
    new THREE.MeshLambertMaterial({
      color: 0x6b1414,
      emissive: 0xff241a,
      emissiveIntensity: 0.25,
    })
  );
  const eraArmorMat = trackMat(
    new THREE.MeshLambertMaterial({
      color: 0x3b4037,
      map: texSet?.armorAlbedo ?? null,
      bumpMap: texSet?.armorBump ?? null,
      bumpScale: 0.022,
    })
  );
  let dockedDroneModel: ReturnType<typeof buildDeltaWingDroneMesh> | null = null;
  let droneLaunchRailOrigin: THREE.Object3D | null = null;
  let droneLaunchRailDirHelper: THREE.Object3D | null = null;

  const flashMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xffd27a,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  const muzzleFlash = new THREE.Mesh(
    trackGeo(new THREE.ConeGeometry(isTank ? 0.42 : 0.14, isTank ? 1.45 : 0.45, 8)),
    flashMat
  );
  muzzleFlash.rotation.x = -Math.PI / 2;
  muzzleFlash.visible = false;

  const buildGlovedForearm = (side: -1 | 1, length = 0.38): THREE.Group => {
    const armRoot = new THREE.Group();
    const forearm = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.044, 0.056, length, 14)),
      sleeveMat
    );
    forearm.rotation.x = Math.PI / 2;
    forearm.position.z = length * 0.5;
    armRoot.add(forearm);

    const wrist = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.036, 0.04, 0.06, 14)),
      skinMat
    );
    wrist.rotation.x = Math.PI / 2;
    wrist.position.z = 0.03;
    armRoot.add(wrist);

    const palm = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.088, 0.046, 0.092)),
      leatherGloveMat
    );
    palm.position.set(0, 0, -0.025);
    armRoot.add(palm);

    const strap = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.092, 0.05, 0.026)),
      cuffStrapMat
    );
    strap.position.set(0, 0.002, 0.015);
    armRoot.add(strap);

    const knuckle = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.086, 0.02, 0.024)),
      cuffStrapMat
    );
    knuckle.position.set(0, 0.024, -0.045);
    armRoot.add(knuckle);

    for (let f = 0; f < 4; f++) {
      const fx = (-0.028 + f * 0.019) * (side === -1 ? 1 : -1);
      const stub = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.0085, 0.0095, 0.026, 10)),
        leatherGloveMat
      );
      stub.rotation.x = Math.PI * 0.44;
      stub.position.set(fx, -0.005, -0.078);
      armRoot.add(stub);

      const tip = new THREE.Mesh(
        trackGeo(new THREE.SphereGeometry(0.0086, 10, 10)),
        skinMat
      );
      tip.position.set(fx, -0.012, -0.096);
      armRoot.add(tip);
    }

    const thumb = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.009, 0.01, 0.032, 10)),
      skinMat
    );
    thumb.rotation.set(0.35, 0, side * -0.5);
    thumb.position.set(-side * 0.045, 0.008, -0.056);
    armRoot.add(thumb);

    return armRoot;
  };

  let abramsGlb: AbramsGlbParts | null = null;
  let tankGlbDisposed = false;
  let isTankFirstPersonCam = false;
  let idleSettled = false;

  const tankExteriorHullAddons = new THREE.Group();
  bodyTiltGroup.add(tankExteriorHullAddons);

  const syncTankCameraPartVisibility = (firstPerson: boolean) => {
    isTankFirstPersonCam = firstPerson;
    tankInteriorGroup.visible = firstPerson;
    // Keep extra procedural stowage/jerrycan/antenna/brake pods hidden on the real Abrams GLB to prevent floating parts
    tankExteriorTurretAddons.visible = !firstPerson && !abramsGlb;
    tankExteriorHullAddons.visible = !firstPerson && !abramsGlb;
    if (!abramsGlb) return;
    // First-person Gunner view hides outer chassis/turret and keeps only the 120mm cannon barrel visible
    abramsGlb.tracksGroup.visible = !firstPerson;
    abramsGlb.hullGroup.visible = !firstPerson;
    abramsGlb.turretGroup.visible = !firstPerson;
    abramsGlb.barrelGroup.visible = true;
  };

  if (isTank) {
    // =========================================================================
    // A. M1 ABRAMS GLB HIERARCHY (Tracks + Hull + 360° Turret + 120mm Barrel)
    // =========================================================================
    for (const lx of [-0.94, 0.94]) {
      const posMarker = new THREE.Object3D();
      posMarker.position.set(lx, 1.12, -3.15);
      const targetMarker = new THREE.Object3D();
      targetMarker.position.set(lx * 0.8, 0.15, -24);
      bodyTiltGroup.add(posMarker, targetMarker);
      hlPosMarkers.push(posMarker);
      hlTargetMarkers.push(targetMarker);
    }

    turretYawPivot.position.set(0, 1.32, -0.1);
    bodyTiltGroup.add(turretYawPivot);

    gunPitchPivot.position.set(0, 0.34, -1.28);
    turretYawPivot.add(gunPitchPivot);
    gunPitchPivot.add(gunRecoilPivot);

    mgMuzzle.position.set(0, 0, -4.15);
    gunRecoilPivot.add(mgMuzzle);
    muzzleFlash.position.set(0, 0, -4.65);
    gunRecoilPivot.add(muzzleFlash);

    // Gunner sight mount anchored above the 120mm barrel breech so barrel renders at bottom of screen
    gunnerCamMount.position.set(0, 0.36, -0.15);
    gunnerCamMount.rotation.set(0, 0, 0);
    gunPitchPivot.add(gunnerCamMount);

    // Fully Enclosed 3D Abrams Gunner Turret Interior & Sight Aperture (zero transparent edges on any phone FOV)
    const bezelZ = -0.66;
    const apLeft = -0.48;
    const apRight = 0.48;
    const apTop = 0.27;
    const apBottom = -0.22;
    const maskHalfW = 1.65;
    const maskHalfH = 1.02;
    const wallDepth = 1.60;
    const rearWallZ = bezelZ + wallDepth;

    // 4 wide overlapping forward armor slabs framing the central gunner sight window
    const topArmor = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(maskHalfW * 2, maskHalfH - apTop, 0.14)),
      tankInteriorArmorMat
    );
    topArmor.position.set(0, (maskHalfH + apTop) * 0.5, bezelZ);

    const botArmor = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(maskHalfW * 2, apBottom + maskHalfH, 0.16)),
      tankInteriorArmorMat
    );
    botArmor.position.set(0, (apBottom - maskHalfH) * 0.5, bezelZ);

    const leftArmor = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(maskHalfW + apLeft, maskHalfH * 2, 0.16)),
      tankInteriorArmorMat
    );
    leftArmor.position.set((-maskHalfW + apLeft) * 0.5, 0, bezelZ);

    const rightArmor = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(maskHalfW - apRight, maskHalfH * 2, 0.16)),
      tankInteriorArmorMat
    );
    rightArmor.position.set((maskHalfW + apRight) * 0.5, 0, bezelZ);

    // Padded dark rubber brow & side sight coaming around the aperture
    const browLip = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(apRight - apLeft + 0.10, 0.055, 0.10)),
      tankInteriorPadMat
    );
    browLip.position.set(0, apTop + 0.02, bezelZ + 0.06);
    const sillLip = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(apRight - apLeft + 0.10, 0.045, 0.10)),
      tankInteriorPadMat
    );
    sillLip.position.set(0, apBottom - 0.015, bezelZ + 0.06);

    // Enclosing steel turret side walls, ceiling, floor & rear wall behind gunner
    const turretShellLeft = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.10, maskHalfH * 2, wallDepth)),
      tankInteriorArmorMat
    );
    turretShellLeft.position.set(-maskHalfW + 0.05, 0, bezelZ + wallDepth * 0.5);
    const turretShellRight = turretShellLeft.clone();
    turretShellRight.position.x = maskHalfW - 0.05;
    const turretRoof = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(maskHalfW * 2, 0.10, wallDepth)),
      tankInteriorPadMat
    );
    turretRoof.position.set(0, maskHalfH - 0.05, bezelZ + wallDepth * 0.5);
    const turretFloor = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(maskHalfW * 2, 0.10, wallDepth)),
      tankInteriorPadMat
    );
    turretFloor.position.set(0, -maskHalfH + 0.05, bezelZ + wallDepth * 0.5);
    const turretRear = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(maskHalfW * 2, maskHalfH * 2, 0.10)),
      tankInteriorArmorMat
    );
    turretRear.position.set(0, 0, rearWallZ);

    // Glowing green FCS readout screen tucked cleanly on lower armor apron inside 60° FOV
    const fcsHousing = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.30, 0.145, 0.06)),
      gunmetalMat
    );
    fcsHousing.position.set(-0.27, -0.295, bezelZ + 0.09);
    fcsHousing.rotation.x = -0.15;
    const fcsScreen = new THREE.Mesh(
      trackGeo(new THREE.PlaneGeometry(0.25, 0.115)),
      fcsScreenMat
    );
    fcsScreen.position.set(-0.27, -0.295, bezelZ + 0.122);
    fcsScreen.rotation.x = -0.15;

    // Tactical green/amber backlit button strip on right cheek
    for (let b = 0; b < 4; b++) {
      const btn = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.024, 0.02, 0.02)),
        b === 2 ? fcsBtnAmberMat : fcsBtnGreenMat
      );
      btn.position.set(0.54, 0.08 - b * 0.052, bezelZ + 0.085);
      tankInteriorGroup.add(btn);
    }
    const periscopeGrip = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.022, 0.026, 0.15, 8)),
      tankInteriorPadMat
    );
    periscopeGrip.position.set(0.32, -0.295, bezelZ + 0.12);
    periscopeGrip.rotation.z = -0.22;

    tankInteriorGroup.add(
      topArmor,
      botArmor,
      leftArmor,
      rightArmor,
      browLip,
      sillLip,
      turretShellLeft,
      turretShellRight,
      turretRoof,
      turretFloor,
      turretRear,
      fcsHousing,
      fcsScreen,
      periscopeGrip
    );
    gunnerCamMount.add(tankInteriorGroup);

    // Exterior turret bustle stowage rack & twin flexible whip radio antennas
    const tankBustleStowage = createStowagePack(
      'tank',
      trackGeo,
      tankHullMat,
      tankAccentMat,
      tankMetalMat,
      tankAccentMat
    );
    tankBustleStowage.position.set(0, 0.34, 2.38);
    tankExteriorTurretAddons.add(tankBustleStowage);

    const antL = createWhipAntenna(2.25, 0.016, trackGeo, tankMetalMat, whipDarkMat, 0.0);
    antL.group.position.set(-1.12, 0.72, 1.98);
    const antR = createWhipAntenna(1.95, 0.015, trackGeo, tankMetalMat, whipDarkMat, 1.8);
    antR.group.position.set(1.12, 0.72, 1.98);
    tankExteriorTurretAddons.add(antL.group, antR.group);
    antennas.push(antL, antR);
    turretYawPivot.add(tankExteriorTurretAddons);

    // Rear hull brake/tail light pods (attached only to fallback hull, hidden on GLB)
    const tankBrakeGeo = trackGeo(new THREE.BoxGeometry(0.24, 0.11, 0.08));
    for (const bx of [-1.24, 1.24]) {
      const bLamp = new THREE.Mesh(tankBrakeGeo, brakeLightMat);
      bLamp.position.set(bx, 1.08, 3.22);
      tankExteriorHullAddons.add(bLamp);
    }

    driverCamMount.position.set(0, 1.52, -1.45);
    driverCamMount.rotation.set(-0.08, 0, 0);

    const attachAbramsGlb = (parts: AbramsGlbParts | null) => {
      if (!parts || tankGlbDisposed || abramsGlb) {
        parts?.dispose();
        return;
      }
      abramsGlb = parts;

      chassisAlignGroup.add(parts.tracksGroup);
      bodyTiltGroup.add(parts.hullGroup);

      turretYawPivot.position.copy(parts.turretPivotPos);
      turretYawPivot.add(parts.turretGroup);

      gunPitchPivot.position.copy(parts.barrelOffsetFromTurret);
      gunRecoilPivot.add(parts.barrelGroup);

      mgMuzzle.position.copy(parts.muzzleLocalPos);
      muzzleFlash.position.set(
        parts.muzzleLocalPos.x,
        parts.muzzleLocalPos.y,
        parts.muzzleLocalPos.z - 0.52
      );
      gunnerCamMount.position.copy(parts.gunnerCamLocalFromBarrel);

      syncTankCameraPartVisibility(isTankFirstPersonCam);
      idleSettled = false;
    };

    attachAbramsGlb(cloneAbramsGlbParts());
    if (!abramsGlb) {
      void whenAbramsGlbReady().then((ready) => {
        if (ready && !tankGlbDisposed && !abramsGlb) {
          attachAbramsGlb(cloneAbramsGlbParts());
        }
      });
    }
  } else {
    // =========================================================================
    // B. MODERN 6x6 TACTICAL ARMORED TRUCK — FMTV / HEMTT / HIMARS (Facing -Z Forward)
    // =========================================================================
    const frame = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(2.08, 0.34, 7.05)),
      gunmetalMat
    );
    frame.position.set(0, 0.64, 0);
    bodyTiltGroup.add(frame);

    // Heavy Armored Steel Bullbar Bumper + Winch Drum + Tow Shackles
    const bumper = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(2.34, 0.28, 0.24)),
      gunmetalMat
    );
    bumper.position.set(0, 0.72, -3.56);
    bodyTiltGroup.add(bumper);

    const bullBarTop = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(1.94, 0.08, 0.14)),
      eraArmorMat
    );
    bullBarTop.position.set(0, 1.18, -3.58);
    bodyTiltGroup.add(bullBarTop);
    for (const bx of [-0.9, 0, 0.9]) {
      const barPost = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.08, 0.42, 0.12)),
        gunmetalMat
      );
      barPost.position.set(bx, 0.98, -3.58);
      bodyTiltGroup.add(barPost);
    }

    // Modern Sloped Armored Engine Hood (-Z front)
    const hood = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(1.88, 0.78, 1.52)),
      oliveMat
    );
    hood.position.set(0, 1.24, -2.65);
    hood.rotation.x = 0.09;
    bodyTiltGroup.add(hood);

    // Armored Intake Louvers & Mesh Grille
    const grilleFrame = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(1.48, 0.62, 0.12)),
      eraArmorMat
    );
    grilleFrame.position.set(0, 1.22, -3.41);
    bodyTiltGroup.add(grilleFrame);
    const slatGeo = trackGeo(new THREE.BoxGeometry(1.32, 0.06, 0.08));
    for (let s = 0; s < 5; s++) {
      const slat = new THREE.Mesh(slatGeo, gunmetalMat);
      slat.position.set(0, 1.0 + s * 0.11, -3.44);
      bodyTiltGroup.add(slat);
    }

    // Armored Flared Fenders + Dual Recessed LED Headlights
    const fenderGeo = trackGeo(new THREE.BoxGeometry(0.44, 0.16, 1.28));
    const lampCaseGeo = trackGeo(new THREE.BoxGeometry(0.28, 0.16, 0.16));
    const lensGeo = trackGeo(new THREE.PlaneGeometry(0.22, 0.11));
    for (const sx of [-0.96, 0.96]) {
      const fender = new THREE.Mesh(fenderGeo, eraArmorMat);
      fender.position.set(sx, 1.06, -2.52);
      bodyTiltGroup.add(fender);

      const housing = new THREE.Mesh(lampCaseGeo, gunmetalMat);
      housing.position.set(sx * 0.9, 1.14, -3.38);
      bodyTiltGroup.add(housing);

      const lens = new THREE.Mesh(lensGeo, headlightLensMat);
      lens.rotation.y = Math.PI;
      lens.position.set(sx * 0.9, 1.14, -3.465);
      bodyTiltGroup.add(lens);

      const posMarker = new THREE.Object3D();
      posMarker.position.set(sx * 0.9, 1.14, -3.48);
      const targetMarker = new THREE.Object3D();
      targetMarker.position.set(sx * 0.7, 0.15, -24);
      bodyTiltGroup.add(posMarker, targetMarker);
      hlPosMarkers.push(posMarker);
      hlTargetMarkers.push(targetMarker);
    }

    // Armored Cab Chassis, Sloped Ballistic Windshield & Roof Armor
    const cabFloor = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(2.16, 0.12, 1.42)),
      darkOliveMat
    );
    cabFloor.position.set(0, 0.85, -1.25);
    bodyTiltGroup.add(cabFloor);

    const cabBackWall = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(2.16, 1.46, 0.12)),
      oliveMat
    );
    cabBackWall.position.set(0, 1.58, -0.56);
    bodyTiltGroup.add(cabBackWall);

    const cabRoof = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(2.18, 0.12, 1.48)),
      eraArmorMat
    );
    cabRoof.position.set(0, 2.28, -1.25);
    bodyTiltGroup.add(cabRoof);

    // Armored Side Doors + Ballistic Mirror Arms + Side Fuel Tanks
    const doorGeo = trackGeo(new THREE.BoxGeometry(0.12, 0.84, 1.38));
    for (const sx of [-1.04, 1.04]) {
      const door = new THREE.Mesh(doorGeo, oliveMat);
      door.position.set(sx, 1.27, -1.25);
      bodyTiltGroup.add(door);

      const pillarRear = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.12, 0.65, 0.16)),
        eraArmorMat
      );
      pillarRear.position.set(sx, 1.94, -0.64);
      bodyTiltGroup.add(pillarRear);

      // Vertical Tactical Exhaust Stack behind cab
      const stack = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.055, 0.062, 1.52, 10)),
        gunmetalMat
      );
      stack.position.set(sx * 0.98, 1.84, -0.44);
      bodyTiltGroup.add(stack);

      // Side Fuel Tank Module
      const sideTank = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.28, 0.36, 1.08)),
        gunmetalMat
      );
      sideTank.position.set(sx * 0.94, 0.66, -0.48);
      bodyTiltGroup.add(sideTank);
    }

    // Sloped Armored Windshield Frame + Brow + Glass + Animated Wipers
    const wsTop = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(2.12, 0.14, 0.14)),
      eraArmorMat
    );
    wsTop.position.set(0, 2.24, -1.94);
    bodyTiltGroup.add(wsTop);

    const wsBottom = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(2.12, 0.42, 0.14)),
      oliveMat
    );
    wsBottom.position.set(0, 1.44, -1.94);
    bodyTiltGroup.add(wsBottom);

    for (const px of [-0.99, 0, 0.99]) {
      const post = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.1, 0.68, 0.12)),
        eraArmorMat
      );
      post.position.set(px, 1.89, -1.94);
      bodyTiltGroup.add(post);
    }

    const wsGlass = new THREE.Mesh(
      trackGeo(new THREE.PlaneGeometry(1.92, 0.58)),
      glassMat
    );
    wsGlass.position.set(0, 1.89, -1.93);
    bodyTiltGroup.add(wsGlass);

    const wiperArmGeo = trackGeo(new THREE.BoxGeometry(0.018, 0.32, 0.018));
    for (const wx of [-0.5, 0.5]) {
      const wp = new THREE.Group();
      wp.position.set(wx, 2.16, -1.91);
      const blade = new THREE.Mesh(wiperArmGeo, gunmetalMat);
      blade.position.y = -0.16;
      wp.add(blade);
      bodyTiltGroup.add(wp);
      wiperPivots.push(wp);
    }

    // Cab Bench Seat
    const seatBase = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(1.82, 0.22, 0.54)),
      khakiCanvasMat
    );
    seatBase.position.set(0, 1.12, -1.0);
    bodyTiltGroup.add(seatBase);

    // Dashboard inside Cab
    const dashBoard = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(1.88, 0.34, 0.1)),
      dashMat
    );
    dashBoard.position.set(0, 1.48, -1.86);
    bodyTiltGroup.add(dashBoard);

    const speedoFace = new THREE.Mesh(
      trackGeo(new THREE.CircleGeometry(0.062, 18)),
      speedoMat
    );
    speedoFace.position.set(-0.46, 1.52, -1.805);
    bodyTiltGroup.add(speedoFace);

    speedoNeedlePivot.position.set(-0.46, 1.52, -1.8);
    const needle = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.005, 0.044, 0.004)),
      needleMat
    );
    needle.position.y = 0.016;
    speedoNeedlePivot.add(needle);
    bodyTiltGroup.add(speedoNeedlePivot);

    const tempFace = new THREE.Mesh(
      trackGeo(new THREE.CircleGeometry(0.045, 14)),
      tempMat
    );
    tempFace.position.set(-0.24, 1.52, -1.805);
    bodyTiltGroup.add(tempFace);

    // Floor Gear Shifter
    shifterPivot.position.set(-0.08, 0.88, -1.46);
    const shifterRod = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.014, 0.018, 0.52, 8)),
      gunmetalMat
    );
    shifterRod.position.y = 0.26;
    const shifterKnob = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.032, 8, 8)),
      tireMat
    );
    shifterKnob.position.y = 0.52;
    shifterPivot.add(shifterRod, shifterKnob);
    bodyTiltGroup.add(shifterPivot);

    // Driver Steering Wheel + Gloved Hands
    const wheelMount = new THREE.Group();
    wheelMount.position.set(-0.46, 1.59, -1.64);
    wheelMount.rotation.x = 0.42;
    bodyTiltGroup.add(wheelMount);

    const col = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.03, 0.036, 0.46, 10)),
      gunmetalMat
    );
    col.rotation.x = Math.PI / 2;
    col.position.z = -0.23;
    wheelMount.add(col);

    wheelMount.add(steeringWheelPivot);
    const rim = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.185, 0.02, 10, 26)),
      darkOliveMat
    );
    steeringWheelPivot.add(rim);

    for (let sp = 0; sp < 3; sp++) {
      const spoke = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.024, 0.185, 0.018)),
        darkOliveMat
      );
      spoke.rotation.z = sp * ((Math.PI * 2) / 3) + Math.PI;
      spoke.position.set(
        Math.sin(spoke.rotation.z) * -0.086,
        Math.cos(spoke.rotation.z) * 0.086,
        0
      );
      steeringWheelPivot.add(spoke);
    }

    for (const side of [-1, 1] as const) {
      const gArm = buildGlovedForearm(side, 0.42);
      gArm.position.set(side * 0.18, 0.015, 0.02);
      gArm.rotation.set(0.18, side * 0.16, -side * 0.45);
      steeringWheelPivot.add(gArm);
    }
    steeringWheelPivot.add(driverInteriorHandsGroup);

    driverCamMount.position.set(-0.46, 1.88, -1.14);
    driverCamMount.rotation.set(-0.11, 0, 0);

    const cTorso = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.4, 0.44, 0.24)),
      sleeveMat
    );
    cTorso.position.set(-0.46, 1.44, -1.04);
    const cHead = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.12, 10, 8)),
      skinMat
    );
    cHead.position.set(-0.46, 1.76, -1.04);
    const cHelmet = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.14, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.56)),
      helmetMat
    );
    cHelmet.position.set(-0.46, 1.78, -1.04);
    chaseDriverGroup.add(cTorso, cHead, cHelmet);
    chaseDriverGroup.visible = false;

    // 6 Modern Heavy Off-Road Wheels with Visible Deep Tread Lugs (Front steers + all 6 spin)
    const tireGeo = trackGeo(new THREE.CylinderGeometry(0.53, 0.53, 0.36, 22));
    tireGeo.rotateZ(Math.PI / 2);
    const rimGeo = trackGeo(new THREE.CylinderGeometry(0.28, 0.28, 0.38, 16));
    rimGeo.rotateZ(Math.PI / 2);
    const lugGeo = trackGeo(new THREE.BoxGeometry(0.37, 0.036, 0.068));
    const wheelZCoords = [-2.5, 0.78, 2.2];
    for (let wi = 0; wi < wheelZCoords.length; wi++) {
      const wz = wheelZCoords[wi];
      for (const wx of [-1.07, 1.07]) {
        const steerPivot = new THREE.Group();
        steerPivot.position.set(wx, 0.53, wz);
        const spinGroup = new THREE.Group();
        const tire = new THREE.Mesh(tireGeo, tireMat);
        const wRim = new THREE.Mesh(rimGeo, eraArmorMat);
        spinGroup.add(tire, wRim);
        for (let t = 0; t < 8; t++) {
          const a = (t / 8) * Math.PI * 2;
          const lug = new THREE.Mesh(lugGeo, tireMat);
          lug.position.set(0, Math.sin(a) * 0.525, Math.cos(a) * 0.525);
          lug.rotation.x = -a;
          spinGroup.add(lug);
        }
        steerPivot.add(spinGroup);
        chassisAlignGroup.add(steerPivot);
        wheelSpinGroups.push(spinGroup);
        if (wi === 0) frontSteerPivots.push(steerPivot);
      }
    }

    if (isTanker) {
      // Modern Tactical JP-8 Fuel Tanker with Rollover Protection Rails
      const tankCyl = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.96, 0.96, 4.4, 24)),
        eraArmorMat
      );
      tankCyl.rotation.x = Math.PI / 2;
      tankCyl.position.set(0, 1.74, 1.38);
      bodyTiltGroup.add(tankCyl);

      const hatchGeo = trackGeo(new THREE.CylinderGeometry(0.24, 0.24, 0.14, 14));
      for (const hz of [0.35, 1.38, 2.4]) {
        const hatch = new THREE.Mesh(hatchGeo, gunmetalMat);
        hatch.position.set(0, 2.72, hz);
        bodyTiltGroup.add(hatch);
      }
      for (const rx of [-0.42, 0.42]) {
        const rail = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(0.06, 0.12, 3.8)),
          gunmetalMat
        );
        rail.position.set(rx, 2.72, 1.38);
        bodyTiltGroup.add(rail);
      }
    } else if (isDroneTruck) {
      // Modern HIMARS / Armored Drone Command Truck: Slotted Cab Armor, Spinning Radar Dish, Launch Pod & Warning Beacons
      const armorCabShield = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(2.24, 0.68, 0.22)),
        eraArmorMat
      );
      armorCabShield.position.set(0, 1.1, -3.48);
      bodyTiltGroup.add(armorCabShield);

      const deck = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(2.36, 0.44, 4.45)),
        eraArmorMat
      );
      deck.position.set(0, 1.04, 1.38);
      bodyTiltGroup.add(deck);

      // Forward Armored Command Shelter Module
      const cmdBox = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(2.14, 1.06, 1.56)),
        oliveMat
      );
      cmdBox.position.set(0, 1.78, 0.06);
      bodyTiltGroup.add(cmdBox);

      // Side AC / Comms Louver Pods + Red Launch Warning Beacons
      const beaconGeo = trackGeo(new THREE.CylinderGeometry(0.075, 0.085, 0.16, 12));
      for (const bx of [-0.94, 0.94]) {
        const acPod = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(0.18, 0.52, 0.72)),
          gunmetalMat
        );
        acPod.position.set(bx * 1.16, 1.78, 0.06);
        bodyTiltGroup.add(acPod);

        const beaconBase = new THREE.Mesh(
          trackGeo(new THREE.CylinderGeometry(0.09, 0.1, 0.06, 12)),
          gunmetalMat
        );
        beaconBase.position.set(bx, 2.34, 0.68);
        const beaconDome = new THREE.Mesh(beaconGeo, launchBeaconMat);
        beaconDome.position.set(bx, 2.45, 0.68);
        bodyTiltGroup.add(beaconBase, beaconDome);
      }

      // Rotating Tactical Radar Dish on Mast
      const mast = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.036, 0.052, 1.55, 8)),
        gunmetalMat
      );
      mast.position.set(0.84, 3.05, -0.34);
      bodyTiltGroup.add(mast);

      radarDishPivot.position.set(0.84, 3.84, -0.34);
      bodyTiltGroup.add(radarDishPivot);
      const dishPedestal = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.14, 0.16, 0.14)),
        eraArmorMat
      );
      const dish = new THREE.Mesh(
        trackGeo(new THREE.ConeGeometry(0.36, 0.18, 14)),
        gunmetalMat
      );
      dish.rotation.x = -Math.PI * 0.62;
      dish.position.set(0, 0.12, -0.06);
      const dishFeed = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.015, 0.015, 0.24, 6)),
        eraArmorMat
      );
      dishFeed.rotation.x = Math.PI * 0.38;
      dishFeed.position.set(0, 0.2, -0.18);
      radarDishPivot.add(dishPedestal, dish, dishFeed);

      // Elevated Hydraulic Support Columns for Angled Launch Pod
      for (const lx of [-0.56, 0.56]) {
        const post = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(0.16, 1.38, 0.2)),
          gunmetalMat
        );
        post.position.set(lx, 1.88, 2.22);
        bodyTiltGroup.add(post);
      }

      const railGroup = new THREE.Group();
      railGroup.position.set(0, 2.62, 1.72);
      railGroup.rotation.x = 0.52;
      bodyTiltGroup.add(railGroup);

      const railBeam = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(1.06, 0.18, 3.35)),
        gunmetalMat
      );
      railGroup.add(railBeam);

      for (const rx of [-0.48, 0.48]) {
        const sideGuide = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(0.09, 0.28, 3.25)),
          eraArmorMat
        );
        sideGuide.position.set(rx, 0.12, 0);
        railGroup.add(sideGuide);
      }

      dockedDroneModel = buildDeltaWingDroneMesh(trackGeo, trackMat);
      dockedDroneModel.group.position.set(0, 0.36, 0.05);
      railGroup.add(dockedDroneModel.group);

      droneLaunchRailOrigin = new THREE.Object3D();
      droneLaunchRailOrigin.position.set(0, 0.44, -0.4);
      railGroup.add(droneLaunchRailOrigin);

      droneLaunchRailDirHelper = new THREE.Object3D();
      droneLaunchRailDirHelper.position.set(0, 0.44, -3.4);
      railGroup.add(droneLaunchRailDirHelper);
    } else {
      // Modern FMTV Covered Troop & Cargo Bed + Heavy Frame
      const bed = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(2.3, 0.68, 4.35)),
        oliveMat
      );
      bed.position.set(0, 1.14, 1.38);
      bodyTiltGroup.add(bed);

      const canopyGeo = trackGeo(
        new THREE.CylinderGeometry(1.13, 1.15, 4.3, 20, 1, false, 0, Math.PI)
      );
      canopyGeo.rotateZ(Math.PI / 2);
      canopyGeo.rotateY(Math.PI / 2);
      const canopy = new THREE.Mesh(canopyGeo, khakiCanvasMat);
      canopy.position.set(0, 1.46, 1.38);
      bodyTiltGroup.add(canopy);

      const canopyWalls = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(2.26, 0.7, 4.28)),
        khakiCanvasMat
      );
      canopyWalls.position.set(0, 1.74, 1.38);
      bodyTiltGroup.add(canopyWalls);

      const truckStowage = createStowagePack(
        'truck',
        trackGeo,
        oliveMat,
        darkOliveMat,
        gunmetalMat,
        khakiCanvasMat
      );
      truckStowage.position.set(0, 2.34, -1.15);
      bodyTiltGroup.add(truckStowage);
    }

    // Truck exterior rear brake lights + swaying whip radio antenna
    const truckBrakeGeo = trackGeo(new THREE.BoxGeometry(0.28, 0.14, 0.08));
    for (const bx of [-0.94, 0.94]) {
      const bLamp = new THREE.Mesh(truckBrakeGeo, brakeLightMat);
      bLamp.position.set(bx, 0.84, 3.55);
      bodyTiltGroup.add(bLamp);
    }
    const truckAnt = createWhipAntenna(1.95, 0.015, trackGeo, gunmetalMat, whipDarkMat, 0.9);
    truckAnt.group.position.set(-0.98, 2.32, -0.68);
    bodyTiltGroup.add(truckAnt.group);
    antennas.push(truckAnt);
  }

  // Runtime Vehicle State & Physics
  const position = new THREE.Vector3(
    config.homeX,
    driveableHeightAt(config.homeX, config.homeZ) + 0.03,
    config.homeZ
  );
  const physicsSpec = getVehiclePhysicsSpec(config.kind);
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
  let weaponCooldown = 0;
  let flashTimer = 0;
  let launchWarningTimer = 0;
  let barrelRecoilZ = 0;
  let terrainPitchState = 0;
  let terrainRollState = 0;
  let pitchTilt = 0;
  let rollTilt = 0;

  const halfW = isTank ? 1.83 : 1.26;
  const halfH = isTank ? 1.22 : 1.38;
  const halfD = isTank ? 3.965 : 3.6;
  const collisionRadius = isTank ? 2.55 : 2.16;
  const exitOffset = isTank ? 2.75 : 2.28;
  const maxFwdSpeed = physicsSpec.maxForwardSpeed;
  const maxRevSpeed = physicsSpec.maxReverseSpeed;
  const wheelRadius = isTank ? 0.34 : 0.53;

  const colliderBox: SolidBox3D = {
    center: new THREE.Vector3(position.x, position.y + halfH, position.z),
    invQuat: new THREE.Quaternion(),
    halfExtents: new THREE.Vector3(halfW, halfH, halfD),
    radiusSq: halfW * halfW + halfH * halfH + halfD * halfD + 0.25,
    isMetal: true,
  };

  const syncTransform = () => {
    root.position.copy(position);
    _euler.set(0, yaw, 0, 'YXZ');
    root.quaternion.setFromEuler(_euler);
    chassisAlignGroup.rotation.set(terrainPitchState, 0, terrainRollState);
    bodyTiltGroup.rotation.set(pitchTilt, 0, rollTilt);
    bodyTiltGroup.position.y = bounceOffset;

    colliderBox.center.set(position.x, position.y + halfH, position.z);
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

  // Returns 4 ground corner contact points for tire/tank track stamps & puddle splashes
  const getWheelWorldPoints = (out: THREE.Vector3[]) => {
    const sinY = Math.sin(yaw);
    const cosY = Math.cos(yaw);
    const trackHalfW = isTank ? 1.28 : 1.06;
    const frontZ = isTank ? -2.2 : -2.45;
    const rearZ = isTank ? 2.2 : 2.15;
    const corners: ReadonlyArray<[number, number]> = [
      [-trackHalfW, frontZ],
      [trackHalfW, frontZ],
      [-trackHalfW, rearZ],
      [trackHalfW, rearZ],
    ];
    for (let i = 0; i < 4; i++) {
      const [lx, lz] = corners[i];
      const wx = position.x + lx * cosY + lz * sinY;
      const wz = position.z - lx * sinY + lz * cosY;
      out[i].set(wx, driveableHeightAt(wx, wz), wz);
    }
  };

  const consumeMgRound = () => {
    if (!isTank) return null;
    if (weaponCooldown > 0) return null;
    weaponCooldown = 1.45; // 120mm smoothbore autoloader reload cycle
    flashTimer = 0.095;
    barrelRecoilZ = 0.42;
    // Physical cannon recoil kick rocking the hull relative to turret direction
    const tYaw = turretYawPivot.rotation.y;
    pitchTilt += Math.cos(tYaw) * 0.055;
    rollTilt += Math.sin(tYaw) * 0.032;
    idleSettled = false;
    muzzleFlash.visible = true;
    muzzleFlash.scale.setScalar(1.05 + Math.random() * 0.35);
    root.updateMatrixWorld(true);
    mgMuzzle.getWorldPosition(_tmpOrigin);
    mgMuzzle.getWorldQuaternion(_tmpQuat);
    _tmpDir.set(0, 0, -1).applyQuaternion(_tmpQuat);
    return { origin: _tmpOrigin.clone(), dir: _tmpDir.clone() };
  };

  const triggerDroneLaunchWarning = () => {
    if (!isDroneTruck) return;
    launchWarningTimer = 5.0;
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
  };

  const setPose = (x: number, z: number, yawVal: number) => {
    position.set(x, driveableHeightAt(x, z) + 0.03, z);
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
      driveableHeightAt(config.homeX, config.homeZ) + 0.03,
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
    launchWarningTimer = 0;
    turretYawPivot.rotation.y = 0;
    gunPitchPivot.rotation.x = 0;
    setLights(false);
    brakeLightMat.emissiveIntensity = 0.14;
    dustSystem.reset();
    isManned = false;
    chaseDriverGroup.visible = false;
    driverInteriorHandsGroup.visible = false;
    idleSettled = false;
    syncTransform();
  };

  const update = (input: GroundVehicleUpdateInput) => {
    if (!root.visible) return;
    const dt = Math.min(input.delta, 0.05);
    isManned = input.isPlayerControlled;
    if (input.isPlayerControlled) {
      idleSettled = false;
    }

    if (weaponCooldown > 0) weaponCooldown = Math.max(0, weaponCooldown - dt);
    if (flashTimer > 0) {
      flashTimer -= dt;
      if (flashTimer <= 0) muzzleFlash.visible = false;
    }
    if (isDroneTruck) {
      radarDishPivot.rotation.y += dt * 1.75;
      if (launchWarningTimer > 0) {
        launchWarningTimer = Math.max(0, launchWarningTimer - dt);
        const strobe = 0.5 + 0.5 * Math.sin(input.elapsed * 18);
        launchBeaconMat.emissiveIntensity = 0.65 + strobe * 3.2;
      } else {
        const armedPulse = dockedDroneModel?.group.visible
          ? 0.28 + 0.2 * Math.sin(input.elapsed * 3.2)
          : 0.1;
        launchBeaconMat.emissiveIntensity = armedPulse;
      }
    }
    if (isTank) {
      barrelRecoilZ = THREE.MathUtils.damp(barrelRecoilZ, 0, 8.5, dt);
      gunRecoilPivot.position.z = barrelRecoilZ;
    }

    if (
      !input.isPlayerControlled &&
      idleSettled &&
      weaponCooldown === 0 &&
      flashTimer <= 0 &&
      Math.abs(barrelRecoilZ) < 0.001
    ) {
      return;
    }

    if (input.isPlayerControlled) {
      driverInteriorHandsGroup.visible = input.cameraMode === 'driver';
      chaseDriverGroup.visible = !isTank && input.cameraMode === 'chase';
      if (isTank) {
        syncTankCameraPartVisibility(input.cameraMode === 'driver');
      }
    } else {
      driverInteriorHandsGroup.visible = false;
      chaseDriverGroup.visible = false;
      if (isTank) {
        syncTankCameraPartVisibility(false);
      }
    }

    // Acceleration, braking -> reverse, and 60Hz-normalized friction
    const dmgScale = THREE.MathUtils.clamp(input.damageSpeedScale ?? 1, 0.35, 1);
    const prevSpeed = speed;
    if (input.isPlayerControlled) {
      speed = stepVehicleLongitudinal(
        speed,
        input.throttleInput,
        input.brakeInput,
        dt,
        physicsSpec,
        dmgScale
      );
    } else {
      speed = stepVehicleLongitudinal(speed, 0, 0, dt, physicsSpec, dmgScale);
      if (Math.abs(speed) < 0.02) speed = 0;
    }

    // Progressive heavy steering (Tank pivot turn vs Wheeled stability curve)
    const targetSteerIn = input.isPlayerControlled ? input.steerInput : 0;
    stepVehicleSteering(currentSteer, targetSteerIn, speed, dt, physicsSpec, _steerRes);
    currentSteer = _steerRes.currentSteer;
    steerAngle = _steerRes.frontWheelRotY;

    if (isTank) {
      // Full 360-degree smooth turret traverse & 120mm gun elevation (-8° to +20°)
      const desiredYaw = input.isPlayerControlled ? input.mgAimYawOffset : 0;
      const yawDiff = Math.atan2(
        Math.sin(desiredYaw - turretYawPivot.rotation.y),
        Math.cos(desiredYaw - turretYawPivot.rotation.y)
      );
      turretYawPivot.rotation.y += yawDiff * (1 - Math.exp(-7.5 * dt));

      const clampedAimPitch = THREE.MathUtils.clamp(
        input.mgAimPitch,
        THREE.MathUtils.degToRad(-8),
        THREE.MathUtils.degToRad(20)
      );
      gunPitchPivot.rotation.x = THREE.MathUtils.damp(
        gunPitchPivot.rotation.x,
        input.isPlayerControlled ? clampedAimPitch : 0,
        8.5,
        dt
      );
    } else {
      steeringWheelPivot.rotation.z = _steerRes.steeringWheelRotZ;
      for (let i = 0; i < frontSteerPivots.length; i++) {
        frontSteerPivots[i].rotation.y = steerAngle;
      }
    }

    if (!input.isPlayerControlled && speed === 0) {
      const targetGroundY = driveableHeightAt(position.x, position.z) + 0.03;
      position.y = THREE.MathUtils.damp(position.y, targetGroundY, 15, dt);
      pitchTilt = THREE.MathUtils.damp(pitchTilt, 0, 10, dt);
      rollTilt = THREE.MathUtils.damp(rollTilt, 0, 10, dt);
      bounceOffset = THREE.MathUtils.damp(bounceOffset, 0, 12, dt);
      slideVx = 0;
      slideVz = 0;
      speedoNeedlePivot.rotation.z = 2.2;
      if (!isTank) {
        shifterPivot.rotation.x = 0.08;
        if (wiperPivots.length >= 2) {
          wiperPivots[0].rotation.z = 0;
          wiperPivots[1].rotation.z = 0;
        }
      }
      const turretSettled =
        !isTank ||
        (Math.abs(turretYawPivot.rotation.y) < 0.002 &&
          Math.abs(gunPitchPivot.rotation.x) < 0.002 &&
          Math.abs(barrelRecoilZ) < 0.001);
      if (
        turretSettled &&
        Math.abs(currentSteer) < 0.002 &&
        Math.abs(position.y - targetGroundY) < 0.004 &&
        Math.abs(pitchTilt) < 0.002 &&
        Math.abs(rollTilt) < 0.002 &&
        Math.abs(bounceOffset) < 0.001
      ) {
        currentSteer = 0;
        steerAngle = 0;
        position.y = targetGroundY;
        pitchTilt = 0;
        rollTilt = 0;
        bounceOffset = 0;
        idleSettled = true;
      }
      syncTransform();
      return;
    }

    // Heading update (Tank supports pivot turn even when stopped; Wheeled turns smoothly with speed)
    yaw += _steerRes.angularVelocity * dt;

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
        physicsSpec.wallRestitution,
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
      const [rx, rz] = resolveSegment(nextX, nextZ, collisionRadius, seg);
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
      const [rx, rz] = resolveBox2D(nextX, nextZ, collisionRadius, wb);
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
      const [rx, rz] = resolveCircle2D(nextX, nextZ, collisionRadius, wc);
      if (rx !== nextX || rz !== nextZ) {
        applyWallSlide(rx, rz);
      }
    }
    for (let i = 0; i < input.aircrafts.length; i++) {
      const a = input.aircrafts[i];
      if (!a.root.visible) continue;
      if (a.position.y - driveableHeightAt(a.position.x, a.position.z) > 3.5) continue;
      const [rx, rz] = resolveBox2D(nextX, nextZ, collisionRadius, {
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
      const [rx, rz] = resolveCircle2D(nextX, nextZ, collisionRadius, {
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
        maxRevSpeed,
        maxFwdSpeed
      );
      slideVx = vx - fwdX * speed;
      slideVz = vz - fwdZ * speed;
    }

    nextX = THREE.MathUtils.clamp(nextX, -WORLD_BOUNDARY, WORLD_BOUNDARY);
    nextZ = THREE.MathUtils.clamp(nextZ, -WORLD_BOUNDARY, WORLD_BOUNDARY);
    distanceTraveled += Math.hypot(nextX - position.x, nextZ - position.z);
    position.x = nextX;
    position.z = nextZ;

    // 4-corner + center terrain & parabolic bridge slope sampling
    const sinY = Math.sin(yaw);
    const cosY = Math.cos(yaw);
    const sampleFwd = isTank ? 2.35 : 2.45;
    const sampleRear = isTank ? 2.35 : 2.15;
    const sampleSide = isTank ? 1.28 : 1.06;
    const hFL = driveableHeightAt(nextX - cosY * sampleSide - sinY * sampleFwd, nextZ + sinY * sampleSide - cosY * sampleFwd);
    const hFR = driveableHeightAt(nextX + cosY * sampleSide - sinY * sampleFwd, nextZ - sinY * sampleSide - cosY * sampleFwd);
    const hRL = driveableHeightAt(nextX - cosY * sampleSide + sinY * sampleRear, nextZ + sinY * sampleSide + cosY * sampleRear);
    const hRR = driveableHeightAt(nextX + cosY * sampleSide + sinY * sampleRear, nextZ - sinY * sampleSide + cosY * sampleRear);
    const hCenter = driveableHeightAt(nextX, nextZ);

    const hFront = (hFL + hFR) * 0.5;
    const hRear = (hRL + hRR) * 0.5;
    const hLeft = (hFL + hRL) * 0.5;
    const hRight = (hFR + hRR) * 0.5;

    const avg4 = (hFL + hFR + hRL + hRR) * 0.25;
    const targetGroundY = Math.max(avg4, hCenter) + 0.03;
    position.y = THREE.MathUtils.damp(position.y, targetGroundY, 15, dt);

    const terrainPitch = Math.atan2(hFront - hRear, sampleFwd + sampleRear);
    const terrainRoll = Math.atan2(hLeft - hRight, sampleSide * 2);
    const isOffRoad = !isOnAsphaltSurface(nextX, nextZ);
    const targetBounce = computeOffRoadBounce(
      distanceTraveled,
      isOffRoad,
      speed,
      physicsSpec
    );
    bounceOffset = THREE.MathUtils.damp(bounceOffset, targetBounce, 14, dt);

    computeVehiclePitchAndRoll(
      prevSpeed,
      speed,
      dt,
      currentSteer,
      physicsSpec,
      _tiltRes
    );
    const targetVisualPitch = -_tiltRes.targetPitch + targetBounce * 0.35;

    terrainPitchState = THREE.MathUtils.damp(terrainPitchState, terrainPitch, 12, dt);
    terrainRollState = THREE.MathUtils.damp(terrainRollState, terrainRoll, 12, dt);
    pitchTilt = THREE.MathUtils.damp(pitchTilt, targetVisualPitch, 10, dt);
    rollTilt = THREE.MathUtils.damp(rollTilt, _tiltRes.targetRoll, 10, dt);

    // Wheel / Road Wheel rotation
    wheelSpin -= (speed * dt) / wheelRadius;
    for (let w = 0; w < wheelSpinGroups.length; w++) {
      wheelSpinGroups[w].rotation.x = wheelSpin;
    }

    // Live Dashboard Speedometer + Wipers + Shifter
    const speedKmh = Math.abs(speed) * 3.6;
    const speedRatio = THREE.MathUtils.clamp(speedKmh / (isTank ? 58 : 100), 0, 1);
    speedoNeedlePivot.rotation.z = THREE.MathUtils.lerp(2.2, -2.2, speedRatio);

    if (!isTank) {
      shifterPivot.rotation.x = speed < -0.3 ? -0.2 : 0.08 + speedRatio * 0.14;
      const wiperJitter = Math.abs(speed) > 2 ? Math.sin(input.elapsed * 15) * 0.01 : 0;
      if (wiperPivots.length >= 2) {
        wiperPivots[0].rotation.z = wiperJitter;
        wiperPivots[1].rotation.z = -wiperJitter;
      }
    }

    // Live brake light intensity, flexible radio antennas, and dust/exhaust plumes
    const braking =
      (input.isPlayerControlled && input.brakeInput > 0.1) || speed < -0.5;
    brakeLightMat.emissiveIntensity = braking ? 2.6 : lightsOn ? 0.55 : 0.14;
    const accel = dt > 1e-4 ? (speed - prevSpeed) / dt : 0;
    for (let i = 0; i < antennas.length; i++) {
      antennas[i].update(dt, input.elapsed, accel, currentSteer, speed);
    }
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
    tankGlbDisposed = true;
    abramsGlb?.dispose();
    abramsGlb = null;
    dustSystem.dispose();
    geometries.forEach((g) => g.dispose());
    materials.forEach((m) => m.dispose());
    textures.forEach((t) => t.dispose());
    if (sharedRes) {
      sharedRes.refCount--;
      if (sharedRes.refCount <= 0) {
        sharedRes.materials.forEach((m) => m.dispose());
        sharedRes.textures.forEach((t) => t.dispose());
        if (texSet) heavyResourceCache.delete(texSet);
      }
    }
  };

  const getDroneLaunchTransform = (
    outPos: THREE.Vector3,
    outDir: THREE.Vector3,
    outQuat: THREE.Quaternion
  ) => {
    root.updateMatrixWorld(true);
    if (droneLaunchRailOrigin && droneLaunchRailDirHelper) {
      droneLaunchRailOrigin.getWorldPosition(outPos);
      droneLaunchRailDirHelper.getWorldPosition(outDir);
      outDir.sub(outPos).normalize();
      droneLaunchRailOrigin.getWorldQuaternion(outQuat);
    } else {
      outPos.set(position.x, position.y + 3.2, position.z);
      outDir.set(-Math.sin(yaw) * 0.85, 0.52, -Math.cos(yaw) * 0.85).normalize();
      outQuat.setFromAxisAngle(_upAxis, yaw);
    }
  };

  const setDroneRackLoaded = (loaded: boolean) => {
    if (dockedDroneModel) {
      dockedDroneModel.group.visible = loaded;
    }
  };

  const displayName =
    config.kind === 'tank'
      ? 'دبابة Abrams M1A2 120mm'
      : config.kind === 'tanker'
        ? 'ناقلة الوقود المدرعة'
        : config.kind === 'drone_truck'
          ? 'منصة HIMARS للمسيرات'
          : 'شاحنة FMTV التكتيكية';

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
    const minSafeY = driveableHeightAt(position.x, position.z) + 0.03;
    position.y = Math.max(minSafeY, THREE.MathUtils.lerp(position.y, state.y, alpha));
    position.z = THREE.MathUtils.lerp(position.z, state.z, alpha);
    const diff = Math.atan2(Math.sin(state.yaw - yaw), Math.cos(state.yaw - yaw));
    yaw += diff * alpha;
    speed = state.speed;
    steerAngle = THREE.MathUtils.damp(steerAngle, state.steerAngle, 12, dt);
    currentSteer = -steerAngle / physicsSpec.frontWheelMaxRad;
    if (lightsOn !== state.lightsOn) setLights(state.lightsOn);
    isManned = state.manned;
    driverInteriorHandsGroup.visible = false;
    chaseDriverGroup.visible = !isTank && state.manned;
    if (isTank) {
      syncTankCameraPartVisibility(false);
      if (typeof state.turretYaw === 'number' && Number.isFinite(state.turretYaw)) {
        const tDiff = Math.atan2(
          Math.sin(state.turretYaw - turretYawPivot.rotation.y),
          Math.cos(state.turretYaw - turretYawPivot.rotation.y)
        );
        turretYawPivot.rotation.y += tDiff * alpha;
      }
      if (typeof state.gunPitch === 'number' && Number.isFinite(state.gunPitch)) {
        gunPitchPivot.rotation.x = THREE.MathUtils.damp(
          gunPitchPivot.rotation.x,
          THREE.MathUtils.clamp(
            state.gunPitch,
            THREE.MathUtils.degToRad(-8),
            THREE.MathUtils.degToRad(20)
          ),
          12,
          dt
        );
      }
    } else {
      steeringWheelPivot.rotation.z =
        (steerAngle / physicsSpec.frontWheelMaxRad) * physicsSpec.steeringWheelMaxRad;
      for (let i = 0; i < frontSteerPivots.length; i++) {
        frontSteerPivots[i].rotation.y = steerAngle;
      }
    }
    if (isDroneTruck) {
      radarDishPivot.rotation.y += dt * 1.75;
    }
    wheelSpin -= (speed * dt) / wheelRadius;
    for (let w = 0; w < wheelSpinGroups.length; w++) {
      wheelSpinGroups[w].rotation.x = wheelSpin;
    }
    syncTransform();
  };

  const setDestroyedState = (destroyed: boolean) => {
    root.visible = !destroyed;
    if (destroyed) {
      isManned = false;
      speed = 0;
      dustSystem.reset();
      chaseDriverGroup.visible = false;
      driverInteriorHandsGroup.visible = false;
      if (isTank) syncTankCameraPartVisibility(false);
      colliderBox.center.set(position.x, -500, position.z);
    } else {
      idleSettled = false;
      syncTransform();
    }
  };

  return {
    id: config.id,
    kind: config.kind,
    displayName,
    weaponType: isTank ? 'cannon' : 'none',
    collisionRadius,
    halfW: halfW + 0.12,
    halfD: halfD + 0.12,
    exitOffset,
    chaseDist: isTank ? 11.5 : 9.4,
    chaseHeight: isTank ? 4.5 : 3.55,
    root,
    driverCamMount,
    gunnerCamMount: isTank ? gunnerCamMount : undefined,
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
      return turretYawPivot.rotation.y;
    },
    get gunPitch() {
      return gunPitchPivot.rotation.x;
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
    isGlbReady: isTank ? () => Boolean(abramsGlb) : undefined,
    consumeMgRound,
    getDroneLaunchTransform: isDroneTruck ? getDroneLaunchTransform : undefined,
    setDroneRackLoaded: isDroneTruck ? setDroneRackLoaded : undefined,
    triggerDroneLaunchWarning: isDroneTruck ? triggerDroneLaunchWarning : undefined,
    update,
    applyRemoteState,
    setDestroyedState,
    stopImmediately,
    setPose,
    resetToHome,
    dispose,
  };
}
