import * as THREE from 'three';

/**
 * Lightweight procedural optical masks ONLY (stars, soft radial glows, diffraction spikes).
 * Real planetary surfaces, moons, Milky Way sky dome, exoplanets, nebulae, and galaxies
 * are loaded as photographic assets via `./assetManager`.
 */

const spriteCache = new Map<string, THREE.CanvasTexture>();

let cachedMobileFlag: boolean | null = null;

export function isMobileDevice(): boolean {
  if (cachedMobileFlag !== null) return cachedMobileFlag;
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    cachedMobileFlag = false;
    return false;
  }
  const uaMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '');
  const narrow = Math.min(window.innerWidth || 1024, window.innerHeight || 768) <= 680;
  cachedMobileFlag = uaMobile || (narrow && ('ontouchstart' in window || navigator.maxTouchPoints > 0));
  return cachedMobileFlag;
}

export type QualityTier = 'high' | 'medium' | 'low';

export function getTextureQualityTier(): QualityTier {
  if (typeof navigator === 'undefined') return 'high';
  const cores = navigator.hardwareConcurrency || 4;
  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory || 6;
  const mobile = isMobileDevice();
  if (!mobile && cores >= 4 && mem >= 4) return 'high';
  if (cores >= 4 && mem >= 3) return 'medium';
  return 'low';
}

function makeCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas context unavailable for sprite mask');
  return [canvas, ctx];
}

function finalizeSprite(canvas: HTMLCanvasElement, key: string): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  spriteCache.set(key, tex);
  return tex;
}

export function getCrispStarTexture(): THREE.CanvasTexture {
  const key = 'sprite:crisp-star';
  const existing = spriteCache.get(key);
  if (existing) return existing;

  const size = 128;
  const [canvas, ctx] = makeCanvas(size);
  const c = size / 2;
  const g = ctx.createRadialGradient(c, c, 0, c, c, c);
  g.addColorStop(0.0, 'rgba(255,255,255,1.0)');
  g.addColorStop(0.14, 'rgba(255,255,255,0.96)');
  g.addColorStop(0.32, 'rgba(226,238,255,0.48)');
  g.addColorStop(0.62, 'rgba(180,210,255,0.10)');
  g.addColorStop(1.0, 'rgba(120,160,255,0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return finalizeSprite(canvas, key);
}

export function getGlowTexture(): THREE.CanvasTexture {
  const key = 'sprite:glow';
  const existing = spriteCache.get(key);
  if (existing) return existing;

  const size = 256;
  const [canvas, ctx] = makeCanvas(size);
  const c = size / 2;
  const g = ctx.createRadialGradient(c, c, 0, c, c, c);
  g.addColorStop(0.0, 'rgba(255,255,255,1.0)');
  g.addColorStop(0.18, 'rgba(255,255,255,0.72)');
  g.addColorStop(0.45, 'rgba(255,255,255,0.20)');
  g.addColorStop(0.75, 'rgba(255,255,255,0.04)');
  g.addColorStop(1.0, 'rgba(255,255,255,0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return finalizeSprite(canvas, key);
}

export function getNebulaPuffTexture(): THREE.CanvasTexture {
  const key = 'sprite:nebula-puff';
  const existing = spriteCache.get(key);
  if (existing) return existing;

  const size = 256;
  const [canvas, ctx] = makeCanvas(size);
  const c = size / 2;
  // Soft layered offset Gaussian puffs for organic interstellar dust feel
  const lobes = [
    [0, 0, 118, 0.48],
    [-26, -18, 86, 0.24],
    [28, 12, 82, 0.22],
    [10, -30, 70, 0.16],
    [-18, 28, 74, 0.16],
  ];
  for (const [dx, dy, r, a] of lobes) {
    const g = ctx.createRadialGradient(c + dx, c + dy, 0, c + dx, c + dy, r);
    g.addColorStop(0.0, `rgba(255,255,255,${a})`);
    g.addColorStop(0.5, `rgba(255,255,255,${(a * 0.35).toFixed(3)})`);
    g.addColorStop(1.0, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  return finalizeSprite(canvas, key);
}

export function getStarSparkleTexture(): THREE.CanvasTexture {
  const key = 'sprite:jwst-sparkle';
  const existing = spriteCache.get(key);
  if (existing) return existing;

  const size = 256;
  const [canvas, ctx] = makeCanvas(size);
  const c = size / 2;

  const core = ctx.createRadialGradient(c, c, 0, c, c, c * 0.42);
  core.addColorStop(0.0, 'rgba(255,255,255,1.0)');
  core.addColorStop(0.2, 'rgba(240,248,255,0.68)');
  core.addColorStop(0.55, 'rgba(200,224,255,0.14)');
  core.addColorStop(1.0, 'rgba(200,224,255,0)');
  ctx.fillStyle = core;
  ctx.fillRect(0, 0, size, size);

  // Subtle 6-spike JWST hexagonal diffraction pattern + horizontal/vertical flares
  ctx.save();
  ctx.translate(c, c);
  const angles = [0, Math.PI / 3, (2 * Math.PI) / 3, Math.PI / 2];
  for (let i = 0; i < angles.length; i++) {
    ctx.save();
    ctx.rotate(angles[i]);
    const len = i === 3 ? c * 0.55 : c * 0.94;
    const thick = i === 3 ? 2.2 : 3.2;
    const grad = ctx.createLinearGradient(-len, 0, len, 0);
    grad.addColorStop(0.0, 'rgba(255,255,255,0)');
    grad.addColorStop(0.35, 'rgba(235,244,255,0.20)');
    grad.addColorStop(0.5, 'rgba(255,255,255,0.88)');
    grad.addColorStop(0.65, 'rgba(235,244,255,0.20)');
    grad.addColorStop(1.0, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(-len, -thick * 0.5, len * 2, thick);
    ctx.restore();
  }
  ctx.restore();

  return finalizeSprite(canvas, key);
}

export function disposeCachedSprites(): void {
  spriteCache.forEach((tex) => tex.dispose());
  spriteCache.clear();
}
