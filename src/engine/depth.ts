import { GLOW, INK, WATER } from './palette';

/**
 * The dive: each story section sits at a depth in metres (see `depth` in src/content/story.ts).
 * Darkness follows the log of the depth, as light fades in sea water: most of the change is in the
 * first few hundred metres, and the last sections are near black.
 */
export const MAX_DEPTH = 4200;

/** 0 at the surface → 1 at MAX_DEPTH. */
export function darkAt(metres: number): number {
  const m = Math.min(Math.max(metres, 0), MAX_DEPTH);
  return Math.log(1 + m / 40) / Math.log(1 + MAX_DEPTH / 40);
}

/** Sections at or past this darkness print light text on the dark water. */
export const DEEP_CARD = 0.5;

/** Where the print turns from ink on paper into light in the dark: it starts at DEEP_FROM darkness … */
export const DEEP_FROM = 0.4;
/** … and is all light at DEEP_TO. */
export const DEEP_TO = 0.78;

/** 0 ink on paper → 1 light in the dark, for a darkness 0–1. */
export function deepOf(dark: number): number {
  const t = Math.min(1, Math.max(0, (dark - DEEP_FROM) / (DEEP_TO - DEEP_FROM)));
  return t * t * (3 - 2 * t);
}

const rgb = (hex: string) => [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16));

/** Mix two hex colours (f = 0 → a, 1 → b), as a CSS hex string. */
function mixHex(a: string, b: string, f: number): string {
  const ca = rgb(a);
  const cb = rgb(b);
  return `#${ca.map((v, i) => Math.round(v + (cb[i] - v) * f).toString(16).padStart(2, '0')).join('')}`;
}

/** Colour of the descent line at a depth: ink near the surface, glow in the deep. */
export function lineAt(metres: number): string {
  return mixHex(INK, GLOW.aqua, deepOf(darkAt(metres)));
}

/** Water colour at a darkness, as a CSS hex string (the shader evaluates the same stops per pixel). */
export function waterAt(dark: number): string {
  let k = 1;
  while (k < WATER.length - 1 && dark > WATER[k].at) k++;
  const a = WATER[k - 1];
  const b = WATER[k];
  return mixHex(a.hex, b.hex, Math.min(1, Math.max(0, (dark - a.at) / (b.at - a.at))));
}
