import type { CategoryId, CosmicObject } from '../types/cosmos';
import { UNIVERSE_NODE_MAP } from '../data/universeCoords';

/**
 * Curated high-contrast chromatic accents per category for dark-void UI.
 * Avoids uniform template gold across the entire interface.
 */
export const CATEGORY_ACCENTS: Record<CategoryId, string> = {
  blackHoles: '#f59e0b',
  stars: '#f6c978',
  planets: '#5ca9f5',
  nebulae: '#e879a8',
  remnants: '#4fd1c5',
  systems: '#9aa8ff',
};

function hexToRgb(hex: string): [number, number, number] | null {
  const clean = hex.trim().replace('#', '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return null;
  const n = parseInt(clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function clampChannel(v: number): number {
  return Math.max(0, Math.min(255, Math.round(v)));
}

/**
 * Gently lifts dark object colors so text, ticks, and borders always keep
 * crisp contrast against the pure-void (#020306) observatory canvas.
 */
export function ensureVoidContrast(hex: string, fallback = '#d4dbe8'): string {
  const rgb = hexToRgb(hex);
  if (!rgb) return fallback;
  const [r, g, b] = rgb;
  const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  if (lum >= 0.42) return hex;
  const boost = Math.min(1, 0.56 - lum) * 1.15;
  const lr = clampChannel(r + (245 - r) * boost);
  const lg = clampChannel(g + (246 - g) * boost);
  const lb = clampChannel(b + (250 - b) * boost);
  return `#${((1 << 24) + (lr << 16) + (lg << 8) + lb).toString(16).slice(1)}`;
}

/**
 * Returns the authentic dynamic UI accent hex for a given cosmic object.
 */
export function getObjectAccent(obj: CosmicObject | null | undefined): string {
  if (!obj) return '#d8dee9';
  const raw = obj.scale?.color || UNIVERSE_NODE_MAP.get(obj.id)?.color || CATEGORY_ACCENTS[obj.category];
  return ensureVoidContrast(raw, CATEGORY_ACCENTS[obj.category]);
}

/**
 * Returns the RGBA soft wash string for dynamic borders/highlights.
 */
export function hexWithAlpha(hex: string, alpha: number): string {
  const rgb = hexToRgb(hex);
  if (!rgb) return `rgba(216, 222, 233, ${alpha})`;
  return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${alpha})`;
}

export function getCategoryAccent(cat: CategoryId): string {
  return CATEGORY_ACCENTS[cat];
}
