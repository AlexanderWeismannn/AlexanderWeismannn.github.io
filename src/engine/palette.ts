/**
 * Site palette. Edit BASE (the soft pastels) or VIBRANCE (0 = pastel, 1 = saturated);
 * everything else derives from them.
 */
export const BASE = ['#F6C6D0', '#FBD9B9', '#FFF1B8', '#C9E9D2', '#BFDDF2', '#D9CCF2'] as const;
export const BASE_NAMES = ['Blush', 'Peach', 'Butter', 'Mint', 'Sky', 'Lilac'] as const;
export const VIBRANCE = 0.85;

export const PAPER = '#FFFFFF';
export const INK = '#2E2950';

function rgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

/** Darken and saturate a colour in HSL space. */
export function boost(hex: string, v: number): string {
  const [r, g, b] = rgb(hex);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  let s = 0;
  let l = (max + min) / 2;
  if (d) {
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h /= 6;
  }
  l -= v * 0.17;
  s = Math.min(1, s + v * 0.2);
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const f = (t: number) => {
    t = (t + 1) % 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  const to = (x: number) =>
    Math.round(Math.max(0, Math.min(1, x)) * 255)
      .toString(16)
      .padStart(2, '0');
  return ('#' + to(f(h + 1 / 3)) + to(f(h)) + to(f(h - 1 / 3))).toUpperCase();
}

/** The six block colours actually used by the scene and the CSS. */
export const HEX: string[] = BASE.map((h) => boost(h, VIBRANCE));

/** CSS custom properties (--c0 … --c5) for the page wrapper. */
export const cssVars: Record<string, string> = Object.fromEntries(HEX.map((h, i) => [`--c${i}`, h]));
