import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  AirAssetCloneHandle,
  cloneNormalizedAirAsset,
  loadSeahawkTemplate,
} from './hostedAirAssets';
import {
  ExtractedAirframeRotors,
  findEmbeddedGlbRotors,
} from './glbRotorExtractor';

export interface BlackHawkConfig {
  x: number;
  z: number;
  yaw?: number;
  rotorSpinRpm?: number;
  rotorRunning?: boolean;
}

export interface BlackHawkHandle {
  root: THREE.Group;
  update: (elapsed: number, delta: number) => void;
  setRotorRunning: (running: boolean) => void;
  dispose: () => void;
}

/**
 * Detailed military UH-60 Black Hawk-style utility helicopter grounded flush at y = 0.
 * Built with matte dark olive-charcoal armor, twin turbine nacelles, swept tail fin,
 * canted 4-blade tail rotor, 16.4m 4-blade main rotor, tinted cockpit glass,
 * open cabin bays with benches, heavy wheeled landing gear, and earthy #4A4033 contact shadow.
 * Mobile-friendly low draw-call construction with shared materials.
 */
export function createBlackHawkHelicopter(config: BlackHawkConfig): BlackHawkHandle {
  const root = new THREE.Group();
  root.name = 'uh60_blackhawk_helicopter';
  root.position.set(config.x, 0, config.z);
  root.rotation.y = config.yaw ?? 0;

  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    mats.push(m);
    return m;
  };

  // Authentic matte olive-drab / dark charcoal Black Hawk finish (fast Lambert for mobile smoothness)
  const bodyMat = trackMat(
    new THREE.MeshLambertMaterial({
      color: 0x3b4036,
    })
  );
  const darkMetalMat = trackMat(
    new THREE.MeshLambertMaterial({
      color: 0x262825,
    })
  );
  const tireMat = trackMat(
    new THREE.MeshLambertMaterial({
      color: 0x2e2d2b,
    })
  );
  const glassMat = trackMat(
    new THREE.MeshLambertMaterial({
      color: 0x1c2c30,
      transparent: true,
      opacity: 0.78,
    })
  );
  const interiorMat = trackMat(
    new THREE.MeshLambertMaterial({
      color: 0x1e201d,
    })
  );
  const navRedMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xe03a2f }));
  const navGreenMat = trackMat(new THREE.MeshBasicMaterial({ color: 0x35c95c }));
  const beaconMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xff5a22 }));

  const addBox = (
    parent: THREE.Object3D,
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    mat: THREE.Material,
    rx = 0,
    ry = 0,
    rz = 0
  ) => {
    const mesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, h, d)), mat);
    mesh.position.set(x, y, z);
    mesh.rotation.set(rx, ry, rz);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    parent.add(mesh);
    return mesh;
  };

  // Forward direction is -Z (matches Humvee / Abrams / F-16 convention)
  const hullGroup = new THREE.Group();
  root.add(hullGroup);

  // 1. Main Cabin Fuselage (low-slung tactical silhouette)
  addBox(hullGroup, 2.28, 1.56, 5.2, 0, 1.58, -0.35, bodyMat);
  // Underbelly skid plate / fuel belly fairing
  addBox(hullGroup, 2.08, 0.34, 4.9, 0, 0.78, -0.35, darkMetalMat);
  // Upper cabin roof deck
  addBox(hullGroup, 2.06, 0.24, 5.05, 0, 2.42, -0.25, bodyMat);

  // Interior recessed troop cabin bay visible through open sliding door frames
  addBox(hullGroup, 2.32, 0.96, 2.05, 0, 1.52, -0.15, interiorMat);
  // Side door frames / upper sliding tracks
  for (const sx of [-1.17, 1.17]) {
    addBox(hullGroup, 0.08, 0.14, 2.35, sx, 2.06, -0.15, darkMetalMat);
    addBox(hullGroup, 0.08, 0.14, 2.35, sx, 0.98, -0.15, darkMetalMat);
    // Mid vertical pillar framing cockpit vs cabin
    addBox(hullGroup, 0.1, 1.32, 0.18, sx, 1.54, -1.25, bodyMat);
    // Rear cabin sliding door slightly ajar
    addBox(hullGroup, 0.09, 1.16, 1.15, sx * 1.03, 1.54, 1.1, bodyMat);
    // Stubby side sponson / step rail
    addBox(hullGroup, 0.32, 0.26, 2.6, sx * 1.06, 0.94, 0.45, bodyMat);
  }

  // 2. Armored Cockpit Nose & Radome
  // Lower tapered nose section
  addBox(hullGroup, 2.02, 0.78, 1.65, 0, 1.24, -3.55, bodyMat, 0.14);
  // Weather radar nose cone
  const radome = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.32, 0.72, 0.92, 10)),
    darkMetalMat
  );
  radome.rotation.x = Math.PI * 0.5;
  radome.scale.set(1.22, 1.0, 0.72);
  radome.position.set(0, 1.08, -4.62);
  hullGroup.add(radome);

  // Sloped twin armored windshields
  for (const sx of [-0.49, 0.49]) {
    addBox(hullGroup, 0.88, 0.76, 0.08, sx, 1.9, -3.28, glassMat, -0.62, sx > 0 ? -0.12 : 0.12);
    // Lower chin observation window
    addBox(hullGroup, 0.52, 0.34, 0.06, sx * 1.1, 1.24, -4.18, glassMat, 0.28);
  }
  // Windshield center mullion & side cockpit windows
  addBox(hullGroup, 0.12, 0.88, 0.14, 0, 1.92, -3.3, darkMetalMat, -0.62);
  for (const sx of [-1.06, 1.06]) {
    addBox(hullGroup, 0.08, 0.58, 1.02, sx, 1.84, -2.55, glassMat);
    // Pilot step / cable cutter blade under nose
    addBox(hullGroup, 0.06, 0.32, 0.32, sx * 0.38, 0.84, -3.85, darkMetalMat, 0.3);
  }
  // Forward FLIR sensor turret under chin
  const flirTurret = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.24, 10, 8)),
    darkMetalMat
  );
  flirTurret.position.set(0, 0.76, -4.05);
  hullGroup.add(flirTurret);
  // Roof wire-strike cutter
  addBox(hullGroup, 0.06, 0.36, 0.26, 0, 2.58, -2.85, darkMetalMat, -0.35);

  // 3. Twin Top Turbine Engine Nacelles & Exhausts
  for (const sx of [-0.66, 0.66]) {
    const nacelle = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.38, 0.42, 3.25, 10)),
      bodyMat
    );
    nacelle.rotation.x = Math.PI * 0.5;
    nacelle.position.set(sx, 2.74, -0.1);
    hullGroup.add(nacelle);
    // Engine intake lip ring
    const intake = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.3, 0.34, 0.36, 10)),
      darkMetalMat
    );
    intake.rotation.x = Math.PI * 0.5;
    intake.position.set(sx, 2.74, -1.78);
    hullGroup.add(intake);
    // Rear IR-suppressed exhaust box
    addBox(hullGroup, 0.52, 0.42, 0.68, sx, 2.72, 1.72, darkMetalMat, 0.06, sx > 0 ? 0.16 : -0.16);
  }
  // Central transmission housing between engines
  addBox(hullGroup, 1.24, 0.56, 1.9, 0, 2.68, -0.45, bodyMat);
  // Rotor shaft collar
  const mastBase = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.32, 0.44, 0.56, 10)),
    darkMetalMat
  );
  mastBase.position.set(0, 3.16, -0.45);
  hullGroup.add(mastBase);

  // 4. Tapered Tail Boom, Stabilator & Swept Vertical Fin
  const rearTransition = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.72, 1.18, 2.0)),
    bodyMat
  );
  rearTransition.position.set(0, 1.78, 2.85);
  rearTransition.rotation.x = -0.14;
  hullGroup.add(rearTransition);

  const boomSeg1 = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.42, 0.66, 3.6, 8)),
    bodyMat
  );
  boomSeg1.rotation.x = Math.PI * 0.5 + 0.05;
  boomSeg1.scale.set(0.88, 1.0, 1.06);
  boomSeg1.position.set(0, 2.04, 5.2);
  hullGroup.add(boomSeg1);

  const boomSeg2 = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.26, 0.42, 2.6, 8)),
    bodyMat
  );
  boomSeg2.rotation.x = Math.PI * 0.5 + 0.04;
  boomSeg2.scale.set(0.82, 1.0, 1.08);
  boomSeg2.position.set(0, 2.18, 7.95);
  hullGroup.add(boomSeg2);

  // Low horizontal stabilator wing near tail end
  addBox(hullGroup, 4.3, 0.14, 0.92, 0, 1.88, 8.75, bodyMat, 0.06);

  // Iconic swept tall UH-60 vertical tail fin
  addBox(hullGroup, 0.24, 2.55, 1.18, 0, 3.22, 8.92, bodyMat, -0.44);
  // Top fin antenna cap
  addBox(hullGroup, 0.2, 0.34, 0.72, 0, 4.42, 9.48, darkMetalMat, -0.1);
  // Tail top beacon
  const beaconMesh = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.08, 8, 8)), beaconMat);
  beaconMesh.position.set(0, 4.62, 9.52);
  hullGroup.add(beaconMesh);

  // Wingtip / fuselage nav lights
  const redLight = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.065, 6, 6)), navRedMat);
  redLight.position.set(-1.32, 0.98, -0.45);
  const greenLight = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.065, 6, 6)), navGreenMat);
  greenLight.position.set(1.32, 0.98, -0.45);
  hullGroup.add(redLight, greenLight);

  // Dorsal whip comms antennas
  const antGeo = trackGeo(new THREE.CylinderGeometry(0.015, 0.025, 0.9, 5));
  const ant1 = new THREE.Mesh(antGeo, darkMetalMat);
  ant1.position.set(0.32, 2.7, 3.3);
  ant1.rotation.x = -0.35;
  const ant2 = new THREE.Mesh(antGeo, darkMetalMat);
  ant2.position.set(-0.28, 2.58, 5.1);
  ant2.rotation.x = -0.25;
  hullGroup.add(ant1, ant2);

  // 5. Heavy Wheeled Landing Gear (Grounded flush at y = 0)
  const mainWheelGeo = trackGeo(new THREE.CylinderGeometry(0.36, 0.36, 0.28, 12));
  mainWheelGeo.rotateZ(Math.PI * 0.5);
  const mainRimGeo = trackGeo(new THREE.CylinderGeometry(0.16, 0.16, 0.31, 8));
  mainRimGeo.rotateZ(Math.PI * 0.5);
  for (const sx of [-1.42, 1.42]) {
    // Diagonal shock strut + lower axle arm
    addBox(hullGroup, 0.16, 0.16, 0.95, sx * 0.85, 0.72, -1.65, darkMetalMat, 0.22, sx > 0 ? 0.5 : -0.5);
    addBox(hullGroup, 0.14, 0.68, 0.14, sx * 0.96, 0.68, -1.48, darkMetalMat, -0.1, 0, sx > 0 ? -0.32 : 0.32);
    const wheel = new THREE.Mesh(mainWheelGeo, tireMat);
    wheel.position.set(sx, 0.36, -1.42);
    const rim = new THREE.Mesh(mainRimGeo, darkMetalMat);
    rim.position.set(sx, 0.36, -1.42);
    hullGroup.add(wheel, rim);
  }
  // Rear tailwheel strut & wheel grounded at y = 0
  addBox(hullGroup, 0.1, 1.72, 0.14, 0, 1.05, 8.68, darkMetalMat, 0.18);
  const tailWheel = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.2, 0.2, 0.18, 10)).rotateZ(Math.PI * 0.5),
    tireMat
  );
  tailWheel.position.set(0, 0.2, 8.9);
  hullGroup.add(tailWheel);

  // Merge static hull meshes by material to cut draw calls massively on mobile GPUs
  hullGroup.updateMatrixWorld(true);
  const staticBuckets = new Map<string, { mat: THREE.Material; geos: THREE.BufferGeometry[] }>();
  const toRemove: THREE.Mesh[] = [];
  hullGroup.children.forEach((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh || Array.isArray(mesh.material)) return;
    if (mesh === beaconMesh) return;
    const mat = mesh.material;
    const key = mat.uuid;
    let bucket = staticBuckets.get(key);
    if (!bucket) {
      bucket = { mat, geos: [] };
      staticBuckets.set(key, bucket);
    }
    const g = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
    g.applyMatrix4(mesh.matrix);
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    for (const k of Object.keys(g.attributes)) {
      if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    }
    bucket.geos.push(g);
    toRemove.push(mesh);
  });
  for (let i = 0; i < toRemove.length; i++) hullGroup.remove(toRemove[i]);
  for (const bucket of staticBuckets.values()) {
    if (bucket.geos.length === 0) continue;
    const merged = trackGeo(mergeGeometries(bucket.geos, false));
    for (let i = 0; i < bucket.geos.length; i++) bucket.geos[i].dispose();
    const m = new THREE.Mesh(merged, bucket.mat);
    m.castShadow = false;
    m.receiveShadow = false;
    hullGroup.add(m);
  }

  let running = config.rotorRunning ?? false;
  let currentSpeed = 0.0;
  let disposed = false;
  let glbHandle: AirAssetCloneHandle | null = null;

  let embeddedRotors: ExtractedAirframeRotors | null = null;
  void loadSeahawkTemplate().then((template) => {
    if (disposed || !template) return;
    const cloned = cloneNormalizedAirAsset(template);
    glbHandle = cloned;
    hullGroup.visible = false;
    root.add(cloned.group);
    embeddedRotors = findEmbeddedGlbRotors(cloned.group);
  });

  const update = (elapsed: number, delta: number) => {
    const dt = Math.min(Math.max(delta, 0), 0.1);
    const targetSpeed = running ? (config.rotorSpinRpm ? config.rotorSpinRpm * 0.1047 : 0.55) : 0;
    if (running || currentSpeed > 0.002) {
      currentSpeed += (targetSpeed - currentSpeed) * (1 - Math.exp(-3.0 * dt));
      if (currentSpeed > 0.002) {
        if (embeddedRotors) {
          for (let i = 0; i < embeddedRotors.mainRotors.length; i++) {
            embeddedRotors.mainRotors[i].rotation.y += currentSpeed * dt;
          }
          for (let i = 0; i < embeddedRotors.tailRotors.length; i++) {
            embeddedRotors.tailRotors[i].rotation.x += currentSpeed * 4.4 * dt;
          }
        }
      } else {
        currentSpeed = 0;
      }
    }
    if (running) {
      const pulse = Math.sin(elapsed * 5.2) > 0.72;
      beaconMat.color.setHex(pulse ? 0xff7733 : 0x521d0c);
    } else {
      beaconMat.color.setHex(0x521d0c);
    }
  };

  return {
    root,
    update,
    setRotorRunning: (next: boolean) => {
      running = next;
    },
    dispose: () => {
      disposed = true;
      if (glbHandle) {
        root.remove(glbHandle.group);
        glbHandle.dispose();
        glbHandle = null;
      }
      for (let i = 0; i < geos.length; i++) geos[i].dispose();
      for (let i = 0; i < mats.length; i++) mats[i].dispose();
    },
  };
}
