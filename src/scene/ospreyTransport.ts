import * as THREE from 'three';
import {
  AirAssetCloneHandle,
  cloneNormalizedAirAsset,
  loadOspreyTemplate,
  loadWingedDroneTemplate,
} from './hostedAirAssets';
import {
  ExtractedAirframeRotors,
  findEmbeddedGlbRotors,
} from './glbRotorExtractor';

export interface ParkedAircraftConfig {
  x: number;
  y?: number;
  z: number;
  yaw?: number;
  rotorRunning?: boolean;
}

export interface ParkedAircraftHandle {
  root: THREE.Group;
  update: (elapsed: number, delta: number) => void;
  setRotorRunning: (running: boolean) => void;
  dispose: () => void;
}

function createRadialContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(
    size * 0.5,
    size * 0.5,
    size * 0.08,
    size * 0.5,
    size * 0.5,
    size * 0.48
  );
  g.addColorStop(0, 'rgba(28, 24, 18, 0.46)');
  g.addColorStop(0.55, 'rgba(28, 24, 18, 0.24)');
  g.addColorStop(1, 'rgba(28, 24, 18, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Parked Bell Boeing V-22 Osprey vertical transport tiltrotor grounded flush at y = 0.
 * Displays a clean composite procedural fallback while the hosted GLB downloads (or offline),
 * then seamlessly swaps to the real V-22 Osprey GLB mesh.
 * Forward nose points along -Z.
 */
export function createOspreyTransport(config: ParkedAircraftConfig): ParkedAircraftHandle {
  const root = new THREE.Group();
  root.name = 'v22_osprey_transport';
  root.position.set(config.x, 0, config.z);
  root.rotation.y = config.yaw ?? 0;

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

  // Ground contact shadow plane (prevents Z-fighting on apron)
  const shadowTex = createRadialContactShadowTexture();
  texs.push(shadowTex);
  const shadowPlane = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(21.5, 17.5)),
    trackMat(
      new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -2,
      })
    )
  );
  shadowPlane.rotation.x = -Math.PI * 0.5;
  shadowPlane.position.y = 0.045;
  root.add(shadowPlane);

  // Procedural fallback group (visible until GLB loads or if offline)
  const placeholder = new THREE.Group();
  root.add(placeholder);

  const hullMat = trackMat(new THREE.MeshLambertMaterial({ color: 0x5c6266 }));
  const darkMat = trackMat(new THREE.MeshLambertMaterial({ color: 0x26292b }));
  const glassMat = trackMat(
    new THREE.MeshLambertMaterial({ color: 0x17242a, transparent: true, opacity: 0.82 })
  );

  // Fuselage hull + sponsons
  const fuselage = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.7, 2.3, 12.6)), hullMat);
  fuselage.position.set(0, 2.05, 0.2);
  placeholder.add(fuselage);

  const nose = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.3, 1.5, 2.6)), hullMat);
  nose.position.set(0, 1.65, -7.0);
  nose.rotation.x = 0.14;
  placeholder.add(nose);

  const cockpit = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.1, 0.85, 1.6)), glassMat);
  cockpit.position.set(0, 2.55, -6.2);
  cockpit.rotation.x = 0.35;
  placeholder.add(cockpit);

  for (const sx of [-1.65, 1.65]) {
    const sponson = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.95, 1.05, 5.2)), hullMat);
    sponson.position.set(sx, 1.05, 0.5);
    placeholder.add(sponson);
  }

  // High main wing
  const wing = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(14.0, 0.48, 2.5)), hullMat);
  wing.position.set(0, 3.35, -0.4);
  placeholder.add(wing);

  // Twin tiltrotor nacelles (no procedural blades — original embedded GLB rotors are used)
  for (const sx of [-7.1, 7.1]) {
    const nacelle = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.72, 0.68, 4.0, 10)),
      hullMat
    );
    nacelle.position.set(sx, 4.15, -0.4);
    placeholder.add(nacelle);
  }

  // H-tail stabilizer + twin vertical fins
  const hTail = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(5.8, 0.28, 1.5)), hullMat);
  hTail.position.set(0, 3.0, 6.8);
  placeholder.add(hTail);
  for (const sx of [-2.9, 2.9]) {
    const fin = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.26, 2.8, 1.7)), hullMat);
    fin.position.set(sx, 3.9, 6.8);
    placeholder.add(fin);
  }

  // Landing gear wheels grounded at y = 0
  const wheelGeo = trackGeo(new THREE.CylinderGeometry(0.42, 0.42, 0.32, 10));
  wheelGeo.rotateZ(Math.PI * 0.5);
  for (const [wx, wz] of [
    [0, -5.6],
    [-1.75, 0.8],
    [1.75, 0.8],
  ]) {
    const w = new THREE.Mesh(wheelGeo, darkMat);
    w.position.set(wx, 0.42, wz);
    placeholder.add(w);
  }

  let disposed = false;
  let glbHandle: AirAssetCloneHandle | null = null;

  let embeddedRotors: ExtractedAirframeRotors | null = null;
  void loadOspreyTemplate().then((template) => {
    if (disposed || !template) return;
    const cloned = cloneNormalizedAirAsset(template);
    glbHandle = cloned;
    placeholder.visible = false;
    root.add(cloned.group);
    embeddedRotors = findEmbeddedGlbRotors(cloned.group);
  });

  let rotorRunning = config.rotorRunning ?? false;
  return {
    root,
    setRotorRunning: (running: boolean) => {
      rotorRunning = running;
    },
    update: (_elapsed: number, delta: number) => {
      if (!embeddedRotors || !rotorRunning) return;
      const dt = Math.min(Math.max(delta, 0), 0.1);
      for (let i = 0; i < embeddedRotors.mainRotors.length; i++) {
        embeddedRotors.mainRotors[i].rotation.y += (i % 2 === 1 ? -1 : 1) * 14.0 * dt;
      }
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
      for (let i = 0; i < texs.length; i++) texs[i].dispose();
    },
  };
}

/**
 * Parked full-scale Wing Loong I Winged MALE UAV grounded flush at y = 0.
 * Preserves transparent canopy/optics materials from the hosted GLB.
 * Forward nose points along -Z.
 */
export function createParkedWingedDrone(config: ParkedAircraftConfig): ParkedAircraftHandle {
  const root = new THREE.Group();
  root.name = 'wing_loong_uav';
  root.position.set(config.x, config.y ?? 0, config.z);
  root.rotation.y = config.yaw ?? 0;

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

  const shadowTex = createRadialContactShadowTexture();
  texs.push(shadowTex);
  const shadowPlane = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(20.6, 11.8)),
    trackMat(
      new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -2,
      })
    )
  );
  shadowPlane.rotation.x = -Math.PI * 0.5;
  shadowPlane.position.y = 0.025;
  root.add(shadowPlane);

  // Procedural Wing Loong placeholder matched to exact 20.1m span × 3.8m height × 11.0m length until GLB loads
  const placeholder = new THREE.Group();
  root.add(placeholder);

  const hullMat = trackMat(new THREE.MeshLambertMaterial({ color: 0x8b939a }));
  const darkMat = trackMat(new THREE.MeshLambertMaterial({ color: 0x252a30 }));

  const body = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.15, 1.05, 11.0)), hullMat);
  body.position.set(0, 1.65, 0);
  placeholder.add(body);

  const wings = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(20.1, 0.2, 1.25)), hullMat);
  wings.position.set(0, 1.75, -0.4);
  placeholder.add(wings);

  for (const sx of [-1, 1]) {
    const vTail = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.16, 2.55, 1.15)), hullMat);
    vTail.position.set(sx * 1.35, 2.7, 4.7);
    vTail.rotation.z = sx * -0.55;
    placeholder.add(vTail);
  }

  const sensor = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.36, 10, 8)), darkMat);
  sensor.position.set(0, 0.92, -4.1);
  placeholder.add(sensor);

  const wheelGeo = trackGeo(new THREE.CylinderGeometry(0.32, 0.32, 0.18, 8));
  wheelGeo.rotateZ(Math.PI * 0.5);
  for (const [wx, wz] of [
    [0, -3.4],
    [-1.4, 1.2],
    [1.4, 1.2],
  ]) {
    const w = new THREE.Mesh(wheelGeo, darkMat);
    w.position.set(wx, 0.32, wz);
    placeholder.add(w);
  }

  let disposed = false;
  let glbHandle: AirAssetCloneHandle | null = null;

  let embeddedRotors: ExtractedAirframeRotors | null = null;
  void loadWingedDroneTemplate().then((template) => {
    if (disposed || !template) return;
    const cloned = cloneNormalizedAirAsset(template);
    glbHandle = cloned;
    placeholder.visible = false;
    root.add(cloned.group);
    embeddedRotors = findEmbeddedGlbRotors(cloned.group);
  });

  let rotorRunning = config.rotorRunning ?? false;
  return {
    root,
    setRotorRunning: (running: boolean) => {
      rotorRunning = running;
    },
    update: (_elapsed: number, delta: number) => {
      if (!embeddedRotors || !rotorRunning) return;
      const dt = Math.min(Math.max(delta, 0), 0.1);
      // Spin original MQ-9 Reaper rear pusher propeller smoothly around its longitudinal Z axis
      for (let i = 0; i < embeddedRotors.pusherProps.length; i++) {
        embeddedRotors.pusherProps[i].rotation.z += 38.0 * dt;
      }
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
      for (let i = 0; i < texs.length; i++) texs[i].dispose();
    },
  };
}
