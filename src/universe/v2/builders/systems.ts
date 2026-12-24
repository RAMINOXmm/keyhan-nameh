import * as THREE from 'three';
import type { UniverseNode } from '../../../types/universe';
import { createStarSurfaceMaterial } from '../shaders';
import { getGlowTexture } from '../spriteMaps';
import {
  addHaloSprite,
  createBag,
  disposeBag,
  trackGeo,
  trackMat,
  type NodeVisual,
} from './types';

function addHairlineOrbit(
  parent: THREE.Object3D,
  bag: ReturnType<typeof createBag>,
  radius: number,
  colorHex: string,
  opacity = 0.34
): THREE.LineLoop {
  const segs = 72;
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    pts.push(new THREE.Vector3(Math.cos(a) * radius, 0, Math.sin(a) * radius));
  }
  const g = trackGeo(bag, new THREE.BufferGeometry().setFromPoints(pts));
  const m = trackMat(
    bag,
    new THREE.LineBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity,
      depthWrite: false,
    })
  );
  const loop = new THREE.LineLoop(g, m);
  parent.add(loop);
  return loop;
}

export function buildSystemVisual(node: UniverseNode): NodeVisual {
  const bag = createBag();
  const group = new THREE.Group();
  const r = node.displayRadius;
  const starMats: THREE.ShaderMaterial[] = [];
  const movers: Array<(elapsed: number) => void> = [];

  if (node.id === 'trappist-1-system') {
    const hostMat = trackMat(bag, createStarSurfaceMaterial('#ff7048', '#8a1e0e', '#ffb878', 5.0, 0.2, 1.45));
    starMats.push(hostMat);
    group.add(new THREE.Mesh(trackGeo(bag, new THREE.SphereGeometry(r * 0.24, 32, 32)), hostMat));
    addHaloSprite(group, bag, '#ff6d42', r * 1.45, 0.56);

    const worldColors = ['#9c8e82', '#d4a67e', '#6ea8c9', '#4a98d8', '#7ac4d9', '#8cb4c9', '#a6c4db'];
    const radii = [0.58, 0.8, 1.05, 1.32, 1.62, 1.94, 2.28];
    const sizes = [0.055, 0.068, 0.062, 0.072, 0.068, 0.074, 0.058];
    const planets: THREE.Mesh[] = [];
    for (let i = 0; i < 7; i++) {
      addHairlineOrbit(group, bag, r * radii[i], i === 3 ? '#5cb8ff' : '#d98a6c', i === 3 ? 0.55 : 0.26);
      const pm = new THREE.Mesh(
        trackGeo(bag, new THREE.SphereGeometry(r * sizes[i], 20, 20)),
        trackMat(bag, new THREE.MeshStandardMaterial({ color: worldColors[i], roughness: 0.78 }))
      );
      group.add(pm);
      planets.push(pm);
    }
    movers.push((e) => {
      for (let i = 0; i < planets.length; i++) {
        const ang = i * 1.1 + e * (0.48 - i * 0.055);
        planets[i].position.set(Math.cos(ang) * r * radii[i], 0, Math.sin(ang) * r * radii[i]);
      }
    });
  } else if (node.id === 'alpha-centauri-system') {
    const aMat = trackMat(bag, createStarSurfaceMaterial('#ffe29c', '#cc802e', '#fff7e0', 5.0, 0.16, 1.48));
    const bMat = trackMat(bag, createStarSurfaceMaterial('#ffbe6e', '#a84d1a', '#ffe8be', 5.0, 0.18, 1.35));
    const pMat = trackMat(bag, createStarSurfaceMaterial('#e65836', '#781d12', '#ff9d66', 6.0, 0.22, 1.28));
    starMats.push(aMat, bMat, pMat);

    const starA = new THREE.Mesh(trackGeo(bag, new THREE.SphereGeometry(r * 0.28, 32, 32)), aMat);
    const starB = new THREE.Mesh(trackGeo(bag, new THREE.SphereGeometry(r * 0.22, 32, 32)), bMat);
    const starP = new THREE.Mesh(trackGeo(bag, new THREE.SphereGeometry(r * 0.11, 24, 24)), pMat);
    addHaloSprite(starA, bag, '#ffd98a', r * 1.4, 0.52);
    addHaloSprite(starB, bag, '#ffaa5c', r * 1.1, 0.45);
    addHaloSprite(starP, bag, '#ff6d42', r * 0.7, 0.42);
    addHairlineOrbit(group, bag, r * 0.78, '#f5d08a', 0.34);
    addHairlineOrbit(group, bag, r * 2.1, '#d87050', 0.22);
    group.add(starA, starB, starP);

    movers.push((e) => {
      const a = e * 0.28;
      starA.position.set(Math.cos(a) * r * 0.65, 0, Math.sin(a) * r * 0.65);
      starB.position.set(-Math.cos(a) * r * 0.9, 0.12, -Math.sin(a) * r * 0.9);
      const pa = e * 0.08 + 1.9;
      starP.position.set(Math.cos(pa) * r * 2.1, -0.35, Math.sin(pa) * r * 2.1);
    });
  } else {
    // Anchor markers for macro-scale nodes (`solar-system`, `milky-way`)
    const marker = new THREE.Sprite(
      trackMat(
        bag,
        new THREE.SpriteMaterial({
          map: getGlowTexture(),
          color: node.color,
          transparent: true,
          opacity: node.id === 'milky-way' ? 0.22 : 0.15,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        })
      )
    );
    marker.scale.set(r * 2.2, r * 2.2, 1);
    group.add(marker);
  }

  return {
    group,
    update: (elapsed) => {
      for (let i = 0; i < starMats.length; i++) starMats[i].uniforms.uTime.value = elapsed;
      for (let i = 0; i < movers.length; i++) movers[i](elapsed);
    },
    dispose: () => disposeBag(bag),
  };
}
