export interface SpatialBox2D {
  cx: number;
  cz: number;
  halfW: number;
  halfD: number;
  rotY: number;
  minY?: number;
  topY?: number;
}

export interface SpatialCircle2D {
  cx: number;
  cz: number;
  radius: number;
}

export interface SpatialSegment2D {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  thickness: number;
}

export interface SpatialSolidBox3D<TQuat = unknown, TVec = unknown> {
  center: TVec & { x: number; y: number; z: number };
  invQuat: TQuat;
  halfExtents: TVec & { x: number; y: number; z: number };
  radiusSq: number;
  isMetal: boolean;
}

export interface WalkableSurfaceRecord {
  kind: 'roof' | 'stair' | 'bridge' | 'floor';
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  // For flat floors/roofs: yStart = yEnd = topY; for ramps/stairs/bridges: slope along axis
  yStart: number;
  yEnd: number;
  rampAxis?: 'x' | 'z';
  // Optional rotated local box (Three.js rotation.y convention matching cityGridToLocal)
  cx?: number;
  cz?: number;
  halfW?: number;
  halfD?: number;
  rotY?: number;
}

export const SPATIAL_QUERY_RADIUS_M = 60;
export const BUILDING_COLLISION_RADIUS_M = 35;
export const PLAYER_STEP_OFFSET_M = 0.34;
const CELL_SIZE = 25;
const GRID_BIAS = 4096;

function packCellKey(cx: number, cz: number): number {
  return (cx + GRID_BIAS) * 8192 + (cz + GRID_BIAS);
}

class BucketIndex<T> {
  private readonly items: T[] = [];
  private readonly minX: number[] = [];
  private readonly maxX: number[] = [];
  private readonly minZ: number[] = [];
  private readonly maxZ: number[] = [];
  private readonly buckets = new Map<number, number[]>();
  private stamps = new Int32Array(0);
  private currentStamp = 0;
  private readonly scratchOut: T[] = [];

  add(item: T, aabbMinX: number, aabbMaxX: number, aabbMinZ: number, aabbMaxZ: number): void {
    const idx = this.items.length;
    this.items.push(item);
    this.minX.push(aabbMinX);
    this.maxX.push(aabbMaxX);
    this.minZ.push(aabbMinZ);
    this.maxZ.push(aabbMaxZ);

    const cMinX = Math.floor(aabbMinX / CELL_SIZE);
    const cMaxX = Math.floor(aabbMaxX / CELL_SIZE);
    const cMinZ = Math.floor(aabbMinZ / CELL_SIZE);
    const cMaxZ = Math.floor(aabbMaxZ / CELL_SIZE);

    for (let cx = cMinX; cx <= cMaxX; cx++) {
      for (let cz = cMinZ; cz <= cMaxZ; cz++) {
        const key = packCellKey(cx, cz);
        let list = this.buckets.get(key);
        if (!list) {
          list = [];
          this.buckets.set(key, list);
        }
        list.push(idx);
      }
    }
  }

  private ensureStamps(): void {
    if (this.stamps.length < this.items.length) {
      this.stamps = new Int32Array(this.items.length);
      this.currentStamp = 0;
    }
  }

  query(x: number, z: number, radiusMeters = SPATIAL_QUERY_RADIUS_M, out?: T[]): T[] {
    const dest = out ?? this.scratchOut;
    dest.length = 0;
    if (this.items.length === 0) return dest;

    this.ensureStamps();
    this.currentStamp++;
    if (this.currentStamp >= 0x7ffffff0) {
      this.stamps.fill(0);
      this.currentStamp = 1;
    }
    const stamp = this.currentStamp;

    const qMinX = x - radiusMeters;
    const qMaxX = x + radiusMeters;
    const qMinZ = z - radiusMeters;
    const qMaxZ = z + radiusMeters;

    const cMinX = Math.floor(qMinX / CELL_SIZE);
    const cMaxX = Math.floor(qMaxX / CELL_SIZE);
    const cMinZ = Math.floor(qMinZ / CELL_SIZE);
    const cMaxZ = Math.floor(qMaxZ / CELL_SIZE);

    for (let cx = cMinX; cx <= cMaxX; cx++) {
      for (let cz = cMinZ; cz <= cMaxZ; cz++) {
        const list = this.buckets.get(packCellKey(cx, cz));
        if (!list) continue;
        for (let k = 0; k < list.length; k++) {
          const idx = list[k];
          if (this.stamps[idx] === stamp) continue;
          this.stamps[idx] = stamp;

          // Strict AABB check within 60m query box
          if (
            this.maxX[idx] < qMinX ||
            this.minX[idx] > qMaxX ||
            this.maxZ[idx] < qMinZ ||
            this.minZ[idx] > qMaxZ
          ) {
            continue;
          }
          dest.push(this.items[idx]);
        }
      }
    }
    return dest;
  }

  clear(): void {
    this.items.length = 0;
    this.minX.length = 0;
    this.maxX.length = 0;
    this.minZ.length = 0;
    this.maxZ.length = 0;
    this.buckets.clear();
    this.currentStamp = 0;
  }

  get size(): number {
    return this.items.length;
  }
}

export class WorldSpatialGrid<
  TBox extends SpatialBox2D = SpatialBox2D,
  TCircle extends SpatialCircle2D = SpatialCircle2D,
  TSeg extends SpatialSegment2D = SpatialSegment2D,
  TSolid extends SpatialSolidBox3D = SpatialSolidBox3D,
> {
  private readonly boxes = new BucketIndex<TBox>();
  private readonly circles = new BucketIndex<TCircle>();
  private readonly segments = new BucketIndex<TSeg>();
  private readonly bulletBoxes = new BucketIndex<TSolid>();
  private readonly cameraBoxes = new BucketIndex<TSolid>();
  private readonly walkables = new BucketIndex<WalkableSurfaceRecord>();

  insertBox2D(box: TBox): void {
    const reach = Math.hypot(box.halfW, box.halfD) + 0.5;
    this.boxes.add(box, box.cx - reach, box.cx + reach, box.cz - reach, box.cz + reach);
  }

  insertCircle2D(circle: TCircle): void {
    const r = circle.radius + 0.25;
    this.circles.add(circle, circle.cx - r, circle.cx + r, circle.cz - r, circle.cz + r);
  }

  insertSegment(seg: TSeg): void {
    const pad = seg.thickness * 0.5 + 0.5;
    this.segments.add(
      seg,
      Math.min(seg.ax, seg.bx) - pad,
      Math.max(seg.ax, seg.bx) + pad,
      Math.min(seg.az, seg.bz) - pad,
      Math.max(seg.az, seg.bz) + pad
    );
  }

  insertBulletBox(box: TSolid): void {
    const r = Math.sqrt(Math.max(0.25, box.radiusSq)) + 0.5;
    this.bulletBoxes.add(
      box,
      box.center.x - r,
      box.center.x + r,
      box.center.z - r,
      box.center.z + r
    );
  }

  insertCameraBox(box: TSolid): void {
    const r = Math.sqrt(Math.max(0.25, box.radiusSq)) + 0.5;
    this.cameraBoxes.add(
      box,
      box.center.x - r,
      box.center.x + r,
      box.center.z - r,
      box.center.z + r
    );
  }

  insertWalkable(surface: WalkableSurfaceRecord): void {
    if (
      surface.rotY !== undefined &&
      surface.rotY !== 0 &&
      surface.cx !== undefined &&
      surface.cz !== undefined &&
      surface.halfW !== undefined &&
      surface.halfD !== undefined
    ) {
      const c = Math.abs(Math.cos(surface.rotY));
      const s = Math.abs(Math.sin(surface.rotY));
      const extX = c * surface.halfW + s * surface.halfD;
      const extZ = s * surface.halfW + c * surface.halfD;
      this.walkables.add(
        surface,
        surface.cx - extX - 0.5,
        surface.cx + extX + 0.5,
        surface.cz - extZ - 0.5,
        surface.cz + extZ + 0.5
      );
      return;
    }
    this.walkables.add(
      surface,
      surface.minX - 0.5,
      surface.maxX + 0.5,
      surface.minZ - 0.5,
      surface.maxZ + 0.5
    );
  }

  insertAll(params: {
    boxes?: ReadonlyArray<TBox>;
    circles?: ReadonlyArray<TCircle>;
    segments?: ReadonlyArray<TSeg>;
    bulletBoxes?: ReadonlyArray<TSolid>;
    cameraBoxes?: ReadonlyArray<TSolid>;
    walkables?: ReadonlyArray<WalkableSurfaceRecord>;
  }): void {
    if (params.boxes) {
      for (let i = 0; i < params.boxes.length; i++) this.insertBox2D(params.boxes[i]);
    }
    if (params.circles) {
      for (let i = 0; i < params.circles.length; i++) this.insertCircle2D(params.circles[i]);
    }
    if (params.segments) {
      for (let i = 0; i < params.segments.length; i++) this.insertSegment(params.segments[i]);
    }
    if (params.bulletBoxes) {
      for (let i = 0; i < params.bulletBoxes.length; i++) {
        this.insertBulletBox(params.bulletBoxes[i]);
      }
    }
    if (params.cameraBoxes) {
      for (let i = 0; i < params.cameraBoxes.length; i++) {
        this.insertCameraBox(params.cameraBoxes[i]);
      }
    }
    if (params.walkables) {
      for (let i = 0; i < params.walkables.length; i++) this.insertWalkable(params.walkables[i]);
    }
  }

  queryBoxes2D(x: number, z: number, radius = SPATIAL_QUERY_RADIUS_M, out?: TBox[]): TBox[] {
    return this.boxes.query(x, z, radius, out);
  }

  queryCircles2D(
    x: number,
    z: number,
    radius = SPATIAL_QUERY_RADIUS_M,
    out?: TCircle[]
  ): TCircle[] {
    return this.circles.query(x, z, radius, out);
  }

  querySegments(x: number, z: number, radius = SPATIAL_QUERY_RADIUS_M, out?: TSeg[]): TSeg[] {
    return this.segments.query(x, z, radius, out);
  }

  queryBulletBoxes(
    x: number,
    z: number,
    radius = SPATIAL_QUERY_RADIUS_M,
    out?: TSolid[]
  ): TSolid[] {
    return this.bulletBoxes.query(x, z, radius, out);
  }

  queryCameraBoxes(
    x: number,
    z: number,
    radius = SPATIAL_QUERY_RADIUS_M,
    out?: TSolid[]
  ): TSolid[] {
    return this.cameraBoxes.query(x, z, radius, out);
  }

  queryWalkables(
    x: number,
    z: number,
    radius = SPATIAL_QUERY_RADIUS_M,
    out?: WalkableSurfaceRecord[]
  ): WalkableSurfaceRecord[] {
    return this.walkables.query(x, z, radius, out);
  }

  sampleWalkableSurface(
    x: number,
    z: number,
    footY: number,
    stepOffset = PLAYER_STEP_OFFSET_M,
    queryRadius = BUILDING_COLLISION_RADIUS_M
  ): { y: number; onStairs: boolean; surfaceKind: WalkableSurfaceRecord['kind'] | null } {
    const candidates = this.walkables.query(x, z, queryRadius);
    const rayTopY = footY + Math.max(0.3, stepOffset);
    let bestY = -Infinity;
    let onStairs = false;
    let surfaceKind: WalkableSurfaceRecord['kind'] | null = null;

    for (let i = 0; i < candidates.length; i++) {
      const s = candidates[i];
      let surfY = s.yEnd;
      if (
        s.rotY !== undefined &&
        s.rotY !== 0 &&
        s.cx !== undefined &&
        s.cz !== undefined &&
        s.halfW !== undefined &&
        s.halfD !== undefined
      ) {
        const dx = x - s.cx;
        const dz = z - s.cz;
        const cosR = Math.cos(s.rotY);
        const sinR = Math.sin(s.rotY);
        const lx = dx * cosR - dz * sinR;
        const lz = dx * sinR + dz * cosR;
        if (lx < -s.halfW || lx > s.halfW || lz < -s.halfD || lz > s.halfD) continue;
        if (s.rampAxis === 'x' && s.halfW > 0) {
          const t = (lx + s.halfW) / (s.halfW * 2);
          surfY = s.yStart + (s.yEnd - s.yStart) * Math.max(0, Math.min(1, t));
        } else if (s.rampAxis === 'z' && s.halfD > 0) {
          const t = (lz + s.halfD) / (s.halfD * 2);
          surfY = s.yStart + (s.yEnd - s.yStart) * Math.max(0, Math.min(1, t));
        }
      } else {
        if (x < s.minX || x > s.maxX || z < s.minZ || z > s.maxZ) continue;
        if (s.rampAxis === 'x' && s.maxX > s.minX) {
          const t = (x - s.minX) / (s.maxX - s.minX);
          surfY = s.yStart + (s.yEnd - s.yStart) * Math.max(0, Math.min(1, t));
        } else if (s.rampAxis === 'z' && s.maxZ > s.minZ) {
          const t = (z - s.minZ) / (s.maxZ - s.minZ);
          surfY = s.yStart + (s.yEnd - s.yStart) * Math.max(0, Math.min(1, t));
        }
      }
      // Downward ray starting at footY + stepOffset hits the highest solid surface at or below rayTopY
      if (surfY <= rayTopY && surfY > bestY) {
        bestY = surfY;
        onStairs = s.kind === 'stair';
        surfaceKind = s.kind;
      }
    }
    return { y: bestY, onStairs, surfaceKind };
  }

  clear(): void {
    this.boxes.clear();
    this.circles.clear();
    this.segments.clear();
    this.bulletBoxes.clear();
    this.cameraBoxes.clear();
    this.walkables.clear();
  }
}
