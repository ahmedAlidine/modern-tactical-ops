import * as THREE from 'three';
import { BAZOOKA_RELOAD_DURATION_SEC } from '../multiplayer/roomLogic';
import {
  WeaponCamo,
  WeaponClassId,
  WeaponId,
  WeaponOptic,
} from '../types/controls';
import {
  instantiateHostedWeapon,
  preloadHostedWeapons,
  subscribeHostedWeaponsReady,
} from './hostedWeapons';
import { createM4A1Carbine, M4A1_CARBINE_DIMENSIONS } from './m4a1Carbine';
import { createAK47Rifle, AK47_RIFLE_DIMENSIONS } from './ak47Rifle';
export const REAL_WORLD_WEAPON_LENGTH_M: Readonly<Record<WeaponId, number>> = {
  m9: 0.22,
  mini_uzi: 0.47,
  thompson: 0.68,
  groza: 0.72,
  m1garand: 0.84,
  scarl: 0.85,
  g36: 0.72,
  ak47: 0.88,
  an94: 0.94,
  m14: 1.12,
  m1873: 0.95,
  m1014: 1.01,
  mg42: 1.04,
  kar98_bolt: 1.11,
  m24: 1.09,
  awp: 1.18,
  kar98k: 1.45,
  bazooka: 1.35,
  at4: 1.02,
  jokr: 1.2,
};

interface PackWeaponArticulatedParts {
  rpgWarheadGroup: THREE.Group | null;
  magGroup: THREE.Group | null;
}

interface NormalizedWeaponTemplate {
  lengthM: number;
  muzzlePos: THREE.Vector3;
  ejectionPos: THREE.Vector3;
  topRailY: number;
  topRailZ: number;
  rightGripPos: THREE.Vector3;
  leftGripPos: THREE.Vector3;
}

function createGunmetalTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#262b32';
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 950; i++) {
    const x = (i * 97) % 256;
    const y = (i * 53) % 256;
    const bright = i % 3 === 0;
    ctx.fillStyle = bright
      ? 'rgba(145, 158, 174, 0.09)'
      : 'rgba(10, 12, 16, 0.18)';
    ctx.fillRect(x, y, 6 + (i % 14), 1.4);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  return tex;
}

export interface WeaponSpec {
  id: WeaponId;
  nameAr: string;
  caliberLabel: string;
  weaponClass: WeaponClassId;
  damageStat: number;
  rangeStat: number;
  maxAmmo: number;
  fireInterval: number;
  reloadDuration: number;
  fireMode: 'auto' | 'semi';
  leftGripMode: 'vertical' | 'underbarrel';
  speedMultiplier: number;
  pellets?: number;
  spreadRad?: number;
}

export const WEAPON_CATALOG_ORDER: readonly WeaponId[] = [
  'ak47',
  'jokr',
  'at4',
  'bazooka',
  'm1garand',
  'scarl',
  'an94',
  'g36',
  'groza',
  'm14',
  'mg42',
  'kar98k',
  'awp',
  'm24',
  'kar98_bolt',
  'm1014',
  'm1873',
];

/**
 * Visual-only forward barrel offsets (meters along local -Z barrel axis)
 * applied to `gunPivot` when bone-mounted so weapon meshes sit accurately
 * without altering any hand, wrist, IK, or bone animation.
 */
export const BONE_MOUNTED_WEAPON_FORWARD_OFFSET_M: Readonly<
  Partial<Record<WeaponId, number>>
> = Object.freeze({});

export const BONE_MOUNTED_WEAPON_RIGHT_OFFSET_M: Readonly<
  Partial<Record<WeaponId, number>>
> = Object.freeze({});

export function getBoneMountedWeaponForwardOffsetM(weaponId: WeaponId): number {
  return BONE_MOUNTED_WEAPON_FORWARD_OFFSET_M[weaponId] ?? 0;
}

export function getBoneMountedWeaponRightOffsetM(weaponId: WeaponId): number {
  return BONE_MOUNTED_WEAPON_RIGHT_OFFSET_M[weaponId] ?? 0;
}

export const WEAPON_SPECS: Record<WeaponId, WeaponSpec> = {
  m1garand: {
    id: 'm1garand',
    nameAr: 'M4A1 التكتيكية',
    caliberLabel: '5.56mm NATO · بندقية هجوم',
    weaponClass: 'ar',
    damageStat: 70,
    rangeStat: 74,
    maxAmmo: 30,
    fireInterval: 60 / 650,
    reloadDuration: 2.85,
    fireMode: 'auto',
    leftGripMode: 'underbarrel',
    speedMultiplier: 1.0,
  },
  ak47: {
    id: 'ak47',
    nameAr: 'AK-47 كلاشينكوف',
    caliberLabel: '7.62×39mm · بندقية هجوم',
    weaponClass: 'ar',
    damageStat: 78,
    rangeStat: 70,
    maxAmmo: 30,
    fireInterval: 0.1,
    reloadDuration: 2.95,
    fireMode: 'auto',
    leftGripMode: 'underbarrel',
    speedMultiplier: 0.99,
  },
  scarl: {
    id: 'scarl',
    nameAr: 'SCAR-L التكتيكية',
    caliberLabel: '5.56mm NATO · دقة عالية',
    weaponClass: 'ar',
    damageStat: 73,
    rangeStat: 78,
    maxAmmo: 30,
    fireInterval: 60 / 650,
    reloadDuration: 2.85,
    fireMode: 'auto',
    leftGripMode: 'vertical',
    speedMultiplier: 1.0,
  },
  an94: {
    id: 'an94',
    nameAr: 'AN-94 أباكان',
    caliberLabel: '5.45×39mm · معدل سريع',
    weaponClass: 'ar',
    damageStat: 71,
    rangeStat: 76,
    maxAmmo: 30,
    fireInterval: 0.084,
    reloadDuration: 2.9,
    fireMode: 'auto',
    leftGripMode: 'underbarrel',
    speedMultiplier: 1.0,
  },
  g36: {
    id: 'g36',
    nameAr: 'G36C',
    caliberLabel: '5.56mm NATO · قتال قريب',
    weaponClass: 'ar',
    damageStat: 68,
    rangeStat: 71,
    maxAmmo: 30,
    fireInterval: 0.086,
    reloadDuration: 2.75,
    fireMode: 'auto',
    leftGripMode: 'vertical',
    speedMultiplier: 1.02,
  },
  groza: {
    id: 'groza',
    nameAr: 'OTs-14 Groza',
    caliberLabel: '7.62×39mm · بولباب مدمج',
    weaponClass: 'ar',
    damageStat: 76,
    rangeStat: 68,
    maxAmmo: 30,
    fireInterval: 0.088,
    reloadDuration: 2.85,
    fireMode: 'auto',
    leftGripMode: 'vertical',
    speedMultiplier: 1.02,
  },
  m14: {
    id: 'm14',
    nameAr: 'M14 EBR',
    caliberLabel: '7.62×51mm NATO · بندقية قناص تكتيكية',
    weaponClass: 'dmr',
    damageStat: 84,
    rangeStat: 88,
    maxAmmo: 20,
    fireInterval: 0.22,
    reloadDuration: 3.05,
    fireMode: 'semi',
    leftGripMode: 'underbarrel',
    speedMultiplier: 0.96,
  },
  thompson: {
    id: 'thompson',
    nameAr: 'MP5 SD التكتيكي',
    caliberLabel: '9×19mm كاتم صوت · رشاش خفيف',
    weaponClass: 'smg',
    damageStat: 56,
    rangeStat: 54,
    maxAmmo: 30,
    fireInterval: 0.068,
    reloadDuration: 2.55,
    fireMode: 'auto',
    leftGripMode: 'underbarrel',
    speedMultiplier: 1.08,
  },
  mini_uzi: {
    id: 'mini_uzi',
    nameAr: 'Mini Uzi',
    caliberLabel: '9×19mm · رشاش خفيف سريع',
    weaponClass: 'smg',
    damageStat: 52,
    rangeStat: 45,
    maxAmmo: 32,
    fireInterval: 0.058,
    reloadDuration: 2.45,
    fireMode: 'auto',
    leftGripMode: 'vertical',
    speedMultiplier: 1.1,
  },
  mg42: {
    id: 'mg42',
    nameAr: 'M249 SAW الثقيل',
    caliberLabel: '5.56mm NATO · شريط 100 طلقة',
    weaponClass: 'lmg',
    damageStat: 74,
    rangeStat: 76,
    maxAmmo: 100,
    fireInterval: 0.065,
    reloadDuration: 3.8,
    fireMode: 'auto',
    leftGripMode: 'underbarrel',
    speedMultiplier: 0.85,
  },
  kar98k: {
    id: 'kar98k',
    nameAr: 'Barrett M82 .50 BMG',
    caliberLabel: '.50 BMG · مضاد عتاد قنص 8x',
    weaponClass: 'sniper',
    damageStat: 98,
    rangeStat: 99,
    maxAmmo: 10,
    fireInterval: 0.85,
    reloadDuration: 3.4,
    fireMode: 'semi',
    leftGripMode: 'underbarrel',
    speedMultiplier: 0.88,
  },
  awp: {
    id: 'awp',
    nameAr: 'AWP .338 Lapua',
    caliberLabel: '.338 Lapua · قنص بعيد 8x',
    weaponClass: 'sniper',
    damageStat: 96,
    rangeStat: 98,
    maxAmmo: 5,
    fireInterval: 1.05,
    reloadDuration: 3.25,
    fireMode: 'semi',
    leftGripMode: 'underbarrel',
    speedMultiplier: 0.91,
  },
  m24: {
    id: 'm24',
    nameAr: 'M24 SWS',
    caliberLabel: '7.62×51mm NATO · قنص 8x',
    weaponClass: 'sniper',
    damageStat: 92,
    rangeStat: 94,
    maxAmmo: 5,
    fireInterval: 0.95,
    reloadDuration: 3.2,
    fireMode: 'semi',
    leftGripMode: 'underbarrel',
    speedMultiplier: 0.92,
  },
  kar98_bolt: {
    id: 'kar98_bolt',
    nameAr: 'Kar98k',
    caliberLabel: '7.92×57mm · قنص كلاسيكي 8x',
    weaponClass: 'sniper',
    damageStat: 93,
    rangeStat: 92,
    maxAmmo: 5,
    fireInterval: 1.0,
    reloadDuration: 3.15,
    fireMode: 'semi',
    leftGripMode: 'underbarrel',
    speedMultiplier: 0.93,
  },
  m1014: {
    id: 'm1014',
    nameAr: 'M1014 التكتيكي',
    caliberLabel: '12 Gauge Buckshot · شوزن آلي',
    weaponClass: 'shotgun',
    damageStat: 88,
    rangeStat: 36,
    maxAmmo: 8,
    fireInterval: 0.34,
    reloadDuration: 2.3,
    fireMode: 'semi',
    leftGripMode: 'underbarrel',
    speedMultiplier: 1.01,
    pellets: 8,
    spreadRad: 0.052,
  },
  m1873: {
    id: 'm1873',
    nameAr: 'M1873 رافعة',
    caliberLabel: '12 Gauge · شوزن قصير',
    weaponClass: 'shotgun',
    damageStat: 90,
    rangeStat: 32,
    maxAmmo: 6,
    fireInterval: 0.56,
    reloadDuration: 2.1,
    fireMode: 'semi',
    leftGripMode: 'underbarrel',
    speedMultiplier: 1.04,
    pellets: 8,
    spreadRad: 0.062,
  },
  m9: {
    id: 'm9',
    nameAr: 'Beretta M9',
    caliberLabel: '9×19mm NATO · مسدس قياسي',
    weaponClass: 'pistol',
    damageStat: 52,
    rangeStat: 44,
    maxAmmo: 15,
    fireInterval: 0.16,
    reloadDuration: 2.15,
    fireMode: 'semi',
    leftGripMode: 'vertical',
    speedMultiplier: 1.1,
  },
  bazooka: {
    id: 'bazooka',
    nameAr: 'RPG-7',
    caliberLabel: '85mm HEAT · قاذف صواريخ',
    weaponClass: 'launcher',
    damageStat: 100,
    rangeStat: 78,
    maxAmmo: 1,
    fireInterval: 0.9,
    reloadDuration: BAZOOKA_RELOAD_DURATION_SEC,
    fireMode: 'semi',
    leftGripMode: 'vertical',
    speedMultiplier: 0.88,
  },
  at4: {
    id: 'at4',
    nameAr: 'قاذف AT4',
    caliberLabel: '84mm HEAT · قاذف مضاد للدروع',
    weaponClass: 'launcher',
    damageStat: 100,
    rangeStat: 76,
    maxAmmo: 1,
    fireInterval: 0.9,
    reloadDuration: BAZOOKA_RELOAD_DURATION_SEC,
    fireMode: 'semi',
    leftGripMode: 'vertical',
    speedMultiplier: 0.9,
  },
  jokr: {
    id: 'jokr',
    nameAr: 'JOKR / FGM-148 Javelin',
    caliberLabel: '127mm · قفل حراري CLU',
    weaponClass: 'launcher',
    damageStat: 100,
    rangeStat: 95,
    maxAmmo: 1,
    fireInterval: 1.0,
    reloadDuration: 3.2,
    fireMode: 'semi',
    leftGripMode: 'vertical',
    speedMultiplier: 0.86,
  },
};

export interface WeaponReloadPose {
  active: boolean;
  weaponOffset: THREE.Vector3;
  weaponRotOffset: THREE.Euler;
  pouchPullBlend: number;
  pouchLocalOffset: THREE.Vector3;
  leftGripSlapPose: boolean;
  leftGripFlatBlend: number;
}

export interface WeaponsViewmodel {
  root: THREE.Group;
  worldFxGroup: THREE.Group;
  muzzlePoint: THREE.Object3D;
  ejectionPoint: THREE.Object3D;
  rightGripTarget: THREE.Object3D;
  leftGripTarget: THREE.Object3D;
  setActiveWeapon: (weaponId: WeaponId) => void;
  getActiveWeapon: () => WeaponId;
  getLeftGripMode: () => 'vertical' | 'underbarrel';
  getSightLocalOffset: (out: THREE.Vector3) => THREE.Vector3;
  getAdsLocalPos: (out: THREE.Vector3) => THREE.Vector3;
  getRightGripLocalOffset: (out: THREE.Vector3) => THREE.Vector3;
  getLeftGripLocalOffset: (out: THREE.Vector3) => THREE.Vector3;
  getReloadPose: () => WeaponReloadPose;
  setBoneMounted: (mounted: boolean) => void;
  isBoneMounted: () => boolean;
  getVisualRevision: () => number;
  getActiveWeaponLengthM: () => number;
  isBazookaRocketLoaded: () => boolean;
  isJokrTubeSpent: () => boolean;
  syncAmmoState: (weaponId: WeaponId, ammo: number) => void;
  triggerShotVisuals: (isLastRound?: boolean) => void;
  setCustomization: (camo: WeaponCamo, optic: WeaponOptic) => void;
  update: (
    delta: number,
    elapsed: number,
    moveSpeedNorm: number,
    isGrounded: boolean,
    isSprinting: boolean,
    aimBlend: number,
    reloadProgress: number | null,
    stridePhase?: number,
    lobbyStance?: boolean,
    reloadRoundsToLoad?: number,
    floorY?: number
  ) => void;
  dispose: () => void;
}

export function createWeaponsViewmodel(): WeaponsViewmodel {
  const root = new THREE.Group();
  const worldFxGroup = new THREE.Group();
  worldFxGroup.userData.ignoreRaycast = true;
  const gunPivot = new THREE.Group();
  root.add(gunPivot);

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

  const gunmetalTex = createGunmetalTexture();
  textures.push(gunmetalTex);

  // Calibrated Tactical Metallic & Polymer PBR Materials (roughness=0.32, metalness=0.72 on weapon steel)
  const gunmetalMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: gunmetalTex,
      color: 0x454d59,
      roughness: 0.32,
      metalness: 0.72,
      transparent: false,
      opacity: 1.0,
      depthWrite: true,
      depthTest: true,
    })
  );

  const darkAnodizedMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x242932,
      roughness: 0.32,
      metalness: 0.72,
      transparent: false,
      opacity: 1.0,
      depthWrite: true,
      depthTest: true,
    })
  );

  const mattePolymerMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x242930,
      roughness: 0.78,
      metalness: 0.08,
      transparent: false,
      opacity: 1.0,
      depthWrite: true,
      depthTest: true,
    })
  );

  const rubberGripMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x181c22,
      roughness: 0.84,
      metalness: 0.04,
      transparent: false,
      opacity: 1.0,
      depthWrite: true,
      depthTest: true,
    })
  );

  const chromeBoltMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x9aa4b2,
      roughness: 0.32,
      metalness: 0.72,
      transparent: false,
      opacity: 1.0,
      depthWrite: true,
      depthTest: true,
    })
  );

  const brassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd4a44a,
      roughness: 0.32,
      metalness: 0.72,
      transparent: false,
      opacity: 1.0,
      depthWrite: true,
      depthTest: true,
    })
  );

  const copperBulletMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xb87333,
      roughness: 0.32,
      metalness: 0.72,
    })
  );

  const oliveDrabMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x4b5539,
      roughness: 0.38,
      metalness: 0.65,
    })
  );

  const woodShieldMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x7a4b27,
      roughness: 0.78,
      metalness: 0.04,
    })
  );

  const weaponGroup = new THREE.Group();
  gunPivot.add(weaponGroup);

  const addPicatinnyTeeth = (
    parent: THREE.Group,
    cx: number,
    cy: number,
    zStart: number,
    zEnd: number,
    step: number,
    width: number
  ) => {
    const dir = zEnd < zStart ? -1 : 1;
    const count = Math.floor(Math.abs(zEnd - zStart) / step);
    const toothGeo = trackGeo(new THREE.BoxGeometry(width, 0.004, step * 0.52));
    for (let i = 0; i <= count; i++) {
      const tooth = new THREE.Mesh(toothGeo, darkAnodizedMat);
      tooth.position.set(cx, cy, zStart + dir * i * step);
      parent.add(tooth);
    }
  };

  // =========================================================================
  // WEAPON 1: HK MP5 SD TACTICAL (Real 1:1 Length: 68 cm = 0.68 m)
  // Rear Buttpad (+0.24) -> Front Suppressor Tip (-0.44) => Total = 0.68 m
  // =========================================================================
  const thompsonGroup = new THREE.Group();
  weaponGroup.add(thompsonGroup);

  // Stamped H&K Upper Receiver & Cocking Tube
  const mp5Upper = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.017, 0.017, 0.27, 14)),
    gunmetalMat
  );
  mp5Upper.rotation.x = Math.PI / 2;
  mp5Upper.position.set(0, 0.024, -0.025);
  thompsonGroup.add(mp5Upper);

  const mp5MidRec = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.036, 0.036, 0.22)),
    gunmetalMat
  );
  mp5MidRec.position.set(0, 0.012, -0.005);
  thompsonGroup.add(mp5MidRec);

  const mp5Lower = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.034, 0.024, 0.18)),
    mattePolymerMat
  );
  mp5Lower.position.set(0, -0.012, 0.012);
  thompsonGroup.add(mp5Lower);

  // Bolt & Left-Front H&K Charging Handle
  const tBoltGroup = new THREE.Group();
  const mp5BoltFace = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.012, 0.015, 0.05)),
    chromeBoltMat
  );
  mp5BoltFace.position.set(0.014, 0.018, -0.025);
  const mp5CockHandle = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.005, 0.006, 0.026, 8)),
    darkAnodizedMat
  );
  mp5CockHandle.rotation.z = Math.PI / 2;
  mp5CockHandle.position.set(-0.022, 0.03, -0.145);
  tBoltGroup.add(mp5BoltFace, mp5CockHandle);
  thompsonGroup.add(tBoltGroup);

  // MP5 Collapsible/Tactical Polymer Stock (+0.105 to +0.24)
  const mp5StockBarL = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.006, 0.01, 0.13)),
    gunmetalMat
  );
  mp5StockBarL.position.set(-0.017, 0.004, 0.165);
  const mp5StockBarR = mp5StockBarL.clone();
  mp5StockBarR.position.x = 0.017;
  const mp5ButtPad = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.038, 0.095, 0.022)),
    rubberGripMat
  );
  mp5ButtPad.position.set(0, -0.022, 0.229);
  thompsonGroup.add(mp5StockBarL, mp5StockBarR, mp5ButtPad);

  // Navy Ergonomic Pistol Grip + Trigger Guard
  const tRearGrip = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.028, 0.088, 0.036)),
    rubberGripMat
  );
  tRearGrip.position.set(0, -0.056, 0.072);
  tRearGrip.rotation.x = -0.32;
  const tGuard = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.012, 0.004, 0.044)),
    mattePolymerMat
  );
  tGuard.position.set(0, -0.04, 0.028);
  const tTrigger = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.004, 0.02, 0.006)),
    gunmetalMat
  );
  tTrigger.position.set(0, -0.028, 0.03);
  tTrigger.rotation.x = 0.28;
  thompsonGroup.add(tRearGrip, tGuard, tTrigger);

  // Signature Curved 9mm MP5 Magazine (animated drop via drumGroup)
  const drumPivot = new THREE.Group();
  drumPivot.position.set(0, -0.018, -0.055);
  thompsonGroup.add(drumPivot);
  const drumGroup = new THREE.Group();
  drumPivot.add(drumGroup);

  const mp5MagTop = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.022, 0.074, 0.032)),
    darkAnodizedMat
  );
  mp5MagTop.position.set(0, -0.035, 0);
  mp5MagTop.rotation.x = 0.16;
  const mp5MagMid = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.022, 0.076, 0.032)),
    gunmetalMat
  );
  mp5MagMid.position.set(0, -0.102, -0.02);
  mp5MagMid.rotation.x = 0.36;
  const mp5MagTip = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.023, 0.012, 0.034)),
    rubberGripMat
  );
  mp5MagTip.position.set(0, -0.14, -0.034);
  mp5MagTip.rotation.x = 0.38;
  drumGroup.add(mp5MagTop, mp5MagMid, mp5MagTip);

  // Ribbed SD Forearm + Tactical Cylindrical Suppressor (-0.15 to -0.44)
  const sdHandguard = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.023, 0.023, 0.145, 16)),
    rubberGripMat
  );
  sdHandguard.rotation.x = Math.PI / 2;
  sdHandguard.position.set(0, 0.014, -0.19);
  thompsonGroup.add(sdHandguard);

  const sdSuppressor = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.0195, 0.0195, 0.21, 18)),
    darkAnodizedMat
  );
  sdSuppressor.rotation.x = Math.PI / 2;
  sdSuppressor.position.set(0, 0.016, -0.335);
  const sdFrontCap = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.017, 0.0195, 0.014, 18)),
    gunmetalMat
  );
  sdFrontCap.rotation.x = Math.PI / 2;
  sdFrontCap.position.set(0, 0.016, -0.433);
  thompsonGroup.add(sdSuppressor, sdFrontCap);

  // Top Picatinny Rail & H&K Drum Sights
  const mp5TopRail = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.021, 0.008, 0.14)),
    darkAnodizedMat
  );
  mp5TopRail.position.set(0, 0.044, -0.01);
  addPicatinnyTeeth(thompsonGroup, 0, 0.049, 0.055, -0.075, 0.011, 0.02);
  const mp5FrontHood = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.0095, 0.0095, 0.02, 12, 1, true)),
    darkAnodizedMat
  );
  mp5FrontHood.rotation.x = Math.PI / 2;
  mp5FrontHood.position.set(0, 0.046, -0.22);
  const mp5RearDrum = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.0085, 0.0085, 0.016, 10)),
    darkAnodizedMat
  );
  mp5RearDrum.position.set(0, 0.048, 0.078);
  thompsonGroup.add(mp5TopRail, mp5FrontHood, mp5RearDrum);

  // =========================================================================
  // WEAPON 2: M4A1 5.56mm CARBINE (Blueprint-Matched: 840 mm, Scale 1.0)
  // Buttstock Shoulder Anchor (+0.280) -> A2 Birdcage Flash Hider (-0.555)
  // Right Hand Primary Grip Pivot at exact (0, 0, 0)
  // =========================================================================
  const m4a1Rig = createM4A1Carbine({ name: 'M4A1Carbine' });
  const garandGroup = m4a1Rig.root;
  garandGroup.visible = false;
  weaponGroup.add(garandGroup);

  const gBoltGroup = m4a1Rig.boltGroup;
  const gMagGroup = m4a1Rig.magGroup;
  const eotechGroup = m4a1Rig.carryHandleGroup;

  // =========================================================================
  // WEAPON 2B: AK-47 7.62×39mm ASSAULT RIFLE (Blueprint Rev 1.5: 880 mm, 1:1)
  // Buttstock Pad (+0.265) -> Slant Muzzle Brake (-0.615)
  // RightGrip Socket (Pistol Grip Pivot) at exact (0, 0, 0)
  // LeftGrip Socket (Wooden Handguard Support Zone) at (-0.012, 0.052, -0.255)
  // =========================================================================
  const ak47Rig = createAK47Rifle({ name: 'AK47Rifle' });
  const ak47Group = ak47Rig.root;
  ak47Group.visible = false;
  weaponGroup.add(ak47Group);
  const akBoltGroup = ak47Rig.boltGroup;
  const akMagGroup = ak47Rig.magGroup;

  // Unused dummy legacy nodes removed cleanly; keep bolt blowback variable clean

  // =========================================================================
  // WEAPON 3: BARRETT M82 .50 BMG SNIPER RIFLE (Real 1:1 Length: 145 cm = 1.45 m)
  // Heavy Buttstock (+0.37) -> Arrowhead Muzzle Brake (-1.08) => Total = 1.45 m
  // =========================================================================
  const kar98kGroup = new THREE.Group();
  kar98kGroup.visible = false;
  weaponGroup.add(kar98kGroup);

  // Heavy Stamped Steel Upper & Lower M82 Receiver (+0.35 to -0.24)
  const kUpperRec = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.056, 0.056, 0.6)),
    gunmetalMat
  );
  kUpperRec.position.set(0, 0.022, 0.055);
  const kLowerRec = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.052, 0.042, 0.56)),
    darkAnodizedMat
  );
  kLowerRec.position.set(0, -0.022, 0.075);
  kar98kGroup.add(kUpperRec, kLowerRec);

  // Thick Rubber Buttpad & Rear Monopod
  const kButtPlate = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.058, 0.118, 0.026)),
    rubberGripMat
  );
  kButtPlate.position.set(0, -0.012, 0.362);
  const kRearMonopod = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.012, 0.014, 0.065, 10)),
    darkAnodizedMat
  );
  kRearMonopod.position.set(0, -0.068, 0.31);
  kar98kGroup.add(kButtPlate, kRearMonopod);

  // Carry Handle on Right Side & Reciprocating Heavy Bolt Carrier
  const kBoltGroup = new THREE.Group();
  const kBoltCarrier = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.016, 0.026, 0.12)),
    chromeBoltMat
  );
  kBoltCarrier.position.set(0.026, 0.022, 0.02);
  const kBoltHandlePivot = new THREE.Group();
  kBoltHandlePivot.position.set(0.032, 0.02, 0.04);
  const kBoltHandle = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.005, 0.005, 0.044, 8)),
    darkAnodizedMat
  );
  kBoltHandle.rotation.z = Math.PI * 0.35;
  kBoltHandle.position.set(0.018, -0.006, 0);
  kBoltHandlePivot.add(kBoltHandle);
  kBoltGroup.add(kBoltCarrier, kBoltHandlePivot);
  kar98kGroup.add(kBoltGroup);

  // Pistol Grip & Trigger Guard
  const kPistolGrip = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.032, 0.095, 0.042)),
    rubberGripMat
  );
  kPistolGrip.position.set(0, -0.064, 0.145);
  kPistolGrip.rotation.x = -0.3;
  kar98kGroup.add(kPistolGrip);

  // Large .50 BMG 10-Round Box Magazine (drops via kMagGroup)
  const kMagGroup = new THREE.Group();
  kMagGroup.position.set(0, -0.038, -0.035);
  const kBoxMag = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.044, 0.135, 0.145)),
    gunmetalMat
  );
  kBoxMag.position.set(0, -0.06, -0.01);
  kBoxMag.rotation.x = 0.08;
  const kMagBase = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.048, 0.012, 0.15)),
    darkAnodizedMat
  );
  kMagBase.position.set(0, -0.126, -0.015);
  kMagBase.rotation.x = 0.08;
  kMagGroup.add(kBoxMag, kMagBase);
  kar98kGroup.add(kMagGroup);

  // Heavy Fluted 29" Barrel (-0.24 to -0.96) + Folded Front Bipod
  const kBarrel = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.0145, 0.0185, 0.72, 14)),
    gunmetalMat
  );
  kBarrel.rotation.x = Math.PI / 2;
  kBarrel.position.set(0, 0.022, -0.6);
  const kBarrelSpringTube = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.022, 0.022, 0.16, 14)),
    darkAnodizedMat
  );
  kBarrelSpringTube.rotation.x = Math.PI / 2;
  kBarrelSpringTube.position.set(0, 0.022, -0.31);
  kar98kGroup.add(kBarrel, kBarrelSpringTube);

  for (const bx of [-0.034, 0.034]) {
    const kBipodLeg = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.007, 0.007, 0.25, 8)),
      darkAnodizedMat
    );
    kBipodLeg.rotation.x = Math.PI / 2;
    kBipodLeg.position.set(bx, -0.025, -0.44);
    kar98kGroup.add(kBipodLeg);
  }

  // Signature Large Rectangular Arrowhead Muzzle Brake (-0.96 to -1.08)
  const kMuzzleBrake = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.092, 0.052, 0.125)),
    darkAnodizedMat
  );
  kMuzzleBrake.position.set(0, 0.022, -1.022);
  const kBrakePortL = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.096, 0.028, 0.032)),
    gunmetalMat
  );
  kBrakePortL.position.set(0, 0.022, -1.0);
  const kBrakePortF = kBrakePortL.clone();
  kBrakePortF.position.z = -1.044;
  kar98kGroup.add(kMuzzleBrake, kBrakePortL, kBrakePortF);

  // Full Top Picatinny Rail + Long Tactical 8x Sniper Scope
  const kTopRail = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.024, 0.01, 0.44)),
    darkAnodizedMat
  );
  kTopRail.position.set(0, 0.054, -0.01);
  kar98kGroup.add(kTopRail);
  addPicatinnyTeeth(kar98kGroup, 0, 0.06, 0.2, -0.22, 0.014, 0.022);

  for (const rz of [-0.085, 0.055]) {
    const kRing = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.034, 0.036, 0.022)),
      darkAnodizedMat
    );
    kRing.position.set(0, 0.078, rz);
    kar98kGroup.add(kRing);
  }
  const kScopeTube = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.0185, 0.0185, 0.34, 16)),
    darkAnodizedMat
  );
  kScopeTube.rotation.x = Math.PI / 2;
  kScopeTube.position.set(0, 0.094, -0.02);
  const kScopeBellFront = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.032, 0.0185, 0.095, 18)),
    gunmetalMat
  );
  kScopeBellFront.rotation.x = Math.PI / 2;
  kScopeBellFront.position.set(0, 0.094, -0.23);
  const kScopeBellRear = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.023, 0.0185, 0.062, 18)),
    gunmetalMat
  );
  kScopeBellRear.rotation.x = Math.PI / 2;
  kScopeBellRear.position.set(0, 0.094, 0.17);
  const kTurretTop = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.013, 0.013, 0.022, 12)),
    chromeBoltMat
  );
  kTurretTop.position.set(0, 0.118, -0.015);
  const kTurretSide = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.012, 0.012, 0.022, 12)),
    chromeBoltMat
  );
  kTurretSide.rotation.z = Math.PI / 2;
  kTurretSide.position.set(0.024, 0.094, -0.015);
  kar98kGroup.add(
    kScopeTube,
    kScopeBellFront,
    kScopeBellRear,
    kTurretTop,
    kTurretSide
  );

  // =========================================================================
  // WEAPON 4: RPG-7 ANTI-ARMOR ROCKET LAUNCHER
  // =========================================================================
  const bazookaGroup = new THREE.Group();
  bazookaGroup.visible = false;
  weaponGroup.add(bazookaGroup);

  const bTube = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.036, 0.036, 1.06, 18)),
    gunmetalMat
  );
  bTube.rotation.x = Math.PI / 2;
  bTube.position.set(0, 0.046, -0.07);
  bazookaGroup.add(bTube);

  // Iconic RPG-7 Wood/Bakelite Mid-Tube Heat Shield + Steel Retaining Clamps
  const bWoodShield = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.044, 0.044, 0.34, 16)),
    woodShieldMat
  );
  bWoodShield.rotation.x = Math.PI / 2;
  bWoodShield.position.set(0, 0.046, -0.06);
  bazookaGroup.add(bWoodShield);

  const bFrontShield = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.048, 0.04, 0.075, 18)),
    darkAnodizedMat
  );
  bFrontShield.rotation.x = Math.PI / 2;
  bFrontShield.position.set(0, 0.046, -0.6);
  const bMuzzleLip = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.044, 0.006, 8, 18)),
    gunmetalMat
  );
  bMuzzleLip.position.set(0, 0.046, -0.635);
  const bRearBell = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.038, 0.064, 0.18, 18)),
    gunmetalMat
  );
  bRearBell.rotation.x = Math.PI / 2;
  bRearBell.position.set(0, 0.046, 0.52);
  bazookaGroup.add(bFrontShield, bMuzzleLip, bRearBell);

  for (const bz of [-0.42, -0.23, 0.11, 0.32]) {
    const bBand = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.046, 0.046, 0.02, 18)),
      darkAnodizedMat
    );
    bBand.rotation.x = Math.PI / 2;
    bBand.position.set(0, 0.046, bz);
    bazookaGroup.add(bBand);
  }

  const bShoulderStock = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.044, 0.048, 0.24)),
    mattePolymerMat
  );
  bShoulderStock.position.set(0, -0.008, 0.28);
  const bRearGrip = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.032, 0.105, 0.042)),
    woodShieldMat
  );
  bRearGrip.position.set(0, -0.045, 0.06);
  bRearGrip.rotation.x = -0.22;
  const bFrontGrip = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.017, 0.019, 0.105, 10)),
    woodShieldMat
  );
  bFrontGrip.position.set(0, -0.045, -0.175);
  bFrontGrip.rotation.x = 0.08;
  const bSightRing = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.012, 0.0025, 6, 14)),
    gunmetalMat
  );
  bSightRing.position.set(-0.052, 0.064, -0.28);
  const bSightStem = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.026, 0.008, 0.018)),
    darkAnodizedMat
  );
  bSightStem.position.set(-0.04, 0.056, -0.28);
  bazookaGroup.add(
    bShoulderStock,
    bRearGrip,
    bFrontGrip,
    bSightRing,
    bSightStem
  );

  // PG-7V 85mm HEAT Muzzle-Loaded Warhead & Booster Stem
  const bLoadedRocket = new THREE.Group();
  const bWarheadBooster = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.022, 0.024, 0.26, 12)),
    oliveDrabMat
  );
  bWarheadBooster.rotation.x = Math.PI / 2;
  bWarheadBooster.position.set(0, 0.046, -0.54);
  const bWarheadTail = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.036, 0.058, 0.11, 14)),
    oliveDrabMat
  );
  bWarheadTail.rotation.x = Math.PI / 2;
  bWarheadTail.position.set(0, 0.046, -0.68);
  const bWarhead = new THREE.Mesh(
    trackGeo(new THREE.ConeGeometry(0.058, 0.15, 14)),
    oliveDrabMat
  );
  bWarhead.rotation.x = -Math.PI / 2;
  bWarhead.position.set(0, 0.046, -0.805);
  const bWarheadTip = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.006, 0.01, 0.052, 8)),
    chromeBoltMat
  );
  bWarheadTip.rotation.x = Math.PI / 2;
  bWarheadTip.position.set(0, 0.046, -0.895);
  bLoadedRocket.add(bWarheadBooster, bWarheadTail, bWarhead, bWarheadTip);
  bazookaGroup.add(bLoadedRocket);

  // =========================================================================
  // WEAPON 5: M136 AT4 84mm HEAT ANTI-ARMOR LAUNCHER (Procedural 1.02m)
  // =========================================================================
  const at4Group = new THREE.Group();
  at4Group.visible = false;
  weaponGroup.add(at4Group);

  const at4TubeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x56603f,
      roughness: 0.48,
      metalness: 0.16,
    })
  );
  const at4HazardYellowMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd9a828,
      roughness: 0.52,
      metalness: 0.08,
    })
  );
  const at4RubberMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1e2022,
      roughness: 0.88,
      metalness: 0.06,
    })
  );

  // Main fiberglass 84mm smoothbore launch tube (z in [-0.45, +0.43])
  const at4Tube = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.043, 0.043, 0.86, 22)),
    at4TubeMat
  );
  at4Tube.rotation.x = Math.PI / 2;
  at4Tube.position.set(0, 0.048, -0.01);
  at4Group.add(at4Tube);

  // Flared front blast guard & thick rubber shock collar
  const at4FrontCollar = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.056, 0.046, 0.085, 22)),
    at4RubberMat
  );
  at4FrontCollar.rotation.x = Math.PI / 2;
  at4FrontCollar.position.set(0, 0.048, -0.455);
  const at4FrontLip = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.054, 0.008, 10, 22)),
    darkAnodizedMat
  );
  at4FrontLip.position.set(0, 0.048, -0.495);
  const at4FrontCap = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.041, 0.041, 0.016, 18)),
    at4RubberMat
  );
  at4FrontCap.rotation.x = Math.PI / 2;
  at4FrontCap.position.set(0, 0.048, -0.488);
  at4Group.add(at4FrontCollar, at4FrontLip, at4FrontCap);

  // Flared rear venturi cone + protective dark rubber backblast ring
  const at4RearCone = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.044, 0.068, 0.145, 22)),
    at4TubeMat
  );
  at4RearCone.rotation.x = Math.PI / 2;
  at4RearCone.position.set(0, 0.048, 0.45);
  const at4RearRim = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.067, 0.009, 10, 22)),
    at4RubberMat
  );
  at4RearRim.position.set(0, 0.048, 0.515);
  const at4RearBore = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.046, 0.058, 0.03, 18)),
    at4RubberMat
  );
  at4RearBore.rotation.x = Math.PI / 2;
  at4RearBore.position.set(0, 0.048, 0.505);
  at4Group.add(at4RearCone, at4RearRim, at4RearBore);

  // Iconic M136 AT4 yellow-and-black live-round identification bands
  const at4YellowBandFront = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.0445, 0.0445, 0.042, 22)),
    at4HazardYellowMat
  );
  at4YellowBandFront.rotation.x = Math.PI / 2;
  at4YellowBandFront.position.set(0, 0.048, -0.34);
  const at4BlackBandFront = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.045, 0.045, 0.018, 22)),
    at4RubberMat
  );
  at4BlackBandFront.rotation.x = Math.PI / 2;
  at4BlackBandFront.position.set(0, 0.048, -0.372);
  const at4YellowBandMid = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.0445, 0.0445, 0.022, 22)),
    at4HazardYellowMat
  );
  at4YellowBandMid.rotation.x = Math.PI / 2;
  at4YellowBandMid.position.set(0, 0.048, 0.16);
  const at4StencilPlate = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.008, 0.032, 0.17)),
    at4HazardYellowMat
  );
  at4StencilPlate.position.set(0.043, 0.052, -0.08);
  const at4StencilPlateL = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.008, 0.032, 0.17)),
    at4HazardYellowMat
  );
  at4StencilPlateL.position.set(-0.043, 0.052, -0.08);
  at4Group.add(
    at4YellowBandFront,
    at4BlackBandFront,
    at4YellowBandMid,
    at4StencilPlate,
    at4StencilPlateL
  );

  // Structural reinforcement rings & sling clamps
  for (const az of [-0.26, -0.02, 0.24, 0.36]) {
    const at4Clamp = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.0465, 0.0465, 0.022, 20)),
      darkAnodizedMat
    );
    at4Clamp.rotation.x = Math.PI / 2;
    at4Clamp.position.set(0, 0.048, az);
    at4Group.add(at4Clamp);
  }

  // Top firing rod mechanism housing & safety lever
  const at4TopHousing = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.032, 0.028, 0.42)),
    mattePolymerMat
  );
  at4TopHousing.position.set(0, 0.095, 0.02);
  const at4FiringRod = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.006, 0.006, 0.34, 10)),
    gunmetalMat
  );
  at4FiringRod.rotation.x = Math.PI / 2;
  at4FiringRod.position.set(0.024, 0.094, 0.03);
  const at4SafetyPin = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.011, 0.0028, 8, 14)),
    chromeBoltMat
  );
  at4SafetyPin.position.set(0.028, 0.102, 0.16);
  const at4TriggerBar = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.024, 0.022, 0.11)),
    darkAnodizedMat
  );
  at4TriggerBar.position.set(0, 0.112, -0.06);
  at4Group.add(at4TopHousing, at4FiringRod, at4SafetyPin, at4TriggerBar);

  // Integrated pop-up peep rear sight & front blade sight housings (left/top side)
  const at4RearSightBase = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.024, 0.034, 0.056)),
    darkAnodizedMat
  );
  at4RearSightBase.position.set(-0.046, 0.072, 0.06);
  const at4RearSightRing = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.012, 0.0026, 6, 14)),
    gunmetalMat
  );
  at4RearSightRing.position.set(-0.05, 0.105, 0.06);
  const at4FrontSightBase = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.022, 0.036, 0.048)),
    darkAnodizedMat
  );
  at4FrontSightBase.position.set(-0.046, 0.074, -0.25);
  const at4FrontSightPost = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.005, 0.034, 0.008)),
    at4HazardYellowMat
  );
  at4FrontSightPost.position.set(-0.05, 0.102, -0.25);
  at4Group.add(
    at4RearSightBase,
    at4RearSightRing,
    at4FrontSightBase,
    at4FrontSightPost
  );

  // Underside shoulder stop brace, rear trigger grip & front ribbed hand support
  const at4ShoulderStop = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.058, 0.064, 0.032)),
    at4RubberMat
  );
  at4ShoulderStop.position.set(0, -0.018, 0.14);
  at4ShoulderStop.rotation.x = 0.22;
  const at4ShoulderStrut = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.036, 0.022, 0.16)),
    darkAnodizedMat
  );
  at4ShoulderStrut.position.set(0, -0.002, 0.08);
  const at4RearGrip = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.032, 0.088, 0.042)),
    at4RubberMat
  );
  at4RearGrip.position.set(0, -0.036, -0.015);
  at4RearGrip.rotation.x = -0.18;
  const at4FrontGrip = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.022, 0.024, 0.082, 12)),
    at4RubberMat
  );
  at4FrontGrip.position.set(0, -0.032, -0.235);
  at4FrontGrip.rotation.x = 0.06;
  at4Group.add(at4ShoulderStop, at4ShoulderStrut, at4RearGrip, at4FrontGrip);

  // Side sling strap rings & carry strip
  const at4SlingFront = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.012, 0.0028, 6, 12)),
    gunmetalMat
  );
  at4SlingFront.rotation.y = Math.PI / 2;
  at4SlingFront.position.set(0, -0.002, -0.34);
  const at4SlingRear = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.012, 0.0028, 6, 12)),
    gunmetalMat
  );
  at4SlingRear.rotation.y = Math.PI / 2;
  at4SlingRear.position.set(0, -0.002, 0.31);
  at4Group.add(at4SlingFront, at4SlingRear);

  // =========================================================================
  // WEAPON 6: FGM-148 JAVELIN / JOKR (Blueprint-Matched Split CLU + 127mm Tube)
  // Exact 1:1 Length: 1.20 m (z in [-0.60, +0.60]), realistic PBR materials
  // =========================================================================
  const jokrGroup = new THREE.Group();
  jokrGroup.visible = false;
  weaponGroup.add(jokrGroup);

  const createJokrCanvasTex = (
    w: number,
    h: number,
    paint: (ctx: CanvasRenderingContext2D, width: number, height: number) => void
  ): THREE.CanvasTexture | null => {
    if (typeof document === 'undefined') return null;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    paint(ctx, w, h);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.needsUpdate = true;
    textures.push(tex);
    return tex;
  };

  const jokrTubeMap = createJokrCanvasTex(512, 512, (ctx, w, h) => {
    // Authentic matte military olive-drab fiberglass tube base
    ctx.fillStyle = '#4e593e';
    ctx.fillRect(0, 0, w, h);
    // Subtle composite weave & matte field weathering variation
    for (let y = 0; y < h; y += 2) {
      const shade = ((y * 13) % 11) - 5;
      ctx.fillStyle = shade > 0 ? 'rgba(130,145,100,0.06)' : 'rgba(20,25,16,0.07)';
      ctx.fillRect(0, y, w, 1);
    }
    for (let i = 0; i < 420; i++) {
      const rx = (i * 97) % w;
      const ry = (i * 53) % h;
      const rw = 8 + (i % 18);
      const rh = 3 + (i % 6);
      ctx.fillStyle = i % 2 === 0 ? 'rgba(92,102,72,0.09)' : 'rgba(32,38,26,0.10)';
      ctx.fillRect(rx, ry, rw, rh);
    }
    // Muted tactical caution & stencil identification bands (circumferential)
    ctx.fillStyle = 'rgba(202,158,44,0.82)';
    ctx.fillRect(0, h * 0.16, w, 10);
    ctx.fillStyle = 'rgba(24,28,22,0.75)';
    ctx.fillRect(0, h * 0.16 + 12, w, 4);
    ctx.fillStyle = 'rgba(220,224,208,0.58)';
    ctx.fillRect(w * 0.08, h * 0.44, 58, 4);
    ctx.fillRect(w * 0.08, h * 0.46, 36, 3);
    ctx.fillRect(w * 0.58, h * 0.44, 48, 4);
    ctx.fillRect(w * 0.58, h * 0.46, 28, 3);
    ctx.fillStyle = 'rgba(182,70,48,0.72)';
    ctx.fillRect(0, h * 0.80, w, 6);
  });

  const jokrTubeBump = createJokrCanvasTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 2) {
      for (let x = 0; x < w; x += 4) {
        const v = 114 + (((x * 17 + y * 31) % 28) | 0);
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect(x, y, 2, 2);
      }
    }
  });
  if (jokrTubeBump) jokrTubeBump.colorSpace = THREE.NoColorSpace;

  const jokrRubberBump = createJokrCanvasTex(128, 128, (ctx, w, h) => {
    ctx.fillStyle = '#7c7c7c';
    ctx.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 8) {
      ctx.fillStyle = '#a8a8a8';
      ctx.fillRect(0, y, w, 3);
      ctx.fillStyle = '#505050';
      ctx.fillRect(0, y + 3, w, 2);
    }
  });
  if (jokrRubberBump) jokrRubberBump.colorSpace = THREE.NoColorSpace;

  const jokrTubeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: jokrTubeMap ? 0xffffff : 0x4e593e,
      map: jokrTubeMap ?? undefined,
      bumpMap: jokrTubeBump ?? undefined,
      bumpScale: 0.004,
      roughness: 0.78,
      metalness: 0.1,
    })
  );
  const jokrCluMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x353b31,
      bumpMap: jokrTubeBump ?? undefined,
      bumpScale: 0.003,
      roughness: 0.7,
      metalness: 0.2,
    })
  );
  const jokrRubberMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1d201f,
      bumpMap: jokrRubberBump ?? undefined,
      bumpScale: 0.005,
      roughness: 0.88,
      metalness: 0.05,
    })
  );
  const jokrMetalMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x2c3033,
      roughness: 0.42,
      metalness: 0.78,
    })
  );
  const jokrIrLensMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x14503d,
      emissive: 0x0b261d,
      emissiveIntensity: 0.35,
      roughness: 0.08,
      metalness: 0.88,
    })
  );
  const jokrDayLensMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1a445e,
      emissive: 0x091c28,
      emissiveIntensity: 0.28,
      roughness: 0.09,
      metalness: 0.86,
    })
  );
  const jokrCautionMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xc99c2c,
      roughness: 0.62,
      metalness: 0.12,
    })
  );
  const jokrBoreDarkMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x101211,
      roughness: 0.96,
      metalness: 0.05,
    })
  );

  // Reusable Command Launch Unit (CLU) Group (left side of tube, aligned with soldier's right eye)
  const jCluGroup = new THREE.Group();
  jokrGroup.add(jCluGroup);

  // Main angular armored CLU composite body
  const cluBody = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.118, 0.106, 0.21)),
    jokrCluMat
  );
  cluBody.position.set(-0.098, 0.02, -0.155);
  // Sloped armored upper electronics cowl
  const cluTopCowl = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.104, 0.036, 0.18)),
    jokrCluMat
  );
  cluTopCowl.position.set(-0.096, 0.082, -0.148);
  // Heavy rubberized front bumper shroud around optics bay
  const cluGuard = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.132, 0.124, 0.068)),
    jokrRubberMat
  );
  cluGuard.position.set(-0.098, 0.02, -0.232);
  // Side electronics rib & amber latch indicator
  const cluLatchStripe = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.008, 0.014, 0.088)),
    jokrCautionMat
  );
  cluLatchStripe.position.set(-0.158, 0.05, -0.145);
  const cluSideBox = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.022, 0.062, 0.11)),
    jokrRubberMat
  );
  cluSideBox.position.set(-0.154, 0.014, -0.13);
  // Tube-to-CLU parkerized locking collar bridge
  const cluMountCollar = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.054, 0.072, 0.168)),
    jokrMetalMat
  );
  cluMountCollar.position.set(-0.04, 0.04, -0.135);
  jCluGroup.add(cluBody, cluTopCowl, cluGuard, cluLatchStripe, cluSideBox, cluMountCollar);

  // Front Dual Optics (matching blueprint inset & front view)
  const cluMainShroud = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.049, 0.044, 0.096, 20)),
    jokrRubberMat
  );
  cluMainShroud.rotation.x = Math.PI / 2;
  cluMainShroud.position.set(-0.118, 0.01, -0.278);
  const cluMainRing = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.048, 0.006, 8, 20)),
    jokrMetalMat
  );
  cluMainRing.position.set(-0.118, 0.01, -0.324);
  const cluLens = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.039, 0.039, 0.014, 18)),
    jokrIrLensMat
  );
  cluLens.rotation.x = Math.PI / 2;
  cluLens.position.set(-0.118, 0.01, -0.312);

  const cluSmallShroud = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.024, 0.022, 0.068, 16)),
    jokrMetalMat
  );
  cluSmallShroud.rotation.x = Math.PI / 2;
  cluSmallShroud.position.set(-0.052, 0.026, -0.268);
  const cluSmallLens = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.018, 0.018, 0.012, 14)),
    jokrDayLensMat
  );
  cluSmallLens.rotation.x = Math.PI / 2;
  cluSmallLens.position.set(-0.052, 0.026, -0.296);

  // Accordion rubber eyepiece cup pointing straight back toward soldier's right eye
  const cluEyepiece = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.024, 0.034, 0.072, 16)),
    jokrRubberMat
  );
  cluEyepiece.rotation.x = Math.PI / 2;
  cluEyepiece.position.set(-0.098, 0.024, -0.016);
  const cluEyecupRim = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.032, 0.008, 8, 16)),
    jokrRubberMat
  );
  cluEyecupRim.position.set(-0.098, 0.024, 0.018);
  jCluGroup.add(
    cluMainShroud,
    cluMainRing,
    cluLens,
    cluSmallShroud,
    cluSmallLens,
    cluEyepiece,
    cluEyecupRim
  );

  // Top Day/Thermal Optical Sight Tube (prominent top scope shown in CAD blueprint)
  const jTopSightGroup = new THREE.Group();
  jTopSightGroup.position.set(-0.092, 0.146, -0.19);
  const jSightRail = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.032, 0.02, 0.14)),
    jokrMetalMat
  );
  jSightRail.position.set(0, -0.034, 0.01);
  const jSightRingF = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.026, 0.026, 0.018, 16)),
    jokrMetalMat
  );
  jSightRingF.rotation.x = Math.PI / 2;
  jSightRingF.position.set(0, 0, -0.038);
  const jSightRingR = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.026, 0.026, 0.018, 16)),
    jokrMetalMat
  );
  jSightRingR.rotation.x = Math.PI / 2;
  jSightRingR.position.set(0, 0, 0.048);
  const jSightBody = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.022, 0.021, 0.18, 16)),
    jokrCluMat
  );
  jSightBody.rotation.x = Math.PI / 2;
  jSightBody.position.set(0, 0, 0.005);
  const jSightBell = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.03, 0.023, 0.068, 16)),
    jokrRubberMat
  );
  jSightBell.rotation.x = Math.PI / 2;
  jSightBell.position.set(0, 0, -0.098);
  const jSightLens = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.025, 0.025, 0.01, 14)),
    jokrDayLensMat
  );
  jSightLens.rotation.x = Math.PI / 2;
  jSightLens.position.set(0, 0, -0.128);
  const jSightTurretTop = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.011, 0.011, 0.018, 10)),
    jokrMetalMat
  );
  jSightTurretTop.position.set(0, 0.028, 0.005);
  const jSightEyecup = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.024, 0.02, 0.034, 14)),
    jokrRubberMat
  );
  jSightEyecup.rotation.x = Math.PI / 2;
  jSightEyecup.position.set(0, 0, 0.105);
  jTopSightGroup.add(
    jSightRail,
    jSightRingF,
    jSightRingR,
    jSightBody,
    jSightBell,
    jSightLens,
    jSightTurretTop,
    jSightEyecup
  );
  jCluGroup.add(jTopSightGroup);

  // Dual Side-by-Side CLU Handgrip Yoke (SHEET 02 OF 03: 345mm outer grip span, 38mm handle diameter)
  // Symmetric left (optics control) & right (fire control) handles flanking the CLU housing interface
  const jGripY = -0.088;
  const jGripZ = -0.135;
  const jLeftGripX = -0.228;
  const jRightGripX = 0.032;
  const jGripRakeX = -0.26;
  const jButtonAccentMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x16191a,
      roughness: 0.48,
      metalness: 0.35,
    })
  );
  const jButtonRingMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x5c6266,
      roughness: 0.38,
      metalness: 0.68,
    })
  );

  // Horizontal upper yoke crossbars & lower 45°-chamfered protective guard rail connecting both handles to CLU
  const jYokeCrossbarLeft = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.088, 0.032, 0.044)),
    jokrCluMat
  );
  jYokeCrossbarLeft.position.set(-0.184, -0.036, jGripZ - 0.008);
  const jYokeCrossbarRight = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.088, 0.032, 0.044)),
    jokrCluMat
  );
  jYokeCrossbarRight.position.set(-0.012, -0.036, jGripZ - 0.008);

  // Lower U-shaped protective frame under CLU housing & trigger guards (matching front & 3/4 views)
  const jGuardBottomRail = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.282, 0.016, 0.036)),
    jokrCluMat
  );
  jGuardBottomRail.position.set(-0.098, -0.148, jGripZ - 0.016);
  const jGuardStrutL = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.018, 0.092, 0.028)),
    jokrMetalMat
  );
  jGuardStrutL.position.set(-0.162, -0.104, jGripZ - 0.022);
  jGuardStrutL.rotation.z = -0.32;
  const jGuardStrutR = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.018, 0.092, 0.028)),
    jokrMetalMat
  );
  jGuardStrutR.position.set(-0.034, -0.104, jGripZ - 0.022);
  jGuardStrutR.rotation.z = 0.32;
  jCluGroup.add(
    jYokeCrossbarLeft,
    jYokeCrossbarRight,
    jGuardBottomRail,
    jGuardStrutL,
    jGuardStrutR
  );

  // Helper to build each ergonomic 38mm ribbed handgrip assembly with top control pod & trigger guard
  const buildCluHandgripSide = (
    gx: number,
    isRightSide: boolean
  ): THREE.Group => {
    const g = new THREE.Group();
    g.position.set(gx, jGripY, jGripZ);

    // Ergonomic raked 38mm diameter (r = 0.019m) ribbed rubber handle core
    const gripCyl = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.019, 0.0205, 0.118, 16)),
      jokrRubberMat
    );
    gripCyl.rotation.x = jGripRakeX;
    gripCyl.rotation.z = isRightSide ? -0.05 : 0.05;
    g.add(gripCyl);

    // Bottom flare flange anchoring into lower protective rail
    const gripBase = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.023, 0.025, 0.016, 14)),
      jokrCluMat
    );
    gripBase.position.set(isRightSide ? -0.004 : 0.004, -0.058, 0.014);
    gripBase.rotation.x = jGripRakeX;
    g.add(gripBase);

    // Upper beveled control pod housing (houses thumb buttons & zoom/seeker switches)
    const podBody = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.052, 0.044, 0.054)),
      jokrCluMat
    );
    podBody.position.set(0, 0.052, -0.01);
    const podCollar = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.046, 0.012, 0.048)),
      jokrMetalMat
    );
    podCollar.position.set(0, 0.032, -0.008);
    g.add(podBody, podCollar);

    // Protective front trigger guard loop & curved front trigger lever
    const guardFront = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.014, 0.072, 0.012)),
      jokrMetalMat
    );
    guardFront.position.set(0, -0.006, -0.054);
    guardFront.rotation.x = 0.08;
    const guardTop = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.016, 0.012, 0.036)),
      jokrMetalMat
    );
    guardTop.position.set(0, 0.028, -0.038);
    const guardBot = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.016, 0.012, 0.052)),
      jokrMetalMat
    );
    guardBot.position.set(0, -0.046, -0.028);
    const triggerLever = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.012, 0.026, 0.012)),
      jokrRubberMat
    );
    triggerLever.position.set(0, 0.008, -0.028);
    triggerLever.rotation.x = 0.28;
    g.add(guardFront, guardTop, guardBot, triggerLever);

    if (isRightSide) {
      // RIGHT HANDGRIP / FIRE CONTROL: dual trigger + Seeker Activation Switch + 4-button Thumb Control Panel
      const dualTrigger = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.012, 0.022, 0.01)),
        jokrCautionMat
      );
      dualTrigger.position.set(0, -0.014, -0.03);
      dualTrigger.rotation.x = 0.22;
      g.add(dualTrigger);

      const btnOffsets: Array<[number, number, boolean]> = [
        [-0.011, 0.06, true],   // Seeker Activation Switch (bezel highlight)
        [0.011, 0.06, false],
        [-0.011, 0.044, false],
        [0.011, 0.044, false],
      ];
      for (const [bx, by, isPrimary] of btnOffsets) {
        const ring = new THREE.Mesh(
          trackGeo(new THREE.CylinderGeometry(0.0068, 0.0074, 0.006, 12)),
          jButtonRingMat
        );
        ring.rotation.x = Math.PI / 2;
        ring.position.set(bx, by, 0.018);
        const cap = new THREE.Mesh(
          trackGeo(new THREE.CylinderGeometry(0.0046, 0.005, 0.007, 10)),
          isPrimary ? jokrCautionMat : jButtonAccentMat
        );
        cap.rotation.x = Math.PI / 2;
        cap.position.set(bx, by, 0.0195);
        g.add(ring, cap);
      }
    } else {
      // LEFT HANDGRIP / OPTICS CONTROL: Optical Zoom/Focus Rocker + 2 round tactile buttons
      const zoomRocker = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.014, 0.028, 0.01)),
        jButtonAccentMat
      );
      zoomRocker.position.set(-0.01, 0.056, 0.019);
      const zoomBezel = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.02, 0.034, 0.006)),
        jButtonRingMat
      );
      zoomBezel.position.set(-0.01, 0.056, 0.016);
      g.add(zoomBezel, zoomRocker);

      for (const by of [0.06, 0.044]) {
        const ring = new THREE.Mesh(
          trackGeo(new THREE.CylinderGeometry(0.0058, 0.0064, 0.006, 12)),
          jButtonRingMat
        );
        ring.rotation.x = Math.PI / 2;
        ring.position.set(0.012, by, 0.018);
        const cap = new THREE.Mesh(
          trackGeo(new THREE.CylinderGeometry(0.004, 0.0044, 0.007, 10)),
          jButtonAccentMat
        );
        cap.rotation.x = Math.PI / 2;
        cap.position.set(0.012, by, 0.0195);
        g.add(ring, cap);
      }
    }
    return g;
  };

  const jRightGrip = buildCluHandgripSide(jRightGripX, true);
  const jLeftGrip = buildCluHandgripSide(jLeftGripX, false);

  // Angled twin forward stabilizer legs shown beneath CLU optics in blueprint side view & inset
  const jStabilizerLegL = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.014, 0.017, 0.125, 12)),
    jokrRubberMat
  );
  jStabilizerLegL.position.set(-0.124, -0.068, -0.258);
  jStabilizerLegL.rotation.set(0.56, 0, -0.2);
  const jStabilizerLegR = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.013, 0.015, 0.112, 12)),
    jokrRubberMat
  );
  jStabilizerLegR.position.set(-0.056, -0.062, -0.248);
  jStabilizerLegR.rotation.set(0.54, 0, 0.16);
  jCluGroup.add(
    jRightGrip,
    jLeftGrip,
    jStabilizerLegL,
    jStabilizerLegR
  );

  // Disposable 127mm Launch Tube Assembly (detaches & swaps cleanly)
  const jTubeGroup = new THREE.Group();
  jokrGroup.add(jTubeGroup);

  const jTube = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.068, 0.068, 0.9, 24)),
    jokrTubeMat
  );
  jTube.rotation.x = Math.PI / 2;
  jTube.position.set(0, 0.056, -0.02);
  jTubeGroup.add(jTube);

  // Forward Shock Bumper End Cap (stepped Lathe profile, exact nose at z = -0.60m)
  const frontCapPts = [
    new THREE.Vector2(0.002, 0.0),
    new THREE.Vector2(0.066, 0.0),
    new THREE.Vector2(0.072, 0.018),
    new THREE.Vector2(0.084, 0.026),
    new THREE.Vector2(0.085, 0.068),
    new THREE.Vector2(0.078, 0.074),
    new THREE.Vector2(0.085, 0.082),
    new THREE.Vector2(0.084, 0.132),
    new THREE.Vector2(0.074, 0.148),
    new THREE.Vector2(0.052, 0.144),
  ];
  const jFrontCap = new THREE.Mesh(
    trackGeo(new THREE.LatheGeometry(frontCapPts, 24)),
    jokrRubberMat
  );
  jFrontCap.rotation.x = -Math.PI / 2;
  jFrontCap.position.set(0, 0.056, -0.452);
  const jFrontSeekerCover = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.055, 0.055, 0.018, 20)),
    jokrBoreDarkMat
  );
  jFrontSeekerCover.rotation.x = Math.PI / 2;
  jFrontSeekerCover.position.set(0, 0.056, -0.591);
  jTubeGroup.add(jFrontCap, jFrontSeekerCover);

  // Flared Rear Venturi End Cap / Shock Bell (signature wide bell silhouette at z = +0.60m)
  const rearBellPts = [
    new THREE.Vector2(0.068, 0.0),
    new THREE.Vector2(0.074, 0.024),
    new THREE.Vector2(0.084, 0.075),
    new THREE.Vector2(0.104, 0.135),
    new THREE.Vector2(0.112, 0.168),
    new THREE.Vector2(0.11, 0.228),
    new THREE.Vector2(0.098, 0.252),
    new THREE.Vector2(0.064, 0.25),
    new THREE.Vector2(0.058, 0.22),
  ];
  const jRearBell = new THREE.Mesh(
    trackGeo(new THREE.LatheGeometry(rearBellPts, 24)),
    jokrRubberMat
  );
  jRearBell.rotation.x = Math.PI / 2;
  jRearBell.position.set(0, 0.056, 0.348);
  const jRearBore = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.058, 0.058, 0.026, 20)),
    jokrBoreDarkMat
  );
  jRearBore.rotation.x = Math.PI / 2;
  jRearBore.position.set(0, 0.056, 0.586);
  const jRearRing = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.111, 0.006, 8, 24)),
    jokrMetalMat
  );
  jRearRing.position.set(0, 0.056, 0.525);
  jTubeGroup.add(jRearBell, jRearBore, jRearRing);

  // Clamping bands, side conduit & top carrying rail
  for (const jz of [-0.34, -0.14, 0.06, 0.31]) {
    const jBand = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.073, 0.073, 0.022, 22)),
      jokrMetalMat
    );
    jBand.rotation.x = Math.PI / 2;
    jBand.position.set(0, 0.056, jz);
    jTubeGroup.add(jBand);
  }
  const jSideConduit = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.018, 0.024, 0.58)),
    jokrCluMat
  );
  jSideConduit.position.set(-0.072, 0.088, -0.04);
  const jTopHandle = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.024, 0.02, 0.24)),
    jokrMetalMat
  );
  jTopHandle.position.set(0, 0.14, -0.03);
  const jTopStandoffF = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.02, 0.032, 0.024)),
    jokrMetalMat
  );
  jTopStandoffF.position.set(0, 0.123, -0.13);
  const jTopStandoffR = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.02, 0.032, 0.024)),
    jokrMetalMat
  );
  jTopStandoffR.position.set(0, 0.123, 0.07);

  // Contoured padded shoulder cradle resting squarely on the soldier's right shoulder
  const jShoulderPad = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.094, 0.038, 0.24)),
    jokrRubberMat
  );
  jShoulderPad.position.set(0, -0.018, 0.16);
  const jShoulderSkirtL = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.022, 0.068, 0.22)),
    jokrRubberMat
  );
  jShoulderSkirtL.position.set(-0.058, 0.024, 0.16);
  const jShoulderSkirtR = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.022, 0.068, 0.22)),
    jokrRubberMat
  );
  jShoulderSkirtR.position.set(0.058, 0.024, 0.16);
  jTubeGroup.add(
    jSideConduit,
    jTopHandle,
    jTopStandoffF,
    jTopStandoffR,
    jShoulderPad,
    jShoulderSkirtL,
    jShoulderSkirtR
  );

  // =========================================================================
  // WEAPON 5: M249 SAW LIGHT MACHINE GUN (Real 1:1 Length: 104 cm = 1.04 m)
  // Heavy Buttstock (+0.34) -> Flash Suppressor Tip (-0.70) => Total = 1.04 m
  // =========================================================================
  const mg42Group = new THREE.Group();
  mg42Group.visible = false;
  weaponGroup.add(mg42Group);

  // Heavy Polymer M249 Buttstock with Hydraulic Buffer & Shoulder Rest (+0.14 to +0.34)
  const mStockUpper = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.042, 0.044, 0.2)),
    mattePolymerMat
  );
  mStockUpper.position.set(0, 0.008, 0.23);
  const mStockLower = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.038, 0.048, 0.15)),
    mattePolymerMat
  );
  mStockLower.position.set(0, -0.026, 0.26);
  mStockLower.rotation.x = 0.24;
  const mButtPad = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.045, 0.11, 0.018)),
    rubberGripMat
  );
  mButtPad.position.set(0, -0.016, 0.331);
  mg42Group.add(mStockUpper, mStockLower, mButtPad);

  // Heavy Wide Gunmetal Receiver + Hinged Top Feed Cover with Picatinny Rail
  const mReceiver = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.068, 0.066, 0.32)),
    gunmetalMat
  );
  mReceiver.position.set(0, 0.012, -0.02);
  const mFeedTray = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.056, 0.008, 0.16)),
    chromeBoltMat
  );
  mFeedTray.position.set(0, 0.044, -0.025);
  const mTopCoverPivot = new THREE.Group();
  mTopCoverPivot.position.set(0, 0.051, -0.125);
  const mTopCover = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.06, 0.018, 0.22)),
    darkAnodizedMat
  );
  mTopCover.position.set(0, 0, 0.11);
  const mFeedRail = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.024, 0.008, 0.18)),
    darkAnodizedMat
  );
  mFeedRail.position.set(0, 0.011, 0.11);
  mTopCoverPivot.add(mTopCover, mFeedRail);
  addPicatinnyTeeth(mTopCoverPivot, 0, 0.016, 0.195, 0.025, 0.013, 0.021);
  mg42Group.add(mReceiver, mFeedTray, mTopCoverPivot);

  // Pistol Grip + Charging Handle
  const mGrip = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.032, 0.095, 0.042)),
    rubberGripMat
  );
  mGrip.position.set(0, -0.058, 0.095);
  mGrip.rotation.x = -0.3;
  mg42Group.add(mGrip);

  const mBoltGroup = new THREE.Group();
  const mCockHandle = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.026, 0.014, 0.04)),
    chromeBoltMat
  );
  mCockHandle.position.set(0.04, 0.022, -0.005);
  mBoltGroup.add(mCockHandle);
  mg42Group.add(mBoltGroup);

  // Handguard + Perforated Heat Shield + Heavy Barrel + Slotted Flash Suppressor (-0.18 to -0.70)
  const mLowerHg = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.054, 0.036, 0.25)),
    mattePolymerMat
  );
  mLowerHg.position.set(0, -0.01, -0.305);
  const mHeatShield = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.026, 0.026, 0.25, 14, 1, false, -0.4, Math.PI + 0.8)),
    gunmetalMat
  );
  mHeatShield.rotation.x = Math.PI / 2;
  mHeatShield.position.set(0, 0.024, -0.305);
  mg42Group.add(mLowerHg, mHeatShield);

  for (let s = 0; s < 5; s++) {
    const vent = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.048, 0.012, 0.022)),
      darkAnodizedMat
    );
    vent.position.set(0, 0.032, -0.215 - s * 0.044);
    mg42Group.add(vent);
  }

  const mHeavyBarrel = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.012, 0.0145, 0.48, 14)),
    gunmetalMat
  );
  mHeavyBarrel.rotation.x = Math.PI / 2;
  mHeavyBarrel.position.set(0, 0.022, -0.43);
  const mGasTube = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.01, 0.01, 0.24, 10)),
    darkAnodizedMat
  );
  mGasTube.rotation.x = Math.PI / 2;
  mGasTube.position.set(0, -0.002, -0.38);
  const mFlashCone = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.015, 0.018, 0.068, 12)),
    darkAnodizedMat
  );
  mFlashCone.rotation.x = Math.PI / 2;
  mFlashCone.position.set(0, 0.022, -0.666);
  mg42Group.add(mHeavyBarrel, mGasTube, mFlashCone);

  // Folded Front Bipod tucked under Barrel & Gas Cylinder
  for (const bx of [-0.032, 0.032]) {
    const bLeg = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.0065, 0.0065, 0.25, 8)),
      darkAnodizedMat
    );
    bLeg.rotation.x = Math.PI / 2;
    bLeg.position.set(bx, -0.024, -0.45);
    const bFoot = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.016, 0.018, 0.024)),
      rubberGripMat
    );
    bFoot.position.set(bx, -0.024, -0.328);
    mg42Group.add(bLeg, bFoot);
  }

  // Olive-Green 100-Round Polymer Ammo Box + Visible Linked Brass Ammunition Belt
  const mDrumGroup = new THREE.Group();
  mDrumGroup.position.set(0, -0.068, -0.045);
  const mBox = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.095, 0.115, 0.145)),
    oliveDrabMat
  );
  mDrumGroup.add(mBox);
  const mBoxLatch = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.102, 0.018, 0.09)),
    darkAnodizedMat
  );
  mBoxLatch.position.set(0, 0.048, 0);
  mDrumGroup.add(mBoxLatch);

  // Articulated Brass 5.56mm Cartridges & Disintegrating Links curving up into feed tray
  const mAmmoBeltGroup = new THREE.Group();
  mAmmoBeltGroup.position.set(0, -0.068, -0.045);
  const casingGeo = trackGeo(new THREE.CylinderGeometry(0.0044, 0.0048, 0.036, 8));
  const tipGeo = trackGeo(new THREE.ConeGeometry(0.0044, 0.016, 8));
  const linkGeo = trackGeo(new THREE.BoxGeometry(0.01, 0.006, 0.016));
  for (let b = 0; b < 6; b++) {
    const frac = b / 5;
    const xPos = THREE.MathUtils.lerp(-0.048, -0.016, frac);
    const yPos = THREE.MathUtils.lerp(0.048, 0.11, frac);
    const roll = THREE.MathUtils.lerp(-0.42, 0.12, frac);

    const roundGrp = new THREE.Group();
    roundGrp.position.set(xPos, yPos, 0.006);
    roundGrp.rotation.z = roll;

    const casing = new THREE.Mesh(casingGeo, brassMat);
    casing.rotation.x = Math.PI / 2;
    const tip = new THREE.Mesh(tipGeo, copperBulletMat);
    tip.rotation.x = -Math.PI / 2;
    tip.position.z = -0.026;
    const link = new THREE.Mesh(linkGeo, darkAnodizedMat);
    link.position.z = -0.002;
    roundGrp.add(casing, tip, link);
    mAmmoBeltGroup.add(roundGrp);
  }
  mg42Group.add(mDrumGroup, mAmmoBeltGroup);

  const mRearSight = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.02, 0.02, 0.016)),
    darkAnodizedMat
  );
  mRearSight.position.set(0, 0.068, 0.075);
  const mFrontPost = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.009, 0.009, 0.02, 10, 1, true)),
    darkAnodizedMat
  );
  mFrontPost.rotation.x = Math.PI / 2;
  mFrontPost.position.set(0, 0.048, -0.585);
  mg42Group.add(mRearSight, mFrontPost);

  // =========================================================================
  // OPTIONAL CUSTOMIZATION OPTICS (Red Dot / 2x Scope on MP5 & M4A1)
  // =========================================================================
  const opticLensMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.45,
    })
  );
  const redDotEmitterMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xff3b30,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );

  const opticsRoot = new THREE.Group();
  weaponGroup.add(opticsRoot);

  const railMountGroup = new THREE.Group();
  railMountGroup.visible = false;
  opticsRoot.add(railMountGroup);
  const railBar = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.02, 0.008, 0.12)),
    darkAnodizedMat
  );
  railBar.position.set(0, 0.052, -0.01);
  railMountGroup.add(railBar);

  const redDotGroup = new THREE.Group();
  redDotGroup.visible = false;
  redDotGroup.position.set(0, 0.058, -0.01);
  opticsRoot.add(redDotGroup);
  redDotGroup.add(
    new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.024, 0.01, 0.05)), darkAnodizedMat)
  );
  const rdTubeGeo = trackGeo(new THREE.CylinderGeometry(0.013, 0.013, 0.044, 14, 1, true));
  rdTubeGeo.rotateX(Math.PI / 2);
  redDotGroup.add(
    new THREE.Mesh(rdTubeGeo, gunmetalMat),
    new THREE.Mesh(trackGeo(new THREE.CircleGeometry(0.012, 14)), opticLensMat)
  );
  redDotGroup.children[1].position.set(0, 0.017, 0);
  redDotGroup.children[2].position.set(0, 0.017, 0.012);
  const rdDot = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.0018, 8, 8)), redDotEmitterMat);
  rdDot.position.set(0, 0.017, 0.01);
  redDotGroup.add(rdDot);

  const scope2xGroup = new THREE.Group();
  scope2xGroup.visible = false;
  scope2xGroup.position.set(0, 0.062, -0.015);
  opticsRoot.add(scope2xGroup);
  const ringGeo = trackGeo(new THREE.BoxGeometry(0.024, 0.02, 0.014));
  const fRing = new THREE.Mesh(ringGeo, darkAnodizedMat);
  fRing.position.set(0, 0.008, -0.032);
  const rRing = new THREE.Mesh(ringGeo, darkAnodizedMat);
  rRing.position.set(0, 0.008, 0.03);
  const sTubeGeo = trackGeo(new THREE.CylinderGeometry(0.0125, 0.0125, 0.135, 14));
  sTubeGeo.rotateX(Math.PI / 2);
  const sTube = new THREE.Mesh(sTubeGeo, darkAnodizedMat);
  sTube.position.set(0, 0.017, -0.002);
  const sBellFrontGeo = trackGeo(new THREE.CylinderGeometry(0.017, 0.013, 0.036, 14));
  sBellFrontGeo.rotateX(Math.PI / 2);
  const sBellFront = new THREE.Mesh(sBellFrontGeo, gunmetalMat);
  sBellFront.position.set(0, 0.017, -0.072);
  const sBellRearGeo = trackGeo(new THREE.CylinderGeometry(0.015, 0.013, 0.03, 14));
  sBellRearGeo.rotateX(Math.PI / 2);
  const sBellRear = new THREE.Mesh(sBellRearGeo, gunmetalMat);
  sBellRear.position.set(0, 0.017, 0.068);
  scope2xGroup.add(fRing, rRing, sTube, sBellFront, sBellRear);

  // Muzzle, Ejection & Muzzle Flash
  const muzzlePoint = new THREE.Object3D();
  muzzlePoint.position.set(0, 0.016, -0.44);
  weaponGroup.add(muzzlePoint);

  const ejectionPoint = new THREE.Object3D();
  ejectionPoint.position.set(0.026, 0.024, -0.022);
  weaponGroup.add(ejectionPoint);

  const flashGroup = new THREE.Group();
  flashGroup.position.copy(muzzlePoint.position);
  flashGroup.visible = false;
  weaponGroup.add(flashGroup);

  const flashMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xffd584,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );

  const petalGeo = trackGeo(new THREE.ConeGeometry(0.015, 0.068, 5));
  for (let p = 0; p < 5; p++) {
    const petal = new THREE.Mesh(petalGeo, flashMat);
    petal.rotation.z = (p / 5) * Math.PI * 2;
    petal.rotation.x = Math.PI * 0.44;
    petal.position.set(
      Math.sin(petal.rotation.z) * 0.016,
      Math.cos(petal.rotation.z) * 0.016,
      -0.014
    );
    flashGroup.add(petal);
  }
  flashGroup.add(
    new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.018, 8, 8)), flashMat)
  );

  const rightGripTarget = new THREE.Object3D();
  const leftGripTarget = new THREE.Object3D();
  weaponGroup.add(rightGripTarget, leftGripTarget);

  const leftHandRestPos = new THREE.Vector3();
  const leftHandRestRot = new THREE.Euler();
  const dropLocalVec = new THREE.Vector3();
  const _reloadLerpTmp = new THREE.Vector3();

  let activeWeapon: WeaponId = 'ak47';
  let activeOptic: WeaponOptic = 'iron';
  let activeCamo: WeaponCamo = 'classic';
  let visualRevision = 1;

  // Hosted GLB weapon instances (pack firearms + RPG-7).
  // Procedural meshes remain active for blueprint AK-47, M4A1, Javelin, MP5, AT4.
  const packClones = new Map<
    WeaponId,
    {
      container: THREE.Group;
      template: NormalizedWeaponTemplate;
      parts: PackWeaponArticulatedParts;
    }
  >();

  let weaponsDisposed = false;
  let unsubHostedWeapons: (() => void) | null = null;
  const syncHostedPackClones = (applyAnchorsAfter: boolean): boolean => {
    if (weaponsDisposed) return false;
    let addedAny = false;
    for (let i = 0; i < WEAPON_CATALOG_ORDER.length; i++) {
      const wid = WEAPON_CATALOG_ORDER[i];
      if (
        wid === 'thompson' ||
        wid === 'ak47' ||
        wid === 'at4' ||
        wid === 'jokr' ||
        packClones.has(wid)
      )
        continue;
      const inst = instantiateHostedWeapon(wid);
      if (!inst) continue;
      weaponGroup.add(inst.container);
      packClones.set(wid, inst);
      addedAny = true;
    }
    if (addedAny && applyAnchorsAfter) {
      applyActiveWeaponAnchors();
    }
    return addedAny;
  };

  const hipPos = new THREE.Vector3(0.185, -0.315, -0.34);
  const hipRot = new THREE.Euler(0.01, 0.24, 0.02);
  const adsPos = new THREE.Vector3(0.165, -0.265, -0.345);
  const adsRot = new THREE.Euler(0.0, 0.0, 0.0);

  let activeWeaponScale = 1.0;
  let boneMounted = false;

  const setBoneMounted = (mounted: boolean) => {
    boneMounted = mounted;
    if (mounted) {
      root.position.set(0, 0, 0);
      root.rotation.set(0, 0, 0);
      gunPivot.position.set(
        getBoneMountedWeaponRightOffsetM(activeWeapon),
        0,
        -getBoneMountedWeaponForwardOffsetM(activeWeapon)
      );
      gunPivot.rotation.set(0, 0, 0);
    }
  };

  const getRightGripLocalOffset = (out: THREE.Vector3): THREE.Vector3 =>
    out.copy(rightGripTarget.position).multiplyScalar(activeWeaponScale);

  const getLeftGripLocalOffset = (out: THREE.Vector3): THREE.Vector3 =>
    out.copy(leftHandRestPos).multiplyScalar(activeWeaponScale);

  // Cache unscaled group-local Z-length so switching weapons while rotated or scaled never corrupts scale
  const proceduralLengthCache = new WeakMap<THREE.Group, number>();
  const measureLocalGroupLengthM = (grp: THREE.Group, fallbackM: number): number => {
    const cached = proceduralLengthCache.get(grp);
    if (cached !== undefined) return cached;
    const grpMat = new THREE.Matrix4();
    const childMat = new THREE.Matrix4();
    const tmpCorner = new THREE.Vector3();
    let minZ = Infinity;
    let maxZ = -Infinity;
    const walk = (node: THREE.Object3D, parentRelMat: THREE.Matrix4) => {
      node.updateMatrix();
      const relMat =
        node === grp
          ? grpMat.identity()
          : new THREE.Matrix4().multiplyMatrices(parentRelMat, node.matrix);
      if ((node as THREE.Mesh).isMesh) {
        const mesh = node as THREE.Mesh;
        const geo = mesh.geometry;
        if (geo) {
          if (!geo.boundingBox) geo.computeBoundingBox();
          const bb = geo.boundingBox;
          if (bb && !bb.isEmpty()) {
            const xs = [bb.min.x, bb.max.x];
            const ys = [bb.min.y, bb.max.y];
            const zs = [bb.min.z, bb.max.z];
            for (let ix = 0; ix < 2; ix++) {
              for (let iy = 0; iy < 2; iy++) {
                for (let iz = 0; iz < 2; iz++) {
                  tmpCorner.set(xs[ix], ys[iy], zs[iz]).applyMatrix4(relMat);
                  if (tmpCorner.z < minZ) minZ = tmpCorner.z;
                  if (tmpCorner.z > maxZ) maxZ = tmpCorner.z;
                }
              }
            }
          }
        }
      }
      for (const ch of node.children) {
        walk(ch, node === grp ? childMat.identity() : relMat);
      }
    };
    walk(grp, grpMat);
    const sz = Number.isFinite(minZ) && Number.isFinite(maxZ) ? maxZ - minZ : fallbackM;
    const resolved = sz > 0.05 ? sz : fallbackM;
    proceduralLengthCache.set(grp, resolved);
    return resolved;
  };

  const supportsModularOptic = (wid: WeaponId): boolean => {
    const cls = WEAPON_SPECS[wid].weaponClass;
    return (
      cls === 'ar' ||
      cls === 'dmr' ||
      cls === 'smg' ||
      cls === 'lmg' ||
      cls === 'shotgun'
    );
  };

  const applyActiveWeaponAnchors = () => {
    const activePack = packClones.get(activeWeapon);
    const hasPackModel =
      Boolean(activePack) &&
      activeWeapon !== 'thompson' &&
      activeWeapon !== 'ak47' &&
      activeWeapon !== 'jokr';

    packClones.forEach((entry, wid) => {
      entry.container.visible = hasPackModel && wid === activeWeapon;
    });

    thompsonGroup.visible = activeWeapon === 'thompson';
    garandGroup.visible = !hasPackModel && activeWeapon === 'm1garand';
    ak47Group.visible = activeWeapon === 'ak47';
    kar98kGroup.visible = !hasPackModel && activeWeapon === 'kar98k';
    bazookaGroup.visible = !hasPackModel && activeWeapon === 'bazooka';
    at4Group.visible = !hasPackModel && activeWeapon === 'at4';
    jokrGroup.visible = !hasPackModel && activeWeapon === 'jokr';
    mg42Group.visible =
      !hasPackModel &&
      activeWeapon !== 'thompson' &&
      activeWeapon !== 'm1garand' &&
      activeWeapon !== 'ak47' &&
      activeWeapon !== 'kar98k' &&
      activeWeapon !== 'bazooka' &&
      activeWeapon !== 'at4' &&
      activeWeapon !== 'jokr';

    activeWeaponScale = 1.0;
    const spec = WEAPON_SPECS[activeWeapon];
    const cls = spec.weaponClass;

    if (activeWeapon === 'thompson') {
      activeWeaponScale =
        REAL_WORLD_WEAPON_LENGTH_M.thompson /
        measureLocalGroupLengthM(thompsonGroup, REAL_WORLD_WEAPON_LENGTH_M.thompson);
      hipPos.set(0.185, -0.312, -0.32);
      hipRot.set(0.01, 0.24, 0.02);
      adsPos.set(0.165, -0.264, -0.33);
      adsRot.set(0.0, 0.0, 0.0);
      muzzlePoint.position.set(0, 0.016, -0.44);
      ejectionPoint.position.set(0.024, 0.022, -0.022);
      rightGripTarget.position.set(0.0, -0.056, 0.072);
      rightGripTarget.rotation.set(0.16, 0.04, -0.14);
      leftHandRestPos.set(0.0, -0.009, -0.188);
      leftHandRestRot.set(0, 0, 0);
      opticsRoot.position.set(0, 0, 0);
      opticsRoot.visible = true;
    } else if (activeWeapon === 'bazooka') {
      activeWeaponScale = hasPackModel
        ? 1.0
        : REAL_WORLD_WEAPON_LENGTH_M.bazooka /
          measureLocalGroupLengthM(bazookaGroup, 1.531);
      hipPos.set(0.214, -0.222, -0.282);
      hipRot.set(0.01, 0.05, 0.0);
      adsPos.set(0.208, -0.222, -0.275);
      adsRot.set(0.0, 0.0, 0.0);
      if (activePack) {
        muzzlePoint.position.copy(activePack.template.muzzlePos);
        ejectionPoint.position.set(0, activePack.template.muzzlePos.y, 0.62);
        rightGripTarget.position.copy(activePack.template.rightGripPos);
        leftHandRestPos.copy(activePack.template.leftGripPos);
      } else {
        muzzlePoint.position.set(0, 0.046, -0.67);
        ejectionPoint.position.set(0, 0.046, 0.62);
        rightGripTarget.position.set(0.0, -0.048, 0.055);
        leftHandRestPos.set(0.0, -0.048, -0.175);
      }
      rightGripTarget.rotation.set(0.12, 0.04, -0.12);
      leftHandRestRot.set(0, 0, 0);
      opticsRoot.visible = false;
    } else if (activeWeapon === 'at4') {
      activeWeaponScale =
        REAL_WORLD_WEAPON_LENGTH_M.at4 /
        measureLocalGroupLengthM(at4Group, REAL_WORLD_WEAPON_LENGTH_M.at4);
      hipPos.set(0.205, -0.218, -0.275);
      hipRot.set(0.01, 0.04, 0.0);
      adsPos.set(0.198, -0.214, -0.268);
      adsRot.set(0.0, 0.0, 0.0);
      muzzlePoint.position.set(0, 0.048, -0.5);
      ejectionPoint.position.set(0, 0.048, 0.52);
      rightGripTarget.position.set(0.0, -0.036, -0.015);
      leftHandRestPos.set(0.0, -0.032, -0.235);
      rightGripTarget.rotation.set(0.12, 0.04, -0.12);
      leftHandRestRot.set(0, 0, 0);
      opticsRoot.visible = false;
    } else if (activeWeapon === 'jokr') {
      activeWeaponScale =
        REAL_WORLD_WEAPON_LENGTH_M.jokr /
        measureLocalGroupLengthM(jokrGroup, REAL_WORLD_WEAPON_LENGTH_M.jokr);
      hipPos.set(0.232, -0.212, -0.255);
      hipRot.set(0.0, 0.0, 0.0);
      adsPos.set(0.21, -0.212, -0.255);
      adsRot.set(0.0, 0.0, 0.0);
      muzzlePoint.position.set(0, 0.056, -0.60);
      ejectionPoint.position.set(0, 0.056, 0.60);
      rightGripTarget.position.set(0.032, -0.088, -0.135);
      leftHandRestPos.set(-0.228, -0.088, -0.135);
      rightGripTarget.rotation.set(-0.26, 0.26, 0);
      leftHandRestRot.set(-0.26, -0.26, 0);
      opticsRoot.visible = false;
    } else if (cls === 'pistol') {
      hipPos.set(0.14, -0.25, -0.44);
      hipRot.set(0.0, 0.06, 0.0);
      adsPos.set(0.12, -0.215, -0.45);
      adsRot.set(0.0, 0.0, 0.0);
      if (activePack) {
        muzzlePoint.position.copy(activePack.template.muzzlePos);
        ejectionPoint.position.copy(activePack.template.ejectionPos);
        rightGripTarget.position.copy(activePack.template.rightGripPos);
        leftHandRestPos.copy(activePack.template.leftGripPos);
      } else {
        muzzlePoint.position.set(0, 0.03, -0.18);
        ejectionPoint.position.set(0.02, 0.035, -0.02);
        rightGripTarget.position.set(0.0, -0.055, 0.03);
        leftHandRestPos.set(-0.018, -0.06, 0.028);
      }
      rightGripTarget.rotation.set(0.18, 0.02, -0.12);
      // Cup/support left hand cleanly around pistol grip
      leftHandRestRot.set(0, 0.35, -0.15);
      opticsRoot.visible = false;
    } else if (cls === 'sniper') {
      hipPos.set(0.19, -0.32, -0.295);
      hipRot.set(0.01, 0.25, 0.02);
      adsPos.set(0.17, -0.27, -0.3);
      adsRot.set(0.0, 0.0, 0.0);
      if (activePack) {
        muzzlePoint.position.copy(activePack.template.muzzlePos);
        ejectionPoint.position.copy(activePack.template.ejectionPos);
        rightGripTarget.position.copy(activePack.template.rightGripPos);
        leftHandRestPos.copy(activePack.template.leftGripPos);
      } else {
        muzzlePoint.position.set(0, 0.022, -1.08);
        ejectionPoint.position.set(0.032, 0.028, 0.02);
        rightGripTarget.position.set(0.0, -0.064, 0.145);
        leftHandRestPos.set(0.0, -0.008, -0.125);
      }
      rightGripTarget.rotation.set(0.18, 0.04, -0.14);
      leftHandRestRot.set(0, 0, 0);
      opticsRoot.visible = false;
    } else if (cls === 'lmg') {
      hipPos.set(0.195, -0.325, -0.33);
      hipRot.set(0.01, 0.25, 0.02);
      adsPos.set(0.175, -0.275, -0.335);
      adsRot.set(0.0, 0.0, 0.0);
      if (activePack) {
        muzzlePoint.position.copy(activePack.template.muzzlePos);
        ejectionPoint.position.copy(activePack.template.ejectionPos);
        rightGripTarget.position.copy(activePack.template.rightGripPos);
        leftHandRestPos.copy(activePack.template.leftGripPos);
        opticsRoot.position.set(0, activePack.template.topRailY - 0.046, activePack.template.topRailZ);
      } else {
        muzzlePoint.position.set(0, 0.022, -0.7);
        ejectionPoint.position.set(0.036, 0.02, -0.02);
        rightGripTarget.position.set(0.0, -0.058, 0.095);
        leftHandRestPos.set(0.0, -0.026, -0.145);
        opticsRoot.position.set(0, 0.01, -0.015);
      }
      rightGripTarget.rotation.set(0.16, 0.04, -0.14);
      leftHandRestRot.set(0, 0, 0);
      opticsRoot.visible = supportsModularOptic(activeWeapon) && activeOptic !== 'iron';
    } else if (cls === 'shotgun') {
      hipPos.set(0.185, -0.315, -0.33);
      hipRot.set(0.01, 0.24, 0.02);
      adsPos.set(0.165, -0.265, -0.335);
      adsRot.set(0.0, 0.0, 0.0);
      if (activePack) {
        muzzlePoint.position.copy(activePack.template.muzzlePos);
        ejectionPoint.position.copy(activePack.template.ejectionPos);
        rightGripTarget.position.copy(activePack.template.rightGripPos);
        leftHandRestPos.copy(activePack.template.leftGripPos);
        opticsRoot.position.set(0, activePack.template.topRailY - 0.046, activePack.template.topRailZ);
      } else {
        muzzlePoint.position.set(0, 0.02, -0.58);
        ejectionPoint.position.set(0.024, 0.025, 0);
        rightGripTarget.position.set(0.0, -0.054, 0.095);
        leftHandRestPos.set(0.0, -0.014, -0.145);
        opticsRoot.position.set(0, 0.0, -0.01);
      }
      rightGripTarget.rotation.set(0.16, 0.04, -0.14);
      leftHandRestRot.set(0, 0, 0);
      opticsRoot.visible = supportsModularOptic(activeWeapon) && activeOptic !== 'iron';
    } else if (activeWeapon === 'mini_uzi') {
      hipPos.set(0.175, -0.30, -0.34);
      hipRot.set(0.01, 0.22, 0.02);
      adsPos.set(0.155, -0.255, -0.345);
      adsRot.set(0.0, 0.0, 0.0);
      if (activePack) {
        muzzlePoint.position.copy(activePack.template.muzzlePos);
        ejectionPoint.position.copy(activePack.template.ejectionPos);
        rightGripTarget.position.copy(activePack.template.rightGripPos);
        leftHandRestPos.copy(activePack.template.leftGripPos);
        opticsRoot.position.set(0, activePack.template.topRailY - 0.046, activePack.template.topRailZ);
      } else {
        muzzlePoint.position.set(0, 0.016, -0.28);
        ejectionPoint.position.set(0.024, 0.022, -0.01);
        rightGripTarget.position.set(0.0, -0.055, 0.05);
        leftHandRestPos.set(0.0, -0.02, -0.11);
        opticsRoot.position.set(0, 0.0, -0.01);
      }
      rightGripTarget.rotation.set(0.16, 0.04, -0.14);
      leftHandRestRot.set(0, 0, 0);
      opticsRoot.visible = activeOptic !== 'iron';
    } else {
      // Assault Rifles & M14 EBR DMR (m1garand, ak47, scarl, an94, g36, groza, m14)
      hipPos.set(0.185, -0.315, -0.335);
      hipRot.set(0.01, 0.24, 0.02);
      adsPos.set(0.165, -0.265, -0.34);
      adsRot.set(0.0, 0.0, 0.0);
      if (activeWeapon === 'm1garand' && !hasPackModel) {
        muzzlePoint.position.set(
          M4A1_CARBINE_DIMENSIONS.muzzlePoint.x,
          M4A1_CARBINE_DIMENSIONS.muzzlePoint.y,
          M4A1_CARBINE_DIMENSIONS.muzzlePoint.z
        );
        ejectionPoint.position.set(
          M4A1_CARBINE_DIMENSIONS.ejectionPoint.x,
          M4A1_CARBINE_DIMENSIONS.ejectionPoint.y,
          M4A1_CARBINE_DIMENSIONS.ejectionPoint.z
        );
        rightGripTarget.position.set(0, 0, 0);
        leftHandRestPos.set(
          M4A1_CARBINE_DIMENSIONS.leftHandSupportGrip.x,
          M4A1_CARBINE_DIMENSIONS.leftHandSupportGrip.y,
          M4A1_CARBINE_DIMENSIONS.leftHandSupportGrip.z
        );
        opticsRoot.position.set(0, m4a1Rig.topRailY - 0.044, m4a1Rig.topRailZ);
      } else if (activeWeapon === 'ak47') {
        activeWeaponScale = 1.0;
        hipPos.set(0.18, -0.305, -0.335);
        hipRot.set(0.0, 0.14, 0.0);
        adsPos.set(0.165, -0.262, -0.34);
        adsRot.set(0.0, 0.0, 0.0);
        muzzlePoint.position.set(
          AK47_RIFLE_DIMENSIONS.muzzlePoint.x,
          AK47_RIFLE_DIMENSIONS.muzzlePoint.y,
          AK47_RIFLE_DIMENSIONS.muzzlePoint.z
        );
        ejectionPoint.position.set(
          AK47_RIFLE_DIMENSIONS.ejectionPoint.x,
          AK47_RIFLE_DIMENSIONS.ejectionPoint.y,
          AK47_RIFLE_DIMENSIONS.ejectionPoint.z
        );
        rightGripTarget.position.set(0, 0, 0);
        leftHandRestPos.set(
          AK47_RIFLE_DIMENSIONS.leftHandSupportGrip.x,
          AK47_RIFLE_DIMENSIONS.leftHandSupportGrip.y,
          AK47_RIFLE_DIMENSIONS.leftHandSupportGrip.z
        );
        opticsRoot.position.set(0, ak47Rig.topRailY - 0.044, ak47Rig.topRailZ);
      } else if (activePack) {
        muzzlePoint.position.copy(activePack.template.muzzlePos);
        ejectionPoint.position.copy(activePack.template.ejectionPos);
        rightGripTarget.position.copy(activePack.template.rightGripPos);
        leftHandRestPos.copy(activePack.template.leftGripPos);
        opticsRoot.position.set(0, activePack.template.topRailY - 0.048, activePack.template.topRailZ);
      } else {
        muzzlePoint.position.set(0, 0.019, -0.52);
        ejectionPoint.position.set(0.024, 0.026, -0.005);
        rightGripTarget.position.set(0.0, -0.056, 0.088);
        leftHandRestPos.set(
          0.0,
          spec.leftGripMode === 'vertical' ? -0.042 : -0.014,
          activeWeapon === 'groza' ? -0.155 : -0.205
        );
        opticsRoot.position.set(0, 0.002, -0.005);
      }
      rightGripTarget.rotation.set(0.18, 0.04, -0.14);
      leftHandRestRot.set(0, 0, 0);
      if (activeWeapon === 'm1garand' && !hasPackModel) {
        // Detachable arched M4A1 Carry Handle shows by default (iron sights); hides for reddot / scope2x
        eotechGroup.visible = activeOptic === 'iron';
        opticsRoot.visible = activeOptic !== 'iron';
      } else {
        opticsRoot.visible = activeOptic !== 'iron';
      }
    }

    weaponGroup.scale.setScalar(activeWeaponScale);
    if (boneMounted) {
      gunPivot.position.set(
        getBoneMountedWeaponRightOffsetM(activeWeapon),
        0,
        -getBoneMountedWeaponForwardOffsetM(activeWeapon)
      );
      gunPivot.rotation.set(0, 0, 0);
    }
    flashGroup.position.copy(muzzlePoint.position);
    leftGripTarget.position.copy(leftHandRestPos);
    leftGripTarget.rotation.copy(leftHandRestRot);
    visualRevision += 1;
  };

  syncHostedPackClones(false);
  applyActiveWeaponAnchors();
  unsubHostedWeapons = subscribeHostedWeaponsReady(() => {
    syncHostedPackClones(true);
  });
  void preloadHostedWeapons();

  const setActiveWeapon = (weaponId: WeaponId) => {
    if (activeWeapon === weaponId) return;
    if (activeWeapon === 'jokr') {
      cleanupJokrSwapTubes();
      isJavelinReloadingTube = false;
      jokrFreshTubeSpawned = false;
    }
    activeWeapon = weaponId;
    applyActiveWeaponAnchors();
  };

  const getActiveWeapon = () => activeWeapon;

  const getLeftGripMode = () => WEAPON_SPECS[activeWeapon].leftGripMode;

  const getAdsLocalPos = (out: THREE.Vector3): THREE.Vector3 => out.copy(adsPos);

  const getSightLocalOffset = (out: THREE.Vector3): THREE.Vector3 => {
    const cls = WEAPON_SPECS[activeWeapon].weaponClass;
    const activePack = packClones.get(activeWeapon);
    if (cls === 'sniper') {
      const railY = activePack ? activePack.template.topRailY + 0.025 : 0.094;
      return out.set(0, railY, 0.185).multiplyScalar(activeWeaponScale);
    }
    if (cls === 'launcher') {
      return out.set(-0.088, 0.042, 0.14).multiplyScalar(activeWeaponScale);
    }
    if (cls === 'pistol') {
      const baseY = activePack ? activePack.template.topRailY + 0.01 : 0.045;
      return out.set(0, baseY, 0.12).multiplyScalar(activeWeaponScale);
    }
    if (cls === 'lmg') {
      const baseY = activePack ? activePack.template.topRailY + 0.015 : 0.072;
      return out.set(0, baseY, 0.175).multiplyScalar(activeWeaponScale);
    }
    if (activeWeapon === 'm1garand') {
      const sightY =
        activeOptic === 'iron' ? 0.168 : activeOptic === 'reddot' ? 0.152 : 0.16;
      return out.set(0, sightY, 0.06).multiplyScalar(activeWeaponScale);
    }
    const baseY = activePack ? activePack.template.topRailY : 0.056;
    if (activeOptic === 'reddot') {
      return out.set(0, baseY + 0.02, 0.095).multiplyScalar(activeWeaponScale);
    }
    if (activeOptic === 'scope2x') {
      return out.set(0, baseY + 0.024, 0.125).multiplyScalar(activeWeaponScale);
    }
    return out.set(0, baseY + 0.008, 0.17).multiplyScalar(activeWeaponScale);
  };

  const setCustomization = (camo: WeaponCamo, optic: WeaponOptic) => {
    activeOptic = optic;
    activeCamo = camo;
    if (camo === 'classic') {
      mattePolymerMat.color.setHex(0x1c2026);
      rubberGripMat.color.setHex(0x13161a);
      gunmetalMat.color.setHex(0x262b33);
      darkAnodizedMat.color.setHex(0x15181d);
    } else if (camo === 'desert') {
      mattePolymerMat.color.setHex(0xa88f64);
      rubberGripMat.color.setHex(0x6e5d40);
      gunmetalMat.color.setHex(0x6c5e49);
      darkAnodizedMat.color.setHex(0x3a3226);
    } else if (camo === 'olive') {
      mattePolymerMat.color.setHex(0x3f4c36);
      rubberGripMat.color.setHex(0x293323);
      gunmetalMat.color.setHex(0x313a30);
      darkAnodizedMat.color.setHex(0x1e241d);
    } else {
      mattePolymerMat.color.setHex(0x12151a);
      rubberGripMat.color.setHex(0x0c0f12);
      gunmetalMat.color.setHex(0x1e242c);
      darkAnodizedMat.color.setHex(0x0d1014);
    }
    mattePolymerMat.needsUpdate = true;
    rubberGripMat.needsUpdate = true;



    railMountGroup.visible = optic !== 'iron';
    redDotGroup.visible = optic === 'reddot';
    scope2xGroup.visible = optic === 'scope2x';
    applyActiveWeaponAnchors();
  };

  root.position.copy(hipPos);
  root.rotation.copy(hipRot);

  let recoilKickZ = 0;
  let recoilKickZVel = 0;
  let recoilPitch = 0;
  let recoilPitchVel = 0;
  let recoilRoll = 0;
  let boltBlowback = 0;
  let flashTimer = 0;
  let walkPhase = 0;
  let sprintBlend = 0;
  let bazookaRocketLoaded = true;
  let jokrTubeSpent = false;

  const getActiveWeaponLengthM = (): number => {
    const activePack = packClones.get(activeWeapon);
    if (activePack) return activePack.template.lengthM * activeWeaponScale;
    return REAL_WORLD_WEAPON_LENGTH_M[activeWeapon];
  };

  const syncAmmoState = (weaponId: WeaponId, ammo: number) => {
    if (weaponId === 'bazooka' || weaponId === 'at4') {
      bazookaRocketLoaded = ammo > 0;
      bLoadedRocket.visible = weaponId === 'bazooka' && bazookaRocketLoaded;
      at4FrontCap.visible = ammo > 0;
      const bPack = packClones.get('bazooka');
      if (bPack?.parts.rpgWarheadGroup) {
        bPack.parts.rpgWarheadGroup.visible = bazookaRocketLoaded;
        bPack.parts.rpgWarheadGroup.position.set(0, 0, 0);
      }
    } else if (weaponId === 'jokr') {
      jokrTubeSpent = ammo <= 0;
    }
  };

  const triggerShotVisuals = (isLastRound = false) => {
    const cls = WEAPON_SPECS[activeWeapon].weaponClass;
    const isBazooka = cls === 'launcher';
    const isHeavyKick =
      cls === 'sniper' ||
      cls === 'shotgun' ||
      cls === 'dmr' ||
      isBazooka;
    recoilKickZ = Math.min(
      isBazooka ? 0.11 : isHeavyKick ? 0.085 : 0.065,
      recoilKickZ + (isBazooka ? 0.055 : isHeavyKick ? 0.035 : 0.025)
    );
    recoilPitch = Math.min(
      isBazooka ? 0.19 : isHeavyKick ? 0.17 : 0.14,
      recoilPitch + (isBazooka ? 0.075 : isHeavyKick ? 0.055 : 0.04)
    );
    recoilRoll = (Math.random() - 0.5) * (isHeavyKick ? 0.032 : 0.02);
    boltBlowback = 1.0;
    if (activeWeapon === 'bazooka' && isLastRound) {
      bazookaRocketLoaded = false;
      bLoadedRocket.visible = false;
      const bPack = packClones.get('bazooka');
      if (bPack?.parts.rpgWarheadGroup) {
        bPack.parts.rpgWarheadGroup.visible = false;
      }
    } else if (activeWeapon === 'at4' && isLastRound) {
      bazookaRocketLoaded = false;
      at4FrontCap.visible = false;
    } else if (activeWeapon === 'jokr') {
      jokrTubeSpent = true;
    }
    flashTimer = isBazooka ? 0.055 : activeWeapon === 'thompson' ? 0.018 : 0.036;
    flashGroup.visible = activeWeapon !== 'thompson';
    flashGroup.rotation.z = Math.random() * Math.PI * 2;
    flashGroup.scale.setScalar(
      (isBazooka ? 1.25 : isHeavyKick ? 0.85 : 0.68) + Math.random() * 0.3
    );
  };

  // Single-instance temporary Javelin launch tube swap system (locked & disposed per reload cycle)
  const jokrSwapTubeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x4a533c,
      map: jokrTubeMap ?? undefined,
      bumpMap: jokrTubeBump ?? undefined,
      bumpScale: 0.004,
      roughness: 0.72,
      metalness: 0.18,
    })
  );
  let isJavelinReloadingTube = false;
  let jokrFreshTubeSpawned = false;
  let activeJokrDropTube: THREE.Group | null = null;
  let activeJokrDropTubeGeo: THREE.CylinderGeometry | null = null;
  let activeJokrFreshTube: THREE.Group | null = null;
  let activeJokrFreshTubeGeo: THREE.CylinderGeometry | null = null;

  const cleanupJokrDropTube = () => {
    if (activeJokrDropTube) {
      activeJokrDropTube.parent?.remove(activeJokrDropTube);
      activeJokrDropTube = null;
    }
    if (activeJokrDropTubeGeo) {
      activeJokrDropTubeGeo.dispose();
      activeJokrDropTubeGeo = null;
    }
  };

  const cleanupJokrFreshTube = () => {
    if (activeJokrFreshTube) {
      activeJokrFreshTube.parent?.remove(activeJokrFreshTube);
      activeJokrFreshTube = null;
    }
    if (activeJokrFreshTubeGeo) {
      activeJokrFreshTubeGeo.dispose();
      activeJokrFreshTubeGeo = null;
    }
  };

  const cleanupJokrSwapTubes = () => {
    cleanupJokrDropTube();
    cleanupJokrFreshTube();
  };

  type DroppedPropKind = 'mp5' | 'm4' | 'ak' | 'pistol' | 'barrett' | 'saw';
  interface DroppedPropEntry {
    group: THREE.Group;
    vel: THREE.Vector3;
    angVel: THREE.Vector3;
    active: boolean;
    life: number;
    halfH: number;
  }
  const makeDroppedMagGroup = (kind: DroppedPropKind): DroppedPropEntry => {
    const g = new THREE.Group();
    g.visible = false;
    let halfH = 0.04;
    if (kind === 'mp5') {
      const top = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.022, 0.074, 0.032)), darkAnodizedMat);
      top.position.set(0, -0.035, 0);
      top.rotation.x = 0.16;
      const mid = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.022, 0.076, 0.032)), gunmetalMat);
      mid.position.set(0, -0.102, -0.02);
      mid.rotation.x = 0.36;
      g.add(top, mid);
      halfH = 0.035;
    } else if (kind === 'ak') {
      const u = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.024, 0.078, 0.056)), mattePolymerMat);
      u.position.set(0, -0.038, 0);
      u.rotation.x = 0.22;
      const l = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.024, 0.08, 0.056)), gunmetalMat);
      l.position.set(0, -0.106, -0.024);
      l.rotation.x = 0.44;
      g.add(u, l);
      halfH = 0.04;
    } else if (kind === 'pistol') {
      const pMag = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.018, 0.086, 0.028)), gunmetalMat);
      pMag.position.set(0, -0.042, 0);
      const basePad = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.022, 0.012, 0.034)), rubberGripMat);
      basePad.position.set(0, -0.088, 0);
      g.add(pMag, basePad);
      halfH = 0.022;
    } else if (kind === 'm4') {
      const u = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.024, 0.08, 0.054)), gunmetalMat);
      u.position.set(0, -0.045, 0);
      u.rotation.x = 0.12;
      const l = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.024, 0.068, 0.054)), darkAnodizedMat);
      l.position.set(0, -0.105, -0.014);
      l.rotation.x = 0.28;
      g.add(u, l);
      halfH = 0.038;
    } else if (kind === 'barrett') {
      const b = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.044, 0.135, 0.145)), gunmetalMat);
      b.position.set(0, -0.06, -0.01);
      g.add(b);
      halfH = 0.065;
    } else {
      const box = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.095, 0.115, 0.145)), oliveDrabMat);
      g.add(box);
      halfH = 0.058;
    }
    worldFxGroup.add(g);
    return {
      group: g,
      vel: new THREE.Vector3(),
      angVel: new THREE.Vector3(),
      active: false,
      life: 0,
      halfH,
    };
  };

  const droppedProps: Record<DroppedPropKind, DroppedPropEntry> = {
    mp5: makeDroppedMagGroup('mp5'),
    m4: makeDroppedMagGroup('m4'),
    ak: makeDroppedMagGroup('ak'),
    pistol: makeDroppedMagGroup('pistol'),
    barrett: makeDroppedMagGroup('barrett'),
    saw: makeDroppedMagGroup('saw'),
  };
  const _dropPos = new THREE.Vector3();
  const _dropQuat = new THREE.Quaternion();
  const _dropSideVel = new THREE.Vector3();
  const _magDropWorldOffset = new THREE.Vector3();
  let dropTriggeredForReload = false;

  const spawnPhysicalDrop = (
    kind: DroppedPropKind,
    sourceObj: THREE.Object3D,
    localOffset?: THREE.Vector3
  ) => {
    const entry = droppedProps[kind];
    sourceObj.updateMatrixWorld(true);
    sourceObj.getWorldPosition(_dropPos);
    sourceObj.getWorldQuaternion(_dropQuat);
    if (localOffset) {
      _magDropWorldOffset.copy(localOffset).multiplyScalar(activeWeaponScale).applyQuaternion(_dropQuat);
      _dropPos.add(_magDropWorldOffset);
    }
    entry.group.position.copy(_dropPos);
    entry.group.quaternion.copy(_dropQuat);
    entry.group.scale.setScalar(activeWeaponScale);
    entry.group.visible = true;
    entry.active = true;
    entry.life = 2.6;
    _dropSideVel.set(-0.45, -0.55, 0.25).applyQuaternion(_dropQuat);
    entry.vel.copy(_dropSideVel);
    entry.angVel.set(2.8, -1.6, 2.2);
  };

  // Live Visible Per-Weapon Reload Prop Group (works across all procedural & GLB pack weapons!)
  const crimsonShellMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x9e1c24, roughness: 0.45, metalness: 0.12 })
  );
  const leftHandReloadPropGroup = new THREE.Group();
  leftHandReloadPropGroup.visible = false;
  weaponGroup.add(leftHandReloadPropGroup);

  const reloadPropArMag = new THREE.Group();
  {
    const u = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.024, 0.075, 0.052)), gunmetalMat);
    u.position.set(0, 0.036, 0);
    const l = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.024, 0.068, 0.052)), darkAnodizedMat);
    l.position.set(0, -0.028, -0.012);
    l.rotation.x = 0.2;
    reloadPropArMag.add(u, l);
  }
  const reloadPropAkMag = new THREE.Group();
  {
    const u = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.024, 0.076, 0.054)), mattePolymerMat);
    u.position.set(0, 0.036, 0);
    u.rotation.x = 0.18;
    const l = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.024, 0.078, 0.054)), gunmetalMat);
    l.position.set(0, -0.032, -0.024);
    l.rotation.x = 0.42;
    reloadPropAkMag.add(u, l);
  }
  const reloadPropSmgMag = new THREE.Group();
  {
    const s = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.02, 0.15, 0.028)), darkAnodizedMat);
    reloadPropSmgMag.add(s);
  }
  const reloadPropSniperMag = new THREE.Group();
  {
    const s = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.04, 0.115, 0.125)), gunmetalMat);
    const base = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.044, 0.012, 0.13)), darkAnodizedMat);
    base.position.set(0, -0.06, 0);
    reloadPropSniperMag.add(s, base);
  }
  const reloadPropStripperClip = new THREE.Group();
  {
    const clipBar = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.012, 0.018, 0.075)), chromeBoltMat);
    reloadPropStripperClip.add(clipBar);
    for (let i = -2; i <= 2; i++) {
      const c = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.0042, 0.0048, 0.048, 6)), brassMat);
      c.position.set(0, -0.014, i * 0.013);
      reloadPropStripperClip.add(c);
    }
  }
  const reloadPropShotgunShell = new THREE.Group();
  {
    const hull = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.0092, 0.0092, 0.052, 10)), crimsonShellMat);
    hull.rotation.x = Math.PI / 2;
    const head = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.0098, 0.0098, 0.015, 10)), brassMat);
    head.rotation.x = Math.PI / 2;
    head.position.set(0, 0, 0.032);
    reloadPropShotgunShell.add(hull, head);
  }
  const reloadPropPistolMag = new THREE.Group();
  {
    const body = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.018, 0.088, 0.028)), gunmetalMat);
    const pad = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.022, 0.012, 0.032)), rubberGripMat);
    pad.position.set(0, -0.046, 0);
    reloadPropPistolMag.add(body, pad);
  }
  const reloadPropSpeedloader = new THREE.Group();
  {
    const knob = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.016, 0.016, 0.022, 10)), chromeBoltMat);
    knob.rotation.x = Math.PI / 2;
    knob.position.set(0, 0, 0.024);
    reloadPropSpeedloader.add(knob);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const rnd = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.0042, 0.0042, 0.034, 6)), brassMat);
      rnd.rotation.x = Math.PI / 2;
      rnd.position.set(Math.cos(a) * 0.011, Math.sin(a) * 0.011, 0.0);
      reloadPropSpeedloader.add(rnd);
    }
  }
  const reloadPropSawBox = new THREE.Group();
  {
    const box = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.095, 0.11, 0.14)), oliveDrabMat);
    reloadPropSawBox.add(box);
  }
  const reloadPropRpgRocket = new THREE.Group();
  {
    const stem = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.016, 0.016, 0.3, 12)), darkAnodizedMat);
    stem.rotation.x = Math.PI / 2;
    stem.position.set(0, 0, 0.15);
    const coneFront = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.018, 0.045, 0.16, 14)), oliveDrabMat);
    coneFront.rotation.x = Math.PI / 2;
    coneFront.position.set(0, 0, -0.07);
    const coneRear = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.045, 0.02, 0.1, 14)), oliveDrabMat);
    coneRear.rotation.x = Math.PI / 2;
    coneRear.position.set(0, 0, 0.055);
    const fuseTip = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.005, 0.015, 0.07, 10)), chromeBoltMat);
    fuseTip.rotation.x = Math.PI / 2;
    fuseTip.position.set(0, 0, -0.18);
    reloadPropRpgRocket.add(stem, coneFront, coneRear, fuseTip);
  }
  const reloadPropJokrTube = new THREE.Group();
  {
    const tube = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.068, 0.068, 0.92, 14)), oliveDrabMat);
    tube.rotation.x = Math.PI / 2;
    const fc = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.086, 0.082, 0.12, 14)), rubberGripMat);
    fc.rotation.x = Math.PI / 2;
    fc.position.set(0, 0, -0.48);
    reloadPropJokrTube.add(tube, fc);
  }
  leftHandReloadPropGroup.add(
    reloadPropArMag,
    reloadPropAkMag,
    reloadPropSmgMag,
    reloadPropSniperMag,
    reloadPropStripperClip,
    reloadPropShotgunShell,
    reloadPropPistolMag,
    reloadPropSpeedloader,
    reloadPropSawBox,
    reloadPropRpgRocket,
    reloadPropJokrTube
  );

  const selectLeftReloadProp = (
    kind:
      | 'none'
      | 'ar'
      | 'ak'
      | 'smg'
      | 'sniper'
      | 'stripper'
      | 'shell'
      | 'pistol'
      | 'speedloader'
      | 'saw'
      | 'rpg'
      | 'jokr'
  ) => {
    leftHandReloadPropGroup.visible = kind !== 'none';
    reloadPropArMag.visible = kind === 'ar';
    reloadPropAkMag.visible = kind === 'ak';
    reloadPropSmgMag.visible = kind === 'smg';
    reloadPropSniperMag.visible = kind === 'sniper';
    reloadPropStripperClip.visible = kind === 'stripper';
    reloadPropShotgunShell.visible = kind === 'shell';
    reloadPropPistolMag.visible = kind === 'pistol';
    reloadPropSpeedloader.visible = kind === 'speedloader';
    reloadPropSawBox.visible = kind === 'saw';
    reloadPropRpgRocket.visible = kind === 'rpg';
    reloadPropJokrTube.visible = kind === 'jokr';
  };

  const reloadPoseState: WeaponReloadPose = {
    active: false,
    weaponOffset: new THREE.Vector3(),
    weaponRotOffset: new THREE.Euler(0, 0, 0, 'YXZ'),
    pouchPullBlend: 0,
    pouchLocalOffset: new THREE.Vector3(-0.14, -0.22, -0.06),
    leftGripSlapPose: false,
    leftGripFlatBlend: 0,
  };

  const getReloadPose = (): WeaponReloadPose => reloadPoseState;

  const resetArticulatedParts = () => {
    leftHandReloadPropGroup.visible = false;
    leftHandReloadPropGroup.position.set(0, 0, 0);
    leftHandReloadPropGroup.rotation.set(0, 0, 0);

    tBoltGroup.position.set(0, 0, 0);
    mp5CockHandle.rotation.set(0, 0, Math.PI / 2);
    mp5CockHandle.position.set(-0.022, 0.03, -0.145);
    drumGroup.visible = true;
    drumGroup.position.set(0, 0, 0);
    drumGroup.rotation.set(0, 0, 0);

    gBoltGroup.position.set(0, 0, 0);
    gMagGroup.visible = true;
    gMagGroup.position.set(
      M4A1_CARBINE_DIMENSIONS.magWellCenter.x,
      M4A1_CARBINE_DIMENSIONS.magWellCenter.y,
      M4A1_CARBINE_DIMENSIONS.magWellCenter.z
    );
    gMagGroup.rotation.set(0, 0, 0);

    akBoltGroup.position.set(0, 0, 0);
    akMagGroup.visible = true;
    akMagGroup.position.set(
      AK47_RIFLE_DIMENSIONS.magWellCenter.x,
      AK47_RIFLE_DIMENSIONS.magWellCenter.y,
      AK47_RIFLE_DIMENSIONS.magWellCenter.z
    );
    akMagGroup.rotation.set(0, 0, 0);

    kBoltGroup.position.set(0, 0, 0);
    kBoltHandlePivot.rotation.set(0, 0, 0);
    kMagGroup.visible = true;
    kMagGroup.position.set(0, -0.038, -0.035);
    kMagGroup.rotation.set(0, 0, 0);

    mBoltGroup.position.set(0, 0, 0);
    mTopCoverPivot.rotation.set(0, 0, 0);
    mDrumGroup.visible = true;
    mDrumGroup.position.set(0, -0.068, -0.045);
    mDrumGroup.rotation.set(0, 0, 0);
    mAmmoBeltGroup.visible = true;
    mAmmoBeltGroup.position.set(0, -0.068, -0.045);
    mAmmoBeltGroup.rotation.set(0, 0, 0);

    bLoadedRocket.position.set(0, 0, 0);
    bLoadedRocket.rotation.set(0, 0, 0);
    bLoadedRocket.visible = bazookaRocketLoaded;

    jTubeGroup.visible = true;
    jTubeGroup.position.set(0, 0, 0);
    jTubeGroup.rotation.set(0, 0, 0);

    // Reset GLB articulated sub-assemblies (RPG warhead, optional magazines)
    packClones.forEach((entry, wid) => {
      if (entry.parts.rpgWarheadGroup) {
        entry.parts.rpgWarheadGroup.position.set(0, 0, 0);
        entry.parts.rpgWarheadGroup.rotation.set(0, 0, 0);
        entry.parts.rpgWarheadGroup.visible =
          wid === 'bazooka' ? bazookaRocketLoaded : true;
      }
      if (entry.parts.magGroup) {
        entry.parts.magGroup.position.set(0, 0, 0);
        entry.parts.magGroup.rotation.set(0, 0, 0);
        entry.parts.magGroup.visible = true;
      }
    });
  };

  const update = (
    delta: number,
    elapsed: number,
    moveSpeedNorm: number,
    isGrounded: boolean,
    isSprinting: boolean,
    aimBlend: number,
    reloadProgress: number | null,
    stridePhase?: number,
    lobbyStance = false,
    reloadRoundsToLoad?: number,
    floorY = 0
  ) => {
    if (flashTimer > 0) {
      flashTimer -= delta;
      if (flashTimer <= 0) flashGroup.visible = false;
    }

    // Update physical dropped magazines / ammo boxes under gravity
    const dropKeys: DroppedPropKind[] = ['mp5', 'm4', 'ak', 'pistol', 'barrett', 'saw'];
    for (let i = 0; i < dropKeys.length; i++) {
      const entry = droppedProps[dropKeys[i]];
      if (!entry.active) continue;
      entry.life -= delta;
      if (entry.life <= 0) {
        entry.active = false;
        entry.group.visible = false;
        continue;
      }
      entry.vel.y -= 9.8 * delta;
      entry.group.position.addScaledVector(entry.vel, delta);
      entry.group.rotation.x += entry.angVel.x * delta;
      entry.group.rotation.y += entry.angVel.y * delta;
      entry.group.rotation.z += entry.angVel.z * delta;
      const minY = floorY + entry.halfH;
      if (entry.group.position.y <= minY) {
        entry.group.position.y = minY;
        if (entry.vel.y < -0.5) {
          entry.vel.y = Math.abs(entry.vel.y) * 0.22;
          entry.vel.x *= 0.45;
          entry.vel.z *= 0.45;
          entry.angVel.multiplyScalar(0.35);
        } else {
          entry.vel.set(0, 0, 0);
          entry.angVel.set(0, 0, 0);
        }
      }
    }

    if (delta > 0) {
      const clampedDt = Math.min(0.1, delta);
      const steps = clampedDt > 0.02 ? 2 : 1;
      const subDt = clampedDt / steps;
      const k = 180;
      const c = 24;
      for (let s = 0; s < steps; s++) {
        const forceZ = -k * recoilKickZ - c * recoilKickZVel;
        recoilKickZVel += forceZ * subDt;
        recoilKickZ += recoilKickZVel * subDt;

        const forceP = -k * recoilPitch - c * recoilPitchVel;
        recoilPitchVel += forceP * subDt;
        recoilPitch += recoilPitchVel * subDt;
      }
      if (Math.abs(recoilKickZ) < 1e-5 && Math.abs(recoilKickZVel) < 1e-4) {
        recoilKickZ = 0;
        recoilKickZVel = 0;
      }
      if (Math.abs(recoilPitch) < 1e-5 && Math.abs(recoilPitchVel) < 1e-4) {
        recoilPitch = 0;
        recoilPitchVel = 0;
      }
    }
    recoilRoll = THREE.MathUtils.damp(recoilRoll, 0, 18, delta);
    boltBlowback = THREE.MathUtils.damp(boltBlowback, 0, 26, delta);

    const wantTacticalSprint =
      isSprinting &&
      isGrounded &&
      moveSpeedNorm > 0.3 &&
      aimBlend < 0.15 &&
      reloadProgress === null;

    sprintBlend = THREE.MathUtils.damp(
      sprintBlend,
      wantTacticalSprint ? 1 : 0,
      wantTacticalSprint ? 9 : 22,
      delta
    );

    root.position.lerpVectors(hipPos, adsPos, aimBlend);
    root.rotation.set(
      THREE.MathUtils.lerp(hipRot.x, adsRot.x, aimBlend),
      THREE.MathUtils.lerp(hipRot.y, adsRot.y, aimBlend),
      THREE.MathUtils.lerp(hipRot.z, adsRot.z, aimBlend)
    );

    if (isGrounded && moveSpeedNorm > 0.05) {
      walkPhase += delta * (6.5 + moveSpeedNorm * 5.2);
    }
    const syncPhase = stridePhase !== undefined ? stridePhase : walkPhase;

    const adsSwaySuppression = THREE.MathUtils.clamp(1 - aimBlend * 2.5, 0, 1);
    const swayScale = adsSwaySuppression * (1 - sprintBlend * 0.6);
    let swayX = Math.sin(elapsed * 1.6) * 0.0024 * swayScale;
    let swayY = Math.cos(elapsed * 2.1) * 0.0019 * swayScale;
    if (isGrounded && moveSpeedNorm > 0.05) {
      const moveSwayGain = 0.0115;
      swayX += Math.sin(syncPhase) * moveSwayGain * moveSpeedNorm * swayScale;
      swayY += -Math.abs(Math.cos(syncPhase)) * (moveSwayGain * 0.82) * moveSpeedNorm * swayScale;
    }

    const isBazookaSprint =
      activeWeapon === 'bazooka' || activeWeapon === 'at4' || activeWeapon === 'jokr';
    const sprintPosX =
      ((isBazookaSprint ? 0.01 : -0.042) + Math.sin(syncPhase) * 0.018) * sprintBlend;
    const sprintPosY =
      ((isBazookaSprint ? 0.032 : 0.048) + Math.abs(Math.cos(syncPhase)) * 0.016) *
      sprintBlend;
    const sprintPosZ =
      ((isBazookaSprint ? -0.035 : -0.052) + Math.cos(syncPhase) * 0.012) * sprintBlend;
    const sprintRotX =
      ((isBazookaSprint ? 0.24 : 0.62) - Math.abs(Math.sin(syncPhase)) * 0.04) *
      sprintBlend;
    const sprintRotY =
      ((isBazookaSprint ? 0.28 : 0.44) + Math.sin(syncPhase) * 0.03) * sprintBlend;
    const sprintRotZ =
      ((isBazookaSprint ? 0.06 : 0.14) + Math.sin(syncPhase) * 0.035) * sprintBlend;

    let reloadTiltX = 0;
    let reloadTiltY = 0;
    let reloadTiltZ = 0;
    let reloadOffsetY = 0;
    let reloadBoltPull = 0;

    resetArticulatedParts();

    if (activeWeapon !== 'jokr' && (activeJokrDropTube || activeJokrFreshTube || isJavelinReloadingTube || jokrFreshTubeSpawned)) {
      cleanupJokrSwapTubes();
      isJavelinReloadingTube = false;
      jokrFreshTubeSpawned = false;
    }

    if (reloadProgress === null) {
      dropTriggeredForReload = false;
      cleanupJokrSwapTubes();
      isJavelinReloadingTube = false;
      jokrFreshTubeSpawned = false;
      reloadPoseState.active = false;
      reloadPoseState.weaponOffset.set(0, 0, 0);
      reloadPoseState.weaponRotOffset.set(0, 0, 0, 'YXZ');
      reloadPoseState.pouchPullBlend = 0;
      reloadPoseState.leftGripSlapPose = false;
      reloadPoseState.leftGripFlatBlend = 0;
      leftGripTarget.position.copy(leftHandRestPos);
      leftGripTarget.rotation.copy(leftHandRestRot);
    } else {
      const p = THREE.MathUtils.clamp(reloadProgress, 0, 1);
      reloadPoseState.active = true;
      reloadPoseState.pouchPullBlend = 0;
      reloadPoseState.pouchLocalOffset.set(-0.14, -0.22, -0.06);
      reloadPoseState.leftGripSlapPose = false;
      reloadPoseState.leftGripFlatBlend = 0;

      const smooth = (a: number, b: number) => {
        const t = THREE.MathUtils.clamp((p - a) / Math.max(1e-4, b - a), 0, 1);
        return t * t * (3 - 2 * t);
      };

      const activeCls = WEAPON_SPECS[activeWeapon].weaponClass;
      const activePackEntry = packClones.get(activeWeapon);
      const hasPackModel =
        Boolean(activePackEntry) && activeWeapon !== 'thompson' && activeWeapon !== 'jokr';
      const activePackParts = activePackEntry?.parts ?? null;
      const rg = rightGripTarget.position;

      // Tactile bell-curve bump impulse for magazine seating / shell click / bolt lock / tube latch
      const seatBump = (at: number, width = 0.08): number => {
        const d = (p - at) / width;
        return Math.abs(d) >= 1 ? 0 : Math.cos(d * Math.PI * 0.5) ** 2;
      };

      const deg35 = (35 * Math.PI) / 180; // ~0.6109 rad (tilt top LEFT = +Z)
      const deg45 = (45 * Math.PI) / 180; // ~0.7854 rad (shotgun loading tilt)

      if (activeWeapon === 'thompson') {
        // 1. MP5 SD Tactical: tilt 35° left -> drop curved mag -> insert fresh curved mag (bump) -> iconic HK Slap!
        const cantIn = p < 0.15 ? smooth(0, 0.15) : p > 0.89 ? 1 - smooth(0.89, 1) : 1;
        const magBump = seatBump(0.58, 0.075);
        reloadTiltX = 0.18 * cantIn - 0.06 * magBump;
        reloadTiltY = 0.36 * cantIn;
        reloadTiltZ = deg35 * cantIn;
        reloadOffsetY = -0.025 * cantIn + 0.022 * magBump;
        reloadPoseState.weaponOffset.set(-0.015 * cantIn, -0.02 * cantIn + 0.022 * magBump, 0.01 * cantIn);
        reloadPoseState.weaponRotOffset.set(reloadTiltX, reloadTiltY, reloadTiltZ, 'YXZ');

        if (p >= 0.14 && !dropTriggeredForReload) {
          dropTriggeredForReload = true;
          spawnPhysicalDrop('mp5', drumGroup);
        }

        if (p < 0.14) {
          const t = smooth(0, 0.14);
          drumGroup.visible = true;
          drumGroup.position.set(0, 0, 0);
          leftGripTarget.position.set(0, THREE.MathUtils.lerp(leftHandRestPos.y, -0.09, t), THREE.MathUtils.lerp(leftHandRestPos.z, -0.068, t));
          leftGripTarget.rotation.set(-0.18 * t, 0, 0);
        } else if (p < 0.36) {
          drumGroup.visible = false;
          const t = smooth(0.14, 0.34);
          reloadPoseState.pouchPullBlend = t;
          leftGripTarget.position.set(-0.06, -0.17, 0.04);
        } else if (p < 0.62) {
          const t = smooth(0.36, 0.58);
          reloadPoseState.pouchPullBlend = 1 - t;
          drumGroup.visible = true;
          const magY = THREE.MathUtils.lerp(-0.17, 0, t);
          drumGroup.position.set(0, magY, 0);
          leftGripTarget.position.set(0, magY - 0.08, -0.068);
          leftGripTarget.rotation.set(-0.18, 0, 0);
        } else if (p < 0.89) {
          drumGroup.visible = true;
          drumGroup.position.set(0, 0, 0);
          if (p < 0.72) {
            const t = smooth(0.62, 0.72);
            leftGripTarget.position.set(
              THREE.MathUtils.lerp(0, -0.034, t),
              THREE.MathUtils.lerp(-0.08, 0.036, t),
              THREE.MathUtils.lerp(-0.068, -0.145, t)
            );
          } else if (p < 0.79) {
            const t = smooth(0.72, 0.79);
            reloadBoltPull = t;
            mp5CockHandle.rotation.x = -0.35 * t;
            leftGripTarget.position.set(-0.034, 0.036 + 0.014 * t, -0.145 + t * 0.065);
          } else {
            const slapT = smooth(0.79, 0.87);
            reloadPoseState.leftGripSlapPose = true;
            reloadPoseState.leftGripFlatBlend = 1;
            reloadBoltPull = Math.max(0, 1 - slapT * 2.2);
            mp5CockHandle.rotation.x = -0.35 * Math.max(0, 1 - slapT * 2.0);
            const chopY = THREE.MathUtils.lerp(0.055, -0.035, Math.sin(Math.min(1, slapT * 1.2) * (Math.PI * 0.5)));
            leftGripTarget.position.set(-0.04, chopY, -0.13);
            leftGripTarget.rotation.set(-0.45, 0.25, -0.4);
          }
        } else {
          const t = smooth(0.89, 1);
          leftGripTarget.position.set(
            THREE.MathUtils.lerp(-0.04, leftHandRestPos.x, t),
            THREE.MathUtils.lerp(-0.03, leftHandRestPos.y, t),
            THREE.MathUtils.lerp(-0.13, leftHandRestPos.z, t)
          );
          leftGripTarget.rotation.set(THREE.MathUtils.lerp(-0.35, 0, t), 0, 0);
        }
      } else if (activeWeapon === 'groza') {
        // 2. OTs-14 Groza Bullpup: tilt 35° left -> reach BEHIND trigger/grip to rear bullpup magwell -> rock in curved 7.62 mag -> rack handle
        const cantIn = p < 0.14 ? smooth(0, 0.14) : p > 0.88 ? 1 - smooth(0.88, 1) : 1;
        const magBump = seatBump(0.6, 0.075);
        reloadTiltX = 0.2 * cantIn - 0.05 * magBump;
        reloadTiltY = 0.42 * cantIn;
        reloadTiltZ = deg35 * cantIn;
        reloadOffsetY = -0.02 * cantIn + 0.02 * magBump;
        reloadPoseState.weaponOffset.set(0.015 * cantIn, -0.015 * cantIn + 0.02 * magBump, -0.035 * cantIn);
        reloadPoseState.weaponRotOffset.set(reloadTiltX, reloadTiltY, reloadTiltZ, 'YXZ');

        const magZ = rg.z + 0.145;
        const magY = rg.y - 0.03;
        if (p >= 0.15 && !dropTriggeredForReload) {
          dropTriggeredForReload = true;
          dropLocalVec.set(0, magY, magZ);
          spawnPhysicalDrop('ak', weaponGroup, dropLocalVec);
        }
        if (activePackParts?.magGroup) {
          if (p < 0.15) activePackParts.magGroup.visible = true;
          else if (p < 0.36) activePackParts.magGroup.visible = false;
          else {
            const t = smooth(0.36, 0.6);
            activePackParts.magGroup.visible = true;
            activePackParts.magGroup.position.set(0, THREE.MathUtils.lerp(-0.14, 0, t), 0);
          }
        }

        if (p < 0.15) {
          const t = smooth(0, 0.15);
          leftGripTarget.position.set(
            THREE.MathUtils.lerp(leftHandRestPos.x, 0, t),
            THREE.MathUtils.lerp(leftHandRestPos.y, magY - 0.06, t),
            THREE.MathUtils.lerp(leftHandRestPos.z, magZ, t)
          );
          leftGripTarget.rotation.set(-0.22 * t, 0, 0);
        } else if (p < 0.36) {
          const t = smooth(0.15, 0.34);
          reloadPoseState.pouchPullBlend = t;
          selectLeftReloadProp('ak');
          leftHandReloadPropGroup.position.set(-0.04, magY - 0.14, magZ + 0.02);
          leftGripTarget.position.set(-0.04, magY - 0.15, magZ + 0.02);
        } else if (p < 0.64) {
          const t = smooth(0.36, 0.6);
          reloadPoseState.pouchPullBlend = 1 - t;
          selectLeftReloadProp(activePackParts?.magGroup ? 'none' : 'ak');
          const curY = THREE.MathUtils.lerp(magY - 0.14, magY, t);
          leftHandReloadPropGroup.position.set(0, curY, magZ);
          leftHandReloadPropGroup.rotation.set(0.35 * (1 - t), 0, 0);
          leftGripTarget.position.set(0, curY - 0.055, magZ - 0.01);
          leftGripTarget.rotation.set(-0.2, 0, 0);
        } else if (p < 0.88) {
          selectLeftReloadProp('none');
          if (p < 0.75) {
            const t = smooth(0.64, 0.75);
            leftGripTarget.position.set(
              THREE.MathUtils.lerp(0, 0.026, t),
              THREE.MathUtils.lerp(magY - 0.055, rg.y + 0.075, t),
              THREE.MathUtils.lerp(magZ, rg.z - 0.04, t)
            );
          } else {
            const rack = Math.sin(smooth(0.75, 0.88) * Math.PI);
            reloadBoltPull = rack;
            leftGripTarget.position.set(0.026, rg.y + 0.075, rg.z - 0.04 + rack * 0.068);
          }
        } else {
          selectLeftReloadProp('none');
          const t = smooth(0.88, 1);
          leftGripTarget.position.lerpVectors(_reloadLerpTmp.set(0.026, rg.y + 0.075, rg.z - 0.04), leftHandRestPos, t);
          leftGripTarget.rotation.set(0, 0, 0);
        }
      } else if (activeWeapon === 'ak47' || activeWeapon === 'an94') {
        // 3. Kalashnikov AK-47 / AN-94: tilt 35° left -> rock-and-lock curved mag (recoil bump) -> right charging handle rack
        const cantIn = p < 0.14 ? smooth(0, 0.14) : p > 0.89 ? 1 - smooth(0.89, 1) : 1;
        const magBump = seatBump(0.6, 0.075);
        reloadTiltX = 0.16 * cantIn - 0.05 * magBump;
        reloadTiltY = 0.36 * cantIn;
        reloadTiltZ = deg35 * cantIn;
        reloadOffsetY = -0.025 * cantIn + 0.022 * magBump;
        reloadPoseState.weaponOffset.set(-0.015 * cantIn, -0.02 * cantIn + 0.022 * magBump, 0.01 * cantIn);
        reloadPoseState.weaponRotOffset.set(reloadTiltX, reloadTiltY, reloadTiltZ, 'YXZ');

        const magZ =
          activeWeapon === 'ak47'
            ? AK47_RIFLE_DIMENSIONS.magWellCenter.z
            : rg.z - 0.195;
        const magY =
          activeWeapon === 'ak47'
            ? AK47_RIFLE_DIMENSIONS.magWellCenter.y
            : rg.y - 0.035;
        const activeAkMag = activeWeapon === 'ak47' ? akMagGroup : activePackParts?.magGroup;
        if (p >= 0.15 && !dropTriggeredForReload) {
          dropTriggeredForReload = true;
          if (activeWeapon === 'ak47') {
            spawnPhysicalDrop('ak', akMagGroup);
          } else {
            dropLocalVec.set(0, magY, magZ);
            spawnPhysicalDrop('ak', weaponGroup, dropLocalVec);
          }
        }
        if (activeAkMag) {
          if (p < 0.15) activeAkMag.visible = true;
          else if (p < 0.36) activeAkMag.visible = false;
          else {
            const t = smooth(0.36, 0.6);
            activeAkMag.visible = true;
            if (activeWeapon === 'ak47') {
              activeAkMag.position.set(
                AK47_RIFLE_DIMENSIONS.magWellCenter.x,
                THREE.MathUtils.lerp(magY - 0.14, magY, t),
                magZ
              );
            } else {
              activeAkMag.position.set(0, THREE.MathUtils.lerp(-0.14, 0, t), 0);
            }
            activeAkMag.rotation.set(THREE.MathUtils.lerp(-0.48, 0, smooth(0.45, 0.6)), 0, 0);
          }
        }

        if (p < 0.15) {
          const t = smooth(0, 0.15);
          leftGripTarget.position.set(
            THREE.MathUtils.lerp(leftHandRestPos.x, 0, t),
            THREE.MathUtils.lerp(leftHandRestPos.y, magY - 0.06, t),
            THREE.MathUtils.lerp(leftHandRestPos.z, magZ, t)
          );
          leftGripTarget.rotation.set(-0.22 * t, 0, 0);
        } else if (p < 0.36) {
          const t = smooth(0.15, 0.34);
          reloadPoseState.pouchPullBlend = t;
          selectLeftReloadProp('ak');
          leftHandReloadPropGroup.position.set(-0.05, magY - 0.14, magZ + 0.04);
          leftGripTarget.position.set(-0.05, magY - 0.15, magZ + 0.04);
        } else if (p < 0.64) {
          const t = smooth(0.36, 0.6);
          reloadPoseState.pouchPullBlend = 1 - t;
          selectLeftReloadProp(activeAkMag ? 'none' : 'ak');
          const curY = THREE.MathUtils.lerp(magY - 0.14, magY, t);
          const rockAngle = THREE.MathUtils.lerp(-0.48, 0, smooth(0.45, 0.6));
          leftHandReloadPropGroup.position.set(0, curY, magZ);
          leftHandReloadPropGroup.rotation.set(rockAngle, 0, 0);
          leftGripTarget.position.set(0, curY - 0.055, magZ);
          leftGripTarget.rotation.set(-0.24 * (1 - t), 0, 0);
        } else if (p < 0.89) {
          selectLeftReloadProp('none');
          if (p < 0.74) {
            const t = smooth(0.64, 0.74);
            leftGripTarget.position.set(
              THREE.MathUtils.lerp(0, 0.028, t),
              THREE.MathUtils.lerp(magY - 0.055, rg.y + 0.062, t),
              THREE.MathUtils.lerp(magZ, rg.z - 0.085, t)
            );
          } else {
            const rack = Math.sin(smooth(0.74, 0.88) * Math.PI);
            reloadBoltPull = rack;
            leftGripTarget.position.set(0.028, rg.y + 0.062, rg.z - 0.085 + rack * 0.075);
            leftGripTarget.rotation.set(0.15, -0.25, -0.2);
          }
        } else {
          selectLeftReloadProp('none');
          const t = smooth(0.89, 1);
          leftGripTarget.position.lerpVectors(_reloadLerpTmp.set(0.028, rg.y + 0.062, rg.z - 0.085), leftHandRestPos, t);
          leftGripTarget.rotation.set(0, 0, 0);
        }
      } else if (activeWeapon === 'mini_uzi') {
        // 4. Mini Uzi: tilt 35° left -> stick mag straight up through grip (recoil bump) -> top charging knob
        const cantIn = p < 0.14 ? smooth(0, 0.14) : p > 0.88 ? 1 - smooth(0.88, 1) : 1;
        const magBump = seatBump(0.6, 0.075);
        reloadTiltX = 0.2 * cantIn - 0.05 * magBump;
        reloadTiltY = 0.34 * cantIn;
        reloadTiltZ = deg35 * cantIn;
        reloadOffsetY = 0.02 * magBump;
        reloadPoseState.weaponOffset.set(-0.015 * cantIn, -0.02 * cantIn + 0.02 * magBump, 0.01 * cantIn);
        reloadPoseState.weaponRotOffset.set(reloadTiltX, reloadTiltY, reloadTiltZ, 'YXZ');

        if (p >= 0.14 && !dropTriggeredForReload) {
          dropTriggeredForReload = true;
          dropLocalVec.set(0, rg.y - 0.06, rg.z);
          spawnPhysicalDrop('mp5', weaponGroup, dropLocalVec);
        }
        if (activePackParts?.magGroup) {
          if (p < 0.14) activePackParts.magGroup.visible = true;
          else if (p < 0.34) activePackParts.magGroup.visible = false;
          else {
            const t = smooth(0.34, 0.62);
            activePackParts.magGroup.visible = true;
            activePackParts.magGroup.position.set(0, THREE.MathUtils.lerp(-0.14, 0, t), 0);
          }
        }

        if (p < 0.34) {
          const t = smooth(0.05, 0.34);
          reloadPoseState.pouchPullBlend = t;
          selectLeftReloadProp('smg');
          leftHandReloadPropGroup.position.set(-0.05, rg.y - 0.16, rg.z + 0.02);
          leftGripTarget.position.set(-0.05, rg.y - 0.18, rg.z + 0.02);
        } else if (p < 0.64) {
          const t = smooth(0.34, 0.62);
          reloadPoseState.pouchPullBlend = 1 - t;
          selectLeftReloadProp(activePackParts?.magGroup ? 'none' : 'smg');
          const yCur = THREE.MathUtils.lerp(rg.y - 0.18, rg.y - 0.055, t);
          leftHandReloadPropGroup.position.set(0, yCur + 0.03, rg.z);
          leftGripTarget.position.set(0, yCur - 0.04, rg.z);
        } else if (p < 0.88) {
          selectLeftReloadProp('none');
          const rack = Math.sin(smooth(0.68, 0.86) * Math.PI);
          leftGripTarget.position.set(-0.012, rg.y + 0.105, rg.z - 0.02 + rack * 0.058);
          leftGripTarget.rotation.set(0.1, 0.2, 0);
        } else {
          const t = smooth(0.88, 1);
          leftGripTarget.position.lerpVectors(_reloadLerpTmp.set(-0.012, rg.y + 0.105, rg.z - 0.02), leftHandRestPos, t);
          leftGripTarget.rotation.set(0, 0, 0);
        }
      } else if (activeWeapon === 'm1garand' || activeCls === 'ar' || activeCls === 'dmr') {
        // 5. STANAG / NATO Rifles & M14 EBR (M4A1, SCAR-L, G36C, M14): tilt 35° left -> mag drop -> insert w/ bump -> rack charging handle
        const cantIn = p < 0.15 ? smooth(0, 0.15) : p > 0.88 ? 1 - smooth(0.88, 1) : 1;
        const magBump = seatBump(0.58, 0.075);
        const boltBump = seatBump(0.84, 0.055);
        reloadTiltX = 0.16 * cantIn - 0.05 * magBump + 0.04 * boltBump;
        reloadTiltY = 0.34 * cantIn;
        reloadTiltZ = deg35 * cantIn;
        reloadOffsetY = -0.025 * cantIn + 0.024 * magBump;
        reloadPoseState.weaponOffset.set(-0.015 * cantIn, -0.02 * cantIn + 0.024 * magBump, 0.01 * cantIn + 0.016 * boltBump);
        reloadPoseState.weaponRotOffset.set(reloadTiltX, reloadTiltY, reloadTiltZ, 'YXZ');

        const magZ = hasPackModel
          ? rg.z - 0.145
          : M4A1_CARBINE_DIMENSIONS.magWellCenter.z;
        const magY = hasPackModel
          ? rg.y - 0.025
          : M4A1_CARBINE_DIMENSIONS.magWellCenter.y;

        if (p >= 0.14 && !dropTriggeredForReload) {
          dropTriggeredForReload = true;
          if (!hasPackModel && activeWeapon === 'm1garand') {
            spawnPhysicalDrop('m4', gMagGroup);
          } else {
            dropLocalVec.set(0, magY, magZ);
            spawnPhysicalDrop('m4', weaponGroup, dropLocalVec);
          }
        }
        if (activePackParts?.magGroup) {
          if (p < 0.14) activePackParts.magGroup.visible = true;
          else if (p < 0.36) activePackParts.magGroup.visible = false;
          else {
            const t = smooth(0.36, 0.58);
            activePackParts.magGroup.visible = true;
            activePackParts.magGroup.position.set(0, THREE.MathUtils.lerp(-0.15, 0, t), 0);
          }
        }

        if (p < 0.14) {
          const t = smooth(0, 0.14);
          gMagGroup.visible = true;
          gMagGroup.position.set(0, magY, magZ);
          leftGripTarget.position.set(
            THREE.MathUtils.lerp(leftHandRestPos.x, 0, t),
            THREE.MathUtils.lerp(leftHandRestPos.y, magY - 0.075, t),
            THREE.MathUtils.lerp(leftHandRestPos.z, magZ, t)
          );
          leftGripTarget.rotation.set(-0.2 * t, 0, 0);
        } else if (p < 0.36) {
          gMagGroup.visible = false;
          const t = smooth(0.14, 0.34);
          reloadPoseState.pouchPullBlend = t;
          if (hasPackModel || activeWeapon !== 'm1garand') {
            selectLeftReloadProp('ar');
            leftHandReloadPropGroup.position.set(-0.06, magY - 0.14, magZ + 0.06);
          }
          leftGripTarget.position.set(-0.06, magY - 0.15, magZ + 0.06);
          leftGripTarget.rotation.set(-0.25, 0.15, 0);
        } else if (p < 0.62) {
          const t = smooth(0.36, 0.58);
          reloadPoseState.pouchPullBlend = 1 - t;
          const curY = THREE.MathUtils.lerp(magY - 0.15, magY, t);
          if (!hasPackModel && activeWeapon === 'm1garand') {
            gMagGroup.visible = true;
            gMagGroup.position.set(0, curY, magZ);
          } else {
            selectLeftReloadProp(activePackParts?.magGroup ? 'none' : 'ar');
            leftHandReloadPropGroup.position.set(0, curY - 0.02, magZ);
          }
          leftGripTarget.position.set(0, curY - 0.07, magZ);
          leftGripTarget.rotation.set(-0.2, 0, 0);
        } else if (p < 0.88) {
          selectLeftReloadProp('none');
          gMagGroup.visible = true;
          gMagGroup.position.set(0, magY, magZ);
          const chargeZ = hasPackModel ? rg.z - 0.06 : 0.054;
          const chargeY = hasPackModel ? rg.y + 0.075 : M4A1_CARBINE_DIMENSIONS.boreCenterY + 0.022;
          if (p < 0.73) {
            const t = smooth(0.62, 0.73);
            leftGripTarget.position.set(
              THREE.MathUtils.lerp(0, -0.02, t),
              THREE.MathUtils.lerp(magY - 0.07, chargeY, t),
              THREE.MathUtils.lerp(magZ, chargeZ, t)
            );
            leftGripTarget.rotation.set(0.12, 0.25, -0.2);
          } else if (p < 0.83) {
            const t = smooth(0.73, 0.83);
            reloadBoltPull = t;
            leftGripTarget.position.set(-0.02, chargeY, chargeZ + t * 0.072);
            leftGripTarget.rotation.set(0.12, 0.25, -0.2);
          } else {
            const snap = 1 - smooth(0.83, 0.88);
            reloadBoltPull = snap * 0.15;
            leftGripTarget.position.set(-0.02, chargeY, chargeZ);
            leftGripTarget.rotation.set(0.1, 0.2, 0);
          }
        } else {
          selectLeftReloadProp('none');
          const t = smooth(0.88, 1);
          const chargeZ = hasPackModel ? rg.z - 0.06 : 0.054;
          const chargeY = hasPackModel ? rg.y + 0.075 : M4A1_CARBINE_DIMENSIONS.boreCenterY + 0.022;
          leftGripTarget.position.set(
            THREE.MathUtils.lerp(-0.02, leftHandRestPos.x, t),
            THREE.MathUtils.lerp(chargeY, leftHandRestPos.y, t),
            THREE.MathUtils.lerp(chargeZ, leftHandRestPos.z, t)
          );
          leftGripTarget.rotation.set(THREE.MathUtils.lerp(0.1, 0, t), THREE.MathUtils.lerp(0.2, 0, t), 0);
        }
      } else if (activeCls === 'pistol') {
        // 6. Semi-auto Pistol (Beretta M9): lift UP -> drop mag from bottom grip -> insert fresh mag (bump) -> release top slide!
        const cantIn = p < 0.16 ? smooth(0, 0.16) : p > 0.88 ? 1 - smooth(0.88, 1) : 1;
        const magBump = seatBump(0.62, 0.065);
        const slideBump = seatBump(0.8, 0.055);
        reloadTiltX = 0.36 * cantIn - 0.06 * magBump + 0.06 * slideBump;
        reloadTiltY = 0.24 * cantIn;
        reloadTiltZ = 0.32 * cantIn;
        reloadOffsetY = 0.048 * cantIn + 0.024 * magBump;
        reloadPoseState.weaponOffset.set(-0.018 * cantIn, 0.048 * cantIn + 0.024 * magBump, 0.02 * cantIn + 0.016 * slideBump);
        reloadPoseState.weaponRotOffset.set(reloadTiltX, reloadTiltY, reloadTiltZ, 'YXZ');

        if (p >= 0.12 && !dropTriggeredForReload) {
          dropTriggeredForReload = true;
          dropLocalVec.set(rg.x, rg.y - 0.04, rg.z);
          spawnPhysicalDrop('pistol', weaponGroup, dropLocalVec);
        }
        if (activePackParts?.magGroup) {
          if (p < 0.12) activePackParts.magGroup.visible = true;
          else if (p < 0.34) activePackParts.magGroup.visible = false;
          else {
            const t = smooth(0.34, 0.62);
            activePackParts.magGroup.visible = true;
            activePackParts.magGroup.position.set(0, THREE.MathUtils.lerp(-0.12, 0, t), 0);
          }
        }

        if (p < 0.34) {
          const t = smooth(0.05, 0.34);
          reloadPoseState.pouchPullBlend = t;
          selectLeftReloadProp('pistol');
          leftHandReloadPropGroup.position.set(-0.05, rg.y - 0.14, rg.z + 0.02);
          leftGripTarget.position.set(-0.05, THREE.MathUtils.lerp(leftHandRestPos.y, rg.y - 0.15, t), rg.z + 0.02);
        } else if (p < 0.65) {
          const t = smooth(0.34, 0.62);
          reloadPoseState.pouchPullBlend = 1 - t;
          selectLeftReloadProp(activePackParts?.magGroup ? 'none' : 'pistol');
          const yMag = THREE.MathUtils.lerp(rg.y - 0.15, rg.y - 0.03, t);
          leftHandReloadPropGroup.position.set(rg.x, yMag, rg.z);
          leftGripTarget.position.set(rg.x, yMag - 0.04, rg.z);
        } else if (p < 0.88) {
          selectLeftReloadProp('none');
          const rackT = Math.sin(smooth(0.68, 0.86) * Math.PI);
          leftGripTarget.position.set(rg.x, rg.y + 0.072, rg.z - 0.02 + rackT * 0.048);
          leftGripTarget.rotation.set(0.15, 0.2, 0);
        } else {
          selectLeftReloadProp('none');
          const t = smooth(0.88, 1);
          leftGripTarget.position.lerpVectors(_reloadLerpTmp.set(rg.x, rg.y + 0.072, rg.z - 0.02), leftHandRestPos, t);
          leftGripTarget.rotation.set(0, leftHandRestRot.y * t, 0);
        }
      } else if (activeCls === 'shotgun') {
        // 8. Shotguns (M1014 / M1873): tilt 45° to expose loading port -> rapid shell-by-shell loading (1..Max) -> rack forend/lever
        const cantIn = p < 0.12 ? smooth(0, 0.12) : p > 0.88 ? 1 - smooth(0.88, 1) : 1;
        const portZ = rg.z - 0.15;
        const portY = rg.y + 0.015;
        const shellCount = Math.max(1, Math.min(8, Math.round(reloadRoundsToLoad ?? 4)));
        let shellBump = 0;
        if (p >= 0.12 && p < 0.8) {
          const cycle = ((p - 0.12) / (0.8 - 0.12)) * shellCount;
          const phase = cycle % 1;
          const arc = Math.sin(phase * Math.PI);
          shellBump = phase > 0.55 ? Math.sin(((phase - 0.55) / 0.45) * Math.PI) : 0;
          reloadPoseState.pouchPullBlend = (1 - arc) * 0.55;
          selectLeftReloadProp('shell');
          const sx = THREE.MathUtils.lerp(-0.068, 0.008, arc);
          const sy = THREE.MathUtils.lerp(portY - 0.15, portY, arc);
          const sz = THREE.MathUtils.lerp(portZ + 0.085, portZ, arc);
          leftHandReloadPropGroup.position.set(sx, sy, sz);
          leftHandReloadPropGroup.rotation.set(0.35 * (1 - arc), 0, 0);
          leftGripTarget.position.set(sx, sy - 0.015, sz + 0.01);
        } else if (p < 0.12) {
          selectLeftReloadProp('shell');
          const t = smooth(0, 0.12);
          leftHandReloadPropGroup.position.set(-0.068, portY - 0.15, portZ + 0.085);
          leftGripTarget.position.lerpVectors(leftHandRestPos, _reloadLerpTmp.set(-0.068, portY - 0.15, portZ + 0.085), t);
        } else if (p < 0.9) {
          selectLeftReloadProp('none');
          const pumpT = Math.sin(smooth(0.8, 0.9) * Math.PI);
          if (activeWeapon === 'm1873') {
            // Lever-action loop stroke
            leftGripTarget.position.set(0, rg.y - 0.045 * pumpT, rg.z - 0.04 + pumpT * 0.032);
          } else {
            // M1014 tactical pump / bolt slap
            leftGripTarget.position.set(leftHandRestPos.x, leftHandRestPos.y, leftHandRestPos.z + pumpT * 0.09);
          }
        } else {
          selectLeftReloadProp('none');
          const t = smooth(0.9, 1);
          leftGripTarget.position.lerpVectors(_reloadLerpTmp.set(leftHandRestPos.x, leftHandRestPos.y, leftHandRestPos.z + 0.02), leftHandRestPos, t);
        }

        reloadTiltX = 0.22 * cantIn - 0.04 * shellBump;
        reloadTiltY = 0.24 * cantIn;
        reloadTiltZ = deg45 * cantIn;
        reloadOffsetY = -0.025 * cantIn + 0.018 * shellBump;
        reloadPoseState.weaponOffset.set(-0.01 * cantIn, -0.02 * cantIn + 0.018 * shellBump, 0.01 * cantIn);
        reloadPoseState.weaponRotOffset.set(reloadTiltX, reloadTiltY, reloadTiltZ, 'YXZ');
      } else if (activeWeapon === 'kar98_bolt') {
        // 9. Kar98k Mauser Bolt-Action: tilt left -> lift/pull bolt -> feed 5 rounds from TOP manually -> close classic metallic bolt!
        const cantIn = p < 0.14 ? smooth(0, 0.14) : p > 0.9 ? 1 - smooth(0.9, 1) : 1;
        const lockBump = seatBump(0.85, 0.055);
        reloadTiltX = 0.14 * cantIn + 0.04 * lockBump;
        reloadTiltY = 0.28 * cantIn;
        reloadTiltZ = 0.56 * cantIn; // Tilt left to expose top breech
        reloadOffsetY = -0.025 * cantIn;
        reloadPoseState.weaponOffset.set(-0.01 * cantIn, -0.025 * cantIn, 0.01 * cantIn + 0.014 * lockBump);
        reloadPoseState.weaponRotOffset.set(reloadTiltX, reloadTiltY, reloadTiltZ, 'YXZ');

        const breechZ = rg.z - 0.135;
        const breechY = rg.y + 0.068;
        if (p < 0.28) {
          const t = smooth(0.05, 0.26);
          leftGripTarget.position.set(
            THREE.MathUtils.lerp(leftHandRestPos.x, 0.038, t),
            THREE.MathUtils.lerp(leftHandRestPos.y, breechY + 0.01, t),
            THREE.MathUtils.lerp(leftHandRestPos.z, breechZ + t * 0.065, t)
          );
          leftGripTarget.rotation.set(0.15, -0.3, 0);
        } else if (p < 0.44) {
          const t = smooth(0.28, 0.42);
          reloadPoseState.pouchPullBlend = t;
          selectLeftReloadProp('stripper');
          leftHandReloadPropGroup.position.set(-0.06, rg.y - 0.16, breechZ + 0.04);
          leftGripTarget.position.set(-0.06, rg.y - 0.17, breechZ + 0.04);
        } else if (p < 0.7) {
          const alignT = smooth(0.44, 0.56);
          const pushT = smooth(0.56, 0.68);
          reloadPoseState.pouchPullBlend = 1 - alignT;
          selectLeftReloadProp(pushT > 0.88 ? 'none' : 'stripper');
          const curY = THREE.MathUtils.lerp(breechY + 0.08, breechY - 0.01, pushT) * alignT + (rg.y - 0.15) * (1 - alignT);
          const curX = THREE.MathUtils.lerp(-0.06, 0, alignT);
          leftHandReloadPropGroup.position.set(curX, curY, breechZ);
          leftGripTarget.position.set(curX, curY + 0.025, breechZ);
          leftGripTarget.rotation.set(-0.2, 0.2, 0);
        } else if (p < 0.9) {
          selectLeftReloadProp('none');
          const closeT = smooth(0.7, 0.88);
          leftGripTarget.position.set(0.038, breechY + 0.01, breechZ + 0.065 * (1 - closeT));
          leftGripTarget.rotation.set(0.15 * (1 - closeT), -0.3 * (1 - closeT), 0);
        } else {
          selectLeftReloadProp('none');
          const t = smooth(0.9, 1);
          leftGripTarget.position.lerpVectors(_reloadLerpTmp.set(0.038, breechY + 0.01, breechZ), leftHandRestPos, t);
          leftGripTarget.rotation.set(0, 0, 0);
        }
      } else if (activeCls === 'sniper') {
        // 10. Box-Mag Snipers (Barrett M82 .50 BMG, AWP, M24 SWS): drop heavy mag -> insert fresh mag (bump) -> rotate/pull bolt handle
        const isBoltAction = activeWeapon === 'awp' || activeWeapon === 'm24';
        const cantIn = p < 0.14 ? smooth(0, 0.14) : p > 0.9 ? 1 - smooth(0.9, 1) : 1;
        const magBump = seatBump(0.6, 0.07);
        const boltBump = seatBump(0.86, 0.05);
        reloadTiltX = 0.12 * cantIn - 0.04 * magBump + 0.04 * boltBump;
        reloadTiltY = 0.26 * cantIn;
        reloadTiltZ = 0.42 * cantIn;
        reloadOffsetY = -0.03 * cantIn + 0.02 * magBump;
        reloadPoseState.weaponOffset.set(-0.015 * cantIn, -0.025 * cantIn + 0.02 * magBump, 0.01 * cantIn + 0.018 * boltBump);
        reloadPoseState.weaponRotOffset.set(reloadTiltX, reloadTiltY, reloadTiltZ, 'YXZ');

        const magZ = hasPackModel ? rg.z - 0.165 : -0.035;
        const magY = hasPackModel ? rg.y - 0.02 : -0.038;

        if (p >= 0.14 && !dropTriggeredForReload) {
          dropTriggeredForReload = true;
          if (!hasPackModel && activeWeapon === 'kar98k') {
            spawnPhysicalDrop('barrett', kMagGroup);
          } else {
            dropLocalVec.set(0, magY, magZ);
            spawnPhysicalDrop('barrett', weaponGroup, dropLocalVec);
          }
        }
        if (activePackParts?.magGroup) {
          if (p < 0.14) activePackParts.magGroup.visible = true;
          else if (p < 0.38) activePackParts.magGroup.visible = false;
          else {
            const t = smooth(0.38, 0.6);
            activePackParts.magGroup.visible = true;
            activePackParts.magGroup.position.set(0, THREE.MathUtils.lerp(-0.16, 0, t), 0);
          }
        }

        if (p < 0.14) {
          const t = smooth(0, 0.14);
          kMagGroup.visible = true;
          leftGripTarget.position.set(
            THREE.MathUtils.lerp(leftHandRestPos.x, 0, t),
            THREE.MathUtils.lerp(leftHandRestPos.y, magY - 0.075, t),
            THREE.MathUtils.lerp(leftHandRestPos.z, magZ, t)
          );
        } else if (p < 0.38) {
          kMagGroup.visible = false;
          const t = smooth(0.14, 0.35);
          reloadPoseState.pouchPullBlend = t;
          reloadPoseState.pouchLocalOffset.set(-0.16, -0.25, -0.02);
          if (hasPackModel || activeWeapon !== 'kar98k') {
            selectLeftReloadProp('sniper');
            leftHandReloadPropGroup.position.set(-0.08, magY - 0.15, magZ + 0.05);
          }
          leftGripTarget.position.set(-0.08, magY - 0.16, magZ + 0.05);
        } else if (p < 0.64) {
          const t = smooth(0.38, 0.6);
          reloadPoseState.pouchPullBlend = 1 - t;
          const curY = THREE.MathUtils.lerp(magY - 0.16, magY, t);
          if (!hasPackModel && activeWeapon === 'kar98k') {
            kMagGroup.visible = true;
            kMagGroup.position.set(0, curY, -0.035);
          } else {
            selectLeftReloadProp(activePackParts?.magGroup ? 'none' : 'sniper');
            leftHandReloadPropGroup.position.set(0, curY - 0.03, magZ);
          }
          leftGripTarget.position.set(0, curY - 0.08, magZ);
        } else if (p < 0.9) {
          selectLeftReloadProp('none');
          kMagGroup.visible = true;
          kMagGroup.position.set(0, -0.038, -0.035);
          const boltZ = hasPackModel ? rg.z - 0.085 : 0.04;
          const boltY = hasPackModel ? rg.y + 0.075 : 0.048;
          if (p < 0.72) {
            const t = smooth(0.64, 0.72);
            leftGripTarget.position.set(
              THREE.MathUtils.lerp(0, 0.046, t),
              THREE.MathUtils.lerp(magY - 0.08, boltY, t),
              THREE.MathUtils.lerp(magZ, boltZ, t)
            );
            leftGripTarget.rotation.set(0.15, -0.3, 0);
          } else if (p < 0.81) {
            const t = smooth(0.72, 0.81);
            const liftT = isBoltAction ? smooth(0.72, 0.75) : 0;
            reloadBoltPull = t;
            kBoltHandlePivot.rotation.z = -0.46 * (isBoltAction ? liftT : t);
            leftGripTarget.position.set(
              0.046 + (isBoltAction ? 0.012 * liftT : 0),
              boltY + (isBoltAction ? 0.024 * liftT : 0),
              boltZ + t * 0.09
            );
            leftGripTarget.rotation.set(0.15 + 0.18 * liftT, -0.3, 0);
          } else {
            const t = smooth(0.81, 0.9);
            const downT = isBoltAction ? smooth(0.86, 0.9) : t;
            reloadBoltPull = 1 - t;
            kBoltHandlePivot.rotation.z = -0.46 * (1 - downT);
            leftGripTarget.position.set(
              0.046 + (isBoltAction ? 0.012 * (1 - downT) : 0),
              boltY + (isBoltAction ? 0.024 * (1 - downT) : 0),
              boltZ + (1 - t) * 0.09
            );
            leftGripTarget.rotation.set(0.15, -0.3, 0);
          }
        } else {
          selectLeftReloadProp('none');
          const boltZ = hasPackModel ? rg.z - 0.085 : 0.04;
          const boltY = hasPackModel ? rg.y + 0.075 : 0.048;
          const t = smooth(0.9, 1);
          leftGripTarget.position.set(
            THREE.MathUtils.lerp(0.046, leftHandRestPos.x, t),
            THREE.MathUtils.lerp(boltY, leftHandRestPos.y, t),
            THREE.MathUtils.lerp(boltZ, leftHandRestPos.z, t)
          );
          leftGripTarget.rotation.set(0, 0, 0);
        }
      } else if (activeWeapon === 'mg42') {
        // 11. M249 SAW Heavy MG: tilt strongly RIGHT -> drop ammo box -> install fresh box -> open Top Feed Cover -> lay Brass Belt -> slam Cover shut
        const cantIn = p < 0.12 ? smooth(0, 0.12) : p > 0.92 ? 1 - smooth(0.92, 1) : 1;
        const boxBump = seatBump(0.54, 0.065);
        const slamBump = seatBump(0.86, 0.055);
        reloadTiltX = 0.1 * cantIn - 0.05 * boxBump + 0.05 * slamBump;
        reloadTiltY = -0.22 * cantIn;
        reloadTiltZ = -0.58 * cantIn; // Strong RIGHT tilt (~33°)
        reloadOffsetY = -0.028 * cantIn + 0.02 * boxBump - 0.018 * slamBump;
        reloadPoseState.weaponOffset.set(-0.01 * cantIn, -0.03 * cantIn + 0.02 * boxBump - 0.018 * slamBump, 0.01 * cantIn);
        reloadPoseState.weaponRotOffset.set(reloadTiltX, reloadTiltY, reloadTiltZ, 'YXZ');

        const boxZ = hasPackModel ? rg.z - 0.16 : -0.045;
        const boxY = hasPackModel ? rg.y - 0.05 : -0.068;
        const coverY = hasPackModel ? rg.y + 0.095 : 0.068;

        let coverOpenAngle = 0;
        if (p < 0.18) {
          const t = smooth(0.05, 0.17);
          coverOpenAngle = 1.15 * t;
          mTopCoverPivot.rotation.x = coverOpenAngle;
          mAmmoBeltGroup.visible = true;
          leftGripTarget.position.set(
            THREE.MathUtils.lerp(leftHandRestPos.x, -0.01, t),
            THREE.MathUtils.lerp(leftHandRestPos.y, coverY + t * 0.12, t),
            THREE.MathUtils.lerp(leftHandRestPos.z, boxZ + 0.075, t)
          );
        } else if (p < 0.36) {
          mTopCoverPivot.rotation.x = 1.15;
          mAmmoBeltGroup.visible = false;
          if (p >= 0.22 && !dropTriggeredForReload) {
            dropTriggeredForReload = true;
            if (!hasPackModel) {
              spawnPhysicalDrop('saw', mDrumGroup);
            } else {
              dropLocalVec.set(0, boxY, boxZ);
              spawnPhysicalDrop('saw', weaponGroup, dropLocalVec);
            }
          }
          if (activePackParts?.magGroup) {
            activePackParts.magGroup.visible = p < 0.22;
          }
          if (p < 0.22) {
            const t = smooth(0.18, 0.22);
            mDrumGroup.visible = true;
            leftGripTarget.position.set(0, THREE.MathUtils.lerp(coverY + 0.11, boxY - 0.03, t), THREE.MathUtils.lerp(boxZ + 0.075, boxZ, t));
          } else {
            mDrumGroup.visible = false;
            const t = smooth(0.22, 0.36);
            reloadPoseState.pouchPullBlend = t;
            reloadPoseState.pouchLocalOffset.set(-0.15, -0.25, -0.02);
            if (hasPackModel) {
              selectLeftReloadProp('saw');
              leftHandReloadPropGroup.position.set(-0.07, boxY - 0.14, boxZ + 0.06);
            }
            leftGripTarget.position.set(-0.07, boxY - 0.15, boxZ + 0.06);
          }
        } else if (p < 0.58) {
          mTopCoverPivot.rotation.x = 1.15;
          mAmmoBeltGroup.visible = false;
          const t = smooth(0.36, 0.54);
          reloadPoseState.pouchPullBlend = 1 - t;
          const curBoxY = THREE.MathUtils.lerp(boxY - 0.14, boxY, t);
          if (activePackParts?.magGroup) {
            activePackParts.magGroup.visible = true;
            activePackParts.magGroup.position.set(0, THREE.MathUtils.lerp(-0.14, 0, t), 0);
          }
          if (!hasPackModel) {
            mDrumGroup.visible = true;
            mDrumGroup.position.set(0, curBoxY, -0.045);
          } else {
            selectLeftReloadProp(activePackParts?.magGroup ? 'none' : 'saw');
            leftHandReloadPropGroup.position.set(0, curBoxY - 0.02, boxZ);
          }
          leftGripTarget.position.set(0, curBoxY - 0.04, boxZ);
        } else if (p < 0.78) {
          selectLeftReloadProp('none');
          mTopCoverPivot.rotation.x = 1.15;
          mDrumGroup.visible = true;
          mDrumGroup.position.set(0, -0.068, -0.045);
          mAmmoBeltGroup.visible = true;
          const t = smooth(0.58, 0.74);
          const beltX = THREE.MathUtils.lerp(-0.085, 0, t);
          const beltY = THREE.MathUtils.lerp(-0.12, -0.068, t);
          mAmmoBeltGroup.position.set(beltX, beltY, -0.045);
          reloadPoseState.leftGripFlatBlend = 0.75;
          leftGripTarget.position.set(beltX - 0.02, coverY + 0.02 + (1 - t) * -0.08, boxZ + 0.01);
          leftGripTarget.rotation.set(0, 0.2, -0.25);
        } else if (p < 0.93) {
          selectLeftReloadProp('none');
          mDrumGroup.visible = true;
          mAmmoBeltGroup.visible = true;
          const slamT = smooth(0.78, 0.87);
          mTopCoverPivot.rotation.x = 1.15 * (1 - slamT);
          reloadPoseState.leftGripFlatBlend = 1 - slamT;
          leftGripTarget.position.set(
            0,
            THREE.MathUtils.lerp(coverY + 0.11, coverY, slamT),
            THREE.MathUtils.lerp(boxZ + 0.035, boxZ + 0.005, slamT)
          );
          leftGripTarget.rotation.set(-0.35 * (1 - slamT), 0, 0);
        } else {
          selectLeftReloadProp('none');
          const t = smooth(0.93, 1);
          mTopCoverPivot.rotation.x = 0;
          leftGripTarget.position.set(
            0,
            THREE.MathUtils.lerp(coverY, leftHandRestPos.y, t),
            THREE.MathUtils.lerp(boxZ + 0.005, leftHandRestPos.z, t)
          );
          leftGripTarget.rotation.set(0, 0, 0);
        }
      } else if (activeWeapon === 'bazooka' || activeWeapon === 'at4') {
        // 12. RPG-7 Muzzle-Loaded Reload: animates the ACTUAL GLB warheadMesh (z - 0.6 -> 0 into muzzle, -Z forward!)
        const tiltIn = p < 0.18 ? smooth(0, 0.18) : p > 0.82 ? 1 - smooth(0.82, 1) : 1;
        const lockBump = seatBump(0.78, 0.065);
        reloadTiltX = 0.44 * tiltIn - 0.06 * lockBump;
        reloadTiltY = -0.34 * tiltIn;
        reloadTiltZ = 0.18 * tiltIn;
        reloadOffsetY = -0.06 * tiltIn;
        reloadPoseState.weaponOffset.set(-0.03 * tiltIn, -0.09 * tiltIn, -0.05 * tiltIn + 0.032 * lockBump);
        reloadPoseState.weaponRotOffset.set(reloadTiltX, reloadTiltY, reloadTiltZ, 'YXZ');

        const glbWarhead = activePackParts?.rpgWarheadGroup ?? null;
        const muzZ = muzzlePoint.position.z;
        const muzY = muzzlePoint.position.y;

        if (p < 0.18) {
          bazookaRocketLoaded = false;
          bLoadedRocket.visible = false;
          if (glbWarhead) glbWarhead.visible = false;
          const t = smooth(0, 0.18);
          reloadPoseState.pouchPullBlend = t * 0.65;
          reloadPoseState.pouchLocalOffset.set(-0.2, -0.14, 0.16);
          leftGripTarget.position.set(
            THREE.MathUtils.lerp(leftHandRestPos.x, -0.04, t),
            THREE.MathUtils.lerp(leftHandRestPos.y, -0.14, t),
            THREE.MathUtils.lerp(leftHandRestPos.z, 0.05, t)
          );
        } else if (p < 0.44) {
          const t = smooth(0.18, 0.44);
          bazookaRocketLoaded = true;
          // Slide fresh warhead in front of the muzzle (offset -0.60 -> -0.36 along -Z muzzle forward axis)
          const rZOffset = THREE.MathUtils.lerp(-0.6, -0.36, t);
          const rX = THREE.MathUtils.lerp(-0.18, 0, t);
          const rY = THREE.MathUtils.lerp(-0.12, 0, t);
          if (glbWarhead) {
            glbWarhead.visible = true;
            glbWarhead.position.set(rX, rY, rZOffset);
            glbWarhead.rotation.set(0.12 * (1 - t), -0.22 * (1 - t), 0);
          } else if (!hasPackModel) {
            bLoadedRocket.visible = true;
            bLoadedRocket.position.set(rX, rY, rZOffset);
            bLoadedRocket.rotation.set(0.12 * (1 - t), -0.22 * (1 - t), 0);
          } else {
            selectLeftReloadProp('rpg');
            leftHandReloadPropGroup.position.set(rX, muzY + rY, muzZ + rZOffset);
            leftHandReloadPropGroup.rotation.set(0.12 * (1 - t), -0.22 * (1 - t), 0);
          }
          reloadPoseState.pouchPullBlend = 0.65 * (1 - t);
          reloadPoseState.pouchLocalOffset.set(-0.2, -0.14, 0.16);
          reloadPoseState.leftGripFlatBlend = t;
          leftGripTarget.position.set(rX, muzY + rY, muzZ + rZOffset - 0.12);
          leftGripTarget.rotation.set(0, -0.25, 0);
        } else if (p < 0.8) {
          const t = smooth(0.44, 0.78);
          bazookaRocketLoaded = true;
          // Smoothly slide warhead backward into the empty muzzle tube (-0.36 -> 0.0 rest position)
          const slideZ = THREE.MathUtils.lerp(-0.36, 0.0, t);
          if (glbWarhead) {
            glbWarhead.visible = true;
            glbWarhead.position.set(0, 0, slideZ);
            glbWarhead.rotation.set(0, 0, 0);
          } else if (!hasPackModel) {
            bLoadedRocket.visible = true;
            bLoadedRocket.position.set(0, 0, slideZ);
            bLoadedRocket.rotation.set(0, 0, 0);
          } else {
            selectLeftReloadProp(t > 0.9 ? 'none' : 'rpg');
            leftHandReloadPropGroup.position.set(0, muzY, muzZ + slideZ);
            leftHandReloadPropGroup.rotation.set(0, 0, 0);
          }
          reloadPoseState.leftGripFlatBlend = 1;
          leftGripTarget.position.set(0, muzY, muzZ + slideZ - 0.1);
          leftGripTarget.rotation.set(0, -0.25, 0);
        } else {
          selectLeftReloadProp('none');
          bazookaRocketLoaded = true;
          if (glbWarhead) {
            glbWarhead.visible = true;
            glbWarhead.position.set(0, 0, 0);
            glbWarhead.rotation.set(0, 0, 0);
          }
          bLoadedRocket.visible = !hasPackModel;
          bLoadedRocket.position.set(0, 0, 0);
          const t = smooth(0.8, 1);
          reloadPoseState.leftGripFlatBlend = 1 - t;
          leftGripTarget.position.set(
            THREE.MathUtils.lerp(0, leftHandRestPos.x, t),
            THREE.MathUtils.lerp(muzY, leftHandRestPos.y, t),
            THREE.MathUtils.lerp(muzZ - 0.05, leftHandRestPos.z, t)
          );
          leftGripTarget.rotation.set(0, THREE.MathUtils.lerp(-0.25, 0, t), 0);
        }
      } else {
        // 13. JOKR / FGM-148 Javelin: Keep original Javelin + CLU firmly in hand & on shoulder tilted 30° left;
        // swap via temporary olive-green launch tube (#4A533C, 1.15m x 0.07m) dropping & rising to lock beside CLU.
        const cantIn = p < 0.14 ? smooth(0, 0.14) : p > 0.82 ? 1 - smooth(0.82, 1) : 1;
        const lockBump = seatBump(0.72, 0.06);
        reloadTiltX = -0.06 * cantIn - 0.06 * lockBump;
        reloadTiltY = 0.08 * cantIn;
        reloadTiltZ = (Math.PI / 6) * cantIn; // 30° left tilt
        reloadOffsetY = -0.02 * cantIn + 0.03 * lockBump;
        reloadPoseState.weaponOffset.set(-0.01 * cantIn, -0.02 * cantIn + 0.03 * lockBump, 0);
        reloadPoseState.weaponRotOffset.set(reloadTiltX, reloadTiltY, reloadTiltZ, 'YXZ');

        // Keep built-in procedural Javelin (both CLU and tube meshes) 100% visible & locked in the soldier's hands
        jCluGroup.visible = true;
        jTubeGroup.visible = true;
        jTubeGroup.position.set(0, 0, 0);
        jTubeGroup.rotation.set(0, 0, 0);
        selectLeftReloadProp('none');

        if (p < 0.1) {
          cleanupJokrSwapTubes();
          const t = smooth(0, 0.1);
          leftGripTarget.position.set(
            THREE.MathUtils.lerp(leftHandRestPos.x, -0.07, t),
            THREE.MathUtils.lerp(leftHandRestPos.y, 0.02, t),
            THREE.MathUtils.lerp(leftHandRestPos.z, -0.06, t)
          );
        } else if (p < 0.5) {
          // First half: single locked temporary olive-green launch tube drops downward, rotates & is removed/disposed
          cleanupJokrFreshTube();
          const dropT = smooth(0.1, 0.46);
          if (dropT >= 0.96) {
            cleanupJokrDropTube();
          } else {
            if (!isJavelinReloadingTube) {
              isJavelinReloadingTube = true;
              activeJokrDropTubeGeo = new THREE.CylinderGeometry(0.07, 0.07, 1.15, 16);
              const dropGroup = new THREE.Group();
              dropGroup.name = 'jokr_swap_drop_tube';
              const dropMesh = new THREE.Mesh(activeJokrDropTubeGeo, jokrSwapTubeMat);
              dropMesh.rotation.x = Math.PI / 2;
              dropGroup.add(dropMesh);
              weaponGroup.add(dropGroup);
              activeJokrDropTube = dropGroup;
            }
            if (activeJokrDropTube) {
              // Eject spent tube decisively outward LEFT & DOWN away from the soldier and shrink out
              // so it never looks like it returns into the launcher when the fresh tube arrives
              activeJokrDropTube.position.set(
                THREE.MathUtils.lerp(-0.08, -0.68, dropT),
                THREE.MathUtils.lerp(0.04, -1.55, dropT),
                THREE.MathUtils.lerp(0.0, 0.26, dropT)
              );
              activeJokrDropTube.rotation.set(0.65 * dropT, -0.32 * dropT, 0.88 * dropT);
              const fadeOut = dropT > 0.72 ? Math.max(0.01, 1 - (dropT - 0.72) / 0.24) : 1;
              activeJokrDropTube.scale.setScalar(fadeOut);
            }
          }
          reloadPoseState.pouchPullBlend = dropT * 0.65;
          reloadPoseState.pouchLocalOffset.set(-0.18, -0.22, 0.06);
          leftGripTarget.position.set(-0.1, -0.18, -0.02);
        } else if (p < 0.76) {
          // Second half: fresh olive-green launch tube enters from the opposite RIGHT-REAR side
          // and rises smoothly to latch beside the CLU (distinct from the spent tube ejected left)
          cleanupJokrDropTube();
          const liftT = smooth(0.5, 0.68);
          const lockT = smooth(0.64, 0.74);
          reloadPoseState.pouchPullBlend = 0.65 * (1 - liftT);
          const tx = THREE.MathUtils.lerp(0.42, 0, lockT);
          const ty = THREE.MathUtils.lerp(-0.38, 0.04, liftT);
          const tz = THREE.MathUtils.lerp(0.34, 0, liftT);
          if (!jokrFreshTubeSpawned) {
            jokrFreshTubeSpawned = true;
            activeJokrFreshTubeGeo = new THREE.CylinderGeometry(0.07, 0.07, 1.15, 16);
            const freshGroup = new THREE.Group();
            freshGroup.name = 'jokr_swap_fresh_tube';
            const freshMesh = new THREE.Mesh(activeJokrFreshTubeGeo, jokrSwapTubeMat);
            freshMesh.rotation.x = Math.PI / 2;
            freshGroup.add(freshMesh);
            weaponGroup.add(freshGroup);
            activeJokrFreshTube = freshGroup;
          }
          if (activeJokrFreshTube) {
            activeJokrFreshTube.position.set(tx, ty, tz);
            activeJokrFreshTube.rotation.set(
              -0.12 * (1 - liftT),
              0.24 * (1 - lockT),
              -0.16 * (1 - lockT)
            );
            const growIn = Math.min(1, Math.max(0.05, liftT / 0.25));
            activeJokrFreshTube.scale.setScalar(growIn);
          }
          if (p >= 0.72) {
            jokrTubeSpent = false;
          }
          reloadPoseState.leftGripFlatBlend = 0.8;
          leftGripTarget.position.set(
            THREE.MathUtils.lerp(-0.1, -0.07, lockT),
            THREE.MathUtils.lerp(-0.18, -0.06, liftT),
            THREE.MathUtils.lerp(-0.02, 0.05, liftT)
          );
          leftGripTarget.rotation.set(0, 0.14 * (1 - lockT), -0.14 * (1 - lockT));
        } else {
          cleanupJokrSwapTubes();
          jokrTubeSpent = false;
          const t = smooth(0.76, 1);
          reloadPoseState.leftGripFlatBlend = 0.8 * (1 - t);
          leftGripTarget.position.set(
            THREE.MathUtils.lerp(-0.07, leftHandRestPos.x, t),
            THREE.MathUtils.lerp(-0.06, leftHandRestPos.y, t),
            THREE.MathUtils.lerp(0.05, leftHandRestPos.z, t)
          );
          leftGripTarget.rotation.set(0, THREE.MathUtils.lerp(0.14, 0, t), 0);
        }
      }
    }

    let lobbyPosX = 0;
    let lobbyPosY = 0;
    let lobbyPosZ = 0;
    let lobbyRotX = 0;
    let lobbyRotY = 0;
    let lobbyRotZ = 0;
    if (lobbyStance && reloadProgress === null) {
      const breath = Math.sin(elapsed * 1.9) * 0.008;
      if (activeWeapon === 'bazooka' || activeWeapon === 'at4' || activeWeapon === 'jokr') {
        lobbyPosX = 0.022;
        lobbyPosY = 0.028 + breath;
        lobbyPosZ = -0.042;
        lobbyRotX = 0.06;
        lobbyRotY = 0.22;
        lobbyRotZ = 0.02;
      } else {
        lobbyPosX = -0.018;
        lobbyPosY = -0.018 + breath;
        lobbyPosZ = -0.048;
        lobbyRotX = -0.14;
        lobbyRotY = 0.36;
        lobbyRotZ = 0.1;
      }
    }

    if (boneMounted) {
      root.position.set(0, 0, 0);
      root.rotation.set(0, 0, 0);
      gunPivot.position.set(
        getBoneMountedWeaponRightOffsetM(activeWeapon),
        0,
        -getBoneMountedWeaponForwardOffsetM(activeWeapon)
      );
      gunPivot.rotation.set(0, 0, 0);
    } else {
      gunPivot.position.set(
        swayX + sprintPosX + lobbyPosX,
        swayY + reloadOffsetY + sprintPosY + lobbyPosY,
        recoilKickZ + sprintPosZ + lobbyPosZ
      );
      gunPivot.rotation.set(
        recoilPitch + reloadTiltX + sprintRotX + lobbyRotX,
        reloadTiltY + sprintRotY + lobbyRotY,
        recoilRoll + reloadTiltZ + sprintRotZ + lobbyRotZ
      );
    }

    const activeBolt = Math.max(boltBlowback, reloadBoltPull);
    tBoltGroup.position.z = activeBolt * 0.068;
    gBoltGroup.position.z = activeBolt * 0.072;
    akBoltGroup.position.z = activeBolt * 0.068;
    kBoltGroup.position.z = activeBolt * 0.095;
    mBoltGroup.position.z = activeBolt * 0.065;
  };

  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      obj.castShadow = false;
      obj.receiveShadow = false;
    }
    obj.userData.ignoreRaycast = true;
  });

  const dispose = () => {
    weaponsDisposed = true;
    if (unsubHostedWeapons) {
      unsubHostedWeapons();
      unsubHostedWeapons = null;
    }
    cleanupJokrSwapTubes();
    isJavelinReloadingTube = false;
    jokrFreshTubeSpawned = false;
    packClones.forEach((entry) => {
      entry.container.parent?.remove(entry.container);
    });
    packClones.clear();
    m4a1Rig.dispose();
    ak47Rig.dispose();
    geometries.forEach((g) => g.dispose());
    materials.forEach((m) => m.dispose());
    textures.forEach((t) => t.dispose());
  };

  return {
    root,
    worldFxGroup,
    muzzlePoint,
    ejectionPoint,
    rightGripTarget,
    leftGripTarget,
    setActiveWeapon,
    getActiveWeapon,
    getLeftGripMode,
    getSightLocalOffset,
    getAdsLocalPos,
    getRightGripLocalOffset,
    getLeftGripLocalOffset,
    getReloadPose,
    setBoneMounted,
    isBoneMounted: () => boneMounted,
    getVisualRevision: () => visualRevision,
    getActiveWeaponLengthM,
    isBazookaRocketLoaded: () => bazookaRocketLoaded,
    isJokrTubeSpent: () => jokrTubeSpent,
    syncAmmoState,
    triggerShotVisuals,
    setCustomization,
    update,
    dispose,
  };
}
