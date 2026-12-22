import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { registerSafeGlbTexturePlugin } from './gltfTexturePlugin';
import { SolidBox3D } from './campAssets';
import { groundHeightAt } from './terrain';
import { fetchAssetBufferSmart } from '../utils/offlineAssetCache';

const AC130_GLB_PRIMARY_URL =
  'https://cdn.jsdelivr.net/gh/ahmedAlidine/game-assets@main/lockheed_ac-130u_spooky.glb';
const AC130_GLB_FALLBACK_URL =
  'https://raw.githubusercontent.com/ahmedAlidine/game-assets/main/lockheed_ac-130u_spooky.glb';
const AC130_GLB_LOCAL_PATH = './assets/models/lockheed_ac-130u_spooky.glb';
const AC130_ORBIT_BANK_RAD = THREE.MathUtils.degToRad(25);

export interface Ac130GunshipOptions {
  position: THREE.Vector3;
  yaw?: number;
  isAirborne?: boolean;
}

export interface Ac130GunshipInstance {
  root: THREE.Group;
  gunnerCamMount: THREE.Object3D;
  position: THREE.Vector3;
  colliderBox: SolidBox3D;
  getYaw: () => number;
  getPitch: () => number;
  getRoll: () => number;
  updateProps: (dt: number, spinSpeed: number) => void;
  updateOrbit: (
    orbitAngle: number,
    radius: number,
    altitude: number,
    centerX?: number,
    centerZ?: number
  ) => void;
  updateStraightExit: (dt: number, speed?: number) => void;
  updateDowned: (dt: number, fallSpeed: number) => void;
  applyTransform: (
    x: number,
    y: number,
    z: number,
    yaw: number,
    pitch: number,
    roll: number
  ) => void;
  getWeaponMuzzle: (weapon: '25mm' | '40mm' | '105mm', outPos: THREE.Vector3) => void;
  getFlareOrigin: (side: -1 | 1, outPos: THREE.Vector3) => void;
  dispose: () => void;
}

const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
const _quat = new THREE.Quaternion();
const _invQuat = new THREE.Quaternion();
const _vTmp = new THREE.Vector3();

let cachedNormalizedGlbPromise: Promise<THREE.Group | null> | null = null;

async function fetchAc130GlbBuffer(): Promise<ArrayBuffer | null> {
  return await fetchAssetBufferSmart(
    AC130_GLB_LOCAL_PATH,
    AC130_GLB_PRIMARY_URL,
    {
      fallbackUrls: [AC130_GLB_FALLBACK_URL],
      kind: 'glb',
      mimeType: 'model/gltf-binary',
      timeoutMs: 22000,
    }
  );
}

function normalizeAc130GlbScene(sceneRoot: THREE.Object3D): THREE.Group {
  const normalized = new THREE.Group();
  const wrapper = new THREE.Group();
  wrapper.add(sceneRoot);
  normalized.add(wrapper);

  // Zero out shadows, convert heavy PBR materials to lightweight Lambert, and ensure clean visibility
  wrapper.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh) {
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      mesh.frustumCulled = true;
      const toLambert = (mat: THREE.Material): THREE.Material => {
        if (
          mat instanceof THREE.MeshStandardMaterial ||
          mat instanceof THREE.MeshPhysicalMaterial
        ) {
          const baseCol = mat.color ? mat.color.clone() : new THREE.Color(0x5a636c);
          // Blend toward matte stealth ghost gray #5a636c on light airframe slots without blacking out dark props/glass
          const lum = baseCol.r * 0.299 + baseCol.g * 0.587 + baseCol.b * 0.114;
          if (lum > 0.35 && !mat.transparent) {
            baseCol.lerp(new THREE.Color(0x5a636c), 0.72);
          } else if (mat.transparent) {
            baseCol.setHex(0x111827);
          }
          const next = new THREE.MeshLambertMaterial({
            color: baseCol,
            map: mat.map ?? null,
            emissive: mat.emissive ? mat.emissive.clone() : new THREE.Color(0x000000),
            emissiveMap: mat.emissiveMap ?? null,
            emissiveIntensity: mat.emissiveIntensity ?? 1,
            transparent: mat.transparent,
            opacity: mat.opacity,
            side: mat.side,
          });
          mat.dispose();
          return next;
        }
        return mat;
      };
      if (Array.isArray(mesh.material)) {
        mesh.material = mesh.material.map(toLambert);
      } else if (mesh.material) {
        mesh.material = toLambert(mesh.material);
      }
    }
  });

  wrapper.updateMatrixWorld(true);
  const rawBox = new THREE.Box3().setFromObject(wrapper);
  const rawSize = rawBox.getSize(new THREE.Vector3());

  // 1. Align widest horizontal dimension (wingspan ~40m) along X, fuselage length along Z
  if (rawSize.z > rawSize.x * 1.12) {
    wrapper.rotation.y = Math.PI / 2;
    wrapper.updateMatrixWorld(true);
  }

  // 2. Determine where the tall vertical tail fin sits so tail is always +Z and nose is -Z
  const alignedBox = new THREE.Box3().setFromObject(wrapper);
  const alignedSize = alignedBox.getSize(new THREE.Vector3());
  const alignedCenter = alignedBox.getCenter(new THREE.Vector3());
  const tailYThreshold = alignedBox.max.y - alignedSize.y * 0.24;

  let tailZSum = 0;
  let tailVertCount = 0;
  wrapper.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    const posAttr = mesh.geometry.getAttribute('position');
    if (!posAttr) return;
    const step = Math.max(1, Math.floor(posAttr.count / 120));
    for (let i = 0; i < posAttr.count; i += step) {
      _vTmp.fromBufferAttribute(posAttr, i).applyMatrix4(mesh.matrixWorld);
      if (_vTmp.y >= tailYThreshold) {
        tailZSum += _vTmp.z;
        tailVertCount++;
      }
    }
  });

  if (tailVertCount > 0 && tailZSum / tailVertCount < alignedCenter.z) {
    wrapper.rotation.y += Math.PI;
    wrapper.updateMatrixWorld(true);
  }

  // Flip internal GLB orientation 180 deg around Y so nose faces forward (-Z) along orbit tangent
  // while keeping dorsal (+Y) up and port wing (-X) banked 25 deg inward toward camp center.
  wrapper.rotation.y += Math.PI;
  wrapper.updateMatrixWorld(true);

  // 3. Scale uniformly to exact real-world AC-130U 40.41m wingspan and ground wheels at y = -3.25
  const finalBox = new THREE.Box3().setFromObject(wrapper);
  const finalSize = finalBox.getSize(new THREE.Vector3());
  const span = Math.max(0.01, finalSize.x);
  const scale = 40.41 / span;
  wrapper.scale.setScalar(scale);
  wrapper.updateMatrixWorld(true);

  const scaledBox = new THREE.Box3().setFromObject(wrapper);
  const scaledCenter = scaledBox.getCenter(new THREE.Vector3());
  wrapper.position.set(
    -scaledCenter.x,
    -3.25 - scaledBox.min.y,
    -scaledCenter.z
  );
  normalized.updateMatrixWorld(true);
  return normalized;
}

function getSharedAc130GlbTemplate(): Promise<THREE.Group | null> {
  if (!cachedNormalizedGlbPromise) {
    cachedNormalizedGlbPromise = (async () => {
      const buffer = await fetchAc130GlbBuffer();
      if (!buffer) return null;
      const loader = registerSafeGlbTexturePlugin(new GLTFLoader());
      return await new Promise<THREE.Group | null>((resolve) => {
        loader.parse(
          buffer,
          '',
          (gltf) => {
            try {
              resolve(normalizeAc130GlbScene(gltf.scene));
            } catch {
              resolve(null);
            }
          },
          () => resolve(null)
        );
      });
    })();
  }
  return cachedNormalizedGlbPromise;
}

export function preloadAc130GlbTemplate(): Promise<boolean> {
  return getSharedAc130GlbTemplate().then((template) => Boolean(template));
}

export function createAc130Gunship(
  options: Ac130GunshipOptions
): Ac130GunshipInstance {
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  const root = new THREE.Group();
  const airframe = new THREE.Group();
  root.add(airframe);

  // Lightweight Procedural Fallback Airframe (rendered only while GLB downloads or if offline)
  const placeholderGroup = new THREE.Group();
  airframe.add(placeholderGroup);

  const hullMat = trackMat(
    new THREE.MeshLambertMaterial({
      color: 0x5a636c,
    })
  );
  const darkMat = trackMat(
    new THREE.MeshLambertMaterial({
      color: 0x242526,
    })
  );
  const glassMat = trackMat(
    new THREE.MeshLambertMaterial({
      color: 0x111827,
      emissive: 0x0b1220,
      emissiveIntensity: 0.35,
    })
  );

  const mainBarrel = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(2.0, 2.0, 24.0, 14)),
    hullMat
  );
  mainBarrel.rotation.x = Math.PI / 2;
  mainBarrel.position.set(0, 0.2, 0);
  mainBarrel.castShadow = false;
  placeholderGroup.add(mainBarrel);

  const nose = new THREE.Mesh(
    trackGeo(new THREE.ConeGeometry(2.0, 5.2, 14)),
    hullMat
  );
  nose.rotation.x = -Math.PI / 2;
  nose.position.set(0, 0.1, -14.5);
  nose.castShadow = false;
  placeholderGroup.add(nose);

  const cockpit = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(2.1, 0.72, 1.3)),
    glassMat
  );
  cockpit.position.set(0, 1.25, -11.6);
  cockpit.castShadow = false;
  placeholderGroup.add(cockpit);

  const wing = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(38.0, 0.4, 4.2)),
    hullMat
  );
  wing.position.set(0, 1.9, -0.4);
  wing.castShadow = false;
  placeholderGroup.add(wing);

  const vTail = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.4, 6.2, 3.8)),
    hullMat
  );
  vTail.rotation.x = -0.28;
  vTail.position.set(0, 4.1, 12.2);
  vTail.castShadow = false;
  placeholderGroup.add(vTail);

  const hStab = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(12.2, 0.28, 2.5)),
    hullMat
  );
  hStab.position.set(0, 1.5, 13.0);
  hStab.castShadow = false;
  placeholderGroup.add(hStab);

  const propellers: THREE.Group[] = [];
  const propBladeGeo = trackGeo(new THREE.BoxGeometry(0.24, 3.1, 0.05));
  for (const ex of [-10.2, -5.4, 5.4, 10.2]) {
    const pod = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.55, 0.6, 3.4, 10)),
      darkMat
    );
    pod.rotation.x = Math.PI / 2;
    pod.position.set(ex, 1.45, -1.9);
    pod.castShadow = false;
    placeholderGroup.add(pod);

    const propPivot = new THREE.Group();
    propPivot.position.set(ex, 1.45, -3.75);
    for (let b = 0; b < 4; b++) {
      const blade = new THREE.Mesh(propBladeGeo, darkMat);
      blade.rotation.z = (b * Math.PI) / 2;
      blade.castShadow = false;
      propPivot.add(blade);
    }
    placeholderGroup.add(propPivot);
    propellers.push(propPivot);
  }

  // Mount high-detail GLB asynchronously once downloaded/cached
  let disposed = false;
  let glbMount: THREE.Group | null = null;
  void getSharedAc130GlbTemplate().then((template) => {
    if (disposed || !template) return;
    const cloned = template.clone(true);
    cloned.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.castShadow = false;
        mesh.receiveShadow = false;
      }
    });
    glbMount = cloned;
    airframe.add(cloned);
    placeholderGroup.visible = false;
  });

  // Left-side weapon muzzles (-X port side) & flare dispenser origins
  const muzzles: Record<'25mm' | '40mm' | '105mm', THREE.Object3D> = {
    '25mm': new THREE.Object3D(),
    '40mm': new THREE.Object3D(),
    '105mm': new THREE.Object3D(),
  };
  muzzles['25mm'].position.set(-3.4, -0.75, -4.0);
  muzzles['40mm'].position.set(-4.0, -0.9, 0.2);
  muzzles['105mm'].position.set(-4.4, -0.95, 3.6);
  airframe.add(muzzles['25mm'], muzzles['40mm'], muzzles['105mm']);

  const flareOrigins: Record<-1 | 1, THREE.Object3D> = {
    [-1]: new THREE.Object3D(),
    [1]: new THREE.Object3D(),
  };
  flareOrigins[-1].position.set(-1.65, -1.1, 6.2);
  flareOrigins[1].position.set(1.65, -1.1, 6.2);
  airframe.add(flareOrigins[-1], flareOrigins[1]);

  // Left-side belly optical FLIR pod camera mount
  const gunnerCamMount = new THREE.Object3D();
  gunnerCamMount.position.set(-4.2, -2.15, -0.5);
  airframe.add(gunnerCamMount);

  const position = options.position.clone();
  let yaw = options.yaw ?? 0;
  let pitch = 0;
  let roll = 0;

  const acHalfExtents = new THREE.Vector3(19.0, 4.0, 14.2);
  const colliderBox: SolidBox3D = {
    center: position.clone(),
    halfExtents: acHalfExtents,
    invQuat: new THREE.Quaternion(),
    radiusSq: acHalfExtents.lengthSq(),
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

  const updateProps = (dt: number, spinSpeed: number) => {
    if (!placeholderGroup.visible) return;
    for (let i = 0; i < propellers.length; i++) {
      propellers[i].rotation.z += dt * spinSpeed * (i % 2 === 0 ? 1 : -1);
    }
  };

  const updateOrbit = (
    orbitAngle: number,
    radius: number,
    altitude: number,
    centerX = 0,
    centerZ = 0
  ) => {
    // Left wing (-X) continuously faces camp center, banked inward at 25 degrees
    position.set(
      centerX + Math.cos(orbitAngle) * radius,
      altitude,
      centerZ - Math.sin(orbitAngle) * radius
    );
    yaw = orbitAngle;
    pitch = 0.025;
    roll = AC130_ORBIT_BANK_RAD;
    syncTransform();
  };

  const updateStraightExit = (dt: number, speed = 58) => {
    // Level out wings cleanly and fly straight toward the distant horizon
    roll = THREE.MathUtils.lerp(roll, 0, Math.min(1, dt * 2.4));
    pitch = THREE.MathUtils.lerp(pitch, 0.055, Math.min(1, dt * 2.0));
    const fwdX = -Math.sin(yaw);
    const fwdZ = -Math.cos(yaw);
    position.x += fwdX * speed * dt;
    position.y += 4.2 * dt;
    position.z += fwdZ * speed * dt;
    syncTransform();
  };

  const updateDowned = (dt: number, fallSpeed: number) => {
    pitch = THREE.MathUtils.lerp(pitch, -0.42, Math.min(1, dt * 2.5));
    roll += dt * 0.65;
    const fwdX = -Math.sin(yaw);
    const fwdZ = -Math.cos(yaw);
    position.x += fwdX * 36 * dt;
    position.y -= fallSpeed * dt;
    position.z += fwdZ * 36 * dt;
    syncTransform();
  };

  const applyTransform = (
    x: number,
    y: number,
    z: number,
    nextYaw: number,
    nextPitch: number,
    nextRoll: number
  ) => {
    position.set(x, y, z);
    yaw = nextYaw;
    pitch = nextPitch;
    roll = nextRoll;
    syncTransform();
  };

  const getWeaponMuzzle = (
    weapon: '25mm' | '40mm' | '105mm',
    outPos: THREE.Vector3
  ) => {
    root.updateMatrixWorld(true);
    muzzles[weapon].getWorldPosition(outPos);
  };

  const getFlareOrigin = (side: -1 | 1, outPos: THREE.Vector3) => {
    root.updateMatrixWorld(true);
    flareOrigins[side].getWorldPosition(outPos);
  };

  const dispose = () => {
    disposed = true;
    if (glbMount) {
      airframe.remove(glbMount);
      glbMount = null;
    }
    geometries.forEach((g) => g.dispose());
    materials.forEach((m) => m.dispose());
  };

  return {
    root,
    gunnerCamMount,
    position,
    colliderBox,
    getYaw: () => yaw,
    getPitch: () => pitch,
    getRoll: () => roll,
    updateProps,
    updateOrbit,
    updateStraightExit,
    updateDowned,
    applyTransform,
    getWeaponMuzzle,
    getFlareOrigin,
    dispose,
  };
}

export interface Ac130TerminalInstance {
  root: THREE.Group;
  position: THREE.Vector3;
  yaw: number;
  update: (elapsed: number, available: boolean) => void;
  dispose: () => void;
}

function createAc130ScreenTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 160;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#061318';
  ctx.fillRect(0, 0, 256, 160);

  ctx.strokeStyle = 'rgba(52, 211, 153, 0.38)';
  ctx.lineWidth = 1.5;
  for (const r of [24, 46, 68]) {
    ctx.beginPath();
    ctx.arc(128, 84, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(46, 84);
  ctx.lineTo(210, 84);
  ctx.moveTo(128, 12);
  ctx.lineTo(128, 152);
  ctx.stroke();

  ctx.fillStyle = '#fbbf24';
  ctx.fillRect(123, 58, 10, 50);
  ctx.fillRect(92, 76, 72, 9);
  ctx.fillRect(114, 101, 28, 6);

  ctx.fillStyle = '#10b981';
  ctx.font = 'bold 16px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('AC-130 GUNSHIP UPLINK', 128, 22);
  ctx.fillStyle = '#fde68a';
  ctx.font = 'bold 12px monospace';
  ctx.fillText('25MM · 40MM · 105MM READY', 128, 149);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createAc130Terminal(
  worldX: number,
  worldZ: number,
  yaw = 0
): Ac130TerminalInstance {
  const root = new THREE.Group();
  const baseY = groundHeightAt(worldX, worldZ);
  root.position.set(worldX, baseY, worldZ);
  root.rotation.y = yaw;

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

  const padMat = trackMat(
    new THREE.MeshLambertMaterial({
      color: 0x3b4046,
    })
  );
  const cabinetMat = trackMat(
    new THREE.MeshLambertMaterial({
      color: 0x2c332d,
    })
  );
  const darkTrimMat = trackMat(
    new THREE.MeshLambertMaterial({
      color: 0x181d22,
    })
  );
  const hazardMat = trackMat(
    new THREE.MeshLambertMaterial({
      color: 0xd97706,
    })
  );
  const screenTex = createAc130ScreenTexture();
  texs.push(screenTex);
  const screenMat = trackMat(
    new THREE.MeshLambertMaterial({
      map: screenTex,
      emissiveMap: screenTex,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.85,
    })
  );
  const beaconMat = trackMat(
    new THREE.MeshLambertMaterial({
      color: 0x22c55e,
      emissive: 0x16a34a,
      emissiveIntensity: 1.3,
    })
  );

  const pad = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.3, 0.14, 1.9)), padMat);
  pad.position.set(0, 0.07, 0);
  pad.receiveShadow = false;
  root.add(pad);

  const trim = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.18, 0.04, 0.16)), hazardMat);
  trim.position.set(0, 0.15, 0.82);
  root.add(trim);

  const baseBody = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.36, 1.02, 0.74)), cabinetMat);
  baseBody.position.set(0, 0.65, 0);
  baseBody.castShadow = false;
  baseBody.receiveShadow = false;
  root.add(baseBody);

  const deck = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.32, 0.12, 0.58)), darkTrimMat);
  deck.position.set(0, 1.12, 0.26);
  deck.rotation.x = 0.28;
  deck.castShadow = false;
  root.add(deck);

  const stick = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.025, 0.035, 0.18, 8)), hazardMat);
  stick.position.set(0.32, 1.24, 0.3);
  root.add(stick);

  const hood = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.36, 0.68, 0.42)), darkTrimMat);
  hood.position.set(0, 1.48, -0.14);
  hood.castShadow = false;
  root.add(hood);

  const screen = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(1.18, 0.54)), screenMat);
  screen.position.set(0, 1.48, 0.075);
  root.add(screen);

  // Transmitting antenna mast + whip + radar dish
  const mast = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.035, 0.045, 0.95, 8)), darkTrimMat);
  mast.position.set(-0.46, 2.25, -0.2);
  root.add(mast);

  const antennaWhip = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.01, 0.018, 1.25, 6)), hazardMat);
  antennaWhip.position.set(0.46, 2.48, -0.18);
  root.add(antennaWhip);

  const dishPivot = new THREE.Group();
  dishPivot.position.set(-0.46, 2.72, -0.2);
  root.add(dishPivot);

  const dish = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.34, 0.2, 14)), cabinetMat);
  dish.rotation.x = -Math.PI * 0.62;
  dishPivot.add(dish);

  const feedHorn = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.02, 0.02, 0.24, 6)), hazardMat);
  feedHorn.rotation.x = Math.PI * 0.38;
  feedHorn.position.set(0, 0.08, 0.08);
  dishPivot.add(feedHorn);

  const beacon = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.09, 10, 10)), beaconMat);
  beacon.position.set(0.46, 3.12, -0.18);
  root.add(beacon);

  const position = new THREE.Vector3(worldX, baseY, worldZ);

  const update = (elapsed: number, available: boolean) => {
    dishPivot.rotation.y = Math.sin(elapsed * 0.55) * 0.55;
    if (available) {
      beaconMat.color.setHex(0x22c55e);
      beaconMat.emissive.setHex(0x16a34a);
      beaconMat.emissiveIntensity = 1.0 + Math.sin(elapsed * 4.2) * 0.35;
    } else {
      beaconMat.color.setHex(0xef4444);
      beaconMat.emissive.setHex(0xdc2626);
      beaconMat.emissiveIntensity = 0.9 + Math.sin(elapsed * 7.5) * 0.4;
    }
  };

  const dispose = () => {
    geos.forEach((g) => g.dispose());
    mats.forEach((m) => m.dispose());
    texs.forEach((t) => t.dispose());
  };

  return {
    root,
    position,
    yaw,
    update,
    dispose,
  };
}
