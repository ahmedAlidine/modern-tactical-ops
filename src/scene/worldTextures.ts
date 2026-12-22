import * as THREE from 'three';

/**
 * Photorealistic GitHub World Textures + Squad-Style Stochastic Anti-Tiling Shader System.
 *
 * Uses the three uploaded seamless textures from `ahmedAlidine/game-assets`:
 *  - Ground (desert dirt, dust & pebbles): `image_e8bbc80.jpg`
 *  - Asphalt (cracked desert road with blown sand): `image_afc3921.jpg`
 *  - Concrete Wall (weathered pitted plaster/concrete): `image_a6858e5e.jpg`
 *
 * Eliminates visible wallpaper repetition across large terrains, roads, and instanced
 * buildings/walls using 2-octave irrational-angle world-space blending, macro tonal
 * variation waves, triplanar box projection (walls), wind-blown sand road edges, and
 * ground-contact dust gradients.
 */

export const GITHUB_GROUND_TEX_URL =
  'https://raw.githubusercontent.com/ahmedAlidine/game-assets/main/image_e8bbc80.jpg';
export const GITHUB_GROUND_TEX_CDN_URL =
  'https://cdn.jsdelivr.net/gh/ahmedAlidine/game-assets@main/image_e8bbc80.jpg';

export const GITHUB_ASPHALT_TEX_URL =
  'https://raw.githubusercontent.com/ahmedAlidine/game-assets/main/image_afc3921.jpg';
export const GITHUB_ASPHALT_TEX_CDN_URL =
  'https://cdn.jsdelivr.net/gh/ahmedAlidine/game-assets@main/image_afc3921.jpg';

export const GITHUB_WALL_TEX_URL =
  'https://raw.githubusercontent.com/ahmedAlidine/game-assets/main/image_a6858e5e.jpg';
export const GITHUB_WALL_TEX_CDN_URL =
  'https://cdn.jsdelivr.net/gh/ahmedAlidine/game-assets@main/image_a6858e5e.jpg';

export type SquadSurfaceKind = 'ground' | 'asphalt' | 'wall';

interface SharedTextureSlot {
  texture: THREE.Texture;
  ready: boolean;
  loading: boolean;
  listeners: Set<(tex: THREE.Texture) => void>;
}

const WORLD_TEX_ANISOTROPY = 16;

function makePlaceholderTex(r: number, g: number, b: number): THREE.DataTexture {
  const data = new Uint8Array([r, g, b, 255]);
  const tex = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

const slots: Record<SquadSurfaceKind, SharedTextureSlot> = {
  ground: {
    texture: makePlaceholderTex(200, 176, 136), // #C8B088 open desert sand
    ready: false,
    loading: false,
    listeners: new Set(),
  },
  asphalt: {
    texture: makePlaceholderTex(84, 80, 75), // #54504B dusty desert asphalt
    ready: false,
    loading: false,
    listeners: new Set(),
  },
  wall: {
    texture: makePlaceholderTex(212, 195, 163), // #D4C3A3 weathered sandstone/plaster
    ready: false,
    loading: false,
    listeners: new Set(),
  },
};

const SLOT_URLS: Record<SquadSurfaceKind, { primary: string; cdn: string }> = {
  ground: {
    primary: GITHUB_GROUND_TEX_CDN_URL,
    cdn: GITHUB_GROUND_TEX_URL,
  },
  asphalt: {
    primary: GITHUB_ASPHALT_TEX_CDN_URL,
    cdn: GITHUB_ASPHALT_TEX_URL,
  },
  wall: {
    primary: GITHUB_WALL_TEX_CDN_URL,
    cdn: GITHUB_WALL_TEX_URL,
  },
};

function canUseBrowserTextureLoader(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof document !== 'undefined' &&
    typeof Image !== 'undefined'
  );
}

function finalizeLoadedTexture(tex: THREE.Texture): THREE.Texture {
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = WORLD_TEX_ANISOTROPY;
  tex.needsUpdate = true;
  return tex;
}

function ensureSlotLoaded(kind: SquadSurfaceKind): void {
  const slot = slots[kind];
  if (slot.ready || slot.loading || !canUseBrowserTextureLoader()) return;
  slot.loading = true;

  const loader = new THREE.TextureLoader();
  loader.setCrossOrigin('anonymous');
  const { primary, cdn } = SLOT_URLS[kind];

  const onSuccess = (loaded: THREE.Texture) => {
    const tex = finalizeLoadedTexture(loaded);
    const oldTex = slot.texture;
    slot.texture = tex;
    slot.ready = true;
    slot.loading = false;
    slot.listeners.forEach((cb) => {
      try {
        cb(tex);
      } catch {
        // Isolate individual uniform listener errors
      }
    });
    // Dispose tiny 1x1 placeholder cleanly
    if (oldTex && (oldTex as THREE.DataTexture).isDataTexture) {
      oldTex.dispose();
    }
  };

  loader.load(primary, onSuccess, undefined, () => {
    // Fallback to jsDelivr CDN if GitHub Raw is transiently unavailable
    loader.load(cdn, onSuccess, undefined, () => {
      slot.loading = false;
    });
  });
}

function subscribeTextureSlot(
  kind: SquadSurfaceKind,
  cb: (tex: THREE.Texture) => void
): void {
  const slot = slots[kind];
  slot.listeners.add(cb);
  if (slot.ready) {
    cb(slot.texture);
  } else {
    ensureSlotLoaded(kind);
  }
}

/**
 * Triggers eager parallel loading of all 3 uploaded GitHub textures.
 */
export function preloadSquadWorldTextures(): void {
  ensureSlotLoaded('ground');
  ensureSlotLoaded('asphalt');
  ensureSlotLoaded('wall');
}

// ---------------------------------------------------------------------------
// Shared GLSL Building Blocks (2-Octave Rotated Anti-Tiling + Macro Noise)
// ---------------------------------------------------------------------------

const SQUAD_NOISE_GLSL = /* glsl */ `
varying vec3 vSquadWorldPos;
varying vec3 vSquadWorldNormal;

float squadHash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float squadValueNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = squadHash21(i);
  float b = squadHash21(i + vec2(1.0, 0.0));
  float c = squadHash21(i + vec2(0.0, 1.0));
  float d = squadHash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

// Rotates a 2D UV vector by 37.3 deg (cos=0.7955, sin=0.6060) to break grid repetition
vec2 squadRot37(vec2 uv) {
  return vec2(
    uv.x * 0.79547 - uv.y * 0.60599,
    uv.x * 0.60599 + uv.y * 0.79547
  );
}

// Fast 2-octave irrational-angle stochastic sample (eliminates visible tiling!)
vec3 squadSampleAntiTile(sampler2D tex, vec2 worldCoord, float freq, float macroStrength) {
  vec2 uvA = worldCoord * freq;
  vec2 uvB = squadRot37(worldCoord) * (freq * 0.43) + vec2(0.371, 0.713);

  vec3 colA = texture2D(tex, uvA).rgb;
  vec3 colB = texture2D(tex, uvB).rgb;

  float blendNoise = squadValueNoise(worldCoord * (freq * 0.24) + vec2(4.2, 9.7));
  float blendW = smoothstep(0.26, 0.74, blendNoise);
  vec3 col = mix(colA, colB, blendW);

  // Broad macro variation waves (18m - 85m) matching Squad/Unreal outdoor landscapes
  float macroA = squadValueNoise(worldCoord * 0.019 + vec2(13.1, 7.3));
  float macroB = squadValueNoise(worldCoord * 0.048 + vec2(2.7, 19.4));
  float macro = mix(1.0 - macroStrength, 1.0 + macroStrength, macroA * 0.65 + macroB * 0.35);

  return col * macro;
}

// Full world-space triplanar anti-tiling sample for walls, buildings, barriers & InstancedMesh
vec3 squadSampleTriplanarWall(sampler2D tex, vec3 wPos, vec3 wNorm, float freq, float macroStrength) {
  vec3 blend = pow(abs(wNorm), vec3(4.0));
  blend /= max(blend.x + blend.y + blend.z, 0.0001);

  vec3 cX = squadSampleAntiTile(tex, wPos.zy, freq, macroStrength);
  vec3 cY = squadSampleAntiTile(tex, wPos.xz, freq, macroStrength);
  vec3 cZ = squadSampleAntiTile(tex, wPos.xy, freq, macroStrength);

  return cX * blend.x + cY * blend.y + cZ * blend.z;
}

// Strictly clamped, distance-faded micro-relief (derivatives always in uniform flow)
vec3 squadPerturbNormal(vec3 surfPos, vec3 surfNorm, float heightVal, float strength) {
  vec3 vSigmaX = dFdx(surfPos);
  vec3 vSigmaY = dFdy(surfPos);
  float dHdx = clamp(dFdx(heightVal), -0.04, 0.04);
  float dHdy = clamp(dFdy(heightVal), -0.04, 0.04);

  float viewDist = length(surfPos);
  float distFade = 1.0 - smoothstep(7.0, 24.0, viewDist);
  float fDet = dot(vSigmaX, cross(vSigmaY, surfNorm));
  float absDet = abs(fDet);
  if (distFade <= 0.001 || absDet < 1e-4) return surfNorm;

  vec3 r1 = cross(vSigmaY, surfNorm);
  vec3 r2 = cross(surfNorm, vSigmaX);
  vec3 surfGrad = sign(fDet) * (dHdx * r1 + dHdy * r2) * (strength * distFade);
  float maxGrad = absDet * 0.12;
  float gradLen = length(surfGrad);
  if (gradLen > maxGrad && gradLen > 1e-6) {
    surfGrad *= (maxGrad / gradLen);
  }
  return normalize(absDet * surfNorm - surfGrad);
}
`;

const SQUAD_VERTEX_WORLD_INJECT = /* glsl */ `
#include <worldpos_vertex>
vec4 squadWp = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
  squadWp = instanceMatrix * squadWp;
#endif
vSquadWorldPos = (modelMatrix * squadWp).xyz;

vec3 squadWn = objectNormal;
#ifdef USE_INSTANCING
  squadWn = mat3(instanceMatrix) * squadWn;
#endif
vSquadWorldNormal = normalize(mat3(modelMatrix) * squadWn);
`;

const SQUAD_VERTEX_DECLS = /* glsl */ `
varying vec3 vSquadWorldPos;
varying vec3 vSquadWorldNormal;
`;

// ---------------------------------------------------------------------------
// 1. Terrain Anti-Tiling Shader (Ground + Cracked Asphalt Road w/ Sand Drift)
// ---------------------------------------------------------------------------

/**
 * Enhances the main terrain `MeshStandardMaterial` with Squad-style anti-tiled
 * ground (`image_e8bbc80.jpg`) seamlessly blended into cracked sand-blown asphalt
 * (`image_afc3921.jpg`) along the main highway with irregular wind-blown sand edges.
 */
export function applySquadTerrainShader(
  material: THREE.MeshStandardMaterial,
  options?: {
    roadCenterX?: number;
    roadHalfWidth?: number;
    roadHalfLength?: number;
    groundFreq?: number;
    asphaltFreq?: number;
  }
): void {
  const roadCenterX = options?.roadCenterX ?? 0.0;
  const roadHalfWidth = options?.roadHalfWidth ?? 8.0;
  const roadHalfLength = options?.roadHalfLength ?? 352.0;
  const groundFreq = options?.groundFreq ?? 0.095;
  const asphaltFreq = options?.asphaltFreq ?? 0.145;

  const uniforms = {
    uSquadGroundMap: { value: slots.ground.texture },
    uSquadAsphaltMap: { value: slots.asphalt.texture },
    uSquadGroundReady: { value: slots.ground.ready ? 1.0 : 0.0 },
    uSquadAsphaltReady: { value: slots.asphalt.ready ? 1.0 : 0.0 },
    uRoadCenterX: { value: roadCenterX },
    uRoadHalfW: { value: roadHalfWidth },
    uRoadHalfL: { value: roadHalfLength },
    uGroundFreq: { value: groundFreq },
    uAsphaltFreq: { value: asphaltFreq },
  };

  subscribeTextureSlot('ground', (tex) => {
    uniforms.uSquadGroundMap.value = tex;
    uniforms.uSquadGroundReady.value = 1.0;
    if (material.bumpMap) {
      material.bumpMap = null;
      material.needsUpdate = true;
    }
  });
  subscribeTextureSlot('asphalt', (tex) => {
    uniforms.uSquadAsphaltMap.value = tex;
    uniforms.uSquadAsphaltReady.value = 1.0;
  });

  material.customProgramCacheKey = () => 'squad-terrain-anti-tile-v3';
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);

    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${SQUAD_VERTEX_DECLS}`)
      .replace('#include <worldpos_vertex>', SQUAD_VERTEX_WORLD_INJECT);

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
uniform sampler2D uSquadGroundMap;
uniform sampler2D uSquadAsphaltMap;
uniform float uSquadGroundReady;
uniform float uSquadAsphaltReady;
uniform float uRoadCenterX;
uniform float uRoadHalfW;
uniform float uRoadHalfL;
uniform float uGroundFreq;
uniform float uAsphaltFreq;
${SQUAD_NOISE_GLSL}`
      )
      .replace(
        '#include <map_fragment>',
        /* glsl */ `#include <map_fragment>
float squadTerrainBumpH = 0.0;
float squadTerrainRoadMask = 0.0;
if (uSquadGroundReady > 0.5) {
  vec2 wXZ = vSquadWorldPos.xz;
  // Desert dirt & pebble ground with zero visible tiling + gentle broad dune waves
  vec3 groundCol = squadSampleAntiTile(uSquadGroundMap, wXZ, uGroundFreq, 0.14);
  float groundLum = dot(groundCol, vec3(0.299, 0.587, 0.114));

  // Subtle dusty dry-sand tint modulation across large regions
  float dryPatch = squadValueNoise(wXZ * 0.011 + vec2(3.4, 17.8));
  groundCol *= mix(vec3(0.95, 0.92, 0.87), vec3(1.06, 1.03, 0.98), dryPatch);

  vec3 finalTerrainCol = groundCol;
  squadTerrainBumpH = groundLum;

  // Sample asphalt unconditionally for rock-solid mipmap derivatives (no edge shimmer)
  vec3 asphaltCol = squadSampleAntiTile(uSquadAsphaltMap, wXZ, uAsphaltFreq, 0.12);
  float asphaltLum = dot(asphaltCol, vec3(0.299, 0.587, 0.114));
  float roadRelX = abs(wXZ.x - uRoadCenterX);
  asphaltCol *= mix(1.02, 0.82, smoothstep(uRoadHalfW + 0.5, uRoadHalfW - 2.6, roadRelX));

  float edgeDrift = (squadValueNoise(wXZ * 0.16 + vec2(7.1, 2.9)) - 0.5) * 2.6;
  float edgeDetail = (squadValueNoise(wXZ * 0.55) - 0.5) * 0.8;
  float roadXDist = roadRelX + edgeDrift * 0.55 + edgeDetail * 0.35;
  float onRoadZ = 1.0 - smoothstep(uRoadHalfL - 4.0, uRoadHalfL + 2.0, abs(wXZ.y));
  float riverCut = smoothstep(14.5, 19.5, abs(wXZ.y));
  float roadMask = uSquadAsphaltReady * (1.0 - smoothstep(uRoadHalfW - 1.2, uRoadHalfW + 1.4, roadXDist)) * onRoadZ * riverCut;
  squadTerrainRoadMask = roadMask;

  finalTerrainCol = mix(finalTerrainCol, asphaltCol, roadMask);
  squadTerrainBumpH = mix(groundLum, asphaltLum, roadMask);

  diffuseColor.rgb = finalTerrainCol;
}`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        /* glsl */ `#include <roughnessmap_fragment>
if (uSquadGroundReady > 0.5) {
  float dirtRough = mix(0.95, 0.99, clamp(squadTerrainBumpH, 0.0, 1.0));
  float asphaltRough = mix(0.92, 0.98, clamp(squadTerrainBumpH * 1.15, 0.0, 1.0));
  roughnessFactor = mix(dirtRough, asphaltRough, squadTerrainRoadMask);
}`
      )
      .replace(
        '#include <normal_fragment_maps>',
        /* glsl */ `#include <normal_fragment_maps>
if (uSquadGroundReady > 0.5) {
  float bumpStr = mix(0.10, 0.14, squadTerrainRoadMask);
  normal = squadPerturbNormal(-vViewPosition, normal, squadTerrainBumpH, bumpStr);
}`
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `#if defined( USE_COLOR_ALPHA )
  diffuseColor *= vColor;
#elif defined( USE_COLOR )
  // Keep full vertex color darkening on riverbed/mudbanks while letting real ground/asphalt shine true
  float squadIsRiver = 1.0 - smoothstep(14.0, 20.0, abs(vSquadWorldPos.z));
  vec3 tintLift = mix(mix(vec3(1.0), vColor.rgb, 0.28), vColor.rgb, squadIsRiver);
  diffuseColor.rgb *= tintLift;
#endif`
      );
  };
  material.needsUpdate = true;
}

// ---------------------------------------------------------------------------
// 2. Planar Asphalt / Triplanar Wall Anti-Tiling Shader
// ---------------------------------------------------------------------------

/**
 * Applies Squad-style world-space anti-tiling to any `MeshStandardMaterial` or
 * `MeshLambertMaterial` (supports `InstancedMesh` automatically!).
 *
 *  - `kind: 'asphalt'` uses planar XZ projection (roads, cross avenues, bridge decks)
 *  - `kind: 'wall'` uses full triplanar box projection + base desert dust gradient
 *    (buildings, perimeter walls, concrete barriers, bunkers, rubble)
 *  - `kind: 'ground'` uses planar XZ projection (sand/dirt skirts & courtyards)
 */
export function applySquadSurfaceShader(
  material: THREE.MeshStandardMaterial | THREE.MeshLambertMaterial,
  kind: SquadSurfaceKind,
  options?: {
    freq?: number;
    macroStrength?: number;
    baseDustHeight?: number;
    tint?: number | string;
    cacheTag?: string;
    blendWithExistingColor?: boolean;
  }
): void {
  const isWall = kind === 'wall';
  const freq = options?.freq ?? (isWall ? 0.22 : kind === 'asphalt' ? 0.16 : 0.1);
  const macroStrength = options?.macroStrength ?? (isWall ? 0.14 : 0.13);
  const baseDustHeight = options?.baseDustHeight ?? (isWall ? 2.1 : 0.0);
  const blendExisting = options?.blendWithExistingColor ? 1.0 : 0.0;
  const tintColor = new THREE.Color(options?.tint ?? 0xffffff);

  const uniforms = {
    uSquadTex: { value: slots[kind].texture },
    uSquadReady: { value: slots[kind].ready ? 1.0 : 0.0 },
    uSquadFreq: { value: freq },
    uSquadMacro: { value: macroStrength },
    uSquadDustH: { value: baseDustHeight },
    uSquadTint: { value: tintColor },
    uSquadBlendBase: { value: blendExisting },
  };

  subscribeTextureSlot(kind, (tex) => {
    uniforms.uSquadTex.value = tex;
    uniforms.uSquadReady.value = 1.0;
    if (!options?.blendWithExistingColor && (material as THREE.MeshStandardMaterial).bumpMap) {
      (material as THREE.MeshStandardMaterial).bumpMap = null;
      material.needsUpdate = true;
    }
  });

  const isStandard = (material as THREE.MeshStandardMaterial).isMeshStandardMaterial === true;
  const tag = options?.cacheTag ?? `${kind}-${isWall ? 'tri' : 'pln'}-v4`;
  material.customProgramCacheKey = () => `squad-surf-${tag}-v4`;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);

    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${SQUAD_VERTEX_DECLS}`)
      .replace('#include <worldpos_vertex>', SQUAD_VERTEX_WORLD_INJECT);

    const sampleExpr = isWall
      ? `squadSampleTriplanarWall(uSquadTex, vSquadWorldPos, vSquadWorldNormal, uSquadFreq, uSquadMacro)`
      : `squadSampleAntiTile(uSquadTex, vSquadWorldPos.xz, uSquadFreq, uSquadMacro)`;

    let frag = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
uniform sampler2D uSquadTex;
uniform float uSquadReady;
uniform float uSquadFreq;
uniform float uSquadMacro;
uniform float uSquadDustH;
uniform vec3 uSquadTint;
uniform float uSquadBlendBase;
${SQUAD_NOISE_GLSL}`
      )
      .replace(
        '#include <map_fragment>',
        /* glsl */ `#include <map_fragment>
float squadSurfBumpH = 0.0;
if (uSquadReady > 0.5) {
  vec3 rawSquadCol = ${sampleExpr};
  squadSurfBumpH = dot(rawSquadCol, vec3(0.299, 0.587, 0.114));
  vec3 squadCol = rawSquadCol * uSquadTint;
  if (uSquadDustH > 0.05) {
    // Subtle desert dust buildup at ground level
    float dustNoise = squadValueNoise(vSquadWorldPos.xz * 0.22 + vec2(5.1, 11.3));
    float dustH = uSquadDustH * (0.65 + 0.7 * dustNoise);
    float dustMask = (1.0 - smoothstep(0.0, dustH, vSquadWorldPos.y)) * 0.24;
    vec3 desertDust = vec3(0.60, 0.49, 0.34); // matches warm #C8B088/#D8C7A8 desert dust in linear space
    squadCol = mix(squadCol, desertDust, dustMask);
  }
  diffuseColor.rgb = uSquadBlendBase > 0.5
    ? mix(diffuseColor.rgb, squadCol, 0.85)
    : squadCol;
}`
      );

    if (isStandard) {
      const bumpStrength = isWall ? '0.11' : kind === 'asphalt' ? '0.13' : '0.10';
      const roughMin = kind === 'asphalt' ? '0.92' : isWall ? '0.88' : '0.95';
      const roughMax = kind === 'asphalt' ? '0.98' : isWall ? '0.97' : '0.99';
      frag = frag
        .replace(
          '#include <roughnessmap_fragment>',
          /* glsl */ `#include <roughnessmap_fragment>
if (uSquadReady > 0.5) {
  roughnessFactor = mix(${roughMin}, ${roughMax}, clamp(squadSurfBumpH * 1.1, 0.0, 1.0));
}`
        )
        .replace(
          '#include <normal_fragment_maps>',
          /* glsl */ `#include <normal_fragment_maps>
if (uSquadReady > 0.5) {
  normal = squadPerturbNormal(-vViewPosition, normal, squadSurfBumpH, ${bumpStrength});
}`
        );
    }

    shader.fragmentShader = frag;
  };
  material.needsUpdate = true;
}
