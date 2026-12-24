import * as THREE from 'three';
import type { UniverseNode } from '../../../types/universe';
import { bindTextureToMaterial, type V2AssetKey } from '../assetManager';
import { createDeepSpacePhotoMaterial } from '../shaders';
import { getCrispStarTexture, getGlowTexture, getNebulaPuffTexture, isMobileDevice } from '../spriteMaps';
import {
  addHaloSprite,
  createBag,
  disposeBag,
  hashString,
  mulberry32,
  trackGeo,
  trackMat,
  type NodeVisual,
} from './types';

interface PhotoSpec {
  key: V2AssetKey;
  aspect: number; // width / height
  brightness: number;
  edgeStart: number;
  edgeEnd: number;
  lumaKey: number;
  layers?: number;
  starColor?: string;
}

const PHOTO_SPECS: Record<string, PhotoSpec> = {
  'pillars-of-creation': {
    key: 'ds_pillars-of-creation',
    aspect: 1280 / 2217,
    brightness: 1.08,
    edgeStart: 0.56,
    edgeEnd: 0.99,
    lumaKey: 0.04,
    layers: 3,
    starColor: '#ffd9b0',
  },
  'carina-nebula': {
    key: 'ds_carina-nebula',
    aspect: 1280 / 741,
    brightness: 1.06,
    edgeStart: 0.54,
    edgeEnd: 0.99,
    lumaKey: 0.04,
    layers: 3,
    starColor: '#ffc89a',
  },
  'orion-nebula': {
    key: 'ds_orion-nebula',
    aspect: 1.0,
    brightness: 1.08,
    edgeStart: 0.48,
    edgeEnd: 0.97,
    lumaKey: 0.04,
    layers: 3,
    starColor: '#ffd8f0',
  },
  'crab-nebula': {
    key: 'ds_crab-nebula',
    aspect: 1280 / 1115,
    brightness: 1.15,
    edgeStart: 0.52,
    edgeEnd: 0.97,
    lumaKey: 0.06,
    layers: 3,
    starColor: '#9cd8ff',
  },
  'ring-nebula': {
    key: 'ds_ring-nebula',
    aspect: 1280 / 1299,
    brightness: 1.12,
    edgeStart: 0.5,
    edgeEnd: 0.96,
    lumaKey: 0.05,
    layers: 2,
    starColor: '#94f0e8',
  },
  'helix-nebula': {
    key: 'ds_helix-nebula',
    aspect: 1280 / 1380,
    brightness: 1.12,
    edgeStart: 0.5,
    edgeEnd: 0.95,
    lumaKey: 0.04,
    layers: 2,
    starColor: '#8adfff',
  },
  'sn-1572': {
    key: 'ds_sn-1572',
    aspect: 943 / 945,
    brightness: 1.18,
    edgeStart: 0.42,
    edgeEnd: 0.88,
    lumaKey: 0.09,
    layers: 2,
    starColor: '#ffb87a',
  },
  'sn-1604': {
    key: 'ds_sn-1604',
    aspect: 1184 / 960,
    brightness: 1.18,
    edgeStart: 0.52,
    edgeEnd: 0.96,
    lumaKey: 0.06,
    layers: 2,
    starColor: '#94d0ff',
  },
  'sn-1987a': {
    key: 'ds_sn-1987a',
    aspect: 1280 / 1001,
    brightness: 1.16,
    edgeStart: 0.48,
    edgeEnd: 0.95,
    lumaKey: 0.06,
    layers: 2,
    starColor: '#ff9ec8',
  },
  andromeda: {
    key: 'ds_andromeda',
    aspect: 1280 / 841,
    brightness: 1.24,
    edgeStart: 0.48,
    edgeEnd: 0.96,
    lumaKey: 0.08,
    layers: 2,
    starColor: '#ffe0b8',
  },
  'whirlpool-m51': {
    key: 'ds_whirlpool-m51',
    aspect: 1280 / 888,
    brightness: 1.16,
    edgeStart: 0.52,
    edgeEnd: 0.97,
    lumaKey: 0.06,
    layers: 2,
    starColor: '#ffd4e4',
  },
};

export function buildDeepSpaceVisual(node: UniverseNode, maxAnisotropy: number): NodeVisual {
  const bag = createBag();
  const group = new THREE.Group();
  const r = node.displayRadius;
  const rng = mulberry32(hashString(node.id));
  const spec = PHOTO_SPECS[node.id];

  const isGalaxy = node.archetype === 'spiral-galaxy';
  const billboards: THREE.Object3D[] = [];
  const spinners: Array<{ obj: THREE.Object3D; speed: number; axis: 'x' | 'y' | 'z' }> = [];

  if (spec && isGalaxy) {
    // True tilted 3D galaxy disk planes using real Andromeda M31 / Whirlpool M51 photography
    const planeW = r * (node.id === 'andromeda' ? 3.5 : 2.9);
    const planeH = planeW / spec.aspect;
    const tilt = new THREE.Group();
    tilt.rotation.x = node.id === 'andromeda' ? 0.36 : 0.62;
    tilt.rotation.z = node.id === 'andromeda' ? -0.22 : 0.14;
    group.add(tilt);

    const diskGeo = trackGeo(bag, new THREE.PlaneGeometry(planeW, planeH));
    const baseMat = trackMat(
      bag,
      createDeepSpacePhotoMaterial(new THREE.Texture(), {
        brightness: spec.brightness,
        edgeStart: spec.edgeStart,
        edgeEnd: spec.edgeEnd,
        lumaKey: spec.lumaKey,
        additive: true,
      })
    );
    bindTextureToMaterial(bag.assetKeys, spec.key, maxAnisotropy, (tex) => {
      baseMat.uniforms.uMap.value = tex;
    });
    const heroDisk = new THREE.Mesh(diskGeo, baseMat);
    heroDisk.rotation.x = -Math.PI / 2;
    tilt.add(heroDisk);

    // Subtle soft offset parallax layer giving volumetric thickness when orbiting edge-on
    const haloMat = trackMat(
      bag,
      createDeepSpacePhotoMaterial(new THREE.Texture(), {
        brightness: spec.brightness * 0.42,
        edgeStart: 0.36,
        edgeEnd: 0.92,
        lumaKey: spec.lumaKey + 0.04,
        additive: true,
      })
    );
    bindTextureToMaterial(bag.assetKeys, spec.key, maxAnisotropy, (tex) => {
      haloMat.uniforms.uMap.value = tex;
    });
    haloMat.uniforms.uOpacity.value = 0.62;
    const upper = new THREE.Mesh(trackGeo(bag, new THREE.PlaneGeometry(planeW * 1.04, planeH * 1.04)), haloMat);
    upper.rotation.x = -Math.PI / 2;
    upper.position.y = r * 0.05;
    tilt.add(upper);

    // Volumetric glowing galactic nucleus bulge
    addHaloSprite(tilt, bag, node.secondaryColor ?? '#ffe4b8', r * 0.95, 0.48);

    // 3D shimmering star halo enveloping the real galaxy photo
    const sc = isMobileDevice() ? 220 : 480;
    const pos = new Float32Array(sc * 3);
    const col = new Float32Array(sc * 3);
    const cCore = new THREE.Color('#ffe8c4');
    const cArm = new THREE.Color(node.color);
    for (let i = 0; i < sc; i++) {
      const rad = Math.pow(rng(), 0.72) * planeW * 0.46;
      const a = rng() * Math.PI * 2;
      const height = Math.exp(-rad / (planeW * 0.22)) * r * 0.26;
      pos[i * 3] = Math.cos(a) * rad;
      pos[i * 3 + 1] = (rng() - 0.5) * height * 2;
      pos[i * 3 + 2] = Math.sin(a) * rad * 0.78;
      const mc = cCore.clone().lerp(cArm, Math.min(1, rad / (planeW * 0.35)));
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
            size: r * 0.055,
            vertexColors: true,
            transparent: true,
            opacity: 0.72,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
          })
        )
      )
    );

    spinners.push({ obj: tilt, speed: 0.012, axis: 'y' });
  } else if (spec) {
    // Multi-layer parallax real JWST / Hubble / Chandra nebula or supernova remnant!
    const baseH = node.id === 'pillars-of-creation' ? r * 3.1 : node.id === 'carina-nebula' ? r * 2.1 : r * 2.65;
    const baseW = baseH * spec.aspect;
    const layers = spec.layers ?? 3;

    const parallaxRoot = new THREE.Group();
    group.add(parallaxRoot);
    billboards.push(parallaxRoot);

    for (let li = 0; li < layers; li++) {
      const depthIdx = li - Math.floor(layers / 2); // -1, 0, +1
      const isHero = depthIdx === 0;
      const scale = isHero ? 1.0 : depthIdx < 0 ? 1.18 : 0.96;
      const lMat = trackMat(
        bag,
        createDeepSpacePhotoMaterial(new THREE.Texture(), {
          brightness: isHero ? spec.brightness : spec.brightness * 0.42,
          edgeStart: isHero ? spec.edgeStart : spec.edgeStart * 0.75,
          edgeEnd: spec.edgeEnd,
          lumaKey: isHero ? spec.lumaKey : spec.lumaKey + 0.06,
          additive: !isHero || node.id === 'crab-nebula' || node.id.startsWith('sn-'),
        })
      );
      bindTextureToMaterial(bag.assetKeys, spec.key, maxAnisotropy, (tex) => {
        lMat.uniforms.uMap.value = tex;
      });
      lMat.uniforms.uOpacity.value = isHero ? 0.96 : 0.34;
      const mesh = new THREE.Mesh(
        trackGeo(bag, new THREE.PlaneGeometry(baseW * scale, baseH * scale)),
        lMat
      );
      mesh.position.z = depthIdx * r * 0.28;
      if (!isHero) {
        mesh.rotation.z = depthIdx * 0.05;
      }
      parallaxRoot.add(mesh);
    }

    // Subtle soft atmospheric dust backdrop puffs matching the real palette
    for (let i = 0; i < 4; i++) {
      const mat = trackMat(
        bag,
        new THREE.SpriteMaterial({
          map: getNebulaPuffTexture(),
          color: i % 2 === 0 ? node.color : (node.secondaryColor ?? node.color),
          transparent: true,
          opacity: 0.12,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        })
      );
      const sp = new THREE.Sprite(mat);
      sp.position.set((rng() - 0.5) * baseW * 0.55, (rng() - 0.5) * baseH * 0.45, -r * 0.55);
      sp.scale.set(r * 2.2, r * 2.2, 1);
      parallaxRoot.add(sp);
    }

    // 3D embedded cluster stars giving real parallax depth as the user orbits!
    const starCnt = isMobileDevice() ? 70 : 150;
    const sPos = new Float32Array(starCnt * 3);
    const sCol = new Float32Array(starCnt * 3);
    const cTint = new THREE.Color(spec.starColor ?? '#e6f0ff');
    const cWhite = new THREE.Color('#ffffff');
    for (let i = 0; i < starCnt; i++) {
      sPos[i * 3] = (rng() - 0.5) * baseW * 1.15;
      sPos[i * 3 + 1] = (rng() - 0.5) * baseH * 1.1;
      sPos[i * 3 + 2] = (rng() - 0.5) * r * 1.4;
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
          size: r * 0.14,
          vertexColors: true,
          transparent: true,
          opacity: 0.82,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        })
      )
    );
    group.add(stars);
    spinners.push({ obj: stars, speed: 0.018, axis: 'y' });

    // Central white-dwarf / hot pulsar glint for Ring, Helix, Crab, SN 1987A
    if (node.id === 'ring-nebula' || node.id === 'helix-nebula' || node.id === 'crab-nebula') {
      addHaloSprite(group, bag, node.id === 'crab-nebula' ? '#a6dcff' : '#eaf8ff', r * 0.45, 0.78, true);
    } else if (node.id === 'orion-nebula') {
      // Trapezium core star cluster gleam
      addHaloSprite(group, bag, '#fff4ea', r * 0.85, 0.56, true);
    } else {
      addHaloSprite(group, bag, node.color, r * 2.4, 0.08);
    }
  } else {
    // Fallback glow puff (should never be reached for known catalog nodes)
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
    update: (_elapsed, dt, cameraPos) => {
      for (let i = 0; i < billboards.length; i++) {
        billboards[i].lookAt(cameraPos);
      }
      for (let i = 0; i < spinners.length; i++) {
        spinners[i].obj.rotation[spinners[i].axis] += dt * spinners[i].speed;
      }
    },
    dispose: () => disposeBag(bag),
  };
}
