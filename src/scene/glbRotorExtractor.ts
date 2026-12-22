import * as THREE from 'three';

export type AirframeRotorKind =
  | 'shahed'
  | 'mq9'
  | 'blackhawk'
  | 'osprey'
  | 'quadcopter';

export interface ExtractedAirframeRotors {
  /** Longitudinal rear pusher propellers (Shahed-136, MQ-9 Reaper) -> rotate .rotation.z */
  pusherProps: THREE.Object3D[];
  /** Main overhead helicopter rotors (Black Hawk) or proprotors (Osprey) -> rotate .rotation.y */
  mainRotors: THREE.Object3D[];
  /** Tail vertical-disc helicopter rotors (Black Hawk) -> rotate .rotation.x */
  tailRotors: THREE.Object3D[];
  /** Quadcopter rotors (2 CW, 2 CCW) -> rotate .rotation.y */
  quadRotors: THREE.Object3D[];
  /** Tiltable wingtip engine nacelles (Osprey) -> rotate .rotation.x */
  nacelles: THREE.Object3D[];
}

export const ROTOR_NODE_PREFIX = {
  pusher: '__glb_rotor_pusher_',
  main: '__glb_rotor_main_',
  tail: '__glb_rotor_tail_',
  quad: 'drone_rotor_pivot_',
  nacelle: '__glb_nacelle_',
} as const;

/**
 * Logs every embedded node name in a loaded GLB model using model.traverse()
 * so exact original rotor/propeller hierarchy names can be inspected directly.
 */
export function logGlbNodeHierarchy(_modelLabel: string, _root: THREE.Object3D): void {
  // Disabled in production to avoid heavy synchronous console spam on mobile startup.
}

/**
 * Builds a pure indexed sub-geometry containing ONLY the subset of original triangles
 * specified by `triStartIndices`. Zero new vertices or synthetic shapes are created;
 * all original vertex attributes (position, normal, uv, color) are preserved verbatim.
 */
function buildSubGeometryFromOriginalTriangles(
  src: THREE.BufferGeometry,
  triVertexIndices: number[]
): THREE.BufferGeometry | null {
  if (triVertexIndices.length < 3) return null;
  const out = new THREE.BufferGeometry();
  const remap = new Map<number, number>();
  const newIndices: number[] = new Array(triVertexIndices.length);
  const oldIndices: number[] = [];

  for (let i = 0; i < triVertexIndices.length; i++) {
    const oldVi = triVertexIndices[i];
    let nextVi = remap.get(oldVi);
    if (nextVi === undefined) {
      nextVi = oldIndices.length;
      remap.set(oldVi, nextVi);
      oldIndices.push(oldVi);
    }
    newIndices[i] = nextVi;
  }

  for (const attrName of Object.keys(src.attributes)) {
    const srcAttr = src.attributes[attrName] as THREE.BufferAttribute;
    const itemSize = srcAttr.itemSize;
    const ArrCtor = srcAttr.array.constructor as new (len: number) =>
      | Float32Array
      | Uint16Array
      | Uint32Array
      | Int16Array
      | Int8Array
      | Uint8Array;
    const nextArr = new ArrCtor(oldIndices.length * itemSize);
    for (let i = 0; i < oldIndices.length; i++) {
      const oi = oldIndices[i] * itemSize;
      const ni = i * itemSize;
      for (let k = 0; k < itemSize; k++) {
        nextArr[ni + k] = (srcAttr.array as ArrayLike<number>)[oi + k];
      }
    }
    out.setAttribute(attrName, new THREE.BufferAttribute(nextArr, itemSize, srcAttr.normalized));
  }

  out.setIndex(newIndices);
  out.computeBoundingBox();
  out.computeBoundingSphere();
  return out;
}

/**
 * Splits a single original GLB mesh's geometry into `keep` (body) and `extracted` (rotor)
 * triangle sets strictly using the existing triangles inside the GLB buffer.
 */
function partitionMeshTriangles(
  mesh: THREE.Mesh,
  shouldExtractTriangle: (ax: number, ay: number, az: number, bx: number, by: number, bz: number, cx: number, cy: number, cz: number, triIdx: number) => boolean
): { keptGeo: THREE.BufferGeometry | null; extractedGeo: THREE.BufferGeometry | null } {
  const geo = mesh.geometry;
  const pos = geo.getAttribute('position') as THREE.BufferAttribute | undefined;
  if (!pos) return { keptGeo: null, extractedGeo: null };

  const index = geo.getIndex();
  const triCount = index ? Math.floor(index.count / 3) : Math.floor(pos.count / 3);
  const keptTris: number[] = [];
  const extractedTris: number[] = [];

  for (let t = 0; t < triCount; t++) {
    const i0 = index ? index.getX(t * 3) : t * 3;
    const i1 = index ? index.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = index ? index.getX(t * 3 + 2) : t * 3 + 2;
    const ax = pos.getX(i0), ay = pos.getY(i0), az = pos.getZ(i0);
    const bx = pos.getX(i1), by = pos.getY(i1), bz = pos.getZ(i1);
    const cx = pos.getX(i2), cy = pos.getY(i2), cz = pos.getZ(i2);
    if (shouldExtractTriangle(ax, ay, az, bx, by, bz, cx, cy, cz, t)) {
      extractedTris.push(i0, i1, i2);
    } else {
      keptTris.push(i0, i1, i2);
    }
  }

  if (extractedTris.length === 0) {
    return { keptGeo: null, extractedGeo: null };
  }
  return {
    keptGeo: keptTris.length > 0 ? buildSubGeometryFromOriginalTriangles(geo, keptTris) : null,
    extractedGeo: buildSubGeometryFromOriginalTriangles(geo, extractedTris),
  };
}

/**
 * Connected-component island labeling for an original GLB BufferGeometry
 * (welds spatially close vertices so UV seams never split a single blade or nacelle).
 */
interface TriangleIsland {
  id: number;
  tris: number[];
  min: THREE.Vector3;
  max: THREE.Vector3;
}

function findConnectedTriangleIslands(geo: THREE.BufferGeometry, weldQuant: number): TriangleIsland[] {
  const pos = geo.getAttribute('position') as THREE.BufferAttribute | undefined;
  if (!pos) return [];
  const index = geo.getIndex();
  const n = pos.count;
  const parent = new Int32Array(n);
  for (let i = 0; i < n; i++) parent[i] = i;

  const find = (x: number): number => {
    let r = x;
    while (parent[r] !== r) r = parent[r];
    let cur = x;
    while (parent[cur] !== r) {
      const next = parent[cur];
      parent[cur] = r;
      cur = next;
    }
    return r;
  };
  const union = (a: number, b: number) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[ra] = rb;
  };

  const weldMap = new Map<string, number>();
  for (let i = 0; i < n; i++) {
    const k = `${Math.round(pos.getX(i) * weldQuant)},${Math.round(pos.getY(i) * weldQuant)},${Math.round(pos.getZ(i) * weldQuant)}`;
    const prev = weldMap.get(k);
    if (prev !== undefined) union(i, prev);
    else weldMap.set(k, i);
  }

  const triCount = index ? Math.floor(index.count / 3) : Math.floor(pos.count / 3);
  for (let t = 0; t < triCount; t++) {
    const i0 = index ? index.getX(t * 3) : t * 3;
    const i1 = index ? index.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = index ? index.getX(t * 3 + 2) : t * 3 + 2;
    union(i0, i1);
    union(i1, i2);
  }

  const byRoot = new Map<number, TriangleIsland>();
  for (let t = 0; t < triCount; t++) {
    const i0 = index ? index.getX(t * 3) : t * 3;
    const i1 = index ? index.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = index ? index.getX(t * 3 + 2) : t * 3 + 2;
    const root = find(i0);
    let isl = byRoot.get(root);
    if (!isl) {
      isl = {
        id: root,
        tris: [],
        min: new THREE.Vector3(Infinity, Infinity, Infinity),
        max: new THREE.Vector3(-Infinity, -Infinity, -Infinity),
      };
      byRoot.set(root, isl);
    }
    isl.tris.push(t);
    for (const vi of [i0, i1, i2]) {
      const x = pos.getX(vi);
      const y = pos.getY(vi);
      const z = pos.getZ(vi);
      if (x < isl.min.x) isl.min.x = x;
      if (y < isl.min.y) isl.min.y = y;
      if (z < isl.min.z) isl.min.z = z;
      if (x > isl.max.x) isl.max.x = x;
      if (y > isl.max.y) isl.max.y = y;
      if (z > isl.max.z) isl.max.z = z;
    }
  }
  return Array.from(byRoot.values());
}

/**
 * Wraps an extracted original GLB geometry into a pivot positioned in normalized game space
 * (where +Y is UP, -Z is nose forward, +Z is tail rear, ±X is wingtip left/right)
 * so rotating `.rotation.z` / `.rotation.y` / `.rotation.x` ALWAYS spins around the exact natural axis!
 */
function attachPivotInNormalizedSpace(
  normalizedRoot: THREE.Group,
  pivotName: string,
  extractedParts: Array<{ geo: THREE.BufferGeometry; mat: THREE.Material | THREE.Material[]; worldMat: THREE.Matrix4 }>,
  pivotWorldPos: THREE.Vector3,
  parentGroup?: THREE.Group
): THREE.Group {
  normalizedRoot.updateMatrixWorld(true);
  const targetParent = parentGroup ?? normalizedRoot;
  const targetParentInv = new THREE.Matrix4().copy(targetParent.matrixWorld).invert();
  const pivotLocal = pivotWorldPos.clone().applyMatrix4(targetParentInv);

  const pivot = new THREE.Group();
  pivot.name = pivotName;
  pivot.position.copy(pivotLocal);
  targetParent.add(pivot);
  normalizedRoot.updateMatrixWorld(true);

  const pivotInv = new THREE.Matrix4().copy(pivot.matrixWorld).invert();
  for (const part of extractedParts) {
    const relMat = new THREE.Matrix4().multiplyMatrices(pivotInv, part.worldMat);
    part.geo.applyMatrix4(relMat);
    part.geo.computeBoundingBox();
    part.geo.computeBoundingSphere();
    const mesh = new THREE.Mesh(part.geo, part.mat);
    mesh.name = `orig_mesh_${pivotName}`;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.frustumCulled = true;
    pivot.add(mesh);
  }
  return pivot;
}

/**
 * Prepares the REAL embedded rotor/propeller triangles directly inside each normalized GLB model:
 * - Zero new geometry/meshes created (only partitions existing GLB vertices/triangles!).
 * - Zero blur discs or synthetic placeholder blades.
 * - Attaches exact game-space rotation pivots so every rotor spins cleanly in place!
 */
export function prepareEmbeddedGlbRotors(
  kind: AirframeRotorKind,
  rawSceneRoot: THREE.Object3D,
  normalizedRoot: THREE.Group
): void {
  normalizedRoot.updateMatrixWorld(true);

  // First log every original node name inside the GLB via traverse()
  logGlbNodeHierarchy(kind, rawSceneRoot);

  // ---------------------------------------------------------------------------
  // 1) SHAHED-136: Single merged mesh `model_model_0`
  //    Original rear pusher propeller sits cleanly past the shaft neck y >= 0.892
  //    in raw GLB local space (x=[-0.26..+0.24], y=[0.892..0.96], z=[0.085..0.31]).
  // ---------------------------------------------------------------------------
  if (kind === 'shahed') {
    const extractedParts: Array<{
      geo: THREE.BufferGeometry;
      mat: THREE.Material | THREE.Material[];
      worldMat: THREE.Matrix4;
    }> = [];
    const hubCenterRaw = new THREE.Vector3(-0.005, 0.92, 0.197);
    let hubWorld: THREE.Vector3 | null = null;

    rawSceneRoot.traverse((obj) => {
      if (!(obj as THREE.Mesh).isMesh) return;
      const mesh = obj as THREE.Mesh;
      const { keptGeo, extractedGeo } = partitionMeshTriangles(
        mesh,
        (ax, ay, az, bx, by, bz, cx, cy, cz) => {
          const cyAvg = (ay + by + cy) / 3;
          const cxAvg = (ax + bx + cx) / 3;
          const czAvg = (az + bz + cz) / 3;
          return cyAvg >= 0.892 && Math.abs(cxAvg) <= 0.32 && czAvg >= 0.06 && czAvg <= 0.34;
        }
      );
      if (extractedGeo && keptGeo) {
        mesh.geometry.dispose();
        mesh.geometry = keptGeo;
        hubWorld = hubCenterRaw.clone().applyMatrix4(mesh.matrixWorld);
        extractedParts.push({
          geo: extractedGeo,
          mat: mesh.material,
          worldMat: mesh.matrixWorld.clone(),
        });
      }
    });

    if (extractedParts.length > 0 && hubWorld) {
      attachPivotInNormalizedSpace(
        normalizedRoot,
        `${ROTOR_NODE_PREFIX.pusher}shahed_rear`,
        extractedParts,
        hubWorld
      );
    }
    return;
  }

  // ---------------------------------------------------------------------------
  // 2) MQ-9 / WING LOONG: Original 3-blade rear pusher propeller + spinner
  //    resides in `Object_8` at y >= 3.975 && |x| <= 0.85 around hub (0, 4.08, 0).
  // ---------------------------------------------------------------------------
  if (kind === 'mq9') {
    const extractedParts: Array<{
      geo: THREE.BufferGeometry;
      mat: THREE.Material | THREE.Material[];
      worldMat: THREE.Matrix4;
    }> = [];
    const hubCenterRaw = new THREE.Vector3(0.0, 4.08, 0.0);
    let hubWorld: THREE.Vector3 | null = null;

    rawSceneRoot.traverse((obj) => {
      if (!(obj as THREE.Mesh).isMesh) return;
      const mesh = obj as THREE.Mesh;
      // Note: GLTFLoader names THREE.Mesh after the node name (Object_10/Object_2) while mesh name is Object_8/Object_0;
      // spatial guard uniquely isolates the rear 3-blade pusher propeller & spinner across all meshes.
      const { keptGeo, extractedGeo } = partitionMeshTriangles(
        mesh,
        (ax, ay, az, bx, by, bz, cx, cy, cz) => {
          const cxAvg = (ax + bx + cx) / 3;
          const cyAvg = (ay + by + cy) / 3;
          const czAvg = (az + bz + cz) / 3;
          return (
            cyAvg >= 3.975 &&
            Math.abs(cxAvg) <= 0.86 &&
            czAvg >= -0.55 &&
            czAvg <= 0.96
          );
        }
      );
      if (extractedGeo && keptGeo) {
        mesh.geometry.dispose();
        mesh.geometry = keptGeo;
        if (!hubWorld) {
          hubWorld = hubCenterRaw.clone().applyMatrix4(mesh.matrixWorld);
        }
        extractedParts.push({
          geo: extractedGeo,
          mat: mesh.material,
          worldMat: mesh.matrixWorld.clone(),
        });
      }
    });

    if (extractedParts.length > 0 && hubWorld) {
      attachPivotInNormalizedSpace(
        normalizedRoot,
        `${ROTOR_NODE_PREFIX.pusher}mq9_rear`,
        extractedParts,
        hubWorld
      );
    }
    return;
  }

  // ---------------------------------------------------------------------------
  // 3) UH-60 BLACK HAWK (SH-60B Seahawk GLB):
  //    Main overhead rotor: z >= 398, y <= 595 (excludes rear tail fin y > 685)
  //      centered around raw hub (2.4, -257.0, 412.0) -> spins .rotation.y
  //    Tail rotor: x >= 6, y >= 685, z >= 242, within disc around (35.9, 894.8, 446.0)
  //      -> spins .rotation.x
  // ---------------------------------------------------------------------------
  if (kind === 'blackhawk') {
    const mainParts: Array<{
      geo: THREE.BufferGeometry;
      mat: THREE.Material | THREE.Material[];
      worldMat: THREE.Matrix4;
    }> = [];
    const tailParts: Array<{
      geo: THREE.BufferGeometry;
      mat: THREE.Material | THREE.Material[];
      worldMat: THREE.Matrix4;
    }> = [];

    const mainHubRaw = new THREE.Vector3(2.4, -257.0, 412.0);
    const tailHubRaw = new THREE.Vector3(35.9, 894.8, 446.0);
    let mainHubWorld: THREE.Vector3 | null = null;
    let tailHubWorld: THREE.Vector3 | null = null;

    rawSceneRoot.traverse((obj) => {
      if (!(obj as THREE.Mesh).isMesh) return;
      const mesh = obj as THREE.Mesh;

      // Step A: extract main rotor blade + hub cap triangles from high horizontal disc (excludes tail boom & fin)
      const mainSplit = partitionMeshTriangles(
        mesh,
        (ax, ay, az, bx, by, bz, cx, cy, cz) => {
          const cxAvg = (ax + bx + cx) / 3;
          const cyAvg = (ay + by + cy) / 3;
          const czAvg = (az + bz + cz) / 3;
          // Exclude tail section (y > 600)
          if (cyAvg > 600) return false;
          // Upper mast head cap/swashplate right at hub center or full wide rotor blades
          const distFromHub = Math.hypot(cxAvg - 2.4, cyAvg + 257.0);
          return (
            (czAvg >= 398 && distFromHub > 48) ||
            (czAvg >= 436 && distFromHub <= 68)
          );
        }
      );

      let workGeo = mesh.geometry;
      if (mainSplit.extractedGeo && mainSplit.keptGeo) {
        if (!mainHubWorld) mainHubWorld = mainHubRaw.clone().applyMatrix4(mesh.matrixWorld);
        mainParts.push({
          geo: mainSplit.extractedGeo,
          mat: mesh.material,
          worldMat: mesh.matrixWorld.clone(),
        });
        mesh.geometry.dispose();
        mesh.geometry = mainSplit.keptGeo;
        workGeo = mainSplit.keptGeo;
      }

      // Step B: extract tail rotor 4 blades + hub disc (strictly real disconnected blades on starboard side)
      const pos = workGeo.getAttribute('position') as THREE.BufferAttribute | undefined;
      if (!pos) return;
      const bbox = new THREE.Box3().setFromBufferAttribute(pos);
      if (bbox.max.y < 685 || bbox.max.z < 400) return;

      const tailSplit = partitionMeshTriangles(
        mesh,
        (ax, ay, az, bx, by, bz, cx, cy, cz) => {
          const cxAvg = (ax + bx + cx) / 3;
          const cyAvg = (ay + by + cy) / 3;
          const czAvg = (az + bz + cz) / 3;
          if (cyAvg < 688 || cyAvg > 1105 || czAvg < 242 || czAvg > 650) return false;
          // Starboard tail rotor disc lies on x ∈ [16..42] (hub protrudes to x=6.7)
          const rDisc = Math.hypot(cyAvg - 894.8, czAvg - 446.0);
          return cxAvg >= 30.5 && cxAvg <= 42.0 && rDisc <= 206;
        }
      );
      if (tailSplit.extractedGeo && tailSplit.keptGeo) {
        if (!tailHubWorld) tailHubWorld = tailHubRaw.clone().applyMatrix4(mesh.matrixWorld);
        tailParts.push({
          geo: tailSplit.extractedGeo,
          mat: mesh.material,
          worldMat: mesh.matrixWorld.clone(),
        });
        mesh.geometry.dispose();
        mesh.geometry = tailSplit.keptGeo;
      }
    });

    if (mainParts.length > 0 && mainHubWorld) {
      attachPivotInNormalizedSpace(
        normalizedRoot,
        `${ROTOR_NODE_PREFIX.main}blackhawk_main`,
        mainParts,
        mainHubWorld
      );
    }
    if (tailParts.length > 0 && tailHubWorld) {
      attachPivotInNormalizedSpace(
        normalizedRoot,
        `${ROTOR_NODE_PREFIX.tail}blackhawk_tail`,
        tailParts,
        tailHubWorld
      );
    }
    return;
  }

  // ---------------------------------------------------------------------------
  // 4) V-22 OSPREY: `Object_1` contains EXACT clean disconnected islands for
  //    BOTH wingtip nacelles (620 tris each), BOTH hub spinners (158 tris each),
  //    and ALL 6 proprotor blades (136 tris × 3 per wingtip)!
  // ---------------------------------------------------------------------------
  if (kind === 'osprey') {
    let targetMesh: THREE.Mesh | null = null;
    let widestSpan = 0;
    rawSceneRoot.traverse((obj) => {
      if (!(obj as THREE.Mesh).isMesh) return;
      const m = obj as THREE.Mesh;
      const pos = m.geometry.getAttribute('position') as THREE.BufferAttribute | undefined;
      if (!pos) return;
      m.geometry.computeBoundingBox();
      const bb = m.geometry.boundingBox;
      if (!bb) return;
      const spanX = bb.max.x - bb.min.x;
      if (spanX > widestSpan) {
        widestSpan = spanX;
        targetMesh = m;
      }
    });
    if (!targetMesh) return;
    const mesh = targetMesh as THREE.Mesh;
    const islands = findConnectedTriangleIslands(mesh.geometry, 2);

    const sides: Array<{
      name: string;
      sign: -1 | 1;
      nacelleTris: Set<number>;
      rotorTris: Set<number>;
      hubCenterRaw: THREE.Vector3;
      nacellePivotRaw: THREE.Vector3;
    }> = [
      {
        name: 'left',
        sign: -1,
        nacelleTris: new Set(),
        rotorTris: new Set(),
        hubCenterRaw: new THREE.Vector3(-266.45, 21.5, 264.0),
        nacellePivotRaw: new THREE.Vector3(-266.45, 21.5, 140.0),
      },
      {
        name: 'right',
        sign: 1,
        nacelleTris: new Set(),
        rotorTris: new Set(),
        hubCenterRaw: new THREE.Vector3(266.45, 21.5, 264.0),
        nacellePivotRaw: new THREE.Vector3(266.45, 21.5, 140.0),
      },
    ];

    for (const isl of islands) {
      const cx = (isl.min.x + isl.max.x) * 0.5;
      const sx = isl.max.x - isl.min.x;
      const sy = isl.max.y - isl.min.y;
      const sz = isl.max.z - isl.min.z;

      const side = cx < -120 ? sides[0] : cx > 120 ? sides[1] : null;
      if (!side) continue;

      // Exact hub spinner (158 tris, ~39×39×40 at z >= 242) OR 3 blades (136 tris each, thin in z, z >= 242)
      const isRotorIsland =
        isl.min.z >= 240 && (isl.tris.length >= 100 && sz <= 46);
      // Exact wingtip nacelle housing (620 tris, spans z=71..245)
      const isNacelleIsland =
        isl.min.z >= 68 && isl.max.z <= 248 && isl.tris.length >= 450 && sx <= 64 && sy <= 82;

      if (isRotorIsland) {
        for (const t of isl.tris) side.rotorTris.add(t);
      } else if (isNacelleIsland) {
        for (const t of isl.tris) side.nacelleTris.add(t);
      }
    }

    const allRemoved = new Set<number>();
    for (const s of sides) {
      s.nacelleTris.forEach((t) => allRemoved.add(t));
      s.rotorTris.forEach((t) => allRemoved.add(t));
    }

    if (allRemoved.size === 0) return;

    const index = mesh.geometry.getIndex();
    const pos = mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    const triCount = index ? Math.floor(index.count / 3) : Math.floor(pos.count / 3);
    const bodyIndices: number[] = [];
    const buildIdxList = (triSet: Set<number>) => {
      const out: number[] = [];
      triSet.forEach((t) => {
        out.push(
          index ? index.getX(t * 3) : t * 3,
          index ? index.getX(t * 3 + 1) : t * 3 + 1,
          index ? index.getX(t * 3 + 2) : t * 3 + 2
        );
      });
      return out;
    };
    for (let t = 0; t < triCount; t++) {
      if (!allRemoved.has(t)) {
        bodyIndices.push(
          index ? index.getX(t * 3) : t * 3,
          index ? index.getX(t * 3 + 1) : t * 3 + 1,
          index ? index.getX(t * 3 + 2) : t * 3 + 2
        );
      }
    }

    const srcGeo = mesh.geometry;
    const srcMat = mesh.material;
    const meshWorld = mesh.matrixWorld.clone();

    const bodyGeo = buildSubGeometryFromOriginalTriangles(srcGeo, bodyIndices);
    if (bodyGeo) {
      mesh.geometry = bodyGeo;
    }

    for (const s of sides) {
      if (s.rotorTris.size === 0) continue;
      const nacPivotWorld = s.nacellePivotRaw.clone().applyMatrix4(meshWorld);
      const nacGeo =
        s.nacelleTris.size > 0
          ? buildSubGeometryFromOriginalTriangles(srcGeo, buildIdxList(s.nacelleTris))
          : null;

      // Nacelle tilt pivot on the wingtip (tilts forward with airspeed!)
      const nacPivot = attachPivotInNormalizedSpace(
        normalizedRoot,
        `${ROTOR_NODE_PREFIX.nacelle}osprey_${s.name}`,
        nacGeo ? [{ geo: nacGeo, mat: srcMat, worldMat: meshWorld }] : [],
        nacPivotWorld
      );

      // Proprotor spinning pivot nested INSIDE the nacelle pivot so blades spin & tilt together!
      const rotGeo = buildSubGeometryFromOriginalTriangles(srcGeo, buildIdxList(s.rotorTris));
      if (rotGeo) {
        const hubWorld = s.hubCenterRaw.clone().applyMatrix4(meshWorld);
        attachPivotInNormalizedSpace(
          normalizedRoot,
          `${ROTOR_NODE_PREFIX.main}osprey_${s.name}`,
          [{ geo: rotGeo, mat: srcMat, worldMat: meshWorld }],
          hubWorld,
          nacPivot
        );
      }
    }

    srcGeo.dispose();
    return;
  }

  // ---------------------------------------------------------------------------
  // 5) QUADCOPTER: Already handled via named nodes rotor0_1 .. rotor3_4!
  // ---------------------------------------------------------------------------
}

/**
 * Discovers all original embedded rotor/propeller/nacelle nodes inside a cloned GLB group
 * using `model.traverse()` so they can be rotated smoothly in the update loop.
 */
export function findEmbeddedGlbRotors(root: THREE.Object3D): ExtractedAirframeRotors {
  const result: ExtractedAirframeRotors = {
    pusherProps: [],
    mainRotors: [],
    tailRotors: [],
    quadRotors: [],
    nacelles: [],
  };

  root.traverse((child) => {
    const n = child.name;
    if (!n || n.endsWith('_orig_mesh') || n.startsWith('orig_mesh_')) return;
    if (n.startsWith(ROTOR_NODE_PREFIX.pusher)) {
      result.pusherProps.push(child);
    } else if (n.startsWith(ROTOR_NODE_PREFIX.main)) {
      result.mainRotors.push(child);
    } else if (n.startsWith(ROTOR_NODE_PREFIX.tail)) {
      result.tailRotors.push(child);
    } else if (n.startsWith(ROTOR_NODE_PREFIX.quad)) {
      result.quadRotors.push(child);
    } else if (n.startsWith(ROTOR_NODE_PREFIX.nacelle)) {
      result.nacelles.push(child);
    }
  });

  // Sort for deterministic CW / CCW pairing
  result.mainRotors.sort((a, b) => a.name.localeCompare(b.name));
  result.quadRotors.sort((a, b) => a.name.localeCompare(b.name));
  result.nacelles.sort((a, b) => a.name.localeCompare(b.name));
  return result;
}
