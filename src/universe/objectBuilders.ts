import * as THREE from 'three';
import type { UniverseNode } from '../types/universe';
import {
  getBandedExoTexture,
  getCeresTextures,
  getCrispStarTexture,
  getEarthTextures,
  getGlowTexture,
  getJupiterTexture,
  getLavaExoTextures,
  getMarsTextures,
  getMercuryTextures,
  getMoonTextures,
  getNebulaPuffTexture,
  getNeptuneTexture,
  getOceanExoTextures,
  getPlutoTexture,
  getSaturnRingTexture,
  getSaturnTexture,
  getUranusTexture,
  getVenusTexture,
  isMobileDevice,
} from './textures';

export interface NodeVisual {
  group: THREE.Group;
  update: (elapsed: number, dt: number, cameraPos: THREE.Vector3) => void;
  dispose: () => void;
}

interface DisposableBag {
  geometries: THREE.BufferGeometry[];
  materials: THREE.Material[];
}

function createBag(): DisposableBag {
  return { geometries: [], materials: [] };
}

function trackGeo<T extends THREE.BufferGeometry>(bag: DisposableBag, geo: T): T {
  bag.geometries.push(geo);
  return geo;
}

function trackMat<T extends THREE.Material>(bag: DisposableBag, mat: T): T {
  bag.materials.push(mat);
  return mat;
}

function disposeBag(bag: DisposableBag): void {
  for (let i = 0; i < bag.geometries.length; i++) bag.geometries[i].dispose();
  for (let i = 0; i < bag.materials.length; i++) bag.materials[i].dispose();
  bag.geometries.length = 0;
  bag.materials.length = 0;
}

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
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

/**
 * Keeps observatory colors grounded in realistic NASA palettes (warm gold, amber,
 * copper, deep slate-blue, steel-cyan, alabaster white) without neon purple clichés.
 */
function observatoryColor(hex: string, fallbackHex = '#e5b567'): THREE.Color {
  const c = new THREE.Color(hex || fallbackHex);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  // Shift overly magenta/purple hues (0.70..0.88) toward steel-blue or warm amber-gold
  if (hsl.h > 0.71 && hsl.h < 0.89 && hsl.s > 0.35) {
    if (hsl.h < 0.8) {
      c.setHSL(0.57, Math.min(hsl.s, 0.58), Math.max(0.58, hsl.l));
    } else {
      c.setHSL(0.09, Math.min(hsl.s, 0.65), Math.max(0.6, hsl.l));
    }
  }
  return c;
}

// ---------------------------------------------------------------------------
// Shared GLSL helpers (strict WebGL1 / GLSL ES 1.00 compatible)
// ---------------------------------------------------------------------------

const GLSL_NOISE_3D = /* glsl */ `
float hash31(vec3 p) {
  p = fract(p * vec3(443.8975, 397.2973, 491.1871));
  p += dot(p, p.yxz + 19.19);
  return fract((p.x + p.y) * p.z);
}

float vnoise3(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);

  float n000 = hash31(i + vec3(0.0, 0.0, 0.0));
  float n100 = hash31(i + vec3(1.0, 0.0, 0.0));
  float n010 = hash31(i + vec3(0.0, 1.0, 0.0));
  float n110 = hash31(i + vec3(1.0, 1.0, 0.0));
  float n001 = hash31(i + vec3(0.0, 0.0, 1.0));
  float n101 = hash31(i + vec3(1.0, 0.0, 1.0));
  float n011 = hash31(i + vec3(0.0, 1.0, 1.0));
  float n111 = hash31(i + vec3(1.0, 1.0, 1.0));

  float nx00 = mix(n000, n100, f.x);
  float nx10 = mix(n010, n110, f.x);
  float nx01 = mix(n001, n101, f.x);
  float nx11 = mix(n011, n111, f.x);
  return mix(mix(nx00, nx10, f.y), mix(nx01, nx11, f.y), f.z);
}

float fbm3(vec3 p) {
  float s = 0.0;
  float a = 0.5;
  for (int i = 0; i < 3; i++) {
    s += a * vnoise3(p);
    p = p * 2.04 + vec3(11.3, -7.7, 5.1);
    a *= 0.5;
  }
  return s * 1.1428;
}
`;

// ---------------------------------------------------------------------------
// Atmospheric Fresnel shell helper
// ---------------------------------------------------------------------------

function createAtmosphereShell(
  bag: DisposableBag,
  radius: number,
  color: THREE.Color,
  intensity: number,
  power: number,
  backSide: boolean
): THREE.Mesh {
  const geo = trackGeo(bag, new THREE.SphereGeometry(radius, 48, 32));
  const mat = trackMat(
    bag,
    new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: color.clone() },
        uIntensity: { value: intensity },
        uPower: { value: power },
      },
      vertexShader: /* glsl */ `
        varying vec3 vNormalWorld;
        varying vec3 vViewDir;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vNormalWorld = normalize(mat3(modelMatrix) * normal);
          vec3 vd = cameraPosition - wp.xyz;
          vViewDir = normalize(length(vd) > 0.0001 ? vd : vec3(0.0, 0.0, 1.0));
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        uniform float uIntensity;
        uniform float uPower;
        varying vec3 vNormalWorld;
        varying vec3 vViewDir;
        void main() {
          float ndv = ${backSide ? 'clamp(-dot(vNormalWorld, vViewDir), 0.0, 1.0)' : 'clamp(dot(vNormalWorld, vViewDir), 0.0, 1.0)'};
          float rim = ${backSide ? 'pow(max(ndv, 0.0001), uPower)' : 'pow(max(1.0 - ndv, 0.0001), uPower)'};
          float alpha = clamp(rim * uIntensity, 0.0, 1.0);
          gl_FragColor = vec4(uColor * alpha, alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: backSide ? THREE.BackSide : THREE.FrontSide,
    })
  );
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = backSide ? 1 : 3;
  return mesh;
}

function addGlowSprite(
  bag: DisposableBag,
  parent: THREE.Object3D,
  color: THREE.Color,
  scale: number,
  opacity: number,
  renderOrder = 0
): THREE.Sprite {
  const mat = trackMat(
    bag,
    new THREE.SpriteMaterial({
      map: getGlowTexture(),
      color: color.clone(),
      transparent: true,
      opacity,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(scale, scale, 1);
  sprite.renderOrder = renderOrder;
  parent.add(sprite);
  return sprite;
}

// ---------------------------------------------------------------------------
// 1. EARTH + Atmosphere + Night City Lights + Clouds + Orbiting Moon
// ---------------------------------------------------------------------------

function buildEarth(node: UniverseNode, bag: DisposableBag, maxAnisotropy: number): NodeVisual {
  const group = new THREE.Group();
  const r = node.displayRadius;
  const tex = getEarthTextures(maxAnisotropy);

  const tiltGroup = new THREE.Group();
  tiltGroup.rotation.z = (23.4 * Math.PI) / 180;
  group.add(tiltGroup);

  // Surface sphere (glossy oceans, matte continents via roughnessMap)
  const surfGeo = trackGeo(bag, new THREE.SphereGeometry(r, 64, 48));
  const surfMat = trackMat(
    bag,
    new THREE.MeshStandardMaterial({
      map: tex.diffuse,
      bumpMap: tex.bump,
      bumpScale: 0.055 * r,
      roughnessMap: tex.roughness,
      roughness: 1.0,
      metalness: 0.05,
    })
  );
  const earthMesh = new THREE.Mesh(surfGeo, surfMat);
  tiltGroup.add(earthMesh);

  // Night-side city lights masked cleanly against sun direction toward origin [0,0,0]
  const nightGeo = trackGeo(bag, new THREE.SphereGeometry(r * 1.004, 64, 48));
  const nightMat = trackMat(
    bag,
    new THREE.ShaderMaterial({
      uniforms: {
        uNightMap: { value: tex.night },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vNormalWorld;
        varying vec3 vWorldPos;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vNormalWorld = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uNightMap;
        varying vec2 vUv;
        varying vec3 vNormalWorld;
        varying vec3 vWorldPos;
        void main() {
          float d = length(vWorldPos);
          vec3 sunDir = d > 0.001 ? -vWorldPos / d : normalize(vec3(-0.7, 0.25, -0.6));
          float nightMask = smoothstep(0.18, -0.22, dot(normalize(vNormalWorld), sunDir));
          vec3 city = texture2D(uNightMap, vUv).rgb;
          vec3 col = city * nightMask * 1.25;
          float lum = max(col.r, max(col.g, col.b));
          gl_FragColor = vec4(col, lum);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  const nightMesh = new THREE.Mesh(nightGeo, nightMat);
  tiltGroup.add(nightMesh);

  // Rotating cloud deck
  const cloudGeo = trackGeo(bag, new THREE.SphereGeometry(r * 1.018, 64, 48));
  const cloudMat = trackMat(
    bag,
    new THREE.MeshStandardMaterial({
      map: tex.clouds,
      transparent: true,
      opacity: 0.68,
      roughness: 0.92,
      metalness: 0.0,
      depthWrite: false,
    })
  );
  const cloudMesh = new THREE.Mesh(cloudGeo, cloudMat);
  tiltGroup.add(cloudMesh);

  // Crisp Rayleigh blue inner limb scatter + soft outer halo
  tiltGroup.add(createAtmosphereShell(bag, r * 1.032, new THREE.Color('#6db4ff'), 0.72, 3.2, false));
  tiltGroup.add(createAtmosphereShell(bag, r * 1.115, new THREE.Color('#4a8ee0'), 0.62, 4.0, true));

  // Orbiting Moon
  const moonTex = getMoonTextures(maxAnisotropy);
  const moonOrbitGroup = new THREE.Group();
  moonOrbitGroup.rotation.x = 0.09; // ~5.1 deg lunar inclination
  group.add(moonOrbitGroup);

  const moonDist = r * 2.55;
  const moonRadius = r * 0.255;

  // Hairline lunar orbit path
  const orbitPts: THREE.Vector3[] = [];
  const segs = 96;
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    orbitPts.push(new THREE.Vector3(Math.cos(a) * moonDist, 0, Math.sin(a) * moonDist));
  }
  const orbitGeo = trackGeo(bag, new THREE.BufferGeometry().setFromPoints(orbitPts));
  const orbitMat = trackMat(
    bag,
    new THREE.LineBasicMaterial({
      color: new THREE.Color('#9ab6d8'),
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
    })
  );
  const orbitLine = new THREE.LineLoop(orbitGeo, orbitMat);
  moonOrbitGroup.add(orbitLine);

  const moonGeo = trackGeo(bag, new THREE.SphereGeometry(moonRadius, 40, 28));
  const moonMat = trackMat(
    bag,
    new THREE.MeshStandardMaterial({
      map: moonTex.diffuse,
      bumpMap: moonTex.bump,
      bumpScale: 0.04 * moonRadius,
      roughness: 0.94,
      metalness: 0.02,
    })
  );
  const moonMesh = new THREE.Mesh(moonGeo, moonMat);
  moonOrbitGroup.add(moonMesh);

  return {
    group,
    update: (elapsed: number, _dt: number, _cameraPos: THREE.Vector3) => {
      earthMesh.rotation.y = elapsed * 0.14;
      nightMesh.rotation.y = elapsed * 0.14;
      cloudMesh.rotation.y = elapsed * 0.185;
      const mAngle = 0.72 + elapsed * 0.28;
      moonMesh.position.set(Math.cos(mAngle) * moonDist, 0, Math.sin(mAngle) * moonDist);
      moonMesh.rotation.y = -mAngle + Math.PI; // Tidal lock toward Earth
    },
    dispose: () => disposeBag(bag),
  };
}

// ---------------------------------------------------------------------------
// 2. SUN & LIVING STARS (Animated GLSL granulation + multi-layer corona)
// ---------------------------------------------------------------------------

function buildStar(node: UniverseNode, bag: DisposableBag): NodeVisual {
  const group = new THREE.Group();
  const r = node.displayRadius;
  const isSun = node.archetype === 'sun';
  const isSupergiant = node.archetype === 'supergiant-red';
  const isBlue = node.archetype === 'star-blue';
  const isRed = node.archetype === 'star-red' || isSupergiant;

  const baseCol = observatoryColor(node.color, '#f3b75f');
  const hotCol = isBlue
    ? new THREE.Color('#eef7ff')
    : isRed
    ? new THREE.Color('#ffd391')
    : new THREE.Color('#fff6dd');
  const coolCol = node.secondaryColor
    ? observatoryColor(node.secondaryColor, '#b84b1e')
    : isBlue
    ? new THREE.Color('#3b73c9')
    : isRed
    ? new THREE.Color('#7a1c0c')
    : new THREE.Color('#b85218');

  const cellFreq = isSupergiant ? 3.2 : isSun ? 6.2 : 5.0;
  const boilSpeed = isSupergiant ? 0.14 : 0.22;

  const starGeo = trackGeo(bag, new THREE.SphereGeometry(r, 64, 48));
  const starMat = trackMat(
    bag,
    new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uCool: { value: coolCol },
        uBase: { value: baseCol },
        uHot: { value: hotCol },
        uFreq: { value: cellFreq },
        uSpeed: { value: boilSpeed },
      },
      vertexShader: /* glsl */ `
        varying vec3 vObjNormal;
        varying vec3 vWorldNormal;
        varying vec3 vViewDir;
        void main() {
          vObjNormal = normalize(position);
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldNormal = normalize(mat3(modelMatrix) * normal);
          vec3 vd = cameraPosition - wp.xyz;
          vViewDir = normalize(length(vd) > 0.0001 ? vd : vec3(0.0, 0.0, 1.0));
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        ${GLSL_NOISE_3D}
        uniform float uTime;
        uniform vec3 uCool;
        uniform vec3 uBase;
        uniform vec3 uHot;
        uniform float uFreq;
        uniform float uSpeed;
        varying vec3 vObjNormal;
        varying vec3 vWorldNormal;
        varying vec3 vViewDir;
        void main() {
          vec3 p = vObjNormal * uFreq;
          float t = uTime * uSpeed;
          float n1 = fbm3(p + vec3(t, -t * 0.6, t * 0.35));
          float n2 = fbm3(p * 2.1 - vec3(t * 0.8, t * 0.4, -t * 0.5) + n1 * 1.4);
          float gran = clamp(n1 * 0.55 + n2 * 0.55, 0.0, 1.0);
          float spot = smoothstep(0.24, 0.46, gran);

          float ndv = clamp(dot(normalize(vWorldNormal), normalize(vViewDir)), 0.0, 1.0);
          float limb = pow(max(ndv, 0.0001), 0.48);
          float rimFlare = pow(max(1.0 - ndv, 0.0001), 3.2);

          vec3 surf = mix(uCool, uBase, spot);
          surf = mix(surf, uHot, smoothstep(0.58, 0.92, gran) * 0.72 + limb * 0.25);
          surf *= (0.68 + limb * 0.42);
          surf += uBase * rimFlare * 0.52;
          gl_FragColor = vec4(surf, 1.0);
        }
      `,
    })
  );
  const starMesh = new THREE.Mesh(starGeo, starMat);
  group.add(starMesh);

  // Chromospheric Fresnel glow shell
  group.add(createAtmosphereShell(bag, r * (isSupergiant ? 1.18 : 1.12), baseCol, isSupergiant ? 0.85 : 0.7, 3.6, true));

  // Soft additive multi-layer corona glow sprites (zero hard edges!)
  const innerGlow = addGlowSprite(bag, group, hotCol, r * (isSupergiant ? 4.2 : 3.6), isSun ? 0.68 : 0.58, 0);
  const outerGlow = addGlowSprite(bag, group, baseCol, r * (isSupergiant ? 7.6 : 6.4), isSun ? 0.34 : 0.28, 0);
  const phase = (hashString(node.id) % 1000) * 0.00628;

  return {
    group,
    update: (elapsed: number) => {
      starMat.uniforms.uTime.value = elapsed + phase;
      starMesh.rotation.y = elapsed * (isSupergiant ? 0.035 : 0.075);
      const pulse = 1 + Math.sin(elapsed * 1.4 + phase) * 0.035;
      innerGlow.scale.set(r * (isSupergiant ? 4.2 : 3.6) * pulse, r * (isSupergiant ? 4.2 : 3.6) * pulse, 1);
      const outerPulse = 1 + Math.sin(elapsed * 0.85 + phase + 1.2) * 0.05;
      outerGlow.scale.set(r * (isSupergiant ? 7.6 : 6.4) * outerPulse, r * (isSupergiant ? 7.6 : 6.4) * outerPulse, 1);
    },
    dispose: () => disposeBag(bag),
  };
}

// ---------------------------------------------------------------------------
// 3. PLANETS & EXOPLANETS (Rocky, Dwarf, Gas Giant, Ringed Giant, Ice, Ocean, Lava)
// ---------------------------------------------------------------------------

function buildPlanet(node: UniverseNode, bag: DisposableBag, maxAnisotropy: number): NodeVisual {
  const group = new THREE.Group();
  const r = node.displayRadius;
  const tiltGroup = new THREE.Group();
  group.add(tiltGroup);

  let cloudMesh: THREE.Mesh | null = null;
  let mainMesh: THREE.Mesh;
  let spinSpeed = 0.16;

  if (node.archetype === 'ringed-giant') {
    tiltGroup.rotation.z = (26.7 * Math.PI) / 180;
    const isSaturn = node.id === 'saturn';
    const map = isSaturn
      ? getSaturnTexture(maxAnisotropy)
      : getBandedExoTexture(node.id, node.color, node.secondaryColor, maxAnisotropy);
    const geo = trackGeo(bag, new THREE.SphereGeometry(r, 56, 40));
    const mat = trackMat(bag, new THREE.MeshStandardMaterial({ map, roughness: 0.82, metalness: 0.02 }));
    mainMesh = new THREE.Mesh(geo, mat);
    mainMesh.scale.set(1, 0.91, 1); // Saturn oblateness
    tiltGroup.add(mainMesh);
    tiltGroup.add(createAtmosphereShell(bag, r * 1.045, observatoryColor(node.color, '#e0c082'), 0.25, 3.8, false));

    // Concentric translucent Saturn Ring with Cassini Division + analytic planet shadow!
    const innerR = r * 1.28;
    const outerR = r * 2.42;
    const ringGeo = trackGeo(bag, new THREE.RingGeometry(innerR, outerR, 128, 2));
    // Remap planar UVs into radial U = (radius - inner) / (outer - inner)
    const posAttr = ringGeo.attributes.position as THREE.BufferAttribute;
    const uvAttr = ringGeo.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < posAttr.count; i++) {
      const px = posAttr.getX(i);
      const py = posAttr.getY(i);
      const rad = Math.sqrt(px * px + py * py);
      uvAttr.setXY(i, (rad - innerR) / (outerR - innerR), 0.5);
    }
    uvAttr.needsUpdate = true;

    const ringMat = trackMat(
      bag,
      new THREE.ShaderMaterial({
        uniforms: {
          uRingMap: { value: getSaturnRingTexture(maxAnisotropy) },
          uPlanetRadius: { value: r },
        },
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          varying vec3 vWorldPos;
          varying vec3 vLocalPos;
          varying vec3 vPlanetCenter;
          varying vec3 vPlanetUp;
          void main() {
            vUv = uv;
            vLocalPos = position;
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vWorldPos = wp.xyz;
            vPlanetCenter = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
            vPlanetUp = normalize(mat3(modelMatrix) * vec3(0.0, 0.0, 1.0));
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform sampler2D uRingMap;
          uniform float uPlanetRadius;
          varying vec2 vUv;
          varying vec3 vWorldPos;
          varying vec3 vPlanetCenter;
          varying vec3 vPlanetUp;
          void main() {
            vec4 tex = texture2D(uRingMap, vec2(clamp(vUv.x, 0.0, 1.0), 0.5));
            if (tex.a < 0.01) discard;

            // Sun sits at world origin [0, 0, 0]
            float cLen = length(vPlanetCenter);
            vec3 sunDir = cLen > 0.001 ? -vPlanetCenter / cLen : normalize(vec3(-0.7, 0.35, -0.5));
            vec3 rel = vWorldPos - vPlanetCenter;

            // Analytic planetary shadow cylinder behind planet away from Sun
            float proj = dot(rel, sunDir);
            vec3 perp = rel - sunDir * proj;
            float upComp = dot(perp, vPlanetUp);
            vec3 oblatePerp = perp + vPlanetUp * (upComp * 0.09);
            float distAxis = length(oblatePerp);
            float shadow = proj < 0.0 ? smoothstep(uPlanetRadius * 0.96, uPlanetRadius * 1.05, distAxis) : 1.0;

            float shade = 0.2 + 0.85 * shadow;
            gl_FragColor = vec4(tex.rgb * shade, tex.a);
          }
        `,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    const ringMesh = new THREE.Mesh(ringGeo, ringMat);
    ringMesh.rotation.x = -Math.PI / 2;
    tiltGroup.add(ringMesh);
    spinSpeed = 0.24;
  } else if (node.archetype === 'gas-giant') {
    const isJupiter = node.id === 'jupiter';
    tiltGroup.rotation.z = isJupiter ? 0.055 : 0.12;
    const map = isJupiter
      ? getJupiterTexture(maxAnisotropy)
      : getBandedExoTexture(node.id, node.color, node.secondaryColor, maxAnisotropy);
    const geo = trackGeo(bag, new THREE.SphereGeometry(r, 56, 40));
    const mat = trackMat(bag, new THREE.MeshStandardMaterial({ map, roughness: 0.78, metalness: 0.02 }));
    mainMesh = new THREE.Mesh(geo, mat);
    mainMesh.scale.set(1, isJupiter ? 0.94 : 0.97, 1);
    tiltGroup.add(mainMesh);
    tiltGroup.add(createAtmosphereShell(bag, r * 1.05, observatoryColor(node.color, '#d7a978'), 0.26, 3.6, false));
    spinSpeed = isJupiter ? 0.34 : 0.2;
  } else if (node.archetype === 'ice-giant') {
    const isUranus = node.id === 'uranus';
    tiltGroup.rotation.z = isUranus ? (97.8 * Math.PI) / 180 : (28.3 * Math.PI) / 180;
    const map = isUranus
      ? getUranusTexture(maxAnisotropy)
      : node.id === 'neptune'
      ? getNeptuneTexture(maxAnisotropy)
      : getBandedExoTexture(node.id, node.color, node.secondaryColor, maxAnisotropy);
    const geo = trackGeo(bag, new THREE.SphereGeometry(r, 48, 36));
    const mat = trackMat(bag, new THREE.MeshStandardMaterial({ map, roughness: 0.72, metalness: 0.04 }));
    mainMesh = new THREE.Mesh(geo, mat);
    tiltGroup.add(mainMesh);
    tiltGroup.add(
      createAtmosphereShell(
        bag,
        r * 1.07,
        observatoryColor(node.color, isUranus ? '#89cbd6' : '#4f86d8'),
        0.42,
        3.4,
        false
      )
    );
    if (isUranus) {
      // Ultra-subtle faint icy ring around Uranus
      const uRingGeo = trackGeo(bag, new THREE.RingGeometry(r * 1.52, r * 1.78, 96));
      const uRingMat = trackMat(
        bag,
        new THREE.MeshBasicMaterial({
          color: new THREE.Color('#b6dce2'),
          transparent: true,
          opacity: 0.14,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      const uRing = new THREE.Mesh(uRingGeo, uRingMat);
      uRing.rotation.x = -Math.PI / 2;
      tiltGroup.add(uRing);
    }
    spinSpeed = 0.22;
  } else if (node.archetype === 'ocean-exo') {
    const tex = getOceanExoTextures(node.id, node.color, maxAnisotropy);
    const geo = trackGeo(bag, new THREE.SphereGeometry(r, 48, 36));
    const mat = trackMat(
      bag,
      new THREE.MeshStandardMaterial({
        map: tex.diffuse,
        bumpMap: tex.bump,
        bumpScale: 0.04 * r,
        roughness: 0.42,
        metalness: 0.12,
      })
    );
    mainMesh = new THREE.Mesh(geo, mat);
    tiltGroup.add(mainMesh);

    const clGeo = trackGeo(bag, new THREE.SphereGeometry(r * 1.022, 48, 32));
    const clMat = trackMat(
      bag,
      new THREE.MeshStandardMaterial({
        map: tex.clouds,
        transparent: true,
        opacity: 0.82,
        roughness: 0.92,
        depthWrite: false,
      })
    );
    cloudMesh = new THREE.Mesh(clGeo, clMat);
    tiltGroup.add(cloudMesh);
    tiltGroup.add(createAtmosphereShell(bag, r * 1.08, observatoryColor(node.color, '#5aa4d4'), 0.56, 3.3, true));
    spinSpeed = 0.17;
  } else if (node.archetype === 'lava-exo') {
    const tex = getLavaExoTextures(node.id, node.color, maxAnisotropy);
    const geo = trackGeo(bag, new THREE.SphereGeometry(r, 48, 36));
    const mat = trackMat(
      bag,
      new THREE.MeshStandardMaterial({
        map: tex.diffuse,
        bumpMap: tex.bump,
        bumpScale: 0.055 * r,
        emissiveMap: tex.emissive,
        emissive: new THREE.Color('#ff8e38'),
        emissiveIntensity: 1.45,
        roughness: 0.85,
        metalness: 0.06,
      })
    );
    mainMesh = new THREE.Mesh(geo, mat);
    tiltGroup.add(mainMesh);
    tiltGroup.add(createAtmosphereShell(bag, r * 1.09, new THREE.Color('#ff8636'), 0.5, 3.2, true));
    addGlowSprite(bag, group, new THREE.Color('#ff9242'), r * 3.2, 0.22, 0);
    spinSpeed = 0.14;
  } else {
    // rocky or dwarf
    const geo = trackGeo(bag, new THREE.SphereGeometry(r, 48, 36));
    let mat: THREE.MeshStandardMaterial;
    if (node.id === 'mars') {
      const pair = getMarsTextures(maxAnisotropy);
      mat = new THREE.MeshStandardMaterial({
        map: pair.diffuse,
        bumpMap: pair.bump,
        bumpScale: 0.05 * r,
        roughness: 0.92,
        metalness: 0.02,
      });
      tiltGroup.rotation.z = (25.2 * Math.PI) / 180;
      tiltGroup.add(createAtmosphereShell(bag, r * 1.055, new THREE.Color('#cf7b52'), 0.26, 3.6, false));
    } else if (node.id === 'mercury') {
      const pair = getMercuryTextures(maxAnisotropy);
      mat = new THREE.MeshStandardMaterial({
        map: pair.diffuse,
        bumpMap: pair.bump,
        bumpScale: 0.06 * r,
        roughness: 0.95,
        metalness: 0.04,
      });
      spinSpeed = 0.08;
    } else if (node.id === 'venus') {
      mat = new THREE.MeshStandardMaterial({
        map: getVenusTexture(maxAnisotropy),
        roughness: 0.84,
        metalness: 0.02,
      });
      tiltGroup.add(createAtmosphereShell(bag, r * 1.075, new THREE.Color('#e0b974'), 0.44, 3.1, false));
      spinSpeed = -0.05; // Retrograde!
    } else if (node.id === 'pluto') {
      const pair = getPlutoTexture(maxAnisotropy);
      mat = new THREE.MeshStandardMaterial({
        map: pair.diffuse,
        bumpMap: pair.bump,
        bumpScale: 0.045 * r,
        roughness: 0.82,
        metalness: 0.04,
      });
    } else {
      const pair = getCeresTextures(maxAnisotropy);
      mat = new THREE.MeshStandardMaterial({
        map: pair.diffuse,
        bumpMap: pair.bump,
        bumpScale: 0.05 * r,
        color: node.id === 'ceres' ? new THREE.Color('#ffffff') : observatoryColor(node.color, '#9c958d'),
        roughness: 0.94,
        metalness: 0.04,
      });
    }
    trackMat(bag, mat);
    mainMesh = new THREE.Mesh(geo, mat);
    tiltGroup.add(mainMesh);
  }

  return {
    group,
    update: (elapsed: number) => {
      mainMesh.rotation.y = elapsed * spinSpeed;
      if (cloudMesh) cloudMesh.rotation.y = elapsed * (spinSpeed * 1.32);
    },
    dispose: () => disposeBag(bag),
  };
}

// ---------------------------------------------------------------------------
// 4. WHITE DWARF (Compact blazing core + WD 1856 orbiting planet/debris ring!)
// ---------------------------------------------------------------------------

function buildWhiteDwarf(node: UniverseNode, bag: DisposableBag): NodeVisual {
  const group = new THREE.Group();
  const r = node.displayRadius;
  // Preserve authentic greenish hue for WD J1330+6435!
  const tint = node.id === 'wd-j1330' ? new THREE.Color('#8ff0c8') : observatoryColor(node.color, '#dceeff');

  const coreGeo = trackGeo(bag, new THREE.SphereGeometry(r * 0.72, 40, 32));
  const coreMat = trackMat(
    bag,
    new THREE.ShaderMaterial({
      uniforms: { uColor: { value: tint } },
      vertexShader: /* glsl */ `
        varying vec3 vN;
        varying vec3 vV;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vN = normalize(mat3(modelMatrix) * normal);
          vec3 vd = cameraPosition - wp.xyz;
          vV = normalize(length(vd) > 0.0001 ? vd : vec3(0.0, 0.0, 1.0));
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        varying vec3 vN;
        varying vec3 vV;
        void main() {
          float ndv = clamp(dot(normalize(vN), normalize(vV)), 0.0, 1.0);
          vec3 col = mix(uColor, vec3(1.0, 1.0, 1.0), pow(max(ndv, 0.0001), 0.7));
          gl_FragColor = vec4(col * 1.3, 1.0);
        }
      `,
    })
  );
  group.add(new THREE.Mesh(coreGeo, coreMat));
  addGlowSprite(bag, group, new THREE.Color('#ffffff'), r * 3.8, 0.78, 0);
  const halo = addGlowSprite(bag, group, tint, r * 6.8, 0.42, 0);

  let dustRing: THREE.Mesh | null = null;
  let companionPlanet: THREE.Mesh | null = null;
  if (node.id === 'wd-1856-b') {
    const rGeo = trackGeo(bag, new THREE.RingGeometry(r * 1.65, r * 2.8, 96));
    const rMat = trackMat(
      bag,
      new THREE.MeshBasicMaterial({
        color: new THREE.Color('#d2c29d'),
        transparent: true,
        opacity: 0.25,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    dustRing = new THREE.Mesh(rGeo, rMat);
    dustRing.rotation.x = Math.PI / 2 - 0.25;
    group.add(dustRing);

    const pGeo = trackGeo(bag, new THREE.SphereGeometry(r * 0.42, 24, 18));
    const pMat = trackMat(
      bag,
      new THREE.MeshStandardMaterial({
        color: new THREE.Color('#c8a272'),
        roughness: 0.76,
      })
    );
    companionPlanet = new THREE.Mesh(pGeo, pMat);
    group.add(companionPlanet);
  }

  return {
    group,
    update: (elapsed: number) => {
      const p = 1 + Math.sin(elapsed * 2.2) * 0.04;
      halo.scale.set(r * 6.8 * p, r * 6.8 * p, 1);
      if (dustRing) dustRing.rotation.z = elapsed * 0.14;
      if (companionPlanet) {
        const a = elapsed * 0.9;
        companionPlanet.position.set(Math.cos(a) * r * 2.35, Math.sin(a) * r * 0.55, Math.sin(a) * r * 2.35);
      }
    },
    dispose: () => disposeBag(bag),
  };
}

// ---------------------------------------------------------------------------
// 5. PULSAR & MAGNETAR (Magnetic dipole field lines + sweeping relativistic beams!)
// ---------------------------------------------------------------------------

function buildPulsar(node: UniverseNode, bag: DisposableBag): NodeVisual {
  const group = new THREE.Group();
  const r = node.displayRadius;
  const isMagnetar = node.archetype === 'magnetar';
  const beamColor = observatoryColor(node.color, isMagnetar ? '#d9a45b' : '#8ec8f5');
  const secColor = node.secondaryColor ? observatoryColor(node.secondaryColor, '#9fd8f8') : new THREE.Color('#eaf4ff');

  // Spin axis slightly inclined relative to vertical
  const spinGroup = new THREE.Group();
  spinGroup.rotation.z = 0.22;
  group.add(spinGroup);

  // Magnetic dipole tilted relative to spin axis so beams sweep dramatically!
  const magGroup = new THREE.Group();
  magGroup.rotation.z = isMagnetar ? 0.58 : 0.48;
  spinGroup.add(magGroup);

  // Blazing compact neutron star plasma core with magnetic polar hotspots
  const coreGeo = trackGeo(bag, new THREE.SphereGeometry(r * 0.36, 40, 32));
  const coreMat = trackMat(
    bag,
    new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uColor: { value: beamColor },
        uHot: { value: new THREE.Color('#eef8ff') },
      },
      vertexShader: /* glsl */ `
        varying vec3 vObjN;
        varying vec3 vWorldN;
        varying vec3 vViewDir;
        void main() {
          vObjN = normalize(position);
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldN = normalize(mat3(modelMatrix) * normal);
          vec3 vd = cameraPosition - wp.xyz;
          vViewDir = normalize(length(vd) > 0.0001 ? vd : vec3(0.0, 0.0, 1.0));
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        ${GLSL_NOISE_3D}
        uniform float uTime;
        uniform vec3 uColor;
        uniform vec3 uHot;
        varying vec3 vObjN;
        varying vec3 vWorldN;
        varying vec3 vViewDir;
        void main() {
          float ndv = clamp(dot(normalize(vWorldN), normalize(vViewDir)), 0.0, 1.0);
          float n = fbm3(vObjN * 4.5 + vec3(uTime * 1.1, -uTime * 0.7, uTime * 0.4));
          // Glowing magnetic polar hotspots right under the twin beams!
          float poles = pow(max(abs(vObjN.y), 0.0001), 3.4);
          float rim = pow(max(1.0 - ndv, 0.0001), 2.1);
          float center = pow(max(ndv, 0.0001), 0.55);
          vec3 col = mix(uColor, uHot, clamp(center * 0.72 + poles * 0.85 + n * 0.25, 0.0, 1.0));
          col += uColor * rim * 0.9;
          col *= (1.15 + poles * 0.95);
          gl_FragColor = vec4(col / (1.0 + col * 0.22), 1.0);
        }
      `,
    })
  );
  magGroup.add(new THREE.Mesh(coreGeo, coreMat));

  // Crisp radiant star pinpoint + layered soft additive halo
  const flareMat = trackMat(
    bag,
    new THREE.SpriteMaterial({
      map: getCrispStarTexture(),
      color: new THREE.Color('#e6f6ff'),
      transparent: true,
      opacity: 0.96,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  const coreFlare = new THREE.Sprite(flareMat);
  coreFlare.scale.set(r * 1.85, r * 1.85, 1);
  coreFlare.renderOrder = 3;
  magGroup.add(coreFlare);

  const coreHalo = addGlowSprite(bag, magGroup, beamColor, r * 3.1, 0.78, 1);
  if (isMagnetar) {
    addGlowSprite(bag, magGroup, secColor, r * 4.6, 0.3, 0);
  }

  // 8 symmetric 3D magnetic dipole field lines (r = R_max * sin^2(theta))
  const numLoops = isMagnetar ? 10 : 8;
  const lineMat = trackMat(
    bag,
    new THREE.LineBasicMaterial({
      color: isMagnetar ? beamColor.clone().lerp(new THREE.Color('#e5b567'), 0.45) : beamColor.clone(),
      transparent: true,
      opacity: isMagnetar ? 0.56 : 0.44,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const segs = 48;
  const loopMaxR = r * (isMagnetar ? 2.15 : 1.78);
  for (let l = 0; l < numLoops; l++) {
    const phi = (l / numLoops) * Math.PI * 2;
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= segs; i++) {
      const theta = 0.14 + (i / segs) * (Math.PI - 0.28);
      const st = Math.sin(theta);
      const ct = Math.cos(theta);
      const rad = loopMaxR * st * st;
      pts.push(new THREE.Vector3(rad * st * Math.cos(phi), rad * ct, rad * st * Math.sin(phi)));
    }
    const lGeo = trackGeo(bag, new THREE.BufferGeometry().setFromPoints(pts));
    magGroup.add(new THREE.Line(lGeo, lineMat));
  }

  // Twin sweeping relativistic radiation cones pointing along +Y and -Y of magnetic axis
  const beamLen = r * (isMagnetar ? 4.4 : 4.8);
  const beamRad = r * (isMagnetar ? 0.65 : 0.52);
  const coneGeo = trackGeo(bag, new THREE.CylinderGeometry(beamRad, r * 0.1, beamLen, 28, 1, true));
  coneGeo.translate(0, beamLen * 0.5 + r * 0.12, 0);

  const beamMat = trackMat(
    bag,
    new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uColor: { value: beamColor },
        uCore: { value: secColor },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vNormalWorld;
        varying vec3 vViewDir;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vNormalWorld = normalize(mat3(modelMatrix) * normal);
          vec3 vd = cameraPosition - wp.xyz;
          vViewDir = normalize(length(vd) > 0.0001 ? vd : vec3(0.0, 0.0, 1.0));
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uColor;
        uniform vec3 uCore;
        varying vec2 vUv;
        varying vec3 vNormalWorld;
        varying vec3 vViewDir;
        void main() {
          float t = vUv.y;
          float axial = smoothstep(0.0, 0.08, t) * pow(max(1.0 - t, 0.0001), 1.75);
          float edge = pow(max(abs(dot(normalize(vNormalWorld), normalize(vViewDir))), 0.0001), 1.25);
          float shimmer = 0.82 + 0.18 * sin(t * 24.0 - uTime * 8.5);
          float alpha = axial * edge * shimmer * 0.86;
          vec3 col = mix(uColor, uCore, clamp(edge * 0.55 + (1.0 - t) * 0.45, 0.0, 1.0));
          gl_FragColor = vec4(col * alpha, alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    })
  );

  const northJet = new THREE.Mesh(coneGeo, beamMat);
  const southJet = new THREE.Mesh(coneGeo, beamMat);
  southJet.rotation.x = Math.PI;
  magGroup.add(northJet);
  magGroup.add(southJet);

  const spinRate = isMagnetar ? 1.55 : node.id === 'psr-j1748' ? 5.2 : 3.1;

  return {
    group,
    update: (elapsed: number) => {
      magGroup.rotation.y = elapsed * spinRate;
      coreMat.uniforms.uTime.value = elapsed;
      beamMat.uniforms.uTime.value = elapsed;
      const pulse = 1 + Math.sin(elapsed * (isMagnetar ? 4.5 : 8.0)) * 0.12;
      coreHalo.scale.set(r * 3.1 * pulse, r * 3.1 * pulse, 1);
      coreFlare.scale.set(r * 1.85 * (0.95 + pulse * 0.08), r * 1.85 * (0.95 + pulse * 0.08), 1);
    },
    dispose: () => disposeBag(bag),
  };
}

// ---------------------------------------------------------------------------
// 6. SUPERNOVA & NEBULA (Volumetric multi-layer additive cloud + filaments)
// ---------------------------------------------------------------------------

function buildNebula(node: UniverseNode, bag: DisposableBag): NodeVisual {
  const group = new THREE.Group();
  const r = node.displayRadius;
  const rng = mulberry32(hashString(node.id));
  const isRing = node.id === 'ring-nebula' || node.id === 'helix-nebula';
  const isPillars = node.id === 'pillars-of-creation';
  const isSupernova = node.archetype === 'supernova';
  const isCrab = node.id === 'crab-nebula';

  // Rich NASA/JWST observatory palette (copper-gold, fiery amber, slate-teal, steel-blue — zero neon purple)
  const cPrimary = isPillars
    ? new THREE.Color('#d8964c')
    : isCrab
    ? new THREE.Color('#e87238')
    : observatoryColor(node.color, '#e08e48');
  const cSecondary = isPillars
    ? new THREE.Color('#4ca2bd')
    : isCrab
    ? new THREE.Color('#5cb4d9')
    : observatoryColor(node.secondaryColor ?? '#5ba4c9', '#5ba4c9');
  const cGold = new THREE.Color('#ffd38c');
  const cHot = new THREE.Color('#ffeed0');

  // Rich multi-scale volumetric puff cloud (zero solid/circular rim sphere!)
  const mobile = isMobileDevice();
  const count = mobile
    ? isRing ? 135 : isPillars ? 160 : isCrab ? 155 : 135
    : isRing ? 260 : isPillars ? 320 : isCrab ? 300 : 260;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const alphas = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    let x = 0;
    let y = 0;
    let z = 0;
    let mixT = rng();
    let isKnot = false;

    if (isRing) {
      // Toroidal planetary nebula ring with bright teal interior & copper-amber outer rim
      const ang = rng() * Math.PI * 2;
      const radialJit = (rng() + rng() - 1) * 0.24;
      const ringR = r * (0.66 + radialJit);
      const thick = (rng() - 0.5) * r * 0.34;
      x = Math.cos(ang) * ringR;
      z = Math.sin(ang) * ringR;
      y = thick;
      mixT = Math.max(0, Math.min(1, (radialJit + 0.24) / 0.48));
      isKnot = rng() > 0.72;
    } else if (isPillars) {
      // Three iconic sculpted dust pillars lit with blazing amber-gold crests against slate-teal gas
      const pillarIdx = i % 3;
      const px = pillarIdx === 0 ? -r * 0.5 : pillarIdx === 1 ? 0.02 * r : r * 0.5;
      const pz = pillarIdx === 0 ? r * 0.14 : pillarIdx === 1 ? -r * 0.12 : r * 0.1;
      const hFrac = Math.pow(rng(), 0.72);
      const maxH = pillarIdx === 0 ? r * 1.56 : pillarIdx === 1 ? r * 1.22 : r * 0.88;
      const spread = r * (0.1 + (1 - hFrac) * 0.24);
      const ang = rng() * Math.PI * 2;
      // Subtle wavy column spine
      const sway = Math.sin(hFrac * 5.2 + pillarIdx * 1.8) * r * 0.06;
      x = px + sway + Math.cos(ang) * rng() * spread;
      y = hFrac * maxH - r * 0.72;
      z = pz + Math.sin(ang) * rng() * spread;
      mixT = hFrac > 0.68 ? 0.08 : 0.42 + rng() * 0.52;
      isKnot = hFrac > 0.78 && rng() > 0.35;
    } else if (isCrab) {
      // Irregular filamentary oval pulsar-wind nebula (cyan core + fiery copper tendrils)
      const theta = rng() * Math.PI * 2;
      const u = rng() * 2 - 1;
      const s = Math.sqrt(Math.max(0, 1 - u * u));
      const lobe = 1 + 0.22 * Math.sin(theta * 3.0 + u * 4.0);
      const isCore = i < count * 0.38;
      const rad = r * (isCore ? 0.1 + Math.pow(rng(), 0.65) * 0.54 : 0.46 + Math.pow(rng(), 0.52) * 0.64) * lobe;
      x = Math.cos(theta) * s * rad * 1.22;
      y = u * rad * 0.86;
      z = Math.sin(theta) * s * rad * 0.94;
      mixT = isCore ? 0.82 + rng() * 0.18 : rng() * 0.36;
      isKnot = !isCore && rng() > 0.62;
    } else if (isSupernova) {
      // Asymmetric turbulent expanding shockwave wisps (no hard spherical rim!)
      const theta = rng() * Math.PI * 2;
      const u = rng() * 2 - 1;
      const s = Math.sqrt(Math.max(0, 1 - u * u));
      const clump = 0.78 + 0.42 * Math.sin(theta * 4.0 - u * 3.0) * Math.cos(theta * 2.0 + u * 2.0);
      const rad = r * (0.36 + Math.pow(rng(), 0.58) * 0.78) * clump;
      x = Math.cos(theta) * s * rad;
      y = u * rad * 0.9;
      z = Math.sin(theta) * s * rad;
      mixT = rng();
      isKnot = rng() > 0.66;
    } else {
      // Multi-lobe turbulent emission nebula
      const theta = rng() * Math.PI * 2;
      const u = rng() * 2 - 1;
      const s = Math.sqrt(Math.max(0, 1 - u * u));
      const lobe = 0.82 + 0.34 * Math.sin(theta * 2.0 + u * 2.5);
      const rad = r * (0.14 + Math.pow(rng(), 0.54) * 0.98) * lobe;
      x = Math.cos(theta) * s * rad * 1.18;
      y = u * rad * 0.82;
      z = Math.sin(theta) * s * rad;
      isKnot = rng() > 0.7;
    }

    positions[i * 3] = x;
    positions[i * 3 + 1] = y;
    positions[i * 3 + 2] = z;

    const col = cPrimary.clone().lerp(cSecondary, Math.min(1, Math.max(0, mixT)));
    if (isKnot) {
      col.lerp(cGold, 0.52);
    } else if (rng() > 0.84) {
      col.lerp(cHot, 0.38);
    }
    colors[i * 3] = col.r;
    colors[i * 3 + 1] = col.g;
    colors[i * 3 + 2] = col.b;

    sizes[i] = isKnot ? r * (0.28 + rng() * 0.42) : r * (0.52 + rng() * 0.86);
    const alphaBoost = mobile ? 1.38 : 1.05;
    alphas[i] = Math.min(0.75, (isKnot ? 0.36 + rng() * 0.24 : 0.22 + rng() * 0.2) * alphaBoost);
  }

  const pGeo = trackGeo(bag, new THREE.BufferGeometry());
  pGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  pGeo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
  pGeo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  pGeo.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1));

  const pMat = trackMat(
    bag,
    new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: getNebulaPuffTexture() },
        uTime: { value: 0 },
        uMaxSize: { value: mobile ? 36.0 : 96.0 },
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
          vAlpha = aAlpha;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          float dist = max(-mv.z, 1.0);
          float pulse = 1.0 + 0.045 * sin(uTime * 0.55 + position.x * 0.14 + position.y * 0.11);
          gl_PointSize = clamp((aSize * pulse * 580.0) / dist, 2.5, uMaxSize);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap;
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          vec4 tex = texture2D(uMap, gl_PointCoord);
          float a = tex.a * vAlpha;
          if (a < 0.004) discard;
          vec3 col = vColor * tex.rgb * a * 1.38;
          gl_FragColor = vec4(col / (1.0 + col * 0.36), a);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  const cloudPoints = new THREE.Points(pGeo, pMat);
  if (isRing) cloudPoints.rotation.x = 0.62;
  group.add(cloudPoints);

  // Sculpted 3D filamentary tendrils for Crab Nebula & Supernova remnants (zero circular sphere!)
  if (isCrab || isSupernova) {
    const filamentCount = isCrab ? 16 : 12;
    const filGroup = new THREE.Group();
    for (let f = 0; f < filamentCount; f++) {
      const fPts: THREE.Vector3[] = [];
      let th = rng() * Math.PI * 2;
      let ph = Math.acos(2 * rng() - 1);
      const baseRad = r * (0.42 + rng() * 0.52);
      const segs = 26;
      const dTh = (rng() - 0.5) * 0.18;
      const dPh = (rng() - 0.5) * 0.12;
      for (let s = 0; s <= segs; s++) {
        const t = s / segs;
        th += dTh + Math.sin(t * 7.5 + f) * 0.07;
        ph += dPh + Math.cos(t * 6.0 + f * 1.7) * 0.05;
        const rad = baseRad * (0.72 + Math.sin(t * Math.PI) * 0.42);
        fPts.push(new THREE.Vector3(
          rad * Math.sin(ph) * Math.cos(th) * (isCrab ? 1.18 : 1.0),
          rad * Math.cos(ph) * 0.86,
          rad * Math.sin(ph) * Math.sin(th)
        ));
      }
      const fGeo = trackGeo(bag, new THREE.BufferGeometry().setFromPoints(fPts));
      const filColor = f % 3 === 0 ? cSecondary : cPrimary.clone().lerp(cGold, 0.25);
      const fMat = trackMat(
        bag,
        new THREE.LineBasicMaterial({
          color: filColor,
          transparent: true,
          opacity: isCrab ? 0.52 : 0.42,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      filGroup.add(new THREE.Line(fGeo, fMat));
    }
    cloudPoints.add(filGroup);
  }

  // Embedded young stars glistening along the crests of Pillars of Creation
  if (isPillars) {
    const sCount = 26;
    const sPos = new Float32Array(sCount * 3);
    for (let i = 0; i < sCount; i++) {
      const pIdx = i % 3;
      const px = pIdx === 0 ? -r * 0.5 : pIdx === 1 ? 0.02 * r : r * 0.5;
      const maxH = pIdx === 0 ? r * 1.56 : pIdx === 1 ? r * 1.22 : r * 0.88;
      sPos[i * 3] = px + (rng() - 0.5) * r * 0.55;
      sPos[i * 3 + 1] = maxH * (0.62 + rng() * 0.45) - r * 0.66;
      sPos[i * 3 + 2] = (rng() - 0.5) * r * 0.5;
    }
    const stGeo = trackGeo(bag, new THREE.BufferGeometry());
    stGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
    const stMat = trackMat(
      bag,
      new THREE.PointsMaterial({
        map: getCrispStarTexture(),
        color: new THREE.Color('#fff2d6'),
        size: r * 0.16,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    cloudPoints.add(new THREE.Points(stGeo, stMat));
  }

  // SN 1987A iconic equatorial necklace shockwave ring
  if (node.id === 'sn-1987a') {
    const ringPts: THREE.Vector3[] = [];
    for (let i = 0; i < 64; i++) {
      const a = (i / 64) * Math.PI * 2;
      ringPts.push(new THREE.Vector3(Math.cos(a) * r * 1.12, 0, Math.sin(a) * r * 1.12));
    }
    const rGeo = trackGeo(bag, new THREE.BufferGeometry().setFromPoints(ringPts));
    const rMat = trackMat(
      bag,
      new THREE.LineBasicMaterial({
        color: new THREE.Color('#f0c27e'),
        transparent: true,
        opacity: 0.64,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    const necklace = new THREE.LineLoop(rGeo, rMat);
    necklace.rotation.x = 0.48;
    group.add(necklace);
  }

  // Central ionizing white dwarf / pulsar wind core
  if (isRing || isCrab) {
    addGlowSprite(bag, group, isCrab ? new THREE.Color('#bfe8ff') : new THREE.Color('#eef7ff'), r * (isCrab ? 0.95 : 0.68), 0.95, 2);
  } else {
    addGlowSprite(bag, group, cPrimary.clone().lerp(cGold, 0.45), r * 2.0, 0.18, 0);
  }

  return {
    group,
    update: (elapsed: number) => {
      cloudPoints.rotation.y = elapsed * (isPillars ? 0.015 : 0.03);
      pMat.uniforms.uTime.value = elapsed;
    },
    dispose: () => disposeBag(bag),
  };
}

// ---------------------------------------------------------------------------
// 7. INTERSTELLAR-GRADE BLACK HOLE (Zero raymarch clipping, silky 60fps!)
// ---------------------------------------------------------------------------

interface BhParts {
  group: THREE.Group;
  diskMat: THREE.ShaderMaterial;
  archGroup: THREE.Group;
  archMat: THREE.ShaderMaterial;
  diskTiltGroup: THREE.Group;
  jetMat: THREE.ShaderMaterial | null;
}

function buildSingleBlackHole(
  bag: DisposableBag,
  r: number,
  primaryHex: string,
  secondaryHex: string | undefined,
  hasJets: boolean,
  isQuasar: boolean
): BhParts {
  const group = new THREE.Group();
  const warmAmber = observatoryColor(primaryHex, '#e09a44');
  const brightCream = secondaryHex
    ? observatoryColor(secondaryHex, '#ffdca0').lerp(new THREE.Color('#ffebc2'), 0.35)
    : new THREE.Color('#ffebc0');
  const deepEmber = new THREE.Color('#802b0d');

  // Restrained warm ambient halo so black holes stay dramatic against deep obsidian sky
  addGlowSprite(bag, group, warmAmber, r * (isQuasar ? 6.6 : 5.2), isQuasar ? 0.14 : 0.11, 0);

  // Tilted accretion plane
  const diskTiltGroup = new THREE.Group();
  diskTiltGroup.rotation.z = 0.24; // ~14 deg dramatic inclination
  diskTiltGroup.rotation.x = 0.08;
  group.add(diskTiltGroup);

  // 1. Pitch-black Event Horizon sphere (opaque, depthWrite=true occludes back of disk & arch!)
  const horizonGeo = trackGeo(bag, new THREE.SphereGeometry(r, 48, 48));
  const horizonMat = trackMat(bag, new THREE.MeshBasicMaterial({ color: 0x000000 }));
  const horizonMesh = new THREE.Mesh(horizonGeo, horizonMat);
  horizonMesh.renderOrder = 2;
  group.add(horizonMesh);

  // 2. Razor-thin Golden Fresnel Photon Ring hugging the Event Horizon
  const photonGeo = trackGeo(bag, new THREE.SphereGeometry(r * 1.038, 48, 48));
  const photonMat = trackMat(
    bag,
    new THREE.ShaderMaterial({
      uniforms: {
        uInner: { value: brightCream },
        uOuter: { value: warmAmber },
      },
      vertexShader: /* glsl */ `
        varying vec3 vN;
        varying vec3 vV;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vN = normalize(mat3(modelMatrix) * normal);
          vec3 vd = cameraPosition - wp.xyz;
          vV = normalize(length(vd) > 0.0001 ? vd : vec3(0.0, 0.0, 1.0));
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uInner;
        uniform vec3 uOuter;
        varying vec3 vN;
        varying vec3 vV;
        void main() {
          float ndv = clamp(abs(dot(normalize(vN), normalize(vV))), 0.0, 1.0);
          float thinRing = pow(max(1.0 - ndv, 0.0001), 9.2);
          float glow = pow(max(1.0 - ndv, 0.0001), 3.8) * 0.16;
          vec3 col = mix(uOuter, uInner, thinRing) * (thinRing * 1.38 + glow);
          col = col / (1.0 + col * 0.35);
          float a = clamp(thinRing * 1.1 + glow, 0.0, 1.0);
          gl_FragColor = vec4(col, a);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  const photonMesh = new THREE.Mesh(photonGeo, photonMat);
  photonMesh.renderOrder = 4;
  group.add(photonMesh);

  // 3. Swirling Keplerian Accretion Disk (seamless polar FBM + Doppler beaming + rich shoulder!)
  const innerDiskR = r * 1.2;
  const outerDiskR = r * (isQuasar ? 4.95 : 4.2);
  const diskGeo = trackGeo(bag, new THREE.RingGeometry(innerDiskR, outerDiskR, 128, 24));
  const diskMat = trackMat(
    bag,
    new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uInnerR: { value: innerDiskR },
        uOuterR: { value: outerDiskR },
        uHot: { value: brightCream },
        uMid: { value: warmAmber },
        uCool: { value: deepEmber },
        uBrightness: { value: isQuasar ? 1.02 : 0.96 },
      },
      vertexShader: /* glsl */ `
        varying vec3 vLocalPos;
        varying vec3 vWorldPos;
        varying vec3 vDiskNormalWorld;
        varying vec3 vCenterWorld;
        void main() {
          vLocalPos = position;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vCenterWorld = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
          vDiskNormalWorld = normalize(mat3(modelMatrix) * vec3(0.0, 0.0, 1.0));
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        ${GLSL_NOISE_3D}
        uniform float uTime;
        uniform float uInnerR;
        uniform float uOuterR;
        uniform vec3 uHot;
        uniform vec3 uMid;
        uniform vec3 uCool;
        uniform float uBrightness;
        varying vec3 vLocalPos;
        varying vec3 vWorldPos;
        varying vec3 vDiskNormalWorld;
        varying vec3 vCenterWorld;
        void main() {
          float rad = length(vLocalPos.xy);
          float t = clamp((rad - uInnerR) / max(uOuterR - uInnerR, 0.001), 0.0, 1.0);
          float ang = atan(vLocalPos.y, vLocalPos.x);

          // Differential Keplerian twist sampled via periodic cos/sin -> ZERO UV SEAM!
          float kepler = 0.85 / pow(max(0.28 + t * 1.1, 0.01), 0.85);
          float twistA = ang + uTime * 0.65 * kepler - t * 7.2;
          float twistB = ang * 2.0 + uTime * 1.05 * kepler - t * 12.5;

          vec3 p1 = vec3(cos(twistA) * (1.8 + t * 2.6), sin(twistA) * (1.8 + t * 2.6), t * 5.8);
          vec3 p2 = vec3(cos(twistB) * 3.4, sin(twistB) * 3.4, t * 11.2 + 4.1);
          float bands = fbm3(p1);
          float streaks = fbm3(p2);
          float filament = smoothstep(0.22, 0.84, bands * 0.62 + streaks * 0.48);
          float rings = 0.6 + 0.4 * sin(t * 36.0 + bands * 5.2);

          // Relativistic Doppler beaming (approaching side brighter & warmer-cream!)
          vec3 radialWorld = vWorldPos - vCenterWorld;
          float rLen = length(radialWorld);
          radialWorld = rLen > 0.001 ? radialWorld / rLen : vec3(1.0, 0.0, 0.0);
          vec3 tangentWorld = normalize(cross(vDiskNormalWorld, radialWorld));
          vec3 viewDir = cameraPosition - vWorldPos;
          float vdLen = length(viewDir);
          viewDir = vdLen > 0.001 ? viewDir / vdLen : vec3(0.0, 0.0, 1.0);
          float doppler = dot(tangentWorld, viewDir);
          float beam = 0.62 + 0.54 * smoothstep(-0.85, 0.85, doppler);

          // Soft ISCO inner fade and wispy outer fade
          float innerFade = smoothstep(0.0, 0.1, t);
          float outerFade = pow(max(1.0 - t, 0.0001), 1.85);
          float density = innerFade * outerFade * (0.24 + filament * 0.92) * rings;

          vec3 blackbody = mix(uHot, uMid, smoothstep(0.03, 0.42, t));
          blackbody = mix(blackbody, uCool, smoothstep(0.38, 0.9, t));
          // Subtle warm-white boost on approaching limb, ember shift on receding limb
          blackbody = mix(blackbody * vec3(1.0, 0.68, 0.48), mix(blackbody, vec3(1.0, 0.95, 0.84), 0.28), smoothstep(-0.75, 0.75, doppler));

          vec3 col = blackbody * density * beam * uBrightness;
          col = col / (1.0 + col * 0.44);
          gl_FragColor = vec4(col, clamp(density, 0.0, 1.0));
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    })
  );
  const diskMesh = new THREE.Mesh(diskGeo, diskMat);
  diskMesh.rotation.x = -Math.PI / 2;
  diskMesh.renderOrder = 3;
  diskTiltGroup.add(diskMesh);

  // 4. Vertical Billboarded Gravitational-Lensing Arch Halo (crisp striated golden bent-light arcs!)
  // Always faces camera aligned to the disk normal projection -> breathtaking from EVERY angle!
  const archGroup = new THREE.Group();
  group.add(archGroup);
  const archSize = r * (isQuasar ? 5.6 : 5.0);
  const archGeo = trackGeo(bag, new THREE.PlaneGeometry(archSize, archSize));
  const archMat = trackMat(
    bag,
    new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uHot: { value: brightCream },
        uMid: { value: warmAmber },
        uCool: { value: deepEmber },
        uEdgeOn: { value: 0.85 },
        uScale: { value: (archSize * 0.5) / r },
        uBrightness: { value: isQuasar ? 0.86 : 0.82 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        ${GLSL_NOISE_3D}
        uniform float uTime;
        uniform vec3 uHot;
        uniform vec3 uMid;
        uniform vec3 uCool;
        uniform float uEdgeOn;
        uniform float uScale;
        uniform float uBrightness;
        varying vec2 vUv;
        void main() {
          // Plane spans [-archSize/2, +archSize/2] => normalize radius relative to horizon r
          vec2 p = (vUv * 2.0 - 1.0) * uScale;
          float rad = length(p);
          // Mask cleanly right outside the obsidian Event Horizon rim
          float outMask = smoothstep(0.98, 1.045, rad);

          float absY = abs(p.y);
          // Primary crisp bent-light arch + delicate thinner secondary photon ring arc
          float archPeak = 1.15 + 0.028 * p.x * p.x;
          float bandDist = rad - archPeak;
          float primaryArc = exp(-bandDist * bandDist * 28.0);
          float innerRimDist = rad - 1.065;
          float innerArc = exp(-innerRimDist * innerRimDist * 90.0) * 0.72;
          // Restrained halo skirt (zero puffy white fog!)
          float tightGlow = exp(-max(rad - 1.06, 0.0) * 4.4) * 0.16;

          float ang = atan(p.y, p.x);
          float swirl = fbm3(vec3(cos(ang) * 2.6, sin(ang) * 2.6, rad * 3.8 - uTime * 0.55));
          // Concentric golden striations mirroring the far-side Keplerian disk bent over the poles
          float striation = 0.56 + 0.44 * sin((rad - 1.0) * 34.0 + swirl * 3.4);

          // Strongest over top & bottom poles, cleanly tapered at equatorial sides
          float verticalWeight = smoothstep(0.14, 0.78, absY / max(rad, 0.001));
          float topBottom = p.y >= 0.0 ? 1.0 : 0.7;
          // Approaching left limb slightly brighter to match accretion disk Doppler beaming
          float asym = 0.72 + 0.34 * smoothstep(-1.4, 1.4, -p.x);

          float intensity = outMask * (
            primaryArc * (0.28 + verticalWeight * 0.92) * topBottom * striation +
            innerArc * (0.4 + verticalWeight * 0.6) +
            tightGlow * verticalWeight
          ) * (0.66 + swirl * 0.52) * asym * uEdgeOn;
          float outerFade = smoothstep(uScale - 0.15, 1.25, rad);
          intensity *= outerFade;

          vec3 col = mix(uCool, uMid, smoothstep(0.06, 0.42, intensity));
          col = mix(col, uHot, smoothstep(0.5, 1.15, intensity));
          col *= intensity * uBrightness;
          // Soft highlight shoulder prevents white blowout on quasars like TON 618
          col = col / (1.0 + col * 0.48);
          gl_FragColor = vec4(col, clamp(intensity, 0.0, 1.0));
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  const archMesh = new THREE.Mesh(archGeo, archMat);
  archMesh.renderOrder = 1;
  archGroup.add(archMesh);

  // 5. Optional twin relativistic plasma jets along spin poles (active-bh & quasar)
  let jetMat: THREE.ShaderMaterial | null = null;
  if (hasJets) {
    const jetLen = r * (isQuasar ? 9.5 : 6.8);
    const jetTopR = r * (isQuasar ? 0.72 : 0.48);
    const jetBotR = r * 0.14;
    const jetGeo = trackGeo(bag, new THREE.CylinderGeometry(jetTopR, jetBotR, jetLen, 28, 1, true));
    jetGeo.translate(0, jetLen * 0.5 + r * 0.85, 0);

    jetMat = trackMat(
      bag,
      new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uCore: { value: new THREE.Color('#d8ecff') },
          uSheath: { value: new THREE.Color('#6ba6dc').lerp(warmAmber, 0.25) },
        },
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          varying vec3 vN;
          varying vec3 vV;
          void main() {
            vUv = uv;
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vN = normalize(mat3(modelMatrix) * normal);
            vec3 vd = cameraPosition - wp.xyz;
            vV = normalize(length(vd) > 0.0001 ? vd : vec3(0.0, 0.0, 1.0));
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float uTime;
          uniform vec3 uCore;
          uniform vec3 uSheath;
          varying vec2 vUv;
          varying vec3 vN;
          varying vec3 vV;
          void main() {
            float t = vUv.y;
            float axial = smoothstep(0.0, 0.07, t) * pow(max(1.0 - t, 0.0001), 1.45);
            float rim = pow(max(abs(dot(normalize(vN), normalize(vV))), 0.0001), 1.5);
            float knots = 0.72 + 0.28 * sin(t * 18.0 - uTime * 3.8);
            float a = axial * rim * knots * ${isQuasar ? '0.82' : '0.62'};
            vec3 col = mix(uSheath, uCore, clamp(rim * 0.7 + (1.0 - t) * 0.25, 0.0, 1.0));
            gl_FragColor = vec4(col * a, a);
          }
        `,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      })
    );
    const north = new THREE.Mesh(jetGeo, jetMat);
    const south = new THREE.Mesh(jetGeo, jetMat);
    south.rotation.x = Math.PI;
    north.renderOrder = 3;
    south.renderOrder = 3;
    diskTiltGroup.add(north);
    diskTiltGroup.add(south);
  }

  return { group, diskMat, archGroup, archMat, diskTiltGroup, jetMat };
}

// Reusable scratch vectors to avoid GC churn inside 60fps update loop
const _bhWorldPos = new THREE.Vector3();
const _bhDiskUp = new THREE.Vector3();
const _bhCamDir = new THREE.Vector3();
const _bhRight = new THREE.Vector3();
const _bhUp = new THREE.Vector3();
const _bhMat = new THREE.Matrix4();

function updateBhArch(parts: BhParts, elapsed: number, cameraPos: THREE.Vector3): void {
  parts.diskMat.uniforms.uTime.value = elapsed;
  parts.archMat.uniforms.uTime.value = elapsed;
  if (parts.jetMat) parts.jetMat.uniforms.uTime.value = elapsed;

  parts.group.getWorldPosition(_bhWorldPos);
  _bhCamDir.subVectors(cameraPos, _bhWorldPos);
  const camLen = _bhCamDir.length();
  if (camLen > 0.0001) {
    _bhCamDir.divideScalar(camLen);
  } else {
    _bhCamDir.set(0, 0, 1);
  }

  // World-space spin axis of the accretion disk
  _bhDiskUp.set(0, 1, 0).applyQuaternion(parts.diskTiltGroup.getWorldQuaternion(_bhQuat)).normalize();

  // Attenuate bent lensing arch gracefully when viewed straight down the spin pole
  const polarCos = Math.abs(_bhDiskUp.dot(_bhCamDir));
  parts.archMat.uniforms.uEdgeOn.value = Math.max(0.18, 1 - polarCos * 0.82);

  // Align arch plane so its +Y matches diskUp projected onto the camera plane (zero gimbal flip!)
  _bhRight.crossVectors(_bhDiskUp, _bhCamDir);
  if (_bhRight.lengthSq() < 0.0001) {
    _bhRight.set(1, 0, 0);
  } else {
    _bhRight.normalize();
  }
  _bhUp.crossVectors(_bhCamDir, _bhRight).normalize();

  _bhMat.makeBasis(_bhRight, _bhUp, _bhCamDir);
  parts.archGroup.quaternion.setFromRotationMatrix(_bhMat);
  // Undo parent rotation so local archGroup matches exact world camera basis
  parts.group.getWorldQuaternion(_bhQuat);
  parts.archGroup.quaternion.premultiply(_bhQuat.invert());
}

const _bhQuat = new THREE.Quaternion();

function buildBlackHole(node: UniverseNode, bag: DisposableBag): NodeVisual {
  if (node.archetype === 'triple-bh') {
    const group = new THREE.Group();
    const r = node.displayRadius;
    const primary = buildSingleBlackHole(bag, r * 0.42, node.color, node.secondaryColor, true, false);
    const compA = buildSingleBlackHole(bag, r * 0.24, '#f0a85a', '#ffe3b2', false, false);
    const compB = buildSingleBlackHole(bag, r * 0.2, '#78b4e6', '#e6f2ff', false, false);
    group.add(primary.group);
    group.add(compA.group);
    group.add(compB.group);

    // Circumbinary glowing gas stream tying the triple system together
    const ringGeo = trackGeo(bag, new THREE.RingGeometry(r * 1.15, r * 2.25, 96));
    const ringMat = trackMat(
      bag,
      new THREE.MeshBasicMaterial({
        color: new THREE.Color('#d9934c'),
        transparent: true,
        opacity: 0.14,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    const outerGas = new THREE.Mesh(ringGeo, ringMat);
    outerGas.rotation.x = -Math.PI / 2 + 0.16;
    group.add(outerGas);

    return {
      group,
      update: (elapsed: number, _dt: number, cameraPos: THREE.Vector3) => {
        const a1 = elapsed * 0.48;
        const a2 = elapsed * 0.48 + Math.PI * 1.05;
        compA.group.position.set(Math.cos(a1) * r * 1.18, Math.sin(a1 * 0.7) * r * 0.18, Math.sin(a1) * r * 1.18);
        compB.group.position.set(Math.cos(a2) * r * 1.56, Math.cos(a2 * 0.5) * r * 0.26, Math.sin(a2) * r * 1.56);
        updateBhArch(primary, elapsed, cameraPos);
        updateBhArch(compA, elapsed + 1.4, cameraPos);
        updateBhArch(compB, elapsed + 2.9, cameraPos);
      },
      dispose: () => disposeBag(bag),
    };
  }

  const isQuasar = node.archetype === 'quasar';
  const hasJets = node.archetype === 'active-bh' || isQuasar;
  const parts = buildSingleBlackHole(bag, node.displayRadius, node.color, node.secondaryColor, hasJets, isQuasar);

  return {
    group: parts.group,
    update: (elapsed: number, _dt: number, cameraPos: THREE.Vector3) => {
      updateBhArch(parts, elapsed, cameraPos);
    },
    dispose: () => disposeBag(bag),
  };
}

// ---------------------------------------------------------------------------
// 8. STAR SYSTEMS (Solar System compass marker, TRAPPIST-1 7 orbits, Alpha Centauri)
// ---------------------------------------------------------------------------

function buildStarSystem(node: UniverseNode, bag: DisposableBag): NodeVisual {
  const group = new THREE.Group();
  const r = node.displayRadius;

  if (node.archetype === 'solar-system') {
    // Delicate translucent golden compass marker ring clearing the Sun cleanly!
    const segs = 128;
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      pts.push(new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r));
    }
    const ringGeo = trackGeo(bag, new THREE.BufferGeometry().setFromPoints(pts));
    const ringMat = trackMat(
      bag,
      new THREE.LineBasicMaterial({
        color: new THREE.Color('#e5b567'),
        transparent: true,
        opacity: 0.36,
        depthWrite: false,
      })
    );
    group.add(new THREE.LineLoop(ringGeo, ringMat));
    // Subtle secondary tilted arc
    const outerRing = new THREE.LineLoop(ringGeo, ringMat);
    outerRing.scale.set(1.22, 1, 1.22);
    outerRing.rotation.x = 0.0;
    group.add(outerRing);
    return {
      group,
      update: (elapsed: number) => {
        group.rotation.y = elapsed * 0.04;
      },
      dispose: () => disposeBag(bag),
    };
  }

  // Exo-system: TRAPPIST-1 (7 glowing mini orbits!) or Alpha Centauri binary!
  if (node.id === 'trappist-1-system') {
    const starGeo = trackGeo(bag, new THREE.SphereGeometry(r * 0.16, 24, 18));
    const starMat = trackMat(bag, new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff884d') }));
    group.add(new THREE.Mesh(starGeo, starMat));
    addGlowSprite(bag, group, new THREE.Color('#e86b3a'), r * 1.15, 0.72, 0);

    const miniPlanets: Array<{ mesh: THREE.Mesh; radius: number; speed: number; angle: number }> = [];
    const orbitCount = 7;
    const pGeo = trackGeo(bag, new THREE.SphereGeometry(r * 0.036, 12, 10));
    for (let i = 0; i < orbitCount; i++) {
      const oRad = r * (0.28 + i * 0.125);
      const pts: THREE.Vector3[] = [];
      for (let s = 0; s < 64; s++) {
        const a = (s / 64) * Math.PI * 2;
        pts.push(new THREE.Vector3(Math.cos(a) * oRad, 0, Math.sin(a) * oRad));
      }
      const lGeo = trackGeo(bag, new THREE.BufferGeometry().setFromPoints(pts));
      const isHabitable = i >= 3 && i <= 5;
      const lMat = trackMat(
        bag,
        new THREE.LineBasicMaterial({
          color: new THREE.Color(isHabitable ? '#6cb8e0' : '#d6a468'),
          transparent: true,
          opacity: isHabitable ? 0.55 : 0.3,
          depthWrite: false,
        })
      );
      group.add(new THREE.LineLoop(lGeo, lMat));

      const pMat = trackMat(bag, new THREE.MeshBasicMaterial({ color: new THREE.Color(isHabitable ? '#8ed0f2' : '#e0c090') }));
      const pMesh = new THREE.Mesh(pGeo, pMat);
      group.add(pMesh);
      miniPlanets.push({
        mesh: pMesh,
        radius: oRad,
        speed: 1.4 / (1 + i * 0.45),
        angle: i * 1.1,
      });
    }
    group.rotation.x = 0.25;
    return {
      group,
      update: (elapsed: number) => {
        for (let i = 0; i < miniPlanets.length; i++) {
          const mp = miniPlanets[i];
          const a = mp.angle + elapsed * mp.speed;
          mp.mesh.position.set(Math.cos(a) * mp.radius, 0, Math.sin(a) * mp.radius);
        }
      },
      dispose: () => disposeBag(bag),
    };
  }

  // Alpha Centauri binary pair + wide Proxima hint ring
  const starAGeo = trackGeo(bag, new THREE.SphereGeometry(r * 0.16, 24, 18));
  const starAMat = trackMat(bag, new THREE.MeshBasicMaterial({ color: new THREE.Color('#fff0cf') }));
  const starA = new THREE.Mesh(starAGeo, starAMat);
  const starBGeo = trackGeo(bag, new THREE.SphereGeometry(r * 0.125, 24, 18));
  const starBMat = trackMat(bag, new THREE.MeshBasicMaterial({ color: new THREE.Color('#f0a85c') }));
  const starB = new THREE.Mesh(starBGeo, starBMat);
  const pairGroup = new THREE.Group();
  pairGroup.add(starA, starB);
  addGlowSprite(bag, starA, new THREE.Color('#f3c778'), r * 1.1, 0.72, 0);
  addGlowSprite(bag, starB, new THREE.Color('#e08a42'), r * 0.85, 0.62, 0);
  group.add(pairGroup);

  const pts: THREE.Vector3[] = [];
  for (let s = 0; s < 64; s++) {
    const a = (s / 64) * Math.PI * 2;
    pts.push(new THREE.Vector3(Math.cos(a) * r * 0.9, 0, Math.sin(a) * r * 0.9));
  }
  const oGeo = trackGeo(bag, new THREE.BufferGeometry().setFromPoints(pts));
  const oMat = trackMat(
    bag,
    new THREE.LineBasicMaterial({ color: new THREE.Color('#d8b07a'), transparent: true, opacity: 0.34, depthWrite: false })
  );
  group.add(new THREE.LineLoop(oGeo, oMat));
  group.rotation.x = 0.28;

  return {
    group,
    update: (elapsed: number) => {
      const a = elapsed * 0.75;
      starA.position.set(Math.cos(a) * r * 0.28, 0, Math.sin(a) * r * 0.28);
      starB.position.set(-Math.cos(a) * r * 0.34, 0, -Math.sin(a) * r * 0.34);
    },
    dispose: () => disposeBag(bag),
  };
}

// ---------------------------------------------------------------------------
// 9. SPIRAL GALAXY (Andromeda, Whirlpool M51 + companion, subtle Milky Way marker)
// ---------------------------------------------------------------------------

function buildSpiralGalaxy(node: UniverseNode, bag: DisposableBag): NodeVisual {
  const group = new THREE.Group();
  const r = node.displayRadius;

  // Milky Way has its own giant 24,000-star galaxy from skyAndGalaxy.ts!
  // Render node marker as a crisp, minimal golden galactic beacon ring so there's zero duplicate miniature galaxy.
  if (node.id === 'milky-way') {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i < 64; i++) {
      const a = (i / 64) * Math.PI * 2;
      pts.push(new THREE.Vector3(Math.cos(a) * r * 0.85, 0, Math.sin(a) * r * 0.85));
    }
    const geo = trackGeo(bag, new THREE.BufferGeometry().setFromPoints(pts));
    const mat = trackMat(
      bag,
      new THREE.LineBasicMaterial({ color: new THREE.Color('#e5b567'), transparent: true, opacity: 0.3, depthWrite: false })
    );
    group.add(new THREE.LineLoop(geo, mat));
    addGlowSprite(bag, group, new THREE.Color('#f0c888'), r * 2.1, 0.2, 0);
    return {
      group,
      update: (elapsed: number) => {
        group.rotation.y = elapsed * 0.05;
      },
      dispose: () => disposeBag(bag),
    };
  }

  const rng = mulberry32(hashString(node.id));
  const mobile = isMobileDevice();
  const isWhirlpool = node.id === 'whirlpool-m51';
  const count = mobile
    ? isWhirlpool ? 1600 : 1400
    : isWhirlpool ? 3400 : 3000;
  const arms = isWhirlpool ? 2 : 4;
  const spin = isWhirlpool ? 3.8 : 2.9;

  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const sizes = new Float32Array(count);

  const coreCol = new THREE.Color('#ffecd0');
  const midCol = new THREE.Color('#e2b274');
  const armCol = isWhirlpool ? new THREE.Color('#7ca6d8') : new THREE.Color('#86a9d6');
  const knotCol = isWhirlpool ? new THREE.Color('#d98e68') : new THREE.Color('#9ec4e8');

  for (let i = 0; i < count; i++) {
    // Bulge vs spiral disk
    const isBulge = i < count * 0.22;
    let x: number;
    let y: number;
    let z: number;
    let t: number;

    if (isBulge) {
      const u = Math.pow(rng(), 1.9);
      const rad = u * r * 0.32;
      const th = rng() * Math.PI * 2;
      const ph = Math.acos(2 * rng() - 1);
      x = rad * Math.sin(ph) * Math.cos(th);
      y = rad * Math.cos(ph) * 0.42;
      z = rad * Math.sin(ph) * Math.sin(th);
      t = u * 0.22;
    } else {
      t = Math.pow(rng(), 0.72);
      const rad = r * (0.08 + t * 1.18);
      const armIdx = i % arms;
      const baseAngle = (armIdx / arms) * Math.PI * 2;
      const scatter = (rng() - 0.5) * (0.38 + t * 0.52);
      const angle = baseAngle + t * spin + scatter;
      x = Math.cos(angle) * rad;
      z = Math.sin(angle) * rad;
      y = (rng() - 0.5) * r * (0.08 + (1 - t) * 0.08);
    }

    positions[i * 3] = x;
    positions[i * 3 + 1] = y;
    positions[i * 3 + 2] = z;

    const c = t < 0.25 ? coreCol.clone().lerp(midCol, t / 0.25) : midCol.clone().lerp(armCol, (t - 0.25) / 0.75);
    if (!isBulge && rng() > 0.9) c.lerp(knotCol, 0.72);
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
    sizes[i] = r * (isBulge ? 0.056 : 0.028 + rng() * 0.046) * (mobile ? 1.32 : 1.0);
  }

  const gGeo = trackGeo(bag, new THREE.BufferGeometry());
  gGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  gGeo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
  gGeo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));

  const gMat = trackMat(
    bag,
    new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: getCrispStarTexture() },
        uMaxSize: { value: mobile ? 22.0 : 34.0 },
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
          gl_PointSize = clamp((aSize * 540.0) / dist, 1.5, uMaxSize);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap;
        varying vec3 vColor;
        void main() {
          vec4 tex = texture2D(uMap, gl_PointCoord);
          if (tex.a < 0.01) discard;
          gl_FragColor = vec4(vColor * tex.a, tex.a * 0.92);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );

  const disk = new THREE.Points(gGeo, gMat);
  const tiltGroup = new THREE.Group();
  tiltGroup.rotation.x = isWhirlpool ? 0.45 : 0.72;
  tiltGroup.rotation.z = isWhirlpool ? -0.25 : 0.42;
  tiltGroup.add(disk);
  addGlowSprite(bag, tiltGroup, new THREE.Color('#ffecd0'), r * 1.15, 0.56, 0);
  addGlowSprite(bag, tiltGroup, new THREE.Color('#d9a86c'), r * 2.2, 0.24, 0);
  group.add(tiltGroup);

  // Whirlpool M51 companion dwarf galaxy (NGC 5195) at arm tip!
  if (isWhirlpool) {
    addGlowSprite(bag, disk, new THREE.Color('#f2d6a8'), r * 0.62, 0.65, 1).position.set(r * 1.12, 0.04 * r, r * 0.45);
  }

  return {
    group,
    update: (elapsed: number) => {
      disk.rotation.y = elapsed * 0.018;
    },
    dispose: () => disposeBag(bag),
  };
}

// ---------------------------------------------------------------------------
// Public Factory Entrypoint
// ---------------------------------------------------------------------------

export function createNodeVisual(node: UniverseNode, maxAnisotropy = 4): NodeVisual {
  const bag = createBag();
  switch (node.archetype) {
    case 'earth':
      return buildEarth(node, bag, maxAnisotropy);
    case 'sun':
    case 'star-red':
    case 'star-yellow':
    case 'star-blue':
    case 'supergiant-red':
      return buildStar(node, bag);
    case 'ringed-giant':
    case 'gas-giant':
    case 'ice-giant':
    case 'ocean-exo':
    case 'lava-exo':
    case 'rocky':
    case 'dwarf':
      return buildPlanet(node, bag, maxAnisotropy);
    case 'white-dwarf':
      return buildWhiteDwarf(node, bag);
    case 'pulsar':
    case 'magnetar':
      return buildPulsar(node, bag);
    case 'supernova':
    case 'nebula':
      return buildNebula(node, bag);
    case 'black-hole':
    case 'active-bh':
    case 'quasar':
    case 'triple-bh':
      return buildBlackHole(node, bag);
    case 'solar-system':
    case 'exo-system':
      return buildStarSystem(node, bag);
    case 'spiral-galaxy':
      return buildSpiralGalaxy(node, bag);
  }
}
