import * as THREE from 'three';
import type { UniverseNode } from '../../../types/universe';
import { acquireV2Texture } from '../assetManager';
import {
  createKerrBlackHoleMaterial,
  createRelativisticJetMaterial,
  createStarSurfaceMaterial,
} from '../shaders';
import { getGlowTexture, isMobileDevice } from '../spriteMaps';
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

interface KerrInstance {
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
}

const TMP_CAM_LOCAL = new THREE.Vector3();

/**
 * Depth-only occluder sphere placed inside the event horizon so background polar jets,
 * companion gas streams, and orbiting S-stars are properly hidden behind the shadow.
 */
function addEventHorizonDepthMask(
  parent: THREE.Object3D,
  bag: ReturnType<typeof createBag>,
  radius: number
): THREE.Mesh {
  const mask = new THREE.Mesh(
    trackGeo(bag, new THREE.SphereGeometry(radius * 0.94, 32, 32)),
    trackMat(
      bag,
      new THREE.MeshBasicMaterial({
        color: '#000000',
        colorWrite: false,
        depthWrite: true,
        fog: false,
      })
    )
  );
  mask.renderOrder = -1;
  parent.add(mask);
  return mask;
}

function addKerrVolume(
  parent: THREE.Object3D,
  bag: ReturnType<typeof createBag>,
  skyTex: THREE.Texture,
  shadowR: number,
  boundRatio: number,
  opts: Omit<Parameters<typeof createKerrBlackHoleMaterial>[0], 'skyMap' | 'boundRatio' | 'shadowRadius' | 'maxSteps'>
): KerrInstance {
  const rsWorld = Math.max(1e-4, shadowR / 2.598);
  const outerR = rsWorld * boundRatio;
  const maxSteps = isMobileDevice() ? 36 : 58;

  const mat = trackMat(
    bag,
    createKerrBlackHoleMaterial({
      skyMap: skyTex,
      boundRatio,
      shadowRadius: shadowR,
      maxSteps,
      ...opts,
    })
  );

  const mesh = new THREE.Mesh(
    trackGeo(bag, new THREE.SphereGeometry(outerR, 40, 32)),
    mat
  );
  mesh.renderOrder = 0;
  mesh.frustumCulled = false;
  parent.add(mesh);

  return { mesh, mat };
}

export function buildBlackHoleVisual(node: UniverseNode, maxAnisotropy = 4): NodeVisual {
  const bag = createBag();
  const group = new THREE.Group();
  const r = node.displayRadius;
  const rng = mulberry32(hashString(node.id));
  const kerrInstances: KerrInstance[] = [];
  const jetMats: THREE.ShaderMaterial[] = [];
  const starMats: THREE.ShaderMaterial[] = [];
  const spinners: Array<{ obj: THREE.Object3D; speed: number; axis: 'x' | 'y' | 'z' }> = [];

  bag.assetKeys.push('milky_way_sky');
  const skyTex = acquireV2Texture('milky_way_sky', maxAnisotropy, (decoded) => {
    for (let i = 0; i < kerrInstances.length; i++) {
      kerrInstances[i].mat.uniforms.uSkyMap.value = decoded;
    }
  });

  if (node.id === 'j0148-triple') {
    // Triple supermassive black hole system: three live raymarched Kerr cores + tidal gas bridges
    const configs = [
      {
        pos: [-r * 0.62, r * 0.14, -r * 0.15] as const,
        rad: r * 0.24,
        tiltZ: 0.24,
        tiltX: 0.12,
        c1: '#fff4d4',
        c2: '#ff9b40',
        c3: '#7a220d',
        doppler: '#ffdba8',
        spin: 0.72,
      },
      {
        pos: [r * 0.56, -r * 0.1, r * 0.22] as const,
        rad: r * 0.19,
        tiltZ: -0.32,
        tiltX: -0.1,
        c1: '#e8f5ff',
        c2: '#5cb4ff',
        c3: '#18387a',
        doppler: '#b4e4ff',
        spin: 0.85,
      },
      {
        pos: [r * 0.08, r * 0.36, -r * 0.52] as const,
        rad: r * 0.16,
        tiltZ: 0.12,
        tiltX: 0.26,
        c1: '#ffe6d4',
        c2: '#e87654',
        c3: '#5a1e2e',
        doppler: '#ffc8b0',
        spin: 0.6,
      },
    ];

    for (const cfg of configs) {
      const p = new THREE.Group();
      p.position.set(cfg.pos[0], cfg.pos[1], cfg.pos[2]);
      p.rotation.z = cfg.tiltZ;
      p.rotation.x = cfg.tiltX;
      group.add(p);

      addEventHorizonDepthMask(p, bag, cfg.rad);
      kerrInstances.push(
        addKerrVolume(p, bag, skyTex, cfg.rad, 8.6, {
          spin: cfg.spin,
          diskOpacity: 0.92,
          diskInnerRs: 2.55,
          diskOuterRs: 7.4,
          diskThickness: 0.32,
          diskBrightness: 1.32,
          dopplerStrength: 0.62,
          spinSpeed: 0.58,
          innerColor: cfg.c1,
          midColor: cfg.c2,
          outerColor: cfg.c3,
          dopplerColor: cfg.doppler,
          photonRingColor: cfg.c1,
          photonRingIntensity: 1.05,
          lensStrength: 0.72,
        })
      );
    }

    // Glowing tidal plasma bridges linking the three merging SMBHs
    const bridgeCount = isMobileDevice() ? 220 : 420;
    const bPos = new Float32Array(bridgeCount * 3);
    const bCol = new Float32Array(bridgeCount * 3);
    const cA = new THREE.Color('#ffaf60');
    const cB = new THREE.Color('#70bcff');
    for (let i = 0; i < bridgeCount; i++) {
      const leg = i % 3;
      const a = configs[leg].pos;
      const b = configs[(leg + 1) % 3].pos;
      const t = rng();
      const arc = Math.sin(t * Math.PI) * r * 0.24;
      bPos[i * 3] = a[0] + (b[0] - a[0]) * t + (rng() - 0.5) * r * 0.14;
      bPos[i * 3 + 1] = a[1] + (b[1] - a[1]) * t + arc + (rng() - 0.5) * r * 0.1;
      bPos[i * 3 + 2] = a[2] + (b[2] - a[2]) * t + (rng() - 0.5) * r * 0.14;
      const mixC = cA.clone().lerp(cB, rng());
      bCol[i * 3] = mixC.r;
      bCol[i * 3 + 1] = mixC.g;
      bCol[i * 3 + 2] = mixC.b;
    }
    const bg = trackGeo(bag, new THREE.BufferGeometry());
    bg.setAttribute('position', new THREE.BufferAttribute(bPos, 3));
    bg.setAttribute('color', new THREE.BufferAttribute(bCol, 3));
    const bridge = new THREE.Points(
      bg,
      trackMat(
        bag,
        new THREE.PointsMaterial({
          map: getGlowTexture(),
          size: r * 0.16,
          vertexColors: true,
          transparent: true,
          opacity: 0.56,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        })
      )
    );
    bridge.renderOrder = 2;
    group.add(bridge);
    spinners.push({ obj: group, speed: 0.08, axis: 'y' });
  } else if (node.archetype === 'black-hole') {
    // Group 1 — Dormant stellar black holes (Gaia BH1, BH3, BH21):
    // Pure black shadow + live gravitational lensing of background Milky Way & stars only (zero disk).
    const shadowR = r * (node.id === 'gaia-bh3' ? 0.44 : 0.36);
    addEventHorizonDepthMask(group, bag, shadowR);

    kerrInstances.push(
      addKerrVolume(group, bag, skyTex, shadowR, 9.6, {
        spin: node.id === 'gaia-bh3' ? 0.38 : 0.22,
        diskOpacity: 0.0,
        diskInnerRs: 2.8,
        diskOuterRs: 6.0,
        diskThickness: 0.2,
        diskBrightness: 0.0,
        dopplerStrength: 0.0,
        spinSpeed: 0.0,
        innerColor: '#fff0d0',
        midColor: node.id === 'gaia-bh3' ? '#d98f44' : '#7cb8ff',
        outerColor: '#223355',
        dopplerColor: '#cce4ff',
        photonRingColor: node.id === 'gaia-bh21' ? '#ffe6be' : node.id === 'gaia-bh3' ? '#f5cfa0' : '#dcecff',
        photonRingIntensity: 0.62,
        lensStrength: 1.0,
      })
    );
  } else {
    // Group 2 — Active Black Holes (Sgr A*, Cygnus X-1, M87*, Holmberg 15A)
    // Group 3 — Supermassive Quasars (TON 618, Phoenix A)
    const isQuasar = node.archetype === 'quasar';
    const isM87 = node.id === 'm87-star';
    const isCygnus = node.id === 'cygnus-x1';
    const isHolmberg = node.id === 'holmberg-15a';
    const isPhoenix = node.id === 'phoenix-a';
    const isTon = node.id === 'ton-618';

    const shadowR = r * (isHolmberg ? 0.44 : isQuasar ? 0.31 : 0.32);
    const tilt = new THREE.Group();
    tilt.rotation.z = isM87 ? 0.32 : isCygnus ? -0.24 : isTon ? 0.18 : 0.12;
    tilt.rotation.x = 0.08;
    group.add(tilt);

    addEventHorizonDepthMask(tilt, bag, shadowR);

    const cfg = isTon
      ? {
          spin: 0.94,
          diskOpacity: 1.0,
          diskInnerRs: 2.35,
          diskOuterRs: 9.8,
          diskThickness: 0.36,
          diskBrightness: 1.56,
          dopplerStrength: 0.78,
          spinSpeed: 0.64,
          inner: '#fff9fe',
          mid: '#c69cff',
          outer: '#ff9640',
          doppler: '#a8dcff',
          ring: '#f2e8ff',
          ringIntensity: 1.28,
          boundRatio: 11.4,
        }
      : isPhoenix
        ? {
            spin: 0.9,
            diskOpacity: 0.98,
            diskInnerRs: 2.4,
            diskOuterRs: 9.4,
            diskThickness: 0.38,
            diskBrightness: 1.48,
            dopplerStrength: 0.72,
            spinSpeed: 0.56,
            inner: '#fff2e0',
            mid: '#ff5d78',
            outer: '#5298ff',
            doppler: '#9ee4ff',
            ring: '#ffd6e2',
            ringIntensity: 1.22,
            boundRatio: 11.0,
          }
        : isCygnus
          ? {
              // Cygnus X-1 near-extremal spin (~0.998) blue-white hot X-ray inner disk
              spin: 0.96,
              diskOpacity: 0.95,
              diskInnerRs: 2.32,
              diskOuterRs: 8.6,
              diskThickness: 0.28,
              diskBrightness: 1.38,
              dopplerStrength: 0.76,
              spinSpeed: 0.88,
              inner: '#eef8ff',
              mid: '#5eb8ff',
              outer: '#e88238',
              doppler: '#b2e6ff',
              ring: '#d4eeff',
              ringIntensity: 1.12,
              // Keep outer bounding sphere clear of companion star HDE 226868
              boundRatio: 9.8,
            }
          : isM87
            ? {
                spin: 0.88,
                diskOpacity: 0.96,
                diskInnerRs: 2.45,
                diskOuterRs: 9.2,
                diskThickness: 0.32,
                diskBrightness: 1.38,
                dopplerStrength: 0.82,
                spinSpeed: 0.48,
                inner: '#fff1c8',
                mid: '#f58224',
                outer: '#7a1c06',
                doppler: '#ffd996',
                ring: '#ffdfb0',
                ringIntensity: 1.16,
                boundRatio: 10.8,
              }
            : isHolmberg
              ? {
                  // Low-activity dusty amber accretion ring
                  spin: 0.42,
                  diskOpacity: 0.62,
                  diskInnerRs: 2.9,
                  diskOuterRs: 8.2,
                  diskThickness: 0.24,
                  diskBrightness: 0.96,
                  dopplerStrength: 0.42,
                  spinSpeed: 0.28,
                  inner: '#f2cb98',
                  mid: '#9e5428',
                  outer: '#3f180b',
                  doppler: '#e8b07a',
                  ring: '#d8a674',
                  ringIntensity: 0.72,
                  boundRatio: 9.8,
                }
              : {
                  // Sagittarius A* (moderate spin, warm golden-amber turbulent disk)
                  spin: 0.68,
                  diskOpacity: 0.94,
                  diskInnerRs: 2.52,
                  diskOuterRs: 9.0,
                  diskThickness: 0.3,
                  diskBrightness: 1.36,
                  dopplerStrength: 0.66,
                  spinSpeed: 0.52,
                  inner: '#fff3d2',
                  mid: '#e89b3c',
                  outer: '#6e240a',
                  doppler: '#ffe0a8',
                  ring: '#ffebd0',
                  ringIntensity: 1.14,
                  boundRatio: 10.6,
                };

    kerrInstances.push(
      addKerrVolume(tilt, bag, skyTex, shadowR, cfg.boundRatio, {
        spin: cfg.spin,
        diskOpacity: cfg.diskOpacity,
        diskInnerRs: cfg.diskInnerRs,
        diskOuterRs: cfg.diskOuterRs,
        diskThickness: cfg.diskThickness,
        diskBrightness: cfg.diskBrightness,
        dopplerStrength: cfg.dopplerStrength,
        spinSpeed: cfg.spinSpeed,
        innerColor: cfg.inner,
        midColor: cfg.mid,
        outerColor: cfg.outer,
        dopplerColor: cfg.doppler,
        photonRingColor: cfg.ring,
        photonRingIntensity: cfg.ringIntensity,
        lensStrength: isQuasar ? 1.0 : 0.92,
      })
    );

    // Relativistic collimated plasma jets starting cleanly outside polar ergosphere
    if (isM87 || isCygnus || isQuasar) {
      const jetLen = r * (isM87 ? 4.4 : isTon ? 4.8 : isPhoenix ? 4.0 : 2.8);
      const jetTopR = r * (isM87 ? 0.28 : isQuasar ? 0.34 : 0.15);
      const jetBotR = r * 0.036;
      const jm = trackMat(
        bag,
        createRelativisticJetMaterial(
          isPhoenix ? '#ffbfd6' : isM87 || isCygnus ? '#c4e4ff' : '#e6d8ff',
          isM87 || isCygnus ? '#3b9eff' : isPhoenix ? '#ff3d7a' : '#9c6bff',
          isQuasar ? 1.08 : 0.92
        )
      );
      jetMats.push(jm);

      const jetGeo = trackGeo(bag, new THREE.CylinderGeometry(jetTopR, jetBotR, jetLen, 24, 1, true));
      const jetUp = new THREE.Mesh(jetGeo, jm);
      jetUp.position.y = jetLen * 0.5 + shadowR * 1.04;
      jetUp.renderOrder = 2;
      tilt.add(jetUp);

      const jetDown = new THREE.Mesh(jetGeo, jm);
      jetDown.rotation.z = Math.PI;
      jetDown.position.y = -(jetLen * 0.5 + shadowR * 1.04);
      jetDown.renderOrder = 2;
      tilt.add(jetDown);
    }

    // Cygnus X-1 blue supergiant companion star HDE 226868 + curved tidal gas siphon
    if (isCygnus) {
      const compMat = trackMat(bag, createStarSurfaceMaterial('#b8dfff', '#4e8dff', '#ffffff', 5.2, 0.2, 1.38));
      starMats.push(compMat);
      const compR = r * 0.62;
      const comp = new THREE.Mesh(trackGeo(bag, new THREE.SphereGeometry(compR, 40, 40)), compMat);
      comp.position.set(r * 1.9, r * 0.25, -r * 0.3);
      group.add(comp);
      addHaloSprite(comp, bag, '#7bc4ff', compR * 3.8, 0.4);

      const streamCnt = isMobileDevice() ? 180 : 340;
      const sPos = new Float32Array(streamCnt * 3);
      for (let i = 0; i < streamCnt; i++) {
        const t = rng();
        sPos[i * 3] = r * (1.42 * (1 - t) + 0.62 * t);
        sPos[i * 3 + 1] = r * (0.2 * (1 - t) + Math.sin(t * Math.PI) * 0.35 + (rng() - 0.5) * 0.14);
        sPos[i * 3 + 2] = r * (-0.25 * (1 - t) - Math.sin(t * Math.PI) * 0.42 + (rng() - 0.5) * 0.14);
      }
      const sg = trackGeo(bag, new THREE.BufferGeometry());
      sg.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
      const stream = new THREE.Points(
        sg,
        trackMat(
          bag,
          new THREE.PointsMaterial({
            map: getGlowTexture(),
            color: '#8fd2ff',
            size: r * 0.17,
            transparent: true,
            opacity: 0.72,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
          })
        )
      );
      stream.renderOrder = 2;
      group.add(stream);
    }

    // S-star cluster orbiting Sagittarius A*
    if (node.id === 'sagittarius-a') {
      const sCount = 32;
      const sp = new Float32Array(sCount * 3);
      for (let i = 0; i < sCount; i++) {
        const a = rng() * Math.PI * 2;
        const rad = r * (1.3 + rng() * 1.45);
        sp[i * 3] = Math.cos(a) * rad;
        sp[i * 3 + 1] = (rng() - 0.5) * r * 1.1;
        sp[i * 3 + 2] = Math.sin(a) * rad;
      }
      const sg = trackGeo(bag, new THREE.BufferGeometry());
      sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
      const sStars = new THREE.Points(
        sg,
        trackMat(
          bag,
          new THREE.PointsMaterial({
            map: getGlowTexture(),
            color: '#e8efff',
            size: r * 0.12,
            transparent: true,
            opacity: 0.85,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
          })
        )
      );
      sStars.renderOrder = 2;
      group.add(sStars);
      spinners.push({ obj: sStars, speed: 0.06, axis: 'y' });
    }
  }

  return {
    group,
    update: (elapsed, dt, cameraPos) => {
      for (let i = 0; i < jetMats.length; i++) jetMats[i].uniforms.uTime.value = elapsed;
      for (let i = 0; i < starMats.length; i++) starMats[i].uniforms.uTime.value = elapsed;
      for (let i = 0; i < spinners.length; i++) {
        spinners[i].obj.rotation[spinners[i].axis] += dt * spinners[i].speed;
      }
      for (let i = 0; i < kerrInstances.length; i++) {
        const k = kerrInstances[i];
        k.mesh.updateMatrixWorld();
        TMP_CAM_LOCAL.copy(cameraPos);
        k.mesh.worldToLocal(TMP_CAM_LOCAL);
        k.mat.uniforms.uCamLocal.value.copy(TMP_CAM_LOCAL);
        k.mat.uniforms.uLocalToWorld.value.setFromMatrix4(k.mesh.matrixWorld);
        k.mat.uniforms.uTime.value = elapsed;
      }
    },
    dispose: () => disposeBag(bag),
  };
}
