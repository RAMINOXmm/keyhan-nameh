import { ALL_OBJECTS, OBJECTS_BY_ID } from './catalog';
import { UNIVERSE_NODE_MAP } from './universeCoords';
import type { CosmicObject } from '../types/cosmos';

export interface TourChapter {
  index: number;
  label: string;
  startIndex: number;
  endIndex: number;
}

export interface TourRoute {
  id: string;
  title: string;
  shortTitle: string;
  subtitle: string;
  kind: 'core' | 'chip';
  accent: string;
  objectIds: string[];
  chapters: TourChapter[];
}

export const SOLAR_TOUR_ORDER: readonly string[] = [
  'earth',
  'sun',
  'mercury',
  'venus',
  'mars',
  'ceres',
  'jupiter',
  'saturn',
  'uranus',
  'neptune',
  'pluto',
  'solar-system',
];

const SOLAR_SET = new Set<string>(SOLAR_TOUR_ORDER);

const MILKY_WAY_HIGHLIGHTS: readonly string[] = [
  'earth',
  'proxima-centauri',
  'alpha-centauri-system',
  'sirius-a',
  'sirius-b',
  'vega',
  'polaris',
  'gaia-bh21',
  'betelgeuse',
  'orion-nebula',
  'pillars-of-creation',
  'crab-nebula',
  'crab-pulsar',
  'cygnus-x1',
  'carina-nebula',
  'sagittarius-a',
  'milky-way',
];

const COSMOS_CHAPTER_NAMES: readonly string[] = [
  'منظومه شمسی',
  'همسایگی خورشیدی',
  'کهکشان راه شیری',
  'کهکشان‌های همسایه',
  'کیهان دور',
];

function getChapterIndex(obj: CosmicObject): number {
  if (SOLAR_SET.has(obj.id)) return 0;
  const ly = obj.distance.lightYears;
  if (ly <= 55) return 1;
  if (ly <= 50_000) return 2;
  if (ly <= 5_000_000) return 3;
  return 4;
}

function sortOutwardFromEarth(objects: readonly CosmicObject[]): CosmicObject[] {
  const solarRank = new Map<string, number>();
  SOLAR_TOUR_ORDER.forEach((id, i) => solarRank.set(id, i));

  return [...objects].sort((a, b) => {
    const ra = solarRank.get(a.id);
    const rb = solarRank.get(b.id);
    if (ra !== undefined && rb !== undefined) return ra - rb;
    if (ra !== undefined) return -1;
    if (rb !== undefined) return 1;
    const lyDiff = a.distance.lightYears - b.distance.lightYears;
    if (Math.abs(lyDiff) > 1e-9) return lyDiff;
    return a.id.localeCompare(b.id);
  });
}

function filterValidIds(ids: readonly string[]): string[] {
  return ids.filter((id) => OBJECTS_BY_ID.has(id) && UNIVERSE_NODE_MAP.has(id));
}

function buildChapters(ids: readonly string[], useCosmicChapters: boolean): TourChapter[] {
  if (!useCosmicChapters || ids.length === 0) return [];
  const chapters: TourChapter[] = [];
  let curChapter = -1;
  let start = 0;

  ids.forEach((id, idx) => {
    const obj = OBJECTS_BY_ID.get(id);
    if (!obj) return;
    const ch = getChapterIndex(obj);
    if (ch !== curChapter) {
      if (curChapter >= 0) {
        chapters.push({
          index: curChapter,
          label: COSMOS_CHAPTER_NAMES[curChapter] ?? 'کیهان',
          startIndex: start,
          endIndex: idx - 1,
        });
      }
      curChapter = ch;
      start = idx;
    }
  });

  if (curChapter >= 0) {
    chapters.push({
      index: curChapter,
      label: COSMOS_CHAPTER_NAMES[curChapter] ?? 'کیهان',
      startIndex: start,
      endIndex: ids.length - 1,
    });
  }
  return chapters;
}

export function getObjectChapterLabel(id: string): string {
  const obj = OBJECTS_BY_ID.get(id);
  if (!obj) return '';
  return COSMOS_CHAPTER_NAMES[getChapterIndex(obj)] ?? '';
}

function buildAllTourRoutes(): TourRoute[] {
  const validAll = ALL_OBJECTS.filter((o) => UNIVERSE_NODE_MAP.has(o.id));
  const sortedAll = sortOutwardFromEarth(validAll);
  const fullCosmosIds = sortedAll.map((o) => o.id);

  const solarIds = filterValidIds(SOLAR_TOUR_ORDER);
  const milkyWayIds = filterValidIds(MILKY_WAY_HIGHLIGHTS);
  const blackHoleIds = sortOutwardFromEarth(
    validAll.filter((o) => o.category === 'blackHoles')
  ).map((o) => o.id);

  const exoIds = sortOutwardFromEarth(
    validAll.filter((o) => o.category === 'planets' && !SOLAR_SET.has(o.id))
  ).map((o) => o.id);
  const nebulaeIds = sortOutwardFromEarth(
    validAll.filter((o) => o.category === 'nebulae')
  ).map((o) => o.id);
  const starsIds = sortOutwardFromEarth(
    validAll.filter((o) => o.category === 'stars')
  ).map((o) => o.id);
  const remnantsIds = sortOutwardFromEarth(
    validAll.filter((o) => o.category === 'remnants')
  ).map((o) => o.id);
  const systemsIds = sortOutwardFromEarth(
    validAll.filter((o) => o.category === 'systems')
  ).map((o) => o.id);
  const new2026Ids = sortOutwardFromEarth(
    validAll.filter((o) => o.yearTag === '۲۰۲۶' || o.discovery.yearNum >= 2026)
  ).map((o) => o.id);

  return [
    {
      id: 'full-cosmos',
      title: 'سفر کامل کیهان',
      shortTitle: 'کل ۶۴ جرم',
      subtitle: 'از زمین تا دورترین مرزهای کشف‌شده در ۵ فصل مرتب‌شده بر اساس فاصله',
      kind: 'core',
      accent: '#e5b567',
      objectIds: fullCosmosIds,
      chapters: buildChapters(fullCosmosIds, true),
    },
    {
      id: 'solar-system',
      title: 'منظومه شمسی',
      shortTitle: 'منظومه شمسی',
      subtitle: 'از زمین و خورشید تا سیاره‌های یخی، سرس، پلوتو و نمای کل منظومه',
      kind: 'core',
      accent: '#63b3ed',
      objectIds: solarIds,
      chapters: [],
    },
    {
      id: 'milky-way',
      title: 'کهکشان راه شیری',
      shortTitle: 'راه شیری',
      subtitle: 'همسایگان خورشید، سحابی‌های مشهور و بقایای ستارگان تا قلب راه شیری',
      kind: 'core',
      accent: '#a78bfa',
      objectIds: milkyWayIds,
      chapters: [],
    },
    {
      id: 'black-holes',
      title: 'سیاهچاله‌ها و غول‌های تاریک',
      shortTitle: 'سیاهچاله‌ها',
      subtitle: 'از نزدیک‌ترین سیاهچاله خفته (Gaia BH21) تا هیولاهای کیهان دور',
      kind: 'core',
      accent: '#f59e0b',
      objectIds: blackHoleIds,
      chapters: [],
    },
    {
      id: 'chip-exoplanets',
      title: 'فراسیاره‌ها',
      shortTitle: 'فراسیاره‌ها',
      subtitle: 'دنیاهای سنگی، گدازه‌ای و غول‌های گازی گرد ستارگان دیگر',
      kind: 'chip',
      accent: '#38bdf8',
      objectIds: exoIds,
      chapters: [],
    },
    {
      id: 'chip-nebulae',
      title: 'سحابی‌ها',
      shortTitle: 'سحابی‌ها',
      subtitle: 'زایشگاه‌های ستاره‌ای و کفن‌های درخشان ستارگان مرده',
      kind: 'chip',
      accent: '#f472b6',
      objectIds: nebulaeIds,
      chapters: [],
    },
    {
      id: 'chip-stars',
      title: 'ستاره‌ها',
      shortTitle: 'ستاره‌ها',
      subtitle: 'از خورشید تا غول‌پیکرترین ابرغول‌های سرخ و آبی',
      kind: 'chip',
      accent: '#fbbf24',
      objectIds: starsIds,
      chapters: [],
    },
    {
      id: 'chip-remnants',
      title: 'بقایای ستارگان',
      shortTitle: 'بقایای ستارگان',
      subtitle: 'کوتوله‌های سفید، تپ‌اخترها، مگنتار و ابرنواخترها',
      kind: 'chip',
      accent: '#2dd4bf',
      objectIds: remnantsIds,
      chapters: [],
    },
    {
      id: 'chip-systems',
      title: 'منظومه‌ها و کهکشان‌ها',
      shortTitle: 'منظومه‌ها و کهکشان‌ها',
      subtitle: 'از منظومه TRAPPIST-1 تا آندرومدا و کهکشان گرداب',
      kind: 'chip',
      accent: '#818cf8',
      objectIds: systemsIds,
      chapters: [],
    },
    {
      id: 'chip-2026',
      title: 'کشفیات ۲۰۲۶',
      shortTitle: 'کشفیات ۲۰۲۶',
      subtitle: 'تازه‌ترین دستاوردهای رصدی ثبت‌شده در سال ۲۰۲۶',
      kind: 'chip',
      accent: '#34d399',
      objectIds: new2026Ids,
      chapters: [],
    },
  ];
}

export const TOUR_ROUTES: readonly TourRoute[] = buildAllTourRoutes();

export const TOUR_ROUTES_BY_ID = new Map<string, TourRoute>(
  TOUR_ROUTES.map((r) => [r.id, r])
);
