import * as THREE from 'three';
import type { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const WEBGL_FILTERS: Record<number, THREE.MagnificationTextureFilter | THREE.MinificationTextureFilter> = {
  9728: THREE.NearestFilter,
  9729: THREE.LinearFilter,
  9984: THREE.NearestMipmapNearestFilter,
  9985: THREE.LinearMipmapNearestFilter,
  9986: THREE.NearestMipmapLinearFilter,
  9987: THREE.LinearMipmapLinearFilter,
};

const WEBGL_WRAPPINGS: Record<number, THREE.Wrapping> = {
  33071: THREE.ClampToEdgeWrapping,
  33648: THREE.MirroredRepeatWrapping,
  10497: THREE.RepeatWrapping,
};

interface GltfSamplerDef {
  magFilter?: number;
  minFilter?: number;
  wrapS?: number;
  wrapT?: number;
}

interface GltfTextureDef {
  source?: number;
  sampler?: number;
  name?: string;
}

interface GltfImageDef {
  bufferView?: number;
  mimeType?: string;
  uri?: string;
  name?: string;
}

interface GltfParserLike {
  json: {
    textures?: GltfTextureDef[];
    images?: GltfImageDef[];
    samplers?: GltfSamplerDef[];
  };
  associations: Map<unknown, unknown>;
  getDependency: (type: string, index: number) => Promise<ArrayBuffer>;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const sub = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...sub);
  }
  return btoa(binary);
}

function decodeImageWithDataUri(
  buffer: ArrayBuffer,
  mimeType: string
): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    if (typeof Image === 'undefined' || typeof btoa === 'undefined') {
      reject(new Error('No Image/btoa decoder available'));
      return;
    }
    const dataUri = `data:${mimeType};base64,${arrayBufferToBase64(buffer)}`;
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = dataUri;
  });
}

async function decodeBufferViewToTexture(
  bufferView: ArrayBuffer,
  mimeType: string
): Promise<THREE.Texture | null> {
  // Primary: createImageBitmap avoids blob: URL creation/revocation and decodes off the main thread
  if (typeof createImageBitmap === 'function' && typeof Blob === 'function') {
    try {
      const blob = new Blob([bufferView], { type: mimeType });
      const bitmap = await createImageBitmap(blob);
      const texture = new THREE.Texture(bitmap);
      texture.needsUpdate = true;
      return texture;
    } catch {
      // Fall through to inline base64 Image decode
    }
  }

  // Fallback: inline base64 data URI (zero blob: URLs, no crossOrigin issues)
  try {
    const img = await decodeImageWithDataUri(bufferView, mimeType);
    const texture = new THREE.Texture(img);
    texture.needsUpdate = true;
    return texture;
  } catch (err) {
    console.warn('[SafeGlbTexturePlugin] Failed to decode embedded texture:', err);
    return null;
  }
}

interface GltfMaterialDef {
  name?: string;
  alphaMode?: string;
  alphaCutoff?: number;
  doubleSided?: boolean;
  normalTexture?: { index?: number; scale?: number };
  emissiveTexture?: { index?: number };
  emissiveFactor?: [number, number, number];
  extensions?: {
    KHR_materials_pbrSpecularGlossiness?: {
      diffuseFactor?: [number, number, number, number];
      diffuseTexture?: { index?: number };
      glossinessFactor?: number;
      specularFactor?: [number, number, number];
      specularGlossinessTexture?: { index?: number };
    };
  };
}

interface GltfParserExtLike extends GltfParserLike {
  json: {
    textures?: GltfTextureDef[];
    images?: GltfImageDef[];
    samplers?: GltfSamplerDef[];
    materials?: GltfMaterialDef[];
  };
  assignTexture: (
    materialParams: Record<string, unknown>,
    mapName: string,
    mapDef: { index?: number; scale?: number },
    colorSpace?: THREE.ColorSpace
  ) => Promise<THREE.Texture | null>;
}

/**
 * Registers a GLTFLoader plugin that decodes embedded GLB bufferView textures
 * via createImageBitmap / base64 data URIs instead of temporary blob: URLs, AND
 * converts legacy KHR_materials_pbrSpecularGlossiness materials (used by
 * ukrainian_soldier.glb) into standard Three.js MeshStandardMaterial PBR params.
 */
export function registerSafeGlbTexturePlugin(loader: GLTFLoader): GLTFLoader {
  loader.register((rawParser) => {
    const parser = rawParser as unknown as GltfParserExtLike;
    const sourcePromiseCache = new Map<number, Promise<THREE.Texture | null>>();
    const texturePromiseCache = new Map<string, Promise<THREE.Texture | null>>();

    return {
      name: 'SAFE_EMBEDDED_BUFFER_TEXTURE',
      loadTexture(textureIndex: number): Promise<THREE.Texture> | null {
        const json = parser.json;
        const textureDef = json.textures?.[textureIndex];
        if (!textureDef || textureDef.source === undefined) return null;

        const sourceIndex = textureDef.source;
        const sourceDef = json.images?.[sourceIndex];
        // Only intercept embedded bufferView textures; let external URIs use default loader
        if (!sourceDef || sourceDef.bufferView === undefined) return null;

        const cacheKey = `${sourceDef.bufferView}:${textureDef.sampler ?? 'default'}`;
        const cached = texturePromiseCache.get(cacheKey);
        if (cached) return cached as Promise<THREE.Texture>;

        let sourcePromise = sourcePromiseCache.get(sourceIndex);
        if (!sourcePromise) {
          const mimeType = sourceDef.mimeType || 'image/png';
          sourcePromise = parser
            .getDependency('bufferView', sourceDef.bufferView)
            .then((bufferView) => decodeBufferViewToTexture(bufferView, mimeType))
            .catch(() => null);
          sourcePromiseCache.set(sourceIndex, sourcePromise);
        }

        const resultPromise = sourcePromise.then((baseTex) => {
          if (!baseTex) return null;
          const texture = baseTex.clone();
          texture.image = baseTex.image;
          texture.flipY = false;
          texture.name = textureDef.name || sourceDef.name || '';
          texture.userData = {
            ...texture.userData,
            mimeType: sourceDef.mimeType || 'image/png',
          };

          const sampler = json.samplers?.[textureDef.sampler ?? -1] ?? {};
          texture.magFilter = (WEBGL_FILTERS[sampler.magFilter ?? -1] ??
            THREE.LinearFilter) as THREE.MagnificationTextureFilter;
          texture.minFilter = (WEBGL_FILTERS[sampler.minFilter ?? -1] ??
            THREE.LinearMipmapLinearFilter) as THREE.MinificationTextureFilter;
          texture.wrapS = WEBGL_WRAPPINGS[sampler.wrapS ?? -1] ?? THREE.RepeatWrapping;
          texture.wrapT = WEBGL_WRAPPINGS[sampler.wrapT ?? -1] ?? THREE.RepeatWrapping;
          texture.generateMipmaps =
            texture.minFilter !== THREE.NearestFilter &&
            texture.minFilter !== THREE.LinearFilter;
          texture.needsUpdate = true;

          parser.associations.set(texture, { textures: textureIndex });
          return texture;
        });

        texturePromiseCache.set(cacheKey, resultPromise);
        return resultPromise as Promise<THREE.Texture>;
      },
    };
  });

  // Dedicated plugin named exactly after the legacy glTF extension so GLTFLoader
  // recognizes KHR_materials_pbrSpecularGlossiness (used by ukrainian_soldier.glb)
  // without logging an unknown-extension warning.
  loader.register((rawParser) => {
    const parser = rawParser as unknown as GltfParserExtLike;
    return {
      name: 'KHR_materials_pbrSpecularGlossiness',
      getMaterialType(materialIndex: number): typeof THREE.Material | null {
        const matDef = parser.json.materials?.[materialIndex];
        if (!matDef?.extensions?.KHR_materials_pbrSpecularGlossiness) return null;
        return THREE.MeshStandardMaterial;
      },
      extendMaterialParams(
        materialIndex: number,
        materialParams: Record<string, unknown>
      ): Promise<void> | null {
        const matDef = parser.json.materials?.[materialIndex];
        const specGloss = matDef?.extensions?.KHR_materials_pbrSpecularGlossiness;
        if (!specGloss) return null;

        const pending: Promise<unknown>[] = [];
        const diffFactor = specGloss.diffuseFactor ?? [1, 1, 1, 1];
        // Per glTF 2.0 KHR_materials_pbrSpecularGlossiness spec, diffuseFactor is linear RGBA.
        materialParams.color = new THREE.Color().setRGB(
          diffFactor[0],
          diffFactor[1],
          diffFactor[2],
          THREE.LinearSRGBColorSpace
        );
        if (typeof diffFactor[3] === 'number' && diffFactor[3] < 0.999) {
          materialParams.opacity = diffFactor[3];
        }

        const gloss =
          typeof specGloss.glossinessFactor === 'number'
            ? specGloss.glossinessFactor
            : 0.25;
        const spec = specGloss.specularFactor ?? [0.2, 0.2, 0.2];
        const specLuminance = 0.2126 * spec[0] + 0.7152 * spec[1] + 0.0722 * spec[2];
        // Convert specular-glossiness into physically balanced matte-tactical PBR values
        materialParams.roughness = THREE.MathUtils.clamp(1.0 - gloss, 0.55, 0.92);
        materialParams.metalness = THREE.MathUtils.clamp(specLuminance * 0.25, 0.02, 0.22);

        if (specGloss.diffuseTexture && specGloss.diffuseTexture.index !== undefined) {
          pending.push(
            parser.assignTexture(
              materialParams,
              'map',
              specGloss.diffuseTexture,
              THREE.SRGBColorSpace
            )
          );
        }
        if (matDef?.normalTexture && matDef.normalTexture.index !== undefined) {
          pending.push(
            parser.assignTexture(materialParams, 'normalMap', matDef.normalTexture)
          );
        }
        if (matDef?.emissiveTexture && matDef.emissiveTexture.index !== undefined) {
          pending.push(
            parser.assignTexture(
              materialParams,
              'emissiveMap',
              matDef.emissiveTexture,
              THREE.SRGBColorSpace
            )
          );
        }
        if (pending.length === 0) return null;
        return Promise.all(pending).then(() => undefined);
      },
    };
  });

  return loader;
}
