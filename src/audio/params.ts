// Sound recipes (DESIGN.md#sound). Each sound has 3 variants for the lab audition; index 0 is the default
// until the user's pick is locked in.
export interface BedV { lpLo: number; lpHi: number; gain: number; brown: number; wobble: number }
export interface CrackleV { rateLo: number; rateHi: number; bpLo: number; bpHi: number; gain: number; pop: number }
export interface IgniteV { dur: number; sweepLo: number; sweepHi: number; decay: number; thump: number; gain: number }
export interface ReleaseV { dur: number; sweepHi: number; sweepLo: number; rumbleHz: number; gain: number }
export interface TapV { clickHp: number; bodyHz: number; drop: number; decay: number; gain: number }

export const AUDIO = {
  master: 0.5,
  /** Fade time of the fire bed when intensity changes / the fire dies (s). */
  bedTau: 0.12,
  bed: [
    { lpLo: 300, lpHi: 1100, gain: 0.5, brown: 1, wobble: 0.25 },
    { lpLo: 240, lpHi: 900, gain: 0.55, brown: 0.7, wobble: 0.4 },
    { lpLo: 380, lpHi: 1400, gain: 0.42, brown: 0.4, wobble: 0.15 },
  ] as BedV[],
  crackle: [
    { rateLo: 2, rateHi: 14, bpLo: 2000, bpHi: 6000, gain: 0.55, pop: 0.12 },
    { rateLo: 1.5, rateHi: 10, bpLo: 2500, bpHi: 5000, gain: 0.45, pop: 0.2 },
    { rateLo: 3, rateHi: 18, bpLo: 1800, bpHi: 6500, gain: 0.5, pop: 0.06 },
  ] as CrackleV[],
  ignite: [
    { dur: 0.12, sweepLo: 200, sweepHi: 2500, decay: 0.3, thump: 0.5, gain: 0.7 },
    { dur: 0.16, sweepLo: 160, sweepHi: 1800, decay: 0.38, thump: 0.7, gain: 0.7 },
    { dur: 0.09, sweepLo: 300, sweepHi: 3200, decay: 0.24, thump: 0.3, gain: 0.65 },
  ] as IgniteV[],
  release: [
    { dur: 0.5, sweepHi: 3000, sweepLo: 200, rumbleHz: 60, gain: 0.8 },
    { dur: 0.65, sweepHi: 2200, sweepLo: 140, rumbleHz: 52, gain: 0.85 },
    { dur: 0.4, sweepHi: 3800, sweepLo: 260, rumbleHz: 70, gain: 0.75 },
  ] as ReleaseV[],
  tap: [
    { clickHp: 3000, bodyHz: 160, drop: 0.15, decay: 0.07, gain: 0.5 },
    { clickHp: 3500, bodyHz: 190, drop: 0.12, decay: 0.05, gain: 0.45 },
    { clickHp: 2600, bodyHz: 130, drop: 0.18, decay: 0.09, gain: 0.55 },
  ] as TapV[],
  /** Bubble sounds (docs/spec/bubble.md#sound): quiet pop click + tone, soft breath on a blow. */
  pop: { clickMs: 4, hpLo: 2000, hpHi: 4000, toneHz: 700, toneJitter: 0.1, toneMs: 15, gain: 0.12, minGapMs: 40 },
  blow: { lpLo: 400, lpHi: 2200, durLo: 0.15, durHi: 0.3, gain: 0.14 },
  /** Scheduling horizon for the crackle Poisson process (s). */
  crackleAhead: 0.12,
  tapPitchJitter: 0.03,
};
