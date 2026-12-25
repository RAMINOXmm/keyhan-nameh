import * as THREE from 'three';

/**
 * Keyhan-Nameh v2.0 Observatory Shader Library (GLSL ES 1.00 compatible)
 * ---------------------------------------------------------------------
 * - Sun-aware Rayleigh + Mie atmospheric scattering shell
 * - Earth night-side city lights terminator shader
 * - Animated solar photosphere blending over real NASA SDO `sun.jpg`
 * - Volumetric solar corona streamer glow
 * - Relativistic Gargantua accretion disk with Doppler beaming & spiral plasma
 * - Bent-light Einstein photon ring / gravitational halo arcs
 * - Collimated relativistic plasma jets with shock knots
 * - Real JWST/Hubble deep-space photo shader with elliptical feathered vignette
 * - Saturn radial ring shader with analytic planet shadow ray-sphere test
 * - Animated stellar photosphere shader for non-solar stars & supergiants
 * - Pulsar synchrotron beam shader
 */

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
  float nxy0 = mix(nx00, nx10, f.y);
  float nxy1 = mix(nx01, nx11, f.y);
  return mix(nxy0, nxy1, f.z);
}

float fbm3(vec3 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * vnoise3(p);
    p = p * 2.04 + vec3(13.7, -7.1, 19.3);
    a *= 0.5;
  }
  return v;
}
`;

export function createAtmosphereMaterial(
  colorHex: string,
  sunsetHex: string,
  intensity = 0.72,
  power = 3.2,
  side: THREE.Side = THREE.BackSide
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uSunsetColor: { value: new THREE.Color(sunsetHex) },
      uSunDir: { value: new THREE.Vector3(0.8, 0.25, 0.55).normalize() },
      uIntensity: { value: intensity },
      uPower: { value: power },
      uOpacity: { value: 1.0 },
      uSideSign: { value: side === THREE.BackSide ? -1.0 : 1.0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform vec3 uSunsetColor;
      uniform vec3 uSunDir;
      uniform float uIntensity;
      uniform float uPower;
      uniform float uOpacity;
      uniform float uSideSign;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;

      void main() {
        vec3 outward = normalize(vWorldNormal);
        vec3 V = normalize(cameraPosition - vWorldPos);
        float sunCos = dot(outward, normalize(uSunDir));
        float dayFactor = smoothstep(-0.34, 0.56, sunCos);
        float terminator = exp(-pow((sunCos + 0.02) / 0.30, 2.0));
        vec3 scatter = mix(uColor * (0.22 + 0.78 * dayFactor), uSunsetColor, terminator * 0.50);

        float alpha;
        if (uSideSign < 0.0) {
          // BackSide halo: dot(-outward, V) == 1 behind center, == 0 at outer mesh edge!
          float backFacing = clamp(dot(-outward, V), 0.0, 1.0);
          float softFalloff = pow(backFacing, uPower * 1.45);
          alpha = softFalloff * uIntensity * 1.35 * (0.24 + 0.76 * dayFactor) * uOpacity;
        } else {
          float ndv = clamp(dot(outward, V), 0.0, 1.0);
          float rim = pow(1.0 - ndv, uPower);
          alpha = rim * uIntensity * (0.25 + 0.75 * dayFactor) * uOpacity;
        }
        gl_FragColor = vec4(scatter * (1.02 + 0.22 * dayFactor), clamp(alpha, 0.0, 0.88));
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side,
  });
}

export function createEarthNightMaterial(nightTex: THREE.Texture): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uNightMap: { value: nightTex },
      uSunDir: { value: new THREE.Vector3(0.8, 0.25, 0.55).normalize() },
      uOpacity: { value: 1.0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWorldNormal;
      void main() {
        vUv = uv;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uNightMap;
      uniform vec3 uSunDir;
      uniform float uOpacity;
      varying vec2 vUv;
      varying vec3 vWorldNormal;
      void main() {
        float sunCos = dot(normalize(vWorldNormal), normalize(uSunDir));
        float nightMask = smoothstep(0.12, -0.24, sunCos);
        vec3 city = texture2D(uNightMap, vUv).rgb;
        float lum = dot(city, vec3(0.299, 0.587, 0.114));
        // Push crisp bright metropolitan hubs slightly over bloom threshold
        vec3 glow = city * vec3(1.18, 0.98, 0.72) * (1.35 + 1.2 * smoothstep(0.35, 0.85, lum));
        gl_FragColor = vec4(glow * nightMask * uOpacity, nightMask * clamp(lum * 2.2, 0.0, 1.0) * uOpacity);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}

export function createSolarPhotosphereMaterial(sunTex: THREE.Texture): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: sunTex },
      uTime: { value: 0 },
      uOpacity: { value: 1.0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewPos;
      varying vec3 vLocalPos;
      void main() {
        vUv = uv;
        vLocalPos = normalize(position);
        vNormal = normalize(normalMatrix * normal);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mv.xyz;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      uniform float uTime;
      uniform float uOpacity;
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewPos;
      varying vec3 vLocalPos;
      ${GLSL_NOISE_3D}

      void main() {
        // Subtle animated UV drift + convective granulation overlaid on real NASA SDO sun.jpg
        vec2 driftA = vUv + vec2(uTime * 0.004, sin(uTime * 0.05 + vUv.x * 12.0) * 0.002);
        vec3 base = texture2D(uMap, driftA).rgb;
        float plasma = fbm3(vLocalPos * 7.0 + vec3(uTime * 0.14, -uTime * 0.09, uTime * 0.06));
        float flares = smoothstep(0.62, 0.88, fbm3(vLocalPos * 14.0 - vec3(uTime * 0.22)));

        float mu = clamp(dot(normalize(vNormal), normalize(vViewPos)), 0.0, 1.0);
        float limb = pow(mu, 0.42);
        vec3 col = base * (0.95 + 0.35 * plasma) + vec3(1.4, 0.82, 0.28) * flares * 0.45;
        // Solar limb darkening shifting toward rich fiery orange near the edge
        vec3 tinted = mix(col * vec3(1.12, 0.52, 0.16), col * vec3(1.22, 1.08, 0.88), limb);
        // Subtle HDR push for UnrealBloomPass corona spill
        gl_FragColor = vec4(tinted * (1.02 + 0.26 * limb), uOpacity);
      }
    `,
    transparent: false,
  });
}

export function createSolarCoronaMaterial(colorA: string, colorB: string): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColorA: { value: new THREE.Color(colorA) },
      uColorB: { value: new THREE.Color(colorB) },
      uTime: { value: 0 },
      uOpacity: { value: 1.0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vNormal;
      varying vec3 vViewPos;
      varying vec3 vLocalPos;
      void main() {
        vLocalPos = normalize(position);
        vNormal = normalize(normalMatrix * normal);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mv.xyz;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColorA;
      uniform vec3 uColorB;
      uniform float uTime;
      uniform float uOpacity;
      varying vec3 vNormal;
      varying vec3 vViewPos;
      varying vec3 vLocalPos;
      ${GLSL_NOISE_3D}

      void main() {
        float ndv = clamp(dot(-normalize(vNormal), normalize(vViewPos)), 0.0, 1.0);
        float softFade = pow(ndv, 3.0);
        float rays = fbm3(vLocalPos * 5.0 + vec3(uTime * 0.16, uTime * 0.08, -uTime * 0.12));
        float fine = vnoise3(vLocalPos * 11.0 - vec3(uTime * 0.28));
        float streamer = smoothstep(0.24, 0.86, rays * 0.72 + fine * 0.28);
        vec3 col = mix(uColorB, uColorA, clamp(ndv * 0.65 + streamer * 0.35, 0.0, 1.0));
        float alpha = softFade * (0.34 + 0.66 * streamer) * 0.92 * uOpacity;
        gl_FragColor = vec4(col * 1.38, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.BackSide,
  });
}

export function createStarSurfaceMaterial(
  coreHex: string,
  coolHex: string,
  hotHex: string,
  scale = 6.5,
  speed = 0.16,
  hdrBoost = 1.25
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uCoreColor: { value: new THREE.Color(coreHex) },
      uCoolColor: { value: new THREE.Color(coolHex) },
      uHotColor: { value: new THREE.Color(hotHex) },
      uScale: { value: scale },
      uSpeed: { value: speed },
      uHdr: { value: hdrBoost },
      uTime: { value: 0 },
      uOpacity: { value: 1.0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vNormal;
      varying vec3 vViewPos;
      varying vec3 vLocalPos;
      void main() {
        vLocalPos = normalize(position);
        vNormal = normalize(normalMatrix * normal);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mv.xyz;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uCoreColor;
      uniform vec3 uCoolColor;
      uniform vec3 uHotColor;
      uniform float uScale;
      uniform float uSpeed;
      uniform float uHdr;
      uniform float uTime;
      uniform float uOpacity;
      varying vec3 vNormal;
      varying vec3 vViewPos;
      varying vec3 vLocalPos;
      ${GLSL_NOISE_3D}

      void main() {
        vec3 p = vLocalPos * uScale;
        float n1 = fbm3(p + vec3(uTime * uSpeed, -uTime * uSpeed * 0.6, uTime * uSpeed * 0.4));
        float n2 = fbm3(p * 2.1 - vec3(uTime * uSpeed * 0.8) + n1 * 1.4);
        float cell = smoothstep(0.22, 0.84, n1 * 0.55 + n2 * 0.45);
        float spot = smoothstep(0.68, 0.90, fbm3(p * 1.6 + vec3(0.0, uTime * uSpeed * 0.25, 0.0)));

        vec3 surf = mix(uCoolColor, uCoreColor, cell);
        surf = mix(surf, uHotColor, smoothstep(0.66, 0.96, n2) * 0.72);
        surf *= (1.0 - spot * 0.42);

        float mu = clamp(dot(normalize(vNormal), normalize(vViewPos)), 0.0, 1.0);
        float limb = pow(mu, 0.48);
        vec3 finalCol = mix(uCoolColor * 0.85, surf, 0.35 + 0.65 * limb) * uHdr;
        gl_FragColor = vec4(finalCol, uOpacity);
      }
    `,
    transparent: false,
  });
}

export interface RelativisticDiskOptions {
  innerColor: string;
  midColor: string;
  outerColor: string;
  dopplerColor?: string;
  innerRadiusRatio?: number;
  dopplerStrength?: number;
  brightness?: number;
  spinSpeed?: number;
  swirlTightness?: number;
}

/**
 * Gargantua / EHT-inspired accretion disk shader with spiral Keplerian shear,
 * blackbody temperature ramp, and relativistic Doppler beaming asymmetry.
 */
export function createRelativisticDiskMaterial(opts: RelativisticDiskOptions): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uInnerColor: { value: new THREE.Color(opts.innerColor) },
      uMidColor: { value: new THREE.Color(opts.midColor) },
      uOuterColor: { value: new THREE.Color(opts.outerColor) },
      uDopplerColor: { value: new THREE.Color(opts.dopplerColor ?? '#dcebff') },
      uInnerRatio: { value: opts.innerRadiusRatio ?? 0.32 },
      uDoppler: { value: opts.dopplerStrength ?? 0.58 },
      uBrightness: { value: opts.brightness ?? 1.48 },
      uSpin: { value: opts.spinSpeed ?? 0.45 },
      uSwirl: { value: opts.swirlTightness ?? 7.5 },
      uTime: { value: 0 },
      uOpacity: { value: 1.0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uInnerColor;
      uniform vec3 uMidColor;
      uniform vec3 uOuterColor;
      uniform vec3 uDopplerColor;
      uniform float uInnerRatio;
      uniform float uDoppler;
      uniform float uBrightness;
      uniform float uSpin;
      uniform float uSwirl;
      uniform float uTime;
      uniform float uOpacity;
      varying vec2 vUv;
      varying vec3 vWorldPos;
      ${GLSL_NOISE_3D}

      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        if (r > 1.0 || r < uInnerRatio) discard;

        float t = clamp((r - uInnerRatio) / max(0.001, 1.0 - uInnerRatio), 0.0, 1.0);
        float ang = atan(p.y, p.x);

        // Keplerian differential rotation: inner rings whip around faster
        float omega = uSpin / (0.28 + t * 1.15);
        float twist = ang + uTime * omega + log(max(0.08, r)) * uSwirl;

        float ringNoise1 = fbm3(vec3(cos(twist) * 2.2, sin(twist) * 2.2, t * 7.5 - uTime * 0.12));
        float ringNoise2 = vnoise3(vec3(cos(twist * 2.0) * 4.0, sin(twist * 2.0) * 4.0, t * 16.0));
        float bands = 0.55 + 0.45 * sin(t * 28.0 + ringNoise1 * 5.2);
        float filament = clamp(0.32 + 0.52 * ringNoise1 + 0.34 * ringNoise2 * bands, 0.0, 1.35);

        // Sharp inner ISCO photon edge + smooth outer fade (controlled HDR avoids shadow bleed)
        float innerEdge = smoothstep(0.0, 0.065, t);
        float outerEdge = 1.0 - smoothstep(0.55, 1.0, t);
        float iscoPeak = exp(-pow((t - 0.055) / 0.048, 2.0)) * 0.62;

        // Relativistic Doppler beaming based on tangential screen-space direction
        vec3 toCam = normalize(cameraPosition - vWorldPos);
        vec3 tang = normalize(vec3(-p.y, 0.0, p.x) + vec3(0.0001));
        float beam = dot(tang, toCam);
        float dopplerBoost = 1.0 + beam * uDoppler * (1.0 - t * 0.5);

        vec3 col = mix(uInnerColor, uMidColor, smoothstep(0.0, 0.34, t));
        col = mix(col, uOuterColor, smoothstep(0.28, 0.92, t));
        col = mix(col, uDopplerColor, clamp(beam * uDoppler * 0.34, 0.0, 0.36));

        float intensity = (filament * (0.44 + 0.78 * (1.0 - t)) + iscoPeak) * innerEdge * outerEdge;
        vec3 finalCol = min(col * intensity * dopplerBoost * uBrightness, vec3(2.05));
        float alpha = clamp(intensity * 0.92 * (0.65 + 0.35 * dopplerBoost), 0.0, 1.0) * uOpacity;
        gl_FragColor = vec4(finalCol, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}

/**
 * Billboarded gravitational-lensing photon halo (creates the bent upper/lower
 * Einstein crescent wrapping behind & over the black hole shadow from every angle!).
 * Strictly masked at r >= 0.412 so the interior event horizon remains pure #000000.
 */
export function createEinsteinHaloMaterial(
  innerHex: string,
  outerHex: string,
  brightness = 1.25,
  arcStrength = 0.68
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uInnerColor: { value: new THREE.Color(innerHex) },
      uOuterColor: { value: new THREE.Color(outerHex) },
      uBrightness: { value: brightness },
      uArcStrength: { value: arcStrength },
      uTime: { value: 0 },
      uOpacity: { value: 1.0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uInnerColor;
      uniform vec3 uOuterColor;
      uniform float uBrightness;
      uniform float uArcStrength;
      uniform float uTime;
      uniform float uOpacity;
      varying vec2 vUv;
      ${GLSL_NOISE_3D}

      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        if (r < 0.412 || r > 0.99) discard;
        float ang = atan(p.y, p.x);

        // Razor-thin critical photon ring around r = 0.434 + broader bent disk halo
        float photonRing = exp(-pow((r - 0.434) / 0.017, 2.0));
        float lensHalo = exp(-pow((r - 0.505) / 0.082, 2.0)) * (0.42 + 0.58 * abs(sin(ang)));
        float swirl = fbm3(vec3(cos(ang + uTime * 0.22) * 2.0, sin(ang + uTime * 0.22) * 2.0, r * 6.0));
        float doppler = 0.78 + 0.34 * cos(ang + 0.45);

        float alpha = (photonRing * 1.05 + lensHalo * uArcStrength * (0.62 + 0.52 * swirl));
        alpha *= smoothstep(0.412, 0.428, r) * (1.0 - smoothstep(0.68, 0.98, r));
        vec3 col = mix(uOuterColor, uInnerColor, clamp(photonRing * 1.08 + 0.18, 0.0, 1.0)) * doppler;
        vec3 outCol = min(col * uBrightness, vec3(1.95));
        gl_FragColor = vec4(outCol, clamp(alpha, 0.0, 1.0) * uOpacity);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}

export function createRelativisticJetMaterial(
  coreHex: string,
  edgeHex: string,
  intensity = 1.15
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uCoreColor: { value: new THREE.Color(coreHex) },
      uEdgeColor: { value: new THREE.Color(edgeHex) },
      uIntensity: { value: intensity },
      uTime: { value: 0 },
      uOpacity: { value: 1.0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewPos;
      void main() {
        vUv = uv;
        vNormal = normalize(normalMatrix * normal);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mv.xyz;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uCoreColor;
      uniform vec3 uEdgeColor;
      uniform float uIntensity;
      uniform float uTime;
      uniform float uOpacity;
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewPos;
      ${GLSL_NOISE_3D}

      void main() {
        float h = vUv.y;
        float core = pow(abs(dot(normalize(vNormal), normalize(vViewPos))), 1.35);
        float knots = 0.52 + 0.48 * fbm3(vec3(vUv.x * 6.0, h * 9.0 - uTime * 2.2, uTime * 0.25));
        float endFade = smoothstep(0.0, 0.08, h) * (1.0 - smoothstep(0.45, 1.0, h));
        float alpha = core * knots * endFade * 0.85 * uOpacity;
        vec3 col = mix(uEdgeColor, uCoreColor, core * 0.85 + 0.15) * uIntensity;
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}

/**
 * Displays a real JWST/Hubble/Chandra photograph seamlessly in 3D space with a
 * smooth radial/elliptical feathered alpha mask so zero square borders ever show.
 */
export function createDeepSpacePhotoMaterial(
  tex: THREE.Texture,
  options?: {
    brightness?: number;
    edgeStart?: number;
    edgeEnd?: number;
    tint?: string;
    additive?: boolean;
    lumaKey?: number;
  }
): THREE.ShaderMaterial {
  const additive = options?.additive ?? true;
  return new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: tex },
      uBrightness: { value: options?.brightness ?? 1.05 },
      uEdgeStart: { value: options?.edgeStart ?? 0.52 },
      uEdgeEnd: { value: options?.edgeEnd ?? 0.98 },
      uTint: { value: new THREE.Color(options?.tint ?? '#ffffff') },
      uLumaKey: { value: options?.lumaKey ?? 0.04 },
      uOpacity: { value: 1.0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      uniform float uBrightness;
      uniform float uEdgeStart;
      uniform float uEdgeEnd;
      uniform vec3 uTint;
      uniform float uLumaKey;
      uniform float uOpacity;
      varying vec2 vUv;

      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float dist = length(p * vec2(1.0, 1.0));
        float rectFade = smoothstep(1.0, 0.72, max(abs(p.x), abs(p.y)));
        float radialFade = 1.0 - smoothstep(uEdgeStart, uEdgeEnd, dist);
        float mask = radialFade * rectFade;
        if (mask < 0.005) discard;

        vec3 col = texture2D(uMap, vUv).rgb * uTint * uBrightness;
        float lum = dot(col, vec3(0.299, 0.587, 0.114));
        float lumaAlpha = smoothstep(uLumaKey, uLumaKey + 0.18, lum);
        float alpha = mask * (0.28 + 0.72 * lumaAlpha) * uOpacity;
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    side: THREE.DoubleSide,
  });
}

/**
 * Real Saturn radial ring shader with analytic ray-sphere shadow cast by Saturn.
 */
export function createSaturnRingMaterial(
  ringTex: THREE.Texture,
  innerRadius: number,
  outerRadius: number,
  planetRadius: number
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uRingMap: { value: ringTex },
      uInnerRadius: { value: innerRadius },
      uOuterRadius: { value: outerRadius },
      uPlanetRadius: { value: planetRadius },
      uPlanetCenter: { value: new THREE.Vector3(0, 0, 0) },
      uSunDir: { value: new THREE.Vector3(0.8, 0.25, 0.55).normalize() },
      uOpacity: { value: 1.0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vLocalPos;
      varying vec3 vWorldPos;
      void main() {
        vLocalPos = position;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uRingMap;
      uniform float uInnerRadius;
      uniform float uOuterRadius;
      uniform float uPlanetRadius;
      uniform vec3 uPlanetCenter;
      uniform vec3 uSunDir;
      uniform float uOpacity;
      varying vec3 vLocalPos;
      varying vec3 vWorldPos;

      void main() {
        float r = length(vLocalPos.xy);
        float u = clamp((r - uInnerRadius) / max(0.001, uOuterRadius - uInnerRadius), 0.0, 1.0);
        vec4 tex = texture2D(uRingMap, vec2(u, 0.5));
        if (tex.a < 0.02) discard;

        // Analytic shadow of Saturn sphere onto ring plane
        vec3 oc = vWorldPos - uPlanetCenter;
        vec3 sd = normalize(uSunDir);
        float b = dot(oc, sd);
        float c = dot(oc, oc) - uPlanetRadius * uPlanetRadius * 0.99;
        float shadow = 1.0;
        if (b < 0.0) {
          float disc = b * b - c;
          if (disc > 0.0) {
            float soft = smoothstep(0.0, uPlanetRadius * 0.22, sqrt(disc));
            shadow = mix(1.0, 0.14, soft);
          }
        }

        // Gentle warm sunlight color balance matching Cassini photos
        vec3 col = tex.rgb * vec3(1.06, 1.02, 0.95) * shadow;
        gl_FragColor = vec4(col, tex.a * 0.92 * uOpacity);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

export function createSimpleRingMaterial(
  colorHex: string,
  innerRadius: number,
  outerRadius: number,
  opacity = 0.28
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uInnerRadius: { value: innerRadius },
      uOuterRadius: { value: outerRadius },
      uOpacity: { value: opacity },
    },
    vertexShader: /* glsl */ `
      varying vec3 vLocalPos;
      void main() {
        vLocalPos = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uInnerRadius;
      uniform float uOuterRadius;
      uniform float uOpacity;
      varying vec3 vLocalPos;
      void main() {
        float r = length(vLocalPos.xy);
        float u = clamp((r - uInnerRadius) / max(0.001, uOuterRadius - uInnerRadius), 0.0, 1.0);
        float bands = 0.35 + 0.65 * sin(u * 34.0) * sin(u * 11.0);
        float fade = smoothstep(0.0, 0.12, u) * (1.0 - smoothstep(0.84, 1.0, u));
        gl_FragColor = vec4(uColor, clamp(bands * fade * uOpacity, 0.0, 0.72));
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

export interface KerrBlackHoleOptions {
  skyMap: THREE.Texture;
  boundRatio: number;
  shadowRadius: number;
  spin: number;
  diskOpacity: number;
  diskInnerRs: number;
  diskOuterRs: number;
  diskThickness: number;
  diskBrightness: number;
  dopplerStrength: number;
  spinSpeed: number;
  innerColor: string;
  midColor: string;
  outerColor: string;
  dopplerColor: string;
  photonRingColor: string;
  photonRingIntensity: number;
  lensStrength: number;
  maxSteps: number;
}

/**
 * Real-time Kerr Geodesic Approximation Raymarching Black Hole shader (GLSL ES 1.00).
 * Rendered on a BackSide bounding sphere surrounding the black hole so rays integrate
 * cleanly even when the camera orbits close inside the outer lensing envelope.
 *
 * All distances are normalized by metric Schwarzschild radius rs = shadowRadius / 2.598,
 * matching the exact apparent shadow radius (b_crit = 3*sqrt(3)/2 * rs) with zero framing drift.
 */
export function createKerrBlackHoleMaterial(opts: KerrBlackHoleOptions): THREE.ShaderMaterial {
  const rsWorld = Math.max(1e-4, opts.shadowRadius / 2.598);
  return new THREE.ShaderMaterial({
    uniforms: {
      uSkyMap: { value: opts.skyMap },
      uCamLocal: { value: new THREE.Vector3(0, 0, opts.shadowRadius * 6) },
      uLocalToWorld: { value: new THREE.Matrix3() },
      uRsWorld: { value: rsWorld },
      uBoundRatio: { value: opts.boundRatio },
      uSpin: { value: opts.spin },
      uDiskOpacity: { value: opts.diskOpacity },
      uDiskInner: { value: opts.diskInnerRs },
      uDiskOuter: { value: opts.diskOuterRs },
      uDiskThick: { value: opts.diskThickness },
      uDiskBright: { value: opts.diskBrightness },
      uDoppler: { value: opts.dopplerStrength },
      uSpinSpeed: { value: opts.spinSpeed },
      uInnerColor: { value: new THREE.Color(opts.innerColor) },
      uMidColor: { value: new THREE.Color(opts.midColor) },
      uOuterColor: { value: new THREE.Color(opts.outerColor) },
      uDopplerColor: { value: new THREE.Color(opts.dopplerColor) },
      uRingColor: { value: new THREE.Color(opts.photonRingColor) },
      uRingIntensity: { value: opts.photonRingIntensity },
      uLensStrength: { value: opts.lensStrength },
      uSteps: { value: opts.maxSteps },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vLocalPos;
      void main() {
        vLocalPos = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uSkyMap;
      uniform vec3 uCamLocal;
      uniform mat3 uLocalToWorld;
      uniform float uRsWorld;
      uniform float uBoundRatio;
      uniform float uSpin;
      uniform float uDiskOpacity;
      uniform float uDiskInner;
      uniform float uDiskOuter;
      uniform float uDiskThick;
      uniform float uDiskBright;
      uniform float uDoppler;
      uniform float uSpinSpeed;
      uniform vec3 uInnerColor;
      uniform vec3 uMidColor;
      uniform vec3 uOuterColor;
      uniform vec3 uDopplerColor;
      uniform vec3 uRingColor;
      uniform float uRingIntensity;
      uniform float uLensStrength;
      uniform float uSteps;
      uniform float uTime;

      varying vec3 vLocalPos;

      float hash31(vec3 p) {
        p = fract(p * vec3(443.8975, 397.2973, 491.1871));
        p += dot(p, p.yxz + 19.19);
        return fract((p.x + p.y) * p.z);
      }

      float vnoise3(vec3 x) {
        vec3 i = floor(x);
        vec3 f = fract(x);
        f = f * f * (3.0 - 2.0 * f);
        float n000 = hash31(i);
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

      float diskFbm(vec3 p) {
        float v = 0.0;
        float a = 0.52;
        for (int i = 0; i < 3; i++) {
          v += a * vnoise3(p);
          p = p * 2.13 + vec3(11.3, -5.7, 17.1);
          a *= 0.5;
        }
        return v;
      }

      // Sample equirectangular Milky Way sky + crisp procedural distant stars
      // so gravitational lensing arcs stay visible in every direction of the sky.
      vec3 sampleLensedSky(vec3 worldDir, float deflectBoost) {
        vec3 d = normalize(worldDir);
        float phi = atan(d.z, d.x);
        float theta = acos(clamp(d.y, -1.0, 1.0));
        vec2 uv = vec2(phi * 0.15915494 + 0.5, 1.0 - theta * 0.31830989);
        vec3 sky = texture2D(uSkyMap, uv).rgb * (1.28 + deflectBoost * 0.65);

        // Two layers of sharp micro-stars on the celestial sphere that stretch into Einstein arcs
        vec3 c1 = floor(d * 68.0);
        vec3 f1 = fract(d * 68.0) - 0.5;
        float h1 = hash31(c1);
        float s1 = smoothstep(0.955, 0.996, h1) * smoothstep(0.36, 0.05, length(f1));
        vec3 c2 = floor(d * 130.0);
        vec3 f2 = fract(d * 130.0) - 0.5;
        float h2 = hash31(c2 + 41.7);
        float s2 = smoothstep(0.968, 0.999, h2) * smoothstep(0.34, 0.04, length(f2));

        vec3 starTint1 = mix(vec3(0.75, 0.86, 1.0), vec3(1.0, 0.91, 0.76), fract(h1 * 17.3));
        vec3 starTint2 = mix(vec3(0.84, 0.92, 1.0), vec3(1.0, 0.84, 0.68), fract(h2 * 23.1));
        float starBoost = 1.0 + deflectBoost * 1.45;
        return sky + (starTint1 * s1 * 1.15 + starTint2 * s2 * 0.75) * starBoost;
      }

      // Evaluates Keplerian turbulent accretion plasma radiance & opacity at a disk sample point
      vec4 evalDiskPlasma(vec3 p, vec3 rayDir, float radial) {
        float t = clamp((radial - uDiskInner) / max(0.01, uDiskOuter - uDiskInner), 0.0, 1.0);
        float ang = atan(p.z, p.x);

        // Differential Keplerian shear: inner plasma whips around much faster than outer disk
        float omega = uSpinSpeed / (0.34 + t * 1.35);
        float spiral = ang + uTime * omega + log(max(0.15, radial)) * 5.8;

        float n1 = diskFbm(vec3(cos(spiral) * 2.1, sin(spiral) * 2.1, t * 7.2 - uTime * 0.14));
        float n2 = vnoise3(vec3(cos(spiral * 2.0) * 4.2, sin(spiral * 2.0) * 4.2, t * 15.0 + uTime * 0.08));
        float rings = 0.56 + 0.44 * sin(t * 24.0 + n1 * 4.4);
        float fil = clamp(0.28 + 0.56 * n1 + 0.32 * n2 * rings, 0.0, 1.32);

        float innerEdge = smoothstep(0.0, 0.085, t);
        float outerEdge = 1.0 - smoothstep(0.56, 1.0, t);
        float iscoGlow = exp(-pow((t - 0.06) / 0.055, 2.0)) * 0.78;

        // Relativistic Doppler beaming: plasma moving toward the ray source glows brighter & bluer
        vec3 tang = normalize(vec3(-p.z, 0.0, p.x) + vec3(0.0001));
        float vDotRay = dot(tang, -rayDir);
        float doppler = clamp(1.0 + vDotRay * uDoppler * (1.0 - t * 0.52), 0.28, 2.15);

        vec3 col = mix(uInnerColor, uMidColor, smoothstep(0.0, 0.32, t));
        col = mix(col, uOuterColor, smoothstep(0.28, 0.90, t));
        col = mix(col, uDopplerColor, clamp(vDotRay * uDoppler * 0.34, 0.0, 0.44));

        float temp = mix(1.22, 0.36, pow(t, 0.65));
        float density = (fil * temp + iscoGlow) * innerEdge * outerEdge;
        float alpha = clamp(density * 0.62 * uDiskOpacity, 0.0, 0.92);
        vec3 rad = col * density * doppler * uDiskBright;
        return vec4(rad, alpha);
      }

      void main() {
        float R = uBoundRatio;
        vec3 ro = uCamLocal / uRsWorld;
        vec3 rd = normalize(vLocalPos / uRsWorld - ro);
        vec3 initialDir = rd;

        // Ray-sphere entry/exit against outer lensing volume (safe inside & outside sphere)
        float b = dot(ro, rd);
        float c = dot(ro, ro) - R * R;
        float disc = b * b - c;
        if (disc <= 0.0) discard;
        float sq = sqrt(disc);
        float tNear = max(0.0, -b - sq);
        float tFar = -b + sq;
        if (tFar <= 0.001) discard;

        vec3 p = ro + rd * tNear;
        vec3 dir = rd;
        float totalT = tNear;

        vec3 accumColor = vec3(0.0);
        float transmit = 1.0;
        float minR = 1e6;
        bool captured = false;

        // Exact Schwarzschild geodesic acceleration + mild Kerr frame-dragging spin bias
        const int MAX_STEPS = 72;
        for (int i = 0; i < MAX_STEPS; i++) {
          if (float(i) >= uSteps) break;
          float r2 = dot(p, p);
          float r = sqrt(r2);
          minR = min(minR, r);

          // Event horizon capture -> guaranteed pure #000000 shadow
          if (r <= 1.0) {
            captured = true;
            break;
          }
          if (totalT > tFar + 2.0 && r > R) {
            break;
          }
          if (transmit < 0.015) {
            break;
          }

          // Adaptive step: tiny near the photon sphere (r ~ 1.5), wide in weak field
          float ds = clamp(0.115 * (r - 0.86), 0.042, 0.72);
          if (uDiskOpacity > 0.01) {
            float diskDist = abs(p.y);
            if (r > uDiskInner * 0.82 && r < uDiskOuter * 1.12 && diskDist < uDiskThick * 3.8) {
              ds = min(ds, clamp(0.055 * r + diskDist * 0.25, 0.036, 0.26));
            }
          }

          vec3 prevP = p;
          vec3 L = cross(p, dir);
          float h2 = dot(L, L);
          // Schwarzschild null geodesic curvature term: -1.5 * h^2 * r / |r|^5
          float invR5 = 1.0 / max(0.001, r2 * r2 * r);
          vec3 accel = -1.5 * h2 * p * invR5;

          // Kerr frame-dragging azimuthal twist along spin axis (Y) for D-shaped shadow asymmetry
          vec3 spinTwist = cross(vec3(0.0, 1.0, 0.0), p) * (uSpin * 0.36 / max(0.5, r2 * r));
          dir = normalize(dir + (accel + spinTwist) * ds);
          p = prevP + dir * ds;
          totalT += ds;

          if (uDiskOpacity > 0.01) {
            // 1) Crisp mid-plane crossing check eliminates banding from grazing angles
            float radialNow = length(p.xz);
            bool crossedPlane = (prevP.y * p.y <= 0.0);
            if (crossedPlane) {
              float frac = abs(prevP.y) / max(1e-4, abs(prevP.y - p.y));
              vec3 hit = mix(prevP, p, frac);
              float hr = length(hit.xz);
              if (hr >= uDiskInner && hr <= uDiskOuter) {
                vec4 dp = evalDiskPlasma(hit, dir, hr);
                float a = clamp(dp.a * 1.08, 0.0, 0.94);
                accumColor += dp.rgb * a * transmit * 1.35;
                transmit *= (1.0 - a);
              }
            } else if (radialNow >= uDiskInner && radialNow <= uDiskOuter && abs(p.y) < uDiskThick * 2.2) {
              // 2) Soft volumetric thickness glow above/below equatorial plane
              float vFall = exp(-pow(abs(p.y) / max(0.04, uDiskThick), 2.0));
              if (vFall > 0.03) {
                vec4 dp = evalDiskPlasma(p, dir, radialNow);
                float a = clamp(dp.a * vFall * ds * 1.15, 0.0, 0.55);
                accumColor += dp.rgb * a * transmit * 0.92;
                transmit *= (1.0 - a);
              }
            }
          }
        }

        // Photon sphere critical ring (N=1 bent light tightly hugging shadow edge)
        float ringGlow = 0.0;
        if (!captured) {
          ringGlow = exp(-pow((minR - 1.56) / 0.14, 2.0)) * uRingIntensity;
          float outerEinstein = exp(-pow((minR - 1.92) / 0.42, 2.0)) * uRingIntensity * 0.28;
          // Mild Kerr prograde brightness asymmetry on photon ring
          float ringAsym = 0.82 + 0.28 * uSpin * normalize(vLocalPos).x;
          accumColor += uRingColor * (ringGlow + outerEinstein) * ringAsym * transmit;
        }

        if (captured) {
          // Pure #000000 event horizon core + any foreground disk plasma crossing IN FRONT of it
          vec3 fgCol = min(accumColor, vec3(2.35));
          gl_FragColor = vec4(fgCol, 1.0);
          return;
        }

        // Live gravitational lensing of the Milky Way & background stars behind the black hole
        float deflect = 1.0 - clamp(dot(initialDir, dir), -1.0, 1.0);
        float lensZone = 1.0 - smoothstep(R * 0.48, R * 0.96, minR);
        float lensMask = clamp(smoothstep(0.0025, 0.055, deflect) * uLensStrength * lensZone, 0.0, 1.0);

        vec3 skyCol = vec3(0.0);
        if (lensMask > 0.004) {
          vec3 bentWorldDir = uLocalToWorld * dir;
          skyCol = sampleLensedSky(bentWorldDir, clamp(deflect * 2.2, 0.0, 1.0));
        }

        vec3 composite = accumColor + skyCol * lensMask * transmit;
        float diskCov = 1.0 - transmit;
        float ringCov = clamp(ringGlow * 0.88, 0.0, 0.95);
        float outAlpha = clamp(max(max(diskCov, ringCov), lensMask * 0.94), 0.0, 1.0);

        // Smooth fade to zero right before bounding sphere rim so zero hard circular edge appears
        float rimGuard = 1.0 - smoothstep(R * 0.82, R * 0.995, minR);
        outAlpha *= rimGuard;
        if (outAlpha < 0.004) discard;

        vec3 finalRgb = min(composite, vec3(2.4));
        gl_FragColor = vec4(finalRgb, outAlpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.NormalBlending,
    side: THREE.BackSide,
  });
}

/**
 * Analytic soft umbra + penumbra shadow cast by an occluding sphere (e.g. Moon onto Earth,
 * or Earth onto Moon during lunar eclipse) using real world-space ray-sphere projection.
 */
export function createEclipseShadowMaterial(
  occluderRadius: number,
  maxDarkness = 0.86,
  penumbraScale = 1.65,
  tintHex = '#04060b'
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uSunDir: { value: new THREE.Vector3(0.82, 0.25, 0.52).normalize() },
      uOccluderPos: { value: new THREE.Vector3(10, 0, 0) },
      uOccluderRadius: { value: occluderRadius },
      uMaxDarkness: { value: maxDarkness },
      uPenumbraScale: { value: penumbraScale },
      uTint: { value: new THREE.Color(tintHex) },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uSunDir;
      uniform vec3 uOccluderPos;
      uniform float uOccluderRadius;
      uniform float uMaxDarkness;
      uniform float uPenumbraScale;
      uniform vec3 uTint;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;

      void main() {
        vec3 sd = normalize(uSunDir);
        float daySide = smoothstep(-0.08, 0.14, dot(normalize(vWorldNormal), sd));
        if (daySide <= 0.005) discard;

        // Project vector from surface point to occluder along sun ray
        vec3 toOcc = uOccluderPos - vWorldPos;
        float along = dot(toOcc, sd);
        if (along <= 0.0) discard;

        vec3 perp = toOcc - sd * along;
        float d = length(perp);
        float umbraR = uOccluderRadius * 0.72;
        float penumbraR = uOccluderRadius * uPenumbraScale;
        float shadow = 1.0 - smoothstep(umbraR, penumbraR, d);
        float alpha = shadow * daySide * uMaxDarkness;
        if (alpha <= 0.006) discard;

        gl_FragColor = vec4(uTint, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
  });
}

/**
 * Volumetric Depth-Map Parallax shader for real JWST / Hubble / Chandra nebulae (GLSL ES 1.00).
 * Combines smooth CPU vertex displacement (built from the real photo's luminance depth field)
 * with fragment-space parallax occlusion shifts so pillars & gas filaments shift convincingly
 * in 3D as you orbit, with soft elliptical feathering (zero square borders).
 */
export function createDepthNebulaMaterial(
  tex: THREE.Texture,
  options?: {
    brightness?: number;
    edgeStart?: number;
    edgeEnd?: number;
    lumaKey?: number;
    parallaxStrength?: number;
    additive?: boolean;
    opacity?: number;
  }
): THREE.ShaderMaterial {
  const additive = options?.additive ?? true;
  return new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: tex },
      uBrightness: { value: options?.brightness ?? 1.08 },
      uEdgeStart: { value: options?.edgeStart ?? 0.5 },
      uEdgeEnd: { value: options?.edgeEnd ?? 0.96 },
      uLumaKey: { value: options?.lumaKey ?? 0.04 },
      uParallax: { value: options?.parallaxStrength ?? 0.045 },
      uOpacity: { value: options?.opacity ?? 1.0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vLocalView;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vec3 toCamWorld = normalize(cameraPosition - wp.xyz);
        // Approximate local view vector without requiring GLSL ES 3.00 inverse()
        mat3 rot = mat3(modelMatrix);
        vLocalView = normalize(vec3(
          dot(toCamWorld, rot[0]),
          dot(toCamWorld, rot[1]),
          dot(toCamWorld, rot[2])
        ));
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      uniform float uBrightness;
      uniform float uEdgeStart;
      uniform float uEdgeEnd;
      uniform float uLumaKey;
      uniform float uParallax;
      uniform float uOpacity;
      varying vec2 vUv;
      varying vec3 vLocalView;

      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float dist = length(p);
        float rectFade = smoothstep(1.0, 0.70, max(abs(p.x), abs(p.y)));
        float radialFade = 1.0 - smoothstep(uEdgeStart, uEdgeEnd, dist);
        float mask = radialFade * rectFade;
        if (mask < 0.004) discard;

        // 3-tap luminance-based parallax occlusion shift along local view ray
        vec2 viewDir = vLocalView.xy / max(0.35, abs(vLocalView.z));
        viewDir = clamp(viewDir, vec2(-1.6), vec2(1.6));

        vec2 uv0 = vUv;
        vec3 s0 = texture2D(uMap, uv0).rgb;
        float d0 = dot(s0, vec3(0.299, 0.587, 0.114));

        vec2 uv1 = clamp(vUv - viewDir * (d0 - 0.35) * uParallax * 0.65, 0.01, 0.99);
        vec3 s1 = texture2D(uMap, uv1).rgb;
        float d1 = dot(s1, vec3(0.299, 0.587, 0.114));

        vec2 uv2 = clamp(vUv - viewDir * ((d0 + d1) * 0.5 - 0.35) * uParallax, 0.01, 0.99);
        vec3 col = texture2D(uMap, uv2).rgb * uBrightness;

        float lum = dot(col, vec3(0.299, 0.587, 0.114));
        float lumaAlpha = smoothstep(uLumaKey, uLumaKey + 0.19, lum);
        // Subtle grazing-angle fade prevents sharp cardboard sliver when looking perfectly edge-on
        float face = smoothstep(0.06, 0.42, abs(vLocalView.z));
        float alpha = mask * (0.26 + 0.74 * lumaAlpha) * (0.38 + 0.62 * face) * uOpacity;
        if (alpha < 0.004) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    side: THREE.DoubleSide,
  });
}
