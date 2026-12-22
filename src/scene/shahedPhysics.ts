/**
 * Pure aerodynamic flight model, speed-coupled pusher propeller dynamics,
 * and differential delta-wing elevon / wingtip rudder actuator math for
 * the Shahed-136 loitering munition.
 *
 * Coordinate convention (Three.js 'YXZ' Euler, local forward = -Z):
 * - pitch > 0  : nose UP
 * - yaw   < 0  : turn RIGHT (nose toward +X)
 * - roll  < 0  : bank RIGHT wing down
 */

export interface ShahedFlightState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  pitch: number;
  roll: number;
  airspeed: number;
  throttle: number;       // 0..1 smoothed engine throttle
  propOmega: number;      // rad/s pusher propeller angular velocity
  propAngle: number;      // accumulated spin angle (rad)
  propBlur: number;       // 0..1 translucent motion-blur disc strength
  leftElevon: number;     // rad (positive = trailing edge UP)
  rightElevon: number;    // rad (positive = trailing edge UP)
  rudder: number;         // rad (positive = trailing edge RIGHT)
  pitchRate: number;      // rad/s
  rollRate: number;       // rad/s
  yawRate: number;        // rad/s
  aoaRad: number;         // approx angle-of-attack feel
  buffetAmp: number;      // 0..1 subtle aerodynamic airframe shake
  stallFactor: number;    // 0..1 low-speed stall hint
}

export interface ShahedControlInput {
  /** Direct turn impulse from swipe/touch drag (-1..1, + = right) */
  turnRightCmd: number;
  /** Direct pitch impulse from swipe/touch drag (-1..1, + = nose up) */
  pitchUpCmd: number;
  /** Vertical climb/dive button override (-1, 0, +1) */
  altCmd: number;
  /** Boost / full-throttle dive override */
  boost: boolean;
  /** Slow loiter / hover-lock throttle cut */
  loiter: boolean;
  /** Delta seconds */
  dt: number;
}

export const SHAHED_MIN_AIRSPEED = 11;    // m/s (~40 km/h loiter floor)
export const SHAHED_CRUISE_SPEED = 26;    // m/s (~94 km/h sustained cruise)
export const SHAHED_BOOST_SPEED = 52;     // m/s (~187 km/h full-throttle boost)
export const SHAHED_MAX_SPEED = 72;       // m/s (~259 km/h steep terminal dive)

export const SHAHED_IDLE_OMEGA = 16;      // rad/s
export const SHAHED_CRUISE_OMEGA = 54;    // rad/s
export const SHAHED_MAX_OMEGA = 132;      // rad/s

export const SHAHED_MAX_ELEVON_RAD = 0.56; // ~32°
export const SHAHED_MAX_RUDDER_RAD = 0.44; // ~25°

const GRAVITY = 9.81;

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function damp(current: number, target: number, lambda: number, dt: number): number {
  const t = 1 - Math.exp(-lambda * dt);
  return current + (target - current) * t;
}

/**
 * Create an initial Shahed-136 flight state from launch transform & speed.
 */
export function createShahedFlightState(opts: {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  pitch: number;
  roll?: number;
  throttle?: number;
}): ShahedFlightState {
  const airspeed = Math.max(SHAHED_MIN_AIRSPEED, Math.hypot(opts.vx, opts.vy, opts.vz));
  const throttle = clamp(opts.throttle ?? 0.62, 0.2, 1.0);
  const propOmega = computeTargetPropOmega(airspeed, throttle);
  return {
    x: opts.x,
    y: opts.y,
    z: opts.z,
    vx: opts.vx,
    vy: opts.vy,
    vz: opts.vz,
    yaw: opts.yaw,
    pitch: clamp(opts.pitch, -1.22, 1.05),
    roll: clamp(opts.roll ?? 0, -1.05, 1.05),
    airspeed,
    throttle,
    propOmega,
    propAngle: 0,
    propBlur: computePropBlurOpacity(propOmega),
    leftElevon: 0,
    rightElevon: 0,
    rudder: 0,
    pitchRate: 0,
    rollRate: 0,
    yawRate: 0,
    aoaRad: 0,
    buffetAmp: 0,
    stallFactor: 0,
  };
}

/**
 * Compute target rear pusher propeller angular speed (rad/s) from real airspeed and engine throttle.
 */
export function computeTargetPropOmega(airspeedMs: number, throttle: number): number {
  const speedRatio = clamp(airspeedMs / SHAHED_MAX_SPEED, 0, 1.15);
  const thr = clamp(throttle, 0, 1);
  // Blend throttle drive (engine RPM) with windmilling airflow from airspeed
  const raw =
    SHAHED_IDLE_OMEGA +
    thr * (SHAHED_CRUISE_OMEGA - SHAHED_IDLE_OMEGA + 42) +
    speedRatio * 34;
  return clamp(raw, SHAHED_IDLE_OMEGA, SHAHED_MAX_OMEGA);
}

/**
 * Compute radial motion-blur prop disc opacity (0..0.68) from current omega.
 */
export function computePropBlurOpacity(omegaRadSec: number): number {
  return clamp((omegaRadSec - 28) / (SHAHED_MAX_OMEGA - 28), 0, 1) * 0.68;
}

/**
 * Differential delta-wing elevon & coordinated wingtip rudder mixing.
 * - Pitch UP (+): both left & right elevons deflect UP (+)
 * - Bank RIGHT (+): right elevon deflects UP (+), left elevon deflects DOWN (-)
 * - Turn RIGHT (+): rudders deflect RIGHT (+)
 */
export function mixDeltaWingSurfaces(
  pitchUpCmd: number,
  bankRightCmd: number,
  turnRightCmd: number
): { leftElevon: number; rightElevon: number; rudder: number } {
  const p = clamp(pitchUpCmd, -1, 1);
  const r = clamp(bankRightCmd, -1, 1);
  const y = clamp(turnRightCmd, -1, 1);
  return {
    leftElevon: clamp(p * 0.44 - r * 0.52, -SHAHED_MAX_ELEVON_RAD, SHAHED_MAX_ELEVON_RAD),
    rightElevon: clamp(p * 0.44 + r * 0.52, -SHAHED_MAX_ELEVON_RAD, SHAHED_MAX_ELEVON_RAD),
    rudder: clamp(y * 0.42, -SHAHED_MAX_RUDDER_RAD, SHAHED_MAX_RUDDER_RAD),
  };
}

/**
 * Advance the Shahed-136 fixed-wing physics state by one frame.
 * Mutates `state` in place for zero GC overhead.
 */
export function stepShahedPhysics(
  state: ShahedFlightState,
  input: ShahedControlInput
): void {
  const dt = clamp(input.dt, 0.001, 0.05);
  const turnCmd = clamp(input.turnRightCmd, -1, 1);
  const pitchCmd = clamp(input.pitchUpCmd, -1, 1);
  const altCmd = clamp(input.altCmd, -1, 1);

  // 1. Engine throttle spool-up / spool-down
  const targetThrottle = input.loiter ? 0.24 : input.boost ? 1.0 : 0.62;
  state.throttle = damp(state.throttle, targetThrottle, input.boost ? 4.5 : 3.2, dt);

  // 2. Angular dynamics: inertia-damped pitch, banking roll, and coordinated bank-turn yaw
  const speedRatio = clamp(state.airspeed / SHAHED_CRUISE_SPEED, 0.45, 1.85);
  const controlAuthority = clamp(0.65 + 0.35 * speedRatio, 0.65, 1.25);

  const targetPitchRate = pitchCmd * 1.48 * controlAuthority;
  state.pitchRate = damp(state.pitchRate, targetPitchRate, 9.5, dt);
  state.pitch = clamp(state.pitch + state.pitchRate * dt, -1.22, 1.05);

  // Banking target proportional to turn input (right turn -> negative roll)
  const targetRoll = -turnCmd * 0.78;
  const rollResponsiveness = Math.abs(turnCmd) > 0.02 ? 7.2 : 4.2; // gentle auto-level when released
  const prevRoll = state.roll;
  state.roll = damp(state.roll, targetRoll, rollResponsiveness, dt);
  state.rollRate = clamp((state.roll - prevRoll) / dt, -5, 5);

  // Coordinated yaw turn: combines direct rudder authority + real wing-bank lift component
  const directYawRate = -turnCmd * 1.32 * controlAuthority;
  const bankYawRate = Math.sin(state.roll) * 0.85 * clamp(SHAHED_CRUISE_SPEED / Math.max(12, state.airspeed), 0.55, 1.25);
  const targetYawRate = directYawRate + bankYawRate;
  state.yawRate = damp(state.yawRate, targetYawRate, 8.2, dt);
  state.yaw += state.yawRate * dt;

  // 3. Forward nose direction vector from YXZ Euler (local forward = -Z)
  const cp = Math.cos(state.pitch);
  const sp = Math.sin(state.pitch);
  const cy = Math.cos(state.yaw);
  const sy = Math.sin(state.yaw);
  const fwdX = -sy * cp;
  const fwdY = sp;
  const fwdZ = -cy * cp;

  // 4. Thrust, aerodynamic quadratic drag, and gravity energy transfer (dive accelerates, climb bleeds)
  const cruiseDragCoeff = 0.0145;
  const targetThrustSpeed = input.loiter
    ? SHAHED_MIN_AIRSPEED
    : input.boost
      ? SHAHED_BOOST_SPEED
      : SHAHED_CRUISE_SPEED;
  const thrustAccel = cruiseDragCoeff * targetThrustSpeed * targetThrustSpeed + 0.5;
  const dragAccel = cruiseDragCoeff * state.airspeed * state.airspeed;
  // Diving (fwdY < 0) adds forward acceleration; climbing (fwdY > 0) slows the airframe
  const gravityAccel = -fwdY * GRAVITY * 1.28;
  // Subtle induced drag when banking hard or pulling high pitch rate
  const inducedDrag = (Math.abs(state.roll) * 1.8 + Math.abs(state.pitchRate) * 2.4) * (state.airspeed / SHAHED_CRUISE_SPEED);

  const netAccel = thrustAccel - dragAccel + gravityAccel - inducedDrag;
  state.airspeed = clamp(
    state.airspeed + netAccel * dt,
    SHAHED_MIN_AIRSPEED,
    SHAHED_MAX_SPEED
  );

  // 5. Velocity vector alignment (high-speed grip, slight bank drift inertia) + wing lift/sink
  const targetVx = fwdX * state.airspeed;
  const targetVy = fwdY * state.airspeed + altCmd * 13.5;
  const targetVz = fwdZ * state.airspeed;

  const stallFactor = clamp((16 - state.airspeed) / (16 - SHAHED_MIN_AIRSPEED), 0, 1);
  state.stallFactor = stallFactor;
  const sinkGravity = stallFactor * 3.8 + (input.loiter ? 0 : (1 - Math.cos(state.roll)) * 1.45);

  const aeroGrip = clamp(5.2 + speedRatio * 2.4, 5.2, 10.5);
  state.vx = damp(state.vx, targetVx, aeroGrip, dt);
  state.vy = damp(state.vy, targetVy - sinkGravity, aeroGrip * 0.95, dt);
  state.vz = damp(state.vz, targetVz, aeroGrip, dt);

  if (input.loiter && Math.abs(altCmd) < 0.05 && Math.abs(pitchCmd) < 0.05) {
    state.vy = damp(state.vy, 0, 6.0, dt);
  }

  // Integrate world position
  state.x += state.vx * dt;
  state.y += state.vy * dt;
  state.z += state.vz * dt;

  // Approximate angle-of-attack & airframe aerodynamic buffet
  state.aoaRad = clamp(state.pitchRate * 0.14 - stallFactor * 0.12, -0.35, 0.35);
  const speedNorm = clamp((state.airspeed - 20) / (SHAHED_MAX_SPEED - 20), 0, 1);
  state.buffetAmp = clamp(speedNorm * 0.65 + Math.abs(state.rollRate) * 0.08 + stallFactor * 0.35, 0, 1);

  // 6. Speed-coupled rear pusher propeller RPM & spin angle
  const targetOmega = computeTargetPropOmega(state.airspeed, state.throttle);
  state.propOmega = damp(state.propOmega, targetOmega, 6.5, dt);
  state.propAngle = (state.propAngle + state.propOmega * dt) % (Math.PI * 200);
  state.propBlur = computePropBlurOpacity(state.propOmega);

  // 7. Articulated control surface deflection (elevons + wingtip rudders) with servo damping
  const bankRightDeflection = clamp(turnCmd + -state.roll * 0.35, -1, 1);
  const pitchDeflection = clamp(pitchCmd + state.pitchRate * 0.22 + altCmd * 0.35, -1, 1);
  const mixed = mixDeltaWingSurfaces(pitchDeflection, bankRightDeflection, turnCmd);
  state.leftElevon = damp(state.leftElevon, mixed.leftElevon, 16.0, dt);
  state.rightElevon = damp(state.rightElevon, mixed.rightElevon, 16.0, dt);
  state.rudder = damp(state.rudder, mixed.rudder, 14.0, dt);
}
