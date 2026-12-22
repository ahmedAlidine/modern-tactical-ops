/**
 * Pure math helpers and GLSL shaders for Squad-style 3D transparent
 * spherical/dome explosion shockwaves (single instanced draw call).
 */

export interface ShockwaveParams {
  startRadius: number;
  maxRadius: number;
  maxAge: number;
  strength: number;
  centerYOffset: number;
}

export interface ShockwaveFrameSample {
  progress: number;
  radius: number;
  strength: number;
  active: boolean;
}

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

/**
 * Physical air-blast sizing from spawnExplosion scale.
 * Scale examples in game:
 * - 0.72: AC-130 25mm autocannon
 * - 1.00: RPG-7 / tank shell
 * - 1.45–1.60: vehicle destruction
 * - 1.95: AC-130 40mm
 * - 2.00–2.75: Javelin / AIM-9X / AGM-65
 * - 3.40: FPV kamikaze drone
 * - 4.25–4.50: AC-130 105mm / aircraft crash
 */
export function computeShockwaveParams(rawScale: number): ShockwaveParams {
  const sc = Number.isFinite(rawScale) ? Math.max(0.65, Math.min(5.0, rawScale)) : 1.0;

  if (sc < 0.85) {
    return {
      startRadius: 0.45,
      maxRadius: Math.max(5.2, sc * 8.2),
      maxAge: 0.34,
      strength: 0.78,
      centerYOffset: 0.25,
    };
  }

  const maxRadius = Math.min(52, Math.max(13.5, sc * 11.4));
  const maxAge = Math.min(0.98, 0.46 + sc * 0.11);
  const strength = Math.min(1.0, 0.82 + sc * 0.045);

  return {
    startRadius: Math.max(0.75, sc * 0.65),
    maxRadius,
    maxAge,
    strength,
    centerYOffset: 0.2 + sc * 0.14,
  };
}

/**
 * Sedov-Taylor-inspired rapid-burst, smooth-deceleration expansion curve
 * for a spherical 3D pressure wave.
 */
export function sampleShockwaveFrame(
  age: number,
  maxAge: number,
  startRadius: number,
  maxRadius: number,
  baseStrength: number
): ShockwaveFrameSample {
  if (!Number.isFinite(age) || !Number.isFinite(maxAge) || maxAge <= 0 || age >= maxAge) {
    return { progress: 1, radius: 0, strength: 0, active: false };
  }
  const progress = clamp01(age / maxAge);
  // Rapid supersonic initial expansion that visibly decelerates as pressure drops
  const eased = 1 - Math.pow(1 - progress, 3.25);
  const radius = startRadius + (maxRadius - startRadius) * eased;
  return {
    progress,
    radius,
    strength: clamp01(baseStrength),
    active: true,
  };
}

/**
 * Vertex shader for instanced 3D transparent spherical shockwave shells.
 * Uses per-instance attributes (aProgress, aStrength, aSeed) for 1-draw-call batching.
 */
export const SHOCKWAVE_SPHERE_VERTEX_SHADER = /* glsl */ `
attribute float aProgress;
attribute float aStrength;
attribute float aSeed;

varying float vProgress;
varying float vStrength;
varying float vSeed;
varying vec3 vWorldNormal;
varying vec3 vWorldPos;
varying vec3 vLocalDir;

void main() {
  vProgress = aProgress;
  vStrength = aStrength;
  vSeed = aSeed;
  vLocalDir = normalize(position);

  vec4 worldPos = modelMatrix * instanceMatrix * vec4(position, 1.0);
  vWorldPos = worldPos.xyz;

  vec3 rawNormal = mat3(modelMatrix) * (mat3(instanceMatrix) * normal);
  float nLen = length(rawNormal);
  vWorldNormal = nLen > 1e-5 ? rawNormal / nLen : vec3(0.0, 1.0, 0.0);

  gl_Position = projectionMatrix * viewMatrix * worldPos;
}
`;

/**
 * Fragment shader producing a Squad-style transparent 3D condensation &
 * compressed-air pressure dome:
 * - Crystal-clear center so the fireball/smoke core stays crisp inside
 * - Crisp translucent white/silver-sand outer vapor rim (readable vs sky & ground)
 * - Subtle darker inner compression band creating a refractive lens illusion
 * - Faint secondary trailing rarefaction shell
 * - Brief warm amber inner reflection during the first ~25% of detonation
 * - Soft organic supersonic air turbulence on the rim
 */
export const SHOCKWAVE_SPHERE_FRAGMENT_SHADER = /* glsl */ `
varying float vProgress;
varying float vStrength;
varying float vSeed;
varying vec3 vWorldNormal;
varying vec3 vWorldPos;
varying vec3 vLocalDir;

void main() {
  if (vProgress >= 0.999 || vStrength <= 0.001) {
    discard;
  }

  vec3 N = normalize(vWorldNormal);
  vec3 V = normalize(cameraPosition - vWorldPos);
  float ndotv = abs(dot(N, V));
  float fresnel = clamp(1.0 - ndotv, 0.0, 1.0);

  // Subtle organic air-front ripple so the pressure wave looks turbulent, not sterile
  float angA = vLocalDir.x * 7.5 + vLocalDir.y * 5.2 + vSeed * 6.28318;
  float angB = vLocalDir.z * 9.3 - vLocalDir.y * 6.1 + vProgress * 5.4 + vSeed * 11.7;
  float ripple = sin(angA + sin(angB) * 0.65) * 0.5 + 0.5;
  float fineRipple = sin(vLocalDir.x * 16.0 - vLocalDir.z * 14.0 + vProgress * 9.0 + vSeed * 4.3) * 0.5 + 0.5;
  float airJitter = (ripple - 0.5) * 0.048 + (fineRipple - 0.5) * 0.022;
  float fJ = clamp(fresnel + airJitter, 0.0, 1.0);

  float p = clamp(vProgress, 0.0, 1.0);

  // Tightening outer condensation edge as the dome expands
  float rimStart = mix(0.46, 0.72, p);
  float outerRim = smoothstep(rimStart, 0.955, fJ);
  float razorEdge = smoothstep(mix(0.76, 0.88, p), 0.988, fJ);

  // Subtle darker refractive compression band just inside the bright leading front
  float compressBand =
    smoothstep(mix(0.28, 0.48, p), mix(0.56, 0.72, p), fJ) *
    (1.0 - smoothstep(mix(0.56, 0.72, p), mix(0.84, 0.90, p), fJ));

  // Faint secondary trailing rarefaction shell inside the primary front
  float innerPos = mix(0.32, 0.52, p);
  float innerRing =
    smoothstep(innerPos - 0.14, innerPos, fJ) *
    (1.0 - smoothstep(innerPos, innerPos + 0.13, fJ));

  // Physical snap-in and smooth dissipation
  float fadeIn = smoothstep(0.0, 0.055, p);
  float fadeOut = pow(max(0.0, 1.0 - p), 1.55);
  float env = fadeIn * fadeOut * vStrength;

  // Brief warm amber reflection from the interior fireball right after detonation
  float heat = pow(max(0.0, 1.0 - p * 3.8), 1.6);

  // Balanced desert-sky & dark-smoke legibility
  vec3 vaporColor = mix(vec3(0.95, 0.95, 0.94), vec3(0.90, 0.85, 0.77), p * 0.65);
  vec3 warmCore = vec3(1.0, 0.78, 0.48);
  vec3 rimColor = mix(vaporColor, warmCore, heat * 0.48);
  vec3 compressColor = vec3(0.20, 0.18, 0.16);
  vec3 innerColor = mix(vec3(0.92, 0.91, 0.88), warmCore, heat * 0.28);

  float rimAlpha = (outerRim * 0.36 + razorEdge * 0.38) * (0.85 + 0.25 * ripple);
  float compressAlpha = compressBand * 0.22 * (1.0 - p * 0.45);
  float innerAlpha = innerRing * 0.14 * (1.0 - p * 0.6);
  float veilAlpha = 0.025 * (1.0 - p);

  float alpha = clamp((rimAlpha + compressAlpha + innerAlpha + veilAlpha) * env, 0.0, 0.68);
  if (alpha <= 0.004) {
    discard;
  }

  vec3 weightedColor =
    rimColor * rimAlpha +
    compressColor * compressAlpha +
    innerColor * innerAlpha +
    vaporColor * veilAlpha;
  float totalW = max(1e-4, rimAlpha + compressAlpha + innerAlpha + veilAlpha);
  vec3 finalColor = weightedColor / totalW;

  gl_FragColor = vec4(finalColor, alpha);
}
`;
