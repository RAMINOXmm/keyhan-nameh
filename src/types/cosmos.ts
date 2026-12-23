export type CategoryId =
  | 'stars'
  | 'remnants'
  | 'planets'
  | 'blackHoles'
  | 'systems'
  | 'nebulae';

export interface SourceLink {
  label: string;
  url: string;
}

export interface ObjectSections {
  structure: string;
  upClose: string;
  observation: string;
}

export interface CosmicObject {
  id: string;
  name: string;
  englishName: string;
  catalogId?: string;
  category: CategoryId;
  subtype: string;
  image: string;
  featured?: boolean;
  yearTag?: string; // e.g. '۲۰۲۶' for cutting-edge discoveries
  shortDesc: string;
  summary: string;
  discovery: {
    year: string;
    yearNum: number; // for sorting
    by: string;
    method: string;
    status: 'تأییدشده' | 'کاندیدای علمی' | 'تاریخی';
  };
  distance: {
    label: string;
    lightYears: number; // 0 for Earth/Sun approximate negligible
    travelHint?: string;
  };
  specs: {
    mass: string;
    radius: string;
    temperature: string;
    age: string;
    comparisonEarthOrSun: string;
  };
  scale?: {
    radiusKm: number; // used in Cosmic Scale Comparator
    massLabel: string;
    color: string;
    isBlackHole?: boolean;
  };
  lifecycle: {
    origin: string;
    stage: string;
    fate: string;
  };
  sections?: ObjectSections;
  specialNote?: {
    title: string;
    value: string;
  };
  facts: string[];
  sources: SourceLink[];
}

export interface CategoryMeta {
  id: CategoryId;
  name: string;
  shortName: string;
  description: string;
  image: string;
  accent: string;
}

export interface NasaExoplanet {
  pl_name: string;
  hostname: string;
  discoverymethod: string;
  disc_year: number | null;
  disc_facility: string;
  sy_dist: number | null; // parsecs
  pl_rade: number | null; // Earth radii
  pl_bmasse: number | null; // Earth masses
  pl_orbper: number | null; // days
  pl_eqt: number | null; // Kelvin
  st_teff: number | null; // Kelvin
}

export type TimelineEra = 'all' | 'classical' | 'space-age' | 'exoplanets' | 'jwst-gaia';

export interface TimelineEvent {
  id: string;
  year: string;
  sortYear: number;
  era: Exclude<TimelineEra, 'all'>;
  title: string;
  summary: string;
  mission: string;
  relatedObjectId?: string;
  sourceUrl?: string;
  highlight?: boolean;
}
