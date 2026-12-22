import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import type { GraphicsQuality, PostProcessingQuality } from '../types/controls';

/**
 * Mobile GPU fillrate budgets (physical pixels = width * height * dpr^2).
 * Keeps Retina/flagship phones razor-sharp while preventing thermal throttling
 * or frame drops on high-DPI OLED displays.
 */
export const MOBILE_PIXEL_BUDGET_HIGH = 1_500_000;
export const MOBILE_PIXEL_BUDGET_ULTRA = 1_900_000;
export const MOBILE_PIXEL_BUDGET_MEDIUM = 1_100_000;

export interface PixelRatioParams {
  rawDpr: number;
  width: number;
  height: number;
  quality: GraphicsQuality;
  isMobileTouch: boolean;
}

/**
 * Computes a sharp, hardware-safe pixel ratio tailored to both desktop and mobile GPUs.
 */
export function resolveOptimalPixelRatio({
  rawDpr,
  width,
  height,
  quality,
  isMobileTouch,
}: PixelRatioParams): number {
  const safeRaw = Number.isFinite(rawDpr) ? Math.max(1, rawDpr) : 1;
  const maxCap =
    quality === 'low'
      ? 1.0
      : quality === 'medium'
        ? isMobileTouch
          ? 1.0
          : 1.5
        : quality === 'ultra'
          ? isMobileTouch
            ? 1.5
            : 2.25
          : isMobileTouch
            ? 1.25
            : 2.0;

  let dpr = Math.min(safeRaw, maxCap);

  if (isMobileTouch && quality !== 'low') {
    const safeArea = Math.max(1, width * Math.max(1, height));
    const budget =
      quality === 'ultra'
        ? MOBILE_PIXEL_BUDGET_ULTRA
        : quality === 'medium'
          ? MOBILE_PIXEL_BUDGET_MEDIUM
          : MOBILE_PIXEL_BUDGET_HIGH;
    const budgetMaxDpr = Math.sqrt(budget / safeArea);
    dpr = Math.min(dpr, Math.max(1.0, budgetMaxDpr));
  }

  // Round to 2 decimals to avoid spurious render-target reallocations
  return Math.max(1.0, Math.round(dpr * 100) / 100);
}

export interface CinematicGradeParams {
  sharpen: number;
  contrast: number;
  saturation: number;
  vibrance: number;
  vignette: number;
  grain: number;
  warmHighlights: readonly [number, number, number];
  coolShadows: readonly [number, number, number];
  enableBloom: boolean;
  bloomStrength: number;
  bloomRadius: number;
  bloomThreshold: number;
}

/**
 * Grounded desert-cinema grading tuned for clarity, crisp silhouettes, and
 * natural sunlit contrast. Bloom runs only on desktop High/Ultra to keep
 * mobile rendering strictly single-pass and silky smooth.
 */
export function getCinematicGradeParams(
  postProcessing: PostProcessingQuality,
  isMobileTouch: boolean
): CinematicGradeParams {
  if (postProcessing === 'low') {
    return {
      sharpen: 0,
      contrast: 1.0,
      saturation: 1.0,
      vibrance: 0,
      vignette: 0,
      grain: 0,
      warmHighlights: [1, 1, 1],
      coolShadows: [1, 1, 1],
      enableBloom: false,
      bloomStrength: 0,
      bloomRadius: 0,
      bloomThreshold: 1,
    };
  }

  if (postProcessing === 'high') {
    return {
      sharpen: isMobileTouch ? 0.4 : 0.34,
      contrast: 1.06,
      saturation: 0.9,
      vibrance: 0.03,
      vignette: 0.22,
      grain: 0.01,
      warmHighlights: [1.028, 1.002, 0.955],
      coolShadows: [0.99, 0.976, 0.952],
      enableBloom: !isMobileTouch,
      bloomStrength: 0.14,
      bloomRadius: 0.28,
      bloomThreshold: 0.96,
    };
  }

  // 'medium': desaturated warm desert grading (single-pass, fast on mobile)
  return {
    sharpen: isMobileTouch ? 0.34 : 0.28,
    contrast: 1.05,
    saturation: 0.91,
    vibrance: 0.02,
    vignette: 0.18,
    grain: 0.008,
    warmHighlights: [1.022, 1.001, 0.964],
    coolShadows: [0.992, 0.98, 0.96],
    enableBloom: false,
    bloomStrength: 0,
    bloomRadius: 0,
    bloomThreshold: 1,
  };
}

/**
 * Single-pass post-processing shader combining:
 *  - ACES Filmic tone mapping (matching Three.js linear HDR scene output)
 *  - Exact piecewise linear -> sRGB encoding
 *  - Lightweight CAS-inspired 5-tap adaptive sharpening (zero haloing)
 *  - Desaturated warm desert grading (earthy warm shadows / soft warm highlights)
 *  - Subtle filmic S-curve contrast & controlled saturation
 *  - Soft optical vignette & anti-banding film grain
 */
export const CINEMATIC_GRADE_SHADER = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uTexelSize: { value: new THREE.Vector2(1 / 1280, 1 / 720) },
    uExposure: { value: 1.05 },
    uTime: { value: 0 },
    uSharpen: { value: 0.32 },
    uContrast: { value: 1.05 },
    uSaturation: { value: 0.91 },
    uVibrance: { value: 0.02 },
    uVignette: { value: 0.18 },
    uGrain: { value: 0.008 },
    uWarmHighlights: { value: new THREE.Vector3(1.022, 1.001, 0.964) },
    uCoolShadows: { value: new THREE.Vector3(0.992, 0.98, 0.96) },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    precision highp float;

    uniform sampler2D tDiffuse;
    uniform vec2 uTexelSize;
    uniform float uExposure;
    uniform float uTime;
    uniform float uSharpen;
    uniform float uContrast;
    uniform float uSaturation;
    uniform float uVibrance;
    uniform float uVignette;
    uniform float uGrain;
    uniform vec3 uWarmHighlights;
    uniform vec3 uCoolShadows;

    varying vec2 vUv;

    float luma(vec3 c) {
      return dot(c, vec3(0.2126, 0.7152, 0.0722));
    }

    vec3 acesFilm(vec3 x) {
      const float a = 2.51;
      const float b = 0.03;
      const float c = 2.43;
      const float d = 0.59;
      const float e = 0.14;
      return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
    }

    vec3 linearToSrgb(vec3 c) {
      vec3 lo = c * 12.92;
      vec3 hi = 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055;
      return mix(lo, hi, step(vec3(0.0031308), c));
    }

    float hash12(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }

    float compressLuma(vec3 hdr) {
      float l = max(0.0, luma(hdr * uExposure));
      return sqrt(l / (1.0 + l));
    }

    void main() {
      vec4 centerSample = texture2D(tDiffuse, vUv);
      vec3 hdrC = max(centerSample.rgb, vec3(0.0));

      // Full ACES Filmic tone mapping + exact sRGB encoding on center pixel
      vec3 col = linearToSrgb(acesFilm(hdrC * uExposure));

      // Ultra-fast 5-tap perceptual CAS-style adaptive sharpening (anti-halo clamped)
      if (uSharpen > 0.001) {
        float lC = compressLuma(hdrC);
        float lN = compressLuma(texture2D(tDiffuse, vUv + vec2(0.0, uTexelSize.y)).rgb);
        float lS = compressLuma(texture2D(tDiffuse, vUv - vec2(0.0, uTexelSize.y)).rgb);
        float lE = compressLuma(texture2D(tDiffuse, vUv + vec2(uTexelSize.x, 0.0)).rgb);
        float lW = compressLuma(texture2D(tDiffuse, vUv - vec2(uTexelSize.x, 0.0)).rgb);

        float avgN = 0.25 * (lN + lS + lE + lW);
        float minL = min(lC, min(min(lN, lS), min(lE, lW)));
        float maxL = max(lC, max(max(lN, lS), max(lE, lW)));
        // Reduce sharpening automatically on high-contrast sky/silhouette edges to prevent halos
        float localRange = maxL - minL;
        float edgeAtten = 1.0 - smoothstep(0.18, 0.55, localRange);
        float detail = clamp(lC - avgN, -0.06, 0.06) * uSharpen * mix(0.28, 1.0, edgeAtten);
        col = clamp(col + vec3(detail), 0.0, 1.0);
      }

      // Filmic S-curve contrast around mid-gray
      vec3 sCurve = col * col * (3.0 - 2.0 * col);
      col = mix(col, sCurve, (uContrast - 1.0) * 1.35);

      // Realistic desert cinema split toning (cool sky-lit shadows, warm sunlit highlights)
      float lum = luma(col);
      float shadowW = 1.0 - smoothstep(0.08, 0.52, lum);
      float hiW = smoothstep(0.45, 0.92, lum);
      col *= mix(vec3(1.0), uCoolShadows, shadowW * 0.85);
      col *= mix(vec3(1.0), uWarmHighlights, hiW * 0.85);

      // Gentle vibrance (lifts muted khaki/sky/foliage more than saturated hues) + subtle saturation
      float maxC = max(col.r, max(col.g, col.b));
      float minC = min(col.r, min(col.g, col.b));
      float satEst = maxC - minC;
      float vibAmt = uVibrance * (1.0 - clamp(satEst * 1.6, 0.0, 1.0));
      float gray = luma(col);
      col = mix(vec3(gray), col, uSaturation + vibAmt);

      // Soft optical edge vignette keeping center sightline bright & clear
      if (uVignette > 0.001) {
        vec2 centered = (vUv - 0.5) * vec2(1.06, 1.0);
        float distSq = dot(centered, centered);
        float vig = 1.0 - smoothstep(0.28, 0.88, distSq) * uVignette;
        col *= vig;
      }

      // Subtle anti-banding film grain (keeps smooth sky/fog free of 8-bit steps)
      if (uGrain > 0.001) {
        float g = hash12(gl_FragCoord.xy + fract(uTime * 13.37) * 173.0) - 0.5;
        col += g * uGrain;
      }

      gl_FragColor = vec4(clamp(col, 0.0, 1.0), centerSample.a);
    }
  `,
};

export interface CinematicPipeline {
  render: (
    scene: THREE.Scene,
    camera: THREE.Camera,
    opts: { exposure: number; timeSec: number; bypassPostFx?: boolean }
  ) => void;
  setSize: (width: number, height: number, dpr: number) => void;
  setPostProcessing: (mode: PostProcessingQuality) => void;
  dispose: () => void;
}

export interface CreateCinematicPipelineOptions {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.Camera;
  width: number;
  height: number;
  dpr: number;
  isMobileTouch: boolean;
  isSoftwareGl: boolean;
  initialPostProcessing: PostProcessingQuality;
}

/**
 * Creates a mobile-friendly cinematic post-processing pipeline wrapping
 * Three.js EffectComposer. Automatically falls back to direct rendering on
 * software WebGL, Low post-processing, or thermal/FLIR vision modes.
 */
export function createCinematicPipeline({
  renderer,
  scene,
  camera,
  width,
  height,
  dpr,
  isMobileTouch,
  isSoftwareGl,
  initialPostProcessing,
}: CreateCinematicPipelineOptions): CinematicPipeline {
  const safeW = Math.max(1, Math.round(width));
  const safeH = Math.max(1, Math.round(height));
  const safeDpr = Math.max(1, dpr);

  let currentMode: PostProcessingQuality = initialPostProcessing;

  if (isSoftwareGl || isMobileTouch) {
    return {
      render: (sc, cam, opts) => {
        renderer.toneMappingExposure = opts.exposure;
        renderer.render(sc, cam);
      },
      setSize: () => {},
      setPostProcessing: (mode) => {
        currentMode = mode;
      },
      dispose: () => {},
    };
  }

  const isWebGL2 = Boolean(renderer.capabilities?.isWebGL2);
  const rtParams: THREE.RenderTargetOptions = {
    type: isWebGL2 ? THREE.HalfFloatType : THREE.UnsignedByteType,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    format: THREE.RGBAFormat,
    depthBuffer: true,
    stencilBuffer: false,
    samples: isWebGL2 && !isMobileTouch ? 4 : 0,
  };

  const renderTarget = new THREE.WebGLRenderTarget(
    Math.max(1, Math.round(safeW * safeDpr)),
    Math.max(1, Math.round(safeH * safeDpr)),
    rtParams
  );

  const composer = new EffectComposer(renderer, renderTarget);
  composer.setPixelRatio(safeDpr);
  composer.setSize(safeW, safeH);

  const renderPass = new RenderPass(scene, camera);
  composer.addPass(renderPass);

  // Half-resolution bloom pass (created lazily for desktop so mobile pays zero memory/pass cost)
  let bloomPass: UnrealBloomPass | null = null;
  if (!isMobileTouch) {
    bloomPass = new UnrealBloomPass(
      new THREE.Vector2(Math.max(1, Math.round(safeW * 0.5)), Math.max(1, Math.round(safeH * 0.5))),
      0.16,
      0.3,
      0.95
    );
    bloomPass.enabled = false;
    composer.addPass(bloomPass);
  }

  const gradePass = new ShaderPass(CINEMATIC_GRADE_SHADER);
  gradePass.material.toneMapped = false;
  gradePass.renderToScreen = true;
  composer.addPass(gradePass);

  let curW = safeW;
  let curH = safeH;
  let curDpr = safeDpr;

  const updateTexelSize = () => {
    const pxW = Math.max(1, curW * curDpr);
    const pxH = Math.max(1, curH * curDpr);
    gradePass.uniforms.uTexelSize.value.set(1 / pxW, 1 / pxH);
  };

  const applyMode = (mode: PostProcessingQuality) => {
    currentMode = mode;
    const p = getCinematicGradeParams(mode, isMobileTouch);
    gradePass.uniforms.uSharpen.value = p.sharpen;
    gradePass.uniforms.uContrast.value = p.contrast;
    gradePass.uniforms.uSaturation.value = p.saturation;
    gradePass.uniforms.uVibrance.value = p.vibrance;
    gradePass.uniforms.uVignette.value = p.vignette;
    gradePass.uniforms.uGrain.value = p.grain;
    gradePass.uniforms.uWarmHighlights.value.set(
      p.warmHighlights[0],
      p.warmHighlights[1],
      p.warmHighlights[2]
    );
    gradePass.uniforms.uCoolShadows.value.set(
      p.coolShadows[0],
      p.coolShadows[1],
      p.coolShadows[2]
    );
    if (bloomPass) {
      bloomPass.enabled = p.enableBloom;
      bloomPass.strength = p.bloomStrength;
      bloomPass.radius = p.bloomRadius;
      bloomPass.threshold = p.bloomThreshold;
    }
  };

  applyMode(initialPostProcessing);
  updateTexelSize();

  return {
    render: (sc, cam, { exposure, timeSec, bypassPostFx = false }) => {
      if (bypassPostFx || currentMode === 'low') {
        renderer.render(sc, cam);
        return;
      }
      renderPass.scene = sc;
      renderPass.camera = cam;
      gradePass.uniforms.uExposure.value = exposure;
      gradePass.uniforms.uTime.value = timeSec;
      composer.render();
    },
    setSize: (w, h, nextDpr) => {
      const nw = Math.max(1, Math.round(w));
      const nh = Math.max(1, Math.round(h));
      const nd = Math.max(1, nextDpr);
      if (nw === curW && nh === curH && Math.abs(nd - curDpr) < 0.005) return;
      curW = nw;
      curH = nh;
      curDpr = nd;
      composer.setPixelRatio(nd);
      composer.setSize(nw, nh);
      if (bloomPass) {
        bloomPass.resolution.set(
          Math.max(1, Math.round(nw * 0.5)),
          Math.max(1, Math.round(nh * 0.5))
        );
      }
      updateTexelSize();
    },
    setPostProcessing: (mode) => {
      if (mode === currentMode) return;
      applyMode(mode);
    },
    dispose: () => {
      if (bloomPass) {
        bloomPass.dispose();
        bloomPass = null;
      }
      gradePass.material.dispose();
      renderTarget.dispose();
      composer.dispose();
    },
  };
}
