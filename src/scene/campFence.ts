import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  BLACKHAWK_HELIPAD_CENTERS,
  CAMP_GATE_ROAD_Z,
  CAMP_PERIMETER_MAX_X,
  CAMP_PERIMETER_MAX_Z,
  CAMP_PERIMETER_MIN_X,
  CAMP_PERIMETER_MIN_Z,
  CONTROL_STATION_BOUNDS,
  DRONE_LAUNCH_PAD_BOUNDS,
  HANGAR_F16_CENTER_Z_LIST,
  HANGAR_REAPER_CENTER_Z_LIST,
  HUMVEE_YARD_BOUNDS,
  OSPREY_HELIPAD_CENTERS,
  RUNWAY_CENTER_X,
  RUNWAY_CENTER_Z,
} from './terrain';
import { CitySectorTarget } from './destroyedCity';
import { buildGrandCity } from './grandCity';
import { createCentralAirfield } from './modernAirfield';
import { ProceduralTextureSet } from './textures';
import {
  BoxCollider2D,
  CircleCollider2D,
  SolidBox3D,
  buildHescoMainGateAssembly,
  buildWatchtower,
  createCampAssetPalette,
  registerBoxOBB,
} from './campAssets';
import { P40AircraftInstance, createP40Aircraft } from './p40Aircraft';
import { GroundVehicleInstance, createReconJeep } from './reconJeep';
import { HeavyVehicleKind, createHeavyVehicle } from './heavyVehicles';
import { DroneLauncherInstance, createDroneLauncher } from './droneLauncher';
import { Ac130TerminalInstance, createAc130Terminal } from './ac130Gunship';
import { WalkableSurfaceRecord, WorldSpatialGrid } from './spatialGrid';
import { BlackHawkHandle, createBlackHawkHelicopter } from './blackHawkHelicopter';
import {
  ParkedAircraftHandle,
  createParkedWingedDrone,
} from './ospreyTransport';
import { createFlyableHelicopter } from './flyableHelicopter';
import { buildIntegratedCampStructures } from './referenceAirbase';
import { buildRebelCampAndEastCity } from './rebelCamp';

export interface CollisionSegment {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  thickness: number;
}

export interface ParkedTrackSeedSpec {
  cx: number;
  cz: number;
  rotY: number;
  halfTrack: number;
  wheelWidth: number;
  trailLength: number;
}

export interface CampEnvironmentBuild {
  root: THREE.Group;
  colliders: CollisionSegment[];
  boxColliders: BoxCollider2D[];
  circleColliders: CircleCollider2D[];
  bulletBoxes: SolidBox3D[];
  cameraBoxes: SolidBox3D[];
  walkables: WalkableSurfaceRecord[];
  spatialGrid: WorldSpatialGrid<BoxCollider2D, CircleCollider2D, CollisionSegment, SolidBox3D>;
  aircrafts: P40AircraftInstance[];
  ac130Terminal: Ac130TerminalInstance;
  groundVehicles: GroundVehicleInstance[];
  droneLauncher: DroneLauncherInstance;
  parkedTrackSpecs: ParkedTrackSeedSpec[];
  shootableTargets: THREE.Object3D[];
  citySectorTargets: CitySectorTarget[];
  fenceBlockers: THREE.Object3D[];
  update: (
    elapsed: number,
    playerX: number,
    playerZ: number,
    playerSpeed: number,
    nightFactor?: number,
    delta?: number,
    cameraX?: number,
    cameraZ?: number
  ) => { windStrength: number };
  dispose: () => void;
}

function enableObjectShadows(obj: THREE.Object3D) {
  obj.traverse((child) => {
    const m = child as THREE.Mesh;
    if (!m.isMesh) return;
    const mats = Array.isArray(m.material) ? m.material : [m.material];
    const isTransparent = mats.some((item) => !item || item.transparent);
    m.castShadow = false;
    m.receiveShadow = false;
  });
}

function prepareGeometryForMerge(
  srcGeo: THREE.BufferGeometry,
  worldMatrix: THREE.Matrix4
): THREE.BufferGeometry {
  const g = srcGeo.index ? srcGeo.toNonIndexed() : srcGeo.clone();
  g.applyMatrix4(worldMatrix);
  if (!g.getAttribute('normal')) {
    g.computeVertexNormals();
  }
  const posAttr = g.getAttribute('position');
  if (!g.getAttribute('uv') && posAttr) {
    g.setAttribute(
      'uv',
      new THREE.BufferAttribute(new Float32Array(posAttr.count * 2), 2)
    );
  }
  for (const attrName of Object.keys(g.attributes)) {
    if (attrName !== 'position' && attrName !== 'normal' && attrName !== 'uv') {
      g.deleteAttribute(attrName);
    }
  }
  return g;
}

export function buildCampFenceEnvironment(
  textures: ProceduralTextureSet
): CampEnvironmentBuild {
  const root = new THREE.Group();
  const staticCampGroup = new THREE.Group();
  const colliders: CollisionSegment[] = [];
  const boxColliders: BoxCollider2D[] = [];
  const circleColliders: CircleCollider2D[] = [];
  const bulletBoxes: SolidBox3D[] = [];
  const cameraBoxes: SolidBox3D[] = [];
  const walkables: WalkableSurfaceRecord[] = [];
  const fenceBlockers: THREE.Object3D[] = [];

  const geometriesToDispose: THREE.BufferGeometry[] = [];
  const staticTempGeos: THREE.BufferGeometry[] = [];
  const materialsToDispose: THREE.Material[] = [];
  const texturesToDispose: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometriesToDispose.push(g);
    return g;
  };
  const trackStaticGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    staticTempGeos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materialsToDispose.push(m);
    return m;
  };
  const trackTex = <T extends THREE.Texture>(t: T): T => {
    texturesToDispose.push(t);
    return t;
  };

  const palette = createCampAssetPalette(trackStaticGeo, trackMat, trackTex, textures);

  const occupiedRects: Array<{
    minX: number;
    maxX: number;
    minZ: number;
    maxZ: number;
  }> = [];

  const reserveFootprint = (
    cx: number,
    cz: number,
    halfW: number,
    halfD: number,
    margin = 0.8
  ): boolean => {
    const minX = cx - halfW - margin;
    const maxX = cx + halfW + margin;
    const minZ = cz - halfD - margin;
    const maxZ = cz + halfD + margin;
    for (const r of occupiedRects) {
      if (minX < r.maxX && maxX > r.minX && minZ < r.maxZ && maxZ > r.minZ) {
        return false;
      }
    }
    occupiedRects.push({ minX, maxX, minZ, maxZ });
    return true;
  };

  // ---------------------------------------------------------------------------
  // 1. Single 1000m Central Airfield (30m runway + 3m shoulders, 15m parallel
  //    taxiway, 2x15m cross connectors at Z=±460, 4 arched hangars open -X)
  // ---------------------------------------------------------------------------
  const centralAirfield = createCentralAirfield(
    textures.anisotropy,
    boxColliders,
    bulletBoxes
  );
  root.add(centralAirfield.group);
  reserveFootprint(RUNWAY_CENTER_X, RUNWAY_CENTER_Z, 18.0, 500.0, 1.5);

  // ---------------------------------------------------------------------------
  // 1b. Integrated Camp Fortifications (1100m×360m perimeter wall w/ SE chamfer,
  //     East Main Gate, Control Station 60×50, Drone Launch Pad 60×50,
  //     Tank Yard 85×55, Humvee Yard 85×55)
  // ---------------------------------------------------------------------------
  const campStructures = buildIntegratedCampStructures(palette, boxColliders, bulletBoxes);
  staticCampGroup.add(campStructures.group);

  // Main East Gate Archway (toward Curved City Road)
  {
    const gate = buildHescoMainGateAssembly(palette);
    gate.position.set(CAMP_PERIMETER_MAX_X, 0, CAMP_GATE_ROAD_Z);
    gate.rotation.y = Math.PI * 0.5;
    gate.scale.x = 1.45;
    staticCampGroup.add(gate);
    for (const sz of [-10.8, 10.8]) {
      registerBoxOBB(boxColliders, bulletBoxes, CAMP_PERIMETER_MAX_X, 1.25, CAMP_GATE_ROAD_Z + sz, 0.7, 2.5, 0.7, Math.PI * 0.5, true);
    }
  }

  // 4 Corner Watchtowers (W1–W4) around the unified 450m × 320m Regular Army Base
  const watchtowerConfigs: Array<{ x: number; z: number; rotY: number }> = [
    { x: CAMP_PERIMETER_MIN_X, z: CAMP_PERIMETER_MIN_Z, rotY: Math.PI * 0.25 },
    { x: CAMP_PERIMETER_MAX_X, z: CAMP_PERIMETER_MIN_Z, rotY: -Math.PI * 0.25 },
    { x: CAMP_PERIMETER_MAX_X, z: CAMP_PERIMETER_MAX_Z, rotY: -Math.PI * 0.75 },
    { x: CAMP_PERIMETER_MIN_X, z: CAMP_PERIMETER_MAX_Z, rotY: Math.PI * 0.75 },
  ];
  for (const wt of watchtowerConfigs) {
    reserveFootprint(wt.x, wt.z, 2.2, 2.2, 0.8);
    const tower = buildWatchtower(palette);
    tower.position.set(wt.x, 0, wt.z);
    tower.rotation.y = wt.rotY;
    staticCampGroup.add(tower);
    registerBoxOBB(boxColliders, bulletBoxes, wt.x, 4.4, wt.z, 3.8, 8.8, 3.8, wt.rotY, false);
  }

  // ---------------------------------------------------------------------------
  // 1c. Aircraft & Rotorcraft on the Central 2×3 Apron (Exact Schematic Layout)
  // ---------------------------------------------------------------------------
  // 4 Flyable F-16 Fighting Falcons in NW (2×) & SW (2×) bays facing West toward Runway 01/19
  const aircrafts: P40AircraftInstance[] = [];
  for (let i = 0; i < HANGAR_F16_CENTER_Z_LIST.length; i++) {
    const px = -382;
    const pz = HANGAR_F16_CENTER_Z_LIST[i];
    const rotY = Math.PI * 0.5;
    reserveFootprint(px, pz, 7.6, 5.2, 0.4);
    const f16 = createP40Aircraft({
      id: i,
      homeX: px,
      homeZ: pz,
      homeYaw: rotY,
      maxAnisotropy: textures.anisotropy,
    });
    enableObjectShadows(f16.root);
    root.add(f16.root);
    aircrafts.push(f16);
  }

  // 4 Parked MQ-9 Reaper UAVs stacked cleanly in SC Apron Bay facing West
  const wingedDrones: ParkedAircraftHandle[] = [];
  for (const dz of HANGAR_REAPER_CENTER_Z_LIST) {
    const dx = -296;
    reserveFootprint(dx, dz, 5.2, 9.0, 0.3);
    const wd = createParkedWingedDrone({
      x: dx,
      y: 0.028,
      z: dz,
      yaw: Math.PI * 0.5,
    });
    wd.root.scale.setScalar(1.0);
    enableObjectShadows(wd.root);
    root.add(wd.root);
    wingedDrones.push(wd);
    registerBoxOBB(boxColliders, bulletBoxes, dx, 1.9, dz, 11.0, 3.8, 2.4, 0, true);
  }

  // 2 Flyable UH-60 Black Hawk Helicopters in NC Apron Bay on Ø26m Circular Helipads
  const helicopters: BlackHawkHandle[] = [];
  for (const pad of BLACKHAWK_HELIPAD_CENTERS) {
    const yaw = Math.PI * 0.5;
    reserveFootprint(pad.x, pad.z, 8.2, 3.2, 0.5);
    const heli = createFlyableHelicopter({
      id: aircrafts.length,
      kind: 'blackhawk',
      homeX: pad.x,
      homeZ: pad.z,
      homeYaw: yaw,
      dustParent: root,
    });
    enableObjectShadows(heli.root);
    root.add(heli.root);
    aircrafts.push(heli);
  }

  // 2 Flyable V-22 Osprey Tiltrotors in NE Apron Bay on Ø30m Circular Helipads
  const ospreys: ParkedAircraftHandle[] = [];
  for (const pad of OSPREY_HELIPAD_CENTERS) {
    const yaw = 0;
    reserveFootprint(pad.x, pad.z, 10.2, 8.0, 0.5);
    const osprey = createFlyableHelicopter({
      id: aircrafts.length,
      kind: 'osprey',
      homeX: pad.x,
      homeZ: pad.z,
      homeYaw: yaw,
      dustParent: root,
    });
    enableObjectShadows(osprey.root);
    root.add(osprey.root);
    aircrafts.push(osprey);
  }

  // AC-130 Gunship Control Terminal parked beside the ATC Ops Annex (NW row)
  const termX = CONTROL_STATION_BOUNDS.cx + 4;
  const termZ = CONTROL_STATION_BOUNDS.cz + CONTROL_STATION_BOUNDS.d * 0.5 - 3.0;
  reserveFootprint(termX, termZ, 1.5, 1.3, 0.8);
  const ac130Terminal = createAc130Terminal(termX, termZ, Math.PI);
  enableObjectShadows(ac130Terminal.root);
  root.add(ac130Terminal.root);
  registerBoxOBB(boxColliders, bulletBoxes, termX, 0.85, termZ, 1.6, 1.7, 1.2, Math.PI, true);

  // ---------------------------------------------------------------------------
  // 2. Drivable Ground Vehicles (Exact Schematic Counts & Placement):
  //    - SE Central Apron Bay: 4× M1 Abrams MBT facing East
  //    - East-South Motor Pool: 4× HMMWV lined vertically south of Gate Road
  // ---------------------------------------------------------------------------
  const parkedTrackSpecs: ParkedTrackSeedSpec[] = [];
  const groundVehicles: GroundVehicleInstance[] = [];
  let nextVehicleId = 0;

  const spawnDrivableJeep = (jx: number, jz: number, jrot: number) => {
    if (!reserveFootprint(jx, jz, 1.4, 2.2, 0.4)) return;
    const rJeep = createReconJeep({
      id: nextVehicleId++,
      homeX: jx,
      homeZ: jz,
      homeYaw: jrot,
      textures,
    });
    enableObjectShadows(rJeep.root);
    root.add(rJeep.root);
    groundVehicles.push(rJeep);
  };

  const spawnDrivableHeavy = (
    kind: HeavyVehicleKind,
    vx: number,
    vz: number,
    vrot: number,
    halfW: number,
    halfD: number
  ) => {
    if (!reserveFootprint(vx, vz, halfW, halfD, 0.4)) return;
    const vehicle = createHeavyVehicle({
      id: nextVehicleId++,
      kind,
      homeX: vx,
      homeZ: vz,
      homeYaw: vrot,
      textures,
    });
    enableObjectShadows(vehicle.root);
    root.add(vehicle.root);
    groundVehicles.push(vehicle);
  };

  // 4× M1 Abrams Main Battle Tanks parked in SE Central Apron Bay facing East
  for (let i = 0; i < 4; i++) {
    const tz = 26 + i * 18;
    spawnDrivableHeavy('tank', -206, tz, -Math.PI * 0.5, 3.6, 2.2);
  }

  // 4× HMMWV (Recon Jeeps) lined vertically south of the Main Gate road
  for (let i = 0; i < 4; i++) {
    const hz = 28 + i * 14;
    spawnDrivableJeep(HUMVEE_YARD_BOUNDS.cx, hz, -Math.PI * 0.5);
  }

  // 1× Mobile 3-Tier Shahed Drone Launcher parked north of the Main Gate Road facing East
  const dlX = DRONE_LAUNCH_PAD_BOUNDS.cx;
  const dlZ = DRONE_LAUNCH_PAD_BOUNDS.cz;
  reserveFootprint(dlX, dlZ, 5.8, 2.6, 0.8);
  const droneLauncher = createDroneLauncher(dlX, dlZ, -Math.PI * 0.42);
  enableObjectShadows(droneLauncher.root);
  root.add(droneLauncher.root);
  registerBoxOBB(boxColliders, bulletBoxes, dlX, 1.9, dlZ, 3.0, 3.8, 10.4, -Math.PI * 0.42, true);

  // Merge static base structures (gates, watchtowers, shelters, motor pool canopies) into minimal draw calls
  staticCampGroup.updateMatrixWorld(true);
  interface MergeBucket {
    material: THREE.Material;
    castShadow: boolean;
    receiveShadow: boolean;
    geos: THREE.BufferGeometry[];
  }
  const mergeBuckets = new Map<string, MergeBucket>();
  staticCampGroup.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || (mesh as THREE.InstancedMesh).isInstancedMesh) return;
    if (Array.isArray(mesh.material)) return;
    const mat = mesh.material;
    const isTransparent = Boolean(mat.transparent);
    const key = mat.uuid;
    let bucket = mergeBuckets.get(key);
    if (!bucket) {
      bucket = {
        material: mat,
        castShadow: false,
        receiveShadow: !isTransparent,
        geos: [],
      };
      mergeBuckets.set(key, bucket);
    }
    bucket.geos.push(prepareGeometryForMerge(mesh.geometry, mesh.matrixWorld));
  });

  const mergedCampMeshes: THREE.Mesh[] = [];
  for (const bucket of mergeBuckets.values()) {
    if (bucket.geos.length === 0) continue;
    const mergedGeo = trackGeo(mergeGeometries(bucket.geos, false));
    for (let i = 0; i < bucket.geos.length; i++) bucket.geos[i].dispose();
    const mergedMesh = new THREE.Mesh(mergedGeo, bucket.material);
    mergedMesh.castShadow = bucket.castShadow;
    mergedMesh.receiveShadow = bucket.receiveShadow;
    mergedMesh.geometry.computeBoundingSphere();
    root.add(mergedMesh);
    mergedCampMeshes.push(mergedMesh);
  }
  for (let i = 0; i < staticTempGeos.length; i++) {
    staticTempGeos[i].dispose();
  }
  staticTempGeos.length = 0;

  cameraBoxes.push(...bulletBoxes);

  // ---------------------------------------------------------------------------
  // 4. Master Blueprint 800m × 700m Grand City ("المدينة الكبيرة")
  // ---------------------------------------------------------------------------
  const destroyedCity = buildGrandCity();
  root.add(destroyedCity.root);
  boxColliders.push(...destroyedCity.boxColliders);
  circleColliders.push(...destroyedCity.circleColliders);
  bulletBoxes.push(...destroyedCity.bulletBoxes);
  cameraBoxes.push(...destroyedCity.cameraBoxes);
  walkables.push(...destroyedCity.walkables);

  // ---------------------------------------------------------------------------
  // 4b. East Highway Connector & Fortified Rebel Camp (X: 1040..1220)
  // ---------------------------------------------------------------------------
  const rebelCamp = buildRebelCampAndEastCity(boxColliders, bulletBoxes);
  root.add(rebelCamp.group);

  // 3 Drivable Rebel Recon Jeeps / Scouts staged inside the Rebel Camp courtyard
  spawnDrivableJeep(1116, -10, Math.PI * 0.5);
  spawnDrivableJeep(1122, 16, Math.PI * 0.44);
  spawnDrivableJeep(1146, 60, 0.12);

  // Build 60m Spatial Hash Grid indexing all static world colliders & walkable decks
  const spatialGrid = new WorldSpatialGrid<
    BoxCollider2D,
    CircleCollider2D,
    CollisionSegment,
    SolidBox3D
  >();
  spatialGrid.insertAll({
    boxes: boxColliders,
    circles: circleColliders,
    segments: colliders,
    bulletBoxes,
    cameraBoxes,
    walkables,
  });

  const update = (
    elapsed: number,
    playerX: number,
    playerZ: number,
    _playerSpeed: number,
    _nightFactor = 0,
    delta?: number,
    cameraX?: number,
    cameraZ?: number
  ) => {
    const windStrength = THREE.MathUtils.clamp(
      0.46 +
        Math.sin(elapsed * 0.36) * 0.22 +
        Math.cos(elapsed * 0.85 + 1.2) * 0.12,
      0.2,
      0.92
    );

    destroyedCity.update(
      elapsed,
      windStrength,
      delta,
      cameraX ?? playerX,
      cameraZ ?? playerZ
    );
    campStructures.update(elapsed);
    rebelCamp.update(elapsed);
    const heliDt = delta ?? 0.016;
    for (let i = 0; i < helicopters.length; i++) {
      helicopters[i].update(elapsed, heliDt);
    }
    for (let i = 0; i < ospreys.length; i++) {
      ospreys[i].update(elapsed, heliDt);
    }
    for (let i = 0; i < wingedDrones.length; i++) {
      wingedDrones[i].update(elapsed, heliDt);
    }
    centralAirfield.updateLights(0);

    return { windStrength };
  };

  const dispose = () => {
    aircrafts.forEach((a) => a.dispose());
    helicopters.forEach((h) => h.dispose());
    ospreys.forEach((o) => o.dispose());
    wingedDrones.forEach((w) => w.dispose());
    campStructures.dispose();
    ac130Terminal.dispose();
    groundVehicles.forEach((v) => v.dispose());
    droneLauncher.dispose();
    destroyedCity.dispose();
    rebelCamp.dispose();
    centralAirfield.dispose();
    spatialGrid.clear();
    geometriesToDispose.forEach((g) => g.dispose());
    materialsToDispose.forEach((m) => m.dispose());
    texturesToDispose.forEach((t) => t.dispose());
  };

  const shootableTargets: THREE.Object3D[] = [
    ...mergedCampMeshes,
    ...destroyedCity.shootableTargets,
    ...rebelCamp.shootableTargets,
  ];
  for (let i = 0; i < aircrafts.length; i++) {
    shootableTargets.push(aircrafts[i].root);
  }
  for (let i = 0; i < groundVehicles.length; i++) {
    shootableTargets.push(groundVehicles[i].root);
  }

  return {
    root,
    colliders,
    boxColliders,
    circleColliders,
    bulletBoxes,
    cameraBoxes,
    walkables,
    spatialGrid,
    aircrafts,
    ac130Terminal,
    groundVehicles,
    droneLauncher,
    parkedTrackSpecs,
    shootableTargets,
    citySectorTargets: destroyedCity.sectorTargets,
    fenceBlockers,
    update,
    dispose,
  };
}
