import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { registerSafeGlbTexturePlugin } from './gltfTexturePlugin';
import { fetchAssetBufferSmart } from '../utils/offlineAssetCache';
import {
  WINGED_DRONE_HEIGHT_M,
  WINGED_DRONE_LENGTH_M,
  WINGED_DRONE_WINGSPAN_M,
} from './terrain';
import {
  AirframeRotorKind,
  logGlbNodeHierarchy,
  prepareEmbeddedGlbRotors,
} from './glbRotorExtractor';

const RAW_BASE = 'https://raw.githubusercontent.com/ahmedAlidine/game-assets/main/';
const CDN_BASE = 'https://cdn.jsdelivr.net/gh/ahmedAlidine/game-assets@main/';

export function buildHostedAirAssetUrl(baseUrl: string, filename: string): string {
  const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  return `${normalizedBase}${encodeURIComponent(filename)}`;
}

// Exact filenames on GitHub (note the trailing space before ".glb" on each uploaded file)
export const SEAHAWK_GLB_FILENAME = 'مروحية شينهوك .glb';
export const OSPREY_GLB_FILENAME = 'مروحة نقل عمودية .glb';
export const ATTACK_DRONE_GLB_FILENAME = 'درون هجومي .glb';
export const WINGED_DRONE_GLB_FILENAME = 'مسيرة مجنحة .glb';

export const SEAHAWK_GLB_PRIMARY_URL = buildHostedAirAssetUrl(CDN_BASE, SEAHAWK_GLB_FILENAME);
export const SEAHAWK_GLB_FALLBACK_URL = buildHostedAirAssetUrl(RAW_BASE, SEAHAWK_GLB_FILENAME);
export const SEAHAWK_LOCAL_PATH = './assets/models/seahawk_sh60b.glb';

export const OSPREY_GLB_PRIMARY_URL = buildHostedAirAssetUrl(CDN_BASE, OSPREY_GLB_FILENAME);
export const OSPREY_GLB_FALLBACK_URL = buildHostedAirAssetUrl(RAW_BASE, OSPREY_GLB_FILENAME);
export const OSPREY_LOCAL_PATH = './assets/models/v22_osprey.glb';

export const ATTACK_DRONE_GLB_PRIMARY_URL = buildHostedAirAssetUrl(
  CDN_BASE,
  ATTACK_DRONE_GLB_FILENAME
);
export const ATTACK_DRONE_GLB_FALLBACK_URL = buildHostedAirAssetUrl(
  RAW_BASE,
  ATTACK_DRONE_GLB_FILENAME
);
export const ATTACK_DRONE_LOCAL_PATH = './assets/models/attack_fpv_drone.glb';

export const WINGED_DRONE_GLB_PRIMARY_URL = buildHostedAirAssetUrl(
  CDN_BASE,
  WINGED_DRONE_GLB_FILENAME
);
export const WINGED_DRONE_GLB_FALLBACK_URL = buildHostedAirAssetUrl(
  RAW_BASE,
  WINGED_DRONE_GLB_FILENAME
);
export const WINGED_DRONE_LOCAL_PATH = './assets/models/wing_loong_uav.glb';

export const SHAHED_GLB_FILENAME = 'shahed-136.glb';
export const SHAHED_GLB_PRIMARY_URL = buildHostedAirAssetUrl(CDN_BASE, SHAHED_GLB_FILENAME);
export const SHAHED_GLB_FALLBACK_URL = buildHostedAirAssetUrl(RAW_BASE, SHAHED_GLB_FILENAME);
export const SHAHED_LOCAL_PATH = './assets/models/shahed_136.glb';

// Exact blueprint dimensions from technical reference specs
export const SHAHED_LENGTH_M = 3.5;
export const SHAHED_WINGSPAN_M = 2.5;
export const SHAHED_HEIGHT_M = 0.55;
export const SHAHED_CELL_LENGTH_M = 3.8;
export const SHAHED_CELL_WIDTH_M = 2.7;
export const SHAHED_CELL_HEIGHT_M = 0.75;

export interface AirAssetCloneHandle {
  group: THREE.Group;
  dispose: () => void;
}

export interface AttackDroneCloneHandle {
  group: THREE.Group;
  rotorPivots: THREE.Group[];
  fpvMountPos: THREE.Vector3;
  spinRotors: (delta: number, speedRadSec: number) => void;
  dispose: () => void;
}

export type ScaleReferenceAxis = 'x' | 'y' | 'z';

export function computeUniformScaleByAxis(
  size: { x: number; y: number; z: number },
  axis: ScaleReferenceAxis,
  targetMeters: number
): number {
  const denom = Math.max(0.001, Math.abs(size[axis]));
  return targetMeters / denom;
}

function convertToLightweightMaterial(
  mat: THREE.Material,
  preserveAlpha: boolean
): THREE.Material {
  if (
    mat instanceof THREE.MeshStandardMaterial ||
    mat instanceof THREE.MeshPhysicalMaterial
  ) {
    const isTransparent =
      preserveAlpha && (mat.transparent || (mat.opacity !== undefined && mat.opacity < 0.99));
    const next = new THREE.MeshLambertMaterial({
      color: mat.color ? mat.color.clone() : new THREE.Color(0xffffff),
      map: mat.map ?? null,
      emissive: mat.emissive ? mat.emissive.clone() : new THREE.Color(0x000000),
      emissiveMap: mat.emissiveMap ?? null,
      emissiveIntensity: mat.emissiveIntensity ?? 1,
      transparent: isTransparent,
      opacity: isTransparent ? mat.opacity : 1,
      alphaTest: preserveAlpha ? mat.alphaTest : 0,
      depthWrite: !isTransparent,
      side: THREE.DoubleSide,
    });
    if (next.map) {
      next.map.colorSpace = THREE.SRGBColorSpace;
    }
    mat.dispose();
    return next;
  }
  mat.side = THREE.DoubleSide;
  return mat;
}

function optimizeGlbMeshes(root: THREE.Object3D, preserveAlpha: boolean): void {
  root.traverse((obj) => {
    obj.visible = true;
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.frustumCulled = true;
    if (Array.isArray(mesh.material)) {
      mesh.material = mesh.material.map((m) => convertToLightweightMaterial(m, preserveAlpha));
    } else if (mesh.material) {
      mesh.material = convertToLightweightMaterial(mesh.material, preserveAlpha);
    }
  });
}

function normalizeAirframeScene(
  sceneRoot: THREE.Object3D,
  opts: {
    rotateY: number;
    scaleAxis: ScaleReferenceAxis;
    targetMeters: number;
    targetSize?: { x: number; y: number; z: number };
    groundAtZero: boolean;
    preserveAlpha: boolean;
    rotorKind?: AirframeRotorKind;
  }
): THREE.Group {
  optimizeGlbMeshes(sceneRoot, opts.preserveAlpha);

  const normalized = new THREE.Group();
  const wrapper = new THREE.Group();
  wrapper.add(sceneRoot);
  wrapper.rotation.y = opts.rotateY;
  normalized.add(wrapper);
  normalized.updateMatrixWorld(true);

  const rawBox = new THREE.Box3().setFromObject(wrapper);
  const rawSize = rawBox.getSize(new THREE.Vector3());
  const scale = computeUniformScaleByAxis(rawSize, opts.scaleAxis, opts.targetMeters);
  wrapper.scale.setScalar(scale);
  normalized.updateMatrixWorld(true);

  const scaledBox = new THREE.Box3().setFromObject(wrapper);
  const scaledCenter = scaledBox.getCenter(new THREE.Vector3());
  wrapper.position.set(
    -scaledCenter.x,
    opts.groundAtZero ? -scaledBox.min.y : -scaledCenter.y,
    -scaledCenter.z
  );
  normalized.updateMatrixWorld(true);

  if (opts.rotorKind) {
    prepareEmbeddedGlbRotors(opts.rotorKind, sceneRoot, normalized);
  }
  return normalized;
}

function normalizeAttackDroneScene(sceneRoot: THREE.Object3D): {
  template: THREE.Group;
  fpvMountPos: THREE.Vector3;
} {
  optimizeGlbMeshes(sceneRoot, true);
  logGlbNodeHierarchy('quadcopter', sceneRoot);

  // Extract & re-pivot the 4 named quadcopter rotors around their own centers
  // so each propeller spins cleanly in place instead of orbiting the fuselage origin.
  const rotorCandidates: THREE.Object3D[] = [];
  sceneRoot.traverse((obj) => {
    if (/^rotor\d+/i.test(obj.name)) {
      rotorCandidates.push(obj);
    }
  });

  // Compute each rotor mesh's center in sceneRoot's local space before re-parenting
  sceneRoot.updateMatrixWorld(true);
  const sceneInv = new THREE.Matrix4().copy(sceneRoot.matrixWorld).invert();
  const pivotHolder = new THREE.Group();
  pivotHolder.name = 'attack_drone_rebuilt';

  const bodyContainer = new THREE.Group();
  bodyContainer.name = 'attack_drone_body';
  pivotHolder.add(bodyContainer);

  // Collect all non-rotor meshes into bodyContainer and rotor meshes into centered rotor pivots
  const allMeshes: Array<{ mesh: THREE.Mesh; isRotor: boolean; rotorName: string }> = [];
  const rotorNodeSet = new Set<THREE.Object3D>(rotorCandidates);

  const isInsideRotor = (obj: THREE.Object3D): string | null => {
    let cur: THREE.Object3D | null = obj;
    while (cur) {
      if (rotorNodeSet.has(cur)) return cur.name;
      cur = cur.parent;
    }
    return null;
  };

  sceneRoot.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    const rotorName = isInsideRotor(mesh);
    allMeshes.push({ mesh, isRotor: rotorName !== null, rotorName: rotorName ?? '' });
  });

  const rotorBuckets = new Map<string, THREE.Mesh[]>();
  const bodyMeshes: THREE.Mesh[] = [];
  for (const entry of allMeshes) {
    if (entry.isRotor) {
      let arr = rotorBuckets.get(entry.rotorName);
      if (!arr) {
        arr = [];
        rotorBuckets.set(entry.rotorName, arr);
      }
      arr.push(entry.mesh);
    } else {
      bodyMeshes.push(entry.mesh);
    }
  }

  const bakeMeshIntoSceneSpace = (mesh: THREE.Mesh): THREE.Mesh => {
    const bakedGeo = mesh.geometry.clone();
    const relMat = new THREE.Matrix4().multiplyMatrices(sceneInv, mesh.matrixWorld);
    bakedGeo.applyMatrix4(relMat);
    const mat = Array.isArray(mesh.material)
      ? mesh.material.map((m) => m.clone())
      : mesh.material.clone();
    const out = new THREE.Mesh(bakedGeo, mat);
    out.castShadow = false;
    out.receiveShadow = false;
    out.frustumCulled = true;
    return out;
  };

  for (const bm of bodyMeshes) {
    bodyContainer.add(bakeMeshIntoSceneSpace(bm));
  }

  const sortedRotorNames = Array.from(rotorBuckets.keys()).sort();
  for (let i = 0; i < sortedRotorNames.length; i++) {
    const rName = sortedRotorNames[i];
    const meshes = rotorBuckets.get(rName)!;
    const rBox = new THREE.Box3();
    const bakedParts: THREE.Mesh[] = [];
    for (const rm of meshes) {
      const baked = bakeMeshIntoSceneSpace(rm);
      bakedParts.push(baked);
      baked.geometry.computeBoundingBox();
      if (baked.geometry.boundingBox) {
        rBox.union(baked.geometry.boundingBox);
      }
    }
    const rCenter = rBox.getCenter(new THREE.Vector3());
    const pivot = new THREE.Group();
    pivot.name = `drone_rotor_pivot_${i}`;
    pivot.position.copy(rCenter);
    for (const part of bakedParts) {
      part.geometry.translate(-rCenter.x, -rCenter.y, -rCenter.z);
      pivot.add(part);
    }
    pivotHolder.add(pivot);
  }

  // Raw model warhead nose points along +Z; rotate PI around Y so nose faces -Z (game forward)
  const template = new THREE.Group();
  const wrapper = new THREE.Group();
  wrapper.add(pivotHolder);
  wrapper.rotation.y = Math.PI;
  template.add(wrapper);
  template.updateMatrixWorld(true);

  const rawBox = new THREE.Box3().setFromObject(wrapper);
  const rawSize = rawBox.getSize(new THREE.Vector3());
  // Scale to ~2.1m length (matches existing FPV drone visual footprint & collision radius)
  const scale = computeUniformScaleByAxis(rawSize, 'z', 2.1);
  wrapper.scale.setScalar(scale);
  template.updateMatrixWorld(true);

  const scaledBox = new THREE.Box3().setFromObject(wrapper);
  const scaledCenter = scaledBox.getCenter(new THREE.Vector3());
  wrapper.position.set(-scaledCenter.x, -scaledCenter.y, -scaledCenter.z);
  template.updateMatrixWorld(true);

  const finalBox = new THREE.Box3().setFromObject(template);
  const fpvMountPos = new THREE.Vector3(0, finalBox.max.y * 0.12, finalBox.min.z - 0.12);
  return { template, fpvMountPos };
}

async function loadAndParseGlb(
  localPath: string,
  primaryUrl: string,
  fallbackUrl: string
): Promise<THREE.Group | null> {
  if (typeof window === 'undefined') return null;
  const buffer = await fetchAssetBufferSmart(localPath, primaryUrl, {
    fallbackUrls: [fallbackUrl],
    kind: 'glb',
    mimeType: 'model/gltf-binary',
    timeoutMs: 30000,
  });
  if (!buffer) return null;
  const loader = registerSafeGlbTexturePlugin(new GLTFLoader());
  return await new Promise<THREE.Group | null>((resolve) => {
    try {
      loader.parse(
        buffer,
        '',
        (gltf) => resolve(gltf?.scene ?? null),
        () => resolve(null)
      );
    } catch {
      resolve(null);
    }
  });
}

let seahawkPromise: Promise<THREE.Group | null> | null = null;
let ospreyPromise: Promise<THREE.Group | null> | null = null;
let attackDronePromise: Promise<{
  template: THREE.Group;
  fpvMountPos: THREE.Vector3;
} | null> | null = null;
let wingedDronePromise: Promise<THREE.Group | null> | null = null;
let shahedPromise: Promise<THREE.Group | null> | null = null;

/** SH-60B Seahawk helicopter (raw faces +Z -> rotate PI to face -Z, length ~19.6m, grounded y=0) */
export function loadSeahawkTemplate(): Promise<THREE.Group | null> {
  if (!seahawkPromise) {
    seahawkPromise = loadAndParseGlb(
      SEAHAWK_LOCAL_PATH,
      SEAHAWK_GLB_PRIMARY_URL,
      SEAHAWK_GLB_FALLBACK_URL
    ).then((sceneRoot) => {
      if (!sceneRoot) return null;
      try {
        return normalizeAirframeScene(sceneRoot, {
          rotateY: Math.PI,
          scaleAxis: 'z',
          targetMeters: 19.76,
          groundAtZero: true,
          preserveAlpha: false,
          rotorKind: 'blackhawk',
        });
      } catch {
        return null;
      }
    });
  }
  return seahawkPromise;
}

/** Bell Boeing V-22 Osprey tiltrotor (raw already faces -Z, wingspan ~20.2m, grounded y=0) */
export function loadOspreyTemplate(): Promise<THREE.Group | null> {
  if (!ospreyPromise) {
    ospreyPromise = loadAndParseGlb(
      OSPREY_LOCAL_PATH,
      OSPREY_GLB_PRIMARY_URL,
      OSPREY_GLB_FALLBACK_URL
    ).then((sceneRoot) => {
      if (!sceneRoot) return null;
      try {
        return normalizeAirframeScene(sceneRoot, {
          rotateY: 0,
          scaleAxis: 'x',
          targetMeters: 25.78,
          groundAtZero: true,
          preserveAlpha: false,
          rotorKind: 'osprey',
        });
      } catch {
        return null;
      }
    });
  }
  return ospreyPromise;
}

/** Attack FPV Quadcopter Drone (raw warhead faces +Z -> rotate PI to -Z, 4 centered rotor pivots) */
export function loadAttackDroneTemplate(): Promise<{
  template: THREE.Group;
  fpvMountPos: THREE.Vector3;
} | null> {
  if (!attackDronePromise) {
    attackDronePromise = loadAndParseGlb(
      ATTACK_DRONE_LOCAL_PATH,
      ATTACK_DRONE_GLB_PRIMARY_URL,
      ATTACK_DRONE_GLB_FALLBACK_URL
    ).then((sceneRoot) => {
      if (!sceneRoot) return null;
      try {
        return normalizeAttackDroneScene(sceneRoot);
      } catch {
        return null;
      }
    });
  }
  return attackDronePromise;
}

/** Wing Loong I Winged MALE UAV (raw faces +Z -> rotate PI to -Z, exact 20.1m span × 3.8m height × 11.0m length, grounded y=0) */
export function loadWingedDroneTemplate(): Promise<THREE.Group | null> {
  if (!wingedDronePromise) {
    wingedDronePromise = loadAndParseGlb(
      WINGED_DRONE_LOCAL_PATH,
      WINGED_DRONE_GLB_PRIMARY_URL,
      WINGED_DRONE_GLB_FALLBACK_URL
    ).then((sceneRoot) => {
      if (!sceneRoot) return null;
      try {
        return normalizeAirframeScene(sceneRoot, {
          rotateY: Math.PI,
          scaleAxis: 'x',
          targetMeters: WINGED_DRONE_WINGSPAN_M,
          targetSize: {
            x: WINGED_DRONE_WINGSPAN_M,
            y: WINGED_DRONE_HEIGHT_M,
            z: WINGED_DRONE_LENGTH_M,
          },
          groundAtZero: true,
          preserveAlpha: true,
          rotorKind: 'mq9',
        });
      } catch {
        return null;
      }
    });
  }
  return wingedDronePromise;
}

/** Shahed-136 Delta-Wing Loitering Munition (raw nose +Z -> rotate PI to -Z, exact 2.5m × 0.55m × 3.5m, grounded y=0) */
export function loadShahedTemplate(): Promise<THREE.Group | null> {
  if (!shahedPromise) {
    shahedPromise = loadAndParseGlb(
      SHAHED_LOCAL_PATH,
      SHAHED_GLB_PRIMARY_URL,
      SHAHED_GLB_FALLBACK_URL
    ).then((sceneRoot) => {
      if (!sceneRoot) return null;
      try {
        return normalizeAirframeScene(sceneRoot, {
          rotateY: Math.PI,
          scaleAxis: 'z',
          targetMeters: SHAHED_LENGTH_M,
          targetSize: {
            x: SHAHED_WINGSPAN_M,
            y: SHAHED_HEIGHT_M,
            z: SHAHED_LENGTH_M,
          },
          groundAtZero: true,
          preserveAlpha: false,
          rotorKind: 'shahed',
        });
      } catch {
        return null;
      }
    });
  }
  return shahedPromise;
}

export function cloneNormalizedAirAsset(template: THREE.Group): AirAssetCloneHandle {
  const clone = template.clone(true);
  const ownedMats: THREE.Material[] = [];
  const matCache = new Map<THREE.Material, THREE.Material>();

  clone.traverse((child) => {
    if (!(child as THREE.Mesh).isMesh) return;
    const mesh = child as THREE.Mesh;
    const cloneOne = (m: THREE.Material): THREE.Material => {
      let existing = matCache.get(m);
      if (!existing) {
        existing = m.clone();
        matCache.set(m, existing);
        ownedMats.push(existing);
      }
      return existing;
    };
    if (Array.isArray(mesh.material)) {
      mesh.material = mesh.material.map(cloneOne);
    } else if (mesh.material) {
      mesh.material = cloneOne(mesh.material);
    }
  });

  return {
    group: clone,
    dispose: () => {
      for (let i = 0; i < ownedMats.length; i++) {
        ownedMats[i].dispose();
      }
    },
  };
}

export function cloneAttackDroneInstance(data: {
  template: THREE.Group;
  fpvMountPos: THREE.Vector3;
}): AttackDroneCloneHandle {
  const cloned = cloneNormalizedAirAsset(data.template);
  const rotorPivots: THREE.Group[] = [];
  cloned.group.traverse((obj) => {
    if (obj.name.startsWith('drone_rotor_pivot_')) {
      rotorPivots.push(obj as THREE.Group);
    }
  });
  rotorPivots.sort((a, b) => a.name.localeCompare(b.name));
  return {
    group: cloned.group,
    rotorPivots,
    fpvMountPos: data.fpvMountPos.clone(),
    spinRotors: (delta: number, speedRadSec: number) => {
      const dt = Math.min(Math.max(delta, 0), 0.1);
      // Spin 2 quadcopter rotors clockwise (+Y) and 2 counter-clockwise (-Y)
      for (let i = 0; i < rotorPivots.length; i++) {
        const dir = i % 2 === 0 ? 1 : -1;
        rotorPivots[i].rotation.y += dir * speedRadSec * dt;
      }
    },
    dispose: cloned.dispose,
  };
}

export function preloadHostedAirAssets(): Promise<{
  seahawk: boolean;
  osprey: boolean;
  attackDrone: boolean;
  wingedDrone: boolean;
  shahed: boolean;
}> {
  return Promise.all([
    loadSeahawkTemplate().then(Boolean),
    loadOspreyTemplate().then(Boolean),
    loadAttackDroneTemplate().then(Boolean),
    loadWingedDroneTemplate().then(Boolean),
    loadShahedTemplate().then(Boolean),
  ]).then(([seahawk, osprey, attackDrone, wingedDrone, shahed]) => ({
    seahawk,
    osprey,
    attackDrone,
    wingedDrone,
    shahed,
  }));
}
