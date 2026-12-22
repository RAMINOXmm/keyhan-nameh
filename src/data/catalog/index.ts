import { STARS_CATALOG } from './stars';
import { REMNANTS_CATALOG } from './remnants';
import { PLANETS_CATALOG } from './planets';
import { BLACK_HOLES_CATALOG } from './blackHoles';
import { SYSTEMS_CATALOG } from './systems';
import { NEBULAE_CATALOG } from './nebulae';
import type { CategoryId, CosmicObject } from '../../types/cosmos';

export const ALL_OBJECTS: CosmicObject[] = [
  ...BLACK_HOLES_CATALOG,
  ...STARS_CATALOG,
  ...REMNANTS_CATALOG,
  ...PLANETS_CATALOG,
  ...SYSTEMS_CATALOG,
  ...NEBULAE_CATALOG,
];

export const OBJECTS_BY_ID = new Map<string, CosmicObject>(
  ALL_OBJECTS.map((obj) => [obj.id, obj])
);

export function getObjectsByCategory(category: CategoryId | 'all'): CosmicObject[] {
  if (category === 'all') return ALL_OBJECTS;
  return ALL_OBJECTS.filter((o) => o.category === category);
}

export function getCategoryCount(category: CategoryId): number {
  return ALL_OBJECTS.filter((o) => o.category === category).length;
}

export const SCALE_OBJECTS = ALL_OBJECTS.filter((o) => Boolean(o.scale));
