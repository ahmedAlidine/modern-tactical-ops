import * as THREE from 'three';

const _cosSin = { cos: 1, sin: 0 };

function createSoftPuffTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const size = 64;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  const half = size * 0.5;
  const grad = ctx.createRadialGradient(half, half, 2, half, half, half);
  grad.addColorStop(0, 'rgba(255,255,255,0.88)');
  grad.addColorStop(0.45, 'rgba(255,255,255,0.45)');
  grad.addColorStop(0.8, 'rgba(255,255,255,0.12)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a Squad-style Blue Force Tracker (BFT) tactical GPS screen texture.
 */
export function createBftGpsTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const w = 256;
  const h = 192;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) return null;

  // Deep olive-slate backlit screen
  ctx.fillStyle = '#0c1b12';
  ctx.fillRect(0, 0, w, h);

  // Subtle tactical grid
  ctx.strokeStyle = 'rgba(74, 222, 128, 0.22)';
  ctx.lineWidth = 1;
  for (let x = 32; x < w; x += 32) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
  }
  for (let y = 32; y < h; y += 32) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }

  // Simulated MSR road & river contours
  ctx.strokeStyle = 'rgba(134, 239, 172, 0.38)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(12, h - 18);
  ctx.quadraticCurveTo(96, 118, 128, 86);
  ctx.quadraticCurveTo(164, 48, 240, 26);
  ctx.stroke();

  // Secondary cross street
  ctx.strokeStyle = 'rgba(134, 239, 172, 0.24)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(28, 42);
  ctx.lineTo(222, 152);
  ctx.stroke();

  // Compass ring centered on vehicle
  ctx.strokeStyle = 'rgba(74, 222, 128, 0.45)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(128, 96, 46, 0, Math.PI * 2);
  ctx.stroke();

  // Friendly vehicle chevron marker
  ctx.fillStyle = '#4ade80';
  ctx.beginPath();
  ctx.moveTo(128, 82);
  ctx.lineTo(138, 108);
  ctx.lineTo(128, 102);
  ctx.lineTo(118, 108);
  ctx.closePath();
  ctx.fill();

  // Objective & waypoint diamonds
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 2;
  ctx.strokeRect(182, 38, 12, 12);
  ctx.fillStyle = 'rgba(56, 189, 248, 0.85)';
  ctx.font = 'bold 10px monospace';
  ctx.fillText('OBJ ALPHA', 158, 32);

  // Header & coordinates bar
  ctx.fillStyle = 'rgba(16, 42, 24, 0.92)';
  ctx.fillRect(0, 0, w, 20);
  ctx.fillRect(0, h - 22, w, 22);
  ctx.fillStyle = '#86efac';
  ctx.font = 'bold 11px monospace';
  ctx.fillText('BFT-GPS  N 004°', 8, 14);
  ctx.fillText('38S MC 4481 7920', 8, h - 7);
  ctx.fillStyle = '#fbbf24';
  ctx.fillText('LINK OK', w - 58, 14);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates an M1A2 Abrams Gunner FCS / Laser Rangefinder console panel texture.
 */
export function createAbramsFcsTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const w = 256;
  const h = 128;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#07140b';
  ctx.fillRect(0, 0, w, h);

  // Inner bezel border
  ctx.strokeStyle = 'rgba(74, 222, 128, 0.55)';
  ctx.lineWidth = 2;
  ctx.strokeRect(5, 5, w - 10, h - 10);

  // Horizontal divider
  ctx.strokeStyle = 'rgba(74, 222, 128, 0.35)';
  ctx.beginPath();
  ctx.moveTo(8, 52);
  ctx.lineTo(w - 8, 52);
  ctx.stroke();

  // Rangefinder & stabilization text
  ctx.fillStyle = '#4ade80';
  ctx.font = 'bold 20px monospace';
  ctx.fillText('LRF: ----M', 16, 34);

  ctx.fillStyle = '#86efac';
  ctx.font = 'bold 12px monospace';
  ctx.fillText('STAB ON', 178, 24);
  ctx.fillStyle = '#fbbf24';
  ctx.fillText('120MM RDY', 170, 42);

  // Ammo row
  ctx.fillStyle = 'rgba(74, 222, 128, 0.24)';
  ctx.fillRect(14, 64, 78, 24);
  ctx.strokeStyle = '#4ade80';
  ctx.strokeRect(14, 64, 78, 24);
  ctx.fillStyle = '#bbf7d0';
  ctx.font = 'bold 13px monospace';
  ctx.fillText('M829A4', 26, 80);

  ctx.fillStyle = 'rgba(134, 239, 172, 0.55)';
  ctx.fillText('HEAT', 112, 80);
  ctx.fillText('COAX 7.62', 164, 80);

  // Bottom bar
  ctx.fillStyle = '#22c55e';
  ctx.fillRect(14, 98, 228, 6);
  ctx.fillStyle = '#86efac';
  ctx.font = '10px monospace';
  ctx.fillText('GPS DAY/THERMAL  ·  FCS AUTO-LEAD', 24, 117);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a subtle dusty glass edge overlay with wiped crescent arcs for windshields.
 */
export function createDustyGlassEdgeTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const w = 256;
  const h = 160;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) return null;

  ctx.clearRect(0, 0, w, h);

  // Soft desert dust band around edges (transparent in center)
  const edgeGrad = ctx.createRadialGradient(w * 0.5, h * 0.52, h * 0.28, w * 0.5, h * 0.52, w * 0.58);
  edgeGrad.addColorStop(0, 'rgba(196, 170, 128, 0.0)');
  edgeGrad.addColorStop(0.68, 'rgba(196, 170, 128, 0.08)');
  edgeGrad.addColorStop(1, 'rgba(182, 152, 108, 0.34)');
  ctx.fillStyle = edgeGrad;
  ctx.fillRect(0, 0, w, h);

  // Subtle wiped arc where wipers cleared the dust
  ctx.globalCompositeOperation = 'destination-out';
  ctx.beginPath();
  ctx.arc(w * 0.5, h * 0.1, h * 0.85, 0.25 * Math.PI, 0.75 * Math.PI);
  ctx.fillStyle = 'rgba(0,0,0,0.65)';
  ctx.fill();
  ctx.globalCompositeOperation = 'source-over';

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export interface WhipAntennaHandle {
  group: THREE.Group;
  update: (
    dt: number,
    elapsed: number,
    accel: number,
    lateralTurn: number,
    speed: number
  ) => void;
}

/**
 * Builds a military spring-mounted tall whip radio antenna that sways dynamically.
 */
export function createWhipAntenna(
  height: number,
  radius: number,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  baseMat: THREE.Material,
  whipMat: THREE.Material,
  phaseOffset = 0
): WhipAntennaHandle {
  const group = new THREE.Group();

  const springBase = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(radius * 2.8, radius * 3.4, 0.14, 8)),
    baseMat
  );
  springBase.position.y = 0.07;
  group.add(springBase);

  const swayPivot = new THREE.Group();
  swayPivot.position.y = 0.14;
  group.add(swayPivot);

  const lowerMast = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(radius * 0.85, radius * 1.35, height * 0.52, 6)),
    whipMat
  );
  lowerMast.position.y = height * 0.26;
  swayPivot.add(lowerMast);

  const tipPivot = new THREE.Group();
  tipPivot.position.y = height * 0.52;
  swayPivot.add(tipPivot);

  const upperWhip = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(radius * 0.35, radius * 0.82, height * 0.48, 6)),
    whipMat
  );
  upperWhip.position.y = height * 0.24;
  tipPivot.add(upperWhip);

  const tipCap = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(radius * 1.4, 6, 6)),
    baseMat
  );
  tipCap.position.y = height * 0.48;
  tipPivot.add(tipCap);

  let pitch = 0;
  let roll = 0;

  return {
    group,
    update(dt, elapsed, accel, lateralTurn, speed) {
      const aeroBend = THREE.MathUtils.clamp(speed * 0.015, -0.18, 0.36);
      const vib = (Math.abs(speed) > 0.5 ? 0.032 : 0.012) * Math.sin(elapsed * 11.5 + phaseOffset);
      const targetPitch = THREE.MathUtils.clamp(aeroBend + accel * 0.035 + vib, -0.45, 0.62);
      const targetRoll = THREE.MathUtils.clamp(
        -lateralTurn * 0.26 + Math.cos(elapsed * 8.2 + phaseOffset) * 0.015,
        -0.45,
        0.45
      );
      pitch = THREE.MathUtils.damp(pitch, targetPitch, 7.5, dt);
      roll = THREE.MathUtils.damp(roll, targetRoll, 7.5, dt);
      swayPivot.rotation.set(pitch, 0, roll);
      tipPivot.rotation.set(pitch * 0.65, 0, roll * 0.65);
    },
  };
}

/**
 * Creates a compact military exterior stowage rack cluster (jerrycans, ammo boxes, rolled tarp).
 */
export function createStowagePack(
  variant: 'humvee' | 'tank' | 'truck',
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  oliveMat: THREE.Material,
  darkOliveMat: THREE.Material,
  gunmetalMat: THREE.Material,
  tarpMat: THREE.Material
): THREE.Group {
  const g = new THREE.Group();

  const addJerrycan = (x: number, y: number, z: number, rotY = 0, mat = darkOliveMat) => {
    const can = new THREE.Group();
    can.position.set(x, y, z);
    can.rotation.y = rotY;
    const body = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.18, 0.44, 0.34)),
      mat
    );
    body.position.y = 0.22;
    const handle = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.12, 0.06, 0.2)),
      gunmetalMat
    );
    handle.position.y = 0.47;
    can.add(body, handle);
    g.add(can);
  };

  const addAmmoBox = (x: number, y: number, z: number, w = 0.34, h = 0.22, d = 0.18) => {
    const box = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(w, h, d)),
      oliveMat
    );
    box.position.set(x, y + h * 0.5, z);
    g.add(box);
  };

  const addRolledTarp = (x: number, y: number, z: number, len = 0.92, r = 0.13) => {
    const roll = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(r, r, len, 10)),
      tarpMat
    );
    roll.rotation.z = Math.PI / 2;
    roll.position.set(x, y + r, z);
    g.add(roll);
    for (const sx of [-len * 0.28, len * 0.28]) {
      const strap = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(r + 0.008, r + 0.008, 0.04, 10)),
        gunmetalMat
      );
      strap.rotation.z = Math.PI / 2;
      strap.position.set(x + sx, y + r, z);
      g.add(strap);
    }
  };

  if (variant === 'tank') {
    // Bustle rack rear rails + stowage
    const rackFloor = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(2.38, 0.05, 0.62)),
      gunmetalMat
    );
    rackFloor.position.set(0, 0, 0);
    g.add(rackFloor);

    const railBack = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(2.38, 0.38, 0.05)),
      gunmetalMat
    );
    railBack.position.set(0, 0.21, 0.3);
    g.add(railBack);

    addRolledTarp(-0.55, 0.03, 0.04, 1.05, 0.16);
    addJerrycan(0.32, 0.03, 0.02, 0.08, darkOliveMat);
    addJerrycan(0.56, 0.03, 0.02, -0.05, oliveMat);
    addAmmoBox(0.88, 0.03, 0.02, 0.36, 0.26, 0.28);
    addAmmoBox(-0.88, 0.03, -0.05, 0.34, 0.24, 0.24);
  } else if (variant === 'truck') {
    addRolledTarp(-0.42, 0, 0, 1.12, 0.18);
    addJerrycan(0.45, 0, 0, 0.12, darkOliveMat);
    addJerrycan(0.7, 0, 0, -0.04, darkOliveMat);
    addAmmoBox(0.95, 0, 0, 0.28, 0.28, 0.32);
  } else {
    // Humvee rear cargo stowage cluster
    addRolledTarp(0, 0, 0.14, 0.96, 0.13);
    addJerrycan(-0.58, 0, -0.05, 0.1, darkOliveMat);
    addAmmoBox(0.52, 0, -0.08, 0.38, 0.22, 0.24);
  }

  return g;
}

export interface VehicleDustSystemHandle {
  points: THREE.Points;
  update: (
    dt: number,
    worldPos: THREE.Vector3,
    yaw: number,
    speed: number,
    throttleInput: number,
    isManned: boolean,
    isOffRoad: boolean
  ) => void;
  reset: () => void;
  dispose: () => void;
}

/**
 * Zero-allocation world-trailing desert dust plumes (wheels/tracks) & diesel exhaust puffs.
 * Stored in world coordinates and converted to root-local each frame so particles trail naturally.
 */
export function createVehicleDustAndExhaustSystem(config: {
  dustEmitters: ReadonlyArray<[number, number, number]>;
  exhaustEmitters: ReadonlyArray<[number, number, number]>;
  dustSize: number;
  maxParticles?: number;
}): VehicleDustSystemHandle {
  const maxParticles = config.maxParticles ?? 40;
  const positions = new Float32Array(maxParticles * 3);
  const colors = new Float32Array(maxParticles * 3);
  const worldX = new Float32Array(maxParticles);
  const worldY = new Float32Array(maxParticles);
  const worldZ = new Float32Array(maxParticles);
  const velX = new Float32Array(maxParticles);
  const velY = new Float32Array(maxParticles);
  const velZ = new Float32Array(maxParticles);
  const age = new Float32Array(maxParticles);
  const life = new Float32Array(maxParticles);
  const isExhaustArr = new Uint8Array(maxParticles);

  for (let i = 0; i < maxParticles; i++) {
    positions[i * 3 + 1] = -9999;
    life[i] = 0;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const puffTex = createSoftPuffTexture();
  const mat = new THREE.PointsMaterial({
    size: config.dustSize,
    map: puffTex ?? undefined,
    transparent: true,
    opacity: 0.34,
    vertexColors: true,
    depthWrite: false,
    sizeAttenuation: true,
  });

  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;

  let cursor = 0;
  let dustTimer = 0;
  let exhaustTimer = 0;

  const spawn = (
    emitter: readonly [number, number, number],
    vehiclePos: THREE.Vector3,
    cosY: number,
    sinY: number,
    isExhaust: boolean,
    speed: number
  ) => {
    const idx = cursor;
    cursor = (cursor + 1) % maxParticles;
    const lx = emitter[0];
    const ly = emitter[1];
    const lz = emitter[2];
    worldX[idx] = vehiclePos.x + lx * cosY + lz * sinY + (Math.random() - 0.5) * 0.25;
    worldY[idx] = vehiclePos.y + ly;
    worldZ[idx] = vehiclePos.z - lx * sinY + lz * cosY + (Math.random() - 0.5) * 0.25;

    if (isExhaust) {
      velX[idx] = (Math.random() - 0.5) * 0.35;
      velY[idx] = 0.85 + Math.random() * 0.55;
      velZ[idx] = (Math.random() - 0.5) * 0.35;
      life[idx] = 0.65 + Math.random() * 0.45;
      isExhaustArr[idx] = 1;
    } else {
      const kick = Math.min(2.2, Math.abs(speed) * 0.14);
      velX[idx] = sinY * kick + (Math.random() - 0.5) * 0.7;
      velY[idx] = 0.55 + Math.random() * 0.65 + kick * 0.25;
      velZ[idx] = cosY * kick + (Math.random() - 0.5) * 0.7;
      life[idx] = 0.75 + Math.random() * 0.55;
      isExhaustArr[idx] = 0;
    }
    age[idx] = 0;
  };

  const reset = () => {
    for (let i = 0; i < maxParticles; i++) {
      life[i] = 0;
      age[i] = 0;
      positions[i * 3 + 1] = -9999;
    }
    geo.attributes.position.needsUpdate = true;
    geo.attributes.color.needsUpdate = true;
  };

  return {
    points,
    update(dt, worldPos, yaw, speed, throttleInput, isManned, isOffRoad) {
      _cosSin.cos = Math.cos(yaw);
      _cosSin.sin = Math.sin(yaw);
      const cosY = _cosSin.cos;
      const sinY = _cosSin.sin;

      // Spawn wheel/track dust plumes while moving
      const absSpeed = Math.abs(speed);
      if (absSpeed > 1.35 && config.dustEmitters.length > 0) {
        const rate = (isOffRoad ? 14 : 5.5) * THREE.MathUtils.clamp(absSpeed / 10, 0.35, 1.5);
        dustTimer += dt * rate;
        if (dustTimer >= 1) {
          dustTimer -= Math.floor(dustTimer);
          const em = config.dustEmitters[Math.floor(Math.random() * config.dustEmitters.length)];
          spawn(em, worldPos, cosY, sinY, false, speed);
        }
      }

      // Spawn exhaust puffs when manned or under throttle
      if ((isManned || absSpeed > 0.4) && config.exhaustEmitters.length > 0) {
        const exRate = 3.2 + throttleInput * 5.8;
        exhaustTimer += dt * exRate;
        if (exhaustTimer >= 1) {
          exhaustTimer -= Math.floor(exhaustTimer);
          const em = config.exhaustEmitters[Math.floor(Math.random() * config.exhaustEmitters.length)];
          spawn(em, worldPos, cosY, sinY, true, speed);
        }
      }

      let anyDirty = false;
      for (let i = 0; i < maxParticles; i++) {
        const l = life[i];
        if (l <= 0) continue;
        anyDirty = true;
        age[i] += dt;
        const a = age[i];
        if (a >= l) {
          life[i] = 0;
          positions[i * 3 + 1] = -9999;
          continue;
        }
        worldX[i] += velX[i] * dt;
        worldY[i] += velY[i] * dt;
        worldZ[i] += velZ[i] * dt;
        velY[i] *= Math.exp(-1.8 * dt);

        // Convert world pos -> vehicle root-local pos (inverse Y rotation)
        const dx = worldX[i] - worldPos.x;
        const dy = worldY[i] - worldPos.y;
        const dz = worldZ[i] - worldPos.z;
        positions[i * 3] = dx * cosY - dz * sinY;
        positions[i * 3 + 1] = dy;
        positions[i * 3 + 2] = dx * sinY + dz * cosY;

        const fade = 1 - a / l;
        if (isExhaustArr[i] === 1) {
          colors[i * 3] = 0.24 * fade;
          colors[i * 3 + 1] = 0.23 * fade;
          colors[i * 3 + 2] = 0.21 * fade;
        } else {
          // Warm desert sand plume
          colors[i * 3] = 0.78 * fade;
          colors[i * 3 + 1] = 0.67 * fade;
          colors[i * 3 + 2] = 0.49 * fade;
        }
      }

      if (anyDirty) {
        geo.attributes.position.needsUpdate = true;
        geo.attributes.color.needsUpdate = true;
      }
    },
    reset,
    dispose() {
      geo.dispose();
      mat.dispose();
      puffTex?.dispose();
    },
  };
}
