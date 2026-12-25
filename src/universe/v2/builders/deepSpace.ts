import * as THREE from 'three';
import type { UniverseNode } from '../../../types/universe';
import { bindTextureToMaterial, type V2AssetKey } from '../assetManager';
import { createDeepSpacePhotoMaterial, createDepthNebulaMaterial } from '../shaders';
import { getCrispStarTexture, getGlowTexture, getNebulaPuffTexture, isMobileDevice } from '../spriteMaps';
import {
  addHaloSprite,
  createBag,
  disposeBag,
  hashString,
  mulberry32,
  trackGeo,
  trackMat,
  trackTex,
  type NodeVisual,
} from './types';

interface PhotoSpec {
  key: V2AssetKey;
  aspect: number; // width / height
  brightness: number;
  edgeStart: number;
  edgeEnd: number;
  lumaKey: number;
  depthScale?: number;
  parallax?: number;
  starColor?: string;
}

const PHOTO_SPECS: Record<string, PhotoSpec> = {
  'pillars-of-creation': {
    key: 'ds_pillars-of-creation',
    aspect: 1280 / 2217,
    brightness: 1.12,
    edgeStart: 0.56,
    edgeEnd: 0.99,
    lumaKey: 0.04,
    depthScale: 0.72,
    parallax: 0.055,
    starColor: '#ffd9b0',
  },
  'carina-nebula': {
    key: 'ds_carina-nebula',
    aspect: 1280 / 741,
    brightness: 1.1,
    edgeStart: 0.54,
    edgeEnd: 0.99,
    lumaKey: 0.04,
    depthScale: 0.68,
    parallax: 0.05,
    starColor: '#ffc89a',
  },
  'orion-nebula': {
    key: 'ds_orion-nebula',
    aspect: 1.0,
    brightness: 1.1,
    edgeStart: 0.48,
    edgeEnd: 0.97,
    lumaKey: 0.04,
    depthScale: 0.66,
    parallax: 0.05,
    starColor: '#ffd8f0',
  },
  'crab-nebula': {
    key: 'ds_crab-nebula',
    aspect: 1280 / 1115,
    brightness: 1.18,
    edgeStart: 0.52,
    edgeEnd: 0.97,
    lumaKey: 0.06,
    depthScale: 0.62,
    parallax: 0.045,
    starColor: '#9cd8ff',
  },
  'ring-nebula': {
    key: 'ds_ring-nebula',
    aspect: 1280 / 1299,
    brightness: 1.14,
    edgeStart: 0.5,
    edgeEnd: 0.96,
    lumaKey: 0.05,
    depthScale: 0.58,
    parallax: 0.045,
    starColor: '#94f0e8',
  },
  'helix-nebula': {
    key: 'ds_helix-nebula',
    aspect: 1280 / 1380,
    brightness: 1.14,
    edgeStart: 0.5,
    edgeEnd: 0.95,
    lumaKey: 0.04,
    depthScale: 0.58,
    parallax: 0.042,
    starColor: '#8adfff',
  },
  'sn-1572': {
    key: 'ds_sn-1572',
    aspect: 943 / 945,
    brightness: 1.2,
    edgeStart: 0.42,
    edgeEnd: 0.88,
    lumaKey: 0.09,
    depthScale: 0.5,
    parallax: 0.038,
    starColor: '#ffb87a',
  },
  'sn-1604': {
    key: 'ds_sn-1604',
    aspect: 1184 / 960,
    brightness: 1.2,
    edgeStart: 0.52,
    edgeEnd: 0.96,
    lumaKey: 0.06,
    depthScale: 0.52,
    parallax: 0.04,
    starColor: '#94d0ff',
  },
  'sn-1987a': {
    key: 'ds_sn-1987a',
    aspect: 1280 / 1001,
    brightness: 1.18,
    edgeStart: 0.48,
    edgeEnd: 0.95,
    lumaKey: 0.06,
    depthScale: 0.48,
    parallax: 0.038,
    starColor: '#ff9ec8',
  },
  andromeda: {
    key: 'ds_andromeda',
    aspect: 1280 / 841,
    brightness: 1.22,
    edgeStart: 0.48,
    edgeEnd: 0.96,
    lumaKey: 0.08,
    starColor: '#ffe0b8',
  },
  'whirlpool-m51': {
    key: 'ds_whirlpool-m51',
    aspect: 1280 / 888,
    brightness: 1.16,
    edgeStart: 0.52,
    edgeEnd: 0.97,
    lumaKey: 0.06,
    starColor: '#ffd4e4',
  },
};

/**
 * Sculpts genuine 3D vertex relief onto a subdivided plane directly from a decoded
 * JWST/Hubble nebula photograph's luminance depth field (100% WebGL1/WebGL2 safe).
 */
function displaceNebulaGeometry(
  geo: THREE.PlaneGeometry,
  tex: THREE.Texture,
  depthScale: number,
  sign = 1,
  bow = 0.28
): void {
  const img = tex.image as HTMLImageElement | HTMLCanvasElement | undefined;
  if (!img || typeof document === 'undefined') return;

  const sampleSize = 64;
  const canvas = document.createElement('canvas');
  canvas.width = sampleSize;
  canvas.height = sampleSize;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  try {
    ctx.drawImage(img as CanvasImageSource, 0, 0, sampleSize, sampleSize);
    const data = ctx.getImageData(0, 0, sampleSize, sampleSize).data;

    // Build smooth luminance depth field with 2-pass blur to eliminate spiky grazing facets
    const rawLum = new Float32Array(sampleSize * sampleSize);
    for (let i = 0; i < sampleSize * sampleSize; i++) {
      const idx = i * 4;
      rawLum[i] = (data[idx] * 0.299 + data[idx + 1] * 0.587 + data[idx + 2] * 0.114) / 255;
    }
    let smooth = rawLum;
    for (let pass = 0; pass < 2; pass++) {
      const next = new Float32Array(sampleSize * sampleSize);
      for (let y = 0; y < sampleSize; y++) {
        for (let x = 0; x < sampleSize; x++) {
          let sum = 0;
          let wt = 0;
          for (let dy = -1; dy <= 1; dy++) {
            const yy = Math.max(0, Math.min(sampleSize - 1, y + dy));
            for (let dx = -1; dx <= 1; dx++) {
              const xx = Math.max(0, Math.min(sampleSize - 1, x + dx));
              const w = dx === 0 && dy === 0 ? 4 : dx === 0 || dy === 0 ? 2 : 1;
              sum += smooth[yy * sampleSize + xx] * w;
              wt += w;
            }
          }
          next[y * sampleSize + x] = sum / wt;
        }
      }
      smooth = next;
    }

    const pos = geo.attributes.position as THREE.BufferAttribute;
    const uv = geo.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const u = Math.max(0, Math.min(1, uv.getX(i)));
      const v = Math.max(0, Math.min(1, uv.getY(i)));
      const px = Math.min(sampleSize - 1, Math.floor(u * sampleSize));
      const py = Math.min(sampleSize - 1, Math.floor((1 - v) * sampleSize));
      const lum = smooth[py * sampleSize + px];

      // Soft circular edge envelope keeps perimeter flush with zero hard protruding lip
      const dx = u * 2 - 1;
      const dy = v * 2 - 1;
      const rad = Math.hypot(dx, dy);
      const env = Math.max(0, 1 - Math.min(1, rad));
      const smoothEnv = env * env * (3 - 2 * env);
      const bowl = Math.cos(Math.min(Math.PI * 0.5, rad * 1.45)) * bow;
      const z = ((lum - 0.3) * 0.9 + bowl) * depthScale * smoothEnv * sign;
      pos.setZ(i, z);
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
  } catch {
    // ignore cross-origin or unreadable image cases
  }
}

export function buildDeepSpaceVisual(node: UniverseNode, maxAnisotropy: number): NodeVisual {
  const bag = createBag();
  const group = new THREE.Group();
  const r = node.displayRadius;
  const rng = mulberry32(hashString(node.id));
  const spec = PHOTO_SPECS[node.id];
  const mobile = isMobileDevice();

  const isGalaxy = node.archetype === 'spiral-galaxy';
  const spinners: Array<{ obj: THREE.Object3D; speed: number; axis: 'x' | 'y' | 'z' }> = [];

  if (spec && isGalaxy) {
    // True thick 3D volumetric galaxy disk + oblate glowing bulge + 3D spiral dust/star knots!
    const isAndromeda = node.id === 'andromeda';
    const planeW = r * (isAndromeda ? 3.55 : 2.95);
    const planeH = planeW / spec.aspect;
    const tilt = new THREE.Group();
    tilt.rotation.x = isAndromeda ? 0.36 : 0.62;
    tilt.rotation.z = isAndromeda ? -0.22 : 0.14;
    group.add(tilt);

    // 4 stacked volumetric disk slices giving genuine lens-like thickness edge-on
    const sliceOffsets = [-0.11, -0.035, 0.035, 0.11];
    const sliceScales = [0.92, 1.0, 1.0, 0.94];
    const sliceBrightness = [0.36, 0.78, 0.78, 0.36];
    const sliceOpacity = [0.46, 0.9, 0.9, 0.46];

    for (let si = 0; si < sliceOffsets.length; si++) {
      const sMat = trackMat(
        bag,
        createDeepSpacePhotoMaterial(trackTex(bag, new THREE.Texture()), {
          brightness: spec.brightness * sliceBrightness[si],
          edgeStart: si === 1 || si === 2 ? spec.edgeStart : 0.32,
          edgeEnd: spec.edgeEnd,
          lumaKey: spec.lumaKey + (si === 0 || si === 3 ? 0.04 : 0),
          additive: true,
        })
      );
      sMat.uniforms.uOpacity.value = sliceOpacity[si];
      bindTextureToMaterial(bag.assetKeys, spec.key, maxAnisotropy, (tex) => {
        sMat.uniforms.uMap.value = tex;
      });
      const sc = sliceScales[si];
      const diskMesh = new THREE.Mesh(
        trackGeo(bag, new THREE.PlaneGeometry(planeW * sc, planeH * sc)),
        sMat
      );
      diskMesh.rotation.x = -Math.PI / 2;
      diskMesh.position.y = sliceOffsets[si] * r;
      tilt.add(diskMesh);
    }

    // Soft silky-layered radial galactic core bulge (zero hard sphere rim!)
    addHaloSprite(tilt, bag, node.secondaryColor ?? '#ffe6be', r * 1.18, 0.36);
    const bulgeInner = addHaloSprite(tilt, bag, '#fff4df', r * 0.62, 0.52);
    bulgeInner.position.y = r * 0.04;
    const bulgeBack = addHaloSprite(tilt, bag, '#f5c888', r * 0.72, 0.32);
    bulgeBack.position.y = -r * 0.05;

    // Volumetric 3D spiral-arm dust clouds & H-II star-forming knots seated inside real photo
    const dustCnt = mobile ? 85 : 165;
    const dPos = new Float32Array(dustCnt * 3);
    const dCol = new Float32Array(dustCnt * 3);
    const cBulge = new THREE.Color('#ffdca4');
    const cArmBlue = new THREE.Color(isAndromeda ? '#94bfff' : '#7ab8ff');
    const cH2 = new THREE.Color(isAndromeda ? '#ff98b0' : '#ff68a0');
    for (let i = 0; i < dustCnt; i++) {
      const u = Math.pow(rng(), 0.92);
      const rad = u * planeW * 0.34;
      const a = rng() * Math.PI * 2;
      const thick = (Math.exp(-u * 2.2) * 0.24 + 0.07) * r;
      dPos[i * 3] = Math.cos(a) * rad;
      dPos[i * 3 + 1] = (rng() - 0.5) * thick;
      dPos[i * 3 + 2] = Math.sin(a) * rad * (isAndromeda ? 0.62 : 0.74);
      const mc = u < 0.28 ? cBulge.clone() : rng() > 0.76 ? cH2.clone() : cArmBlue.clone();
      dCol[i * 3] = mc.r;
      dCol[i * 3 + 1] = mc.g;
      dCol[i * 3 + 2] = mc.b;
    }
    const dg = trackGeo(bag, new THREE.BufferGeometry());
    dg.setAttribute('position', new THREE.BufferAttribute(dPos, 3));
    dg.setAttribute('color', new THREE.BufferAttribute(dCol, 3));
    tilt.add(
      new THREE.Points(
        dg,
        trackMat(
          bag,
          new THREE.PointsMaterial({
            map: getNebulaPuffTexture(),
            size: r * 0.44,
            vertexColors: true,
            transparent: true,
            opacity: 0.14,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
          })
        )
      )
    );

    // Rich 3D shimmering star swarm integrated organically across the disk & oblate bulge
    const sc = mobile ? 420 : 920;
    const pos = new Float32Array(sc * 3);
    const col = new Float32Array(sc * 3);
    const cCore = new THREE.Color('#fff0d2');
    const cArm = new THREE.Color(node.color);
    for (let i = 0; i < sc; i++) {
      const inBulge = i < sc * 0.34;
      let x: number;
      let y: number;
      let z: number;
      let mc: THREE.Color;
      if (inBulge) {
        const br = Math.pow(rng(), 1.55) * r * 0.68;
        const a = rng() * Math.PI * 2;
        const el = (rng() - 0.5) * Math.PI;
        x = Math.cos(a) * Math.cos(el) * br * 1.15;
        y = Math.sin(el) * br * 0.46;
        z = Math.sin(a) * Math.cos(el) * br * 0.92;
        mc = cCore.clone();
      } else {
        const u = Math.pow(rng(), 0.95);
        const rad = r * 0.18 + u * planeW * 0.36;
        const a = rng() * Math.PI * 2;
        const height = Math.exp(-rad / (planeW * 0.22)) * r * 0.3 + 0.04 * r;
        x = Math.cos(a) * rad;
        y = (rng() - 0.5) * height * 2;
        z = Math.sin(a) * rad * (isAndromeda ? 0.62 : 0.74);
        mc = cCore.clone().lerp(cArm, Math.min(1, u * 1.25));
      }
      pos[i * 3] = x;
      pos[i * 3 + 1] = y;
      pos[i * 3 + 2] = z;
      col[i * 3] = mc.r;
      col[i * 3 + 1] = mc.g;
      col[i * 3 + 2] = mc.b;
    }
    const sg = trackGeo(bag, new THREE.BufferGeometry());
    sg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    sg.setAttribute('color', new THREE.BufferAttribute(col, 3));
    tilt.add(
      new THREE.Points(
        sg,
        trackMat(
          bag,
          new THREE.PointsMaterial({
            map: getCrispStarTexture(),
            size: r * 0.044,
            vertexColors: true,
            transparent: true,
            opacity: 0.64,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
          })
        )
      )
    );

    spinners.push({ obj: tilt, speed: 0.012, axis: 'y' });
  } else if (spec) {
    // True 3D Depth-Sculpted Volumetric Nebula / Supernova Remnant (orbitable 360°!)
    const baseH =
      node.id === 'pillars-of-creation'
        ? r * 3.05
        : node.id === 'carina-nebula'
          ? r * 2.15
          : r * 2.6;
    const baseW = baseH * spec.aspect;
    const segs = mobile ? 36 : 56;
    const depthScale = (spec.depthScale ?? 0.58) * r;
    const isAdditive = node.id === 'crab-nebula' || node.id.startsWith('sn-');

    const sculptRoot = new THREE.Group();
    group.add(sculptRoot);

    // 1) Primary 3D vertex-displaced depth-map surface (front shell)
    const frontGeo = trackGeo(bag, new THREE.PlaneGeometry(baseW, baseH, segs, segs));
    const frontMat = trackMat(
      bag,
      createDepthNebulaMaterial(trackTex(bag, new THREE.Texture()), {
        brightness: spec.brightness,
        edgeStart: spec.edgeStart,
        edgeEnd: spec.edgeEnd,
        lumaKey: spec.lumaKey,
        parallaxStrength: spec.parallax ?? 0.048,
        additive: isAdditive,
        opacity: 0.94,
      })
    );
    const frontMesh = new THREE.Mesh(frontGeo, frontMat);
    frontMesh.position.z = r * 0.08;
    sculptRoot.add(frontMesh);

    // 2) Counter-displaced rear depth volume giving thick front-to-back 3D relief
    const backGeo = trackGeo(bag, new THREE.PlaneGeometry(baseW * 1.06, baseH * 1.06, Math.round(segs * 0.7), Math.round(segs * 0.7)));
    const backMat = trackMat(
      bag,
      createDepthNebulaMaterial(trackTex(bag, new THREE.Texture()), {
        brightness: spec.brightness * 0.62,
        edgeStart: spec.edgeStart * 0.8,
        edgeEnd: spec.edgeEnd,
        lumaKey: spec.lumaKey + 0.04,
        parallaxStrength: (spec.parallax ?? 0.048) * 1.15,
        additive: true,
        opacity: 0.44,
      })
    );
    const backMesh = new THREE.Mesh(backGeo, backMat);
    backMesh.position.z = -r * 0.24;
    backMesh.rotation.y = 0.22;
    sculptRoot.add(backMesh);

    // 3) Cross-ribbed volumetric rib rotated ~62° so even a 90° edge-on orbit shows sculpted pillars/gas!
    const crossGeo = trackGeo(bag, new THREE.PlaneGeometry(baseW * 0.92, baseH * 0.94, Math.round(segs * 0.6), Math.round(segs * 0.6)));
    const crossMat = trackMat(
      bag,
      createDepthNebulaMaterial(trackTex(bag, new THREE.Texture()), {
        brightness: spec.brightness * 0.7,
        edgeStart: 0.38,
        edgeEnd: 0.95,
        lumaKey: spec.lumaKey + 0.05,
        parallaxStrength: (spec.parallax ?? 0.045) * 0.9,
        additive: true,
        opacity: 0.48,
      })
    );
    const crossMesh = new THREE.Mesh(crossGeo, crossMat);
    crossMesh.rotation.y = Math.PI * 0.35;
    crossMesh.position.z = -r * 0.04;
    sculptRoot.add(crossMesh);

    bindTextureToMaterial(bag.assetKeys, spec.key, maxAnisotropy, (tex) => {
      frontMat.uniforms.uMap.value = tex;
      backMat.uniforms.uMap.value = tex;
      crossMat.uniforms.uMap.value = tex;
      if (tex.image && (tex.image as HTMLImageElement).width > 4) {
        displaceNebulaGeometry(frontGeo, tex, depthScale, 1, 0.24);
        displaceNebulaGeometry(backGeo, tex, depthScale * 0.92, -1, 0.26);
        displaceNebulaGeometry(crossGeo, tex, depthScale * 0.76, 1, 0.22);
      }
    });

    // 4) Volumetric 3D gas & dust cloud particles enveloping all 3 axes
    const puffCnt = mobile ? 55 : 115;
    const pPos = new Float32Array(puffCnt * 3);
    const pCol = new Float32Array(puffCnt * 3);
    const cA = new THREE.Color(node.color);
    const cB = new THREE.Color(node.secondaryColor ?? spec.starColor ?? '#ffd8b0');
    for (let i = 0; i < puffCnt; i++) {
      pPos[i * 3] = (rng() - 0.5) * baseW * 0.88;
      pPos[i * 3 + 1] = (rng() - 0.5) * baseH * 0.82;
      pPos[i * 3 + 2] = (rng() - 0.5) * r * 1.45;
      const mc = cA.clone().lerp(cB, rng());
      pCol[i * 3] = mc.r;
      pCol[i * 3 + 1] = mc.g;
      pCol[i * 3 + 2] = mc.b;
    }
    const pg = trackGeo(bag, new THREE.BufferGeometry());
    pg.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
    pg.setAttribute('color', new THREE.BufferAttribute(pCol, 3));
    sculptRoot.add(
      new THREE.Points(
        pg,
        trackMat(
          bag,
          new THREE.PointsMaterial({
            map: getNebulaPuffTexture(),
            size: r * 1.25,
            vertexColors: true,
            transparent: true,
            opacity: 0.14,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
          })
        )
      )
    );

    // 5) 3D embedded young star cluster creating authentic depth parallax during orbit!
    const starCnt = mobile ? 105 : 220;
    const sPos = new Float32Array(starCnt * 3);
    const sCol = new Float32Array(starCnt * 3);
    const cTint = new THREE.Color(spec.starColor ?? '#e6f0ff');
    const cWhite = new THREE.Color('#ffffff');
    for (let i = 0; i < starCnt; i++) {
      sPos[i * 3] = (rng() - 0.5) * baseW * 1.28;
      sPos[i * 3 + 1] = (rng() - 0.5) * baseH * 1.18;
      sPos[i * 3 + 2] = (rng() - 0.5) * r * 1.85;
      const mix = cWhite.clone().lerp(cTint, rng());
      sCol[i * 3] = mix.r;
      sCol[i * 3 + 1] = mix.g;
      sCol[i * 3 + 2] = mix.b;
    }
    const sg = trackGeo(bag, new THREE.BufferGeometry());
    sg.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
    sg.setAttribute('color', new THREE.BufferAttribute(sCol, 3));
    const stars = new THREE.Points(
      sg,
      trackMat(
        bag,
        new THREE.PointsMaterial({
          map: getCrispStarTexture(),
          size: r * 0.13,
          vertexColors: true,
          transparent: true,
          opacity: 0.86,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        })
      )
    );
    group.add(stars);
    spinners.push({ obj: stars, speed: 0.014, axis: 'y' });

    if (node.id === 'ring-nebula' || node.id === 'helix-nebula' || node.id === 'crab-nebula') {
      addHaloSprite(group, bag, node.id === 'crab-nebula' ? '#a6dcff' : '#eaf8ff', r * 0.45, 0.78, true);
    } else if (node.id === 'orion-nebula') {
      addHaloSprite(group, bag, '#fff4ea', r * 0.85, 0.56, true);
    } else {
      addHaloSprite(group, bag, node.color, r * 2.2, 0.07);
    }
  } else {
    const fallback = new THREE.Sprite(
      trackMat(
        bag,
        new THREE.SpriteMaterial({
          map: getGlowTexture(),
          color: node.color,
          transparent: true,
          opacity: 0.65,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        })
      )
    );
    fallback.scale.set(r * 2.5, r * 2.5, 1);
    group.add(fallback);
  }

  return {
    group,
    update: (_elapsed, dt) => {
      for (let i = 0; i < spinners.length; i++) {
        spinners[i].obj.rotation[spinners[i].axis] += dt * spinners[i].speed;
      }
    },
    dispose: () => disposeBag(bag),
  };
}
