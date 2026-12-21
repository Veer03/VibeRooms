export type Rgb = readonly [number, number, number];

export type MotePalette = {
  /** How the layer composites over the sunlit paper or after-hours room. */
  blend: 'multiply' | 'screen';
  /** Accent, warm lamp, teal, rose, neutral, and a rare bright glint. */
  colors: readonly Rgb[];
  alpha: number;
};

export type Mote = {
  id: number;
  /** Normalised resting position (0..1) across the viewport. */
  x: number;
  y: number;
  /** 0..1 — nearer motes are larger, brighter, and drift further. */
  depth: number;
  radius: number;
  phase: number;
  driftX: number;
  driftY: number;
  speed: number;
  twinkle: number;
  color: number;
  /** A minority of motes also answer the page scroll. */
  reactive: boolean;
  /** Fraction of the viewport a reactive mote lifts over the full scroll. */
  scrollLift: number;
};

const TAU = Math.PI * 2;

/** Light dust is tinted paper/ink; dark dust is lit by lamps and screens. */
export const MOTE_PALETTES: Record<'light' | 'dark', MotePalette> = {
  light: {
    blend: 'multiply',
    colors: [
      [184, 74, 34],
      [210, 142, 88],
      [47, 123, 114],
      [212, 138, 131],
      [138, 106, 75],
      [198, 112, 126],
    ],
    alpha: 0.44,
  },
  dark: {
    blend: 'screen',
    colors: [
      [255, 176, 122],
      [255, 224, 184],
      [107, 212, 196],
      [231, 164, 156],
      [242, 234, 219],
      [255, 121, 184],
    ],
    alpha: 0.54,
  },
};

export const DEFAULT_MOTE_COUNT = 38;
export const DEFAULT_MOTE_SEED = 0x5eedcafe;

/** Approximate share of palette entries: accent, warm, teal, rose, neutral, glint. */
const COLOR_WEIGHTS = [0.2, 0.18, 0.22, 0.16, 0.16, 0.08] as const;
/** Only a calm minority answers scroll; the rest drift on their own. */
const REACTIVE_SHARE = 0.16;

/** Warm upper-right lamp, teal lower-left counter-light, centre wash, rose corner. */
const LIGHT_POOLS = [
  { x: 0.76, y: 0.17, sx: 0.19, sy: 0.2 },
  { x: 0.12, y: 0.74, sx: 0.18, sy: 0.22 },
  { x: 0.48, y: 0.47, sx: 0.24, sy: 0.25 },
  { x: 0.9, y: 0.8, sx: 0.14, sy: 0.17 },
] as const;

/** Small deterministic PRNG (mulberry32) so every visit gets the same calm sky. */
export function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value ^= value + Math.imul(value ^ (value >>> 7), 61 | value);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussian(rng: () => number): number {
  const u = Math.max(1e-6, rng());
  const v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(TAU * v);
}

function pickWeighted(rng: () => number, weights: readonly number[]): number {
  const roll = rng();
  let cursor = 0;
  for (let index = 0; index < weights.length; index += 1) {
    cursor += weights[index] ?? 0;
    if (roll <= cursor) return index;
  }
  return weights.length - 1;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Build the deterministic ambient field. Most motes gather around the page's
 * light pools while the rest wander evenly, and roughly a third are marked
 * scroll-reactive so the layer feels alive but never busy.
 */
export function createMotes(count = DEFAULT_MOTE_COUNT, seed = DEFAULT_MOTE_SEED): Mote[] {
  const rng = createSeededRng(seed);
  const total = Math.max(0, Math.floor(count));

  return Array.from({ length: total }, (_, id) => {
    const clustered = rng() < 0.72;
    const pool = LIGHT_POOLS[Math.floor(rng() * LIGHT_POOLS.length) % LIGHT_POOLS.length]!;
    const x = clustered ? pool.x + gaussian(rng) * pool.sx : rng();
    const y = clustered ? pool.y + gaussian(rng) * pool.sy : rng();
    const depth = 0.25 + rng() * 0.75;
    const radius = (0.72 + rng() * 1.75) * (0.55 + depth * 0.65);
    const reactive = rng() < REACTIVE_SHARE;

    return {
      id,
      x: clamp(x, 0.03, 0.97),
      y: clamp(y, 0.03, 0.97),
      depth,
      radius,
      phase: rng() * TAU,
      driftX: 0.004 + rng() * 0.011,
      driftY: 0.005 + rng() * 0.013,
      speed: 0.028 + rng() * 0.078,
      twinkle: 0.38 + rng() * 0.82,
      color: pickWeighted(rng, COLOR_WEIGHTS),
      reactive,
      scrollLift: reactive ? 0.05 + rng() * 0.11 : 0,
    };
  });
}

export type MoteFramePosition = { x: number; y: number; alpha: number };

/**
 * Position one mote for the current elapsed time and scroll progress.
 * Ambient drift is always present; reactive motes additionally lift with the
 * page and sway slightly as you scroll.
 */
export function moteFramePosition(
  mote: Mote,
  time: number,
  scroll: number,
  width: number,
  height: number,
): MoteFramePosition {
  const progress = clamp(scroll, 0, 1);
  const driftX =
    (Math.sin(time * mote.speed + mote.phase) +
      0.35 * Math.sin(time * mote.speed * 0.43 + mote.phase * 1.7)) *
    mote.driftX;
  const driftY =
    (Math.cos(time * mote.speed * 0.82 + mote.phase * 1.25) +
      0.32 * Math.sin(time * mote.speed * 0.37 + mote.phase * 0.6)) *
    mote.driftY;

  let x = mote.x + driftX;
  let y = mote.y + driftY;
  let alpha = 0.68 + 0.32 * Math.sin(time * mote.twinkle + mote.phase * 2.1);

  if (mote.reactive) {
    y -= progress * mote.scrollLift;
    x += Math.sin(progress * TAU + mote.phase) * 0.007;
    alpha *= 0.9 + 0.1 * Math.cos(progress * Math.PI * 3 + mote.phase);
  }

  return { x: x * width, y: y * height, alpha };
}

/** Fewer, quieter motes on phones; the full field on desktop. */
export function activeMoteCount(width: number, height: number, total = DEFAULT_MOTE_COUNT): number {
  const area = Math.max(0, width) * Math.max(0, height);
  let limit = total;
  if (area < 360_000) limit = 14;
  else if (area < 820_000) limit = 24;
  else if (area < 1_300_000) limit = 30;
  return Math.min(total, limit);
}
