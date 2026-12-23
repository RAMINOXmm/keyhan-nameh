import * as THREE from 'three';

/**
 * Deterministic procedural CanvasTexture generator for Keyhan-Nameh's 3D Universe.
 * All planetary textures are synthesized on 3D unit-sphere coordinates so equirectangular
 * maps have zero longitudinal seam and zero polar pinching. No external image fetches.
 */

export interface EarthTextureSet {
  diffuse: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
  roughness: THREE.CanvasTexture;
  clouds: THREE.CanvasTexture;
  night: THREE.CanvasTexture;
}

export interface TexturePair {
  diffuse: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
}

export interface LavaTextureSet {
  diffuse: THREE.CanvasTexture;
  emissive: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
}

const textureCache = new Map<string, THREE.CanvasTexture>();

// ---------------------------------------------------------------------------
// Deterministic PRNG & fast 3D value noise (zero sin() calls inside inner loop)
// ---------------------------------------------------------------------------

function hash3(ix: number, iy: number, iz: number, seed: number): number {
  let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(iz, 2147483647) + Math.imul(seed, 1274126177);
  n = (n ^ (n >>> 13)) | 0;
  n = Math.imul(n, 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function fade(t: number): number {
  return t * t * (3 - 2 * t);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function noise3(x: number, y: number, z: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);
  const fx = fade(x - ix);
  const fy = fade(y - iy);
  const fz = fade(z - iz);

  const n000 = hash3(ix, iy, iz, seed);
  const n100 = hash3(ix + 1, iy, iz, seed);
  const n010 = hash3(ix, iy + 1, iz, seed);
  const n110 = hash3(ix + 1, iy + 1, iz, seed);
  const n001 = hash3(ix, iy, iz + 1, seed);
  const n101 = hash3(ix + 1, iy, iz + 1, seed);
  const n011 = hash3(ix, iy + 1, iz + 1, seed);
  const n111 = hash3(ix + 1, iy + 1, iz + 1, seed);

  const nx00 = lerp(n000, n100, fx);
  const nx10 = lerp(n010, n110, fx);
  const nx01 = lerp(n001, n101, fx);
  const nx11 = lerp(n011, n111, fx);

  return lerp(lerp(nx00, nx10, fy), lerp(nx01, nx11, fy), fz);
}

function fbm3(x: number, y: number, z: number, seed: number, octaves: number): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * noise3(x * freq, y * freq, z * freq, seed + i * 31);
    norm += amp;
    freq *= 2.03;
    amp *= 0.5;
  }
  return sum / norm;
}

function ridged3(x: number, y: number, z: number, seed: number, octaves: number): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    const n = 1 - Math.abs(noise3(x * freq, y * freq, z * freq, seed + i * 47) * 2 - 1);
    sum += amp * n * n;
    norm += amp;
    freq *= 2.07;
    amp *= 0.5;
  }
  return sum / norm;
}

function mulberry32(seed: number): () => number {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function configureTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  anisotropy = 4,
  wrapS: THREE.Wrapping = THREE.RepeatWrapping,
  wrapT: THREE.Wrapping = THREE.ClampToEdgeWrapping
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = wrapS;
  tex.wrapT = wrapT;
  tex.anisotropy = Math.max(1, anisotropy);
  tex.needsUpdate = true;
  return tex;
}

function hexToRgb(hex: string): [number, number, number] {
  const c = new THREE.Color(hex);
  return [Math.round(c.r * 255), Math.round(c.g * 255), Math.round(c.b * 255)];
}

function mixRgb(
  a: readonly [number, number, number],
  b: readonly [number, number, number],
  t: number
): [number, number, number] {
  const k = clamp01(t);
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

/**
 * Equirectangular UV to unit sphere normal aligned with Three.js SphereGeometry:
 * lon=0 aligns cleanly along +X/-Z seam.
 */
function uvToSphere(u: number, v: number): [number, number, number] {
  const phi = v * Math.PI;
  const theta = u * Math.PI * 2;
  const sinPhi = Math.sin(phi);
  return [-Math.cos(theta) * sinPhi, Math.cos(phi), Math.sin(theta) * sinPhi];
}

/** Convert (latDeg, lonDeg) into unit sphere vector for macro geography blobs. */
function latLonVec(latDeg: number, lonDeg: number): [number, number, number] {
  const lat = (latDeg * Math.PI) / 180;
  const lon = (lonDeg * Math.PI) / 180;
  const cosLat = Math.cos(lat);
  return [cosLat * Math.cos(lon), Math.sin(lat), -cosLat * Math.sin(lon)];
}

interface MacroBlob {
  x: number;
  y: number;
  z: number;
  r: number;
  w: number;
  stretchLon?: number;
}

function blob(lat: number, lon: number, radiusRad: number, weight: number): MacroBlob {
  const [x, y, z] = latLonVec(lat, lon);
  return { x, y, z, r: radiusRad, w: weight };
}

// ---------------------------------------------------------------------------
// Earth Texture Set (1024x512 hero quality — single elevation pass!)
// ---------------------------------------------------------------------------

const EARTH_CONTINENTS: MacroBlob[] = [
  // North America
  blob(56, -110, 0.42, 0.92),
  blob(42, -98, 0.36, 0.98),
  blob(32, -104, 0.24, 0.72),
  blob(64, -148, 0.22, 0.76), // Alaska
  blob(21, -101, 0.16, 0.65), // Mexico
  blob(13, -86, 0.12, 0.56),  // Central America
  // Greenland
  blob(73, -42, 0.24, 0.94),
  // South America
  blob(-5, -62, 0.32, 0.98),
  blob(-18, -56, 0.28, 0.96),
  blob(-34, -64, 0.22, 0.85),
  blob(-48, -70, 0.14, 0.72),
  // Europe
  blob(48, 12, 0.24, 0.86),
  blob(56, 26, 0.24, 0.88),
  blob(63, 18, 0.17, 0.72),   // Scandinavia
  blob(40, -4, 0.12, 0.68),   // Iberia
  blob(54, -2, 0.09, 0.58),   // UK
  // Africa
  blob(24, 8, 0.38, 1.05),    // Sahara / N Africa
  blob(12, 26, 0.34, 1.0),
  blob(-2, 24, 0.28, 0.96),
  blob(-18, 25, 0.26, 0.96),
  blob(-29, 24, 0.17, 0.82),
  blob(-19, 47, 0.11, 0.64),  // Madagascar
  // Middle East & Eurasia
  blob(25, 45, 0.22, 0.88),   // Arabia
  blob(33, 53, 0.2, 0.85),    // Iran / Persia
  blob(56, 62, 0.38, 1.04),
  blob(62, 108, 0.42, 1.02),
  blob(65, 146, 0.26, 0.82),
  blob(42, 92, 0.36, 1.04),   // Central Asia / Tibet
  blob(32, 112, 0.28, 0.94),  // China
  blob(20, 78, 0.23, 0.88),   // India
  blob(15, 102, 0.19, 0.76),  // SE Asia
  blob(36, 138, 0.11, 0.62),  // Japan
  blob(0, 114, 0.14, 0.56),   // Borneo / Maritime SE Asia
  // Australia & New Zealand
  blob(-25, 134, 0.28, 0.96),
  blob(-21, 143, 0.18, 0.74),
  blob(-42, 173, 0.1, 0.58),
  // Ocean cutouts (carve Mediterranean, Gulf of Mexico, Hudson Bay, Red Sea)
  blob(36, 18, 0.17, -0.78),
  blob(25, -90, 0.16, -0.68),
  blob(60, -84, 0.14, -0.62),
  blob(20, 39, 0.08, -0.48),
  blob(38, 130, 0.11, -0.52), // Sea of Japan
];

// City light hubs (lat, lon, angular radius, intensity)
const EARTH_CITY_HUBS: MacroBlob[] = [
  blob(40.7, -74, 0.18, 1.0),    // US East Coast
  blob(34.0, -118, 0.14, 0.85),  // California
  blob(41.8, -87.6, 0.14, 0.82), // US Midwest
  blob(19.4, -99.1, 0.09, 0.68), // Mexico City
  blob(-23.5, -46.6, 0.11, 0.72),// SE Brazil
  blob(-34.6, -58.4, 0.08, 0.6), // Buenos Aires
  blob(51.5, -0.1, 0.15, 0.95),  // Western Europe
  blob(45.5, 9.2, 0.15, 0.9),    // Italy / Central Europe
  blob(55.7, 37.6, 0.12, 0.72),  // Moscow
  blob(30.0, 31.2, 0.09, 0.92),  // Nile Delta
  blob(35.7, 51.4, 0.1, 0.78),   // Tehran / Iran
  blob(25.2, 55.3, 0.08, 0.7),   // Persian Gulf
  blob(28.6, 77.2, 0.18, 0.95),  // Northern India
  blob(19.0, 72.8, 0.13, 0.8),   // West/South India
  blob(31.2, 121.5, 0.18, 1.0),  // East China
  blob(39.9, 116.4, 0.15, 0.92), // North China
  blob(22.3, 114.1, 0.13, 0.85), // Pearl River
  blob(35.7, 139.7, 0.12, 1.0),  // Tokyo / Japan
  blob(37.5, 127.0, 0.08, 0.8),  // Korea
  blob(-6.2, 106.8, 0.09, 0.58), // Java
  blob(-33.8, 151.2, 0.08, 0.65),// Sydney
  blob(-26.2, 28.0, 0.08, 0.55), // Johannesburg
];

function evalBlobs(nx: number, ny: number, nz: number, blobs: MacroBlob[]): number {
  let acc = 0;
  for (let i = 0; i < blobs.length; i++) {
    const b = blobs[i];
    const dx = nx - b.x;
    const dy = ny - b.y;
    const dz = nz - b.z;
    const d2 = dx * dx + dy * dy + dz * dz;
    const r2 = b.r * b.r;
    if (d2 < r2 * 2.8) {
      acc += b.w * Math.exp(-d2 / (r2 * 0.58));
    }
  }
  return acc;
}

export function getEarthTextures(maxAnisotropy = 4): EarthTextureSet {
  const cDiff = textureCache.get('earth_diffuse');
  const cBump = textureCache.get('earth_bump');
  const cRough = textureCache.get('earth_rough');
  const cClouds = textureCache.get('earth_clouds');
  const cNight = textureCache.get('earth_night');
  if (cDiff && cBump && cRough && cClouds && cNight) {
    return { diffuse: cDiff, bump: cBump, roughness: cRough, clouds: cClouds, night: cNight };
  }

  const w = 1024;
  const h = 512;
  const [diffCanvas, diffCtx] = makeCanvas(w, h);
  const [bumpCanvas, bumpCtx] = makeCanvas(w, h);
  const [roughCanvas, roughCtx] = makeCanvas(w, h);
  const [cloudCanvas, cloudCtx] = makeCanvas(w, h);
  const [nightCanvas, nightCtx] = makeCanvas(w, h);

  const diffImg = diffCtx.createImageData(w, h);
  const bumpImg = bumpCtx.createImageData(w, h);
  const roughImg = roughCtx.createImageData(w, h);
  const cloudImg = cloudCtx.createImageData(w, h);
  const nightImg = nightCtx.createImageData(w, h);

  const dData = diffImg.data;
  const bData = bumpImg.data;
  const rData = roughImg.data;
  const clData = cloudImg.data;
  const nData = nightImg.data;

  const deepOcean: readonly [number, number, number] = [8, 26, 60];
  const midOcean: readonly [number, number, number] = [16, 56, 112];
  const shelfOcean: readonly [number, number, number] = [34, 128, 162];
  const lushForest: readonly [number, number, number] = [32, 82, 42];
  const savanna: readonly [number, number, number] = [104, 110, 56];
  const desert: readonly [number, number, number] = [194, 158, 102];
  const rock: readonly [number, number, number] = [104, 90, 76];
  const snow: readonly [number, number, number] = [234, 240, 246];
  const iceCap: readonly [number, number, number] = [218, 232, 244];

  for (let y = 0; y < h; y++) {
    const v = (y + 0.5) / h;
    for (let x = 0; x < w; x++) {
      const u = (x + 0.5) / w;
      const [nx, ny, nz] = uvToSphere(u, v);
      const absLat = Math.abs(ny);

      // Multi-scale domain warp for sharp, recognizable natural coastlines
      const wx = fbm3(nx * 2.4 + 1.3, ny * 2.4 - 0.7, nz * 2.4 + 2.1, 11, 3) - 0.5;
      const wz = fbm3(nx * 2.4 - 2.4, ny * 2.4 + 1.9, nz * 2.4 - 1.2, 29, 3) - 0.5;
      const contNoise = fbm3((nx + wx * 0.22) * 4.4, ny * 4.4, (nz + wz * 0.22) * 4.4, 101, 4);
      const coastFine = fbm3(nx * 14.5 + wx * 0.4, ny * 14.5, nz * 14.5 + wz * 0.4, 149, 3) - 0.5;
      const detail = ridged3(nx * 10.5, ny * 10.5, nz * 10.5, 211, 3);

      const macro = evalBlobs(nx + wx * 0.13, ny + wz * 0.055, nz + wz * 0.13, EARTH_CONTINENTS);
      // Antarctica landmass around South Pole
      const antarctica = smoothstep(0.84, 0.96, -ny + (contNoise - 0.5) * 0.1) * 1.15;
      const elevation = macro + (contNoise - 0.48) * 0.66 + coastFine * 0.14 + antarctica - 0.46;

      const idx = (y * w + x) * 4;

      if (elevation <= 0) {
        // Ocean bathymetry with crisp turquoise continental shelves
        const depth = clamp01(-elevation / 0.52);
        const shelf = smoothstep(0.055, 0.0, -elevation);
        let col = mixRgb(midOcean, deepOcean, smoothstep(0.04, 0.82, depth));
        col = mixRgb(col, shelfOcean, shelf * 0.76);

        // Arctic sea ice edge
        const seaIce = smoothstep(0.88, 0.96, absLat + (contNoise - 0.5) * 0.08);
        col = mixRgb(col, iceCap, seaIce * 0.95);

        dData[idx] = col[0];
        dData[idx + 1] = col[1];
        dData[idx + 2] = col[2];
        dData[idx + 3] = 255;

        bData[idx] = bData[idx + 1] = bData[idx + 2] = seaIce > 0.4 ? 130 : 114;
        bData[idx + 3] = 255;

        // Smooth glossy oceans (roughness ~0.22), matte sea ice (~0.58)
        const rough = Math.round(lerp(56, 150, seaIce));
        rData[idx] = rData[idx + 1] = rData[idx + 2] = rough;
        rData[idx + 3] = 255;

        nData[idx] = nData[idx + 1] = nData[idx + 2] = 0;
        nData[idx + 3] = 255;
      } else {
        // Land biomes with crisper relief and coastline rim
        const height = clamp01(elevation * 1.45 + (detail - 0.38) * 0.42);
        const aridity =
          smoothstep(0.16, 0.35, absLat) *
          smoothstep(0.62, 0.38, absLat) *
          smoothstep(0.28, 0.68, fbm3(nx * 3.1 + 4, ny * 3.1, nz * 3.1 - 3, 307, 3));

        // Extra Sahara/Arabia/Outback warmth
        const desertBelt = smoothstep(0.15, 0.58, absLat) * smoothstep(0.68, 0.4, absLat);
        let col = mixRgb(lushForest, savanna, smoothstep(0.22, 0.66, absLat) * 0.72 + aridity * 0.45);
        col = mixRgb(col, desert, clamp01(aridity * 0.96 + desertBelt * 0.28 * (0.4 + contNoise)));
        // Rockies / Andes / Himalayas / Alps shading
        const mountainMask = smoothstep(0.42, 0.82, height);
        col = mixRgb(col, rock, mountainMask * 0.88);
        // Polar snow & high peaks
        const snowLine = clamp01(smoothstep(0.77, 0.93, absLat + (height - 0.2) * 0.28) + smoothstep(0.84, 0.96, height));
        col = mixRgb(col, snow, snowLine);

        // Crisp narrow shoreline highlight
        const coast = smoothstep(0.032, 0.0, elevation);
        col = mixRgb(col, [162, 150, 108], coast * 0.5 * (1 - snowLine));

        // Sharper albedo micro-detail
        const shade = 0.84 + detail * 0.32;
        dData[idx] = Math.min(255, col[0] * shade);
        dData[idx + 1] = Math.min(255, col[1] * shade);
        dData[idx + 2] = Math.min(255, col[2] * shade);
        dData[idx + 3] = 255;

        const bumpVal = Math.min(255, Math.round(138 + height * 116));
        bData[idx] = bData[idx + 1] = bData[idx + 2] = bumpVal;
        bData[idx + 3] = 255;

        // Matte continents (~0.86), slightly smoother snow/ice (~0.55)
        const rough = Math.round(lerp(222, 142, snowLine));
        rData[idx] = rData[idx + 1] = rData[idx + 2] = rough;
        rData[idx + 3] = 255;

        // Night city lights along realistic temperate hubs (never on poles or deep deserts)
        const hub = evalBlobs(nx, ny, nz, EARTH_CITY_HUBS);
        const cityMask =
          hub *
          smoothstep(0.72, 0.45, absLat) *
          smoothstep(0.72, 0.15, mountainMask) *
          smoothstep(0.0, 0.05, elevation);
        if (cityMask > 0.08) {
          const fineSpeck = noise3(nx * 92, ny * 92, nz * 92, 601);
          const medCluster = noise3(nx * 36, ny * 36, nz * 36, 709);
          const sparkle = smoothstep(0.4, 0.86, fineSpeck * 0.72 + medCluster * 0.42);
          const intensity = clamp01(cityMask * sparkle * 1.55);
          nData[idx] = Math.min(255, Math.round(255 * intensity));
          nData[idx + 1] = Math.min(255, Math.round(205 * intensity));
          nData[idx + 2] = Math.min(255, Math.round(115 * intensity));
        } else {
          nData[idx] = nData[idx + 1] = nData[idx + 2] = 0;
        }
        nData[idx + 3] = 255;
      }

      // Delicate feathery cloud swirls (clear continents visible underneath!)
      const swirl = fbm3(nx * 3.1 + nz * 0.7, ny * 5.8, nz * 3.1 - nx * 0.7, 821, 4);
      const fineWisp = fbm3(nx * 10.5 + swirl * 1.3, ny * 13.0, nz * 10.5 - swirl * 1.1, 919, 3);
      const cloudVal = smoothstep(0.58, 0.85, swirl * 0.62 + fineWisp * 0.5);
      const cAlpha = Math.round(cloudVal * 168);
      clData[idx] = 244;
      clData[idx + 1] = 248;
      clData[idx + 2] = 254;
      clData[idx + 3] = cAlpha;
    }
  }

  diffCtx.putImageData(diffImg, 0, 0);
  bumpCtx.putImageData(bumpImg, 0, 0);
  roughCtx.putImageData(roughImg, 0, 0);
  cloudCtx.putImageData(cloudImg, 0, 0);
  nightCtx.putImageData(nightImg, 0, 0);

  const diffuse = configureTexture(diffCanvas, true, maxAnisotropy);
  const bump = configureTexture(bumpCanvas, false, maxAnisotropy);
  const roughness = configureTexture(roughCanvas, false, maxAnisotropy);
  const clouds = configureTexture(cloudCanvas, true, maxAnisotropy);
  const night = configureTexture(nightCanvas, true, maxAnisotropy);

  textureCache.set('earth_diffuse', diffuse);
  textureCache.set('earth_bump', bump);
  textureCache.set('earth_rough', roughness);
  textureCache.set('earth_clouds', clouds);
  textureCache.set('earth_night', night);
  return { diffuse, bump, roughness, clouds, night };
}

// ---------------------------------------------------------------------------
// Cratered Sphere Generator (Moon, Mercury, Ceres, Rocky exoplanets)
// ---------------------------------------------------------------------------

interface Crater {
  x: number;
  y: number;
  z: number;
  r: number;
  depth: number;
  ray: boolean;
}

function buildCraterList(seed: number, count: number, minR: number, maxR: number): Crater[] {
  const rng = mulberry32(seed);
  const list: Crater[] = [];
  for (let i = 0; i < count; i++) {
    const z = rng() * 2 - 1;
    const theta = rng() * Math.PI * 2;
    const s = Math.sqrt(Math.max(0, 1 - z * z));
    const r = minR + Math.pow(rng(), 2.4) * (maxR - minR);
    list.push({
      x: Math.cos(theta) * s,
      y: z,
      z: Math.sin(theta) * s,
      r,
      depth: 0.45 + rng() * 0.55,
      ray: i < 5 && r > minR * 2.2,
    });
  }
  return list;
}

function buildCrateredTextures(
  key: string,
  w: number,
  h: number,
  seed: number,
  darkColor: readonly [number, number, number],
  midColor: readonly [number, number, number],
  brightColor: readonly [number, number, number],
  mariaStrength: number,
  craterCount: number,
  maxAnisotropy: number
): TexturePair {
  const cDiff = textureCache.get(`${key}_diff`);
  const cBump = textureCache.get(`${key}_bump`);
  if (cDiff && cBump) return { diffuse: cDiff, bump: cBump };

  const [diffCanvas, diffCtx] = makeCanvas(w, h);
  const [bumpCanvas, bumpCtx] = makeCanvas(w, h);
  const diffImg = diffCtx.createImageData(w, h);
  const bumpImg = bumpCtx.createImageData(w, h);
  const dData = diffImg.data;
  const bData = bumpImg.data;

  const craters = buildCraterList(seed + 17, craterCount, 0.032, 0.24);

  for (let y = 0; y < h; y++) {
    const v = (y + 0.5) / h;
    for (let x = 0; x < w; x++) {
      const u = (x + 0.5) / w;
      const [nx, ny, nz] = uvToSphere(u, v);

      const base = fbm3(nx * 3.8, ny * 3.8, nz * 3.8, seed, 4);
      const fine = fbm3(nx * 14, ny * 14, nz * 14, seed + 53, 3);
      const maria = mariaStrength > 0 ? smoothstep(0.45, 0.68, fbm3(nx * 2.1 + 1.5, ny * 2.1, nz * 2.1 - 0.8, seed + 97, 3)) * mariaStrength : 0;

      let height = 0.5 + (base - 0.5) * 0.28 + (fine - 0.5) * 0.14 - maria * 0.12;
      let rimLight = 0;

      for (let i = 0; i < craters.length; i++) {
        const c = craters[i];
        const dx = nx - c.x;
        const dy = ny - c.y;
        const dz = nz - c.z;
        const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (dist < c.r * 1.45) {
          const t = dist / c.r;
          if (t < 0.78) {
            // Concave bowl
            const bowl = 1 - (t / 0.78) * (t / 0.78);
            height -= bowl * 0.18 * c.depth;
            rimLight -= bowl * 0.1;
          } else if (t < 1.15) {
            // Raised ejecta rim
            const rt = (t - 0.78) / 0.37;
            const rim = Math.sin(rt * Math.PI);
            height += rim * 0.11 * c.depth;
            rimLight += rim * (c.ray ? 0.26 : 0.14);
          } else if (c.ray) {
            const fadeOut = 1 - (t - 1.15) / 0.3;
            rimLight += fadeOut * 0.1;
          }
        }
      }

      const albedoT = clamp01(0.46 + (base - 0.5) * 0.55 - maria * 0.62 + rimLight + (fine - 0.5) * 0.18);
      const col = albedoT < 0.5
        ? mixRgb(darkColor, midColor, albedoT * 2)
        : mixRgb(midColor, brightColor, (albedoT - 0.5) * 2);

      const idx = (y * w + x) * 4;
      dData[idx] = Math.min(255, Math.max(0, col[0]));
      dData[idx + 1] = Math.min(255, Math.max(0, col[1]));
      dData[idx + 2] = Math.min(255, Math.max(0, col[2]));
      dData[idx + 3] = 255;

      const bVal = Math.min(255, Math.max(0, Math.round(height * 255)));
      bData[idx] = bData[idx + 1] = bData[idx + 2] = bVal;
      bData[idx + 3] = 255;
    }
  }

  diffCtx.putImageData(diffImg, 0, 0);
  bumpCtx.putImageData(bumpImg, 0, 0);
  const diffuse = configureTexture(diffCanvas, true, maxAnisotropy);
  const bump = configureTexture(bumpCanvas, false, maxAnisotropy);
  textureCache.set(`${key}_diff`, diffuse);
  textureCache.set(`${key}_bump`, bump);
  return { diffuse, bump };
}

export function getMoonTextures(maxAnisotropy = 4): TexturePair {
  return buildCrateredTextures(
    'moon',
    512,
    256,
    404,
    [92, 92, 96],
    [166, 165, 162],
    [224, 222, 218],
    0.75,
    95,
    maxAnisotropy
  );
}

export function getMercuryTextures(maxAnisotropy = 4): TexturePair {
  return buildCrateredTextures(
    'mercury',
    512,
    256,
    181,
    [88, 84, 79],
    [146, 139, 130],
    [198, 191, 180],
    0.25,
    120,
    maxAnisotropy
  );
}

export function getCeresTextures(maxAnisotropy = 4): TexturePair {
  return buildCrateredTextures(
    'ceres',
    512,
    256,
    233,
    [76, 76, 79],
    [122, 120, 118],
    [172, 170, 166],
    0.18,
    70,
    maxAnisotropy
  );
}

// ---------------------------------------------------------------------------
// Mars (rust canyons, dark basalt plains, polar ice caps)
// ---------------------------------------------------------------------------

export function getMarsTextures(maxAnisotropy = 4): TexturePair {
  const cDiff = textureCache.get('mars_diff');
  const cBump = textureCache.get('mars_bump');
  if (cDiff && cBump) return { diffuse: cDiff, bump: cBump };

  const w = 512;
  const h = 256;
  const [diffCanvas, diffCtx] = makeCanvas(w, h);
  const [bumpCanvas, bumpCtx] = makeCanvas(w, h);
  const diffImg = diffCtx.createImageData(w, h);
  const bumpImg = bumpCtx.createImageData(w, h);
  const dData = diffImg.data;
  const bData = bumpImg.data;

  const darkBasalt: readonly [number, number, number] = [108, 52, 34];
  const rustMid: readonly [number, number, number] = [184, 92, 52];
  const brightDust: readonly [number, number, number] = [218, 142, 92];
  const polarCap: readonly [number, number, number] = [238, 232, 224];

  const craters = buildCraterList(555, 48, 0.04, 0.16);

  for (let y = 0; y < h; y++) {
    const v = (y + 0.5) / h;
    for (let x = 0; x < w; x++) {
      const u = (x + 0.5) / w;
      const [nx, ny, nz] = uvToSphere(u, v);
      const absLat = Math.abs(ny);

      const macro = fbm3(nx * 2.6, ny * 2.6, nz * 2.6, 511, 4);
      const detail = ridged3(nx * 8.2, ny * 8.2, nz * 8.2, 577, 3);

      // Valles Marineris equatorial scar
      const canyonLat = Math.exp(-Math.pow((ny + 0.14) * 14, 2));
      const canyonLon = smoothstep(0.32, 0.42, u) * smoothstep(0.68, 0.58, u);
      const canyon = canyonLat * canyonLon * (0.65 + detail * 0.5);

      let height = 0.5 + (macro - 0.5) * 0.34 + (detail - 0.45) * 0.18 - canyon * 0.36;
      for (let i = 0; i < craters.length; i++) {
        const c = craters[i];
        const dx = nx - c.x;
        const dy = ny - c.y;
        const dz = nz - c.z;
        const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (dist < c.r) {
          const t = dist / c.r;
          height -= (1 - t * t) * 0.08 * c.depth;
        }
      }

      let col = mixRgb(darkBasalt, rustMid, smoothstep(0.28, 0.62, macro));
      col = mixRgb(col, brightDust, smoothstep(0.55, 0.88, macro) * 0.72 + (detail - 0.5) * 0.15);
      // Dark canyon floor
      col = mixRgb(col, [78, 36, 24], clamp01(canyon * 0.82));
      // Polar ice caps
      const ice = smoothstep(0.86, 0.94, absLat + (macro - 0.5) * 0.07);
      col = mixRgb(col, polarCap, ice);

      const idx = (y * w + x) * 4;
      dData[idx] = Math.min(255, Math.max(0, col[0]));
      dData[idx + 1] = Math.min(255, Math.max(0, col[1]));
      dData[idx + 2] = Math.min(255, Math.max(0, col[2]));
      dData[idx + 3] = 255;

      const bVal = Math.min(255, Math.max(0, Math.round(height * 255)));
      bData[idx] = bData[idx + 1] = bData[idx + 2] = bVal;
      bData[idx + 3] = 255;
    }
  }

  diffCtx.putImageData(diffImg, 0, 0);
  bumpCtx.putImageData(bumpImg, 0, 0);
  const diffuse = configureTexture(diffCanvas, true, maxAnisotropy);
  const bump = configureTexture(bumpCanvas, false, maxAnisotropy);
  textureCache.set('mars_diff', diffuse);
  textureCache.set('mars_bump', bump);
  return { diffuse, bump };
}

// ---------------------------------------------------------------------------
// Banded Atmospheres (Venus, Jupiter, Saturn, Uranus, Neptune, Exo-giants)
// ---------------------------------------------------------------------------

export function getVenusTexture(maxAnisotropy = 4): THREE.CanvasTexture {
  const cached = textureCache.get('venus');
  if (cached) return cached;

  const w = 512;
  const h = 256;
  const [canvas, ctx] = makeCanvas(w, h);
  const img = ctx.createImageData(w, h);
  const d = img.data;

  const deepOchre: readonly [number, number, number] = [176, 134, 72];
  const creamGold: readonly [number, number, number] = [234, 206, 148];
  const paleSulphur: readonly [number, number, number] = [212, 178, 114];

  for (let y = 0; y < h; y++) {
    const v = (y + 0.5) / h;
    for (let x = 0; x < w; x++) {
      const u = (x + 0.5) / w;
      const [nx, ny, nz] = uvToSphere(u, v);
      // Chevron super-rotation pattern
      const chev = Math.abs(ny) * 1.4;
      const warp = fbm3(nx * 2.5 + chev, ny * 6.5, nz * 2.5 - chev, 313, 4);
      const band = Math.sin((ny * 10 + warp * 2.4) * Math.PI) * 0.5 + 0.5;
      let col = mixRgb(deepOchre, paleSulphur, band);
      col = mixRgb(col, creamGold, smoothstep(0.42, 0.85, warp));
      const idx = (y * w + x) * 4;
      d[idx] = col[0];
      d[idx + 1] = col[1];
      d[idx + 2] = col[2];
      d[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  const tex = configureTexture(canvas, true, maxAnisotropy);
  textureCache.set('venus', tex);
  return tex;
}

export function getJupiterTexture(maxAnisotropy = 4): THREE.CanvasTexture {
  const cached = textureCache.get('jupiter');
  if (cached) return cached;

  const w = 1024;
  const h = 512;
  const [canvas, ctx] = makeCanvas(w, h);
  const img = ctx.createImageData(w, h);
  const d = img.data;

  const palette: ReadonlyArray<readonly [number, number, number]> = [
    [138, 128, 116], // Polar muted taupe
    [224, 210, 186], // Zone cream
    [176, 112, 72],  // Belt copper
    [234, 224, 202], // Equatorial bright cream
    [192, 134, 88],  // North equatorial belt
    [214, 194, 162], // Mid zone
    [152, 98, 66],   // South equatorial belt
    [228, 214, 190], // Soft cream
    [136, 124, 112], // South polar slate
  ];

  // Great Red Spot coordinates on sphere (southern tropical zone)
  const [grsX, grsY, grsZ] = latLonVec(-22, -40);

  for (let y = 0; y < h; y++) {
    const v = (y + 0.5) / h;
    for (let x = 0; x < w; x++) {
      const u = (x + 0.5) / w;
      const [nx, ny, nz] = uvToSphere(u, v);

      const eddy = fbm3(nx * 5.4, ny * 18.0, nz * 5.4, 701, 4) - 0.5;
      const fine = fbm3(nx * 14.0 + eddy * 1.4, ny * 26.0, nz * 14.0 - eddy * 1.4, 733, 3) - 0.5;
      const latBand = clamp01(0.5 - ny * 0.5 + eddy * 0.085 + fine * 0.025);
      const pIdx = latBand * (palette.length - 1);
      const i0 = Math.floor(pIdx);
      const i1 = Math.min(palette.length - 1, i0 + 1);
      let col = mixRgb(palette[i0], palette[i1], pIdx - i0);

      // Subtle festoon contrast between zones
      const bandWave = Math.sin(ny * 34 + eddy * 6.5) * 0.07;
      col = [col[0] * (1 + bandWave), col[1] * (1 + bandWave * 0.9), col[2] * (1 + bandWave * 0.75)];

      // Great Red Spot anticyclone oval
      const dx = (nx - grsX) * 0.72;
      const dy = (ny - grsY) * 1.75;
      const dz = (nz - grsZ) * 0.72;
      const grsDist = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (grsDist < 0.21) {
        const gt = grsDist / 0.21;
        const swirlRing = Math.sin(gt * 14 + eddy * 8) * 0.14;
        const spotCore: readonly [number, number, number] = [194, 82, 50];
        const spotRim: readonly [number, number, number] = [218, 134, 86];
        const spotCol = mixRgb(spotCore, spotRim, clamp01(gt + swirlRing));
        const mask = smoothstep(1.0, 0.28, gt);
        col = mixRgb(col, spotCol, mask * 0.94);
      }

      const idx = (y * w + x) * 4;
      d[idx] = Math.min(255, Math.max(0, col[0]));
      d[idx + 1] = Math.min(255, Math.max(0, col[1]));
      d[idx + 2] = Math.min(255, Math.max(0, col[2]));
      d[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  const tex = configureTexture(canvas, true, maxAnisotropy);
  textureCache.set('jupiter', tex);
  return tex;
}

export function getSaturnTexture(maxAnisotropy = 4): THREE.CanvasTexture {
  const cached = textureCache.get('saturn');
  if (cached) return cached;

  const w = 512;
  const h = 256;
  const [canvas, ctx] = makeCanvas(w, h);
  const img = ctx.createImageData(w, h);
  const d = img.data;

  const palette: ReadonlyArray<readonly [number, number, number]> = [
    [136, 132, 114], // North polar muted olive-slate
    [194, 178, 138],
    [226, 206, 162],
    [236, 222, 184], // Bright equatorial cream
    [214, 190, 142],
    [232, 214, 172],
    [192, 170, 128],
    [152, 140, 118],
  ];

  for (let y = 0; y < h; y++) {
    const v = (y + 0.5) / h;
    for (let x = 0; x < w; x++) {
      const u = (x + 0.5) / w;
      const [nx, ny, nz] = uvToSphere(u, v);
      const eddy = fbm3(nx * 3.0, ny * 14.0, nz * 3.0, 809, 3) - 0.5;
      const latBand = clamp01(0.5 - ny * 0.5 + eddy * 0.032);
      const pIdx = latBand * (palette.length - 1);
      const i0 = Math.floor(pIdx);
      const i1 = Math.min(palette.length - 1, i0 + 1);
      let col = mixRgb(palette[i0], palette[i1], pIdx - i0);
      const ripple = Math.sin(ny * 42 + eddy * 2.5) * 0.04;
      col = [col[0] * (1 + ripple), col[1] * (1 + ripple), col[2] * (1 + ripple)];
      const idx = (y * w + x) * 4;
      d[idx] = Math.min(255, Math.max(0, col[0]));
      d[idx + 1] = Math.min(255, Math.max(0, col[1]));
      d[idx + 2] = Math.min(255, Math.max(0, col[2]));
      d[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  const tex = configureTexture(canvas, true, maxAnisotropy);
  textureCache.set('saturn', tex);
  return tex;
}

/**
 * High-resolution radial Saturn Ring texture (U: inner edge 0 -> outer edge 1).
 * Includes D ring haze, C ring smoky band, B ring bright ringlets,
 * crisp transparent Cassini Division, A ring, Encke Gap, and thin F ring strand.
 */
export function getSaturnRingTexture(maxAnisotropy = 4): THREE.CanvasTexture {
  const cached = textureCache.get('saturn_ring');
  if (cached) return cached;

  const w = 1024;
  const h = 16;
  const [canvas, ctx] = makeCanvas(w, h);
  const img = ctx.createImageData(w, h);
  const d = img.data;

  for (let x = 0; x < w; x++) {
    const t = x / (w - 1); // 0 = inner, 1 = outer
    const fine1 = Math.sin(t * 280) * 0.5 + 0.5;
    const fine2 = Math.sin(t * 620 + 1.4) * 0.5 + 0.5;
    const fine3 = Math.cos(t * 140 + 0.8) * 0.5 + 0.5;
    const ringlet = 0.72 + fine1 * 0.16 + fine2 * 0.08 + fine3 * 0.08;

    let alpha = 0;
    let col: readonly [number, number, number] = [208, 190, 152];

    if (t < 0.05) {
      // Inner soft edge fade
      alpha = smoothstep(0.0, 0.05, t) * 0.14;
      col = [152, 138, 118];
    } else if (t < 0.24) {
      // C Ring (crepe ring — translucent warm slate-sand)
      const ct = (t - 0.05) / 0.19;
      alpha = (0.14 + ct * 0.24) * (0.8 + fine1 * 0.25);
      col = mixRgb([152, 140, 120], [186, 168, 136], ct);
    } else if (t < 0.585) {
      // B Ring (bright dense champagne-gold with crisp micro-ringlets)
      const bt = (t - 0.24) / 0.345;
      alpha = (0.76 + Math.sin(bt * Math.PI) * 0.18) * ringlet;
      col = mixRgb([214, 192, 146], [242, 228, 194], 0.4 + fine3 * 0.4 + Math.sin(bt * 9) * 0.15);
    } else if (t < 0.652) {
      // Cassini Division (crisp nearly-empty dark gap!)
      const edge = Math.min(smoothstep(0.585, 0.594, t), smoothstep(0.652, 0.642, t));
      alpha = (1 - edge) * 0.24 + 0.025;
      col = [110, 102, 92];
    } else if (t < 0.915) {
      // A Ring (pale sand-gold) with Encke Gap at ~0.855..0.870
      const at = (t - 0.652) / 0.263;
      const encke = t > 0.852 && t < 0.869 ? 0.08 : 1.0;
      alpha = (0.58 + (1 - at * 0.28) * 0.18) * ringlet * encke;
      col = mixRgb([224, 210, 180], [190, 178, 154], at * 0.65);
    } else if (t > 0.945 && t < 0.968) {
      // Delicate outer F Ring
      const ft = Math.sin(((t - 0.945) / 0.023) * Math.PI);
      alpha = ft * 0.34;
      col = [228, 218, 198];
    } else {
      alpha = 0;
    }

    const r = Math.min(255, Math.max(0, Math.round(col[0])));
    const g = Math.min(255, Math.max(0, Math.round(col[1])));
    const b = Math.min(255, Math.max(0, Math.round(col[2])));
    const a = Math.min(255, Math.max(0, Math.round(alpha * 255)));

    for (let y = 0; y < h; y++) {
      const idx = (y * w + x) * 4;
      d[idx] = r;
      d[idx + 1] = g;
      d[idx + 2] = b;
      d[idx + 3] = a;
    }
  }

  ctx.putImageData(img, 0, 0);
  const tex = configureTexture(canvas, true, maxAnisotropy, THREE.ClampToEdgeWrapping, THREE.ClampToEdgeWrapping);
  textureCache.set('saturn_ring', tex);
  return tex;
}

export function getUranusTexture(maxAnisotropy = 4): THREE.CanvasTexture {
  const cached = textureCache.get('uranus');
  if (cached) return cached;

  const w = 512;
  const h = 256;
  const [canvas, ctx] = makeCanvas(w, h);
  const img = ctx.createImageData(w, h);
  const d = img.data;

  const pole: readonly [number, number, number] = [184, 224, 228];
  const mid: readonly [number, number, number] = [142, 202, 212];
  const bandDeep: readonly [number, number, number] = [116, 178, 196];

  for (let y = 0; y < h; y++) {
    const v = (y + 0.5) / h;
    for (let x = 0; x < w; x++) {
      const u = (x + 0.5) / w;
      const [nx, ny, nz] = uvToSphere(u, v);
      const haze = fbm3(nx * 2.4, ny * 6.0, nz * 2.4, 907, 3) - 0.5;
      let col = mixRgb(bandDeep, mid, Math.sin(ny * 8 + haze * 1.4) * 0.5 + 0.5);
      col = mixRgb(col, pole, smoothstep(0.45, 0.92, Math.abs(ny)) * 0.72);
      const idx = (y * w + x) * 4;
      d[idx] = col[0];
      d[idx + 1] = col[1];
      d[idx + 2] = col[2];
      d[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  const tex = configureTexture(canvas, true, maxAnisotropy);
  textureCache.set('uranus', tex);
  return tex;
}

export function getNeptuneTexture(maxAnisotropy = 4): THREE.CanvasTexture {
  const cached = textureCache.get('neptune');
  if (cached) return cached;

  const w = 512;
  const h = 256;
  const [canvas, ctx] = makeCanvas(w, h);
  const img = ctx.createImageData(w, h);
  const d = img.data;

  const deep: readonly [number, number, number] = [34, 68, 152];
  const cobalt: readonly [number, number, number] = [58, 108, 204];
  const cirrus: readonly [number, number, number] = [194, 218, 244];
  const [spotX, spotY, spotZ] = latLonVec(-18, 45);

  for (let y = 0; y < h; y++) {
    const v = (y + 0.5) / h;
    for (let x = 0; x < w; x++) {
      const u = (x + 0.5) / w;
      const [nx, ny, nz] = uvToSphere(u, v);
      const eddy = fbm3(nx * 4.2, ny * 14.0, nz * 4.2, 977, 4) - 0.5;
      const band = Math.sin((ny * 12 + eddy * 2.2) * Math.PI) * 0.5 + 0.5;
      let col = mixRgb(deep, cobalt, band);

      // High-altitude bright methane cirrus streaks
      const streak = smoothstep(0.68, 0.88, fbm3(nx * 3.0 + eddy, ny * 20.0, nz * 3.0, 991, 3));
      col = mixRgb(col, cirrus, streak * 0.62);

      // Great Dark Spot
      const dx = (nx - spotX) * 0.8;
      const dy = (ny - spotY) * 1.9;
      const dz = (nz - spotZ) * 0.8;
      const sd = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (sd < 0.2) {
        col = mixRgb(col, [20, 40, 102], smoothstep(0.2, 0.05, sd) * 0.72);
      }

      const idx = (y * w + x) * 4;
      d[idx] = col[0];
      d[idx + 1] = col[1];
      d[idx + 2] = col[2];
      d[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  const tex = configureTexture(canvas, true, maxAnisotropy);
  textureCache.set('neptune', tex);
  return tex;
}

export function getPlutoTexture(maxAnisotropy = 4): TexturePair {
  const cDiff = textureCache.get('pluto_diff');
  const cBump = textureCache.get('pluto_bump');
  if (cDiff && cBump) return { diffuse: cDiff, bump: cBump };

  const w = 512;
  const h = 256;
  const [diffCanvas, diffCtx] = makeCanvas(w, h);
  const [bumpCanvas, bumpCtx] = makeCanvas(w, h);
  const diffImg = diffCtx.createImageData(w, h);
  const bumpImg = bumpCtx.createImageData(w, h);
  const dData = diffImg.data;
  const bData = bumpImg.data;

  const tholin: readonly [number, number, number] = [122, 78, 60];
  const tan: readonly [number, number, number] = [188, 162, 138];
  const heartIce: readonly [number, number, number] = [232, 224, 212];

  // Iconic Sputnik Planitia heart lobes
  const [l1x, l1y, l1z] = latLonVec(16, -26);
  const [l2x, l2y, l2z] = latLonVec(14, -8);

  for (let y = 0; y < h; y++) {
    const v = (y + 0.5) / h;
    for (let x = 0; x < w; x++) {
      const u = (x + 0.5) / w;
      const [nx, ny, nz] = uvToSphere(u, v);
      const n = fbm3(nx * 3.8, ny * 3.8, nz * 3.8, 1117, 4);
      const d1 = Math.hypot((nx - l1x) * 0.9, (ny - l1y) * 0.72, (nz - l1z) * 0.9);
      const d2 = Math.hypot((nx - l2x) * 0.95, (ny - l2y) * 0.76, (nz - l2z) * 0.95);
      const heart = Math.max(smoothstep(0.28, 0.14, d1 + (n - 0.5) * 0.08), smoothstep(0.25, 0.12, d2 + (n - 0.5) * 0.08));

      let col = mixRgb(tholin, tan, smoothstep(0.28, 0.72, n + ny * 0.15));
      // Equatorial dark Cthulhu belt
      const cthulhu = smoothstep(0.28, 0.0, Math.abs(ny + 0.12)) * smoothstep(0.55, 0.3, n);
      col = mixRgb(col, [78, 48, 38], cthulhu * 0.75 * (1 - heart));
      col = mixRgb(col, heartIce, heart * 0.96);

      const idx = (y * w + x) * 4;
      dData[idx] = col[0];
      dData[idx + 1] = col[1];
      dData[idx + 2] = col[2];
      dData[idx + 3] = 255;

      const bVal = Math.round(lerp(115 + n * 85, 138, heart));
      bData[idx] = bData[idx + 1] = bData[idx + 2] = bVal;
      bData[idx + 3] = 255;
    }
  }

  diffCtx.putImageData(diffImg, 0, 0);
  bumpCtx.putImageData(bumpImg, 0, 0);
  const diffuse = configureTexture(diffCanvas, true, maxAnisotropy);
  const bump = configureTexture(bumpCanvas, false, maxAnisotropy);
  textureCache.set('pluto_diff', diffuse);
  textureCache.set('pluto_bump', bump);
  return { diffuse, bump };
}

// ---------------------------------------------------------------------------
// Exoplanet Procedural Maps (Ocean, Lava, Tinted Gas Giant, Ice Giant)
// ---------------------------------------------------------------------------

export function getOceanExoTextures(id: string, colorHex: string, maxAnisotropy = 4): TexturePair & { clouds: THREE.CanvasTexture } {
  const key = `ocean_${id}`;
  const cDiff = textureCache.get(`${key}_diff`);
  const cBump = textureCache.get(`${key}_bump`);
  const cCloud = textureCache.get(`${key}_cloud`);
  if (cDiff && cBump && cCloud) return { diffuse: cDiff, bump: cBump, clouds: cCloud };

  const seed = hashString(id);
  const w = 512;
  const h = 256;
  const [diffCanvas, diffCtx] = makeCanvas(w, h);
  const [bumpCanvas, bumpCtx] = makeCanvas(w, h);
  const [cloudCanvas, cloudCtx] = makeCanvas(w, h);
  const diffImg = diffCtx.createImageData(w, h);
  const bumpImg = bumpCtx.createImageData(w, h);
  const cloudImg = cloudCtx.createImageData(w, h);
  const dData = diffImg.data;
  const bData = bumpImg.data;
  const clData = cloudImg.data;

  const tint = hexToRgb(colorHex);
  const oceanDeep = mixRgb([8, 28, 56], tint, 0.25);
  const oceanMid = mixRgb([20, 74, 118], tint, 0.42);
  const landTint: readonly [number, number, number] = [66, 98, 72];
  const shelf = mixRgb([46, 134, 152], tint, 0.4);
  const ice: readonly [number, number, number] = [220, 232, 240];

  for (let y = 0; y < h; y++) {
    const v = (y + 0.5) / h;
    for (let x = 0; x < w; x++) {
      const u = (x + 0.5) / w;
      const [nx, ny, nz] = uvToSphere(u, v);
      const n = fbm3(nx * 3.2, ny * 3.2, nz * 3.2, seed, 4);
      const detail = ridged3(nx * 7.4, ny * 7.4, nz * 7.4, seed + 23, 3);
      const absLat = Math.abs(ny);
      const elev = n - 0.56;

      let col: readonly [number, number, number];
      let bVal = 118;
      if (elev <= 0) {
        col = mixRgb(oceanMid, oceanDeep, smoothstep(0.0, 0.35, -elev));
        col = mixRgb(col, shelf, smoothstep(0.06, 0.0, -elev) * 0.65);
        col = mixRgb(col, ice, smoothstep(0.8, 0.94, absLat + (n - 0.5) * 0.1));
      } else {
        col = mixRgb(landTint, [122, 114, 96], smoothstep(0.12, 0.32, elev + detail * 0.12));
        col = mixRgb(col, ice, smoothstep(0.72, 0.9, absLat));
        bVal = Math.min(255, Math.round(132 + elev * 260 + detail * 40));
      }

      const idx = (y * w + x) * 4;
      dData[idx] = col[0];
      dData[idx + 1] = col[1];
      dData[idx + 2] = col[2];
      dData[idx + 3] = 255;

      bData[idx] = bData[idx + 1] = bData[idx + 2] = bVal;
      bData[idx + 3] = 255;

      const cn = fbm3(nx * 3.1 + 2, ny * 5.2, nz * 3.1, seed + 131, 3);
      const cw = smoothstep(0.49, 0.78, cn);
      clData[idx] = 238;
      clData[idx + 1] = 244;
      clData[idx + 2] = 250;
      clData[idx + 3] = Math.round(cw * 205);
    }
  }

  diffCtx.putImageData(diffImg, 0, 0);
  bumpCtx.putImageData(bumpImg, 0, 0);
  cloudCtx.putImageData(cloudImg, 0, 0);
  const diffuse = configureTexture(diffCanvas, true, maxAnisotropy);
  const bump = configureTexture(bumpCanvas, false, maxAnisotropy);
  const clouds = configureTexture(cloudCanvas, true, maxAnisotropy);
  textureCache.set(`${key}_diff`, diffuse);
  textureCache.set(`${key}_bump`, bump);
  textureCache.set(`${key}_cloud`, clouds);
  return { diffuse, bump, clouds };
}

export function getLavaExoTextures(id: string, colorHex: string, maxAnisotropy = 4): LavaTextureSet {
  const key = `lava_${id}`;
  const cDiff = textureCache.get(`${key}_diff`);
  const cEm = textureCache.get(`${key}_emissive`);
  const cBump = textureCache.get(`${key}_bump`);
  if (cDiff && cEm && cBump) return { diffuse: cDiff, emissive: cEm, bump: cBump };

  const seed = hashString(id);
  const w = 512;
  const h = 256;
  const [diffCanvas, diffCtx] = makeCanvas(w, h);
  const [emCanvas, emCtx] = makeCanvas(w, h);
  const [bumpCanvas, bumpCtx] = makeCanvas(w, h);
  const diffImg = diffCtx.createImageData(w, h);
  const emImg = emCtx.createImageData(w, h);
  const bumpImg = bumpCtx.createImageData(w, h);
  const dData = diffImg.data;
  const eData = emImg.data;
  const bData = bumpImg.data;

  const baseTint = hexToRgb(colorHex);
  const basalt: readonly [number, number, number] = [34, 28, 26];
  const ash: readonly [number, number, number] = [74, 58, 52];
  const magmaHot = mixRgb([255, 214, 118], [255, 130, 44], 0.25);
  const magmaMid = mixRgb([238, 92, 24], baseTint, 0.3);

  for (let y = 0; y < h; y++) {
    const v = (y + 0.5) / h;
    for (let x = 0; x < w; x++) {
      const u = (x + 0.5) / w;
      const [nx, ny, nz] = uvToSphere(u, v);
      const ridge = ridged3(nx * 5.2, ny * 5.2, nz * 5.2, seed, 4);
      const plate = fbm3(nx * 3.0 + 3, ny * 3.0, nz * 3.0 - 2, seed + 61, 3);
      // Molten fissures form along sharp ridges & hot hemisphere pockets
      const crack = smoothstep(0.68, 0.92, ridge + (plate - 0.5) * 0.25);

      const crustCol = mixRgb(basalt, ash, plate);
      const lavaCol = mixRgb(magmaMid, magmaHot, smoothstep(0.35, 0.9, crack));
      const diffCol = mixRgb(crustCol, lavaCol, crack * 0.85);

      const idx = (y * w + x) * 4;
      dData[idx] = diffCol[0];
      dData[idx + 1] = diffCol[1];
      dData[idx + 2] = diffCol[2];
      dData[idx + 3] = 255;

      eData[idx] = Math.round(lavaCol[0] * crack);
      eData[idx + 1] = Math.round(lavaCol[1] * crack);
      eData[idx + 2] = Math.round(lavaCol[2] * crack);
      eData[idx + 3] = 255;

      const bVal = Math.round(lerp(185, 80, crack));
      bData[idx] = bData[idx + 1] = bData[idx + 2] = bVal;
      bData[idx + 3] = 255;
    }
  }

  diffCtx.putImageData(diffImg, 0, 0);
  emCtx.putImageData(emImg, 0, 0);
  bumpCtx.putImageData(bumpImg, 0, 0);
  const diffuse = configureTexture(diffCanvas, true, maxAnisotropy);
  const emissive = configureTexture(emCanvas, true, maxAnisotropy);
  const bump = configureTexture(bumpCanvas, false, maxAnisotropy);
  textureCache.set(`${key}_diff`, diffuse);
  textureCache.set(`${key}_emissive`, emissive);
  textureCache.set(`${key}_bump`, bump);
  return { diffuse, emissive, bump };
}

export function getBandedExoTexture(
  id: string,
  primaryHex: string,
  secondaryHex?: string,
  maxAnisotropy = 4
): THREE.CanvasTexture {
  const key = `banded_${id}`;
  const cached = textureCache.get(key);
  if (cached) return cached;

  const seed = hashString(id);
  const w = 512;
  const h = 256;
  const [canvas, ctx] = makeCanvas(w, h);
  const img = ctx.createImageData(w, h);
  const d = img.data;

  const c1 = hexToRgb(primaryHex);
  const c2 = secondaryHex ? hexToRgb(secondaryHex) : mixRgb(c1, [240, 224, 198], 0.48);
  const c3 = mixRgb(c1, [28, 30, 38], 0.42);

  for (let y = 0; y < h; y++) {
    const v = (y + 0.5) / h;
    for (let x = 0; x < w; x++) {
      const u = (x + 0.5) / w;
      const [nx, ny, nz] = uvToSphere(u, v);
      const eddy = fbm3(nx * 4.5, ny * 16.0, nz * 4.5, seed, 4) - 0.5;
      const wave = Math.sin((ny * 13 + eddy * 3.1) * Math.PI) * 0.5 + 0.5;
      let col = mixRgb(c3, c1, smoothstep(0.05, 0.55, wave));
      col = mixRgb(col, c2, smoothstep(0.5, 0.95, wave));
      const idx = (y * w + x) * 4;
      d[idx] = col[0];
      d[idx + 1] = col[1];
      d[idx + 2] = col[2];
      d[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  const tex = configureTexture(canvas, true, maxAnisotropy);
  textureCache.set(key, tex);
  return tex;
}

// ---------------------------------------------------------------------------
// Sprite Textures (Star halos, crisp points, wispy nebula puffs)
// ---------------------------------------------------------------------------

export function getGlowTexture(): THREE.CanvasTexture {
  const cached = textureCache.get('glow_sprite');
  if (cached) return cached;

  const size = 256;
  const [canvas, ctx] = makeCanvas(size, size);
  const half = size / 2;
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
  grad.addColorStop(0.1, 'rgba(255, 250, 238, 0.85)');
  grad.addColorStop(0.28, 'rgba(255, 235, 200, 0.34)');
  grad.addColorStop(0.56, 'rgba(255, 220, 175, 0.08)');
  grad.addColorStop(0.84, 'rgba(255, 210, 160, 0.015)');
  grad.addColorStop(1.0, 'rgba(255, 210, 160, 0.0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = configureTexture(canvas, true, 1, THREE.ClampToEdgeWrapping, THREE.ClampToEdgeWrapping);
  textureCache.set('glow_sprite', tex);
  return tex;
}

export function getNebulaPuffTexture(): THREE.CanvasTexture {
  const cached = textureCache.get('nebula_puff');
  if (cached) return cached;

  const size = 256;
  const [canvas, ctx] = makeCanvas(size, size);
  const img = ctx.createImageData(size, size);
  const d = img.data;
  const half = size / 2;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (x - half) / half;
      const dy = (y - half) / half;
      const r = Math.sqrt(dx * dx + dy * dy);
      const falloff = r >= 1 ? 0 : Math.pow(1 - r, 2.35);
      const wisp = fbm3(dx * 2.3 + 4.1, dy * 2.3 - 1.7, 1.3, 1423, 4);
      const alpha = clamp01(falloff * (0.45 + wisp * 0.85));
      const idx = (y * size + x) * 4;
      d[idx] = 255;
      d[idx + 1] = 252;
      d[idx + 2] = 248;
      d[idx + 3] = Math.round(alpha * 255);
    }
  }

  ctx.putImageData(img, 0, 0);
  const tex = configureTexture(canvas, true, 1, THREE.ClampToEdgeWrapping, THREE.ClampToEdgeWrapping);
  textureCache.set('nebula_puff', tex);
  return tex;
}

export function getCrispStarTexture(): THREE.CanvasTexture {
  const cached = textureCache.get('crisp_star');
  if (cached) return cached;

  const size = 128;
  const [canvas, ctx] = makeCanvas(size, size);
  const half = size / 2;
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
  grad.addColorStop(0.22, 'rgba(255, 253, 248, 0.9)');
  grad.addColorStop(0.45, 'rgba(248, 246, 240, 0.25)');
  grad.addColorStop(0.75, 'rgba(235, 240, 248, 0.04)');
  grad.addColorStop(1.0, 'rgba(235, 240, 248, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = configureTexture(canvas, true, 1, THREE.ClampToEdgeWrapping, THREE.ClampToEdgeWrapping);
  textureCache.set('crisp_star', tex);
  return tex;
}

/** Disposes all shared cached textures (call only when tearing down the whole engine permanently). */
export function disposeCachedTextures(): void {
  textureCache.forEach((tex) => tex.dispose());
  textureCache.clear();
}
