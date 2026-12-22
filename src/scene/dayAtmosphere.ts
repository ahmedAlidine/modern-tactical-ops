export interface Vec3Tuple {
  x: number;
  y: number;
  z: number;
}

export interface ClearDayAtmosphereConfig {
  sunPosition: Vec3Tuple;
  sunLightColor: number;
  sunLightIntensity: number;
  skyFillPosition: Vec3Tuple;
  skyFillColor: number;
  skyFillIntensity: number;
  hemiSkyColor: number;
  hemiGroundColor: number;
  hemiIntensity: number;
  horizonColor: number;
  midSkyColor: number;
  zenithColor: number;
  fogColor: number;
  fogDensity: number;
  fogNear: number;
  fogFar: number;
  toneMappingExposure: number;
}

export const SKY_DOME_RADIUS_M = 450;
export const MAIN_CAMERA_FAR_M = 600;

export const CLEAR_DAY_ATMOSPHERE: ClearDayAtmosphereConfig = {
  // High-noon blazing desert sun nearly overhead for crisp bright daylight visibility
  sunPosition: { x: 18, y: 120, z: 24 },
  sunLightColor: 0xfff8e8,
  sunLightIntensity: 2.65,
  // Bright clear sky bounce fill so shadowed facades stay vivid and readable at noon
  skyFillPosition: { x: -45, y: 105, z: 65 },
  skyFillColor: 0xcbe2fa,
  skyFillIntensity: 0.34,
  hemiSkyColor: 0xbfe0ff,
  hemiGroundColor: 0xd0b88f,
  hemiIntensity: 1.05,
  horizonColor: 0xdbeeff,
  midSkyColor: 0x7cb8f0,
  zenithColor: 0x2f7dd1,
  fogColor: 0xdbeeff,
  fogDensity: 0.0018,
  fogNear: 340,
  fogFar: 1180,
  toneMappingExposure: 1.12,
};

export function normalizeVec3(v: Vec3Tuple): Vec3Tuple {
  const len = Math.hypot(v.x, v.y, v.z);
  if (len <= 1e-8) {
    return { x: 0, y: 1, z: 0 };
  }
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

export function computeLinearFogFactor(
  distanceMeters: number,
  fogNear: number,
  fogFar: number
): number {
  if (fogFar <= fogNear) return distanceMeters >= fogFar ? 1 : 0;
  const t = (distanceMeters - fogNear) / (fogFar - fogNear);
  return Math.max(0, Math.min(1, t));
}

export function computeExp2FogFactor(
  distanceMeters: number,
  density: number
): number {
  const d = Math.max(0, distanceMeters);
  const f = 1 - Math.exp(-(density * d) * (density * d));
  return Math.max(0, Math.min(1, f));
}
