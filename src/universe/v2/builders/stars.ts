import * as THREE from 'three';
import type { UniverseNode } from '../../../types/universe';
import { bindTextureToMaterial } from '../assetManager';
import {
  createDeepSpacePhotoMaterial,
  createRelativisticJetMaterial,
  createSolarCoronaMaterial,
  createSolarPhotosphereMaterial,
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
  trackTex,
  type NodeVisual,
} from './types';

export function buildStarOrRemnantVisual(node: UniverseNode, maxAnisotropy: number): NodeVisual {
  const bag = createBag();
  const group = new THREE.Group();
  const r = node.displayRadius;
  const rng = mulberry32(hashString(node.id));
  const timeMats: THREE.ShaderMaterial[] = [];
  const spinners: Array<{ obj: THREE.Object3D; speed: number; axis: 'x' | 'y' | 'z' }> = [];
  const billboards: THREE.Object3D[] = [];

  if (node.id === 'sun') {
    const sunMat = trackMat(
      bag,
      createSolarPhotosphereMaterial(trackTex(bag, new THREE.Texture()))
    );
    bindTextureToMaterial(bag.assetKeys, 'sun', maxAnisotropy, (tex) => {
      sunMat.uniforms.uMap.value = tex;
    });
    timeMats.push(sunMat);
    const sunMesh = new THREE.Mesh(
      trackGeo(bag, new THREE.SphereGeometry(r, isMobileDevice() ? 52 : 76, isMobileDevice() ? 52 : 76)),
      sunMat
    );
    group.add(sunMesh);
    spinners.push({ obj: sunMesh, speed: 0.04, axis: 'y' });

    // Volumetric fiery corona streamer shell (larger smooth radius so outer fade hits zero)
    const coronaMat = trackMat(bag, createSolarCoronaMaterial('#ffd98c', '#ff7426'));
    timeMats.push(coronaMat);
    group.add(new THREE.Mesh(trackGeo(bag, new THREE.SphereGeometry(r * 1.48, 48, 48)), coronaMat));
    addHaloSprite(group, bag, '#ffb658', r * 4.8, 0.38);

    // Subtle magnetic prominence arcs around limb
    for (let i = 0; i < 4; i++) {
      const ang = (i / 4) * Math.PI * 2 + 0.4;
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(Math.cos(ang - 0.14) * r * 0.96, -r * 0.08, Math.sin(ang - 0.14) * r * 0.96),
        new THREE.Vector3(Math.cos(ang) * r * 1.18, r * 0.14, Math.sin(ang) * r * 1.18),
        new THREE.Vector3(Math.cos(ang + 0.14) * r * 0.96, r * 0.22, Math.sin(ang + 0.14) * r * 0.96),
      ]);
      const pGeo = trackGeo(bag, new THREE.TubeGeometry(curve, 18, r * 0.018, 6, false));
      const pMat = trackMat(
        bag,
        new THREE.MeshBasicMaterial({
          color: '#ff9640',
          transparent: true,
          opacity: 0.52,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      group.add(new THREE.Mesh(pGeo, pMat));
    }
  } else if (node.archetype === 'pulsar' || node.archetype === 'magnetar') {
    const isMagnetar = node.archetype === 'magnetar';
    const pStyles: Record<string, { core: string; edge: string; loop: string; tilt: number; speed: number; loops: number; wind?: boolean }> = {
      'crab-pulsar': { core: '#e8faff', edge: '#46c2ff', loop: '#62d4ff', tilt: 0.58, speed: 1.8, loops: 6, wind: true },
      'vela-pulsar': { core: '#e6fff8', edge: '#34e0b8', loop: '#6cf0d0', tilt: -0.46, speed: 1.35, loops: 4, wind: true },
      'psr-b1919': { core: '#fff4dc', edge: '#ffaa4a', loop: '#ffd088', tilt: 0.85, speed: 0.75, loops: 5 },
      'psr-j0740': { core: '#edf2ff', edge: '#7a98ff', loop: '#b0c4ff', tilt: 0.34, speed: 1.5, loops: 3 },
      'psr-j1748': { core: '#f6edff', edge: '#54f0ff', loop: '#9c88ff', tilt: 1.05, speed: 2.6, loops: 7 },
      'sgr-1806-20': { core: '#f5dcff', edge: '#cf52ff', loop: '#e688ff', tilt: 0.52, speed: 0.88, loops: 8, wind: true },
    };
    const ps = pStyles[node.id] ?? { core: '#e8f8ff', edge: '#64b8ff', loop: '#6cc8ff', tilt: 0.62, speed: 1.5, loops: 5 };

    // Tiny super-dense spinning neutron star
    const nsMat = trackMat(bag, createStarSurfaceMaterial(ps.core, ps.edge, '#ffffff', 9.0, 0.45, 2.0));
    timeMats.push(nsMat);
    const core = new THREE.Mesh(trackGeo(bag, new THREE.SphereGeometry(r * 0.24, 32, 32)), nsMat);
    group.add(core);
    addHaloSprite(group, bag, ps.edge, r * 2.4, 0.52, true);

    // Subtle pulsar wind nebula equatorial torus ring
    if (ps.wind) {
      const torus = new THREE.Mesh(
        trackGeo(bag, new THREE.TorusGeometry(r * 1.15, r * 0.08, 12, 64)),
        trackMat(
          bag,
          new THREE.MeshBasicMaterial({
            color: ps.edge,
            transparent: true,
            opacity: 0.16,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          })
        )
      );
      torus.rotation.x = Math.PI * 0.44;
      torus.rotation.y = ps.tilt * 0.3;
      group.add(torus);
    }

    // Inclined rotating synchrotron lighthouse beams
    const rotor = new THREE.Group();
    rotor.rotation.z = ps.tilt;
    group.add(rotor);
    spinners.push({ obj: rotor, speed: ps.speed, axis: 'y' });

    const bm = trackMat(bag, createRelativisticJetMaterial('#ffffff', ps.edge, isMagnetar ? 1.42 : 1.24));
    timeMats.push(bm);
    const bLen = r * 2.75;
    const bGeo = trackGeo(bag, new THREE.CylinderGeometry(r * (isMagnetar ? 0.36 : 0.28), r * 0.038, bLen, 20, 1, true));
    const bUp = new THREE.Mesh(bGeo, bm);
    bUp.position.y = bLen * 0.5 + r * 0.14;
    rotor.add(bUp);
    const bDn = new THREE.Mesh(bGeo, bm);
    bDn.rotation.z = Math.PI;
    bDn.position.y = -(bLen * 0.5 + r * 0.14);
    rotor.add(bDn);

    // Magnetic dipole field lines
    for (let i = 0; i < ps.loops; i++) {
      const a = (i / ps.loops) * Math.PI * 2;
      const rx = Math.cos(a);
      const rz = Math.sin(a);
      const rad = r * (isMagnetar ? 1.28 : 0.92 + (i % 2) * 0.14);
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, r * 0.18, 0),
        new THREE.Vector3(rx * rad * 0.82, r * 0.65, rz * rad * 0.82),
        new THREE.Vector3(rx * rad, 0, rz * rad),
        new THREE.Vector3(rx * rad * 0.82, -r * 0.65, rz * rad * 0.82),
        new THREE.Vector3(0, -r * 0.18, 0),
      ]);
      const lg = trackGeo(bag, new THREE.TubeGeometry(curve, 28, r * (isMagnetar ? 0.022 : 0.014), 6, false));
      const lm = trackMat(
        bag,
        new THREE.MeshBasicMaterial({
          color: ps.loop,
          transparent: true,
          opacity: isMagnetar ? 0.68 : 0.44,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      rotor.add(new THREE.Mesh(lg, lm));
    }
  } else if (node.archetype === 'white-dwarf') {
    const isEmerald = node.id === 'wd-j1330';
    const isWd1856 = node.id === 'wd-1856-b';
    const wdMat = trackMat(
      bag,
      createStarSurfaceMaterial(
        isEmerald ? '#9affda' : '#eef6ff',
        isEmerald ? '#26b888' : '#72a8ff',
        '#ffffff',
        8.0,
        0.24,
        1.75
      )
    );
    timeMats.push(wdMat);
    const dwarfR = isWd1856 ? r * 0.28 : r * 0.46;
    const dwarf = new THREE.Mesh(trackGeo(bag, new THREE.SphereGeometry(dwarfR, 36, 36)), wdMat);
    group.add(dwarf);
    addHaloSprite(group, bag, isEmerald ? '#54f0b0' : '#b8dcff', dwarfR * 5.2, 0.48, true);

    if (isWd1856) {
      // Iconic WD 1856+534 b: giant planet eclipsing a tiny Earth-sized white dwarf!
      const pMat = trackMat(
        bag,
        new THREE.MeshStandardMaterial({
          color: '#7da5d4',
          roughness: 0.72,
          metalness: 0.06,
        })
      );
      bindTextureToMaterial(bag.assetKeys, 'jupiter', maxAnisotropy, (tex) => {
        pMat.map = tex;
        pMat.needsUpdate = true;
      });
      const giantPivot = new THREE.Group();
      group.add(giantPivot);
      const giant = new THREE.Mesh(trackGeo(bag, new THREE.SphereGeometry(r * 0.72, 42, 42)), pMat);
      giant.position.set(r * 1.45, 0.12, r * 0.35);
      giantPivot.add(giant);
      spinners.push({ obj: giantPivot, speed: 0.22, axis: 'y' });
    } else if (isEmerald) {
      // Faint crystalline halo shell
      const ringGeo = trackGeo(bag, new THREE.TorusGeometry(r * 0.9, r * 0.015, 8, 64));
      const ringMat = trackMat(
        bag,
        new THREE.MeshBasicMaterial({
          color: '#6effcb',
          transparent: true,
          opacity: 0.36,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.rotation.x = Math.PI * 0.38;
      group.add(ring);
      spinners.push({ obj: ring, speed: 0.3, axis: 'z' });
    }
  } else {
    // Distinct per-star physical character (palette, convective cell scale, dust/debris rings)
    const isRedSuper = node.archetype === 'supergiant-red';
    const isBlue = node.archetype === 'star-blue';
    const isR136 = node.id === 'r136a1';

    const starProfiles: Record<string, { core: string; cool: string; hot: string; scale: number; hdr: number; corona: number; spike?: boolean; debris?: string }> = {
      'proxima-centauri': { core: '#e65836', cool: '#6c180e', hot: '#ff9d66', scale: 7.4, hdr: 1.3, corona: 1.46 },
      'alpha-centauri-a': { core: '#ffe294', cool: '#c87822', hot: '#fff7de', scale: 6.2, hdr: 1.38, corona: 1.48 },
      polaris: { core: '#fff1c4', cool: '#d9a44a', hot: '#ffffff', scale: 4.8, hdr: 1.48, corona: 1.56, spike: true },
      'sirius-a': { core: '#e0eeff', cool: '#64a2ff', hot: '#ffffff', scale: 5.8, hdr: 1.62, corona: 1.6, spike: true },
      vega: { core: '#c8e4ff', cool: '#3c84ff', hot: '#ffffff', scale: 6.8, hdr: 1.5, corona: 1.52, debris: '#9ecbff' },
      rigel: { core: '#9cc8ff', cool: '#1e58d6', hot: '#eaf6ff', scale: 4.2, hdr: 1.58, corona: 1.62, spike: true },
      r136a1: { core: '#b8e0ff', cool: '#3878ff', hot: '#ffffff', scale: 5.2, hdr: 1.65, corona: 1.6, spike: true },
      betelgeuse: { core: '#ff722a', cool: '#8a1a08', hot: '#ffda78', scale: 3.1, hdr: 1.32, corona: 1.52 },
      antares: { core: '#f24b26', cool: '#660c0e', hot: '#ffab5e', scale: 4.2, hdr: 1.28, corona: 1.5 },
      'uy-scuti': { core: '#ffa238', cool: '#993a0c', hot: '#ffe89c', scale: 3.6, hdr: 1.3, corona: 1.56 },
      'stephenson-2-18': { core: '#d93822', cool: '#4a0909', hot: '#ff9648', scale: 2.6, hdr: 1.26, corona: 1.54 },
    };
    const sp = starProfiles[node.id] ?? {
      core: isRedSuper ? '#ff7c3a' : isBlue ? '#b8e0ff' : '#ffe092',
      cool: isRedSuper ? '#96220a' : isBlue ? '#3878ff' : '#d6822a',
      hot: isRedSuper ? '#ffd87a' : isBlue ? '#ffffff' : '#fff8dc',
      scale: 5.5,
      hdr: 1.35,
      corona: 1.48,
    };

    const sm = trackMat(bag, createStarSurfaceMaterial(sp.core, sp.cool, sp.hot, sp.scale, isRedSuper ? 0.11 : 0.17, sp.hdr));
    timeMats.push(sm);

    const sphereR = isR136 ? r * 0.56 : r;
    const starMesh = new THREE.Mesh(
      trackGeo(bag, new THREE.SphereGeometry(sphereR, isMobileDevice() ? 40 : 60, isMobileDevice() ? 40 : 60)),
      sm
    );
    starMesh.rotation.y = rng() * Math.PI * 2;
    group.add(starMesh);
    spinners.push({ obj: starMesh, speed: isRedSuper ? 0.025 : 0.06, axis: 'y' });

    const cm = trackMat(bag, createSolarCoronaMaterial(sp.hot, sp.core));
    timeMats.push(cm);
    group.add(new THREE.Mesh(trackGeo(bag, new THREE.SphereGeometry(sphereR * sp.corona, 40, 40)), cm));
    addHaloSprite(group, bag, isBlue ? '#8ac8ff' : sp.core, sphereR * 4.8, isR136 ? 0.52 : 0.36, Boolean(sp.spike));

    // Vega's famous icy protoplanetary dust/debris ring!
    if (sp.debris) {
      const debrisCnt = isMobileDevice() ? 180 : 340;
      const dPos = new Float32Array(debrisCnt * 3);
      for (let i = 0; i < debrisCnt; i++) {
        const ang = rng() * Math.PI * 2;
        const rad = r * (1.7 + rng() * 0.85);
        dPos[i * 3] = Math.cos(ang) * rad;
        dPos[i * 3 + 1] = (rng() - 0.5) * r * 0.12;
        dPos[i * 3 + 2] = Math.sin(ang) * rad;
      }
      const dg = trackGeo(bag, new THREE.BufferGeometry());
      dg.setAttribute('position', new THREE.BufferAttribute(dPos, 3));
      const dRing = new THREE.Points(
        dg,
        trackMat(
          bag,
          new THREE.PointsMaterial({
            map: getGlowTexture(),
            color: sp.debris,
            size: r * 0.11,
            transparent: true,
            opacity: 0.44,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
          })
        )
      );
      dRing.rotation.x = 0.42;
      dRing.rotation.z = -0.18;
      group.add(dRing);
      spinners.push({ obj: dRing, speed: 0.08, axis: 'y' });
    }

    // R136a1 sits inside the REAL JWST Tarantula Nebula photograph (`weic2212a`)!
    if (isR136) {
      const tarMat = trackMat(
        bag,
        createDeepSpacePhotoMaterial(trackTex(bag, new THREE.Texture()), {
          brightness: 1.0,
          edgeStart: 0.48,
          edgeEnd: 0.96,
          additive: true,
          lumaKey: 0.05,
        })
      );
      bindTextureToMaterial(bag.assetKeys, 'ds_r136a1', maxAnisotropy, (tex) => {
        tarMat.uniforms.uMap.value = tex;
      });
      const plane = new THREE.Mesh(trackGeo(bag, new THREE.PlaneGeometry(r * 6.4, r * 3.7)), tarMat);
      plane.position.z = -r * 0.35;
      group.add(plane);
      billboards.push(plane);

      for (let i = 0; i < 9; i++) {
        const a = rng() * Math.PI * 2;
        const d = r * (0.65 + rng() * 0.95);
        addHaloSprite(group, bag, i % 2 === 0 ? '#a8d8ff' : '#ffffff', r * (0.28 + rng() * 0.25), 0.72, true).position.set(
          Math.cos(a) * d,
          (rng() - 0.5) * r * 0.85,
          Math.sin(a) * d * 0.6
        );
      }
    }

    if (node.id === 'sirius-a') {
      addHaloSprite(group, bag, '#d8ecff', r * 5.6, 0.32, true);
    }

    // Red supergiant convective dusty mass-loss envelope
    if (isRedSuper) {
      const cnt = isMobileDevice() ? 80 : 160;
      const pos = new Float32Array(cnt * 3);
      for (let i = 0; i < cnt; i++) {
        const u = rng();
        const th = rng() * Math.PI * 2;
        const ph = Math.acos(2 * rng() - 1);
        const rad = r * (1.28 + u * 0.95);
        pos[i * 3] = rad * Math.sin(ph) * Math.cos(th);
        pos[i * 3 + 1] = rad * Math.cos(ph);
        pos[i * 3 + 2] = rad * Math.sin(ph) * Math.sin(th);
      }
      const dg = trackGeo(bag, new THREE.BufferGeometry());
      dg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const dust = new THREE.Points(
        dg,
        trackMat(
          bag,
          new THREE.PointsMaterial({
            map: getGlowTexture(),
            color: sp.core,
            size: r * 0.3,
            transparent: true,
            opacity: 0.22,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
          })
        )
      );
      group.add(dust);
      spinners.push({ obj: dust, speed: 0.02, axis: 'y' });
    }
  }

  return {
    group,
    update: (elapsed, dt, cameraPos) => {
      for (let i = 0; i < timeMats.length; i++) timeMats[i].uniforms.uTime.value = elapsed;
      for (let i = 0; i < billboards.length; i++) billboards[i].lookAt(cameraPos);
      for (let i = 0; i < spinners.length; i++) spinners[i].obj.rotation[spinners[i].axis] += dt * spinners[i].speed;
    },
    dispose: () => disposeBag(bag),
  };
}
