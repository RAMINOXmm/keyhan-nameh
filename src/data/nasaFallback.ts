import type { NasaExoplanet } from '../types/cosmos';

/**
 * Curated published NASA Exoplanet Archive snapshot (real confirmed planets)
 * Used as instant initial state and transparent fallback if direct browser CORS/network blocks live TAP requests.
 */
export const NASA_SNAPSHOT_EXOPLANETS: NasaExoplanet[] = [
  { pl_name: 'Proxima Cen b', hostname: 'Proxima Cen', discoverymethod: 'Radial Velocity', disc_year: 2016, disc_facility: 'La Silla Observatory', sy_dist: 1.30, pl_rade: 1.03, pl_bmasse: 1.07, pl_orbper: 11.186, pl_eqt: 234, st_teff: 3050 },
  { pl_name: 'TRAPPIST-1 e', hostname: 'TRAPPIST-1', discoverymethod: 'Transit', disc_year: 2017, disc_facility: 'La Silla Observatory', sy_dist: 12.47, pl_rade: 0.92, pl_bmasse: 0.692, pl_orbper: 6.101, pl_eqt: 251, st_teff: 2566 },
  { pl_name: 'TRAPPIST-1 f', hostname: 'TRAPPIST-1', discoverymethod: 'Transit', disc_year: 2017, disc_facility: 'La Silla Observatory', sy_dist: 12.47, pl_rade: 1.045, pl_bmasse: 1.039, pl_orbper: 9.208, pl_eqt: 219, st_teff: 2566 },
  { pl_name: 'TRAPPIST-1 g', hostname: 'TRAPPIST-1', discoverymethod: 'Transit', disc_year: 2017, disc_facility: 'La Silla Observatory', sy_dist: 12.47, pl_rade: 1.129, pl_bmasse: 1.321, pl_orbper: 12.353, pl_eqt: 199, st_teff: 2566 },
  { pl_name: 'Kepler-186 f', hostname: 'Kepler-186', discoverymethod: 'Transit', disc_year: 2014, disc_facility: 'Kepler', sy_dist: 178.5, pl_rade: 1.17, pl_bmasse: 1.44, pl_orbper: 129.94, pl_eqt: 188, st_teff: 3755 },
  { pl_name: 'Kepler-452 b', hostname: 'Kepler-452', discoverymethod: 'Transit', disc_year: 2015, disc_facility: 'Kepler', sy_dist: 551.8, pl_rade: 1.63, pl_bmasse: 3.29, pl_orbper: 384.84, pl_eqt: 265, st_teff: 5757 },
  { pl_name: 'Kepler-22 b', hostname: 'Kepler-22', discoverymethod: 'Transit', disc_year: 2011, disc_facility: 'Kepler', sy_dist: 195.0, pl_rade: 2.10, pl_bmasse: 9.1, pl_orbper: 289.86, pl_eqt: 262, st_teff: 5596 },
  { pl_name: '51 Peg b', hostname: '51 Peg', discoverymethod: 'Radial Velocity', disc_year: 1995, disc_facility: 'Haute-Provence Observatory', sy_dist: 15.46, pl_rade: 14.3, pl_bmasse: 146.2, pl_orbper: 4.231, pl_eqt: 1284, st_teff: 5793 },
  { pl_name: '55 Cnc e', hostname: '55 Cnc', discoverymethod: 'Radial Velocity', disc_year: 2004, disc_facility: 'McDonald Observatory', sy_dist: 12.59, pl_rade: 1.875, pl_bmasse: 7.99, pl_orbper: 0.737, pl_eqt: 1958, st_teff: 5172 },
  { pl_name: 'HD 189733 b', hostname: 'HD 189733', discoverymethod: 'Radial Velocity', disc_year: 2005, disc_facility: 'Haute-Provence Observatory', sy_dist: 19.76, pl_rade: 12.66, pl_bmasse: 359.1, pl_orbper: 2.219, pl_eqt: 1201, st_teff: 5052 },
  { pl_name: 'WASP-121 b', hostname: 'WASP-121', discoverymethod: 'Transit', disc_year: 2016, disc_facility: 'SuperWASP-South', sy_dist: 263.1, pl_rade: 19.65, pl_bmasse: 367.7, pl_orbper: 1.275, pl_eqt: 2358, st_teff: 6460 },
  { pl_name: 'K2-18 b', hostname: 'K2-18', discoverymethod: 'Transit', disc_year: 2015, disc_facility: 'K2', sy_dist: 38.03, pl_rade: 2.61, pl_bmasse: 8.63, pl_orbper: 32.94, pl_eqt: 255, st_teff: 3457 },
  { pl_name: 'TOI-700 d', hostname: 'TOI-700', discoverymethod: 'Transit', disc_year: 2020, disc_facility: 'Transiting Exoplanet Survey Satellite (TESS)', sy_dist: 31.13, pl_rade: 1.073, pl_bmasse: 1.25, pl_orbper: 37.424, pl_eqt: 268, st_teff: 3459 },
  { pl_name: 'TOI-700 e', hostname: 'TOI-700', discoverymethod: 'Transit', disc_year: 2023, disc_facility: 'Transiting Exoplanet Survey Satellite (TESS)', sy_dist: 31.13, pl_rade: 0.953, pl_bmasse: 0.818, pl_orbper: 27.81, pl_eqt: 273, st_teff: 3459 },
  { pl_name: 'LHS 1140 b', hostname: 'LHS 1140', discoverymethod: 'Transit', disc_year: 2017, disc_facility: 'MEarth Project', sy_dist: 14.99, pl_rade: 1.73, pl_bmasse: 5.60, pl_orbper: 24.737, pl_eqt: 226, st_teff: 3096 },
  { pl_name: 'Gliese 12 b', hostname: 'Gliese 12', discoverymethod: 'Transit', disc_year: 2024, disc_facility: 'Transiting Exoplanet Survey Satellite (TESS)', sy_dist: 12.17, pl_rade: 0.958, pl_bmasse: 0.88, pl_orbper: 12.761, pl_eqt: 315, st_teff: 3296 },
  { pl_name: 'LP 890-9 c', hostname: 'LP 890-9', discoverymethod: 'Transit', disc_year: 2022, disc_facility: 'SPECULOOS Southern Observatory', sy_dist: 32.43, pl_rade: 1.367, pl_bmasse: null, pl_orbper: 8.457, pl_eqt: 272, st_teff: 2850 },
  { pl_name: 'WD 1856+534 b', hostname: 'WD 1856+534', discoverymethod: 'Transit', disc_year: 2020, disc_facility: 'Transiting Exoplanet Survey Satellite (TESS)', sy_dist: 24.75, pl_rade: 10.4, pl_bmasse: 4380, pl_orbper: 1.408, pl_eqt: 163, st_teff: 4710 },
  { pl_name: 'HR 8799 e', hostname: 'HR 8799', discoverymethod: 'Imaging', disc_year: 2010, disc_facility: 'W. M. Keck Observatory', sy_dist: 41.24, pl_rade: 12.8, pl_bmasse: 2860, pl_orbper: 18000, pl_eqt: 1150, st_teff: 7430 },
  { pl_name: 'beta Pic b', hostname: 'beta Pic', discoverymethod: 'Imaging', disc_year: 2008, disc_facility: 'Paranal Observatory', sy_dist: 19.63, pl_rade: 15.7, pl_bmasse: 3496, pl_orbper: 8620, pl_eqt: 1700, st_teff: 8052 },
  { pl_name: 'PSR B1257+12 b', hostname: 'PSR B1257+12', discoverymethod: 'Pulsar Timing', disc_year: 1994, disc_facility: 'Arecibo Observatory', sy_dist: 710, pl_rade: 0.34, pl_bmasse: 0.02, pl_orbper: 25.262, pl_eqt: null, st_teff: null },
  { pl_name: 'OGLE-2005-BLG-390L b', hostname: 'OGLE-2005-BLG-390L', discoverymethod: 'Microlensing', disc_year: 2006, disc_facility: 'OGLE', sy_dist: 6600, pl_rade: 2.2, pl_bmasse: 5.5, pl_orbper: 3500, pl_eqt: 50, st_teff: null },
  { pl_name: 'WASP-39 b', hostname: 'WASP-39', discoverymethod: 'Transit', disc_year: 2011, disc_facility: 'SuperWASP', sy_dist: 214.0, pl_rade: 14.3, pl_bmasse: 89.0, pl_orbper: 4.055, pl_eqt: 1116, st_teff: 5400 },
  { pl_name: 'TOI-1452 b', hostname: 'TOI-1452', discoverymethod: 'Transit', disc_year: 2022, disc_facility: 'Transiting Exoplanet Survey Satellite (TESS)', sy_dist: 30.51, pl_rade: 1.672, pl_bmasse: 4.82, pl_orbper: 11.062, pl_eqt: 326, st_teff: 3185 },
];
