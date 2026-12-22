import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { registerSafeGlbTexturePlugin } from './gltfTexturePlugin';
import { fetchAssetBufferSmart } from '../utils/offlineAssetCache';
import { UNIFORM_COLORS, normalizeUniformColorId } from '../multiplayer/roomLogic';
import { UniformColorId } from '../types/controls';
import {
  applyDesertPbrToStandardMaterial,
  classifyLowPolySoldierPart,
  getDesertSoldierPbrLibrary,
} from './desertCamoPbr';

/**
 * Single self-contained rigged soldier loader:
 * Uses EXCLUSIVELY `low_poly_soldiers_rigged_free.glb` with NO external Mixamo FBX files
 * and NO skeleton retargeting.
 *
 * - Keeps Soldier 1 (helmeted, Armature.001_329) and its original built-in weapon (FN SCAR)
 *   fully visible without modifying any bones or weapon direction.
 * - Hides/removes ONLY Soldier 2 (beanie, Armature_164) and its Barrett M82 weapon.
 * - Exposes `gltf.animations` directly for `THREE.AnimationMixer` with smooth crossFadeTo(0.2).
 */

export const LOW_POLY_SOLDIER_GLB_URL =
  'https://raw.githubusercontent.com/ahmedAlidine/game-assets/main/low_poly_soldiers_rigged_free.glb';
export const LOW_POLY_SOLDIER_LOCAL_PATH =
  './assets/models/low_poly_soldiers_rigged_free.glb';

export const SOLDIER_NATIVE_CROSSFADE_SEC = 0.2;
export const INFANTRY_REFERENCE_HEIGHT_M = 1.85;

const WEAPON_OR_DETAIL_BONE_RE =
  /hand|finger|thumb|palm|wrist|pinky|ring|middle|index|toe|foot|ankle|heel|scar|gun|weapon|rifle|mag|bolt|mch-|eye|jaw|teeth/i;

function getBoneBulkMeters(boneName: string): number {
  const n = boneName.toLowerCase();
  if (!n || WEAPON_OR_DETAIL_BONE_RE.test(n)) return 0;
  if (/chest|spine2|upper.*torso|rib|thorax|vest|plate|back/.test(n)) return 0.015;
  if (/shoulder|clavicle|collar|trap|deltoid/.test(n)) return 0.013;
  if (/spine|torso|abdomen|waist|pelvis|hip|belt/.test(n)) return 0.011;
  if (/thigh|upleg|femur|upper.*leg|quad/.test(n)) return 0.013;
  if (/knee|shin|calf|lower.*leg|tibia/.test(n)) return 0.010;
  if (/upper.*arm|bicep|tricep|def-arm/.test(n)) return 0.010;
  if (/forearm|lower.*arm|elbow/.test(n)) return 0.006;
  if (/neck/.test(n)) return 0.005;
  if (/head|helmet/.test(n)) return 0.003;
  return 0;
}

/**
 * Applies smooth, welded-normal, bone-weighted infantry armor/muscle bulk
 * directly to rest-pose SkinnedMesh vertices without touching any bone transforms,
 * hands, feet, or weapon meshes (zero seam cracks, zero bone shear, zero grip drift).
 */
export function applyInfantryBulkToSkinnedMeshes(
  root: THREE.Object3D,
  builtInWeaponSet: ReadonlySet<string>
): number {
  root.updateMatrixWorld(true);
  const worldScale = new THREE.Vector3();
  const weldedNormals = new Map<string, [number, number, number]>();
  const posKey = (x: number, y: number, z: number) =>
    `${Math.round(x * 1000)}_${Math.round(y * 1000)}_${Math.round(z * 1000)}`;
  let adjustedMeshes = 0;

  root.traverse((obj) => {
    const sm = obj as THREE.SkinnedMesh;
    if (!sm.isSkinnedMesh || !sm.geometry || !sm.skeleton) return;
    if (sm.userData?.isBuiltInSoldierWeapon) return;
    if (builtInWeaponSet.has(sm.name)) return;
    if (/weapon|gun|rifle|scar|m4|ak|mag|optic|scope|rail|barrel|eye|teeth/i.test(sm.name)) {
      return;
    }

    const posAttr = sm.geometry.getAttribute('position') as THREE.BufferAttribute | undefined;
    const normAttr = sm.geometry.getAttribute('normal') as THREE.BufferAttribute | undefined;
    const idxAttr = sm.geometry.getAttribute('skinIndex') as THREE.BufferAttribute | undefined;
    const wtAttr = sm.geometry.getAttribute('skinWeight') as THREE.BufferAttribute | undefined;
    if (!posAttr || !normAttr || !idxAttr || !wtAttr) return;

    const bones = sm.skeleton.bones;
    const boneBulk = bones.map((b) => getBoneBulkMeters(b.name));
    if (!boneBulk.some((v) => v > 0)) return;

    sm.getWorldScale(worldScale);
    const avgScale = Math.max(
      1e-4,
      (Math.abs(worldScale.x) + Math.abs(worldScale.y) + Math.abs(worldScale.z)) / 3
    );

    // Clone geometry so we never mutate shared cached geometry buffers
    const geo = sm.geometry.clone();
    const gPos = geo.getAttribute('position') as THREE.BufferAttribute;
    const gNorm = geo.getAttribute('normal') as THREE.BufferAttribute;
    const gIdx = geo.getAttribute('skinIndex') as THREE.BufferAttribute;
    const gWt = geo.getAttribute('skinWeight') as THREE.BufferAttribute;

    weldedNormals.clear();
    for (let i = 0; i < gPos.count; i++) {
      const k = posKey(gPos.getX(i), gPos.getY(i), gPos.getZ(i));
      const acc = weldedNormals.get(k);
      const nx = gNorm.getX(i);
      const ny = gNorm.getY(i);
      const nz = gNorm.getZ(i);
      if (acc) {
        acc[0] += nx;
        acc[1] += ny;
        acc[2] += nz;
      } else {
        weldedNormals.set(k, [nx, ny, nz]);
      }
    }

    let movedAny = false;
    for (let i = 0; i < gPos.count; i++) {
      const w0 = gWt.getX(i);
      const w1 = gWt.getY(i);
      const w2 = gWt.getZ(i);
      const w3 = gWt.getW(i);
      const totalW = w0 + w1 + w2 + w3;
      if (totalW < 1e-4) continue;

      const bulkM =
        (w0 * (boneBulk[gIdx.getX(i)] ?? 0) +
          w1 * (boneBulk[gIdx.getY(i)] ?? 0) +
          w2 * (boneBulk[gIdx.getZ(i)] ?? 0) +
          w3 * (boneBulk[gIdx.getW(i)] ?? 0)) /
        totalW;
      if (bulkM <= 1e-5) continue;

      const x = gPos.getX(i);
      const y = gPos.getY(i);
      const z = gPos.getZ(i);
      const acc = weldedNormals.get(posKey(x, y, z));
      if (!acc) continue;
      const len = Math.hypot(acc[0], acc[1], acc[2]);
      if (len < 1e-5) continue;

      const dLocal = bulkM / avgScale;
      gPos.setXYZ(
        i,
        x + (acc[0] / len) * dLocal,
        y + (acc[1] / len) * dLocal,
        z + (acc[2] / len) * dLocal
      );
      movedAny = true;
    }

    if (movedAny) {
      gPos.needsUpdate = true;
      geo.computeBoundingBox();
      geo.computeBoundingSphere();
      sm.geometry = geo;
      adjustedMeshes += 1;
    } else {
      geo.dispose();
    }
  });

  return adjustedMeshes;
}

export type NativeSoldierClipIntent = 'idle' | 'walk' | 'run' | 'fire';

const NATIVE_CLIP_PATTERNS: Record<NativeSoldierClipIntent, readonly RegExp[]> = {
  fire: [/fire|firing|shoot|shooting|shot|attack|trigger/i],
  run: [/run|running|sprint|jog/i],
  walk: [/walk|walking|move|march/i],
  idle: [/idle|stand|aim|ready|breath|rest/i],
};

export interface IsolatedSoldierResult {
  wrapper: THREE.Group;
  modelRoot: THREE.Group;
  keptMeshNames: string[];
  builtInWeaponNodeNames: string[];
  removedNames: string[];
  soldierHeightM: number;
}

export interface LowPolySoldierTemplate {
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
  builtInWeaponNodeNames: string[];
  soldierHeightM: number;
  keptMeshNames: string[];
  removedNames: string[];
}

function findObjectByPrefix(root: THREE.Object3D, prefix: string): THREE.Object3D | null {
  let found: THREE.Object3D | null = null;
  root.traverse((obj) => {
    if (!found && obj.name && obj.name.startsWith(prefix)) {
      found = obj;
    }
  });
  return found;
}

export function isFirstSoldierBuiltInWeaponNodeName(name: string): boolean {
  if (!name) return false;
  if (/barrett|m82/i.test(name) || name === 'Object_7') return false;
  return /scar|rifle|weapon|gun/i.test(name) || name === 'Object_186';
}

function isSecondSoldierWeaponNodeName(name: string): boolean {
  return /barrett|m82/i.test(name) || name === 'Object_7';
}

function isSecondSoldierArmature(name: string): boolean {
  return /^Armature_164$/i.test(name) || /^Armature$/i.test(name);
}

/**
 * Matches a native clip from `gltf.animations` to a movement/combat intent without altering
 * any tracks or bone orientations.
 */
export function findNativeSoldierClip(
  clips: readonly THREE.AnimationClip[],
  intent: NativeSoldierClipIntent
): THREE.AnimationClip | null {
  if (!clips || clips.length === 0) return null;
  const patterns = NATIVE_CLIP_PATTERNS[intent];
  for (const pat of patterns) {
    const exact = clips.find((c) => c?.name && pat.test(c.name));
    if (exact) return exact;
  }
  return intent === 'idle' ? clips[0] ?? null : null;
}

/**
 * Isolates Soldier 1 (helmeted, Armature.001_329) WITH its original built-in weapon
 * (fn Scar.001_323 / Object_186) fully visible, hides & removes ONLY Soldier 2
 * (Armature_164, beanie + Barrett M82), centers X/Z, grounds boots at Y = 0.00m,
 * and rotates Math.PI so Soldier 1 faces -Z forward matching the camera.
 */
export function isolateHelmetedSoldier(rawScene: THREE.Group): IsolatedSoldierResult {
  rawScene.updateMatrixWorld(true);
  const removedNames: string[] = [];
  const keptMeshNames: string[] = [];
  const builtInWeaponNodeNames: string[] = [];
  const builtInWeaponSet = new Set<THREE.Object3D>();

  let helmetArmature: THREE.Object3D | null = null;
  let otherArmatures: THREE.Object3D[] = [];
  const gltfRoot = rawScene.getObjectByName('GLTF_SceneRootNode') ?? rawScene;

  for (const child of [...gltfRoot.children]) {
    let hasHelmet = false;
    child.traverse((o) => {
      if (/helmet/i.test(o.name)) hasHelmet = true;
    });
    if (hasHelmet) {
      helmetArmature = child;
    } else if (isSecondSoldierArmature(child.name) || /Armature/i.test(child.name)) {
      otherArmatures.push(child);
    }
  }

  if (!helmetArmature) {
    helmetArmature = gltfRoot;
    otherArmatures = [];
  }

  // Hide and remove ONLY the second soldier (beanie + Barrett M82)
  for (const other of otherArmatures) {
    other.visible = false;
    removedNames.push(other.name || 'SecondSoldier');
    other.parent?.remove(other);
  }

  // Keep Soldier 1's built-in weapon visible; hide/remove any stray second-soldier weapon node
  const strayWeaponNodes: THREE.Object3D[] = [];
  const hasBuiltInAncestor = (node: THREE.Object3D): boolean => {
    let cur = node.parent;
    while (cur && cur !== helmetArmature) {
      if (builtInWeaponSet.has(cur)) return true;
      cur = cur.parent;
    }
    return false;
  };
  helmetArmature.traverse((obj) => {
    if (isSecondSoldierWeaponNodeName(obj.name)) {
      obj.visible = false;
      strayWeaponNodes.push(obj);
      return;
    }
    if (isFirstSoldierBuiltInWeaponNodeName(obj.name)) {
      obj.visible = true;
      obj.userData.isBuiltInSoldierWeapon = true;
      const isBoneNode = Boolean((obj as THREE.Bone).isBone) || /^mch-/i.test(obj.name);
      if (!isBoneNode && !hasBuiltInAncestor(obj)) {
        builtInWeaponSet.add(obj);
        if (obj.name) builtInWeaponNodeNames.push(obj.name);
      }
    }
  });
  for (const wNode of strayWeaponNodes) {
    removedNames.push(wNode.name);
    wNode.parent?.remove(wNode);
  }

  const isInsideBuiltInWeapon = (obj: THREE.Object3D): boolean => {
    let cur: THREE.Object3D | null = obj;
    while (cur) {
      if (cur.userData?.isBuiltInSoldierWeapon || builtInWeaponSet.has(cur)) return true;
      if (cur === helmetArmature) break;
      cur = cur.parent;
    }
    return false;
  };

  // Preserve embedded textures and configure matte desert-friendly PBR materials
  const soldierBox = new THREE.Box3();
  const builtInMatClones = new Map<THREE.Material, THREE.Material>();
  let hasMeshBounds = false;

  helmetArmature.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    const isBuiltInMesh = isInsideBuiltInWeapon(mesh);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.frustumCulled = false;
    mesh.userData.ignoreRaycast = true;
    mesh.visible = true;

    if (isBuiltInMesh) {
      mesh.userData.isBuiltInSoldierWeapon = true;
      if (Array.isArray(mesh.material)) {
        mesh.material = mesh.material.map((rm) => {
          if (!rm) return rm;
          let clonedMat = builtInMatClones.get(rm);
          if (!clonedMat) {
            clonedMat = rm.clone();
            builtInMatClones.set(rm, clonedMat);
          }
          return clonedMat;
        });
      } else if (mesh.material) {
        let clonedMat = builtInMatClones.get(mesh.material);
        if (!clonedMat) {
          clonedMat = mesh.material.clone();
          builtInMatClones.set(mesh.material, clonedMat);
        }
        mesh.material = clonedMat;
      }
    }
    keptMeshNames.push(mesh.name);

    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const rawMat of mats) {
      const m = rawMat as THREE.MeshStandardMaterial;
      if (!m || !m.isMeshStandardMaterial) continue;
      if (m.map) {
        m.map.colorSpace = THREE.SRGBColorSpace;
        m.map.needsUpdate = true;
      }
      if (isBuiltInMesh) {
        m.roughness = 0.65;
        m.metalness = 0.25;
        m.envMapIntensity = 0.55;
        m.color.setHex(0xffffff);
      } else {
        m.roughness = 0.85;
        m.metalness = 0.04;
        m.envMapIntensity = 0.35;
        m.color.setHex(0xf0e4ce);
      }
      m.needsUpdate = true;
    }

    if (!isBuiltInMesh) {
      mesh.updateMatrixWorld(true);
      const mb = new THREE.Box3().setFromObject(mesh);
      if (!mb.isEmpty()) {
        if (!hasMeshBounds) {
          soldierBox.copy(mb);
          hasMeshBounds = true;
        } else {
          soldierBox.union(mb);
        }
      }
    }
  });

  const pelvis = findObjectByPrefix(helmetArmature, 'DEF-pelvis');
  const footL = findObjectByPrefix(helmetArmature, 'DEF-footL');
  const footR = findObjectByPrefix(helmetArmature, 'DEF-footR');
  let centerX = 0;
  let centerZ = 0;
  let minY = 0;
  if (hasMeshBounds) {
    const boxCenter = soldierBox.getCenter(new THREE.Vector3());
    centerX = boxCenter.x;
    centerZ = boxCenter.z;
    minY = soldierBox.min.y;
  }
  if (pelvis) {
    const pw = pelvis.getWorldPosition(new THREE.Vector3());
    centerX = pw.x;
    centerZ = pw.z;
  } else if (footL && footR) {
    const fl = footL.getWorldPosition(new THREE.Vector3());
    const fr = footR.getWorldPosition(new THREE.Vector3());
    centerX = (fl.x + fr.x) * 0.5;
    centerZ = (fl.z + fr.z) * 0.5;
  }

  const wrapper = new THREE.Group();
  wrapper.name = 'lowPolySoldierWrapper';
  wrapper.userData.ignoreRaycast = true;

  const modelRoot = new THREE.Group();
  modelRoot.name = 'soldierModel';
  // Raw GLB faces +Z, rotate 180 deg to face -Z forward matching game camera
  modelRoot.rotation.y = Math.PI;

  rawScene.position.set(-centerX, -minY, -centerZ);
  modelRoot.add(rawScene);
  wrapper.add(modelRoot);
  wrapper.updateMatrixWorld(true);

  const rawSoldierHeightM =
    hasMeshBounds && !soldierBox.isEmpty() && soldierBox.max.y - soldierBox.min.y > 0.2
      ? soldierBox.max.y - soldierBox.min.y
      : INFANTRY_REFERENCE_HEIGHT_M;

  // Apply uniform height normalization to exact 1.85m reference sheet height (no bone shear!)
  const uniformHeightScale = INFANTRY_REFERENCE_HEIGHT_M / rawSoldierHeightM;
  wrapper.scale.setScalar(uniformHeightScale);
  wrapper.updateMatrixWorld(true);

  // Inflate non-weapon SkinnedMesh body parts smoothly along welded normals (hands/feet/weapons untouched)
  applyInfantryBulkToSkinnedMeshes(rawScene, new Set(builtInWeaponNodeNames));

  // Re-seat boots strictly flush at World Y = 0.000m after scaling/bulk adjustment
  const finalBox = new THREE.Box3().setFromObject(wrapper);
  if (hasMeshBounds && !finalBox.isEmpty() && Number.isFinite(finalBox.min.y)) {
    rawScene.position.y -= finalBox.min.y / uniformHeightScale;
    wrapper.updateMatrixWorld(true);
  }

  return {
    wrapper,
    modelRoot,
    keptMeshNames,
    builtInWeaponNodeNames,
    removedNames,
    soldierHeightM: INFANTRY_REFERENCE_HEIGHT_M,
  };
}

let cachedTemplate: LowPolySoldierTemplate | null = null;
let loadPromise: Promise<LowPolySoldierTemplate | null> | null = null;
const readyListeners = new Set<(tpl: LowPolySoldierTemplate) => void>();

export function getCachedLowPolySoldierTemplate(): LowPolySoldierTemplate | null {
  return cachedTemplate;
}

export function subscribeLowPolySoldierReady(
  cb: (tpl: LowPolySoldierTemplate) => void
): () => void {
  if (cachedTemplate) {
    cb(cachedTemplate);
    return () => undefined;
  }
  readyListeners.add(cb);
  return () => {
    readyListeners.delete(cb);
  };
}

/**
 * Loads ONLY `low_poly_soldiers_rigged_free.glb` (via smart IndexedDB/local/network cache),
 * isolates Soldier 1 with its built-in weapon, removes Soldier 2, and preserves
 * `gltf.animations` verbatim for direct `THREE.AnimationMixer` playback.
 */
export function preloadLowPolySoldierAssets(): Promise<LowPolySoldierTemplate | null> {
  if (cachedTemplate) return Promise.resolve(cachedTemplate);
  if (loadPromise) return loadPromise;

  loadPromise = (async (): Promise<LowPolySoldierTemplate | null> => {
    try {
      const glbBuf = await fetchAssetBufferSmart(
        LOW_POLY_SOLDIER_LOCAL_PATH,
        'https://cdn.jsdelivr.net/gh/ahmedAlidine/game-assets@main/low_poly_soldiers_rigged_free.glb',
        {
          fallbackUrls: [LOW_POLY_SOLDIER_GLB_URL],
          kind: 'glb',
          mimeType: 'model/gltf-binary',
          timeoutMs: 45000,
        }
      );

      if (!glbBuf) {
        loadPromise = null;
        return null;
      }

      const gltfLoader = new GLTFLoader();
      registerSafeGlbTexturePlugin(gltfLoader);
      const gltf = await new Promise<{
        scene: THREE.Group;
        animations: THREE.AnimationClip[];
      }>((resolve, reject) => {
        gltfLoader.parse(glbBuf, '', resolve, reject);
      });

      const isolated = isolateHelmetedSoldier(gltf.scene);
      const animations = Array.isArray(gltf.animations) ? gltf.animations : [];

      if (animations.length === 0) {
        console.warn(
          '[LowPolySoldier] low_poly_soldiers_rigged_free.glb contains 0 embedded animations (gltf.animations is empty). Soldier 1 is rendered in its original pose with no bone overrides.'
        );
      }

      const template: LowPolySoldierTemplate = {
        scene: isolated.wrapper,
        animations,
        builtInWeaponNodeNames: isolated.builtInWeaponNodeNames,
        soldierHeightM: isolated.soldierHeightM,
        keptMeshNames: isolated.keptMeshNames,
        removedNames: isolated.removedNames,
      };

      cachedTemplate = template;
      for (const listener of readyListeners) {
        try {
          listener(template);
        } catch {
          // Ignore individual listener errors
        }
      }
      readyListeners.clear();
      return template;
    } catch (err) {
      console.warn('[LowPolySoldier] Failed to load rigged soldier GLB:', err);
      loadPromise = null;
      return null;
    }
  })();

  return loadPromise;
}

export function applyUniformColorToClonedSoldier(
  clonedRoot: THREE.Object3D,
  colorId: UniformColorId
): void {
  const id = normalizeUniformColorId(colorId);
  const preset = UNIFORM_COLORS.find((u) => u.id === id) ?? UNIFORM_COLORS[0];
  const nonDesertTintHex = new THREE.Color(preset.suitHex)
    .lerp(new THREE.Color(0xffffff), 0.35)
    .getHex();
  const desertLib = getDesertSoldierPbrLibrary();
  const instanceMatCache = new Map<THREE.Material, THREE.Material>();

  clonedRoot.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    if (mesh.userData?.isBuiltInSoldierWeapon || isFirstSoldierBuiltInWeaponNodeName(mesh.name)) {
      return;
    }

    const ensureOwnedMat = (rawMat: THREE.Material): THREE.Material => {
      if (!rawMat || !(rawMat as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
        return rawMat;
      }
      if (rawMat.userData?.__soldierClonedMat) {
        return rawMat;
      }
      let owned = instanceMatCache.get(rawMat);
      if (!owned) {
        owned = rawMat.clone();
        owned.userData = {
          ...(rawMat.userData ?? {}),
          __soldierClonedMat: true,
          __origGlbMap: (rawMat as THREE.MeshStandardMaterial).map ?? null,
        };
        instanceMatCache.set(rawMat, owned);
      }
      return owned;
    };

    if (Array.isArray(mesh.material)) {
      mesh.material = mesh.material.map((rm) => ensureOwnedMat(rm));
    } else if (mesh.material) {
      mesh.material = ensureOwnedMat(mesh.material);
    }

    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const rawMat of mats) {
      const m = rawMat as THREE.MeshStandardMaterial;
      if (!m || !m.isMeshStandardMaterial) continue;
      const origMap: THREE.Texture | null = m.userData?.__origGlbMap ?? m.map ?? null;
      const hasOrigMap = Boolean(origMap);

      if (id === 'desert') {
        applyDesertPbrToStandardMaterial(
          m,
          mesh.name,
          hasOrigMap,
          origMap,
          () => {
            if (m.userData?.__activeUniformId === 'desert') {
              applyDesertPbrToStandardMaterial(m, mesh.name, hasOrigMap, origMap);
            }
          }
        );
        m.userData.__activeUniformId = 'desert';
      } else {
        m.userData.__activeUniformId = id;
        const role = classifyLowPolySoldierPart(mesh.name, m.name);
        m.map = origMap;
        if (role === 'skin' || role === 'preserve') {
          m.color.setHex(0xffffff);
          m.normalMap = null;
          m.roughnessMap = null;
          m.roughness = role === 'skin' ? 0.78 : 0.42;
          m.metalness = role === 'skin' ? 0.02 : 0.25;
        } else {
          m.color.setHex(nonDesertTintHex);
          m.roughness = role === 'boots' ? 0.72 : 0.85;
          m.metalness = role === 'boots' ? 0.12 : 0.04;
          if (desertLib) {
            const pbrSet = desertLib[role];
            m.normalMap = pbrSet.normalMap;
            m.roughnessMap = pbrSet.roughnessMap;
            m.normalScale.set(0.75, 0.75);
          }
        }
        m.needsUpdate = true;
      }
    }
  });
}

export function getLoadedSoldierAnimationNames(): string[] {
  if (!cachedTemplate) return [];
  return cachedTemplate.animations.map((c) => c.name);
}
