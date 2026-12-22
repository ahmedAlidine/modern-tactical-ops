/**
 * Pure presets, tier resolution, and curve math for the mobile-optimized
 * Object Pool + InstancedMesh vehicle & drone fuel explosions.
 */

export type VehicleExplosionTier = 'drone' | 'shahed' | 'humvee' | 'abrams' | 'f16';

export interface VehicleExplosionPreset {
  tier: VehicleExplosionTier;
  shockwaveRadius: number;
  shockwaveDuration: number;
  shockwaveStartRadius: number;
  shockwaveStrength: number;
  shockwaveYOffset: number;
  fireCount: number;
  fireDuration: number;
  fireColumnBoost: number;
  fireStartScale: number;
  fireEndScale: number;
  fireSpreadSpeed: number;
  sparkCount: number;
  sparkSpeedMin: number;
  sparkSpeedMax: number;
  sparkDuration: number;
  sparkScale: number;
  smokeCount: number;
  smokeDuration: number;
  smokeStartScale: number;
  smokeEndScale: number;
  smokeRiseSpeed: number;
  smokeSpreadSpeed: number;
  smokeOpacity: number;
}

export const VEHICLE_EXPLOSION_PRESETS: Record<VehicleExplosionTier, VehicleExplosionPreset> = {
  drone: {
    tier: 'drone',
    shockwaveRadius: 8,
    shockwaveDuration: 0.36,
    shockwaveStartRadius: 0.5,
    shockwaveStrength: 0.88,
    shockwaveYOffset: 0.35,
    fireCount: 5,
    fireDuration: 0.34,
    fireColumnBoost: 1.0,
    fireStartScale: 0.65,
    fireEndScale: 1.9,
    fireSpreadSpeed: 5.5,
    sparkCount: 12,
    sparkSpeedMin: 7,
    sparkSpeedMax: 16,
    sparkDuration: 0.55,
    sparkScale: 0.85,
    smokeCount: 5,
    smokeDuration: 1.2,
    smokeStartScale: 0.7,
    smokeEndScale: 2.3,
    smokeRiseSpeed: 2.8,
    smokeSpreadSpeed: 1.9,
    smokeOpacity: 0.5,
  },
  shahed: {
    tier: 'shahed',
    shockwaveRadius: 42,
    shockwaveDuration: 0.88,
    shockwaveStartRadius: 1.5,
    shockwaveStrength: 1.0,
    shockwaveYOffset: 1.0,
    fireCount: 22,
    fireDuration: 1.75,
    fireColumnBoost: 3.15,
    fireStartScale: 2.8,
    fireEndScale: 11.2,
    fireSpreadSpeed: 17.0,
    sparkCount: 55,
    sparkSpeedMin: 16,
    sparkSpeedMax: 40,
    sparkDuration: 1.45,
    sparkScale: 1.55,
    smokeCount: 20,
    smokeDuration: 4.2,
    smokeStartScale: 3.2,
    smokeEndScale: 15.0,
    smokeRiseSpeed: 8.5,
    smokeSpreadSpeed: 6.5,
    smokeOpacity: 0.8,
  },
  humvee: {
    tier: 'humvee',
    shockwaveRadius: 18,
    shockwaveDuration: 0.55,
    shockwaveStartRadius: 0.9,
    shockwaveStrength: 0.94,
    shockwaveYOffset: 0.55,
    fireCount: 10,
    fireDuration: 0.85,
    fireColumnBoost: 1.45,
    fireStartScale: 1.35,
    fireEndScale: 4.8,
    fireSpreadSpeed: 10.5,
    sparkCount: 20,
    sparkSpeedMin: 10,
    sparkSpeedMax: 24,
    sparkDuration: 0.88,
    sparkScale: 1.15,
    smokeCount: 10,
    smokeDuration: 2.0,
    smokeStartScale: 1.5,
    smokeEndScale: 6.2,
    smokeRiseSpeed: 5.2,
    smokeSpreadSpeed: 3.8,
    smokeOpacity: 0.68,
  },
  abrams: {
    tier: 'abrams',
    shockwaveRadius: 35,
    shockwaveDuration: 0.78,
    shockwaveStartRadius: 1.4,
    shockwaveStrength: 1.0,
    shockwaveYOffset: 0.9,
    fireCount: 18,
    fireDuration: 1.45,
    fireColumnBoost: 2.9,
    fireStartScale: 2.2,
    fireEndScale: 8.6,
    fireSpreadSpeed: 14.5,
    sparkCount: 45,
    sparkSpeedMin: 14,
    sparkSpeedMax: 34,
    sparkDuration: 1.28,
    sparkScale: 1.4,
    smokeCount: 16,
    smokeDuration: 3.5,
    smokeStartScale: 2.6,
    smokeEndScale: 12.5,
    smokeRiseSpeed: 7.5,
    smokeSpreadSpeed: 5.4,
    smokeOpacity: 0.76,
  },
  f16: {
    tier: 'f16',
    shockwaveRadius: 50,
    shockwaveDuration: 0.95,
    shockwaveStartRadius: 1.8,
    shockwaveStrength: 1.0,
    shockwaveYOffset: 1.2,
    fireCount: 24,
    fireDuration: 1.95,
    fireColumnBoost: 3.4,
    fireStartScale: 3.1,
    fireEndScale: 12.8,
    fireSpreadSpeed: 19.0,
    sparkCount: 65,
    sparkSpeedMin: 18,
    sparkSpeedMax: 44,
    sparkDuration: 1.58,
    sparkScale: 1.65,
    smokeCount: 22,
    smokeDuration: 4.5,
    smokeStartScale: 3.8,
    smokeEndScale: 17.5,
    smokeRiseSpeed: 9.2,
    smokeSpreadSpeed: 7.2,
    smokeOpacity: 0.8,
  },
};

export function resolveVehicleExplosionTier(
  kind: 'drone' | 'shahed' | 'jeep' | 'heavy' | 'aircraft' | string
): VehicleExplosionTier {
  if (kind === 'shahed') return 'shahed';
  if (kind === 'drone') return 'drone';
  if (kind === 'jeep' || kind === 'humvee') return 'humvee';
  if (kind === 'aircraft' || kind === 'f16') return 'f16';
  return 'abrams';
}

export interface RgbColor {
  r: number;
  g: number;
  b: number;
}

/**
 * Sooty Crimson Fuel Fireball color progression:
 * hot amber flash -> deep crimson fuel flame -> dark maroon -> soot black.
 */
export function sampleCrimsonFuelColor(progress: number, out: RgbColor): RgbColor {
  const t = progress <= 0 ? 0 : progress >= 1 ? 1 : progress;
  if (t < 0.12) {
    const k = t / 0.12;
    out.r = 1.0;
    out.g = 0.74 + (0.20 - 0.74) * k;
    out.b = 0.28 + (0.06 - 0.28) * k;
    return out;
  }
  if (t < 0.44) {
    const k = (t - 0.12) / 0.32;
    out.r = 1.0 + (0.62 - 1.0) * k;
    out.g = 0.20 + (0.04 - 0.20) * k;
    out.b = 0.06 + (0.03 - 0.06) * k;
    return out;
  }
  if (t < 0.74) {
    const k = (t - 0.44) / 0.30;
    out.r = 0.62 + (0.20 - 0.62) * k;
    out.g = 0.04 + (0.02 - 0.04) * k;
    out.b = 0.03 + (0.02 - 0.03) * k;
    return out;
  }
  const k = (t - 0.74) / 0.26;
  out.r = 0.20 + (0.07 - 0.20) * k;
  out.g = 0.02 + (0.06 - 0.02) * k;
  out.b = 0.02 + (0.06 - 0.02) * k;
  return out;
}

/**
 * Sooty black smoke color progression: brief faint crimson ember bounce at base,
 * then dense charcoal/black fuel soot fading out.
 */
export function sampleSootySmokeColor(progress: number, out: RgbColor): RgbColor {
  const t = progress <= 0 ? 0 : progress >= 1 ? 1 : progress;
  if (t < 0.14) {
    const k = t / 0.14;
    out.r = 0.26 + (0.09 - 0.26) * k;
    out.g = 0.08 + (0.08 - 0.08) * k;
    out.b = 0.07 + (0.08 - 0.07) * k;
    return out;
  }
  const k = (t - 0.14) / 0.86;
  const shade = 0.09 + 0.07 * k;
  out.r = shade;
  out.g = shade * 0.96;
  out.b = shade * 0.92;
  return out;
}

/**
 * Mobile-friendly low-poly Fresnel shockwave vertex shader (crisp white outer rim,
 * fully transparent interior, zero screen-copy passes).
 */
export const MOBILE_FRESNEL_SPHERE_VERTEX_SHADER = /* glsl */ `
attribute float aProgress;
attribute float aStrength;

varying float vProgress;
varying float vStrength;
varying vec3 vWorldNormal;
varying vec3 vWorldPos;

void main() {
  vProgress = aProgress;
  vStrength = aStrength;

  vec4 worldPos = modelMatrix * instanceMatrix * vec4(position, 1.0);
  vWorldPos = worldPos.xyz;

  vec3 rawNormal = mat3(modelMatrix) * (mat3(instanceMatrix) * normal);
  float nLen = length(rawNormal);
  vWorldNormal = nLen > 1e-5 ? rawNormal / nLen : vec3(0.0, 1.0, 0.0);

  gl_Position = projectionMatrix * viewMatrix * worldPos;
}
`;

/**
 * Fragment shader for crisp white-edged transparent Fresnel shockwave dome.
 */
export const MOBILE_FRESNEL_SPHERE_FRAGMENT_SHADER = /* glsl */ `
varying float vProgress;
varying float vStrength;
varying vec3 vWorldNormal;
varying vec3 vWorldPos;

void main() {
  if (vProgress >= 0.999 || vStrength <= 0.001) {
    discard;
  }

  vec3 N = normalize(vWorldNormal);
  vec3 V = normalize(cameraPosition - vWorldPos);
  float ndotv = abs(dot(N, V));
  float fresnel = clamp(1.0 - ndotv, 0.0, 1.0);

  float p = clamp(vProgress, 0.0, 1.0);

  // Clean crisp white Fresnel rim with subtle thinning over time
  float rimPower = mix(2.6, 4.4, p);
  float rim = pow(fresnel, rimPower);
  float razorEdge = smoothstep(mix(0.74, 0.86, p), 0.985, fresnel);

  // Subtle dark compressed-air inner shadow just inside the white rim for clarity vs bright sky
  float innerShade =
    smoothstep(mix(0.32, 0.50, p), mix(0.60, 0.72, p), fresnel) *
    (1.0 - smoothstep(mix(0.60, 0.72, p), 0.88, fresnel));

  float fadeIn = smoothstep(0.0, 0.05, p);
  float fadeOut = pow(max(0.0, 1.0 - p), 1.45);
  float env = fadeIn * fadeOut * vStrength;

  // Brief crimson-amber reflection from the fuel fireball inside during ignition
  float fuelGlow = pow(max(0.0, 1.0 - p * 4.2), 1.5);
  vec3 whiteRim = mix(vec3(0.98, 0.98, 0.99), vec3(1.0, 0.55, 0.30), fuelGlow * 0.42);
  vec3 shadeColor = vec3(0.14, 0.10, 0.10);

  float whiteAlpha = rim * 0.52 + razorEdge * 0.42;
  float shadeAlpha = innerShade * 0.18 * (1.0 - p * 0.5);
  float alpha = clamp((whiteAlpha + shadeAlpha) * env, 0.0, 0.72);
  if (alpha <= 0.005) {
    discard;
  }

  float totalW = max(1e-4, whiteAlpha + shadeAlpha);
  vec3 finalColor = (whiteRim * whiteAlpha + shadeColor * shadeAlpha) / totalW;

  gl_FragColor = vec4(finalColor, alpha);
}
`;
