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
  // Low-angled harsh Middle Eastern desert sun matching Squad (Fallujah / Mutaha)
  sunPosition: { x: 120, y: 160, z: 80 },
  sunLightColor: 0xfff1d6,
  sunLightIntensity: 2.2,
  // Soft warm-neutral atmospheric fill so shaded concrete facades remain readable
  skyFillPosition: { x: -85, y: 95, z: -60 },
  skyFillColor: 0xd0c6b4,
  skyFillIntensity: 0.24,
  hemiSkyColor: 0xb5c7d3,
  hemiGroundColor: 0xb89f78,
  hemiIntensity: 0.85,
  horizonColor: 0xd8c7a8,
  midSkyColor: 0xb7b9ab,
  zenithColor: 0x8ca6bd,
  fogColor: 0xd8c7a8,
  fogDensity: 0.0022,
  fogNear: 300,
  fogFar: 1100,
  toneMappingExposure: 1.05,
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
