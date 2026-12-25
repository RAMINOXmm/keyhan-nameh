import * as THREE from 'three';

/**
 * Keyhan-Nameh v2.0 Streaming Asset Manager
 * -----------------------------------------
 * Central manifest mapping logical asset keys to real NASA/ESA/JWST/Hubble/EHT
 * photographic assets stored under `/assets/v2/` (or embedded lazily as base64 data
 * URIs inside `window.__V2_ASSETS__` in the single-file standalone build).
 *
 * Upgrading to 4K or 8K later is a drop-in swap of files under `public/assets/v2/`
 * without changing any 3D builder code.
 */

export interface AssetSpec {
  path: string;
  colorSpace: 'srgb' | 'linear';
  wrapS?: THREE.Wrapping;
  wrapT?: THREE.Wrapping;
  flipY?: boolean;
}

const P = '/assets/v2/planets';
const E = '/assets/v2/exoplanets';
const D = '/assets/v2/deep_space';

export const V2_ASSET_MANIFEST = {
  // Solar System (NASA / Solar System Scope 2K CC BY 4.0)
  earth_day: { path: `${P}/earth_day.jpg`, colorSpace: 'srgb', wrapS: THREE.RepeatWrapping },
  earth_night: { path: `${P}/earth_night.jpg`, colorSpace: 'srgb', wrapS: THREE.RepeatWrapping },
  earth_clouds: { path: `${P}/earth_clouds.jpg`, colorSpace: 'srgb', wrapS: THREE.RepeatWrapping },
  earth_normal: { path: `${P}/earth_normal.jpg`, colorSpace: 'linear', wrapS: THREE.RepeatWrapping },
  earth_specular: { path: `${P}/earth_specular.jpg`, colorSpace: 'linear', wrapS: THREE.RepeatWrapping },
  moon: { path: `${P}/moon.jpg`, colorSpace: 'srgb', wrapS: THREE.RepeatWrapping },
  mercury: { path: `${P}/mercury.jpg`, colorSpace: 'srgb', wrapS: THREE.RepeatWrapping },
  venus_surface: { path: `${P}/venus_surface.jpg`, colorSpace: 'srgb', wrapS: THREE.RepeatWrapping },
  venus_atmo: { path: `${P}/venus_atmo.jpg`, colorSpace: 'srgb', wrapS: THREE.RepeatWrapping },
  mars: { path: `${P}/mars.jpg`, colorSpace: 'srgb', wrapS: THREE.RepeatWrapping },
  ceres: { path: `${P}/ceres.jpg`, colorSpace: 'srgb', wrapS: THREE.RepeatWrapping },
  jupiter: { path: `${P}/jupiter.jpg`, colorSpace: 'srgb', wrapS: THREE.RepeatWrapping },
  saturn: { path: `${P}/saturn.jpg`, colorSpace: 'srgb', wrapS: THREE.RepeatWrapping },
  saturn_ring: { path: `${P}/saturn_ring.png`, colorSpace: 'srgb' },
  uranus: { path: `${P}/uranus.jpg`, colorSpace: 'srgb', wrapS: THREE.RepeatWrapping },
  neptune: { path: `${P}/neptune.jpg`, colorSpace: 'srgb', wrapS: THREE.RepeatWrapping },
  pluto: { path: `${P}/pluto.jpg`, colorSpace: 'srgb', wrapS: THREE.RepeatWrapping },
  sun: { path: `${P}/sun.jpg`, colorSpace: 'srgb', wrapS: THREE.RepeatWrapping },
  milky_way_sky: { path: `${P}/milky_way_sky.jpg`, colorSpace: 'srgb', wrapS: THREE.RepeatWrapping },

  // Bespoke 2K Equirectangular Exoplanet Maps
  'exo_proxima-b': { path: `${E}/proxima-b.jpg`, colorSpace: 'srgb', wrapS: THREE.RepeatWrapping },
  'exo_trappist-1e': { path: `${E}/trappist-1e.jpg`, colorSpace: 'srgb', wrapS: THREE.RepeatWrapping },
  'exo_55-cancri-e': { path: `${E}/55-cancri-e.jpg`, colorSpace: 'srgb', wrapS: THREE.RepeatWrapping },
  'exo_kepler-186f': { path: `${E}/kepler-186f.jpg`, colorSpace: 'srgb', wrapS: THREE.RepeatWrapping },
  'exo_kepler-452b': { path: `${E}/kepler-452b.jpg`, colorSpace: 'srgb', wrapS: THREE.RepeatWrapping },
  'exo_wasp-121b': { path: `${E}/wasp-121b.jpg`, colorSpace: 'srgb', wrapS: THREE.RepeatWrapping },
  'exo_hd-189733b': { path: `${E}/hd-189733b.jpg`, colorSpace: 'srgb', wrapS: THREE.RepeatWrapping },
  'exo_51-pegasi-b': { path: `${E}/51-pegasi-b.jpg`, colorSpace: 'srgb', wrapS: THREE.RepeatWrapping },

  // Real JWST / Hubble / Chandra / ESO Deep-Space Photographs
  'ds_pillars-of-creation': { path: `${D}/pillars-of-creation.jpg`, colorSpace: 'srgb' },
  'ds_carina-nebula': { path: `${D}/carina-nebula.jpg`, colorSpace: 'srgb' },
  'ds_orion-nebula': { path: `${D}/orion-nebula.jpg`, colorSpace: 'srgb' },
  'ds_crab-nebula': { path: `${D}/crab-nebula.jpg`, colorSpace: 'srgb' },
  'ds_ring-nebula': { path: `${D}/ring-nebula.jpg`, colorSpace: 'srgb' },
  'ds_helix-nebula': { path: `${D}/helix-nebula.jpg`, colorSpace: 'srgb' },
  'ds_sn-1572': { path: `${D}/sn-1572.jpg`, colorSpace: 'srgb' },
  'ds_sn-1604': { path: `${D}/sn-1604.jpg`, colorSpace: 'srgb' },
  'ds_sn-1987a': { path: `${D}/sn-1987a.jpg`, colorSpace: 'srgb' },
  'ds_andromeda': { path: `${D}/andromeda.jpg`, colorSpace: 'srgb' },
  'ds_whirlpool-m51': { path: `${D}/whirlpool-m51.jpg`, colorSpace: 'srgb' },
  'ds_r136a1': { path: `${D}/r136a1.jpg`, colorSpace: 'srgb' },
} as const satisfies Record<string, AssetSpec>;

export type V2AssetKey = keyof typeof V2_ASSET_MANIFEST;

declare global {
  interface Window {
    __V2_ASSETS__?: Record<string, string>;
    __KN_V2_PENDING__?: number;
  }
}

interface CacheEntry {
  texture: THREE.Texture;
  refs: number;
  ready: boolean;
  callbacks: Array<(tex: THREE.Texture) => void>;
}

const cache = new Map<V2AssetKey, CacheEntry>();
const ultraAvailableKeys = new Map<string, string>();
let ultraMapLoadedFromStorage = false;

function ensureUltraMapLoaded(): void {
  if (ultraMapLoadedFromStorage || typeof window === 'undefined') return;
  ultraMapLoadedFromStorage = true;
  try {
    const raw = localStorage.getItem('keyhan-nameh-ultra-map-v1');
    if (!raw) return;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return;
    for (const [key, url] of Object.entries(parsed)) {
      if (key in V2_ASSET_MANIFEST && typeof url === 'string' && url.length > 0) {
        ultraAvailableKeys.set(key, url);
      }
    }
  } catch {
    // ignore storage errors
  }
}

/**
 * Registers ultra-tier (4K/8K) override paths once an Ultra pack manifest
 * is loaded. Falls back cleanly to Standard 2K.
 */
export function registerUltraAssetMap(map: Record<string, string>): void {
  ultraAvailableKeys.clear();
  ultraMapLoadedFromStorage = true;
  for (const [key, url] of Object.entries(map)) {
    if (key in V2_ASSET_MANIFEST && typeof url === 'string' && url.length > 0) {
      ultraAvailableKeys.set(key, url);
    }
  }
}

export function getActiveAssetTier(): 'standard' | 'ultra' {
  try {
    return localStorage.getItem('keyhan-nameh-asset-tier-v1') === 'ultra' ? 'ultra' : 'standard';
  } catch {
    return 'standard';
  }
}

function bumpPending(delta: number): void {
  if (typeof window === 'undefined') return;
  window.__KN_V2_PENDING__ = Math.max(0, (window.__KN_V2_PENDING__ || 0) + delta);
}

/**
 * Resolves the source URL for a logical key:
 * 1. Embedded standalone base64 map (`window.__V2_ASSETS__`) in single-file archive build
 * 2. Ultra 4K/8K override path when user selected `ultra` and the pack entry exists
 * 3. Standard 2K `/assets/v2/...` path (default & guaranteed fallback)
 */
export function resolveAssetUrl(key: V2AssetKey): string {
  if (typeof window !== 'undefined' && window.__V2_ASSETS__ && window.__V2_ASSETS__[key]) {
    return window.__V2_ASSETS__[key];
  }
  if (getActiveAssetTier() === 'ultra') {
    ensureUltraMapLoaded();
    const ultraUrl = ultraAvailableKeys.get(key);
    if (ultraUrl) return ultraUrl;
  }
  return V2_ASSET_MANIFEST[key].path;
}

function createPlaceholderTexture(colorSpace: 'srgb' | 'linear'): THREE.DataTexture {
  const data = new Uint8Array([14, 18, 28, 255]);
  const tex = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
  tex.colorSpace = colorSpace === 'srgb' ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Lazily acquires a photographic Three.js texture with reference counting.
 * Returns a valid texture handle immediately so frame 0 never blocks, then
 * fires `onReady(tex)` (and marks `needsUpdate = true`) once decoded.
 */
export function acquireV2Texture(
  key: V2AssetKey,
  maxAnisotropy: number,
  onReady?: (tex: THREE.Texture) => void
): THREE.Texture {
  const existing = cache.get(key);
  if (existing) {
    existing.refs += 1;
    if (onReady) {
      if (existing.ready) {
        onReady(existing.texture);
      } else {
        existing.callbacks.push(onReady);
      }
    }
    return existing.texture;
  }

  const spec: AssetSpec = V2_ASSET_MANIFEST[key];
  const placeholder = createPlaceholderTexture(spec.colorSpace);
  const entry: CacheEntry = {
    texture: placeholder,
    refs: 1,
    ready: false,
    callbacks: onReady ? [onReady] : [],
  };
  cache.set(key, entry);

  const src = resolveAssetUrl(key);
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.decoding = 'async';
  bumpPending(1);

  const finish = () => {
    bumpPending(-1);
    const current = cache.get(key);
    if (!current || current !== entry) return;

    const loaded = new THREE.Texture(img);
    loaded.colorSpace = spec.colorSpace === 'srgb' ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    loaded.wrapS = spec.wrapS ?? THREE.ClampToEdgeWrapping;
    loaded.wrapT = spec.wrapT ?? THREE.ClampToEdgeWrapping;
    loaded.flipY = spec.flipY ?? true;
    loaded.minFilter = THREE.LinearMipmapLinearFilter;
    loaded.magFilter = THREE.LinearFilter;
    loaded.anisotropy = Math.max(1, Math.min(8, maxAnisotropy));
    loaded.generateMipmaps = true;
    loaded.needsUpdate = true;

    // Dispose temporary 1x1 placeholder cleanly
    placeholder.dispose();
    entry.texture = loaded;
    entry.ready = true;

    const cbs = entry.callbacks.splice(0, entry.callbacks.length);
    for (let i = 0; i < cbs.length; i++) {
      try {
        cbs[i](loaded);
      } catch {
        // Guard against callbacks on disposed materials
      }
    }
  };

  img.onload = () => {
    if (typeof img.decode === 'function') {
      img.decode().then(finish, finish);
    } else {
      finish();
    }
  };

  img.onerror = () => {
    bumpPending(-1);
    entry.ready = true;
    entry.callbacks.length = 0;
  };

  img.src = src;
  return entry.texture;
}

export function releaseV2Texture(key: V2AssetKey): void {
  const entry = cache.get(key);
  if (!entry) return;
  entry.refs -= 1;
  if (entry.refs <= 0) {
    entry.texture.dispose();
    cache.delete(key);
  }
}

/**
 * Convenience helper: returns a binding controller that acquires a texture
 * and safely assigns it to a material property on decode, even if materials
 * swap between placeholder and decoded texture.
 */
export function bindTextureToMaterial(
  bagKeys: V2AssetKey[],
  key: V2AssetKey,
  maxAnisotropy: number,
  apply: (tex: THREE.Texture) => void
): THREE.Texture {
  bagKeys.push(key);
  const initial = acquireV2Texture(key, maxAnisotropy, (decoded) => {
    apply(decoded);
  });
  apply(initial);
  return initial;
}

export function disposeAllV2Textures(): void {
  cache.forEach((entry) => {
    entry.texture.dispose();
  });
  cache.clear();
  if (typeof window !== 'undefined') {
    window.__KN_V2_PENDING__ = 0;
  }
}
