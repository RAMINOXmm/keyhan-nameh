import type { UniverseNode } from '../../../types/universe';
import { buildBlackHoleVisual } from './blackHoles';
import { buildDeepSpaceVisual } from './deepSpace';
import { buildPlanetVisual } from './planets';
import { buildStarOrRemnantVisual } from './stars';
import { buildSystemVisual } from './systems';
import type { NodeVisual } from './types';

export type { NodeVisual } from './types';

const PLANET_ARCHETYPES = new Set([
  'earth',
  'rocky',
  'dwarf',
  'gas-giant',
  'ringed-giant',
  'ice-giant',
  'ocean-exo',
  'lava-exo',
]);

const BH_ARCHETYPES = new Set([
  'black-hole',
  'active-bh',
  'quasar',
  'triple-bh',
]);

const DEEP_SPACE_ARCHETYPES = new Set([
  'nebula',
  'supernova',
  'spiral-galaxy',
]);

export function createNodeVisual(node: UniverseNode, maxAnisotropy: number): NodeVisual {
  if (node.id === 'milky-way' || node.archetype === 'solar-system' || node.archetype === 'exo-system') {
    return buildSystemVisual(node);
  }
  if (PLANET_ARCHETYPES.has(node.archetype)) {
    return buildPlanetVisual(node, maxAnisotropy);
  }
  if (BH_ARCHETYPES.has(node.archetype)) {
    return buildBlackHoleVisual(node, maxAnisotropy);
  }
  if (DEEP_SPACE_ARCHETYPES.has(node.archetype)) {
    return buildDeepSpaceVisual(node, maxAnisotropy);
  }
  return buildStarOrRemnantVisual(node, maxAnisotropy);
}
