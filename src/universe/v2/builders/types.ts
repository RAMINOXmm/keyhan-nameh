import * as THREE from 'three';
import { releaseV2Texture, type V2AssetKey } from '../assetManager';
import { getGlowTexture, getStarSparkleTexture } from '../spriteMaps';

export interface NodeVisual {
  group: THREE.Group;
  update: (elapsed: number, dt: number, cameraPos: THREE.Vector3) => void;
  dispose: () => void;
}

export interface DisposableBag {
  geometries: THREE.BufferGeometry[];
  materials: THREE.Material[];
  textures: THREE.Texture[];
  assetKeys: V2AssetKey[];
}

export function createBag(): DisposableBag {
  return { geometries: [], materials: [], textures: [], assetKeys: [] };
}

export function trackGeo<T extends THREE.BufferGeometry>(bag: DisposableBag, geo: T): T {
  bag.geometries.push(geo);
  return geo;
}

export function trackMat<T extends THREE.Material>(bag: DisposableBag, mat: T): T {
  bag.materials.push(mat);
  return mat;
}

export function trackTex<T extends THREE.Texture>(bag: DisposableBag, tex: T): T {
  bag.textures.push(tex);
  return tex;
}

export function disposeBag(bag: DisposableBag): void {
  for (let i = 0; i < bag.geometries.length; i++) bag.geometries[i].dispose();
  for (let i = 0; i < bag.materials.length; i++) bag.materials[i].dispose();
  for (let i = 0; i < bag.textures.length; i++) bag.textures[i].dispose();
  for (let i = 0; i < bag.assetKeys.length; i++) releaseV2Texture(bag.assetKeys[i]);
  bag.geometries.length = 0;
  bag.materials.length = 0;
  bag.textures.length = 0;
  bag.assetKeys.length = 0;
}

export function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function mulberry32(seed: number): () => number {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function addHaloSprite(
  parent: THREE.Object3D,
  bag: DisposableBag,
  colorHex: string,
  scale: number,
  opacity: number,
  sparkle = false
): THREE.Sprite {
  const mat = trackMat(
    bag,
    new THREE.SpriteMaterial({
      map: sparkle ? getStarSparkleTexture() : getGlowTexture(),
      color: new THREE.Color(colorHex),
      transparent: true,
      opacity,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(scale, scale, 1);
  parent.add(sprite);
  return sprite;
}
