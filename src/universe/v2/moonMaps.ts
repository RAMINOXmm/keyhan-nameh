import * as THREE from 'three';

/**
 * Procedural high-resolution scientific textures for Solar System moons
 * (Io, Europa, Ganymede, Callisto, Titan, Enceladus, Phobos, Deimos)
 * plus on-demand tangent-space crater Normal/Roughness relief maps derived
 * from planet/moon albedo textures so craters catch realistic grazing sunlight.
 */

type MoonKind =
  | 'io'
  | 'europa'
  | 'ganymede'
  | 'callisto'
  | 'titan'
  | 'enceladus'
  | 'phobos'
  | 'deimos';

const moonTexCache = new Map<MoonKind, { map: THREE.CanvasTexture; bump: THREE.CanvasTexture }>();

function mulberry(seed: number): () => number {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function drawMoonCanvas(kind: MoonKind): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const existing = moonTexCache.get(kind);
  if (existing) return existing;

  const w = 512;
  const h = 256;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = w;
  colorCanvas.height = h;
  const ctx = colorCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = w;
  bumpCanvas.height = h;
  const bCtx = bumpCanvas.getContext('2d')!;
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, w, h);

  const seedMap: Record<MoonKind, number> = {
    io: 101,
    europa: 202,
    ganymede: 303,
    callisto: 404,
    titan: 505,
    enceladus: 606,
    phobos: 707,
    deimos: 808,
  };
  const rng = mulberry(seedMap[kind]);

  if (kind === 'io') {
    // Volcanic sulfur yellow, ochre, silicate calderas, pale SO2 frost patches
    ctx.fillStyle = '#e5c654';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 160; i++) {
      const x = rng() * w;
      const y = rng() * h;
      const r = 8 + rng() * 38;
      const pick = rng();
      const col =
        pick < 0.35
          ? 'rgba(202, 118, 36, 0.38)'
          : pick < 0.65
            ? 'rgba(248, 224, 128, 0.34)'
            : pick < 0.85
              ? 'rgba(136, 68, 24, 0.32)'
              : 'rgba(246, 240, 210, 0.25)';
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, col);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    // Dark volcanic patera calderas + red sulfur rings (Pele-style)
    for (let i = 0; i < 36; i++) {
      const x = rng() * w;
      const y = rng() * h;
      const r = 2 + rng() * 6;
      ctx.strokeStyle = 'rgba(182, 58, 28, 0.36)';
      ctx.lineWidth = 2 + rng() * 3;
      ctx.beginPath();
      ctx.arc(x, y, r * 2.2, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#241a14';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      bCtx.fillStyle = '#404040';
      bCtx.beginPath();
      bCtx.arc(x, y, r * 1.1, 0, Math.PI * 2);
      bCtx.fill();
    }
  } else if (kind === 'europa') {
    // Bright water-ice crust crisscrossed with reddish-brown tectonic lineae
    ctx.fillStyle = '#dfd9cc';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 90; i++) {
      const x = rng() * w;
      const y = rng() * h;
      const r = 10 + rng() * 44;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, rng() > 0.5 ? 'rgba(255,252,246,0.32)' : 'rgba(190,152,122,0.22)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    for (let i = 0; i < 72; i++) {
      const x1 = rng() * w;
      const y1 = rng() * h;
      const ang = (rng() - 0.5) * Math.PI * 1.2;
      const len = 60 + rng() * 190;
      const cx = x1 + Math.cos(ang + 0.25) * (len * 0.5);
      const cy = y1 + Math.sin(ang + 0.25) * (len * 0.5);
      const x2 = x1 + Math.cos(ang) * len;
      const y2 = y1 + Math.sin(ang) * len;
      ctx.strokeStyle = `rgba(148, 86, 58, ${0.22 + rng() * 0.34})`;
      ctx.lineWidth = 0.7 + rng() * 1.9;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.quadraticCurveTo(cx, cy, x2, y2);
      ctx.stroke();
      bCtx.strokeStyle = 'rgba(70,70,70,0.45)';
      bCtx.lineWidth = 1.2;
      bCtx.beginPath();
      bCtx.moveTo(x1, y1);
      bCtx.quadraticCurveTo(cx, cy, x2, y2);
      bCtx.stroke();
    }
  } else if (kind === 'ganymede') {
    // Dark ancient regolith regions vs pale grooved icy terrain + bright ray craters
    ctx.fillStyle = '#9c9284';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 55; i++) {
      const x = rng() * w;
      const y = rng() * h;
      const r = 16 + rng() * 48;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, rng() > 0.45 ? 'rgba(84, 74, 64, 0.48)' : 'rgba(202, 198, 190, 0.38)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    for (let i = 0; i < 95; i++) {
      const x = rng() * w;
      const y = rng() * h;
      const r = 1.5 + rng() * 6.5;
      ctx.fillStyle = rng() > 0.7 ? 'rgba(235, 232, 224, 0.55)' : 'rgba(70, 62, 56, 0.35)';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      bCtx.strokeStyle = 'rgba(215,215,215,0.5)';
      bCtx.lineWidth = 1.2;
      bCtx.beginPath();
      bCtx.arc(x, y, r, 0, Math.PI * 2);
      bCtx.stroke();
    }
  } else if (kind === 'callisto') {
    // Dark ancient crust peppered with bright ice-excavated impact craters
    ctx.fillStyle = '#4e4841';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 80; i++) {
      const x = rng() * w;
      const y = rng() * h;
      const r = 12 + rng() * 36;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, rng() > 0.5 ? 'rgba(62, 56, 50, 0.45)' : 'rgba(116, 106, 94, 0.3)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    for (let i = 0; i < 240; i++) {
      const x = rng() * w;
      const y = rng() * h;
      const r = 0.8 + rng() * 3.8;
      ctx.fillStyle = `rgba(222, 214, 198, ${0.28 + rng() * 0.55})`;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      bCtx.fillStyle = '#383838';
      bCtx.beginPath();
      bCtx.arc(x, y, r, 0, Math.PI * 2);
      bCtx.fill();
      bCtx.strokeStyle = '#d8d8d8';
      bCtx.lineWidth = 0.8;
      bCtx.stroke();
    }
  } else if (kind === 'titan') {
    // Smooth thick golden-orange nitrogen/methane stratospheric bands
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#c28b3c');
    grad.addColorStop(0.28, '#dfa44d');
    grad.addColorStop(0.5, '#e8b45c');
    grad.addColorStop(0.72, '#d49644');
    grad.addColorStop(1, '#9f7032');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 6) {
      ctx.fillStyle = `rgba(255, 224, 150, ${0.03 + rng() * 0.06})`;
      ctx.fillRect(0, y, w, 3 + rng() * 6);
    }
    // Subtle dark equatorial dune hint seen through haze
    for (let i = 0; i < 40; i++) {
      const x = rng() * w;
      const y = h * (0.38 + rng() * 0.24);
      const r = 12 + rng() * 32;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(130, 82, 28, 0.14)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (kind === 'enceladus') {
    // Dazzling bright icy world with blue south-polar tiger-stripe fissures
    ctx.fillStyle = '#edf3f8';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 60; i++) {
      const x = rng() * w;
      const y = rng() * h;
      const r = 8 + rng() * 30;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, rng() > 0.5 ? 'rgba(255,255,255,0.45)' : 'rgba(182, 208, 232, 0.22)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    // South polar tiger stripes
    for (let i = 0; i < 10; i++) {
      const y = h * (0.76 + rng() * 0.18);
      const x = rng() * w * 0.7;
      ctx.strokeStyle = 'rgba(84, 152, 218, 0.55)';
      ctx.lineWidth = 1.6 + rng() * 1.4;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + 48, y + (rng() - 0.5) * 14, x + 98, y + (rng() - 0.5) * 10);
      ctx.stroke();
      bCtx.strokeStyle = '#383838';
      bCtx.lineWidth = 2.0;
      bCtx.beginPath();
      bCtx.moveTo(x, y);
      bCtx.quadraticCurveTo(x + 48, y + 4, x + 98, y - 3);
      bCtx.stroke();
    }
  } else {
    // Phobos & Deimos: dark dusty charcoal-brown heavily cratered asteroid moons
    ctx.fillStyle = kind === 'phobos' ? '#6c5f56' : '#7b6f64';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 150; i++) {
      const x = rng() * w;
      const y = rng() * h;
      const r = 1.5 + rng() * (kind === 'phobos' ? 9 : 6);
      ctx.fillStyle = rng() > 0.5 ? 'rgba(54,46,40,0.45)' : 'rgba(148,136,124,0.28)';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      bCtx.fillStyle = '#3a3a3a';
      bCtx.beginPath();
      bCtx.arc(x, y, r, 0, Math.PI * 2);
      bCtx.fill();
      bCtx.strokeStyle = '#c8c8c8';
      bCtx.lineWidth = 1;
      bCtx.stroke();
    }
    if (kind === 'phobos') {
      // Iconic Stickney crater
      ctx.fillStyle = 'rgba(48, 40, 36, 0.55)';
      ctx.beginPath();
      ctx.arc(w * 0.32, h * 0.46, 26, 0, Math.PI * 2);
      ctx.fill();
      bCtx.fillStyle = '#202020';
      bCtx.beginPath();
      bCtx.arc(w * 0.32, h * 0.46, 26, 0, Math.PI * 2);
      bCtx.fill();
    }
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.needsUpdate = true;

  const bump = new THREE.CanvasTexture(bumpCanvas);
  bump.colorSpace = THREE.NoColorSpace;
  bump.wrapS = THREE.RepeatWrapping;
  bump.needsUpdate = true;

  const entry = { map, bump };
  moonTexCache.set(kind, entry);
  return entry;
}

export function getMoonTextures(kind: MoonKind): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  return drawMoonCanvas(kind);
}

/**
 * Generates an optional subtle procedural normal relief map from an already-loaded
 * albedo image (Moon, Mars, Mercury) so craters cast crisp directional highlights.
 * Downscaled to 512x256 for fast non-blocking computation and zero mobile lag.
 */
export function buildCraterNormalMap(sourceTex: THREE.Texture, strength = 2.4): THREE.CanvasTexture | null {
  const img = sourceTex.image as HTMLImageElement | HTMLCanvasElement | undefined;
  if (!img || typeof document === 'undefined') return null;

  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  try {
    ctx.drawImage(img as CanvasImageSource, 0, 0, w, h);
    const src = ctx.getImageData(0, 0, w, h).data;
    const dstImg = ctx.createImageData(w, h);
    const dst = dstImg.data;

    const luma = (x: number, y: number): number => {
      const wx = ((x % w) + w) % w;
      const wy = Math.max(0, Math.min(h - 1, y));
      const idx = (wy * w + wx) * 4;
      return (src[idx] * 0.299 + src[idx + 1] * 0.587 + src[idx + 2] * 0.114) / 255;
    };

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const dx = (luma(x + 1, y) - luma(x - 1, y)) * strength;
        const dy = (luma(x, y + 1) - luma(x, y - 1)) * strength;
        const nz = 1.0;
        const inv = 1.0 / Math.hypot(dx, dy, nz);
        const idx = (y * w + x) * 4;
        dst[idx] = Math.max(0, Math.min(255, Math.round((-dx * inv * 0.5 + 0.5) * 255)));
        dst[idx + 1] = Math.max(0, Math.min(255, Math.round((-dy * inv * 0.5 + 0.5) * 255)));
        dst[idx + 2] = Math.max(0, Math.min(255, Math.round((nz * inv * 0.5 + 0.5) * 255)));
        dst[idx + 3] = 255;
      }
    }
    ctx.putImageData(dstImg, 0, 0);
    const normalTex = new THREE.CanvasTexture(canvas);
    normalTex.colorSpace = THREE.NoColorSpace;
    normalTex.wrapS = THREE.RepeatWrapping;
    normalTex.needsUpdate = true;
    return normalTex;
  } catch {
    return null;
  }
}

export function disposeMoonTextureCache(): void {
  moonTexCache.forEach((entry) => {
    entry.map.dispose();
    entry.bump.dispose();
  });
  moonTexCache.clear();
}
