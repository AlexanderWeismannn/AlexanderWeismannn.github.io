/**
 * Site palette: ocean blues, darkest to lightest.
 * The blocks and the card shadows (--c0 … --c5) use these.
 */
export const BLUES = {
  navy: '#22398F',
  deep: '#2F55CC',
  lagoon: '#3A9FC0',
  mid: '#5E8DE8',
  light: '#9DC2F4',
  pale: '#C4DCF9',
} as const;

export const PAPER = '#FFFFFF';
export const INK = '#2E2950';

/** The six block colours in order (navy, deep, lagoon, mid, light, pale), as used by the CSS. */
export const HEX: string[] = Object.values(BLUES);

/** CSS custom properties (--c0 … --c5) for the page wrapper. */
export const cssVars: Record<string, string> = Object.fromEntries(HEX.map((h, i) => [`--c${i}`, h]));

/**
 * The water behind the story, from the surface (0) to the abyss (1).
 * `at` is the darkness (see darkAt in depth.ts) where each colour is reached.
 */
export const WATER: { at: number; hex: string }[] = [
  { at: 0, hex: '#FFFFFF' },
  { at: 0.18, hex: '#E6F2FB' },
  { at: 0.38, hex: '#A9D2EC' },
  { at: 0.55, hex: '#3C78B4' },
  { at: 0.7, hex: '#163C70' },
  { at: 0.85, hex: '#0A1A3A' },
  { at: 1, hex: '#02050C' },
];

/** Bioluminescent inks for the deep print: light blues glow aqua, dark blues glow violet. */
export const GLOW = { aqua: '#45F0FF', violet: '#8E7BFF', core: '#E8FFFF' } as const;
