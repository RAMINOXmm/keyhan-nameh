import * as THREE from 'three';
import type { UniverseNode } from '../types/universe';
import { getCrispStarTexture, getGlowTexture, getNebulaPuffTexture, isMobileDevice } from './v2/spriteMaps';

/**
 * Background cosmos builders:
 * - Deep sky starfield (3,200 mobile / 7,000 desktop blackbody-tinted stars + galactic band)
 * - GPU point-particle Milky Way barred spiral galaxy (Orion Arm passes through [0,0,0]!)
 * - Solar System hairline orbital rings + Asteroid Belt between Mars & Jupiter
 */

function mulberry32(seed: number): () => number {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------------------
// 1. Deep Starfield (blackbody stars + faint Milky Way band on sky sphere)
// ---------------------------------------------------------------------------

export function createDeepStarfield(): THREE.Group {
  const group = new THREE.Group();
  const rng = mulberry32(90210);
  const mobile = isMobileDevice();

  const mainCount = mobile ? 2400 : 5200;
  const bandCount = mobile ? 800 : 1800;
  const total = mainCount + bandCount;
  const positions = new Float32Array(total * 3);
  const colors = new Float32Array(total * 3);
  const sizes = new Float32Array(total);
  const phases = new Float32Array(total);

  // Realistic stellar blackbody palette (O/B -> A -> F -> G -> K -> M)
  const palette = [
    new THREE.Color('#b8d6ff'), // O/B blue-white
    new THREE.Color('#eef4ff'), // A alabaster
    new THREE.Color('#fff9ec'), // F cream
    new THREE.Color('#ffe9bc'), // G solar gold
    new THREE.Color('#f0c282'), // K warm amber
    new THREE.Color('#df9968'), // M pale copper
  ];
  const weights = [0.1, 0.24, 0.26, 0.18, 0.14, 0.08];

  function pickStarColor(): THREE.Color {
    const u = rng();
    let acc = 0;
    for (let i = 0; i < weights.length; i++) {
      acc += weights[i];
      if (u <= acc) return palette[i];
    }
    return palette[1];
  }

  for (let i = 0; i < mainCount; i++) {
    const rad = 46000 + rng() * 26000;
    const z = rng() * 2 - 1;
    const th = rng() * Math.PI * 2;
    const s = Math.sqrt(Math.max(0, 1 - z * z));
    positions[i * 3] = Math.cos(th) * s * rad;
    positions[i * 3 + 1] = z * rad;
    positions[i * 3 + 2] = Math.sin(th) * s * rad;

    const c = pickStarColor();
    const dim = 0.48 + Math.pow(rng(), 0.7) * 0.52;
    colors[i * 3] = c.r * dim;
    colors[i * 3 + 1] = c.g * dim;
    colors[i * 3 + 2] = c.b * dim;

    const mag = rng();
    sizes[i] = mag > 0.985 ? 4.8 + rng() * 2.4 : mag > 0.9 ? 2.6 + rng() * 1.6 : 1.15 + rng() * 1.4;
    phases[i] = rng() * Math.PI * 2;
  }

  // Subtle tilted galactic plane band for realistic depth even at Earth launch
  const tilt = 0.48;
  const cosT = Math.cos(tilt);
  const sinT = Math.sin(tilt);
  for (let k = 0; k < bandCount; k++) {
    const i = mainCount + k;
    const rad = 44000 + rng() * 16000;
    const th = rng() * Math.PI * 2;
    const yRaw = (rng() + rng() + rng() - 1.5) * 0.14;
    const s = Math.sqrt(Math.max(0.01, 1 - yRaw * yRaw));
    const bx = Math.cos(th) * s * rad;
    const by = yRaw * rad;
    const bz = Math.sin(th) * s * rad;
    positions[i * 3] = bx;
    positions[i * 3 + 1] = by * cosT - bz * sinT;
    positions[i * 3 + 2] = by * sinT + bz * cosT;

    const c = pickStarColor();
    const dim = 0.28 + rng() * 0.42;
    colors[i * 3] = c.r * dim;
    colors[i * 3 + 1] = c.g * dim;
    colors[i * 3 + 2] = c.b * dim;
    sizes[i] = 1.05 + rng() * 1.4;
    phases[i] = rng() * Math.PI * 2;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: getCrispStarTexture() },
      uMaxSize: { value: mobile ? 6.0 : 8.0 },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aColor;
      attribute float aSize;
      attribute float aPhase;
      uniform float uMaxSize;
      varying vec3 vColor;
      void main() {
        vColor = aColor;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = clamp(aSize, 1.0, uMaxSize);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      varying vec3 vColor;
      void main() {
        vec4 tex = texture2D(uMap, gl_PointCoord);
        float a = tex.a;
        if (a < 0.02) discard;
        gl_FragColor = vec4(vColor * a, a);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const stars = new THREE.Points(geo, mat);
  stars.frustumCulled = false;
  stars.renderOrder = -10;
  group.add(stars);

  return group;
}

// ---------------------------------------------------------------------------
// 2. Milky Way Barred Spiral Galaxy (24,000+ GPU point particles!)
// ---------------------------------------------------------------------------

export interface MilkyWayVisual {
  group: THREE.Group;
  setOpacity: (alpha: number) => void;
  update: (elapsed: number) => void;
  dispose: () => void;
}

export function createMilkyWayGalaxy(center: [number, number, number]): MilkyWayVisual {
  const group = new THREE.Group();
  group.position.set(center[0], center[1], center[2]);
  const rng = mulberry32(424242);
  const mobile = isMobileDevice();

  // Target Solar System world pos [0,0,0] relative to galactic center
  const sunLocalX = -center[0];
  const sunLocalZ = -center[2];
  const sunR = Math.hypot(sunLocalX, sunLocalZ) || 1600;
  const sunAngle = Math.atan2(sunLocalZ, sunLocalX);

  const galaxyRadius = 3350;
  const r0 = 260;
  const windK = 2.45; // Slightly more open spiral silhouette for unmistakable arm lanes

  // Lock arm 0 mathematically so its spiral ridge passes RIGHT through Earth's Solar System!
  const armBase0 = sunAngle - windK * Math.log(sunR / r0);

  const starCount = mobile ? 6800 : 16200;
  const sizeBoost = mobile ? 1.42 : 1.08;
  const positions = new Float32Array(starCount * 3);
  const colors = new Float32Array(starCount * 3);
  const sizes = new Float32Array(starCount);
  const alphas = new Float32Array(starCount);

  const coreWhite = new THREE.Color('#fff3dc');
  const barGold = new THREE.Color('#ecc074');
  const midAmber = new THREE.Color('#d69c5c');
  const armBlue = new THREE.Color('#6ca8ea');
  const youngKnot = new THREE.Color('#b6e0ff');
  const h2Copper = new THREE.Color('#e08452');

  const bulgeCount = mobile ? 1200 : 2800;
  const haloCount = mobile ? 550 : 1400;
  const barAngle = armBase0 + 0.5;
  const cosBar = Math.cos(barAngle);
  const sinBar = Math.sin(barAngle);

  for (let i = 0; i < starCount; i++) {
    let x = 0;
    let y = 0;
    let z = 0;
    let size = 34;
    let alpha = 0.82;
    const col = new THREE.Color();

    if (i < bulgeCount) {
      const u = Math.pow(rng(), 1.75);
      const bx = (rng() - 0.5) * 2 * u * 640;
      const bz = (rng() - 0.5) * 2 * u * 255;
      const by = (rng() + rng() - 1) * (1 - u * 0.7) * 165;
      x = bx * cosBar - bz * sinBar;
      z = bx * sinBar + bz * cosBar;
      y = by;
      col.copy(coreWhite).lerp(barGold, Math.min(1, u * 1.15));
      size = (24 + rng() * 44) * sizeBoost;
      alpha = 0.36 + (1 - u) * 0.48;
    } else if (i < starCount - haloCount) {
      const armIdx = i % 4;
      const isMinor = armIdx === 1 || armIdx === 3;
      const u = Math.pow(rng(), 0.72);
      const rad = r0 * 0.78 + u * (galaxyRadius - r0 * 0.78);
      const logPhase = windK * Math.log(Math.max(rad, 80) / r0);
      const baseAngle = armBase0 + (armIdx * Math.PI) / 2;
      const spread = (rng() + rng() + rng() - 1.5) * (0.16 + u * 0.25) * (isMinor ? 1.18 : 0.85);
      const ang = baseAngle + logPhase + spread;

      x = Math.cos(ang) * rad;
      z = Math.sin(ang) * rad;
      const thick = (1 - u * 0.68) * 115 + 24;
      y = (rng() + rng() - 1) * thick;

      const radNorm = Math.min(1, rad / galaxyRadius);
      if (radNorm < 0.28) {
        col.copy(barGold).lerp(midAmber, radNorm / 0.28);
      } else {
        col.copy(midAmber).lerp(armBlue, Math.min(1, (radNorm - 0.22) / 0.56));
      }

      const rPick = rng();
      const majorBoost = isMinor ? 0.74 : 1.08;
      if (rPick > 0.88 && radNorm > 0.2) {
        col.lerp(youngKnot, 0.78);
        size = (46 + rng() * 44) * majorBoost * sizeBoost;
        alpha = Math.min(0.98, 0.92 * majorBoost);
      } else if (rPick > 0.81 && radNorm > 0.24 && Math.abs(spread) < 0.14) {
        col.copy(h2Copper).lerp(midAmber, 0.28);
        size = (52 + rng() * 54) * majorBoost * sizeBoost;
        alpha = Math.min(0.9, 0.74 * majorBoost);
      } else {
        size = (26 + rng() * 40) * majorBoost * sizeBoost;
        alpha = Math.min(0.95, (0.56 + rng() * 0.36) * majorBoost * (1 - radNorm * 0.16) * (mobile ? 1.15 : 1));
      }
    } else {
      const rad = 600 + rng() * galaxyRadius * 1.12;
      const th = rng() * Math.PI * 2;
      const ph = (rng() - 0.5) * 0.42;
      x = Math.cos(th) * Math.cos(ph) * rad;
      y = Math.sin(ph) * rad * 0.42;
      z = Math.sin(th) * Math.cos(ph) * rad;
      col.copy(barGold).lerp(armBlue, rng() * 0.75);
      size = (18 + rng() * 26) * sizeBoost;
      alpha = 0.24 + rng() * 0.22;
    }

    positions[i * 3] = x;
    positions[i * 3 + 1] = y;
    positions[i * 3 + 2] = z;
    colors[i * 3] = col.r;
    colors[i * 3 + 1] = col.g;
    colors[i * 3 + 2] = col.b;
    sizes[i] = size;
    alphas[i] = alpha;
  }

  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  starGeo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
  starGeo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  starGeo.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1));

  const starMat = new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: getCrispStarTexture() },
      uOpacity: { value: 1.0 },
      uTime: { value: 0 },
      uMaxSize: { value: mobile ? 18.0 : 28.0 },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aColor;
      attribute float aSize;
      attribute float aAlpha;
      varying vec3 vColor;
      varying float vAlpha;
      uniform float uTime;
      uniform float uMaxSize;
      void main() {
        vColor = aColor;
        vAlpha = aAlpha * (0.94 + 0.06 * sin(uTime * 0.8 + position.x * 0.015 + position.z * 0.012));
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        float dist = max(-mv.z, 1.0);
        gl_PointSize = clamp((aSize * 760.0) / dist, 1.8, uMaxSize);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      uniform float uOpacity;
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        vec4 tex = texture2D(uMap, gl_PointCoord);
        float a = tex.a * vAlpha * uOpacity;
        if (a < 0.005) discard;
        vec3 col = vColor * a * 1.42;
        gl_FragColor = vec4(col / (1.0 + col * 0.28), a);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const starPoints = new THREE.Points(starGeo, starMat);
  group.add(starPoints);

  // Luminous dust/nebula puff ribbons tracing spiral ridges (capped point sizes for Adreno/Mali GPUs!)
  const dustCount = mobile ? 650 : 1800;
  const dPos = new Float32Array(dustCount * 3);
  const dCol = new Float32Array(dustCount * 3);
  const dSize = new Float32Array(dustCount);
  const dAlpha = new Float32Array(dustCount);

  for (let i = 0; i < dustCount; i++) {
    const armIdx = i % 4;
    const isMinor = armIdx === 1 || armIdx === 3;
    const u = Math.pow(rng(), 0.72);
    const rad = r0 * 0.88 + u * (galaxyRadius * 0.94 - r0 * 0.88);
    const logPhase = windK * Math.log(Math.max(rad, 80) / r0);
    const baseAngle = armBase0 + (armIdx * Math.PI) / 2;
    const spread = (rng() + rng() - 1) * (0.18 + u * 0.14);
    const ang = baseAngle + logPhase + spread;

    dPos[i * 3] = Math.cos(ang) * rad;
    dPos[i * 3 + 1] = (rng() - 0.5) * 76;
    dPos[i * 3 + 2] = Math.sin(ang) * rad;

    const radNorm = Math.min(1, rad / galaxyRadius);
    const c = radNorm < 0.34
      ? barGold.clone().lerp(midAmber, radNorm / 0.34)
      : midAmber.clone().lerp(new THREE.Color('#5a8ec8'), (radNorm - 0.3) / 0.62);
    dCol[i * 3] = c.r;
    dCol[i * 3 + 1] = c.g;
    dCol[i * 3 + 2] = c.b;
    dSize[i] = (340 + rng() * 480) * (mobile ? 1.25 : 1.0);
    dAlpha[i] = (0.088 + rng() * 0.072) * (isMinor ? 0.68 : 1.1) * (mobile ? 1.35 : 1.0);
  }

  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dPos, 3));
  dustGeo.setAttribute('aColor', new THREE.BufferAttribute(dCol, 3));
  dustGeo.setAttribute('aSize', new THREE.BufferAttribute(dSize, 1));
  dustGeo.setAttribute('aAlpha', new THREE.BufferAttribute(dAlpha, 1));

  const dustMat = new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: getNebulaPuffTexture() },
      uOpacity: { value: 1.0 },
      uMaxSize: { value: mobile ? 36.0 : 96.0 },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aColor;
      attribute float aSize;
      attribute float aAlpha;
      uniform float uMaxSize;
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        vColor = aColor;
        vAlpha = aAlpha;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        float dist = max(-mv.z, 1.0);
        gl_PointSize = clamp((aSize * 580.0) / dist, 3.0, uMaxSize);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      uniform float uOpacity;
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        vec4 tex = texture2D(uMap, gl_PointCoord);
        float a = tex.a * vAlpha * uOpacity;
        if (a < 0.004) discard;
        vec3 col = vColor * tex.rgb * a * 1.18;
        gl_FragColor = vec4(col / (1.0 + col * 0.35), a);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const dustPoints = new THREE.Points(dustGeo, dustMat);
  group.add(dustPoints);

  // Compact jewel-like cream-gold galactic core glow (doesn't wash out spiral arms!)
  const coreSpriteMat = new THREE.SpriteMaterial({
    map: getGlowTexture(),
    color: new THREE.Color('#ffeed0'),
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const coreSprite = new THREE.Sprite(coreSpriteMat);
  coreSprite.scale.set(980, 780, 1);
  group.add(coreSprite);

  const outerCoreMat = new THREE.SpriteMaterial({
    map: getGlowTexture(),
    color: new THREE.Color('#dba058'),
    transparent: true,
    opacity: 0.16,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const outerCoreSprite = new THREE.Sprite(outerCoreMat);
  outerCoreSprite.scale.set(1950, 1380, 1);
  group.add(outerCoreSprite);

  // Subtle Orion Arm Solar System beacon ring (marks where Earth lives inside the spiral galaxy!)
  const beaconPts: THREE.Vector3[] = [];
  for (let i = 0; i < 64; i++) {
    const a = (i / 64) * Math.PI * 2;
    beaconPts.push(new THREE.Vector3(sunLocalX + Math.cos(a) * 185, 0, sunLocalZ + Math.sin(a) * 185));
  }
  const beaconGeo = new THREE.BufferGeometry().setFromPoints(beaconPts);
  const beaconMat = new THREE.LineBasicMaterial({
    color: new THREE.Color('#6db4ff'),
    transparent: true,
    opacity: 0.56,
    depthWrite: false,
  });
  const beaconLoop = new THREE.LineLoop(beaconGeo, beaconMat);
  group.add(beaconLoop);

  let currentAlpha = 1.0;

  return {
    group,
    setOpacity: (alpha: number) => {
      const clamped = Math.max(0, Math.min(1, alpha));
      currentAlpha = clamped;
      starMat.uniforms.uOpacity.value = clamped;
      dustMat.uniforms.uOpacity.value = clamped;
      coreSpriteMat.opacity = 0.42 * clamped;
      outerCoreMat.opacity = 0.16 * clamped;
      beaconMat.opacity = 0.56 * clamped;
      group.visible = clamped > 0.005;
    },
    update: (elapsed: number) => {
      starMat.uniforms.uTime.value = elapsed;
      if (currentAlpha > 0.005) {
        const pulse = 1 + Math.sin(elapsed * 0.45) * 0.025;
        coreSprite.scale.set(980 * pulse, 780 * pulse, 1);
      }
    },
    dispose: () => {
      starGeo.dispose();
      starMat.dispose();
      dustGeo.dispose();
      dustMat.dispose();
      coreSpriteMat.dispose();
      outerCoreMat.dispose();
      beaconGeo.dispose();
      beaconMat.dispose();
    },
  };
}

// ---------------------------------------------------------------------------
// 3. Solar System Orbit Ellipses + Asteroid Belt (Mars -> Jupiter)
// ---------------------------------------------------------------------------

export function createSolarOrbitLines(nodes: UniverseNode[]): THREE.Group {
  const group = new THREE.Group();
  const mobile = isMobileDevice();

  let marsR = 35;
  let jupiterR = 58;

  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];
    if (!node.orbit || node.orbit.centerId !== 'sun') continue;

    if (node.id === 'mars') marsR = node.orbit.radius;
    if (node.id === 'jupiter') jupiterR = node.orbit.radius;

    const r = node.orbit.radius;
    const segs = mobile ? 96 : 160;
    const pts: THREE.Vector3[] = [];
    for (let s = 0; s < segs; s++) {
      const a = (s / segs) * Math.PI * 2;
      pts.push(new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r));
    }
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const isEarth = node.id === 'earth';
    const baseColor = isEarth ? new THREE.Color('#6db4ff') : new THREE.Color('#c9ad7c');
    const mat = new THREE.LineBasicMaterial({
      color: baseColor,
      transparent: true,
      opacity: isEarth ? 0.48 : 0.22,
      depthWrite: false,
    });
    const loop = new THREE.LineLoop(geo, mat);
    if (node.orbit.tilt) {
      loop.rotation.x = node.orbit.tilt;
    }
    group.add(loop);
  }

  // Asteroid Belt (700 mobile / 1,600 desktop warm rock-gold particles between Mars & Jupiter)
  const rng = mulberry32(1801);
  const innerBelt = marsR + 4.2;
  const outerBelt = Math.max(innerBelt + 4, jupiterR - 5.2);
  const beltCount = mobile ? 700 : 1600;
  const bPos = new Float32Array(beltCount * 3);
  const bCol = new Float32Array(beltCount * 3);
  const bSize = new Float32Array(beltCount);

  const rockWarm = new THREE.Color('#d2b484');
  const rockCool = new THREE.Color('#968e82');

  for (let i = 0; i < beltCount; i++) {
    const a = rng() * Math.PI * 2;
    const rad = innerBelt + (rng() * 0.58 + rng() * 0.42) * (outerBelt - innerBelt);
    const y = (rng() + rng() - 1) * 1.45;
    bPos[i * 3] = Math.cos(a) * rad;
    bPos[i * 3 + 1] = y;
    bPos[i * 3 + 2] = Math.sin(a) * rad;

    const c = rockCool.clone().lerp(rockWarm, rng());
    const dim = 0.65 + rng() * 0.35;
    bCol[i * 3] = c.r * dim;
    bCol[i * 3 + 1] = c.g * dim;
    bCol[i * 3 + 2] = c.b * dim;
    bSize[i] = (0.95 + rng() * 1.1) * (mobile ? 1.25 : 1.0);
  }

  const beltGeo = new THREE.BufferGeometry();
  beltGeo.setAttribute('position', new THREE.BufferAttribute(bPos, 3));
  beltGeo.setAttribute('aColor', new THREE.BufferAttribute(bCol, 3));
  beltGeo.setAttribute('aSize', new THREE.BufferAttribute(bSize, 1));

  const beltMat = new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: getCrispStarTexture() },
      uMaxSize: { value: mobile ? 5.0 : 7.0 },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aColor;
      attribute float aSize;
      uniform float uMaxSize;
      varying vec3 vColor;
      void main() {
        vColor = aColor;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        float dist = max(-mv.z, 1.0);
        gl_PointSize = clamp((aSize * 340.0) / dist, 1.5, uMaxSize);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      varying vec3 vColor;
      void main() {
        vec4 tex = texture2D(uMap, gl_PointCoord);
        if (tex.a < 0.04) discard;
        gl_FragColor = vec4(vColor * tex.a, tex.a * 0.88);
      }
    `,
    transparent: true,
    depthWrite: false,
  });

  const belt = new THREE.Points(beltGeo, beltMat);
  belt.name = 'asteroid-belt';
  group.add(belt);

  return group;
}

/**
 * Adds 12 real-inspired Open Star Clusters (young blue-white loose swarms with faint
 * reflection nebulosity) and Globular Star Clusters (dense golden spherical swarms)
 * scattered across interstellar space (Tiers 2 & 3) in just 3 batched draw calls.
 */
export function createInterstellarClusters(): THREE.Group {
  const group = new THREE.Group();
  const rng = mulberry32(90210);
  const mobile = isMobileDevice();

  // 6 Open Clusters (Pleiades, Hyades, Jewel Box, Double Cluster, Beehive, Wild Duck inspired)
  const openCenters: Array<[number, number, number, number]> = [
    [290, 42, -310, 44],
    [-340, -56, 260, 52],
    [520, 88, 390, 66],
    [-680, 120, -480, 74],
    [980, -140, 820, 92],
    [-1120, 95, 1080, 84],
  ];

  // 6 Globular Clusters (Omega Centauri, 47 Tuc, M13, M3, M5, M22 inspired)
  const globularCenters: Array<[number, number, number, number]> = [
    [1380, 540, -1160, 118],
    [-1620, -480, 1280, 105],
    [2150, 760, 980, 132],
    [-2280, 690, -1420, 126],
    [820, -780, -1980, 112],
    [-920, 860, 2120, 122],
  ];

  const openStarsEach = mobile ? 26 : 52;
  const globStarsEach = mobile ? 68 : 135;

  // Batched Open Cluster stars
  const openTotal = openCenters.length * openStarsEach;
  const oPos = new Float32Array(openTotal * 3);
  const oCol = new Float32Array(openTotal * 3);
  const cBlueWhite = new THREE.Color('#c8e4ff');
  const cHotBlue = new THREE.Color('#7cb8ff');
  let oIdx = 0;
  for (const [cx, cy, cz, rad] of openCenters) {
    for (let i = 0; i < openStarsEach; i++) {
      const rr = Math.pow(rng(), 0.65) * rad;
      const th = rng() * Math.PI * 2;
      const ph = Math.acos(2 * rng() - 1);
      oPos[oIdx * 3] = cx + Math.sin(ph) * Math.cos(th) * rr;
      oPos[oIdx * 3 + 1] = cy + Math.cos(ph) * rr * 0.68;
      oPos[oIdx * 3 + 2] = cz + Math.sin(ph) * Math.sin(th) * rr;
      const mc = cBlueWhite.clone().lerp(cHotBlue, rng());
      oCol[oIdx * 3] = mc.r;
      oCol[oIdx * 3 + 1] = mc.g;
      oCol[oIdx * 3 + 2] = mc.b;
      oIdx++;
    }
  }
  const oGeo = new THREE.BufferGeometry();
  oGeo.setAttribute('position', new THREE.BufferAttribute(oPos, 3));
  oGeo.setAttribute('color', new THREE.BufferAttribute(oCol, 3));
  group.add(
    new THREE.Points(
      oGeo,
      new THREE.PointsMaterial({
        map: getCrispStarTexture(),
        size: mobile ? 9.5 : 8.2,
        vertexColors: true,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    )
  );

  // Batched soft reflection-nebula dust puffs behind Open Clusters
  const puffPos = new Float32Array(openCenters.length * 3);
  for (let i = 0; i < openCenters.length; i++) {
    puffPos[i * 3] = openCenters[i][0];
    puffPos[i * 3 + 1] = openCenters[i][1];
    puffPos[i * 3 + 2] = openCenters[i][2];
  }
  const puffGeo = new THREE.BufferGeometry();
  puffGeo.setAttribute('position', new THREE.BufferAttribute(puffPos, 3));
  group.add(
    new THREE.Points(
      puffGeo,
      new THREE.PointsMaterial({
        map: getNebulaPuffTexture(),
        color: '#6ca8ff',
        size: mobile ? 145 : 135,
        transparent: true,
        opacity: 0.14,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    )
  );

  // Batched Globular Cluster ancient golden-amber dense spheres
  const globTotal = globularCenters.length * globStarsEach;
  const gPos = new Float32Array(globTotal * 3);
  const gCol = new Float32Array(globTotal * 3);
  const cGoldCore = new THREE.Color('#fff0cf');
  const cOldAmber = new THREE.Color('#e0a65c');
  let gIdx = 0;
  for (const [cx, cy, cz, rad] of globularCenters) {
    for (let i = 0; i < globStarsEach; i++) {
      // Sharp 1/r^2 core concentration characteristic of real globular clusters
      const u = Math.pow(rng(), 2.2);
      const rr = u * rad;
      const th = rng() * Math.PI * 2;
      const ph = Math.acos(2 * rng() - 1);
      gPos[gIdx * 3] = cx + Math.sin(ph) * Math.cos(th) * rr;
      gPos[gIdx * 3 + 1] = cy + Math.cos(ph) * rr;
      gPos[gIdx * 3 + 2] = cz + Math.sin(ph) * Math.sin(th) * rr;
      const mc = cGoldCore.clone().lerp(cOldAmber, Math.min(1, u * 1.4));
      gCol[gIdx * 3] = mc.r;
      gCol[gIdx * 3 + 1] = mc.g;
      gCol[gIdx * 3 + 2] = mc.b;
      gIdx++;
    }
  }
  const gGeo = new THREE.BufferGeometry();
  gGeo.setAttribute('position', new THREE.BufferAttribute(gPos, 3));
  gGeo.setAttribute('color', new THREE.BufferAttribute(gCol, 3));
  group.add(
    new THREE.Points(
      gGeo,
      new THREE.PointsMaterial({
        map: getCrispStarTexture(),
        size: mobile ? 14 : 12,
        vertexColors: true,
        transparent: true,
        opacity: 0.88,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    )
  );

  return group;
}
