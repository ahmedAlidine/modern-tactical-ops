export type HelicopterKind = 'blackhawk' | 'osprey';

export interface HelicopterSpec {
  kind: HelicopterKind;
  maxForwardSpeed: number; // m/s
  maxClimbRate: number; // m/s
  maxDescentRate: number; // m/s
  maxStrafeSpeed: number; // m/s
  maxYawRate: number; // rad/s
  maxPitchRad: number; // rad
  maxRollRad: number; // rad
  spoolUpRate: number; // RPM norm / s
  spoolDownRate: number; // RPM norm / s
  groundClearanceY: number; // fuselage root offset above ground
  groundEffectHeightM: number;
  rotorWashMaxAltM: number;
  isTiltrotor: boolean;
}

export const HELICOPTER_SPECS: Record<HelicopterKind, HelicopterSpec> = {
  blackhawk: {
    kind: 'blackhawk',
    maxForwardSpeed: 56,
    maxClimbRate: 14,
    maxDescentRate: 11,
    maxStrafeSpeed: 22,
    maxYawRate: 1.45,
    maxPitchRad: 0.38,
    maxRollRad: 0.56,
    spoolUpRate: 0.52,
    spoolDownRate: 0.16,
    groundClearanceY: 0,
    groundEffectHeightM: 12,
    rotorWashMaxAltM: 25,
    isTiltrotor: false,
  },
  osprey: {
    kind: 'osprey',
    maxForwardSpeed: 78,
    maxClimbRate: 16,
    maxDescentRate: 12,
    maxStrafeSpeed: 18,
    maxYawRate: 1.25,
    maxPitchRad: 0.34,
    maxRollRad: 0.5,
    spoolUpRate: 0.48,
    spoolDownRate: 0.14,
    groundClearanceY: 0,
    groundEffectHeightM: 14,
    rotorWashMaxAltM: 28,
    isTiltrotor: true,
  },
};

export interface HelicopterFlightState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  pitch: number;
  roll: number;
  yawRate: number;
  rotorRpm: number; // 0..1 normalized
  rotorAngle: number; // rad
  nacelleTiltRad: number; // 0 = vertical helicopter mode, ~1.05 = forward cruise tilt
  washIntensity: number; // 0..1 ground dust intensity
  isGrounded: boolean;
  speed: number; // m/s total speed
  altitudeAgl: number; // m above terrain
}

export interface HelicopterPhysicsInput {
  delta: number;
  throttle: number; // 0..1 collective (hover balanced at ~0.50)
  pitchInput: number; // -1 (nose down / forward) .. +1 (nose up / flare back)
  rollInput: number; // -1 (bank/turn left) .. +1 (bank/turn right)
  isPlayerControlled: boolean;
  groundY: number;
  maxAltitudeY?: number;
  worldBound?: number;
}

export function createHelicopterFlightState(params: {
  x: number;
  y: number;
  z: number;
  yaw: number;
}): HelicopterFlightState {
  return {
    x: params.x,
    y: params.y,
    z: params.z,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: params.yaw,
    pitch: 0,
    roll: 0,
    yawRate: 0,
    rotorRpm: 0,
    rotorAngle: 0,
    nacelleTiltRad: 0,
    washIntensity: 0,
    isGrounded: true,
    speed: 0,
    altitudeAgl: 0,
  };
}

/**
 * Rotor wash dust intensity grounded directly under spinning rotors:
 * Strongest on ground startup & low hover (< 10m), dissipates smoothly above 24-28m AGL.
 */
export function computeRotorWashIntensity(
  rotorRpm: number,
  altitudeAgl: number,
  maxAltM = 25
): number {
  const rpmFactor = Math.max(0, Math.min(1, rotorRpm));
  if (rpmFactor <= 0.12) return 0;
  const altClamped = Math.max(0, altitudeAgl);
  if (altClamped >= maxAltM) return 0;
  const prox = 1 - altClamped / maxAltM;
  const smoothProx = prox * prox * (3 - 2 * prox);
  const strength = Math.pow(rpmFactor, 1.85) * 1.15 * smoothProx;
  return Math.max(0, Math.min(1, strength));
}

/**
 * Smooth V-22 Osprey nacelle forward tilt angle based on forward airspeed.
 * 0 rad = vertical proprotors (takeoff/hover); up to 1.02 rad (~58 deg) in fast cruise.
 */
export function computeNacelleTiltRad(forwardSpeedMs: number): number {
  const t = Math.max(0, Math.min(1, (forwardSpeedMs - 8) / 56));
  return t * t * (3 - 2 * t) * 1.02;
}

/**
 * Advances helicopter / tiltrotor aerodynamic physics with:
 * - Spool-up / spool-down rotor inertia
 * - Collective thrust with hover balance at throttle = 0.50 & Ground Effect cushion
 * - Cyclic pitch/roll tilting & horizontal thrust acceleration
 * - Coordinated bank-to-turn yaw + lateral aerodynamic drag
 * - Smooth landing gear touchdown clamping on terrain
 */
export function stepHelicopterPhysics(
  state: HelicopterFlightState,
  spec: HelicopterSpec,
  input: HelicopterPhysicsInput
): { touchedDown: boolean; touchdownSpeedMs: number; crashed: boolean } {
  const dt = Math.min(Math.max(input.delta, 0), 0.08);
  if (dt <= 0) {
    return { touchedDown: false, touchdownSpeedMs: 0, crashed: false };
  }

  const maxAltY = input.maxAltitudeY ?? 260;
  const worldBound = input.worldBound ?? 1380;
  const throttle = Math.max(0, Math.min(1, input.throttle));
  const pitchIn = Math.max(-1, Math.min(1, input.pitchInput));
  const rollIn = Math.max(-1, Math.min(1, input.rollInput));

  // 1. Rotor RPM spool-up / spool-down inertia
  // Rotors only spin when piloted AND engine throttle is raised (> 0.01)
  const engineRunning = input.isPlayerControlled && throttle > 0.01;
  const targetRpm = engineRunning
    ? Math.max(0.62, Math.min(1.0, 0.64 + throttle * 0.36))
    : 0.0;
  const spoolRate = targetRpm > state.rotorRpm ? spec.spoolUpRate : spec.spoolDownRate;
  const rpmAlpha = 1 - Math.exp(-spoolRate * 4.5 * dt);
  state.rotorRpm += (targetRpm - state.rotorRpm) * rpmAlpha;
  if (!engineRunning && state.rotorRpm < 0.008) {
    state.rotorRpm = 0;
  }

  // Advance main rotor visual rotation angle (rad/s scales realistically with RPM)
  const maxOmega = spec.isTiltrotor ? 28 : 34;
  state.rotorAngle += state.rotorRpm * maxOmega * dt;

  const altAgl = Math.max(0, state.y - (input.groundY + spec.groundClearanceY));
  state.altitudeAgl = altAgl;

  // 2. Collective vertical thrust + Ground Effect cushion
  const groundEffect =
    altAgl < spec.groundEffectHeightM
      ? 1 + (1 - altAgl / spec.groundEffectHeightM) * 0.16
      : 1.0;

  let targetVy = 0;
  const canLift = input.isPlayerControlled && state.rotorRpm >= 0.56;
  if (!canLift) {
    // Unpowered descent or grounded spool-up
    if (!state.isGrounded) {
      state.vy -= 9.8 * 0.65 * dt;
    } else {
      state.vy = 0;
    }
  } else {
    // Collective maps smoothly: 0..0.46 descend, 0.46..0.54 stable hover, 0.54..1.0 climb!
    if (state.isGrounded && throttle < 0.52) {
      targetVy = 0;
    } else if (throttle >= 0.52) {
      const climbFrac = (throttle - 0.52) / 0.48;
      targetVy = climbFrac * spec.maxClimbRate * groundEffect * state.rotorRpm;
    } else {
      const descFrac = (0.52 - throttle) / 0.52;
      targetVy = -descFrac * spec.maxDescentRate;
    }
    const vertAlpha = 1 - Math.exp(-3.2 * dt);
    state.vy += (targetVy - state.vy) * vertAlpha;
  }

  // 3. Cyclic Attitude (Pitch & Roll) + Coordinated Bank-Turn Yaw
  const airborneFactor = state.isGrounded && targetVy <= 0.1 ? 0.0 : 1.0;
  // Positive pitchInput (pull up/back) pitches nose UP (+pitch) & slows/reverses;
  // Negative pitchInput (push forward) pitches nose DOWN (-pitch) & accelerates forward (-Z)!
  const targetPitch = canLift ? pitchIn * spec.maxPitchRad * (0.25 + 0.75 * airborneFactor) : 0;
  const targetRoll = canLift ? -rollIn * spec.maxRollRad * airborneFactor : 0;

  const attAlpha = 1 - Math.exp(-5.0 * dt);
  state.pitch += (targetPitch - state.pitch) * attAlpha;
  state.roll += (targetRoll - state.roll) * attAlpha;

  const targetYawRate =
    canLift && (airborneFactor > 0.5 || Math.abs(rollIn) > 0.1)
      ? -rollIn * spec.maxYawRate * (0.45 + 0.55 * airborneFactor)
      : 0;
  state.yawRate += (targetYawRate - state.yawRate) * (1 - Math.exp(-4.5 * dt));
  state.yaw += state.yawRate * dt;

  // 4. Local Forward/Right Horizontal Propulsion (Three.js forward is -Z)
  const sinY = Math.sin(state.yaw);
  const cosY = Math.cos(state.yaw);
  const fwdX = -sinY;
  const fwdZ = -cosY;
  const rightX = cosY;
  const rightZ = -sinY;

  const curFwdSpeed = state.vx * fwdX + state.vz * fwdZ;
  const curRightSpeed = state.vx * rightX + state.vz * rightZ;

  // Tilt thrust: pitching nose down (-pitch) accelerates forward (+curFwdSpeed)
  let nextFwd = curFwdSpeed;
  let nextRight = curRightSpeed;
  if (canLift && airborneFactor > 0.2) {
    const maxFwdAccel = spec.isTiltrotor ? 48.0 : 38.0;
    const forwardAccel = (-state.pitch / spec.maxPitchRad) * maxFwdAccel * state.rotorRpm;
    const strafeAccel = (-state.roll / spec.maxRollRad) * 12.0 * state.rotorRpm;
    nextFwd += forwardAccel * dt;
    nextRight += strafeAccel * dt;

    // Natural aerodynamic damping so releasing the stick smoothly settles to hover
    const fwdDrag = Math.exp(-0.62 * dt);
    const sideDrag = Math.exp(-1.7 * dt);
    nextFwd *= fwdDrag;
    nextRight *= sideDrag;

    nextFwd = Math.max(-spec.maxForwardSpeed * 0.35, Math.min(spec.maxForwardSpeed, nextFwd));
    nextRight = Math.max(-spec.maxStrafeSpeed, Math.min(spec.maxStrafeSpeed, nextRight));
  } else {
    // Ground rolling/skid friction
    const gDrag = Math.exp(-4.2 * dt);
    nextFwd *= gDrag;
    nextRight *= gDrag;
  }

  state.vx = fwdX * nextFwd + rightX * nextRight;
  state.vz = fwdZ * nextFwd + rightZ * nextRight;

  // 5. Integrate Position & Altitude Limits
  state.x += state.vx * dt;
  state.y += state.vy * dt;
  state.z += state.vz * dt;

  // Soft boundary containment
  if (state.x < -worldBound) {
    state.x = -worldBound;
    if (state.vx < 0) state.vx *= -0.2;
  } else if (state.x > worldBound) {
    state.x = worldBound;
    if (state.vx > 0) state.vx *= -0.2;
  }
  if (state.z < -worldBound) {
    state.z = -worldBound;
    if (state.vz < 0) state.vz *= -0.2;
  } else if (state.z > worldBound) {
    state.z = worldBound;
    if (state.vz > 0) state.vz *= -0.2;
  }
  if (state.y > maxAltY) {
    state.y = maxAltY;
    if (state.vy > 0) state.vy = 0;
  }

  // 6. Terrain Contact & Touchdown Detection
  const minY = input.groundY + spec.groundClearanceY;
  let touchedDown = false;
  let touchdownSpeedMs = 0;
  let crashed = false;

  if (state.y <= minY) {
    const impactVy = Math.abs(Math.min(0, state.vy));
    if (!state.isGrounded && impactVy > 0.6) {
      touchedDown = true;
      touchdownSpeedMs = Math.hypot(state.vx, state.vy, state.vz);
      if (impactVy > 15.5) {
        crashed = true;
      }
    }
    state.y = minY;
    state.vy = 0;
    state.isGrounded = true;
    state.altitudeAgl = 0;
  } else {
    state.isGrounded = false;
    state.altitudeAgl = state.y - minY;
  }

  // 7. V-22 Osprey Tiltrotor Nacelle Transition
  const targetNacelle = spec.isTiltrotor ? computeNacelleTiltRad(Math.max(0, nextFwd)) : 0;
  state.nacelleTiltRad += (targetNacelle - state.nacelleTiltRad) * (1 - Math.exp(-3.0 * dt));

  state.speed = Math.hypot(state.vx, state.vy, state.vz);
  state.washIntensity = computeRotorWashIntensity(
    state.rotorRpm,
    state.altitudeAgl,
    spec.rotorWashMaxAltM
  );

  return { touchedDown, touchdownSpeedMs, crashed };
}
