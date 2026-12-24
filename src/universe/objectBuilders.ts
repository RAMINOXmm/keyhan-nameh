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
  getNebulaFilamentTexture,
  getNebulaPuffTexture,
  getNeptuneTexture,
  getOceanExoTextures,
  getPlutoTexture,
  getSaturnRingTexture,
  getSaturnTexture,
  getStarSparkleTexture,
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
  backSide: boolean,
  sunsetColor?: THREE.Color
): THREE.Mesh {
  const geo = trackGeo(bag, new THREE.SphereGeometry(radius, 64, 48));
  const mat = trackMat(
    bag,
    new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: color.clone() },
        uSunset: { value: (sunsetColor ?? color).clone() },
        uHasSunset: { value: sunsetColor ? 1.0 : 0.0 },
        uIntensity: { value: intensity },
        uPower: { value: power },
      },
      vertexShader: /* glsl */ `
        varying vec3 vNormalWorld;
        varying vec3 vViewDir;
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vNormalWorld = normalize(mat3(modelMatrix) * normal);
          vec3 vd = cameraPosition - wp.xyz;
          vViewDir = normalize(length(vd) > 0.0001 ? vd : vec3(0.0, 0.0, 1.0));
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        uniform vec3 uSunset;
        uniform float uHasSunset;
        uniform float uIntensity;
        uniform float uPower;
        varying vec3 vNormalWorld;
        varying vec3 vViewDir;
        varying vec3 vWorldPos;
        void main() {
          vec3 nrm = normalize(vNormalWorld);
          float d = length(vWorldPos);
          vec3 sunDir = d > 0.001 ? -vWorldPos / d : normalize(vec3(-0.7, 0.25, -0.6));
          float sunDot = dot(nrm, sunDir);
          // Sun-aware Rayleigh weighting: crisp sunlit limb, soft faint night airglow
          float dayWeight = mix(0.18, 1.08, smoothstep(-0.32, 0.55, sunDot));
          // Delicate warm sunset refraction glow along the day/night terminator
          float twilight = exp(-pow((sunDot + 0.02) * 3.8, 2.0)) * uHasSunset;
          vec3 scatterCol = mix(uColor, uSunset, clamp(twilight * 0.65, 0.0, 0.72));
          float ndv = ${backSide ? 'clamp(-dot(nrm, vViewDir), 0.0, 1.0)' : 'clamp(dot(nrm, vViewDir), 0.0, 1.0)'};
          float rim = ${backSide ? 'pow(max(ndv, 0.0001), uPower)' : 'pow(max(1.0 - ndv, 0.0001), uPower)'};
          float alpha = clamp(rim * uIntensity * dayWeight, 0.0, 1.0);
          gl_FragColor = vec4(scatterCol * alpha, alpha);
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
  const surfGeo = trackGeo(bag, new THREE.SphereGeometry(r, 96, 68));
  const surfMat = trackMat(
    bag,
    new THREE.MeshStandardMaterial({
      map: tex.diffuse,
      bumpMap: tex.bump,
      bumpScale: 0.082 * r,
      roughnessMap: tex.roughness,
      roughness: 1.0,
      metalness: 0.04,
    })
  );
  const earthMesh = new THREE.Mesh(surfGeo, surfMat);
  tiltGroup.add(earthMesh);

  // Night-side city lights masked cleanly against sun direction toward origin [0,0,0]
  const nightGeo = trackGeo(bag, new THREE.SphereGeometry(r * 1.004, 80, 56));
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
          float nightMask = smoothstep(0.14, -0.24, dot(normalize(vNormalWorld), sunDir));
          vec3 city = texture2D(uNightMap, vUv).rgb;
          vec3 col = city * nightMask * 1.65;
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
  const cloudGeo = trackGeo(bag, new THREE.SphereGeometry(r * 1.019, 80, 56));
  const cloudMat = trackMat(
    bag,
    new THREE.MeshStandardMaterial({
      map: tex.clouds,
      transparent: true,
      opacity: 0.78,
      roughness: 0.9,
      metalness: 0.0,
      depthWrite: false,
    })
  );
  const cloudMesh = new THREE.Mesh(cloudGeo, cloudMat);
  tiltGroup.add(cloudMesh);

  // Sun-aware Rayleigh blue inner limb scatter + warm sunset terminator + soft outer halo
  tiltGroup.add(
    createAtmosphereShell(
      bag,
      r * 1.036,
      new THREE.Color('#6cbaff'),
      0.86,
      3.0,
      false,
      new THREE.Color('#ff9d66')
    )
  );
  tiltGroup.add(
    createAtmosphereShell(
      bag,
      r * 1.125,
      new THREE.Color('#428ee8'),
      0.74,
      3.8,
      true,
      new THREE.Color('#ff844c')
    )
  );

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

  const moonGeo = trackGeo(bag, new THREE.SphereGeometry(moonRadius, 48, 34));
  const moonMat = trackMat(
    bag,
    new THREE.MeshStandardMaterial({
      map: moonTex.diffuse,
      bumpMap: moonTex.bump,
      bumpScale: 0.062 * moonRadius,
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
  const isVega = node.id === 'vega';
  const isSirius = node.id === 'sirius-a';
  const isRigel = node.id === 'rigel' || node.id === 'r136a1';
  const isPolaris = node.id === 'polaris';
  const isProxima = node.id === 'proxima-centauri';
  const isAlphaA = node.id === 'alpha-centauri-a';

  const baseCol = observatoryColor(node.color, '#f3b75f');
  const hotCol = isBlue
    ? new THREE.Color('#eef7ff')
    : isRed
    ? new THREE.Color('#ffd391')
    : new THREE.Color('#fff6dd');
  const coolCol = node.secondaryColor
    ? observatoryColor(node.secondaryColor, '#b84b1e')
    : isBlue
    ? new THREE.Color('#2c66c4')
    : isRed
    ? new THREE.Color('#661408')
    : new THREE.Color('#a84612');

  const cellFreq = isSupergiant ? 2.8 : isSun ? 7.2 : isProxima ? 6.0 : 5.4;
  const boilSpeed = isSupergiant ? 0.16 : isProxima ? 0.34 : 0.22;

  const starGeo = trackGeo(bag, new THREE.SphereGeometry(r, 72, 52));
  // Real billowing convective lobes on giant red supergiants (Betelgeuse, Antares, UY Scuti, Stephenson 2-18)
  if (isSupergiant) {
    const pos = starGeo.attributes.position as THREE.BufferAttribute;
    const seed = (hashString(node.id) % 100) * 0.17;
    const amp = node.id === 'stephenson-2-18' ? 0.085 : 0.068;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const inv = 1 / Math.max(0.0001, Math.hypot(vx, vy, vz));
      const nx = vx * inv;
      const ny = vy * inv;
      const nz = vz * inv;
      const lobe =
        Math.sin(nx * 3.8 + seed) * Math.cos(ny * 3.2 - seed * 0.5) * 0.55 +
        Math.sin(nz * 5.2 + ny * 2.8 + seed * 1.4) * 0.3 +
        Math.cos(nx * 6.5 - nz * 5.0) * 0.15;
      const scale = 1 + lobe * amp;
      pos.setXYZ(i, vx * scale, vy * scale, vz * scale);
    }
    pos.needsUpdate = true;
    starGeo.computeVertexNormals();
  }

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
        uPolarBoost: { value: isVega ? 0.38 : 0.0 },
        uSunspots: { value: isSun ? 1.0 : 0.0 },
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
        uniform float uPolarBoost;
        uniform float uSunspots;
        varying vec3 vObjNormal;
        varying vec3 vWorldNormal;
        varying vec3 vViewDir;
        void main() {
          vec3 p = vObjNormal * uFreq;
          float t = uTime * uSpeed;
          float n1 = fbm3(p + vec3(t, -t * 0.6, t * 0.35));
          float n2 = fbm3(p * 2.25 - vec3(t * 0.8, t * 0.4, -t * 0.5) + n1 * 1.45);
          float gran = clamp(n1 * 0.52 + n2 * 0.58, 0.0, 1.0);
          float spot = smoothstep(0.24, 0.46, gran);
          if (uSunspots > 0.5) {
            float latBand = exp(-pow(abs(vObjNormal.y) - 0.28, 2.0) * 42.0);
            float smask = smoothstep(0.76, 0.86, fbm3(vObjNormal * 3.8 + vec3(0.6, 0.2, 0.1)));
            spot *= (1.0 - latBand * smask * 0.72);
          }

          float ndv = clamp(dot(normalize(vWorldNormal), normalize(vViewDir)), 0.0, 1.0);
          float limb = pow(max(ndv, 0.0001), 0.48);
          float rimFlare = pow(max(1.0 - ndv, 0.0001), 3.1);

          vec3 surf = mix(uCool, uBase, spot);
          surf = mix(surf, uHot, smoothstep(0.55, 0.9, gran) * 0.76 + limb * 0.22);
          // Rapid-rotator gravity darkening (Vega is hotter/bluer at the poles!)
          surf *= (0.68 + limb * 0.44 + pow(abs(vObjNormal.y), 2.2) * uPolarBoost);
          surf += uBase * rimFlare * 0.55;
          gl_FragColor = vec4(surf / (1.0 + surf * 0.14), 1.0);
        }
      `,
    })
  );
  const starMesh = new THREE.Mesh(starGeo, starMat);
  if (isVega) starMesh.scale.set(1.13, 0.87, 1.13);
  group.add(starMesh);

  // Chromospheric Fresnel glow shell
  group.add(createAtmosphereShell(bag, r * (isSupergiant ? 1.2 : 1.12), baseCol, isSupergiant ? 0.82 : 0.7, 3.5, true));

  // Soft additive multi-layer corona glow sprites
  const innerGlow = addGlowSprite(bag, group, hotCol, r * (isSupergiant ? 4.4 : 3.5), isSun ? 0.62 : 0.54, 0);
  const outerGlow = addGlowSprite(bag, group, baseCol, r * (isSupergiant ? 7.8 : 6.2), isSun ? 0.3 : 0.24, 0);

  // Unique stellar features (soft additive shaders, zero hard cartoon geometry!)
  const flareLoops: THREE.Mesh[] = [];
  if (isSun || isProxima) {
    // Wispy glowing magnetic prominence arches faded smoothly at both ends
    const loopCount = isSun ? 3 : 4;
    const loopCol = new THREE.Color(isSun ? '#ff9438' : '#ff5232');
    for (let i = 0; i < loopCount; i++) {
      const a = (i / loopCount) * Math.PI * 2 + (isSun ? 0.55 : 0.25);
      const lGeo = trackGeo(bag, new THREE.TorusGeometry(r * (isSun ? 0.22 : 0.3), r * 0.036, 12, 32, Math.PI));
      const lMat = trackMat(
        bag,
        new THREE.ShaderMaterial({
          uniforms: { uCol: { value: loopCol } },
          vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
          fragmentShader: `uniform vec3 uCol; varying vec2 vUv; void main() { float fade = sin(vUv.x * 3.14159); float core = exp(-pow(abs(vUv.y - 0.5) * 3.4, 2.0)); float a = fade * core * 0.72; gl_FragColor = vec4(uCol * 1.45 * a, a); }`,
          transparent: true,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
        })
      );
      const loop = new THREE.Mesh(lGeo, lMat);
      loop.position.set(Math.cos(a) * r * 0.96, (i - 1) * r * 0.2, Math.sin(a) * r * 0.96);
      loop.rotation.y = -a + Math.PI / 2;
      loop.rotation.z = (i % 2 === 0 ? 1 : -1) * 0.35;
      starMesh.add(loop);
      flareLoops.push(loop);
    }
  }

  // Vega gossamer icy-blue dusty debris disk (smooth radial fade, zero plastic frisbee!)
  if (isVega) {
    const dGeo = trackGeo(bag, new THREE.RingGeometry(r * 1.42, r * 2.75, 112, 2));
    const dMat = trackMat(
      bag,
      new THREE.ShaderMaterial({
        uniforms: { uIn: { value: r * 1.42 }, uOut: { value: r * 2.75 } },
        vertexShader: `varying vec3 vPos; void main() { vPos = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: `
          uniform float uIn; uniform float uOut; varying vec3 vPos;
          void main() {
            float rad = length(vPos.xy);
            float t = clamp((rad - uIn) / max(uOut - uIn, 0.001), 0.0, 1.0);
            float ang = atan(vPos.y, vPos.x);
            float streaks = 0.65 + 0.35 * sin(t * 28.0 + sin(ang * 3.0) * 1.2);
            float fade = sin(t * 3.14159) * smoothstep(0.0, 0.18, t) * smoothstep(1.0, 0.72, t);
            float a = fade * streaks * 0.34;
            vec3 col = mix(vec3(0.75, 0.9, 1.0), vec3(0.42, 0.66, 0.95), t);
            gl_FragColor = vec4(col * a * 1.3, a);
          }
        `,
        transparent: true,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    const debris = new THREE.Mesh(dGeo, dMat);
    debris.rotation.x = -Math.PI / 2 + 0.34;
    group.add(debris);
  }

  // Distinct red supergiant personalities (Betelgeuse outflow, Stephenson dusty shroud, Antares B companion!)
  if (isSupergiant) {
    const dustColor =
      node.id === 'stephenson-2-18'
        ? new THREE.Color('#c85a26')
        : node.id === 'uy-scuti'
        ? new THREE.Color('#d88836')
        : new THREE.Color('#9e2c18');
    const dustHalo = new THREE.Sprite(
      trackMat(
        bag,
        new THREE.SpriteMaterial({
          map: getNebulaPuffTexture(),
          color: dustColor,
          transparent: true,
          opacity: node.id === 'stephenson-2-18' ? 0.68 : 0.44,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        })
      )
    );
    dustHalo.scale.setScalar(r * (node.id === 'stephenson-2-18' ? 4.4 : 3.9));
    dustHalo.renderOrder = -1;
    group.add(dustHalo);

    if (node.id === 'betelgeuse') {
      // Famous asymmetric giant red-amber gas plume erupting from Betelgeuse!
      const pRecs: PuffRecord[] = [];
      const bRng = mulberry32(hashString('betel-plume'));
      for (let i = 0; i < 18; i++) {
        const a = -0.35 + (bRng() - 0.5) * 0.9;
        const dist = r * (0.95 + bRng() * 1.15);
        pRecs.push({
          x: Math.cos(a) * dist,
          y: Math.sin(a) * dist + r * 0.25,
          z: (bRng() - 0.5) * r * 0.5,
          r: 0.95,
          g: 0.42,
          b: 0.16,
          size: r * (0.55 + bRng() * 0.45),
          alpha: 0.22,
          rot: bRng() * 6.28,
          spin: 0.01,
        });
      }
      group.add(buildPointsFromRecords(bag, pRecs, makeRotatedGasMaterial(bag, getNebulaPuffTexture(), 112, false, 1.0), 0));
    }
    if (node.id === 'antares') {
      // Iconic bright blue-white companion Antares B next to crimson Antares A!
      const antB = new THREE.Mesh(
        trackGeo(bag, new THREE.SphereGeometry(r * 0.11, 20, 14)),
        trackMat(bag, new THREE.MeshBasicMaterial({ color: new THREE.Color('#c8e8ff') }))
      );
      antB.position.set(r * 1.85, r * 0.32, r * 0.35);
      group.add(antB);
      addGlowSprite(bag, antB, new THREE.Color('#78c0ff'), r * 0.95, 0.85, 2);
    }
  }

  // Blazing JWST diffraction spikes on bright blue giants (Sirius A, Rigel, R136a1)
  if (isSirius || isRigel) {
    const sp = new THREE.Sprite(
      trackMat(
        bag,
        new THREE.SpriteMaterial({
          map: getStarSparkleTexture(),
          color: new THREE.Color('#e6f5ff'),
          transparent: true,
          opacity: node.id === 'r136a1' ? 0.92 : 0.72,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        })
      )
    );
    sp.scale.setScalar(r * (node.id === 'r136a1' ? 4.6 : 3.9));
    sp.renderOrder = 3;
    group.add(sp);
  }

  // Soft wispy ionized nebula backdrop (replaces flat loading-spinner torus!)
  if (isRigel) {
    const wRecs: PuffRecord[] = [];
    const wRng = mulberry32(hashString(node.id + '-wind'));
    const isTarantula = node.id === 'r136a1';
    for (let i = 0; i < (isTarantula ? 44 : 28); i++) {
      const a = isTarantula ? wRng() * Math.PI * 2 : -0.6 + wRng() * 2.2;
      const dist = r * (isTarantula ? 1.15 + wRng() * 1.3 : 1.45 + wRng() * 0.85);
      const col = isTarantula
        ? new THREE.Color(i % 2 === 0 ? '#4cb8ff' : '#ffcf86')
        : new THREE.Color('#6fb8ff');
      wRecs.push({
        x: Math.cos(a) * dist,
        y: Math.sin(a) * dist * 0.92,
        z: -r * 0.35 + (wRng() - 0.5) * r * 0.5,
        r: col.r,
        g: col.g,
        b: col.b,
        size: r * (0.7 + wRng() * 0.65),
        alpha: isTarantula ? 0.14 : 0.12,
        rot: a,
        spin: 0.008,
      });
    }
    group.add(buildPointsFromRecords(bag, wRecs, makeRotatedGasMaterial(bag, getNebulaPuffTexture(), 116, false, 1.05), -1));
  }

  // Orbiting companion star dots for Sirius A (+Sirius B), Alpha Centauri A (+B), Polaris (+Ab)
  let compGroup: THREE.Group | null = null;
  if (isSirius || isAlphaA || isPolaris) {
    compGroup = new THREE.Group();
    const compDist = r * (isSirius ? 2.15 : isAlphaA ? 2.45 : 2.55);
    const compCol = isSirius ? '#e8f6ff' : isAlphaA ? '#f29e52' : '#ffe2a6';
    const cRad = r * (isSirius ? 0.14 : isAlphaA ? 0.24 : 0.16);
    const cMesh = new THREE.Mesh(
      trackGeo(bag, new THREE.SphereGeometry(cRad, 20, 14)),
      trackMat(bag, new THREE.MeshBasicMaterial({ color: new THREE.Color(compCol) }))
    );
    cMesh.position.set(compDist, r * 0.18, 0);
    compGroup.add(cMesh);
    addGlowSprite(bag, cMesh, new THREE.Color(compCol), cRad * 6.5, 0.78, 1);

    const oPts: THREE.Vector3[] = [];
    for (let i = 0; i < 64; i++) {
      const a = (i / 64) * Math.PI * 2;
      oPts.push(new THREE.Vector3(Math.cos(a) * compDist, r * 0.18, Math.sin(a) * compDist));
    }
    compGroup.add(
      new THREE.LineLoop(
        trackGeo(bag, new THREE.BufferGeometry().setFromPoints(oPts)),
        trackMat(bag, new THREE.LineBasicMaterial({ color: new THREE.Color(compCol), transparent: true, opacity: 0.18 }))
      )
    );
    compGroup.rotation.x = 0.28;
    group.add(compGroup);
  }

  const phase = (hashString(node.id) % 1000) * 0.00628;

  return {
    group,
    update: (elapsed: number) => {
      starMat.uniforms.uTime.value = elapsed + phase;
      starMesh.rotation.y = elapsed * (isSupergiant ? 0.032 : isVega ? 0.24 : 0.075);
      const pulseAmp = isPolaris ? 0.065 : isSupergiant ? 0.045 : 0.028;
      const pulse = 1 + Math.sin(elapsed * (isPolaris ? 1.8 : 1.3) + phase) * pulseAmp;
      innerGlow.scale.set(r * (isSupergiant ? 4.4 : 3.5) * pulse, r * (isSupergiant ? 4.4 : 3.5) * pulse, 1);
      const outerPulse = 1 + Math.sin(elapsed * 0.85 + phase + 1.2) * 0.04;
      outerGlow.scale.set(r * (isSupergiant ? 7.8 : 6.2) * outerPulse, r * (isSupergiant ? 7.8 : 6.2) * outerPulse, 1);
      if (isPolaris) {
        starMesh.scale.setScalar(1 + Math.sin(elapsed * 1.8 + phase) * 0.03);
      }
      if (flareLoops.length > 0) {
        for (let i = 0; i < flareLoops.length; i++) {
          const fl = flareLoops[i];
          const s = 0.92 + Math.sin(elapsed * (isProxima ? 2.8 : 1.2) + i * 2.1) * 0.14;
          fl.scale.set(s, s, 1);
        }
      }
      if (compGroup) compGroup.rotation.y = elapsed * (isSirius ? 0.35 : 0.22);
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
  const moonOrbits: Array<{ obj: THREE.Object3D; dist: number; speed: number; phase: number; tiltY?: number }> = [];

  const isCobaltGlass = node.id === 'hd-189733b';
  const isWasp = node.id === 'wasp-121b';
  const is51Peg = node.id === '51-pegasi-b';

  if (node.archetype === 'ringed-giant') {
    tiltGroup.rotation.z = (26.7 * Math.PI) / 180;
    const isSaturn = node.id === 'saturn';
    const map = isSaturn
      ? getSaturnTexture(maxAnisotropy)
      : getBandedExoTexture(node.id, node.color, node.secondaryColor, maxAnisotropy);
    const geo = trackGeo(bag, new THREE.SphereGeometry(r, 84, 60));
    const mat = trackMat(bag, new THREE.MeshStandardMaterial({ map, roughness: 0.82, metalness: 0.02 }));
    mainMesh = new THREE.Mesh(geo, mat);
    mainMesh.scale.set(1, 0.91, 1); // Saturn oblateness
    tiltGroup.add(mainMesh);
    tiltGroup.add(
      createAtmosphereShell(
        bag,
        r * 1.05,
        observatoryColor(node.color, '#e6c688'),
        0.38,
        3.5,
        false,
        new THREE.Color('#f4ae6a')
      )
    );

    // Concentric translucent Saturn Ring with Cassini Division + Encke Gap + analytic planet shadow!
    const innerR = r * 1.28;
    const outerR = r * 2.42;
    const ringGeo = trackGeo(bag, new THREE.RingGeometry(innerR, outerR, 192, 4));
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
          varying vec3 vPlanetCenter;
          varying vec3 vPlanetUp;
          void main() {
            vUv = uv;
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
            float cLen = length(vPlanetCenter);
            vec3 sunDir = cLen > 0.001 ? -vPlanetCenter / cLen : normalize(vec3(-0.7, 0.35, -0.5));
            vec3 rel = vWorldPos - vPlanetCenter;
            float proj = dot(rel, sunDir);
            vec3 perp = rel - sunDir * proj;
            float upComp = dot(perp, vPlanetUp);
            vec3 oblatePerp = perp + vPlanetUp * (upComp * 0.09);
            float distAxis = length(oblatePerp);
            float shadow = proj < 0.0 ? smoothstep(uPlanetRadius * 0.96, uPlanetRadius * 1.05, distAxis) : 1.0;
            float shade = 0.22 + 0.85 * shadow;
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

    if (isSaturn) {
      // Tiny Titan companion with golden atmospheric haze
      const titan = new THREE.Mesh(
        trackGeo(bag, new THREE.SphereGeometry(r * 0.09, 20, 14)),
        trackMat(bag, new THREE.MeshStandardMaterial({ color: new THREE.Color('#dfa756'), roughness: 0.78 }))
      );
      tiltGroup.add(titan);
      moonOrbits.push({ obj: titan, dist: r * 2.85, speed: 0.22, phase: 0.8 });
    }
  } else if (node.archetype === 'gas-giant' || isCobaltGlass) {
    const isJupiter = node.id === 'jupiter';
    tiltGroup.rotation.z = isJupiter ? 0.055 : isCobaltGlass ? 0.18 : 0.12;
    const map = isJupiter
      ? getJupiterTexture(maxAnisotropy)
      : getBandedExoTexture(node.id, node.color, node.secondaryColor, maxAnisotropy);
    const geo = trackGeo(bag, new THREE.SphereGeometry(r, 84, 60));
    const mat = trackMat(
      bag,
      new THREE.MeshStandardMaterial({
        map,
        roughness: isCobaltGlass ? 0.62 : 0.78,
        metalness: isCobaltGlass ? 0.08 : 0.02,
        emissive: is51Peg ? new THREE.Color('#8a3812') : new THREE.Color('#000000'),
        emissiveIntensity: is51Peg ? 0.22 : 0.0,
      })
    );
    mainMesh = new THREE.Mesh(geo, mat);
    mainMesh.scale.set(1, isJupiter ? 0.94 : 0.97, 1);
    tiltGroup.add(mainMesh);
    tiltGroup.add(
      createAtmosphereShell(
        bag,
        r * (isCobaltGlass ? 1.08 : 1.058),
        isCobaltGlass ? new THREE.Color('#3b98ff') : is51Peg ? new THREE.Color('#ffaa58') : observatoryColor(node.color, '#e0b682'),
        isCobaltGlass ? 0.62 : is51Peg ? 0.48 : 0.36,
        3.1,
        isCobaltGlass || is51Peg,
        isJupiter ? new THREE.Color('#f2ba84') : undefined
      )
    );

    if (isJupiter) {
      // Faint Jovian gossamer dust ring + 3 Galilean moons (Io, Europa, Ganymede)
      const jRing = new THREE.Mesh(
        trackGeo(bag, new THREE.RingGeometry(r * 1.48, r * 1.72, 96)),
        trackMat(bag, new THREE.MeshBasicMaterial({ color: new THREE.Color('#b69e7c'), transparent: true, opacity: 0.09, side: THREE.DoubleSide, depthWrite: false }))
      );
      jRing.rotation.x = -Math.PI / 2;
      tiltGroup.add(jRing);

      const moons = [
        { rad: 0.068, dist: 1.85, col: '#e2c26e', speed: 0.48, phase: 0.5 }, // Io
        { rad: 0.06, dist: 2.22, col: '#dce6ee', speed: 0.34, phase: 2.2 },  // Europa
        { rad: 0.088, dist: 2.65, col: '#b5a898', speed: 0.22, phase: 4.1 }, // Ganymede
      ];
      for (const m of moons) {
        const mm = new THREE.Mesh(
          trackGeo(bag, new THREE.SphereGeometry(r * m.rad, 16, 12)),
          trackMat(bag, new THREE.MeshStandardMaterial({ color: new THREE.Color(m.col), roughness: 0.85 }))
        );
        tiltGroup.add(mm);
        moonOrbits.push({ obj: mm, dist: r * m.dist, speed: m.speed, phase: m.phase });
      }
    }

    if (isCobaltGlass) {
      // Wispy escaping blue silicate/hydrogen comet tail streaming away from HD 189733b!
      const tRecs: PuffRecord[] = [];
      const tRng = mulberry32(hashString('hd189733b-tail'));
      for (let i = 0; i < 34; i++) {
        const f = i / 33;
        const spread = r * (0.35 + f * 0.65);
        tRecs.push({
          x: r * (0.75 + f * 2.55),
          y: (tRng() - 0.5) * spread * 0.72 + f * r * 0.14,
          z: (tRng() - 0.5) * spread * 0.55 - r * 0.18,
          r: 0.34 + f * 0.1,
          g: 0.68 + (1 - f) * 0.15,
          b: 1.0,
          size: r * (0.58 + f * 0.75),
          alpha: (1 - f * 0.78) * 0.22,
          rot: tRng() * 6.28,
          spin: 0.015,
        });
      }
      tiltGroup.add(buildPointsFromRecords(bag, tRecs, makeRotatedGasMaterial(bag, getNebulaFilamentTexture(), 110, false, 1.05), -1));
    }
    spinSpeed = isJupiter ? 0.34 : 0.22;
  } else if (node.archetype === 'ice-giant') {
    const isUranus = node.id === 'uranus';
    const isNeptune = node.id === 'neptune';
    tiltGroup.rotation.z = isUranus ? (97.8 * Math.PI) / 180 : (28.3 * Math.PI) / 180;
    const map = isUranus
      ? getUranusTexture(maxAnisotropy)
      : isNeptune
      ? getNeptuneTexture(maxAnisotropy)
      : getBandedExoTexture(node.id, node.color, node.secondaryColor, maxAnisotropy);
    const geo = trackGeo(bag, new THREE.SphereGeometry(r, 64, 48));
    const mat = trackMat(bag, new THREE.MeshStandardMaterial({ map, roughness: 0.7, metalness: 0.04 }));
    mainMesh = new THREE.Mesh(geo, mat);
    tiltGroup.add(mainMesh);
    tiltGroup.add(
      createAtmosphereShell(
        bag,
        r * 1.07,
        observatoryColor(node.color, isUranus ? '#89cbd6' : '#4f86d8'),
        0.46,
        3.2,
        false
      )
    );
    if (isUranus) {
      // Delicate radial-faded gossamer icy ringlet band around Uranus
      const uRingGeo = trackGeo(bag, new THREE.RingGeometry(r * 1.44, r * 1.88, 128, 2));
      const uRingMat = trackMat(
        bag,
        new THREE.ShaderMaterial({
          uniforms: { uIn: { value: r * 1.44 }, uOut: { value: r * 1.88 } },
          vertexShader: `varying vec3 vPos; void main() { vPos = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
          fragmentShader: `
            uniform float uIn; uniform float uOut; varying vec3 vPos;
            void main() {
              float t = clamp((length(vPos.xy) - uIn) / max(uOut - uIn, 0.001), 0.0, 1.0);
              float band = 0.45 + 0.55 * pow(sin(t * 24.0) * 0.5 + 0.5, 2.0);
              float fade = smoothstep(0.0, 0.14, t) * smoothstep(1.0, 0.82, t);
              gl_FragColor = vec4(vec3(0.76, 0.9, 0.94), fade * band * 0.34);
            }
          `,
          transparent: true,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      const uRing = new THREE.Mesh(uRingGeo, uRingMat);
      uRing.rotation.x = -Math.PI / 2;
      tiltGroup.add(uRing);
    }
    if (isNeptune) {
      const nRing = new THREE.Mesh(
        trackGeo(bag, new THREE.RingGeometry(r * 1.56, r * 1.66, 96)),
        trackMat(bag, new THREE.MeshBasicMaterial({ color: new THREE.Color('#9ec2f0'), transparent: true, opacity: 0.14, side: THREE.DoubleSide, depthWrite: false }))
      );
      nRing.rotation.x = -Math.PI / 2;
      tiltGroup.add(nRing);

      const triton = new THREE.Mesh(
        trackGeo(bag, new THREE.SphereGeometry(r * 0.075, 16, 12)),
        trackMat(bag, new THREE.MeshStandardMaterial({ color: new THREE.Color('#d4ccd4'), roughness: 0.8 }))
      );
      tiltGroup.add(triton);
      moonOrbits.push({ obj: triton, dist: r * 2.2, speed: -0.32, phase: 1.4, tiltY: 0.18 });
    }
    spinSpeed = 0.22;
  } else if (node.archetype === 'ocean-exo') {
    const tex = getOceanExoTextures(node.id, node.color, maxAnisotropy);
    const geo = trackGeo(bag, new THREE.SphereGeometry(r, 64, 48));
    const mat = trackMat(
      bag,
      new THREE.MeshStandardMaterial({
        map: tex.diffuse,
        bumpMap: tex.bump,
        bumpScale: 0.048 * r,
        roughness: 0.44,
        metalness: 0.1,
      })
    );
    mainMesh = new THREE.Mesh(geo, mat);
    tiltGroup.add(mainMesh);

    const clGeo = trackGeo(bag, new THREE.SphereGeometry(r * 1.022, 64, 42));
    const clMat = trackMat(
      bag,
      new THREE.MeshStandardMaterial({
        map: tex.clouds,
        transparent: true,
        opacity: 0.84,
        roughness: 0.92,
        depthWrite: false,
      })
    );
    cloudMesh = new THREE.Mesh(clGeo, clMat);
    tiltGroup.add(cloudMesh);
    const atmoCol =
      node.id === 'proxima-b'
        ? new THREE.Color('#e6a89c')
        : node.id === 'kepler-186f'
        ? new THREE.Color('#d48c6e')
        : observatoryColor(node.color, '#5aa4d4');
    tiltGroup.add(
      createAtmosphereShell(
        bag,
        r * 1.088,
        atmoCol,
        0.64,
        3.0,
        true,
        new THREE.Color('#ffaa70')
      )
    );
    spinSpeed = node.id === 'proxima-b' ? 0.06 : 0.17;
  } else if (node.archetype === 'lava-exo') {
    const tex = getLavaExoTextures(node.id, node.color, maxAnisotropy);
    const geo = trackGeo(bag, new THREE.SphereGeometry(r, 76, 54));
    const mat = trackMat(
      bag,
      new THREE.MeshStandardMaterial({
        map: tex.diffuse,
        bumpMap: tex.bump,
        bumpScale: 0.078 * r,
        emissiveMap: tex.emissive,
        emissive: new THREE.Color(isWasp ? '#ff5f68' : '#ff9438'),
        emissiveIntensity: isWasp ? 1.55 : 1.5,
        roughness: 0.82,
        metalness: 0.06,
      })
    );
    mainMesh = new THREE.Mesh(geo, mat);
    // Tidally stretched egg-shaped profile on WASP-121b!
    if (isWasp) mainMesh.scale.set(1.16, 0.92, 0.92);
    tiltGroup.add(mainMesh);
    tiltGroup.add(
      createAtmosphereShell(bag, r * (isWasp ? 1.15 : 1.09), new THREE.Color(isWasp ? '#ff6a78' : '#ff8636'), 0.58, 3.0, true)
    );
    addGlowSprite(bag, group, new THREE.Color(isWasp ? '#ff6872' : '#ff9242'), r * 3.2, 0.22, 0);

    if (isWasp) {
      // Wispy escaping superheated iron/vapor comet tail on WASP-121b!
      const tRecs: PuffRecord[] = [];
      const tRng = mulberry32(hashString('wasp121b-tail'));
      for (let i = 0; i < 34; i++) {
        const f = i / 33;
        const spread = r * (0.35 + f * 0.65);
        tRecs.push({
          x: -r * (0.8 + f * 2.4),
          y: (tRng() - 0.5) * spread * 0.65 + f * r * 0.12,
          z: (tRng() - 0.5) * spread * 0.5 - r * 0.16,
          r: 1.0,
          g: 0.42 + (1 - f) * 0.28,
          b: 0.38 + f * 0.22,
          size: r * (0.58 + f * 0.7),
          alpha: (1 - f * 0.76) * 0.24,
          rot: tRng() * 6.28,
          spin: 0.015,
        });
      }
      tiltGroup.add(buildPointsFromRecords(bag, tRecs, makeRotatedGasMaterial(bag, getNebulaFilamentTexture(), 110, false, 1.05), -1));
    }
    spinSpeed = 0.14;
  } else {
    // rocky or dwarf
    const geo = trackGeo(bag, new THREE.SphereGeometry(r, 80, 56));
    let mat: THREE.MeshStandardMaterial;
    if (node.id === 'mars') {
      const pair = getMarsTextures(maxAnisotropy);
      mat = new THREE.MeshStandardMaterial({
        map: pair.diffuse,
        bumpMap: pair.bump,
        bumpScale: 0.092 * r,
        roughness: 0.92,
        metalness: 0.02,
      });
      tiltGroup.rotation.z = (25.2 * Math.PI) / 180;
      tiltGroup.add(
        createAtmosphereShell(
          bag,
          r * 1.06,
          new THREE.Color('#de8254'),
          0.42,
          3.4,
          false,
          new THREE.Color('#f7b278')
        )
      );
      const phobos = new THREE.Mesh(
        trackGeo(bag, new THREE.DodecahedronGeometry(r * 0.048, 1)),
        trackMat(bag, new THREE.MeshStandardMaterial({ color: new THREE.Color('#7c6c60'), roughness: 0.96 }))
      );
      tiltGroup.add(phobos);
      moonOrbits.push({ obj: phobos, dist: r * 1.92, speed: 0.6, phase: 0.5 });
    } else if (node.id === 'mercury') {
      const pair = getMercuryTextures(maxAnisotropy);
      mat = new THREE.MeshStandardMaterial({
        map: pair.diffuse,
        bumpMap: pair.bump,
        bumpScale: 0.09 * r,
        roughness: 0.95,
        metalness: 0.04,
      });
      spinSpeed = 0.08;
    } else if (node.id === 'venus') {
      const venusMap = getVenusTexture(maxAnisotropy);
      mat = new THREE.MeshStandardMaterial({
        map: venusMap,
        roughness: 0.82,
        metalness: 0.02,
      });
      // Counter-rotating upper sulfuric acid cloud deck for real atmospheric depth
      const vCloudGeo = trackGeo(bag, new THREE.SphereGeometry(r * 1.022, 68, 48));
      const vCloudMat = trackMat(
        bag,
        new THREE.MeshStandardMaterial({
          map: venusMap,
          transparent: true,
          opacity: 0.34,
          roughness: 0.88,
          depthWrite: false,
        })
      );
      cloudMesh = new THREE.Mesh(vCloudGeo, vCloudMat);
      tiltGroup.add(cloudMesh);
      tiltGroup.add(
        createAtmosphereShell(
          bag,
          r * 1.044,
          new THREE.Color('#efd090'),
          0.52,
          3.2,
          false,
          new THREE.Color('#ffdca0')
        )
      );
      tiltGroup.add(
        createAtmosphereShell(
          bag,
          r * 1.11,
          new THREE.Color('#d8a862'),
          0.42,
          3.8,
          true,
          new THREE.Color('#ffbe78')
        )
      );
      spinSpeed = -0.05; // Retrograde!
    } else if (node.id === 'pluto') {
      const pair = getPlutoTexture(maxAnisotropy);
      mat = new THREE.MeshStandardMaterial({
        map: pair.diffuse,
        bumpMap: pair.bump,
        bumpScale: 0.075 * r,
        roughness: 0.8,
        metalness: 0.04,
      });
      const charon = new THREE.Mesh(
        trackGeo(bag, new THREE.SphereGeometry(r * 0.34, 32, 22)),
        trackMat(bag, new THREE.MeshStandardMaterial({ color: new THREE.Color('#8e8580'), roughness: 0.92 }))
      );
      tiltGroup.add(charon);
      moonOrbits.push({ obj: charon, dist: r * 1.98, speed: 0.25, phase: 1.8 });
    } else {
      const pair = getCeresTextures(maxAnisotropy);
      mat = new THREE.MeshStandardMaterial({
        map: pair.diffuse,
        bumpMap: pair.bump,
        bumpScale: 0.08 * r,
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
      for (const m of moonOrbits) {
        const a = m.phase + elapsed * m.speed;
        m.obj.position.set(Math.cos(a) * m.dist, m.tiltY ? Math.sin(a) * m.dist * m.tiltY : 0, Math.sin(a) * m.dist);
      }
    },
    dispose: () => disposeBag(bag),
  };
}

// ---------------------------------------------------------------------------
// 4. WHITE DWARF (Compact blazing core + WD 1856 orbiting planet/debris ring!)
// ---------------------------------------------------------------------------

function buildWhiteDwarf(node: UniverseNode, bag: DisposableBag, maxAnisotropy = 4): NodeVisual {
  const group = new THREE.Group();
  const r = node.displayRadius;
  const isEmerald = node.id === 'wd-j1330';
  const isSiriusB = node.id === 'sirius-b';
  // Preserve authentic greenish hue for WD J1330+6435!
  const tint = isEmerald ? new THREE.Color('#7bf2be') : observatoryColor(node.color, '#dceeff');

  const coreGeo = trackGeo(bag, new THREE.SphereGeometry(r * 0.72, 48, 36));
  const coreMat = trackMat(
    bag,
    new THREE.ShaderMaterial({
      uniforms: { uColor: { value: tint }, uTime: { value: 0 }, uEmerald: { value: isEmerald ? 1.0 : 0.0 } },
      vertexShader: /* glsl */ `
        varying vec3 vN;
        varying vec3 vV;
        varying vec3 vObjN;
        void main() {
          vObjN = normalize(position);
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vN = normalize(mat3(modelMatrix) * normal);
          vec3 vd = cameraPosition - wp.xyz;
          vV = normalize(length(vd) > 0.0001 ? vd : vec3(0.0, 0.0, 1.0));
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        ${GLSL_NOISE_3D}
        uniform vec3 uColor;
        uniform float uTime;
        uniform float uEmerald;
        varying vec3 vN;
        varying vec3 vV;
        varying vec3 vObjN;
        void main() {
          float ndv = clamp(dot(normalize(vN), normalize(vV)), 0.0, 1.0);
          float shimmer = 0.85 + 0.15 * fbm3(vObjN * 6.0 + vec3(uTime * 0.25));
          vec3 col = mix(uColor, vec3(1.0, 1.0, 1.0), pow(max(ndv, 0.0001), uEmerald > 0.5 ? 1.15 : 0.72));
          gl_FragColor = vec4(col * shimmer * 1.25, 1.0);
        }
      `,
    })
  );
  group.add(new THREE.Mesh(coreGeo, coreMat));
  addGlowSprite(bag, group, new THREE.Color('#ffffff'), r * 3.2, 0.65, 0);
  const halo = addGlowSprite(bag, group, tint, r * 6.2, isEmerald ? 0.48 : 0.36, 0);

  // Crisp JWST diffraction spike jewel for Sirius B diamond dwarf
  if (isSiriusB) {
    const sp = new THREE.Sprite(
      trackMat(
        bag,
        new THREE.SpriteMaterial({
          map: getStarSparkleTexture(),
          color: new THREE.Color('#e8f6ff'),
          transparent: true,
          opacity: 0.88,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        })
      )
    );
    sp.scale.setScalar(r * 4.4);
    sp.renderOrder = 3;
    group.add(sp);
  }

  // Faint metallic carbon-vapor haze for WD J1330+6435
  if (isEmerald) {
    const haze = new THREE.Sprite(
      trackMat(
        bag,
        new THREE.SpriteMaterial({
          map: getNebulaPuffTexture(),
          color: new THREE.Color('#4cd49c'),
          transparent: true,
          opacity: 0.42,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        })
      )
    );
    haze.scale.setScalar(r * 4.8);
    haze.renderOrder = -1;
    group.add(haze);
  }

  let dustRing: THREE.Mesh | null = null;
  let companionPlanet: THREE.Mesh | null = null;
  if (node.id === 'wd-1856-b') {
    const rGeo = trackGeo(bag, new THREE.RingGeometry(r * 1.65, r * 2.8, 96));
    const rMat = trackMat(
      bag,
      new THREE.MeshBasicMaterial({
        color: new THREE.Color('#d2c29d'),
        transparent: true,
        opacity: 0.24,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    dustRing = new THREE.Mesh(rGeo, rMat);
    dustRing.rotation.x = Math.PI / 2 - 0.25;
    group.add(dustRing);

    const pGeo = trackGeo(bag, new THREE.SphereGeometry(r * 0.52, 36, 28));
    const pMat = trackMat(
      bag,
      new THREE.MeshStandardMaterial({
        map: getBandedExoTexture('wd-1856-b', '#b88f64', '#e8d0aa', maxAnisotropy),
        roughness: 0.72,
      })
    );
    companionPlanet = new THREE.Mesh(pGeo, pMat);
    group.add(companionPlanet);
  }

  return {
    group,
    update: (elapsed: number) => {
      coreMat.uniforms.uTime.value = elapsed;
      const p = 1 + Math.sin(elapsed * 2.2) * 0.04;
      halo.scale.set(r * 6.2 * p, r * 6.2 * p, 1);
      if (dustRing) dustRing.rotation.z = elapsed * 0.14;
      if (companionPlanet) {
        const a = 2.45 + elapsed * 0.55;
        companionPlanet.position.set(Math.cos(a) * r * 2.55, Math.sin(a) * r * 0.42, Math.sin(a) * r * 2.55);
        companionPlanet.rotation.y = elapsed * 0.3;
      }
    },
    dispose: () => disposeBag(bag),
  };
}

// ---------------------------------------------------------------------------
// 5. PULSAR & MAGNETAR (Unique Chandra torus, bow-shock, millisecond spiral, radio waves, magnetar cages!)
// ---------------------------------------------------------------------------

function buildPulsar(node: UniverseNode, bag: DisposableBag): NodeVisual {
  const group = new THREE.Group();
  const r = node.displayRadius;
  const isMagnetar = node.archetype === 'magnetar';
  const isCrabP = node.id === 'crab-pulsar';
  const isVela = node.id === 'vela-pulsar';
  const isMs = node.id === 'psr-j1748';
  const isHeavy = node.id === 'psr-j0740';
  const isRadio = node.id === 'psr-b1919';

  const beamColor = isRadio
    ? new THREE.Color('#f0c272')
    : isHeavy
    ? new THREE.Color('#b6b8ff')
    : isMagnetar
    ? new THREE.Color('#ff9846')
    : observatoryColor(node.color, '#8ec8f5');
  const secColor = isRadio
    ? new THREE.Color('#8cd6ff')
    : isMagnetar
    ? new THREE.Color('#ff4d58')
    : node.secondaryColor
    ? observatoryColor(node.secondaryColor, '#9fd8f8')
    : new THREE.Color('#eaf4ff');

  // Spin axis slightly inclined relative to vertical
  const spinGroup = new THREE.Group();
  spinGroup.rotation.z = isVela ? 0.35 : 0.22;
  group.add(spinGroup);

  // Magnetic dipole tilted relative to spin axis so beams sweep dramatically!
  const magGroup = new THREE.Group();
  magGroup.rotation.z = isMagnetar ? 0.62 : isRadio ? 0.72 : 0.46;
  spinGroup.add(magGroup);

  // Blazing compact neutron star plasma core with magnetic polar hotspots
  const coreGeo = trackGeo(bag, new THREE.SphereGeometry(r * 0.38, 48, 36));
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
          float n = fbm3(vObjN * ${isMagnetar ? '6.5' : '4.5'} + vec3(uTime * 1.1, -uTime * 0.7, uTime * 0.4));
          float poles = pow(max(abs(vObjN.y), 0.0001), 3.2);
          float rim = pow(max(1.0 - ndv, 0.0001), 2.1);
          float center = pow(max(ndv, 0.0001), 0.55);
          vec3 col = mix(uColor, uHot, clamp(center * 0.72 + poles * 0.85 + n * 0.25, 0.0, 1.0));
          col += uColor * rim * 0.9;
          col *= (1.12 + poles * 0.9);
          gl_FragColor = vec4(col / (1.0 + col * 0.26), 1.0);
        }
      `,
    })
  );
  const coreMesh = new THREE.Mesh(coreGeo, coreMat);
  // Rapid millisecond pulsar PSR J1748-2446ad visibly oblate!
  if (isMs) coreMesh.scale.set(1.18, 0.82, 1.18);
  magGroup.add(coreMesh);

  // Crisp radiant star pinpoint + layered soft additive halo
  const flareMat = trackMat(
    bag,
    new THREE.SpriteMaterial({
      map: getCrispStarTexture(),
      color: secColor,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  const coreFlare = new THREE.Sprite(flareMat);
  coreFlare.scale.set(r * 1.8, r * 1.8, 1);
  coreFlare.renderOrder = 3;
  magGroup.add(coreFlare);

  const coreHalo = addGlowSprite(bag, magGroup, beamColor, r * 3.0, 0.65, 1);
  if (isMagnetar) {
    addGlowSprite(bag, magGroup, secColor, r * 4.8, 0.32, 0);
  }

  // Magnetic dipole field lines (twisted dramatically on Magnetar!)
  const numLoops = isMagnetar ? 12 : isHeavy ? 6 : 8;
  const lineMat = trackMat(
    bag,
    new THREE.LineBasicMaterial({
      color: isMagnetar ? beamColor.clone().lerp(secColor, 0.35) : beamColor.clone(),
      transparent: true,
      opacity: isMagnetar ? 0.66 : 0.44,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const segs = 48;
  const loopMaxR = r * (isMagnetar ? 2.25 : isMs ? 1.55 : 1.78);
  for (let l = 0; l < numLoops; l++) {
    const phi = (l / numLoops) * Math.PI * 2;
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= segs; i++) {
      const theta = 0.14 + (i / segs) * (Math.PI - 0.28);
      const st = Math.sin(theta);
      const ct = Math.cos(theta);
      const rad = loopMaxR * st * st;
      const twist = isMagnetar ? ct * 1.15 : 0;
      pts.push(new THREE.Vector3(rad * st * Math.cos(phi + twist), rad * ct, rad * st * Math.sin(phi + twist)));
    }
    const lGeo = trackGeo(bag, new THREE.BufferGeometry().setFromPoints(pts));
    magGroup.add(new THREE.Line(lGeo, lineMat));
  }

  // Twin sweeping relativistic radiation cones
  const beamLen = r * (isMagnetar ? 4.2 : isRadio ? 5.2 : 4.8);
  const beamRad = r * (isMagnetar ? 0.68 : isRadio ? 0.38 : 0.52);
  const coneGeo = trackGeo(bag, new THREE.CylinderGeometry(beamRad, r * 0.09, beamLen, 28, 1, true));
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
          float alpha = axial * edge * shimmer * 0.84;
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

  // Unique Chandra/X-ray/Radio visual extras per pulsar!
  const pulseRings: THREE.Mesh[] = [];
  if (isCrabP) {
    // Iconic Chandra X-ray tilted turquoise equatorial torus around Crab Pulsar
    const torus = new THREE.Mesh(
      trackGeo(bag, new THREE.TorusGeometry(r * 1.95, r * 0.22, 16, 64)),
      trackMat(bag, new THREE.MeshBasicMaterial({ color: new THREE.Color('#38c8ff'), transparent: true, opacity: 0.22, depthWrite: false, blending: THREE.AdditiveBlending }))
    );
    torus.rotation.x = Math.PI / 2;
    spinGroup.add(torus);
    const outerTorus = new THREE.Mesh(
      trackGeo(bag, new THREE.TorusGeometry(r * 2.55, r * 0.14, 12, 64)),
      trackMat(bag, new THREE.MeshBasicMaterial({ color: new THREE.Color('#70e0ff'), transparent: true, opacity: 0.14, depthWrite: false, blending: THREE.AdditiveBlending }))
    );
    outerTorus.rotation.x = Math.PI / 2;
    spinGroup.add(outerTorus);
  }
  if (isVela) {
    // Twin swept-back wispy glowing X-ray bow-shock arcs (zero hard C-brackets!)
    for (let i = 0; i < 2; i++) {
      const arc = new THREE.Mesh(
        trackGeo(bag, new THREE.TorusGeometry(r * (1.72 + i * 0.56), r * (0.14 - i * 0.02), 12, 56, Math.PI * 1.15)),
        trackMat(
          bag,
          new THREE.ShaderMaterial({
            uniforms: { uCol: { value: new THREE.Color(i === 0 ? '#7cd4ff' : '#4a98f0') }, uOp: { value: i === 0 ? 0.52 : 0.32 } },
            vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
            fragmentShader: `uniform vec3 uCol; uniform float uOp; varying vec2 vUv; void main() { float fade = sin(vUv.x * 3.14159); float core = exp(-pow(abs(vUv.y - 0.5) * 3.2, 2.0)); float a = fade * core * uOp; gl_FragColor = vec4(uCol * 1.35 * a, a); }`,
            transparent: true,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
            side: THREE.DoubleSide,
          })
        )
      );
      arc.rotation.z = -Math.PI * 0.55;
      arc.rotation.x = 0.25;
      spinGroup.add(arc);
    }
  }
  if (isRadio || isMs) {
    // Concentric expanding radio pulse rings (PSR B1919) or fast tight plasma spiral rings (PSR J1748)
    const count = isMs ? 3 : 4;
    for (let i = 0; i < count; i++) {
      const ring = new THREE.Mesh(
        trackGeo(bag, new THREE.TorusGeometry(r * (1.35 + i * 0.65), r * (isMs ? 0.045 : 0.03), 10, 64)),
        trackMat(bag, new THREE.MeshBasicMaterial({ color: beamColor, transparent: true, opacity: isMs ? 0.32 : 0.28 - i * 0.05, depthWrite: false, blending: THREE.AdditiveBlending }))
      );
      ring.rotation.x = Math.PI / 2;
      spinGroup.add(ring);
      pulseRings.push(ring);
    }
  }
  if (isHeavy) {
    // Thick gravitational-lensing photon halo emphasizing ultra-dense 2.1 M☉ neutron star
    const lens = new THREE.Mesh(
      trackGeo(bag, new THREE.TorusGeometry(r * 0.72, r * 0.04, 12, 48)),
      trackMat(bag, new THREE.MeshBasicMaterial({ color: new THREE.Color('#dfe2ff'), transparent: true, opacity: 0.45, depthWrite: false, blending: THREE.AdditiveBlending }))
    );
    group.add(lens);
  }

  const spinRate = isMagnetar ? 1.55 : isMs ? 5.6 : isRadio ? 2.2 : 3.1;

  return {
    group,
    update: (elapsed: number) => {
      magGroup.rotation.y = elapsed * spinRate;
      coreMat.uniforms.uTime.value = elapsed;
      beamMat.uniforms.uTime.value = elapsed;
      const pulse = 1 + Math.sin(elapsed * (isMagnetar ? 4.5 : 8.0)) * 0.1;
      coreHalo.scale.set(r * 3.0 * pulse, r * 3.0 * pulse, 1);
      coreFlare.scale.set(r * 1.8 * (0.95 + pulse * 0.08), r * 1.8 * (0.95 + pulse * 0.08), 1);
      for (let i = 0; i < pulseRings.length; i++) {
        if (isRadio) {
          const ph = ((elapsed * 0.55 + i / pulseRings.length) % 1);
          pulseRings[i].scale.setScalar(0.55 + ph * 1.65);
          (pulseRings[i].material as THREE.MeshBasicMaterial).opacity = (1 - ph) * 0.34;
        } else {
          pulseRings[i].rotation.z = elapsed * (2.8 - i * 0.6);
        }
      }
    },
    dispose: () => disposeBag(bag),
  };
}

// ---------------------------------------------------------------------------
// 6. SUPERNOVA & NEBULA (Volumetric multi-layer additive cloud + filaments)
// ---------------------------------------------------------------------------

function makeRotatedGasMaterial(
  bag: DisposableBag,
  map: THREE.Texture,
  maxSize: number,
  normalBlend = false,
  intensity = 0.72
): THREE.ShaderMaterial {
  return trackMat(
    bag,
    new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: map },
        uTime: { value: 0 },
        uMaxSize: { value: maxSize },
        uOpacity: { value: 1.0 },
        uIntensity: { value: intensity },
      },
      vertexShader: /* glsl */ `
        attribute vec3 aColor;
        attribute float aSize;
        attribute float aAlpha;
        attribute float aRot;
        attribute float aSpin;
        varying vec3 vColor;
        varying float vAlpha;
        varying float vRot;
        uniform float uTime;
        uniform float uMaxSize;
        void main() {
          vColor = aColor;
          vAlpha = aAlpha;
          vRot = aRot + uTime * aSpin;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          float dist = max(-mv.z, 1.0);
          float pulse = 1.0 + 0.025 * sin(uTime * 0.4 + aRot * 6.28 + position.x * 0.08);
          gl_PointSize = clamp((aSize * pulse * 680.0) / dist, 3.0, uMaxSize);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap;
        uniform float uOpacity;
        uniform float uIntensity;
        varying vec3 vColor;
        varying float vAlpha;
        varying float vRot;
        void main() {
          vec2 uv = gl_PointCoord - 0.5;
          float c = cos(vRot);
          float s = sin(vRot);
          vec2 ruv = vec2(uv.x * c - uv.y * s, uv.x * s + uv.y * c) + 0.5;
          if (ruv.x < 0.0 || ruv.x > 1.0 || ruv.y < 0.0 || ruv.y > 1.0) discard;
          vec4 tex = texture2D(uMap, ruv);
          float a = tex.a * vAlpha * uOpacity;
          if (a < 0.004) discard;
          ${
            normalBlend
              ? `gl_FragColor = vec4(vColor * tex.rgb, clamp(a, 0.0, 0.85));`
              : `// Do NOT premultiply by a when using AdditiveBlending (WebGL SRC_ALPHA already multiplies once!)
                 vec3 col = vColor * tex.rgb * uIntensity;
                 gl_FragColor = vec4(col / (1.0 + col * 0.35), clamp(a, 0.0, 0.85));`
          }
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: normalBlend ? THREE.NormalBlending : THREE.AdditiveBlending,
    })
  );
}

interface PuffRecord {
  x: number;
  y: number;
  z: number;
  r: number;
  g: number;
  b: number;
  size: number;
  alpha: number;
  rot: number;
  spin: number;
}

function buildPointsFromRecords(
  bag: DisposableBag,
  records: PuffRecord[],
  mat: THREE.ShaderMaterial,
  renderOrder = 0
): THREE.Points {
  const n = records.length;
  const pos = new Float32Array(n * 3);
  const col = new Float32Array(n * 3);
  const sz = new Float32Array(n);
  const al = new Float32Array(n);
  const rot = new Float32Array(n);
  const spn = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const p = records[i];
    pos[i * 3] = p.x;
    pos[i * 3 + 1] = p.y;
    pos[i * 3 + 2] = p.z;
    col[i * 3] = p.r;
    col[i * 3 + 1] = p.g;
    col[i * 3 + 2] = p.b;
    sz[i] = p.size;
    al[i] = p.alpha;
    rot[i] = p.rot;
    spn[i] = p.spin;
  }
  const geo = trackGeo(bag, new THREE.BufferGeometry());
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(sz, 1));
  geo.setAttribute('aAlpha', new THREE.BufferAttribute(al, 1));
  geo.setAttribute('aRot', new THREE.BufferAttribute(rot, 1));
  geo.setAttribute('aSpin', new THREE.BufferAttribute(spn, 1));
  const pts = new THREE.Points(geo, mat);
  pts.renderOrder = renderOrder;
  return pts;
}

function buildNebula(node: UniverseNode, bag: DisposableBag): NodeVisual {
  const group = new THREE.Group();
  const contentGroup = new THREE.Group();
  group.add(contentGroup);

  const r = node.displayRadius;
  const rng = mulberry32(hashString(node.id));
  const mobile = isMobileDevice();
  const isRing = node.id === 'ring-nebula' || node.id === 'helix-nebula';
  const isHelix = node.id === 'helix-nebula';
  const isPillars = node.id === 'pillars-of-creation';
  const isCarina = node.id === 'carina-nebula';
  const isOrion = node.id === 'orion-nebula';
  const isCrab = node.id === 'crab-nebula';
  const isSupernova = node.archetype === 'supernova';

  // Rich JWST / Hubble observatory color palettes (zero neon purple)
  const cGold = new THREE.Color('#ffcf7a');
  const cAmber = new THREE.Color('#eb7b36');
  const cCrimson = new THREE.Color('#d44454');
  const cRose = new THREE.Color('#ec6a9e');
  const cTeal = new THREE.Color('#2ec9cf');
  const cSteelBlue = new THREE.Color('#3b92e8');
  const cIceCyan = new THREE.Color('#9be8ff');
  const cHot = new THREE.Color('#fff0d2');
  const cDarkDust = new THREE.Color('#221008');
  const cWarmDust = new THREE.Color('#5a2d16');

  const cPrimary = observatoryColor(node.color, '#e08e48');
  const cSecondary = observatoryColor(node.secondaryColor ?? '#48a4d9', '#48a4d9');

  const cloudRecs: PuffRecord[] = [];
  const filRecs: PuffRecord[] = [];
  const dustRecs: PuffRecord[] = [];
  const animatedMats: THREE.ShaderMaterial[] = [];

  const pushPuff = (
    arr: PuffRecord[],
    x: number,
    y: number,
    z: number,
    color: THREE.Color,
    size: number,
    alpha: number,
    rotOverride?: number,
    spinScale = 0.018
  ) => {
    arr.push({
      x,
      y,
      z,
      r: color.r,
      g: color.g,
      b: color.b,
      size,
      alpha,
      rot: rotOverride !== undefined ? rotOverride : rng() * Math.PI * 2,
      spin: (rng() - 0.5) * spinScale,
    });
  };

  const density = mobile ? 0.78 : 1.0;

  if (isPillars) {
    // 1. Lush ionized teal & sapphire O-star backdrop cloud (kept translucent so dark trunks pop sharply)
    const bgCount = Math.round(125 * density);
    for (let i = 0; i < bgCount; i++) {
      const ang = rng() * Math.PI * 2;
      const rad = Math.pow(rng(), 0.72) * r * 1.52;
      const x = Math.cos(ang) * rad * 1.12;
      const y = Math.sin(ang) * rad * 0.96 + r * 0.1;
      const z = -r * (0.38 + rng() * 0.55);
      const col = cTeal.clone().lerp(cSteelBlue, rng() * 0.72).lerp(cGold, y > r * 0.3 && rng() > 0.76 ? 0.25 : 0);
      pushPuff(cloudRecs, x, y, z, col, r * (0.82 + rng() * 0.78), 0.055 + rng() * 0.04);
    }

    // 2. Three clearly separated iconic Eagle Nebula dust pillars ("Elephant Trunks")
    const pillars = [
      { bx: -r * 0.66, bz: r * 0.12, h: r * 1.68, baseW: r * 0.26, tilt: 0.13 },
      { bx: -r * 0.02, bz: -r * 0.06, h: r * 1.28, baseW: r * 0.22, tilt: -0.02 },
      { bx: r * 0.58, bz: r * 0.1, h: r * 0.88, baseW: r * 0.19, tilt: -0.13 },
    ];
    for (let pIdx = 0; pIdx < pillars.length; pIdx++) {
      const pl = pillars[pIdx];
      // Dense smoky dark-brown dust trunk silhouettes (renderOrder = 1)
      const dSteps = Math.round((pIdx === 0 ? 44 : 32) * density);
      for (let i = 0; i < dSteps; i++) {
        const t = i / Math.max(1, dSteps - 1);
        const sway = Math.sin(t * 4.5 + pIdx * 1.8) * r * 0.06 + t * pl.tilt * r * 0.5;
        const radW = pl.baseW * (1.0 - t * 0.52);
        const px = pl.bx + sway + (rng() - 0.5) * radW * 0.36;
        const py = t * pl.h - r * 0.82;
        const pz = pl.bz + (rng() - 0.5) * radW * 0.28;
        pushPuff(
          dustRecs,
          px,
          py,
          pz,
          cDarkDust.clone().lerp(cWarmDust, 0.18 + rng() * 0.5),
          r * (0.31 + (1 - t) * 0.2),
          0.62 + rng() * 0.18,
          undefined,
          0.005
        );
      }

      // Soft outer amber-teal back-glow wrapping behind the trunks (renderOrder = 0)
      const gSteps = Math.round((pIdx === 0 ? 78 : pIdx === 1 ? 58 : 44) * density);
      for (let i = 0; i < gSteps; i++) {
        const t = Math.pow(rng(), 0.72);
        const sway = Math.sin(t * 4.5 + pIdx * 1.8) * r * 0.06 + t * pl.tilt * r * 0.5;
        const radW = pl.baseW * (1.08 - t * 0.42);
        const ang = rng() * Math.PI * 2;
        const edge = 0.88 + rng() * 0.55;
        const px = pl.bx + sway + Math.cos(ang) * radW * edge;
        const py = t * pl.h - r * 0.82;
        const pz = pl.bz + Math.sin(ang) * radW * edge * 0.75 - r * 0.1;
        const crestGlow = t > 0.76;
        const col = crestGlow
          ? cGold.clone().lerp(cHot, rng() * 0.35)
          : t > 0.36
          ? cAmber.clone().lerp(cGold, rng() * 0.42)
          : cAmber.clone().lerp(cTeal, rng() * 0.42);
        pushPuff(
          cloudRecs,
          px,
          py,
          pz,
          col,
          r * (0.32 + rng() * 0.28),
          crestGlow ? 0.1 + rng() * 0.05 : 0.06 + rng() * 0.04
        );
      }

      // Crisp photo-evaporating golden rims strictly along outer left/right edges & pillar tops (renderOrder = 2)
      const rimSteps = Math.round((pIdx === 0 ? 36 : pIdx === 1 ? 26 : 20) * density);
      for (let i = 0; i < rimSteps; i++) {
        const t = Math.pow(rng(), 0.78);
        const sway = Math.sin(t * 4.5 + pIdx * 1.8) * r * 0.06 + t * pl.tilt * r * 0.5;
        const radW = pl.baseW * (1.0 - t * 0.5);
        const crestGlow = t > 0.8;
        const side = rng() > 0.5 ? 1 : -1;
        const px = pl.bx + sway + (crestGlow ? (rng() - 0.5) * radW * 0.8 : side * radW * (0.9 + rng() * 0.22));
        const py = t * pl.h - r * 0.82 + (crestGlow ? r * 0.04 : 0);
        const pz = pl.bz + (rng() - 0.5) * r * 0.06;
        pushPuff(
          filRecs,
          px,
          py,
          pz,
          crestGlow ? cGold.clone().lerp(cHot, 0.3) : cAmber.clone().lerp(cGold, 0.55),
          r * (0.28 + rng() * 0.18),
          crestGlow ? 0.14 : 0.095,
          crestGlow ? (rng() - 0.5) * 0.5 : Math.PI / 2 + (rng() - 0.5) * 0.35,
          0.004
        );
      }
    }

    // Delicate pinpoint newborn stars (JWST amber/ice-blue specks, never oversized blobs)
    const sCount = Math.round(42 * density);
    const sPos = new Float32Array(sCount * 3);
    const sCol = new Float32Array(sCount * 3);
    for (let i = 0; i < sCount; i++) {
      const pl = pillars[i % 3];
      const t = rng() > 0.35 ? 0.62 + rng() * 0.48 : rng();
      sPos[i * 3] = pl.bx + (rng() - 0.5) * r * 1.1;
      sPos[i * 3 + 1] = t * pl.h - r * 0.72 + (rng() - 0.5) * r * 0.25;
      sPos[i * 3 + 2] = pl.bz + (rng() - 0.5) * r * 0.75;
      const sc = rng() > 0.65 ? new THREE.Color('#ffd39e') : new THREE.Color('#d8eeff');
      sCol[i * 3] = sc.r;
      sCol[i * 3 + 1] = sc.g;
      sCol[i * 3 + 2] = sc.b;
    }
    const stGeo = trackGeo(bag, new THREE.BufferGeometry());
    stGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
    stGeo.setAttribute('color', new THREE.BufferAttribute(sCol, 3));
    const stMat = trackMat(
      bag,
      new THREE.PointsMaterial({
        map: getStarSparkleTexture(),
        vertexColors: true,
        size: r * 0.11,
        transparent: true,
        opacity: 0.88,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    const stPts = new THREE.Points(stGeo, stMat);
    stPts.renderOrder = 3;
    contentGroup.add(stPts);
  } else if (isCarina) {
    // JWST "Cosmic Cliffs": radiant diagonal sapphire-teal nebula sea crashing onto golden-copper dust cliffs!
    const count = Math.round(240 * density);
    for (let i = 0; i < count; i++) {
      const u = rng() * 2 - 1;
      const ridgeY = -r * 0.1 + Math.sin(u * 2.5 + 0.5) * r * 0.24 + u * r * 0.15;
      const x = u * r * 1.32;
      const z = (rng() - 0.5) * r * 0.7;
      const isUpper = i < count * 0.52;
      if (isUpper) {
        const hFrac = Math.pow(rng(), 0.78);
        const y = ridgeY + hFrac * r * 1.05;
        const col = cSteelBlue.clone().lerp(cTeal, rng() * 0.72).lerp(cIceCyan, hFrac < 0.25 ? 0.3 : 0);
        pushPuff(cloudRecs, x, y, z - r * 0.12, col, r * (0.64 + rng() * 0.72), 0.08 + rng() * 0.06);
      } else {
        const dFrac = Math.pow(rng(), 0.72);
        const y = ridgeY - dFrac * r * 0.78;
        const isCrest = dFrac < 0.18;
        const col = isCrest
          ? cGold.clone().lerp(cHot, 0.3)
          : cAmber.clone().lerp(cCrimson, Math.min(1, dFrac * 1.25));
        pushPuff(cloudRecs, x, y, z, col, r * (0.44 + rng() * 0.52), isCrest ? 0.13 + rng() * 0.06 : 0.09 + rng() * 0.06);
        if (isCrest || rng() > 0.65) {
          pushPuff(
            filRecs,
            x,
            ridgeY + (isCrest ? r * 0.04 : -dFrac * r * 0.5),
            z + r * 0.06,
            isCrest ? cGold : cAmber,
            r * (0.46 + rng() * 0.34),
            isCrest ? 0.16 : 0.1,
            0.15 + (rng() - 0.5) * 0.35
          );
        }
      }
    }
    // Dark smoky cliff base silhouette
    const dCount = Math.round(52 * density);
    for (let i = 0; i < dCount; i++) {
      const u = rng() * 2 - 1;
      const ridgeY = -r * 0.14 + Math.sin(u * 2.5 + 0.5) * r * 0.24 + u * r * 0.15;
      const x = u * r * 1.28;
      const y = ridgeY - r * (0.14 + rng() * 0.52);
      const z = (rng() - 0.5) * r * 0.42;
      pushPuff(
        dustRecs,
        x,
        y,
        z,
        cDarkDust.clone().lerp(cWarmDust, 0.3 + rng() * 0.42),
        r * (0.48 + rng() * 0.36),
        0.52 + rng() * 0.18,
        undefined,
        0.006
      );
    }
    // Crisp delicate newborn blue-white stars above the ridge
    const sCount = Math.round(46 * density);
    const sPos = new Float32Array(sCount * 3);
    for (let i = 0; i < sCount; i++) {
      const u = rng() * 2 - 1;
      const ridgeY = -r * 0.06 + Math.sin(u * 2.5 + 0.5) * r * 0.24 + u * r * 0.15;
      sPos[i * 3] = u * r * 1.24;
      sPos[i * 3 + 1] = ridgeY + rng() * r * 0.92;
      sPos[i * 3 + 2] = (rng() - 0.5) * r * 0.65;
    }
    const stGeo = trackGeo(bag, new THREE.BufferGeometry());
    stGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
    const stMat = trackMat(
      bag,
      new THREE.PointsMaterial({
        map: getStarSparkleTexture(),
        color: new THREE.Color('#e2f2ff'),
        size: r * 0.12,
        transparent: true,
        opacity: 0.88,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    const stPts = new THREE.Points(stGeo, stMat);
    stPts.renderOrder = 3;
    contentGroup.add(stPts);
  } else if (isOrion) {
    // M42 Orion Nebula: sculpted glowing rose-crimson wings wrapping a translucent cyan Trapezium heart!
    const count = Math.round(230 * density);
    for (let i = 0; i < count; i++) {
      const ang = rng() * Math.PI * 2;
      const radNorm = Math.pow(rng(), 0.64);
      const wing = 1.0 + 0.34 * Math.sin(ang * 2.0 - 0.5);
      const rr = r * radNorm * wing;
      const isCore = radNorm < 0.36;
      const isMid = radNorm >= 0.36 && radNorm < 0.65;
      const x = Math.cos(ang) * rr * 1.18;
      const y = Math.sin(ang) * rr * 0.92;
      const z = -rr * 0.34 + (rng() - 0.5) * r * 0.38;
      const col = isCore
        ? cTeal.clone().lerp(cIceCyan, rng() * 0.62)
        : isMid
        ? cTeal.clone().lerp(cRose, rng() * 0.72)
        : cRose.clone().lerp(cCrimson, rng() * 0.64).lerp(cGold, rng() > 0.72 ? 0.32 : 0);
      pushPuff(
        cloudRecs,
        x,
        y,
        z,
        col,
        r * (isCore ? 0.44 + rng() * 0.3 : 0.54 + rng() * 0.56),
        isCore ? 0.05 + rng() * 0.035 : isMid ? 0.065 + rng() * 0.045 : 0.075 + rng() * 0.05
      );
      if (!isCore && rng() > 0.5) {
        pushPuff(filRecs, x, y, z + r * 0.05, col.clone().lerp(cGold, 0.2), r * (0.52 + rng() * 0.34), 0.09, ang + Math.PI / 2);
      }
    }
    // Warm dark dust veil tucked along Orion's outer right edge ("Fish Mouth"), clear of the Trapezium stars
    const dCount = Math.round(28 * density);
    for (let i = 0; i < dCount; i++) {
      const t = rng();
      const x = r * (0.34 + t * 0.72);
      const y = r * (0.04 + Math.sin(t * 3.1) * 0.14 + (rng() - 0.5) * 0.16);
      const z = r * (0.14 + rng() * 0.22);
      pushPuff(
        dustRecs,
        x,
        y,
        z,
        cDarkDust.clone().lerp(cWarmDust, 0.38),
        r * (0.3 + rng() * 0.24),
        0.44 + rng() * 0.16,
        undefined,
        0.006
      );
    }
    // Crisp Trapezium Cluster pinpoint jewels clearly visible inside the glowing cyan bowl
    const trapCoords = [
      [0, 0.03 * r, 0.08 * r],
      [0.09 * r, -0.05 * r, 0.11 * r],
      [-0.08 * r, -0.06 * r, 0.07 * r],
      [0.03 * r, 0.1 * r, 0.04 * r],
    ];
    for (const [tx, ty, tz] of trapCoords) {
      const sp = new THREE.Sprite(
        trackMat(
          bag,
          new THREE.SpriteMaterial({
            map: getStarSparkleTexture(),
            color: new THREE.Color('#eef7ff'),
            transparent: true,
            opacity: 0.94,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
          })
        )
      );
      sp.position.set(tx, ty, tz);
      sp.scale.setScalar(r * 0.18);
      sp.renderOrder = 3;
      contentGroup.add(sp);
    }
  } else if (isRing) {
    // M57 Ring Nebula & Helix ("Eye of God"): translucent concentric cyan → gold → crimson bands + radial knots!
    const torusTiltX = isHelix ? 0.56 : 0.68;
    const torusTiltZ = isHelix ? -0.15 : 0.2;
    const sinTilt = Math.sin(torusTiltX);
    const torusGroup = new THREE.Group();
    torusGroup.rotation.x = torusTiltX;
    torusGroup.rotation.z = torusTiltZ;
    contentGroup.add(torusGroup);

    const localClouds: PuffRecord[] = [];
    const localFils: PuffRecord[] = [];
    const ringCount = Math.round((isHelix ? 250 : 220) * density);

    for (let i = 0; i < ringCount; i++) {
      const ang = rng() * Math.PI * 2;
      const layer = rng();
      let ringR = 0;
      let col: THREE.Color;
      let alpha = 0.05;
      let size = r * 0.4;
      if (layer < 0.3) {
        ringR = r * (0.1 + rng() * 0.36);
        col = cSteelBlue.clone().lerp(cIceCyan, rng() * 0.55).lerp(cTeal, 0.35);
        alpha = 0.042 + rng() * 0.032;
        size = r * (0.46 + rng() * 0.34);
      } else if (layer < 0.68) {
        ringR = r * (0.5 + (rng() - 0.5) * 0.22);
        col = cTeal.clone().lerp(cAmber, 0.38 + rng() * 0.42).lerp(cGold, rng() * 0.32);
        alpha = 0.048 + rng() * 0.036;
        size = r * (0.36 + rng() * 0.3);
      } else {
        ringR = r * (0.7 + rng() * 0.26);
        col = cAmber.clone().lerp(cCrimson, 0.42 + rng() * 0.54);
        alpha = 0.058 + rng() * 0.042;
        size = r * (0.42 + rng() * 0.32);
      }
      const x = Math.cos(ang) * ringR;
      const z = Math.sin(ang) * ringR;
      const y = (rng() - 0.5) * r * (layer < 0.3 ? 0.26 : 0.16);
      pushPuff(localClouds, x, y, z, col, size, alpha, undefined, 0.01);
      if (layer >= 0.44 && rng() > 0.46) {
        // Foreshortened tangent angle matches screen ellipse so filaments weave a silky lacy ring
        const tangentRot = Math.atan2(Math.cos(ang) * sinTilt, Math.sin(ang)) + torusTiltZ;
        pushPuff(
          localFils,
          x,
          y,
          z,
          col.clone().lerp(cGold, 0.18),
          r * (0.36 + rng() * 0.24),
          0.075 + rng() * 0.035,
          tangentRot,
          0.005
        );
      }
    }

    // Delicate radial cometary knot gas wisps pointing outward inside Helix ("Eye of God")
    if (isHelix) {
      const knots = 28;
      for (let k = 0; k < knots; k++) {
        const a = (k / knots) * Math.PI * 2 + (rng() - 0.5) * 0.14;
        const kr = r * (0.48 + rng() * 0.14);
        const radialRot = Math.atan2(-Math.sin(a) * sinTilt, Math.cos(a)) + torusTiltZ;
        pushPuff(
          localFils,
          Math.cos(a) * kr,
          (rng() - 0.5) * r * 0.04,
          Math.sin(a) * kr,
          cGold.clone().lerp(cAmber, 0.48),
          r * 0.24,
          0.14,
          radialRot,
          0.002
        );
      }
    }

    const torusMat = makeRotatedGasMaterial(bag, getNebulaPuffTexture(), mobile ? 112 : 168, false, 1.55);
    torusMat.uniforms.uOpacity.value = 1.9;
    const torusFilMat = makeRotatedGasMaterial(bag, getNebulaFilamentTexture(), mobile ? 92 : 138, false, 1.65);
    torusFilMat.uniforms.uOpacity.value = 1.85;
    animatedMats.push(torusMat, torusFilMat);
    torusGroup.add(buildPointsFromRecords(bag, localClouds, torusMat, 1));
    torusGroup.add(buildPointsFromRecords(bag, localFils, torusFilMat, 2));

    // Crisp central white dwarf pinpoint jewel inside translucent iris
    const wdSprite = new THREE.Sprite(
      trackMat(
        bag,
        new THREE.SpriteMaterial({
          map: getStarSparkleTexture(),
          color: new THREE.Color('#eef9ff'),
          transparent: true,
          opacity: 0.94,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        })
      )
    );
    wdSprite.scale.setScalar(r * 0.27);
    wdSprite.renderOrder = 3;
    contentGroup.add(wdSprite);
  } else if (isCrab || isSupernova) {
    const isTycho = node.id === 'sn-1572';
    const isKepler = node.id === 'sn-1604';
    // Crab Pulsar-Wind Nebula & Supernova Remnants: each remnant has its true Chandra/Hubble silhouette!
    if (isTycho) {
      // Tycho SN 1572: nearly spherical clumpy molten-orange bubble framed by a razor-thin scalloped icy-blue X-ray shock shell!
      const count = Math.round(240 * density);
      for (let i = 0; i < count; i++) {
        const th = rng() * Math.PI * 2;
        const u = rng() * 2 - 1;
        const s = Math.sqrt(Math.max(0, 1 - u * u));
        const isRim = i > count * 0.62;
        const bump = 1.0 + 0.08 * Math.sin(th * 9.0 + u * 8.0) + 0.05 * Math.cos(th * 15.0 - u * 6.0);
        const rad = r * (isRim ? 0.94 + rng() * 0.1 : 0.16 + Math.pow(rng(), 0.55) * 0.72) * bump;
        const col = isRim
          ? cIceCyan.clone().lerp(cSteelBlue, rng() * 0.55)
          : cAmber.clone().lerp(cCrimson, rng() * 0.52).lerp(cGold, rng() > 0.72 ? 0.35 : 0);
        pushPuff(
          cloudRecs,
          Math.cos(th) * s * rad,
          u * rad,
          Math.sin(th) * s * rad,
          col,
          r * (isRim ? 0.24 + rng() * 0.12 : 0.34 + rng() * 0.24),
          isRim ? 0.095 : 0.065 + rng() * 0.035
        );
      }
      // Crisp outer X-ray shock rim filaments
      for (let f = 0; f < 48; f++) {
        const a = (f / 48) * Math.PI * 2;
        const rad = r * (1.0 + 0.05 * Math.sin(a * 9.0));
        pushPuff(filRecs, Math.cos(a) * rad, Math.sin(a) * rad, (rng() - 0.5) * r * 0.18, cIceCyan, r * 0.26, 0.12, a + Math.PI / 2, 0.002);
      }
    } else if (isKepler) {
      // Kepler SN 1604: asymmetric bowed leading shock wave (bright golden-crimson northern bow + smoky wispy tail!)
      const count = Math.round(230 * density);
      for (let i = 0; i < count; i++) {
        const th = rng() * Math.PI * 2;
        const u = rng() * 2 - 1;
        const s = Math.sqrt(Math.max(0, 1 - u * u));
        const bt = Math.max(0, Math.min(1, (u + 0.3) / 1.1));
        const bow = 0.72 + 0.44 * (bt * bt * (3 - 2 * bt));
        const rad = r * (0.48 + rng() * 0.48) * bow;
        const isLeading = u > 0.25;
        const col = isLeading
          ? cGold.clone().lerp(cAmber, rng() * 0.55).lerp(cCrimson, rng() * 0.3)
          : cSteelBlue.clone().lerp(cTeal, rng() * 0.45).lerp(cCrimson, rng() * 0.4);
        pushPuff(
          cloudRecs,
          Math.cos(th) * s * rad * 1.15,
          u * rad * 0.96,
          Math.sin(th) * s * rad,
          col,
          r * (0.34 + rng() * 0.3),
          isLeading ? 0.08 + rng() * 0.04 : 0.05 + rng() * 0.03
        );
      }
      // Dramatic glowing bow-shock arc crowning the leading side
      for (let f = 0; f < 42; f++) {
        const t = f / 41;
        const a = Math.PI * 0.15 + t * Math.PI * 0.7;
        const rad = r * 1.08;
        pushPuff(
          filRecs,
          Math.cos(a) * rad * 1.18,
          Math.sin(a) * rad * 0.98,
          (rng() - 0.5) * r * 0.22,
          cGold.clone().lerp(cAmber, 0.35),
          r * (0.24 + Math.sin(t * Math.PI) * 0.14),
          0.14,
          a + Math.PI / 2,
          0.002
        );
      }
    } else {
      const count = Math.round((isCrab ? 250 : 215) * density);
      for (let i = 0; i < count; i++) {
        const th = rng() * Math.PI * 2;
        const u = rng() * 2 - 1;
        const s = Math.sqrt(Math.max(0, 1 - u * u));
        const isCore = isCrab ? i < count * 0.4 : i < count * 0.25;
        const lobe = 1.0 + 0.26 * Math.sin(th * 3.0 + u * 3.5);
        const rad = r * (isCore ? 0.08 + Math.pow(rng(), 0.72) * 0.48 : 0.46 + rng() * 0.5) * lobe;
        const x = Math.cos(th) * s * rad * (isCrab ? 1.24 : 1.0);
        const y = u * rad * 0.88;
        const z = Math.sin(th) * s * rad * (isCrab ? 0.96 : 1.0);
        const col = isCrab
          ? isCore
            ? cSteelBlue.clone().lerp(cIceCyan, rng() * 0.52)
            : cAmber.clone().lerp(cCrimson, rng() * 0.65)
          : isCore
          ? cAmber.clone().lerp(cGold, rng() * 0.52)
          : i % 3 === 0
          ? cSteelBlue.clone().lerp(cTeal, rng() * 0.45)
          : cPrimary.clone().lerp(cSecondary, rng() * 0.65);
        pushPuff(
          cloudRecs,
          x,
          y,
          z,
          col,
          r * (isCore ? 0.48 + rng() * 0.34 : 0.42 + rng() * 0.38),
          isCore ? 0.042 + rng() * 0.028 : 0.055 + rng() * 0.038
        );
      }

      // Crisp lacy filament ribbons weaving an organic web across the shell
      const arcCount = Math.round((isCrab ? 22 : 16) * density);
      for (let f = 0; f < arcCount; f++) {
        let th = rng() * Math.PI * 2;
        let ph = Math.acos(2 * rng() - 1);
        const baseRad = r * (0.48 + rng() * 0.44);
        const dTh = (rng() - 0.5) * 0.22;
        const dPh = (rng() - 0.5) * 0.16;
        const fCol = isCrab
          ? f % 3 === 0 ? cTeal : cAmber.clone().lerp(cCrimson, rng() * 0.58)
          : f % 2 === 0 ? cSteelBlue.clone().lerp(cIceCyan, 0.32) : cAmber.clone().lerp(cGold, 0.32);
        for (let s = 0; s < 12; s++) {
          const t = s / 11;
          th += dTh + Math.sin(t * 6.0 + f) * 0.1;
          ph += dPh + Math.cos(t * 5.0 + f * 1.4) * 0.08;
          const rad = baseRad * (0.78 + Math.sin(t * Math.PI) * 0.32);
          pushPuff(
            filRecs,
            rad * Math.sin(ph) * Math.cos(th) * (isCrab ? 1.22 : 1.0),
            rad * Math.cos(ph) * 0.86,
            rad * Math.sin(ph) * Math.sin(th) * (isCrab ? 0.96 : 1.0),
            fCol,
            r * (0.2 + Math.sin(t * Math.PI) * 0.14),
            0.085 + Math.sin(t * Math.PI) * 0.05,
            th,
            0.008
          );
        }
      }
    }

    // SN 1987A iconic glowing pearl necklace + silky tangent-aligned hourglass halos
    if (node.id === 'sn-1987a') {
      const tiltX = 0.52;
      const tiltZ = -0.18;
      const sinTilt = Math.sin(tiltX);
      const pearlGroup = new THREE.Group();
      pearlGroup.rotation.x = tiltX;
      pearlGroup.rotation.z = tiltZ;
      contentGroup.add(pearlGroup);

      const pearlCount = 28;
      const pPos = new Float32Array(pearlCount * 3);
      for (let i = 0; i < pearlCount; i++) {
        const a = (i / pearlCount) * Math.PI * 2;
        pPos[i * 3] = Math.cos(a) * r * 1.06;
        pPos[i * 3 + 1] = (rng() - 0.5) * r * 0.03;
        pPos[i * 3 + 2] = Math.sin(a) * r * 1.06;
      }
      const pGeo = trackGeo(bag, new THREE.BufferGeometry());
      pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
      const pMat = trackMat(
        bag,
        new THREE.PointsMaterial({
          map: getGlowTexture(),
          color: new THREE.Color('#ffdca6'),
          size: r * 0.17,
          transparent: true,
          opacity: 0.9,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        })
      );
      pearlGroup.add(new THREE.Points(pGeo, pMat));

      // Silky continuous hourglass rings (exact foreshortened tangent alignment eliminates tick marks!)
      const hgRecs: PuffRecord[] = [];
      const hgSteps = 72;
      for (const yOff of [-r * 0.68, r * 0.68]) {
        for (let i = 0; i < hgSteps; i++) {
          const a = (i / hgSteps) * Math.PI * 2;
          const tangentRot = Math.atan2(Math.cos(a) * sinTilt, Math.sin(a)) + tiltZ;
          pushPuff(
            hgRecs,
            Math.cos(a) * r * 1.28,
            yOff,
            Math.sin(a) * r * 1.28,
            cIceCyan.clone().lerp(cAmber, 0.28),
            r * 0.26,
            0.075,
            tangentRot,
            0.002
          );
        }
      }
      const hgMat = makeRotatedGasMaterial(bag, getNebulaFilamentTexture(), mobile ? 68 : 102, false, 1.15);
      hgMat.uniforms.uOpacity.value = 1.75;
      animatedMats.push(hgMat);
      pearlGroup.add(buildPointsFromRecords(bag, hgRecs, hgMat, 2));
    }

    // Crisp Crab Pulsar pinpoint heart
    if (isCrab) {
      const sp = new THREE.Sprite(
        trackMat(
          bag,
          new THREE.SpriteMaterial({
            map: getStarSparkleTexture(),
            color: new THREE.Color('#cdeeff'),
            transparent: true,
            opacity: 0.94,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
          })
        )
      );
      sp.scale.setScalar(r * 0.26);
      sp.renderOrder = 3;
      contentGroup.add(sp);
    }
  } else {
    const count = Math.round(180 * density);
    for (let i = 0; i < count; i++) {
      const th = rng() * Math.PI * 2;
      const u = rng() * 2 - 1;
      const s = Math.sqrt(Math.max(0, 1 - u * u));
      const rad = r * (0.14 + Math.pow(rng(), 0.56) * 0.94);
      const col = cPrimary.clone().lerp(cSecondary, rng());
      pushPuff(cloudRecs, Math.cos(th) * s * rad, u * rad * 0.85, Math.sin(th) * s * rad, col, r * (0.52 + rng() * 0.48), 0.07 + rng() * 0.05);
    }
  }

  // Layer order: ionized gas backdrop (0) -> dark smoky dust silhouettes (1) -> glowing golden rims & wispy filaments (2) -> sparkling pinpoint stars (3)
  if (cloudRecs.length > 0) {
    const cloudMat = makeRotatedGasMaterial(bag, getNebulaPuffTexture(), mobile ? 124 : 184, false, 1.65);
    cloudMat.uniforms.uOpacity.value = 1.95;
    animatedMats.push(cloudMat);
    contentGroup.add(buildPointsFromRecords(bag, cloudRecs, cloudMat, 0));
  }
  if (dustRecs.length > 0) {
    const dustMat = makeRotatedGasMaterial(bag, getNebulaPuffTexture(), mobile ? 116 : 174, true, 1.0);
    animatedMats.push(dustMat);
    contentGroup.add(buildPointsFromRecords(bag, dustRecs, dustMat, 1));
  }
  if (filRecs.length > 0) {
    const filMat = makeRotatedGasMaterial(bag, getNebulaFilamentTexture(), mobile ? 92 : 138, false, 1.72);
    filMat.uniforms.uOpacity.value = 1.9;
    animatedMats.push(filMat);
    contentGroup.add(buildPointsFromRecords(bag, filRecs, filMat, 2));
  }

  // Soft wide ambient halo behind nebula (subtle depth anchor in zoom-out)
  addGlowSprite(bag, group, cPrimary.clone().lerp(cGold, 0.3), r * 2.25, isRing ? 0.16 : 0.22, -1);

  return {
    group,
    update: (elapsed: number) => {
      contentGroup.rotation.y = elapsed * (isPillars || isCarina ? 0.01 : 0.022);
      for (let i = 0; i < animatedMats.length; i++) {
        animatedMats[i].uniforms.uTime.value = elapsed;
      }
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
        uBrightness: { value: isQuasar ? 1.8 : 1.55 },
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
        uBrightness: { value: isQuasar ? 1.38 : 1.25 },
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
  const r = node.displayRadius;

  // 1. TRUE DORMANT BLACK HOLES (Gaia BH1, BH3, BH21): NO flaming accretion disk!
  // Pitch-black shadow + razor-thin golden Einstein lensing ring + orbiting companion star!
  if (node.id === 'gaia-bh1' || node.id === 'gaia-bh3' || node.id === 'gaia-bh21') {
    const group = new THREE.Group();
    const isBH3 = node.id === 'gaia-bh3';
    const isBH21 = node.id === 'gaia-bh21';

    // Pitch-black Event Horizon
    const hMesh = new THREE.Mesh(
      trackGeo(bag, new THREE.SphereGeometry(r, 56, 48)),
      trackMat(bag, new THREE.MeshBasicMaterial({ color: 0x000000 }))
    );
    hMesh.renderOrder = 2;
    group.add(hMesh);

    // Crisp hairline Einstein lensing ring
    const lensCol = isBH3 ? '#9cd4ff' : isBH21 ? '#f5b864' : '#e8cb86';
    const lensMat = trackMat(
      bag,
      new THREE.ShaderMaterial({
        uniforms: { uCol: { value: new THREE.Color(lensCol) } },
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
          uniform vec3 uCol;
          varying vec3 vN;
          varying vec3 vV;
          void main() {
            float ndv = clamp(abs(dot(normalize(vN), normalize(vV))), 0.0, 1.0);
            float rim = pow(max(1.0 - ndv, 0.0001), 10.0);
            float halo = pow(max(1.0 - ndv, 0.0001), 3.4) * 0.22;
            vec3 col = mix(uCol, vec3(1.0, 0.96, 0.88), rim) * (rim * 1.45 + halo);
            gl_FragColor = vec4(col, clamp(rim + halo, 0.0, 1.0));
          }
        `,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    const lensSphere = new THREE.Mesh(trackGeo(bag, new THREE.SphereGeometry(r * 1.08, 56, 48)), lensMat);
    lensSphere.renderOrder = 3;
    group.add(lensSphere);

    // Curved faint bent-background-starlight Einstein arcs
    const arcCount = 3;
    for (let i = 0; i < arcCount; i++) {
      const a = i * 2.1 + 0.35;
      const arc = new THREE.Mesh(
        trackGeo(bag, new THREE.TorusGeometry(r * (1.28 + i * 0.14), r * 0.014, 8, 48, Math.PI * 0.55)),
        trackMat(bag, new THREE.MeshBasicMaterial({ color: new THREE.Color(lensCol), transparent: true, opacity: 0.35 - i * 0.08, depthWrite: false, blending: THREE.AdditiveBlending }))
      );
      arc.rotation.z = a;
      arc.rotation.x = 0.25 * (i - 1);
      group.add(arc);
    }

    // Companion star orbiting the invisible dark black hole (what Gaia actually measured!)
    const orbitGroup = new THREE.Group();
    orbitGroup.rotation.x = isBH3 ? 0.55 : isBH21 ? 0.32 : 0.42;
    orbitGroup.rotation.z = isBH3 ? -0.22 : 0.18;
    group.add(orbitGroup);

    const rx = r * (isBH3 ? 3.2 : isBH21 ? 2.75 : 2.95);
    const rz = r * (isBH3 ? 2.1 : isBH21 ? 2.3 : 2.45);
    const oPts: THREE.Vector3[] = [];
    for (let i = 0; i < 96; i++) {
      const t = (i / 96) * Math.PI * 2;
      oPts.push(new THREE.Vector3(Math.cos(t) * rx, 0, Math.sin(t) * rz));
    }
    orbitGroup.add(
      new THREE.LineLoop(
        trackGeo(bag, new THREE.BufferGeometry().setFromPoints(oPts)),
        trackMat(bag, new THREE.LineBasicMaterial({ color: new THREE.Color(lensCol), transparent: true, opacity: 0.28 }))
      )
    );

    const starCol = isBH3 ? '#ffe6a8' : isBH21 ? '#ff9d52' : '#fff0c8';
    const compR = r * (isBH3 ? 0.44 : 0.32);
    const comp = new THREE.Mesh(
      trackGeo(bag, new THREE.SphereGeometry(compR, 28, 20)),
      trackMat(bag, new THREE.MeshBasicMaterial({ color: new THREE.Color(starCol) }))
    );
    orbitGroup.add(comp);
    addGlowSprite(bag, comp, new THREE.Color(starCol), compR * 5.8, 0.85, 1);

    return {
      group,
      update: (elapsed: number) => {
        const a = 0.72 + elapsed * (isBH3 ? 0.26 : 0.42);
        comp.position.set(Math.cos(a) * rx, 0, Math.sin(a) * rz);
      },
      dispose: () => disposeBag(bag),
    };
  }

  // 2. TRIPLE BLACK HOLE (J0148+0536): 3 black holes + swirling golden circumbinary bridge!
  if (node.archetype === 'triple-bh') {
    const group = new THREE.Group();
    const primary = buildSingleBlackHole(bag, r * 0.42, node.color, node.secondaryColor, true, false);
    const compA = buildSingleBlackHole(bag, r * 0.24, '#f0a85a', '#ffe3b2', false, false);
    const compB = buildSingleBlackHole(bag, r * 0.2, '#78b4e6', '#e6f2ff', false, false);
    group.add(primary.group, compA.group, compB.group);

    // Swirling golden tidal spiral arms linking the triple system
    const spiralN = 240;
    const spPos = new Float32Array(spiralN * 3);
    const spCol = new Float32Array(spiralN * 3);
    const c1 = new THREE.Color('#ffcf78');
    const c2 = new THREE.Color('#6fb4ee');
    for (let i = 0; i < spiralN; i++) {
      const arm = i % 2;
      const t = i / spiralN;
      const ang = arm * Math.PI + t * Math.PI * 3.8;
      const rad = r * (0.65 + t * 1.65);
      spPos[i * 3] = Math.cos(ang) * rad;
      spPos[i * 3 + 1] = Math.sin(ang * 2.0) * r * 0.08;
      spPos[i * 3 + 2] = Math.sin(ang) * rad;
      const c = c1.clone().lerp(c2, arm * 0.55 + t * 0.3);
      spCol[i * 3] = c.r;
      spCol[i * 3 + 1] = c.g;
      spCol[i * 3 + 2] = c.b;
    }
    const spGeo = trackGeo(bag, new THREE.BufferGeometry());
    spGeo.setAttribute('position', new THREE.BufferAttribute(spPos, 3));
    spGeo.setAttribute('color', new THREE.BufferAttribute(spCol, 3));
    const spiralBridge = new THREE.Points(
      spGeo,
      trackMat(bag, new THREE.PointsMaterial({ map: getGlowTexture(), vertexColors: true, size: r * 0.22, transparent: true, opacity: 0.48, depthWrite: false, blending: THREE.AdditiveBlending }))
    );
    spiralBridge.rotation.x = 0.24;
    group.add(spiralBridge);

    return {
      group,
      update: (elapsed: number, _dt: number, cameraPos: THREE.Vector3) => {
        const a1 = elapsed * 0.48;
        const a2 = elapsed * 0.48 + Math.PI * 1.05;
        compA.group.position.set(Math.cos(a1) * r * 1.18, Math.sin(a1 * 0.7) * r * 0.18, Math.sin(a1) * r * 1.18);
        compB.group.position.set(Math.cos(a2) * r * 1.56, Math.cos(a2 * 0.5) * r * 0.26, Math.sin(a2) * r * 1.56);
        spiralBridge.rotation.y = elapsed * 0.18;
        updateBhArch(primary, elapsed, cameraPos);
        updateBhArch(compA, elapsed + 1.4, cameraPos);
        updateBhArch(compB, elapsed + 2.9, cameraPos);
      },
      dispose: () => disposeBag(bag),
    };
  }

  // 3. CYGNUS X-1, M87*, SAGITTARIUS A*, PHOENIX A, HOLMBERG 15A, TON 618
  const isQuasar = node.archetype === 'quasar';
  const isM87 = node.id === 'm87-star';
  const isSgrA = node.id === 'sagittarius-a';
  const isCyg = node.id === 'cygnus-x1';
  const isHolm = node.id === 'holmberg-15a';
  const isPhoenix = node.id === 'phoenix-a';
  const hasJets = node.archetype === 'active-bh' || isQuasar;
  const parts = buildSingleBlackHole(
    bag,
    r,
    isHolm ? '#9e4e24' : isPhoenix ? '#e06c42' : node.color,
    isM87 ? '#ffbe6a' : isQuasar ? '#d8ecff' : node.secondaryColor,
    hasJets && !isSgrA && !isHolm,
    isQuasar
  );

  // Subtle brightness tuning for ancient dim Holmberg 15A vs blazing TON 618
  if (isHolm) {
    parts.diskMat.uniforms.uBrightness.value = 0.52;
    parts.archMat.uniforms.uBrightness.value = 0.45;
  }

  // Cygnus X-1: boiling blue supergiant HDE 226868 + wispy glowing tidal accretion stream!
  let cygBridge: THREE.Points | null = null;
  let cygStarMat: THREE.ShaderMaterial | null = null;
  if (isCyg) {
    const compPos = new THREE.Vector3(r * 5.2, r * 0.9, -r * 0.6);
    cygStarMat = trackMat(
      bag,
      new THREE.ShaderMaterial({
        uniforms: { uTime: { value: 0 } },
        vertexShader: `varying vec3 vObjN; varying vec3 vWN; varying vec3 vVD; void main() { vObjN = normalize(position); vec4 wp = modelMatrix * vec4(position, 1.0); vWN = normalize(mat3(modelMatrix) * normal); vVD = normalize(cameraPosition - wp.xyz); gl_Position = projectionMatrix * viewMatrix * wp; }`,
        fragmentShader: `
          ${GLSL_NOISE_3D}
          uniform float uTime; varying vec3 vObjN; varying vec3 vWN; varying vec3 vVD;
          void main() {
            float n = fbm3(vObjN * 4.8 + vec3(uTime * 0.25, -uTime * 0.15, 0.0));
            float ndv = clamp(dot(normalize(vWN), normalize(vVD)), 0.0, 1.0);
            float limb = pow(max(ndv, 0.001), 0.52);
            vec3 col = mix(vec3(0.22, 0.52, 0.96), vec3(0.68, 0.88, 1.0), smoothstep(0.28, 0.78, n));
            col = mix(col, vec3(0.95, 0.98, 1.0), limb * 0.38);
            col *= (0.72 + limb * 0.4);
            gl_FragColor = vec4(col, 1.0);
          }
        `,
      })
    );
    const blueGiant = new THREE.Mesh(trackGeo(bag, new THREE.SphereGeometry(r * 1.48, 48, 36)), cygStarMat);
    blueGiant.position.copy(compPos);
    parts.group.add(blueGiant);
    addGlowSprite(bag, blueGiant, new THREE.Color('#5da8ff'), r * 5.8, 0.62, 0);

    // Tapered wispy cyan-to-gold gas ribbon feeding the X-ray disk
    const sRecs: PuffRecord[] = [];
    const sRng = mulberry32(hashString('cyg-siphon'));
    const cStart = new THREE.Color('#70beff');
    const cEnd = new THREE.Color('#ffc468');
    for (let i = 0; i < 42; i++) {
      const t = i / 41;
      const spread = r * (0.28 + (1 - t) * 0.42);
      const px = compPos.x * (1 - t) + Math.sin(t * Math.PI) * -r * 0.65 + (sRng() - 0.5) * spread;
      const py = compPos.y * (1 - t) * (1 - t) + Math.sin(t * Math.PI) * r * 0.9 + (sRng() - 0.5) * spread * 0.5;
      const pz = compPos.z * (1 - t) + Math.sin(t * Math.PI) * r * 0.95 + (sRng() - 0.5) * spread * 0.4;
      const c = cStart.clone().lerp(cEnd, t);
      sRecs.push({
        x: px,
        y: py,
        z: pz,
        r: c.r,
        g: c.g,
        b: c.b,
        size: r * (0.85 + (1 - t) * 0.55),
        alpha: 0.16 + t * 0.08,
        rot: t * 1.2 + (sRng() - 0.5) * 0.4,
        spin: 0.012,
      });
    }
    cygBridge = buildPointsFromRecords(bag, sRecs, makeRotatedGasMaterial(bag, getNebulaFilamentTexture(), 96, false, 1.15), 2);
    parts.group.add(cygBridge);
  }

  // Sagittarius A*: hairline tilted S-star orbital ellipses (S2, S0-102, S62!) + EHT bright knots
  const sStars: Array<{ mesh: THREE.Mesh; rx: number; rz: number; speed: number; phase: number; tilt: THREE.Group }> = [];
  if (isSgrA) {
    const configs = [
      { rx: 3.4, rz: 2.0, tx: 0.65, tz: 0.45, speed: 0.55, phase: 0.4 },
      { rx: 4.3, rz: 2.7, tx: -0.52, tz: -0.68, speed: 0.38, phase: 2.1 },
      { rx: 5.1, rz: 3.3, tx: 0.3, tz: -0.25, speed: 0.25, phase: 4.2 },
    ];
    for (const cfg of configs) {
      const tilt = new THREE.Group();
      tilt.rotation.set(cfg.tx, 0, cfg.tz);
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i < 72; i++) {
        const a = (i / 72) * Math.PI * 2;
        pts.push(new THREE.Vector3(Math.cos(a) * r * cfg.rx, 0, Math.sin(a) * r * cfg.rz));
      }
      tilt.add(
        new THREE.LineLoop(
          trackGeo(bag, new THREE.BufferGeometry().setFromPoints(pts)),
          trackMat(bag, new THREE.LineBasicMaterial({ color: new THREE.Color('#ffd392'), transparent: true, opacity: 0.24 }))
        )
      );
      const starDot = new THREE.Mesh(
        trackGeo(bag, new THREE.SphereGeometry(r * 0.14, 12, 10)),
        trackMat(bag, new THREE.MeshBasicMaterial({ color: new THREE.Color('#d8eeff') }))
      );
      tilt.add(starDot);
      addGlowSprite(bag, starDot, new THREE.Color('#9cd4ff'), r * 0.9, 0.85, 1);
      parts.group.add(tilt);
      sStars.push({ mesh: starDot, rx: r * cfg.rx, rz: r * cfg.rz, speed: cfg.speed, phase: cfg.phase, tilt });
    }
  }

  // Phoenix A: cluster-core cooling ruby-amber filament wisps radiating outward
  if (isPhoenix) {
    const fRecs: PuffRecord[] = [];
    const rng = mulberry32(hashString('phoenix-fil'));
    for (let f = 0; f < 10; f++) {
      const a = (f / 10) * Math.PI * 2;
      for (let s = 0; s < 5; s++) {
        const rad = r * (3.2 + s * 0.72);
        fRecs.push({
          x: Math.cos(a + s * 0.08) * rad,
          y: (rng() - 0.5) * r * 1.4,
          z: Math.sin(a + s * 0.08) * rad,
          r: 0.9,
          g: 0.34,
          b: 0.32,
          size: r * (1.2 - s * 0.12),
          alpha: 0.16,
          rot: a,
          spin: 0.01,
        });
      }
    }
    const fMat = makeRotatedGasMaterial(bag, getNebulaFilamentTexture(), 96, false, 0.85);
    parts.group.add(buildPointsFromRecords(bag, fRecs, fMat, 0));
  }

  return {
    group: parts.group,
    update: (elapsed: number, _dt: number, cameraPos: THREE.Vector3) => {
      updateBhArch(parts, elapsed, cameraPos);
      if (cygStarMat) cygStarMat.uniforms.uTime.value = elapsed;
      if (cygBridge) cygBridge.rotation.x = Math.sin(elapsed * 0.6) * 0.03;
      for (const s of sStars) {
        const a = s.phase + elapsed * s.speed;
        s.mesh.position.set(Math.cos(a) * s.rx, 0, Math.sin(a) * s.rz);
      }
    },
    dispose: () => disposeBag(bag),
  };
}

// ---------------------------------------------------------------------------
// 8. STAR SYSTEMS (Solar System mini-orrery, TRAPPIST-1 hab-zone, Alpha Centauri shader binary)
// ---------------------------------------------------------------------------

function buildStarSystem(node: UniverseNode, bag: DisposableBag): NodeVisual {
  const group = new THREE.Group();
  const r = node.displayRadius;

  if (node.archetype === 'solar-system') {
    // Crisp golden Solar System compass ring + central glowing Sun + 8 miniature tilted planet orbits!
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
        opacity: 0.34,
        depthWrite: false,
      })
    );
    group.add(new THREE.LineLoop(ringGeo, ringMat));
    const outerRing = new THREE.LineLoop(ringGeo, ringMat);
    outerRing.scale.set(1.22, 1, 1.22);
    group.add(outerRing);

    // Warm miniature glowing Sun core at center
    const miniSun = new THREE.Mesh(
      trackGeo(bag, new THREE.SphereGeometry(r * 0.095, 24, 18)),
      trackMat(bag, new THREE.MeshBasicMaterial({ color: new THREE.Color('#fff0c4') }))
    );
    group.add(miniSun);
    addGlowSprite(bag, miniSun, new THREE.Color('#ffbe58'), r * 0.72, 0.85, 0);

    // Delicate miniature orrery inside Solar System marker
    const miniPlanets: Array<{ mesh: THREE.Mesh; rad: number; spd: number; ph: number }> = [];
    const specs = [
      { rad: 0.22, col: '#9e9790', sz: 0.018, spd: 2.0 },
      { rad: 0.31, col: '#e2bd7e', sz: 0.024, spd: 1.5 },
      { rad: 0.41, col: '#4a98ea', sz: 0.026, spd: 1.15 },
      { rad: 0.51, col: '#d26a46', sz: 0.022, spd: 0.9 },
      { rad: 0.67, col: '#d8a878', sz: 0.044, spd: 0.56 },
      { rad: 0.82, col: '#e5cc94', sz: 0.036, spd: 0.4 },
      { rad: 0.94, col: '#8ad4e2', sz: 0.028, spd: 0.28 },
      { rad: 1.06, col: '#4a80e0', sz: 0.028, spd: 0.2 },
    ];
    for (let i = 0; i < specs.length; i++) {
      const sp = specs[i];
      const oPts: THREE.Vector3[] = [];
      for (let s = 0; s < 64; s++) {
        const a = (s / 64) * Math.PI * 2;
        oPts.push(new THREE.Vector3(Math.cos(a) * r * sp.rad, 0, Math.sin(a) * r * sp.rad));
      }
      group.add(
        new THREE.LineLoop(
          trackGeo(bag, new THREE.BufferGeometry().setFromPoints(oPts)),
          trackMat(bag, new THREE.LineBasicMaterial({ color: new THREE.Color('#d2b482'), transparent: true, opacity: 0.16, depthWrite: false }))
        )
      );
      const pm = new THREE.Mesh(
        trackGeo(bag, new THREE.SphereGeometry(r * sp.sz, 12, 10)),
        trackMat(bag, new THREE.MeshBasicMaterial({ color: new THREE.Color(sp.col) }))
      );
      group.add(pm);
      miniPlanets.push({ mesh: pm, rad: r * sp.rad, spd: sp.spd, ph: i * 1.35 });
    }
    group.rotation.x = 0.26;
    return {
      group,
      update: (elapsed: number) => {
        for (const mp of miniPlanets) {
          const a = mp.ph + elapsed * mp.spd * 0.25;
          mp.mesh.position.set(Math.cos(a) * mp.rad, 0, Math.sin(a) * mp.rad);
        }
      },
      dispose: () => disposeBag(bag),
    };
  }

  // Exo-system: TRAPPIST-1 (7 glowing mini orbits + translucent habitable zone band!)
  if (node.id === 'trappist-1-system') {
    const starGeo = trackGeo(bag, new THREE.SphereGeometry(r * 0.18, 32, 24));
    const starMat = trackMat(bag, new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff8042') }));
    group.add(new THREE.Mesh(starGeo, starMat));
    addGlowSprite(bag, group, new THREE.Color('#e85a2e'), r * 1.35, 0.78, 0);

    // Translucent cyan-emerald habitable-zone annulus wrapping orbits d, e, f!
    const hz = new THREE.Mesh(
      trackGeo(bag, new THREE.RingGeometry(r * 0.61, r * 0.96, 96)),
      trackMat(bag, new THREE.MeshBasicMaterial({ color: new THREE.Color('#3ca8d8'), transparent: true, opacity: 0.12, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }))
    );
    hz.rotation.x = -Math.PI / 2;
    group.add(hz);

    const miniPlanets: Array<{ mesh: THREE.Mesh; radius: number; speed: number; angle: number }> = [];
    const orbitCount = 7;
    const pColors = ['#b88a72', '#d0a27a', '#d8ba96', '#6bc0ee', '#4ea8de', '#7ccae6', '#a4bcc8'];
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
          color: new THREE.Color(isHabitable ? '#6cd0ff' : '#d6a468'),
          transparent: true,
          opacity: isHabitable ? 0.68 : 0.34,
          depthWrite: false,
        })
      );
      group.add(new THREE.LineLoop(lGeo, lMat));

      const pMesh = new THREE.Mesh(
        trackGeo(bag, new THREE.SphereGeometry(r * (isHabitable ? 0.044 : 0.036), 16, 12)),
        trackMat(bag, new THREE.MeshBasicMaterial({ color: new THREE.Color(pColors[i]) }))
      );
      group.add(pMesh);
      miniPlanets.push({
        mesh: pMesh,
        radius: oRad,
        speed: 1.4 / (1 + i * 0.45),
        angle: i * 1.1,
      });
    }
    group.rotation.x = 0.28;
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

  // Alpha Centauri triple system: bright binary A & B + wide Proxima outer ring & dot!
  const starA = new THREE.Mesh(
    trackGeo(bag, new THREE.SphereGeometry(r * 0.19, 32, 24)),
    trackMat(bag, new THREE.MeshBasicMaterial({ color: new THREE.Color('#fff2d2') }))
  );
  const starB = new THREE.Mesh(
    trackGeo(bag, new THREE.SphereGeometry(r * 0.14, 32, 24)),
    trackMat(bag, new THREE.MeshBasicMaterial({ color: new THREE.Color('#f4a652') }))
  );
  const starP = new THREE.Mesh(
    trackGeo(bag, new THREE.SphereGeometry(r * 0.065, 20, 14)),
    trackMat(bag, new THREE.MeshBasicMaterial({ color: new THREE.Color('#ef6848') }))
  );
  const pairGroup = new THREE.Group();
  pairGroup.add(starA, starB, starP);
  addGlowSprite(bag, starA, new THREE.Color('#f3c778'), r * 1.25, 0.78, 0);
  addGlowSprite(bag, starB, new THREE.Color('#e08a42'), r * 0.96, 0.68, 0);
  addGlowSprite(bag, starP, new THREE.Color('#ff6a42'), r * 0.48, 0.8, 0);
  group.add(pairGroup);

  for (const [rad, op] of [[0.62, 0.3], [1.18, 0.22]] as const) {
    const pts: THREE.Vector3[] = [];
    for (let s = 0; s < 80; s++) {
      const a = (s / 80) * Math.PI * 2;
      pts.push(new THREE.Vector3(Math.cos(a) * r * rad, 0, Math.sin(a) * r * rad));
    }
    group.add(
      new THREE.LineLoop(
        trackGeo(bag, new THREE.BufferGeometry().setFromPoints(pts)),
        trackMat(bag, new THREE.LineBasicMaterial({ color: new THREE.Color('#dfb67e'), transparent: true, opacity: op, depthWrite: false }))
      )
    );
  }
  group.rotation.x = 0.3;

  return {
    group,
    update: (elapsed: number) => {
      const a = elapsed * 0.72;
      starA.position.set(Math.cos(a) * r * 0.26, 0, Math.sin(a) * r * 0.26);
      starB.position.set(-Math.cos(a) * r * 0.34, 0, -Math.sin(a) * r * 0.34);
      const pa = elapsed * 0.14 + 2.2;
      starP.position.set(Math.cos(pa) * r * 1.18, 0, Math.sin(pa) * r * 1.18);
    },
    dispose: () => disposeBag(bag),
  };
}

// ---------------------------------------------------------------------------
// 9. SPIRAL GALAXY (Crisp Hubble Andromeda + M32/M110 & Whirlpool M51 + tidal bridge!)
// ---------------------------------------------------------------------------

function buildSpiralGalaxy(node: UniverseNode, bag: DisposableBag): NodeVisual {
  const group = new THREE.Group();
  const r = node.displayRadius;

  // Milky Way has its own giant 24,000-star galaxy from skyAndGalaxy.ts!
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
    ? isWhirlpool ? 2400 : 2600
    : isWhirlpool ? 5200 : 5400;
  const arms = isWhirlpool ? 2 : 4;
  const spin = isWhirlpool ? 4.2 : 3.2;

  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const sizes = new Float32Array(count);

  const coreCol = new THREE.Color('#ffeed4');
  const midCol = new THREE.Color(isWhirlpool ? '#e6be86' : '#dfae70');
  const armCol = isWhirlpool ? new THREE.Color('#6ba6f0') : new THREE.Color('#7aa4dc');
  const knotCol = isWhirlpool ? new THREE.Color('#ec6a8e') : new THREE.Color('#e08a7a');

  for (let i = 0; i < count; i++) {
    const isBulge = i < count * 0.2;
    let x: number;
    let y: number;
    let z: number;
    let t: number;
    let isKnot = false;

    if (isBulge) {
      const u = Math.pow(rng(), 2.0);
      const rad = u * r * 0.3;
      const th = rng() * Math.PI * 2;
      const ph = Math.acos(2 * rng() - 1);
      x = rad * Math.sin(ph) * Math.cos(th);
      y = rad * Math.cos(ph) * 0.38;
      z = rad * Math.sin(ph) * Math.sin(th);
      t = u * 0.2;
    } else {
      t = Math.pow(rng(), 0.72);
      const rad = r * (0.08 + t * 1.24);
      const armIdx = i % arms;
      const baseAngle = (armIdx / arms) * Math.PI * 2;
      const tightness = isWhirlpool ? 0.24 : 0.34;
      const scatter = (rng() - 0.5) * (tightness + t * 0.44);
      const angle = baseAngle + t * spin + scatter;
      x = Math.cos(angle) * rad;
      z = Math.sin(angle) * rad;
      y = (rng() - 0.5) * r * (0.05 + (1 - t) * 0.06);
      isKnot = rng() > 0.88 && t > 0.28;
    }

    positions[i * 3] = x;
    positions[i * 3 + 1] = y;
    positions[i * 3 + 2] = z;

    const c = t < 0.24 ? coreCol.clone().lerp(midCol, t / 0.24) : midCol.clone().lerp(armCol, (t - 0.24) / 0.76);
    if (isKnot) c.lerp(knotCol, 0.85);
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
    sizes[i] = r * (isBulge ? 0.048 : isKnot ? 0.056 : 0.022 + rng() * 0.036) * (mobile ? 1.3 : 1.0);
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
        uMaxSize: { value: mobile ? 20.0 : 32.0 },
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
          gl_PointSize = clamp((aSize * 560.0) / dist, 1.5, uMaxSize);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap;
        varying vec3 vColor;
        void main() {
          vec4 tex = texture2D(uMap, gl_PointCoord);
          if (tex.a < 0.01) discard;
          gl_FragColor = vec4(vColor * tex.a, tex.a * 0.9);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );

  const disk = new THREE.Points(gGeo, gMat);
  const tiltGroup = new THREE.Group();
  tiltGroup.rotation.x = isWhirlpool ? 0.42 : 0.72;
  tiltGroup.rotation.z = isWhirlpool ? -0.22 : 0.42;
  tiltGroup.add(disk);

  // Subtle dark cosmic dust lanes woven between spiral arms!
  const dRecs: PuffRecord[] = [];
  for (let i = 0; i < 64; i++) {
    const t = 0.25 + rng() * 0.75;
    const arm = i % arms;
    const ang = (arm / arms) * Math.PI * 2 + t * spin + 0.16;
    const rad = r * (0.14 + t * 1.05);
    dRecs.push({
      x: Math.cos(ang) * rad,
      y: (rng() - 0.5) * r * 0.03,
      z: Math.sin(ang) * rad,
      r: 0.08,
      g: 0.05,
      b: 0.04,
      size: r * (0.28 + rng() * 0.16),
      alpha: 0.34,
      rot: ang,
      spin: 0.002,
    });
  }
  const dustMat = makeRotatedGasMaterial(bag, getNebulaFilamentTexture(), mobile ? 56 : 86, true, 1.0);
  disk.add(buildPointsFromRecords(bag, dRecs, dustMat, 1));

  addGlowSprite(bag, tiltGroup, new THREE.Color('#ffeed4'), r * 1.05, 0.54, 0);
  addGlowSprite(bag, tiltGroup, new THREE.Color('#d9a86c'), r * 2.1, 0.2, -1);
  group.add(tiltGroup);

  // Whirlpool M51 companion galaxy NGC 5195 + glowing tidal bridge!
  if (isWhirlpool) {
    const compGlow = addGlowSprite(bag, disk, new THREE.Color('#f2d6a8'), r * 0.68, 0.72, 2);
    compGlow.position.set(r * 1.24, 0.03 * r, r * 0.42);
    const bridgeRecs: PuffRecord[] = [];
    for (let i = 0; i < 20; i++) {
      const bt = i / 19;
      bridgeRecs.push({
        x: r * (0.85 + bt * 0.38),
        y: r * 0.02,
        z: r * (0.05 + bt * 0.36 + Math.sin(bt * Math.PI) * 0.12),
        r: 0.85,
        g: 0.74,
        b: 0.56,
        size: r * 0.18,
        alpha: 0.14,
        rot: 0.75,
        spin: 0,
      });
    }
    const bridgeMat = makeRotatedGasMaterial(bag, getNebulaFilamentTexture(), 64, false, 0.8);
    disk.add(buildPointsFromRecords(bag, bridgeRecs, bridgeMat, 1));
  } else if (node.id === 'andromeda') {
    // Andromeda's iconic satellite dwarf galaxies M32 & M110!
    const m32 = addGlowSprite(bag, tiltGroup, new THREE.Color('#ffe8c4'), r * 0.32, 0.65, 2);
    m32.position.set(r * 0.48, r * 0.08, r * 0.46);
    const m110 = addGlowSprite(bag, tiltGroup, new THREE.Color('#e8d8c2'), r * 0.42, 0.46, 2);
    m110.position.set(-r * 0.78, r * 0.16, -r * 0.54);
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
      return buildWhiteDwarf(node, bag, maxAnisotropy);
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
