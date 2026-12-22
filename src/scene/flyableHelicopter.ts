import * as THREE from 'three';
import { SolidBox3D } from './campAssets';
import { groundHeightAt } from './terrain';
import { AircraftMissileType } from '../types/controls';
import { P40AircraftInstance, P40FlightInput } from './p40Aircraft';
import {
  HELICOPTER_SPECS,
  HelicopterKind,
  createHelicopterFlightState,
  stepHelicopterPhysics,
} from './helicopterPhysics';
import { createRotorWashDust } from './rotorWashDust';
import {
  AirAssetCloneHandle,
  cloneNormalizedAirAsset,
  loadOspreyTemplate,
  loadSeahawkTemplate,
} from './hostedAirAssets';
import {
  ExtractedAirframeRotors,
  findEmbeddedGlbRotors,
} from './glbRotorExtractor';

export interface FlyableHelicopterConfig {
  id: number;
  kind: HelicopterKind;
  homeX: number;
  homeZ: number;
  homeYaw: number;
  dustParent: THREE.Group;
}

export interface FlyableHelicopterInstance extends P40AircraftInstance {
  readonly isHelicopter: true;
  readonly heliKind: HelicopterKind;
  readonly displayName: string;
}

const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
const _quat = new THREE.Quaternion();
const _invQuat = new THREE.Quaternion();
const _originTmp = new THREE.Vector3();
const _dirTmp = new THREE.Vector3();

/**
 * Unified flyable military helicopter & tiltrotor controller implementing P40AircraftInstance:
 * - Full aerodynamic physics (spool-up RPM, collective hover/climb, ground effect, cyclic pitch/roll)
 * - Real spinning blades + motion-blur discs for both procedural & hosted GLBs
 * - World-anchored 360° swirling desert rotor wash dust plumes directly under spinning rotors
 * - Smooth V-22 Osprey tiltrotor nacelle transition with forward airspeed
 * - First-person cockpit + horizon-stabilized third-person chase camera anchors
 */
export function createFlyableHelicopter(
  config: FlyableHelicopterConfig
): FlyableHelicopterInstance {
  const spec = HELICOPTER_SPECS[config.kind];
  const isOsprey = config.kind === 'osprey';
  const root = new THREE.Group();
  root.name = isOsprey ? `flyable_v22_osprey_${config.id}` : `flyable_uh60_blackhawk_${config.id}`;

  const homeGroundY = groundHeightAt(config.homeX, config.homeZ);
  const flight = createHelicopterFlightState({
    x: config.homeX,
    y: homeGroundY,
    z: config.homeZ,
    yaw: config.homeYaw,
  });

  root.position.set(flight.x, flight.y, flight.z);
  root.rotation.set(0, flight.yaw, 0, 'YXZ');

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

  // Visual hierarchy (forward nose points along -Z)
  const hullGroup = new THREE.Group();
  root.add(hullGroup);

  const bodyMat = trackMat(new THREE.MeshLambertMaterial({ color: isOsprey ? 0x5c6266 : 0x3b4036 }));
  const darkMat = trackMat(new THREE.MeshLambertMaterial({ color: 0x242725 }));
  const glassMat = trackMat(
    new THREE.MeshLambertMaterial({ color: 0x16262c, transparent: true, opacity: 0.78 })
  );
  const beaconMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xff5a22 }));

  let embeddedRotors: ExtractedAirframeRotors | null = null;

  if (!isOsprey) {
    // ------------------------------------------------------------------
    // UH-60 BLACK HAWK Procedural Fallback + Spinning Blades & Blur Discs
    // ------------------------------------------------------------------
    const fuselage = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.28, 1.56, 5.2)), bodyMat);
    fuselage.position.set(0, 1.58, -0.35);
    hullGroup.add(fuselage);

    const belly = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.08, 0.34, 4.9)), darkMat);
    belly.position.set(0, 0.78, -0.35);
    hullGroup.add(belly);

    const nose = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.02, 0.85, 2.0)), bodyMat);
    nose.position.set(0, 1.24, -3.55);
    nose.rotation.x = 0.14;
    hullGroup.add(nose);

    const canopy = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.9, 0.72, 1.1)), glassMat);
    canopy.position.set(0, 1.9, -3.25);
    canopy.rotation.x = -0.58;
    hullGroup.add(canopy);

    for (const sx of [-0.66, 0.66]) {
      const nac = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.38, 0.42, 3.2, 10)), bodyMat);
      nac.rotation.x = Math.PI * 0.5;
      nac.position.set(sx, 2.66, -0.1);
      hullGroup.add(nac);
    }

    const boom = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.28, 0.64, 6.2, 8)), bodyMat);
    boom.rotation.x = Math.PI * 0.5 + 0.04;
    boom.position.set(0, 2.02, 5.8);
    hullGroup.add(boom);

    const fin = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.24, 2.55, 1.18)), bodyMat);
    fin.position.set(0, 3.22, 8.92);
    fin.rotation.x = -0.44;
    hullGroup.add(fin);

    const stab = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.3, 0.14, 0.92)), bodyMat);
    stab.position.set(0, 1.88, 8.75);
    hullGroup.add(stab);

    const wheelGeo = trackGeo(new THREE.CylinderGeometry(0.36, 0.36, 0.28, 12));
    wheelGeo.rotateZ(Math.PI * 0.5);
    for (const sx of [-1.42, 1.42]) {
      const w = new THREE.Mesh(wheelGeo, darkMat);
      w.position.set(sx, 0.36, -1.42);
      hullGroup.add(w);
    }
    const tailWheel = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.2, 0.2, 0.18, 10)).rotateZ(Math.PI * 0.5), darkMat);
    tailWheel.position.set(0, 0.2, 8.9);
    hullGroup.add(tailWheel);

    const beacon = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.11, 8, 8)), beaconMat);
    beacon.position.set(0, 4.62, 9.52);
    hullGroup.add(beacon);
  } else {
    // ------------------------------------------------------------------
    // V-22 OSPREY Tiltrotor Procedural Fallback + Tilting Twin Proprotors
    // ------------------------------------------------------------------
    const fuselage = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.7, 2.3, 12.6)), bodyMat);
    fuselage.position.set(0, 2.05, 0.2);
    hullGroup.add(fuselage);

    const nose = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.3, 1.5, 2.6)), bodyMat);
    nose.position.set(0, 1.65, -7.0);
    nose.rotation.x = 0.14;
    hullGroup.add(nose);

    const cockpit = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.1, 0.85, 1.6)), glassMat);
    cockpit.position.set(0, 2.55, -6.2);
    cockpit.rotation.x = 0.35;
    hullGroup.add(cockpit);

    for (const sx of [-1.65, 1.65]) {
      const sponson = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.95, 1.05, 5.2)), bodyMat);
      sponson.position.set(sx, 1.05, 0.5);
      hullGroup.add(sponson);
    }

    const wing = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(14.2, 0.48, 2.5)), bodyMat);
    wing.position.set(0, 3.35, -0.4);
    hullGroup.add(wing);

    const hTail = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(5.8, 0.28, 1.5)), bodyMat);
    hTail.position.set(0, 3.0, 6.8);
    hullGroup.add(hTail);
    for (const sx of [-2.9, 2.9]) {
      const fin = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.26, 2.8, 1.7)), bodyMat);
      fin.position.set(sx, 3.9, 6.8);
      hullGroup.add(fin);
    }

    const wheelGeo = trackGeo(new THREE.CylinderGeometry(0.42, 0.42, 0.32, 10));
    wheelGeo.rotateZ(Math.PI * 0.5);
    for (const [wx, wz] of [
      [0, -5.6],
      [-1.75, 0.8],
      [1.75, 0.8],
    ]) {
      const w = new THREE.Mesh(wheelGeo, darkMat);
      w.position.set(wx, 0.42, wz);
      hullGroup.add(w);
    }

  }

  // Camera anchors (seated inside front right pilot cockpit behind windshield)
  const cockpitCamMount = new THREE.Object3D();
  cockpitCamMount.position.set(isOsprey ? 0.5 : 0.42, isOsprey ? 2.48 : 1.78, isOsprey ? -5.2 : -3.15);
  root.add(cockpitCamMount);

  const chaseCamTarget = new THREE.Object3D();
  chaseCamTarget.position.set(0, isOsprey ? 2.8 : 2.1, isOsprey ? -1.2 : -1.0);
  root.add(chaseCamTarget);

  // Seated tactical pilot figure positioned completely INSIDE the front cockpit seat
  const pilotMount = new THREE.Group();
  pilotMount.name = isOsprey ? 'osprey_cockpit_pilot' : 'blackhawk_cockpit_pilot';
  pilotMount.position.set(isOsprey ? 0.5 : 0.42, isOsprey ? 1.8 : 1.12, isOsprey ? -5.05 : -3.15);
  pilotMount.visible = false;
  root.add(pilotMount);

  const pilotSuitMat = trackMat(new THREE.MeshLambertMaterial({ color: 0x3f4739 }));
  const pilotVestMat = trackMat(new THREE.MeshLambertMaterial({ color: 0x262922 }));
  const pilotHelmetMat = trackMat(new THREE.MeshLambertMaterial({ color: 0x2c3029 }));
  const pilotVisorMat = trackMat(new THREE.MeshLambertMaterial({ color: 0x10181d }));
  const pilotSkinMat = trackMat(new THREE.MeshLambertMaterial({ color: 0xb08b6a }));

  // Compact seated pilot proportions (~0.92m total seated height from seat base to helmet top)
  const seatBase = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.42, 0.14, 0.42)), pilotVestMat);
  seatBase.position.set(0, 0.07, 0.02);
  pilotMount.add(seatBase);

  const seatBack = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.4, 0.56, 0.08)), pilotVestMat);
  seatBack.position.set(0, 0.36, 0.22);
  seatBack.rotation.x = -0.1;
  pilotMount.add(seatBack);

  const pTorso = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.32, 0.42, 0.2)), pilotSuitMat);
  pTorso.position.set(0, 0.36, 0.04);
  pilotMount.add(pTorso);

  const pVest = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.34, 0.32, 0.22)), pilotVestMat);
  pVest.position.set(0, 0.38, 0.04);
  pilotMount.add(pVest);

  const pHead = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.11, 8, 8)), pilotSkinMat);
  pHead.position.set(0, 0.68, 0.02);
  pilotMount.add(pHead);

  const pHelmet = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.125, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.66)), pilotHelmetMat);
  pHelmet.position.set(0, 0.70, 0.03);
  pilotMount.add(pHelmet);

  const pVisor = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.17, 0.06, 0.06)), pilotVisorMat);
  pVisor.position.set(0, 0.69, -0.075);
  pilotMount.add(pVisor);

  // Seated thighs & shins tucked cleanly behind instrument panel / glass
  for (const sx of [-0.1, 0.1]) {
    const thigh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.12, 0.11, 0.34)), pilotSuitMat);
    thigh.position.set(sx, 0.18, -0.13);
    pilotMount.add(thigh);
    const shin = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.1, 0.26, 0.1)), pilotSuitMat);
    shin.position.set(sx, 0.06, -0.27);
    shin.rotation.x = 0.22;
    pilotMount.add(shin);
    const arm = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.085, 0.24, 0.085)), pilotSuitMat);
    arm.position.set(sx * 2.05, 0.36, -0.06);
    arm.rotation.x = 0.75;
    pilotMount.add(arm);
  }
  pilotMount.scale.setScalar(isOsprey ? 0.92 : 0.9);

  const mgMuzzles = [new THREE.Object3D(), new THREE.Object3D()];
  mgMuzzles[0].position.set(-1.3, 1.15, -3.6);
  mgMuzzles[1].position.set(1.3, 1.15, -3.6);
  root.add(mgMuzzles[0], mgMuzzles[1]);

  const rocketHardpoints = [new THREE.Object3D(), new THREE.Object3D()];
  rocketHardpoints[0].position.set(-1.7, 1.1, -0.8);
  rocketHardpoints[1].position.set(1.7, 1.1, -0.8);
  root.add(rocketHardpoints[0], rocketHardpoints[1]);

  // World-space rotor wash dust plumes anchored directly on terrain underneath spinning rotors!
  const centerDust = createRotorWashDust(isOsprey ? 56 : 76);
  config.dustParent.add(centerDust.root);
  const sideDust = isOsprey ? createRotorWashDust(56) : null;
  if (sideDust) config.dustParent.add(sideDust.root);

  // Load hosted GLB asynchronously and auto-wire spinning rotor pivots if separated
  let disposed = false;
  let glbHandle: AirAssetCloneHandle | null = null;
  const loaderPromise = isOsprey ? loadOspreyTemplate() : loadSeahawkTemplate();
  void loaderPromise.then((template) => {
    if (disposed || !template) return;
    const cloned = cloneNormalizedAirAsset(template);
    glbHandle = cloned;
    hullGroup.visible = false;
    root.add(cloned.group);

    // Find ONLY the original embedded GLB rotors/nacelles via model.traverse()
    embeddedRotors = findEmbeddedGlbRotors(cloned.group);

    // Seat the pilot and first-person camera inside the exact front right pilot cockpit
    cloned.group.updateMatrixWorld(true);
    const glbBox = new THREE.Box3().setFromObject(cloned.group);
    const glbSize = glbBox.getSize(new THREE.Vector3());
    if (isOsprey) {
      // V-22 GLB front cockpit: floor y≈1.78m, roof y≈3.09m, bulkhead z≈-4.80m, windshield z≈-5.93m
      const safeZ = THREE.MathUtils.clamp(-5.05, glbBox.min.z + glbSize.z * 0.2, glbBox.min.z + glbSize.z * 0.29);
      const safeY = THREE.MathUtils.clamp(glbBox.min.y + glbSize.y * 0.237, 1.76, 1.9);
      pilotMount.position.set(0.5, safeY, safeZ);
      cockpitCamMount.position.set(0.5, safeY + 0.68, safeZ - 0.15);
    } else {
      // SH-60B GLB front cockpit: floor y≈1.15m, roof y≈2.25m, seat back z≈-4.84m, dashboard z≈-5.61m
      const safeZ = THREE.MathUtils.clamp(-5.05, glbBox.min.z + glbSize.z * 0.2, glbBox.min.z + glbSize.z * 0.28);
      const safeY = THREE.MathUtils.clamp(glbBox.min.y + glbSize.y * 0.198, 1.08, 1.22);
      pilotMount.position.set(0.45, safeY, safeZ);
      cockpitCamMount.position.set(0.45, safeY + 0.51, safeZ - 0.13);
    }
  });

  // Collider box in world space
  const colliderBox: SolidBox3D = {
    center: new THREE.Vector3(flight.x, flight.y + (isOsprey ? 2.75 : 1.7), flight.z),
    invQuat: new THREE.Quaternion(),
    halfExtents: new THREE.Vector3(isOsprey ? 6.8 : 2.1, isOsprey ? 2.75 : 1.75, isOsprey ? 8.75 : 5.4),
    radiusSq: isOsprey ? 132 : 38,
    isMetal: true,
  };

  const position = new THREE.Vector3(flight.x, flight.y, flight.z);
  const velocity = new THREE.Vector3();
  let selectedMissileType: AircraftMissileType = 'agm65';
  let destroyed = false;
  let isManned = false;

  const syncTransforms = () => {
    position.set(flight.x, flight.y, flight.z);
    velocity.set(flight.vx, flight.vy, flight.vz);
    _euler.set(flight.pitch, flight.yaw, flight.roll, 'YXZ');
    _quat.setFromEuler(_euler);
    root.position.copy(position);
    root.quaternion.copy(_quat);

    colliderBox.center.set(flight.x, flight.y + (isOsprey ? 2.75 : 1.7), flight.z);
    _invQuat.copy(_quat).invert();
    colliderBox.invQuat.copy(_invQuat);
  };

  const updateRotorVisuals = (delta: number, elapsed: number) => {
    const dt = Math.min(Math.max(delta, 0), 0.1);
    // Rotors must stay completely still when parked / engine off
    const effectiveVisualRpm = destroyed ? 0 : flight.rotorRpm;
    const omegaMain = effectiveVisualRpm * (isOsprey ? 24 : 30);
    const omegaTail = effectiveVisualRpm * 72;

    if (embeddedRotors) {
      for (let i = 0; i < embeddedRotors.mainRotors.length; i++) {
        // Rotate original Black Hawk main rotor horizontally around Y; Osprey twin rotors counter-rotate
        embeddedRotors.mainRotors[i].rotation.y += (i % 2 === 1 ? -omegaMain : omegaMain) * dt;
      }
      for (let i = 0; i < embeddedRotors.tailRotors.length; i++) {
        // Rotate original Black Hawk tail rotor around side axis X
        embeddedRotors.tailRotors[i].rotation.x += omegaTail * dt;
      }
      for (let i = 0; i < embeddedRotors.nacelles.length; i++) {
        // Negative X rotation tilts top vertical Osprey proprotor nacelles forward toward -Z
        embeddedRotors.nacelles[i].rotation.x = -flight.nacelleTiltRad;
      }
    }

    // Blinking anti-collision beacon
    const pulse = flight.rotorRpm > 0.1 && Math.sin(elapsed * 5.2) > 0.68;
    beaconMat.color.setHex(pulse ? 0xff7b36 : 0x561e0c);

    // Update world-anchored rotor wash dust plumes directly on terrain underneath rotors!
    const gy = groundHeightAt(flight.x, flight.z);
    if (!isOsprey) {
      centerDust.update(dt, flight.x, flight.z, gy, destroyed ? 0 : flight.washIntensity, 1.15);
    } else {
      const cosY = Math.cos(flight.yaw);
      const sinY = Math.sin(flight.yaw);
      const off = 6.9;
      centerDust.update(
        dt,
        flight.x - cosY * off,
        flight.z + sinY * off,
        groundHeightAt(flight.x - cosY * off, flight.z + sinY * off),
        destroyed ? 0 : flight.washIntensity * 0.92,
        0.95
      );
      sideDust?.update(
        dt,
        flight.x + cosY * off,
        flight.z - sinY * off,
        groundHeightAt(flight.x + cosY * off, flight.z - sinY * off),
        destroyed ? 0 : flight.washIntensity * 0.92,
        0.95
      );
    }
  };

  syncTransforms();

  const instance: FlyableHelicopterInstance = {
    isHelicopter: true,
    heliKind: config.kind,
    displayName: isOsprey ? 'V-22 OSPREY' : 'UH-60 BLACK HAWK',
    id: config.id,
    root,
    cockpitCamMount,
    chaseCamTarget,
    mgMuzzles,
    rocketHardpoints,
    position,
    velocity,
    get yaw() {
      return flight.yaw;
    },
    get pitch() {
      return flight.pitch;
    },
    get roll() {
      return flight.roll;
    },
    get speed() {
      return flight.speed;
    },
    throttle: 0,
    gearDown: true,
    gearDeploy: 1,
    rocketsLeft: isOsprey ? 0 : 12,
    maxRockets: isOsprey ? 0 : 12,
    selectedMissileType,
    aim9xLeft: 0,
    maxAim9x: 0,
    agm65Left: isOsprey ? 0 : 2,
    maxAgm65: isOsprey ? 0 : 2,
    flaresLeft: 12,
    maxFlares: 12,
    flareRefillSecondsLeft: 0,
    mgCooldown: 0,
    nextMgIdx: 0,
    rocketReloadTimer: 0,
    get isGrounded() {
      return flight.isGrounded;
    },
    get isManned() {
      return isManned;
    },
    get fuelPct() {
      return 100;
    },
    get isStalling() {
      return false;
    },
    get isOutOfAirspace() {
      return Math.abs(flight.x) > 1250 || Math.abs(flight.z) > 1250;
    },
    get isRefueling() {
      return false;
    },
    homeX: config.homeX,
    homeZ: config.homeZ,
    homeYaw: config.homeYaw,
    colliderBox,

    update: (input: P40FlightInput) => {
      if (destroyed) {
        centerDust.update(input.delta, flight.x, flight.z, groundHeightAt(flight.x, flight.z), 0);
        sideDust?.update(input.delta, flight.x, flight.z, groundHeightAt(flight.x, flight.z), 0);
        return;
      }
      isManned = input.isPlayerControlled;
      pilotMount.visible = !destroyed && isManned && input.cameraMode !== 'cockpit';
      instance.throttle = input.isPlayerControlled ? input.throttle : 0;
      if (instance.mgCooldown > 0) instance.mgCooldown = Math.max(0, instance.mgCooldown - input.delta);
      if (instance.rocketReloadTimer > 0) {
        instance.rocketReloadTimer = Math.max(0, instance.rocketReloadTimer - input.delta);
      }

      const groundY = groundHeightAt(flight.x, flight.z);
      const res = stepHelicopterPhysics(flight, spec, {
        delta: input.delta,
        throttle: input.throttle,
        pitchInput: input.pitchInput,
        rollInput: input.rollInput,
        isPlayerControlled: input.isPlayerControlled,
        groundY,
      });

      syncTransforms();
      updateRotorVisuals(input.delta, input.elapsed);

      if (res.touchedDown && input.onTouchdown) {
        input.onTouchdown(res.touchdownSpeedMs);
      }
      if (res.crashed && input.onCrash) {
        input.onCrash(position.clone());
      }
    },

    applyRemoteState: (state) => {
      const a = 1 - Math.exp(-10 * Math.min(Math.max(state.delta, 0.01), 0.1));
      flight.x += (state.x - flight.x) * a;
      flight.y += (state.y - flight.y) * a;
      flight.z += (state.z - flight.z) * a;
      flight.yaw = state.yaw;
      flight.pitch = state.pitch;
      flight.roll = state.roll;
      flight.speed = state.speed;
      isManned = state.manned;
      pilotMount.visible = !destroyed && isManned;
      const remoteRunning = state.manned && state.throttle > 0.01;
      flight.rotorRpm += ((remoteRunning ? Math.max(0.65, 0.6 + state.throttle * 0.4) : 0) - flight.rotorRpm) * a;
      if (!remoteRunning && flight.rotorRpm < 0.008) flight.rotorRpm = 0;
      flight.altitudeAgl = Math.max(0, flight.y - groundHeightAt(flight.x, flight.z));
      flight.washIntensity = remoteRunning
        ? Math.max(0, Math.min(1, flight.rotorRpm * flight.rotorRpm * (1 - flight.altitudeAgl / 25)))
        : 0;
      syncTransforms();
      updateRotorVisuals(state.delta, performance.now() * 0.001);
    },

    setDestroyedState: (next) => {
      destroyed = next;
      root.visible = !next;
      if (next) {
        pilotMount.visible = false;
        flight.rotorRpm = 0;
        flight.washIntensity = 0;
        centerDust.reset();
        sideDust?.reset();
      }
    },

    toggleMissileType: () => {
      selectedMissileType = selectedMissileType === 'agm65' ? 'aim9x' : 'agm65';
      instance.selectedMissileType = selectedMissileType;
      return selectedMissileType;
    },

    consumeGuidedMissile: () => {
      if (instance.agm65Left <= 0) return null;
      instance.agm65Left--;
      root.updateMatrixWorld(true);
      rocketHardpoints[0].getWorldPosition(_originTmp);
      _dirTmp.set(0, 0, -1).applyQuaternion(root.quaternion).normalize();
      return { origin: _originTmp.clone(), dir: _dirTmp.clone() };
    },

    consumeRocket: () => {
      if (instance.rocketsLeft <= 0 || instance.rocketReloadTimer > 0) return null;
      instance.rocketsLeft--;
      instance.rocketReloadTimer = 0.22;
      root.updateMatrixWorld(true);
      const hp = rocketHardpoints[instance.rocketsLeft % 2];
      hp.getWorldPosition(_originTmp);
      _dirTmp.set(0, 0, -1).applyQuaternion(root.quaternion).normalize();
      return { origin: _originTmp.clone(), dir: _dirTmp.clone() };
    },

    consumeMgRound: () => {
      if (isOsprey || instance.mgCooldown > 0) return null;
      instance.mgCooldown = 0.085;
      const m = mgMuzzles[instance.nextMgIdx % mgMuzzles.length];
      instance.nextMgIdx++;
      root.updateMatrixWorld(true);
      m.getWorldPosition(_originTmp);
      _dirTmp.set(0, 0, -1).applyQuaternion(root.quaternion).normalize();
      return { origin: _originTmp.clone(), dir: _dirTmp.clone() };
    },

    consumeFlareSalvo: (consume = true) => {
      if (instance.flaresLeft < 2) return null;
      if (consume) instance.flaresLeft -= 2;
      root.updateMatrixWorld(true);
      const rightDir = new THREE.Vector3(1, 0, 0).applyQuaternion(root.quaternion);
      const upDir = new THREE.Vector3(0, 1, 0).applyQuaternion(root.quaternion);
      const aftDir = new THREE.Vector3(0, -0.25, 1).applyQuaternion(root.quaternion).normalize();
      return {
        leftOrigin: position.clone().addScaledVector(rightDir, -1.8).addScaledVector(upDir, 1.4),
        rightOrigin: position.clone().addScaledVector(rightDir, 1.8).addScaledVector(upDir, 1.4),
        aftDir,
        rightDir,
        upDir,
        carrierVel: velocity.clone(),
      };
    },

    stopImmediately: () => {
      isManned = false;
      pilotMount.visible = false;
      instance.throttle = 0;
      flight.vx = 0;
      flight.vy = 0;
      flight.vz = 0;
      flight.yawRate = 0;
      flight.pitch = 0;
      flight.roll = 0;
      flight.speed = 0;
      syncTransforms();
    },

    resetToHome: () => {
      destroyed = false;
      isManned = false;
      pilotMount.visible = false;
      root.visible = true;
      flight.x = config.homeX;
      flight.z = config.homeZ;
      flight.y = groundHeightAt(config.homeX, config.homeZ);
      flight.yaw = config.homeYaw;
      flight.pitch = 0;
      flight.roll = 0;
      flight.vx = 0;
      flight.vy = 0;
      flight.vz = 0;
      flight.yawRate = 0;
      flight.rotorRpm = 0;
      flight.nacelleTiltRad = 0;
      flight.washIntensity = 0;
      flight.isGrounded = true;
      flight.speed = 0;
      flight.altitudeAgl = 0;
      instance.throttle = 0;
      instance.rocketsLeft = isOsprey ? 0 : 12;
      instance.agm65Left = isOsprey ? 0 : 2;
      instance.flaresLeft = 12;
      centerDust.reset();
      sideDust?.reset();
      syncTransforms();
    },

    dispose: () => {
      disposed = true;
      config.dustParent.remove(centerDust.root);
      centerDust.dispose();
      if (sideDust) {
        config.dustParent.remove(sideDust.root);
        sideDust.dispose();
      }
      if (glbHandle) {
        root.remove(glbHandle.group);
        glbHandle.dispose();
        glbHandle = null;
      }
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      texs.forEach((t) => t.dispose());
    },
  };

  return instance;
}
