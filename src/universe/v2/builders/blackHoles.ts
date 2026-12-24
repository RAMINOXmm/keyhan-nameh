import * as THREE from 'three';
import type { UniverseNode } from '../../../types/universe';
import {
  createEinsteinHaloMaterial,
  createRelativisticDiskMaterial,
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

function addEventHorizonShadow(
  parent: THREE.Object3D,
  bag: ReturnType<typeof createBag>,
  radius: number
): THREE.Mesh {
  const shadow = new THREE.Mesh(
    trackGeo(bag, new THREE.SphereGeometry(radius, 48, 48)),
    trackMat(bag, new THREE.MeshBasicMaterial({ color: '#000000' }))
  );
  parent.add(shadow);
  return shadow;
}

export function buildBlackHoleVisual(node: UniverseNode): NodeVisual {
  const bag = createBag();
  const group = new THREE.Group();
  const r = node.displayRadius;
  const rng = mulberry32(hashString(node.id));
  const diskMats: THREE.ShaderMaterial[] = [];
  const haloMats: THREE.ShaderMaterial[] = [];
  const jetMats: THREE.ShaderMaterial[] = [];
  const starMats: THREE.ShaderMaterial[] = [];
  const billboards: THREE.Object3D[] = [];
  const spinners: Array<{ obj: THREE.Object3D; speed: number; axis: 'x' | 'y' | 'z' }> = [];

  if (node.id === 'j0148-triple') {
    // Triple supermassive black hole system with intertwined gas bridges!
    const configs = [
      { pos: [-r * 0.62, r * 0.14, -r * 0.15], rad: r * 0.24, c1: '#fff2cf', c2: '#ff9b40', c3: '#7a220d' },
      { pos: [r * 0.56, -r * 0.1, r * 0.22], rad: r * 0.19, c1: '#e6f4ff', c2: '#5cb4ff', c3: '#18387a' },
      { pos: [r * 0.08, r * 0.36, -r * 0.52], rad: r * 0.16, c1: '#ffe6d4', c2: '#e87654', c3: '#5a1e2e' },
    ];
    const pivots: THREE.Group[] = [];
    for (const cfg of configs) {
      const p = new THREE.Group();
      p.position.set(cfg.pos[0], cfg.pos[1], cfg.pos[2]);
      group.add(p);
      pivots.push(p);

      addEventHorizonShadow(p, bag, cfg.rad);
      const dm = trackMat(bag, createRelativisticDiskMaterial({ innerColor: cfg.c1, midColor: cfg.c2, outerColor: cfg.c3, brightness: 1.55 }));
      const dmMesh = new THREE.Mesh(trackGeo(bag, new THREE.PlaneGeometry(cfg.rad * 5.8, cfg.rad * 5.8)), dm);
      dmMesh.rotation.x = -Math.PI * 0.42;
      p.add(dmMesh);
      diskMats.push(dm);

      const hm = trackMat(bag, createEinsteinHaloMaterial(cfg.c1, cfg.c2, 1.35, 0.72));
      const hMesh = new THREE.Mesh(trackGeo(bag, new THREE.PlaneGeometry(cfg.rad * 5.0, cfg.rad * 5.0)), hm);
      p.add(hMesh);
      haloMats.push(hm);
      billboards.push(hMesh);
    }

    // Glowing tidal bridge filaments connecting the three BHs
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
          size: r * 0.18,
          vertexColors: true,
          transparent: true,
          opacity: 0.65,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        })
      )
    );
    group.add(bridge);
    spinners.push({ obj: group, speed: 0.08, axis: 'y' });
  } else if (node.archetype === 'black-hole') {
    // Dormant stellar black holes (Gaia BH1, BH3, BH21): stark shadow + razor Einstein lensing ring
    const shadowR = r * (node.id === 'gaia-bh3' ? 0.44 : 0.36);
    addEventHorizonShadow(group, bag, shadowR);

    const hm = trackMat(
      bag,
      createEinsteinHaloMaterial(
        node.id === 'gaia-bh21' ? '#ffe0b0' : '#fff0cf',
        node.id === 'gaia-bh3' ? '#d98f44' : '#7cb8ff',
        1.25,
        0.55
      )
    );
    const hMesh = new THREE.Mesh(trackGeo(bag, new THREE.PlaneGeometry(shadowR * 5.2, shadowR * 5.2)), hm);
    group.add(hMesh);
    haloMats.push(hm);
    billboards.push(hMesh);

    // Subtle wispy background microlensing star arcs
    const arcCnt = isMobileDevice() ? 90 : 180;
    const ap = new Float32Array(arcCnt * 3);
    for (let i = 0; i < arcCnt; i++) {
      const ang = rng() * Math.PI * 2;
      const rad = shadowR * (1.28 + rng() * 1.4);
      ap[i * 3] = Math.cos(ang) * rad;
      ap[i * 3 + 1] = Math.sin(ang) * rad;
      ap[i * 3 + 2] = (rng() - 0.5) * r * 0.18;
    }
    const ag = trackGeo(bag, new THREE.BufferGeometry());
    ag.setAttribute('position', new THREE.BufferAttribute(ap, 3));
    const lensDust = new THREE.Points(
      ag,
      trackMat(
        bag,
        new THREE.PointsMaterial({
          map: getGlowTexture(),
          color: node.secondaryColor ?? '#ffd499',
          size: r * 0.085,
          transparent: true,
          opacity: 0.48,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        })
      )
    );
    group.add(lensDust);
    billboards.push(lensDust);
  } else {
    // Active Black Holes & Quasars: Sgr A*, Cygnus X-1, M87*, Holmberg 15A, Phoenix A, TON 618
    const isQuasar = node.archetype === 'quasar';
    const isM87 = node.id === 'm87-star';
    const isCygnus = node.id === 'cygnus-x1';
    const isHolmberg = node.id === 'holmberg-15a';
    const isPhoenix = node.id === 'phoenix-a';
    const isTon = node.id === 'ton-618';

    const shadowR = r * (isHolmberg ? 0.46 : isQuasar ? 0.3 : 0.32);
    const tilt = new THREE.Group();
    tilt.rotation.z = isM87 ? 0.32 : isCygnus ? -0.26 : isTon ? 0.18 : 0.12;
    tilt.rotation.x = 0.24;
    group.add(tilt);

    addEventHorizonShadow(tilt, bag, shadowR);

    const diskPalette = isTon
      ? { inner: '#fff7fa', mid: '#c69cff', outer: '#ff9640', doppler: '#a8d8ff', bright: 1.95, scale: 8.6 }
      : isPhoenix
        ? { inner: '#fff1d8', mid: '#ff5d78', outer: '#5298ff', doppler: '#9ee4ff', bright: 1.75, scale: 7.4 }
        : isCygnus
          ? { inner: '#ffffff', mid: '#6cc4ff', outer: '#ff9442', doppler: '#b8e8ff', bright: 1.65, scale: 6.2 }
          : isM87
            ? { inner: '#fff2cf', mid: '#ff8a2a', outer: '#8a2208', doppler: '#ffd89a', bright: 1.62, scale: 6.8 }
            : isHolmberg
              ? { inner: '#f5cfa0', mid: '#a85b2e', outer: '#4a1c0d', doppler: '#e8b07a', bright: 1.25, scale: 6.2 }
              : { inner: '#fff5d9', mid: '#f5a844', outer: '#7c2b0e', doppler: '#ffe4a8', bright: 1.68, scale: 6.9 }; // Sagittarius A*

    const dm = trackMat(
      bag,
      createRelativisticDiskMaterial({
        innerColor: diskPalette.inner,
        midColor: diskPalette.mid,
        outerColor: diskPalette.outer,
        dopplerColor: diskPalette.doppler,
        innerRadiusRatio: isHolmberg ? 0.38 : 0.27,
        dopplerStrength: isM87 ? 0.72 : 0.56,
        brightness: diskPalette.bright,
        spinSpeed: isTon ? 0.55 : isCygnus ? 0.78 : 0.44,
        swirlTightness: isHolmberg ? 10.0 : 7.2,
      })
    );
    const disk = new THREE.Mesh(
      trackGeo(bag, new THREE.PlaneGeometry(shadowR * diskPalette.scale, shadowR * diskPalette.scale)),
      dm
    );
    disk.rotation.x = -Math.PI / 2;
    tilt.add(disk);
    diskMats.push(dm);

    // Secondary thin warped Einstein photon ring wrapping behind/over the shadow
    const hm = trackMat(
      bag,
      createEinsteinHaloMaterial(diskPalette.inner, diskPalette.mid, isQuasar ? 1.65 : 1.38, isHolmberg ? 0.46 : 0.85)
    );
    const halo = new THREE.Mesh(
      trackGeo(bag, new THREE.PlaneGeometry(shadowR * 4.85, shadowR * 4.85)),
      hm
    );
    group.add(halo);
    haloMats.push(hm);
    billboards.push(halo);

    // Core glow bloom halo
    addHaloSprite(group, bag, diskPalette.mid, r * (isQuasar ? 3.8 : 2.3), isQuasar ? 0.34 : 0.16);

    // Relativistic collimated plasma jets on M87*, Cygnus X-1, Phoenix A, TON 618
    if (isM87 || isCygnus || isQuasar) {
      const jetLen = r * (isM87 ? 4.4 : isTon ? 4.8 : isPhoenix ? 4.0 : 2.8);
      const jetTopR = r * (isM87 ? 0.28 : isQuasar ? 0.36 : 0.16);
      const jetBotR = r * 0.04;
      const jm = trackMat(
        bag,
        createRelativisticJetMaterial(
          isPhoenix ? '#ffbfd6' : isM87 || isCygnus ? '#c4e4ff' : '#e6d8ff',
          isM87 || isCygnus ? '#3b9eff' : isPhoenix ? '#ff3d7a' : '#9c6bff',
          isQuasar ? 1.18 : 1.02
        )
      );
      jetMats.push(jm);

      const jetGeo = trackGeo(bag, new THREE.CylinderGeometry(jetTopR, jetBotR, jetLen, 24, 1, true));
      const jetUp = new THREE.Mesh(jetGeo, jm);
      jetUp.position.y = jetLen * 0.5 + shadowR * 0.4;
      tilt.add(jetUp);

      const jetDown = new THREE.Mesh(jetGeo, jm);
      jetDown.rotation.z = Math.PI;
      jetDown.position.y = -(jetLen * 0.5 + shadowR * 0.4);
      tilt.add(jetDown);
    }

    // Cygnus X-1 iconic blue supergiant companion star HDE 226868 + curved gas siphon!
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
        sPos[i * 3] = r * (1.42 * (1 - t) + 0.55 * t);
        sPos[i * 3 + 1] = r * (0.2 * (1 - t) + Math.sin(t * Math.PI) * 0.35 + (rng() - 0.5) * 0.14);
        sPos[i * 3 + 2] = r * (-0.25 * (1 - t) - Math.sin(t * Math.PI) * 0.42 + (rng() - 0.5) * 0.14);
      }
      const sg = trackGeo(bag, new THREE.BufferGeometry());
      sg.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
      group.add(
        new THREE.Points(
          sg,
          trackMat(
            bag,
            new THREE.PointsMaterial({
              map: getGlowTexture(),
              color: '#8fd2ff',
              size: r * 0.18,
              transparent: true,
              opacity: 0.72,
              depthWrite: false,
              blending: THREE.AdditiveBlending,
            })
          )
        )
      );
    }

    // S-star cluster orbiting Sagittarius A*
    if (node.id === 'sagittarius-a') {
      const sCount = 32;
      const sp = new Float32Array(sCount * 3);
      for (let i = 0; i < sCount; i++) {
        const a = rng() * Math.PI * 2;
        const rad = r * (1.25 + rng() * 1.45);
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
      group.add(sStars);
      spinners.push({ obj: sStars, speed: 0.06, axis: 'y' });
    }
  }

  return {
    group,
    update: (elapsed, dt, cameraPos) => {
      for (let i = 0; i < diskMats.length; i++) diskMats[i].uniforms.uTime.value = elapsed;
      for (let i = 0; i < haloMats.length; i++) haloMats[i].uniforms.uTime.value = elapsed;
      for (let i = 0; i < jetMats.length; i++) jetMats[i].uniforms.uTime.value = elapsed;
      for (let i = 0; i < starMats.length; i++) starMats[i].uniforms.uTime.value = elapsed;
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
