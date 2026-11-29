// Bubble effect tunables (docs/spec/bubble.md). Lab sliders edit BubbleParams live; BUBBLE_CONST is fixed.
import type { TierName } from '../../core/quality';

export const BUBBLE_DEFS = {
  // key: [default, min, max, step]
  dMin: [260, 0, 1000, 10], dMax: [880, 100, 1200, 10],
  swirl: [0.35, 0, 2, 0.01], swirlScale: [0.9, 0.3, 5, 0.05], drain: [0.45, 0, 1, 0.01],
  gain: [9, 1, 30, 0.5], env: [0.9, 0, 2, 0.05], highlight: [0.85, 0, 2, 0.05], rim: [0.18, 0, 1, 0.01], refract: [1.5, 0, 4, 0.1],
  lifeMin: [4, 1, 15, 0.5], lifeMax: [9, 1, 20, 0.5], sink: [22, 0, 120, 1], dragHalf: [0.6, 0.1, 3, 0.05],
  wobble: [0.45, 0, 1, 0.01], turb: [18, 0, 80, 1], handVel: [0.6, 0, 1.5, 0.05],
} as const satisfies Record<string, readonly [number, number, number, number]>;

export type BubbleKey = keyof typeof BUBBLE_DEFS;
export type BubbleParams = Record<BubbleKey, number>;
export const BUBBLE_GROUPS = {
  film: ['dMin', 'dMax', 'swirl', 'swirlScale', 'drain'],
  look: ['gain', 'env', 'highlight', 'rim', 'refract'],
  motion: ['lifeMin', 'lifeMax', 'sink', 'dragHalf', 'wobble', 'turb', 'handVel'],
} as const satisfies Record<string, readonly BubbleKey[]>;

export function defaultBubbleParams(): BubbleParams {
  const p = {} as BubbleParams;
  for (const k of Object.keys(BUBBLE_DEFS) as BubbleKey[]) p[k] = BUBBLE_DEFS[k][0];
  return p;
}

export const BUBBLE_TIERS: Record<TierName, { max: number; envShort: number; refract: boolean; refractScale: number }> = {
  high: { max: 64, envShort: 192, refract: true, refractScale: 0.5 },
  medium: { max: 32, envShort: 128, refract: false, refractScale: 0.5 },
  low: { max: 16, envShort: 96, refract: false, refractScale: 0.5 },
};

export const BUBBLE_CONST = {
  /** Screen size the px/s^2 and px/s numbers are tuned for (short side). */
  refShort: 720,
  /** Radius = ringRadius x rand(rMin, rMax); the first bubble of a stroke uses rFirst. */
  rMin: 0.55, rMax: 1.1, rFirst: 1.05,
  /** Bubbles of one stroke are spread along the motion over this many ring radii, and their velocity jitters by spread. */
  strokeSpacing: 0.9, spread: 0.18,
  /** Wobble spring: frequency (Hz) and damping ratio; initial stretch per (speed / short side per s). */
  wobbleHz: 2.6, wobbleZeta: 0.16, stretchPerSpeed: 0.18, stretchMax: 0.45,
  /** Black film: the last blackS seconds of life thin the top. */
  blackS: 1.4,
  /** Soft separation strength (1/s) when two bubbles overlap. */
  separate: 6,
  /** Droplets on pop: count range, life (s), speed (radii/s). */
  dropMin: 6, dropMax: 12, dropLife: 0.12, dropSpeed: 5, maxDrops: 256,
  /** Ring film: form time (s), pop wipe (s), used-up fade (s), billow tilt per (speed in hand sizes/s), max tilt (rad). */
  formS: 0.23, wipeS: 0.06, usedS: 0.08, billowPerSpeed: 0.08, billowMax: 0.44, billowSpring: 14,
  /** Ring film starts this much thicker (washed colours) and thins during formation. */
  formThick: 1.8,
  /** Spline points of the ring film outline. */
  ringPts: 32,
  /** Bubbles leaving the screen by more than this many radii are removed (no pop). */
  offscreen: 1.2,
  /** Fingertips do not pop bubbles younger than this (s): the blowing hand is still inside its new bubbles. */
  tipGrace: 0.6,
  maxDt: 1 / 20,
};
