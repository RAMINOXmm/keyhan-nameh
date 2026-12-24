import * as THREE from 'three';
import type { UniverseNode } from '../../../types/universe';
import { bindTextureToMaterial, type V2AssetKey } from '../assetManager';
import {
  createAtmosphereMaterial,
  createEarthNightMaterial,
  createSaturnRingMaterial,
  createSimpleRingMaterial,
} from '../shaders';
import { getGlowTexture, isMobileDevice } from '../spriteMaps';
import {
  addHaloSprite,
  createBag,
  disposeBag,
  mulberry32,
  hashString,
  trackGeo,
  trackMat,
  type NodeVisual,
} from './types';

function sphereSegs(hero = false): number {
  const m = isMobileDevice();
  if (hero) return m ? 56 : 80;
  return m ? 40 : 64;
}

const WORLD_POS = new THREE.Vector3();
const SUN_DIR = new THREE.Vector3();

function computeSunDir(group: THREE.Object3D, fallback: THREE.Vector3, out: THREE.Vector3): void {
  group.getWorldPosition(WORLD_POS);
  if (WORLD_POS.lengthSq() > 4 && WORLD_POS.lengthSq() < 260 * 260) {
    out.copy(WORLD_POS).negate().normalize();
  } else {
    out.copy(fallback);
  }
}

export function buildPlanetVisual(node: UniverseNode, maxAnisotropy: number): NodeVisual {
  const bag = createBag();
  const group = new THREE.Group();
  const r = node.displayRadius;
  const rng = mulberry32(hashString(node.id));
  const updaters: Array<(elapsed: number, dt: number, cam: THREE.Vector3) => void> = [];

  if (node.id === 'earth') {
    const tilt = new THREE.Group();
    tilt.rotation.z = THREE.MathUtils.degToRad(23.4);
    group.add(tilt);

    const earthMat = trackMat(
      bag,
      new THREE.MeshStandardMaterial({
        color: '#ffffff',
        roughness: 0.72,
        metalness: 0.06,
      })
    );
    bindTextureToMaterial(bag.assetKeys, 'earth_day', maxAnisotropy, (tex) => {
      earthMat.map = tex;
      earthMat.needsUpdate = true;
    });
    bindTextureToMaterial(bag.assetKeys, 'earth_normal', maxAnisotropy, (tex) => {
      earthMat.normalMap = tex;
      earthMat.normalScale.set(1.15, 1.15);
      earthMat.needsUpdate = true;
    });
    bindTextureToMaterial(bag.assetKeys, 'earth_specular', maxAnisotropy, (tex) => {
      earthMat.roughnessMap = tex;
      earthMat.metalnessMap = tex;
      earthMat.roughness = 0.85;
      earthMat.metalness = 0.22;
      earthMat.needsUpdate = true;
    });

    const earthGeo = trackGeo(bag, new THREE.SphereGeometry(r, sphereSegs(true), sphereSegs(true)));
    const earthMesh = new THREE.Mesh(earthGeo, earthMat);
    earthMesh.rotation.y = -Math.PI * 0.62;
    tilt.add(earthMesh);

    // Night-side city lights masked strictly to hemisphere away from Sun
    const nightMat = trackMat(
      bag,
      createEarthNightMaterial(new THREE.Texture())
    );
    bindTextureToMaterial(bag.assetKeys, 'earth_night', maxAnisotropy, (tex) => {
      nightMat.uniforms.uNightMap.value = tex;
    });
    const nightMesh = new THREE.Mesh(
      trackGeo(bag, new THREE.SphereGeometry(r * 1.003, sphereSegs(false), sphereSegs(false))),
      nightMat
    );
    nightMesh.rotation.y = earthMesh.rotation.y;
    tilt.add(nightMesh);

    // Crisp real NASA cloud layer drifting independently
    const cloudMat = trackMat(
      bag,
      new THREE.MeshStandardMaterial({
        color: '#ffffff',
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
        roughness: 0.92,
        metalness: 0.0,
      })
    );
    bindTextureToMaterial(bag.assetKeys, 'earth_clouds', maxAnisotropy, (tex) => {
      cloudMat.map = tex;
      cloudMat.alphaMap = tex;
      cloudMat.needsUpdate = true;
    });
    const cloudMesh = new THREE.Mesh(
      trackGeo(bag, new THREE.SphereGeometry(r * 1.016, sphereSegs(false), sphereSegs(false))),
      cloudMat
    );
    tilt.add(cloudMesh);

    // Sun-aware Rayleigh inner rim + outer halo
    const atmoInner = trackMat(bag, createAtmosphereMaterial('#5caeff', '#ff9b59', 0.36, 3.8, THREE.FrontSide));
    const atmoOuter = trackMat(bag, createAtmosphereMaterial('#4c9aff', '#ff8c4a', 0.78, 2.2, THREE.BackSide));
    tilt.add(new THREE.Mesh(trackGeo(bag, new THREE.SphereGeometry(r * 1.025, 48, 48)), atmoInner));
    tilt.add(new THREE.Mesh(trackGeo(bag, new THREE.SphereGeometry(r * 1.19, 48, 48)), atmoOuter));

    // Real NASA Moon orbiting Earth
    const moonPivot = new THREE.Group();
    moonPivot.rotation.z = THREE.MathUtils.degToRad(5.1);
    group.add(moonPivot);
    const moonMat = trackMat(
      bag,
      new THREE.MeshStandardMaterial({
        color: '#ffffff',
        roughness: 0.94,
        metalness: 0.02,
      })
    );
    bindTextureToMaterial(bag.assetKeys, 'moon', maxAnisotropy, (tex) => {
      moonMat.map = tex;
      moonMat.bumpMap = tex;
      moonMat.bumpScale = 0.032;
      moonMat.needsUpdate = true;
    });
    const moonMesh = new THREE.Mesh(
      trackGeo(bag, new THREE.SphereGeometry(r * 0.27, 40, 40)),
      moonMat
    );
    moonMesh.position.set(r * 2.55, 0.22, -r * 0.8);
    moonPivot.add(moonMesh);

    const fallbackSun = new THREE.Vector3(0.82, 0.25, 0.52).normalize();
    updaters.push((elapsed, dt) => {
      earthMesh.rotation.y += dt * 0.055;
      nightMesh.rotation.y = earthMesh.rotation.y;
      cloudMesh.rotation.y += dt * 0.072;
      moonPivot.rotation.y = 0.4 + elapsed * 0.11;
      moonMesh.rotation.y = -moonPivot.rotation.y;

      computeSunDir(group, fallbackSun, SUN_DIR);
      atmoInner.uniforms.uSunDir.value.copy(SUN_DIR);
      atmoOuter.uniforms.uSunDir.value.copy(SUN_DIR);
      nightMat.uniforms.uSunDir.value.copy(SUN_DIR);
    });

    return { group, update: (e, dt, c) => updaters.forEach((fn) => fn(e, dt, c)), dispose: () => disposeBag(bag) };
  }

  if (node.id === 'saturn') {
    const tilt = new THREE.Group();
    tilt.rotation.z = THREE.MathUtils.degToRad(26.7);
    group.add(tilt);

    const mat = trackMat(bag, new THREE.MeshStandardMaterial({ color: '#fff8ea', roughness: 0.82, metalness: 0.02 }));
    bindTextureToMaterial(bag.assetKeys, 'saturn', maxAnisotropy, (tex) => {
      mat.map = tex;
      mat.needsUpdate = true;
    });
    const planet = new THREE.Mesh(trackGeo(bag, new THREE.SphereGeometry(r, sphereSegs(true), sphereSegs(true))), mat);
    tilt.add(planet);

    const atmo = trackMat(bag, createAtmosphereMaterial('#ebd3a2', '#cf9358', 0.42, 2.3, THREE.BackSide));
    tilt.add(new THREE.Mesh(trackGeo(bag, new THREE.SphereGeometry(r * 1.18, 44, 44)), atmo));

    // Real radial Cassini ring texture + analytic Saturn shadow
    const innerR = r * 1.24;
    const outerR = r * 2.38;
    const ringGeo = trackGeo(bag, new THREE.RingGeometry(innerR, outerR, isMobileDevice() ? 96 : 160, 1));
    const ringMat = trackMat(
      bag,
      createSaturnRingMaterial(new THREE.Texture(), innerR, outerR, r)
    );
    bindTextureToMaterial(bag.assetKeys, 'saturn_ring', maxAnisotropy, (tex) => {
      ringMat.uniforms.uRingMap.value = tex;
    });
    const ringMesh = new THREE.Mesh(ringGeo, ringMat);
    ringMesh.rotation.x = -Math.PI / 2;
    tilt.add(ringMesh);

    const fallbackSun = new THREE.Vector3(0.84, 0.28, 0.48).normalize();
    updaters.push((_e, dt) => {
      planet.rotation.y += dt * 0.14;
      group.getWorldPosition(WORLD_POS);
      ringMat.uniforms.uPlanetCenter.value.copy(WORLD_POS);
      computeSunDir(group, fallbackSun, SUN_DIR);
      ringMat.uniforms.uSunDir.value.copy(SUN_DIR);
      atmo.uniforms.uSunDir.value.copy(SUN_DIR);
    });
    return { group, update: (e, dt, c) => updaters.forEach((fn) => fn(e, dt, c)), dispose: () => disposeBag(bag) };
  }

  if (node.id === 'jupiter') {
    const tilt = new THREE.Group();
    tilt.rotation.z = THREE.MathUtils.degToRad(3.1);
    group.add(tilt);

    const mat = trackMat(bag, new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.78, metalness: 0.02 }));
    bindTextureToMaterial(bag.assetKeys, 'jupiter', maxAnisotropy, (tex) => {
      mat.map = tex;
      mat.bumpMap = tex;
      mat.bumpScale = 0.015;
      mat.needsUpdate = true;
    });
    const mesh = new THREE.Mesh(trackGeo(bag, new THREE.SphereGeometry(r, sphereSegs(true), sphereSegs(true))), mat);
    mesh.scale.set(1, 0.935, 1); // realistic oblateness
    tilt.add(mesh);

    const atmo = trackMat(bag, createAtmosphereMaterial('#e0bd95', '#d98a52', 0.36, 2.3, THREE.BackSide));
    const atmoMesh = new THREE.Mesh(trackGeo(bag, new THREE.SphereGeometry(r * 1.17, 40, 40)), atmo);
    atmoMesh.scale.set(1, 0.935, 1);
    tilt.add(atmoMesh);

    // Galilean mini moons (Io & Europa specks) for sense of scale
    const io = new THREE.Mesh(
      trackGeo(bag, new THREE.SphereGeometry(r * 0.055, 16, 16)),
      trackMat(bag, new THREE.MeshStandardMaterial({ color: '#f0cf6a', roughness: 0.85 }))
    );
    const europa = new THREE.Mesh(
      trackGeo(bag, new THREE.SphereGeometry(r * 0.048, 16, 16)),
      trackMat(bag, new THREE.MeshStandardMaterial({ color: '#d8cfc4', roughness: 0.72 }))
    );
    group.add(io, europa);

    const fallbackSun = new THREE.Vector3(0.8, 0.2, 0.55).normalize();
    updaters.push((e, dt) => {
      mesh.rotation.y += dt * 0.16;
      io.position.set(Math.cos(e * 0.45) * r * 1.65, 0, Math.sin(e * 0.45) * r * 1.65);
      europa.position.set(Math.cos(e * 0.28 + 2.1) * r * 2.05, 0.08, Math.sin(e * 0.28 + 2.1) * r * 2.05);
      computeSunDir(group, fallbackSun, SUN_DIR);
      atmo.uniforms.uSunDir.value.copy(SUN_DIR);
    });
    return { group, update: (e, dt, c) => updaters.forEach((fn) => fn(e, dt, c)), dispose: () => disposeBag(bag) };
  }

  if (node.id === 'venus') {
    const surfaceMat = trackMat(bag, new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9 }));
    bindTextureToMaterial(bag.assetKeys, 'venus_surface', maxAnisotropy, (tex) => {
      surfaceMat.map = tex;
      surfaceMat.bumpMap = tex;
      surfaceMat.bumpScale = 0.03;
      surfaceMat.needsUpdate = true;
    });
    const core = new THREE.Mesh(trackGeo(bag, new THREE.SphereGeometry(r, sphereSegs(false), sphereSegs(false))), surfaceMat);
    group.add(core);

    const cloudMat = trackMat(
      bag,
      new THREE.MeshStandardMaterial({
        color: '#f5dfb8',
        transparent: true,
        opacity: 0.9,
        roughness: 0.85,
        depthWrite: false,
      })
    );
    bindTextureToMaterial(bag.assetKeys, 'venus_atmo', maxAnisotropy, (tex) => {
      cloudMat.map = tex;
      cloudMat.needsUpdate = true;
    });
    const clouds = new THREE.Mesh(trackGeo(bag, new THREE.SphereGeometry(r * 1.018, 48, 48)), cloudMat);
    group.add(clouds);

    // Tight inner rim + soft outer scatter (fixed: no dark gap halo!)
    const rimInner = trackMat(bag, createAtmosphereMaterial('#f5c982', '#d98945', 0.42, 3.2, THREE.FrontSide));
    const rimOuter = trackMat(bag, createAtmosphereMaterial('#e8ba72', '#c87c3e', 0.62, 2.1, THREE.BackSide));
    group.add(new THREE.Mesh(trackGeo(bag, new THREE.SphereGeometry(r * 1.044, 40, 40)), rimInner));
    group.add(new THREE.Mesh(trackGeo(bag, new THREE.SphereGeometry(r * 1.18, 40, 40)), rimOuter));

    const fallbackSun = new THREE.Vector3(0.75, 0.28, 0.58).normalize();
    updaters.push((_e, dt) => {
      core.rotation.y -= dt * 0.015;
      clouds.rotation.y -= dt * 0.085; // Venus retrograde super-rotation
      computeSunDir(group, fallbackSun, SUN_DIR);
      rimInner.uniforms.uSunDir.value.copy(SUN_DIR);
      rimOuter.uniforms.uSunDir.value.copy(SUN_DIR);
    });
    return { group, update: (e, dt, c) => updaters.forEach((fn) => fn(e, dt, c)), dispose: () => disposeBag(bag) };
  }

  // Standard single-map Solar System worlds
  const solarAssetMap: Record<string, { key: V2AssetKey; rough: number; bump: number; atmo?: [string, string, number]; tilt?: number; ring?: [number, number, string, number]; moon?: boolean }> = {
    mercury: { key: 'mercury', rough: 0.94, bump: 0.055 },
    mars: { key: 'mars', rough: 0.88, bump: 0.05, atmo: ['#e0895c', '#f2b17a', 0.34], tilt: 25.2 },
    ceres: { key: 'ceres', rough: 0.95, bump: 0.045 },
    uranus: { key: 'uranus', rough: 0.72, bump: 0.0, atmo: ['#8ee4f0', '#60c4d4', 0.44], tilt: 97.8, ring: [1.45, 1.98, '#9fd8e3', 0.32] },
    neptune: { key: 'neptune', rough: 0.7, bump: 0.008, atmo: ['#5c92ff', '#4b76e8', 0.56], tilt: 28.3, moon: true },
    pluto: { key: 'pluto', rough: 0.9, bump: 0.035, atmo: ['#c2d8f0', '#e3c098', 0.24], moon: true },
  };

  const solarSpec = solarAssetMap[node.id];
  if (solarSpec) {
    const holder = new THREE.Group();
    if (solarSpec.tilt) holder.rotation.z = THREE.MathUtils.degToRad(solarSpec.tilt);
    group.add(holder);

    const mat = trackMat(bag, new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: solarSpec.rough, metalness: 0.03 }));
    bindTextureToMaterial(bag.assetKeys, solarSpec.key, maxAnisotropy, (tex) => {
      mat.map = tex;
      if (solarSpec.bump > 0) {
        mat.bumpMap = tex;
        mat.bumpScale = solarSpec.bump;
      }
      mat.needsUpdate = true;
    });
    const mesh = new THREE.Mesh(trackGeo(bag, new THREE.SphereGeometry(r, sphereSegs(node.id === 'mars' || node.id === 'neptune'), sphereSegs(false))), mat);
    holder.add(mesh);

    let atmoMat: THREE.ShaderMaterial | null = null;
    if (solarSpec.atmo) {
      atmoMat = trackMat(bag, createAtmosphereMaterial(solarSpec.atmo[0], solarSpec.atmo[1], solarSpec.atmo[2], 2.2, THREE.BackSide));
      holder.add(new THREE.Mesh(trackGeo(bag, new THREE.SphereGeometry(r * 1.18, 40, 40)), atmoMat));
    }
    if (solarSpec.ring) {
      const [ir, or, col, op] = solarSpec.ring;
      const rm = trackMat(bag, createSimpleRingMaterial(col, r * ir, r * or, op));
      const rg = trackGeo(bag, new THREE.RingGeometry(r * ir, r * or, 96, 1));
      const rMesh = new THREE.Mesh(rg, rm);
      rMesh.rotation.x = -Math.PI / 2;
      holder.add(rMesh);
    }

    let companion: THREE.Mesh | null = null;
    if (solarSpec.moon) {
      const cColor = node.id === 'pluto' ? '#9e8f85' : '#cdd8e6';
      companion = new THREE.Mesh(
        trackGeo(bag, new THREE.SphereGeometry(r * (node.id === 'pluto' ? 0.42 : 0.14), 24, 24)),
        trackMat(bag, new THREE.MeshStandardMaterial({ color: cColor, roughness: 0.9 }))
      );
      holder.add(companion);
    }

    const fallbackSun = new THREE.Vector3(0.82, 0.25, 0.5).normalize();
    updaters.push((e, dt) => {
      mesh.rotation.y += dt * (node.id === 'mars' ? 0.065 : node.id === 'neptune' ? 0.11 : 0.045);
      if (companion) {
        const orbitR = r * (node.id === 'pluto' ? 2.55 : 2.1);
        const spd = node.id === 'pluto' ? 0.22 : -0.25; // Triton retrograde!
        companion.position.set(Math.cos(e * spd + 1.2) * orbitR, node.id === 'neptune' ? 0.35 : 0, Math.sin(e * spd + 1.2) * orbitR);
      }
      if (atmoMat) {
        computeSunDir(group, fallbackSun, SUN_DIR);
        atmoMat.uniforms.uSunDir.value.copy(SUN_DIR);
      }
    });
    return { group, update: (e, dt, c) => updaters.forEach((fn) => fn(e, dt, c)), dispose: () => disposeBag(bag) };
  }

  // Bespoke 2K photorealistic exoplanets
  const exoKey = `exo_${node.id}` as V2AssetKey;
  const isLava = node.id === '55-cancri-e';
  const isWasp = node.id === 'wasp-121b';
  const isHdBlue = node.id === 'hd-189733b';
  const isHotJup = node.id === '51-pegasi-b';
  const isOcean = node.id === 'proxima-b' || node.id === 'trappist-1e' || node.id === 'kepler-186f' || node.id === 'kepler-452b';

  const exoMat = trackMat(
    bag,
    new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: isLava ? 0.72 : isOcean ? 0.62 : 0.78,
      metalness: isOcean ? 0.16 : 0.04,
      emissive: isLava ? new THREE.Color('#ff6a1f') : isWasp ? new THREE.Color('#c23254') : isHotJup ? new THREE.Color('#a84d18') : new THREE.Color('#000000'),
      emissiveIntensity: isLava ? 0.92 : isWasp ? 0.26 : isHotJup ? 0.2 : 0.0,
    })
  );
  bindTextureToMaterial(bag.assetKeys, exoKey, maxAnisotropy, (tex) => {
    exoMat.map = tex;
    if (isLava || isWasp || isHotJup) {
      exoMat.emissiveMap = tex;
    }
    if (isOcean || isLava) {
      exoMat.bumpMap = tex;
      exoMat.bumpScale = isLava ? 0.035 : 0.025;
    }
    exoMat.needsUpdate = true;
  });

  const planetMesh = new THREE.Mesh(
    trackGeo(bag, new THREE.SphereGeometry(r, sphereSegs(true), sphereSegs(false))),
    exoMat
  );
  if (isWasp) {
    // Tidally deformed egg-like Roche-lobe shape of ultra-hot WASP-121b
    planetMesh.scale.set(1.16, 0.94, 0.94);
  } else if (isHdBlue || isHotJup) {
    planetMesh.scale.set(1.03, 0.96, 1.03);
  }
  group.add(planetMesh);

  // Tailored Rayleigh atmosphere scattering for each exoplanet
  const atmoPalette: Record<string, [string, string, number]> = {
    'proxima-b': ['#6bc4ff', '#ff7b52', 0.65],
    'trappist-1e': ['#54b2ff', '#ff8c69', 0.62],
    'kepler-186f': ['#d97d6a', '#ff5b42', 0.52],
    'kepler-452b': ['#7ac4ff', '#f5cb78', 0.58],
    '55-cancri-e': ['#ff7b3b', '#ffba52', 0.72],
    'wasp-121b': ['#ff5488', '#ffad54', 0.78],
    'hd-189733b': ['#4aa0ff', '#a8e4ff', 0.76],
    '51-pegasi-b': ['#f2994a', '#ff6430', 0.68],
  };
  const ap = atmoPalette[node.id] ?? [node.color, node.secondaryColor ?? '#8ec4ff', 0.55];
  const atmoMat = trackMat(bag, createAtmosphereMaterial(ap[0], ap[1], ap[2], 2.2, THREE.BackSide));
  const atmoShell = new THREE.Mesh(trackGeo(bag, new THREE.SphereGeometry(r * 1.19, 44, 44)), atmoMat);
  if (isWasp) atmoShell.scale.set(1.18, 0.96, 0.96);
  group.add(atmoShell);

  // Subtle translucent cloud veil on ocean exoplanets (reuses soft NASA cloud map for ultra realism!)
  let exoCloudMesh: THREE.Mesh | null = null;
  if (isOcean) {
    const cm = trackMat(
      bag,
      new THREE.MeshStandardMaterial({
        color: node.id === 'kepler-186f' ? '#ffdcd4' : '#ffffff',
        transparent: true,
        opacity: 0.28,
        depthWrite: false,
        roughness: 0.95,
      })
    );
    bindTextureToMaterial(bag.assetKeys, 'earth_clouds', maxAnisotropy, (tex) => {
      cm.map = tex;
      cm.alphaMap = tex;
      cm.needsUpdate = true;
    });
    exoCloudMesh = new THREE.Mesh(trackGeo(bag, new THREE.SphereGeometry(r * 1.018, 40, 40)), cm);
    exoCloudMesh.rotation.y = rng() * Math.PI * 2;
    group.add(exoCloudMesh);
  }

  // Atmospheric escape tail streams on WASP-121b & HD 189733b (silky tapered plume)
  let escapeTail: THREE.Points | null = null;
  if (isWasp || isHdBlue) {
    const cnt = isMobileDevice() ? 320 : 640;
    const pos = new Float32Array(cnt * 3);
    for (let i = 0; i < cnt; i++) {
      const t = Math.pow(rng(), 0.82);
      const spread = r * (0.36 + t * 0.72) * (1 - t * 0.18);
      const a = rng() * Math.PI * 2;
      pos[i * 3] = -r * (0.98 + t * 2.9);
      pos[i * 3 + 1] = Math.cos(a) * spread * Math.pow(rng(), 0.85);
      pos[i * 3 + 2] = Math.sin(a) * spread * Math.pow(rng(), 0.85);
    }
    const tg = trackGeo(bag, new THREE.BufferGeometry());
    tg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const tm = trackMat(
      bag,
      new THREE.PointsMaterial({
        map: getGlowTexture(),
        color: isWasp ? '#ff6a98' : '#70bcff',
        size: r * 0.24,
        transparent: true,
        opacity: 0.2,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    escapeTail = new THREE.Points(tg, tm);
    group.add(escapeTail);
  }

  // Warm glare halo behind lava/ultra-hot planets
  if (isLava || isWasp) {
    addHaloSprite(group, bag, isLava ? '#ff6e2a' : '#ff4d88', r * 3.6, 0.24);
  }

  const fixedSun = new THREE.Vector3(0.8, 0.22, 0.56).normalize();
  updaters.push((e, dt) => {
    planetMesh.rotation.y += dt * (isOcean ? 0.04 : 0.09);
    if (exoCloudMesh) exoCloudMesh.rotation.y += dt * 0.065;
    if (escapeTail) {
      escapeTail.rotation.x = Math.sin(e * 0.4) * 0.06;
    }
    atmoMat.uniforms.uSunDir.value.copy(fixedSun);
  });

  return { group, update: (e, dt, c) => updaters.forEach((fn) => fn(e, dt, c)), dispose: () => disposeBag(bag) };
}
