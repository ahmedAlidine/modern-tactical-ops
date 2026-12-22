import { GroundVehicleKind } from '../types/controls';

export interface VehiclePhysicsSpec {
  readonly isTank: boolean;
  readonly maxForwardSpeed: number; // v_max (m/s)
  readonly maxReverseSpeed: number; // v_rev (m/s, negative)
  readonly accel: number; // a_acc (m/s^2)
  readonly brakeDecel: number; // a_brk (m/s^2)
  readonly idleDragBase: number; // 0.955 per 60Hz frame
  readonly steerEngageRate: number; // 4.2
  readonly steerReleaseRate: number; // 5.8
  readonly maxTurnRate: number; // 1.32 rad/s (wheeled) or 0.85 rad/s (tank)
  readonly pivotTurn: boolean;
  readonly speedSteerThreshold: number; // 6.5 m/s
  readonly highSpeedStabilityFactor: number; // 0.35
  readonly steeringWheelMaxRad: number; // 1.4 rad
  readonly frontWheelMaxRad: number; // 0.52 rad (~30 deg)
  readonly pitchSensitivity: number; // -0.0035
  readonly rollMaxRad: number; // 0.11 rad
  readonly offRoadBounceAmp: number; // 0.025
  readonly offRoadBounceFreq: number; // 2.5
  readonly wallRestitution: number; // 0.25
}

export const HUMVEE_PHYSICS_SPEC: VehiclePhysicsSpec = {
  isTank: false,
  maxForwardSpeed: 28,
  maxReverseSpeed: -10,
  accel: 13.5,
  brakeDecel: 26.0,
  idleDragBase: 0.955,
  steerEngageRate: 4.2,
  steerReleaseRate: 5.8,
  maxTurnRate: 1.32,
  pivotTurn: false,
  speedSteerThreshold: 6.5,
  highSpeedStabilityFactor: 0.35,
  steeringWheelMaxRad: 1.4,
  frontWheelMaxRad: 0.52,
  pitchSensitivity: -0.0035,
  rollMaxRad: 0.11,
  offRoadBounceAmp: 0.025,
  offRoadBounceFreq: 2.5,
  wallRestitution: 0.25,
};

export const TANK_PHYSICS_SPEC: VehiclePhysicsSpec = {
  isTank: true,
  maxForwardSpeed: 16,
  maxReverseSpeed: -7,
  accel: 7.0,
  brakeDecel: 26.0,
  idleDragBase: 0.955,
  steerEngageRate: 4.2,
  steerReleaseRate: 5.8,
  maxTurnRate: 0.85,
  pivotTurn: true,
  speedSteerThreshold: 6.5,
  highSpeedStabilityFactor: 0.35,
  steeringWheelMaxRad: 1.4,
  frontWheelMaxRad: 0.52,
  pitchSensitivity: -0.0035,
  rollMaxRad: 0.11,
  offRoadBounceAmp: 0.025,
  offRoadBounceFreq: 2.5,
  wallRestitution: 0.25,
};

export function getVehiclePhysicsSpec(kind: GroundVehicleKind): VehiclePhysicsSpec {
  return kind === 'tank' ? TANK_PHYSICS_SPEC : HUMVEE_PHYSICS_SPEC;
}

/**
 * Integrates longitudinal velocity v (m/s) using momentum, braking->reverse,
 * and 60Hz-normalized inertial friction: v *= 0.955^(dt * 60).
 */
export function stepVehicleLongitudinal(
  v: number,
  throttleInput: number,
  brakeInput: number,
  dt: number,
  spec: VehiclePhysicsSpec,
  damageSpeedScale = 1
): number {
  if (dt <= 0) return v;
  const scale = Math.max(0.35, Math.min(1, damageSpeedScale));
  const vMax = spec.maxForwardSpeed * scale;
  const vRev = spec.maxReverseSpeed * scale;
  const aAcc = spec.accel * scale;
  const aBrk = spec.brakeDecel;

  const thr = Math.max(0, Math.min(1, throttleInput));
  const brk = Math.max(0, Math.min(1, brakeInput));

  let nextV = v;
  if (brk > 0.02) {
    if (nextV > 0.2) {
      nextV = Math.max(nextV - aBrk * brk * dt, 0);
    } else {
      nextV = Math.max(nextV - aAcc * 0.7 * brk * dt, vRev);
    }
  } else if (thr > 0.02) {
    nextV = Math.min(nextV + aAcc * thr * dt, vMax);
  } else {
    nextV *= Math.pow(spec.idleDragBase, dt * 60);
    if (Math.abs(nextV) < 0.002) {
      nextV = 0;
    }
  }

  return Math.max(vRev, Math.min(vMax, nextV));
}

export interface SteeringStepResult {
  currentSteer: number;
  angularVelocity: number;
  steeringWheelRotZ: number;
  frontWheelRotY: number;
}

/**
 * Computes progressive heavy steering smoothing (currentSteer in [-1, 1]),
 * speed-linked / stability-damped angular velocity omega (or tank pivot turn),
 * and cockpit steering wheel / front wheel rotations.
 */
export function stepVehicleSteering(
  currentSteer: number,
  targetSteer: number,
  velocity: number,
  dt: number,
  spec: VehiclePhysicsSpec,
  out?: SteeringStepResult
): SteeringStepResult {
  const clampedTarget = Math.max(-1, Math.min(1, targetSteer));
  const isEngaging = Math.abs(clampedTarget) > 0.02;
  const rate = isEngaging ? spec.steerEngageRate : spec.steerReleaseRate;
  const alpha = dt > 0 ? Math.min(dt * rate, 1) : 0;
  const goal = isEngaging ? clampedTarget : 0;

  let nextSteer = currentSteer + (goal - currentSteer) * alpha;
  if (!isEngaging && Math.abs(nextSteer) < 0.0005) {
    nextSteer = 0;
  }
  nextSteer = Math.max(-1, Math.min(1, nextSteer));

  let omega = 0;
  if (spec.pivotTurn) {
    omega = -nextSteer * spec.maxTurnRate;
  } else {
    const absV = Math.abs(velocity);
    const speedFactor = Math.min(absV / spec.speedSteerThreshold, 1);
    const highSpeedStability =
      1 - spec.highSpeedStabilityFactor * Math.min(absV / spec.maxForwardSpeed, 1);
    const dirSign = velocity === 0 ? 1 : Math.sign(velocity);
    omega = -nextSteer * spec.maxTurnRate * speedFactor * highSpeedStability * dirSign;
  }

  if (omega === 0) omega = 0;

  const steeringWheelRotZ =
    nextSteer === 0 ? 0 : -nextSteer * spec.steeringWheelMaxRad;
  const frontWheelRotY =
    nextSteer === 0 ? 0 : -nextSteer * spec.frontWheelMaxRad;

  if (out) {
    out.currentSteer = nextSteer;
    out.angularVelocity = omega;
    out.steeringWheelRotZ = steeringWheelRotZ;
    out.frontWheelRotY = frontWheelRotY;
    return out;
  }

  return {
    currentSteer: nextSteer,
    angularVelocity: omega,
    steeringWheelRotZ,
    frontWheelRotY,
  };
}

export interface ChassisTiltResult {
  targetPitch: number;
  targetRoll: number;
}

/**
 * Computes physical upper-chassis target pitch and body roll:
 *   targetPitch = (dv / dt) * -0.0035
 *   targetRoll  = currentSteer * (|v| / v_max) * 0.11
 */
export function computeVehiclePitchAndRoll(
  prevV: number,
  nextV: number,
  dt: number,
  currentSteer: number,
  spec: VehiclePhysicsSpec,
  out?: ChassisTiltResult
): ChassisTiltResult {
  const dvDt = dt > 1e-6 ? (nextV - prevV) / dt : 0;
  const rawPitch = dvDt * spec.pitchSensitivity;
  const targetPitch = Math.max(-0.12, Math.min(0.12, rawPitch));
  const speedRatio = Math.min(Math.abs(nextV) / spec.maxForwardSpeed, 1);
  const targetRoll = currentSteer * speedRatio * spec.rollMaxRad;

  if (out) {
    out.targetPitch = targetPitch;
    out.targetRoll = targetRoll;
    return out;
  }
  return { targetPitch, targetRoll };
}

/**
 * Computes off-road shock-absorber suspension oscillation:
 *   Math.sin(distanceTraveled * 2.5) * 0.025 when off asphalt roads.
 */
export function computeOffRoadBounce(
  distanceTraveled: number,
  isOffRoad: boolean,
  speed: number,
  spec: VehiclePhysicsSpec
): number {
  if (!isOffRoad || Math.abs(speed) < 0.25) return 0;
  return Math.sin(distanceTraveled * spec.offRoadBounceFreq) * spec.offRoadBounceAmp;
}

export interface ElasticWallSlideResult {
  vx: number;
  vz: number;
  collidedIntoWall: boolean;
}

/**
 * Elastic wall-sliding collision response:
 * Given incoming planar velocity (vx, vz) and unit outward wall normal (nx, nz),
 * subtracts the normal component with restitution = 0.25 when moving into the wall:
 *   v_new = v - (1 + restitution) * (v · n) * n
 * Ensures vehicles slide smoothly along walls/barriers without getting wedged.
 */
export function resolveElasticWallSlide(
  vx: number,
  vz: number,
  nx: number,
  nz: number,
  restitution = HUMVEE_PHYSICS_SPEC.wallRestitution,
  out?: ElasticWallSlideResult
): ElasticWallSlideResult {
  const nLen = Math.hypot(nx, nz);
  if (nLen < 1e-6) {
    if (out) {
      out.vx = vx;
      out.vz = vz;
      out.collidedIntoWall = false;
      return out;
    }
    return { vx, vz, collidedIntoWall: false };
  }

  const unx = nx / nLen;
  const unz = nz / nLen;
  const vDotN = vx * unx + vz * unz;

  if (vDotN < 0) {
    const factor = (1 + restitution) * vDotN;
    const nvx = vx - factor * unx;
    const nvz = vz - factor * unz;
    if (out) {
      out.vx = nvx;
      out.vz = nvz;
      out.collidedIntoWall = true;
      return out;
    }
    return { vx: nvx, vz: nvz, collidedIntoWall: true };
  }

  if (out) {
    out.vx = vx;
    out.vz = vz;
    out.collidedIntoWall = false;
    return out;
  }
  return { vx, vz, collidedIntoWall: false };
}
