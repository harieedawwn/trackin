import { describe, it, expect } from 'vitest';
import { createOneEuro } from '../src/tracking/filters/one-euro';
import { SMOOTH_PRESETS } from '../src/tracking/params';
import { rng, gauss } from './synth';

const rms = (a: number[]) => Math.sqrt(a.reduce((s, v) => s + v * v, 0) / a.length);
const presets = Object.entries(SMOOTH_PRESETS) as [string, (typeof SMOOTH_PRESETS)['balanced']][];
// Same motion in hand-size units, rendered on two screens: 390x844 phone (hand ~ 120 px) and 1920x1080 desktop (hand ~ 380 px).
const SCALES = [120, 380];
const FPS = [1000 / 30, 1000 / 60]; // frame interval, ms

const jitter = (P: (typeof presets)[number][1]['screen'], scale: number, dtMs: number) => {
  const r = rng(7), f = createOneEuro(1);
  const raw: number[] = [], out: number[] = [];
  for (let i = 0; i < 600; i++) {
    const v = 500 + gauss(r) * 0.012 * scale; // 1.2% of hand size
    const o = f.filter([v], i * dtMs, P, scale)[0];
    if (i > 60) { raw.push(v - 500); out.push(o - 500); }
  }
  return 1 - rms(out) / rms(raw);
};

/** Steady lag in ms at `sizesPerSec`, measured after settling: (raw - out) / speed. */
const lagMs = (P: (typeof presets)[number][1]['screen'], scale: number, dtMs: number, sizesPerSec: number) => {
  const f = createOneEuro(1), v = sizesPerSec * scale; // px/s
  let x = 0, o = 0;
  for (let i = 0; i < 200; i++) { x = (v * i * dtMs) / 1000; o = f.filter([x], i * dtMs, P, scale)[0]; }
  return ((x - o) / v) * 1000;
};

describe('One Euro (scale aware)', () => {
  for (const [name, preset] of presets) for (const dt of FPS) for (const sc of SCALES) {
    it(`${name} @${(1000 / dt).toFixed(0)}fps hand ${sc}px: jitter -60%, lag <= 8 ms at 3 sizes/s`, () => {
      expect(jitter(preset.screen, sc, dt)).toBeGreaterThanOrEqual(0.6);
      expect(lagMs(preset.screen, sc, dt, 3)).toBeLessThanOrEqual(8);
      expect(lagMs(preset.screen, sc, dt, 3)).toBeGreaterThanOrEqual(-8);
    });
  }
  it('is resolution independent: same motion in hand sizes gives the same output in hand sizes', () => {
    const run = (scale: number) => {
      const f = createOneEuro(1), r = rng(3), out: number[] = [];
      for (let i = 0; i < 240; i++) {
        const sizes = Math.sin(i / 20) * 1.5 + gauss(r) * 0.01; // moving + jitter
        out.push(f.filter([sizes * scale], i * 16.7, SMOOTH_PRESETS.balanced.screen, scale)[0] / scale);
      }
      return out;
    };
    const a = run(120), b = run(380);
    a.forEach((v, i) => expect(v).toBeCloseTo(b[i], 4));
  });
  it('no overshoot beyond 2% hand size when a fast move stops', () => {
    for (const [, preset] of presets) for (const dt of FPS) {
      const f = createOneEuro(1), scale = 150, stop = 120;
      let x = 0, worst = 0;
      for (let i = 0; i < 200; i++) {
        x = i < stop ? (6 * scale * i * dt) / 1000 : (6 * scale * stop * dt) / 1000; // 6 sizes/s then stop dead
        const o = f.filter([x], i * dt, preset.screen, scale)[0];
        worst = Math.max(worst, (o - x) / scale);
      }
      expect(worst).toBeLessThanOrEqual(0.02);
    }
  });
  it('step input converges', () => {
    const f = createOneEuro(1), P = SMOOTH_PRESETS.balanced.screen;
    f.filter([0], 0, P, 100);
    let o = 0;
    for (let i = 1; i < 120; i++) o = f.filter([100], i * 16.7, P, 100)[0];
    expect(o).toBeGreaterThan(99);
  });
});

describe('T5 slow-motion trailing', () => {
  for (const dt of FPS) for (const sc of SCALES) {
    it(`balanced @${(1000 / dt).toFixed(0)}fps hand ${sc}px: lag at 1 size/s <= 30 ms (was ~59), at 0.5 size/s <= 125 ms (was ~145), jitter still >= 55%`, () => {
      const P = SMOOTH_PRESETS.balanced.screen;
      expect(lagMs(P, sc, dt, 1)).toBeLessThanOrEqual(30);
      expect(lagMs(P, sc, dt, 0.5)).toBeLessThanOrEqual(125);
      expect(jitter(P, sc, dt)).toBeGreaterThanOrEqual(0.55);
    });
  }
  it('a slow drift with jitter keeps most of the still-hand smoothing at 0.3 size/s and beats the old filter at 1 size/s', () => {
    const P = SMOOTH_PRESETS.balanced.screen, scale = 200, dtMs = 1000 / 30;
    const sd = (a: number[]) => { const m = a.reduce((x, y) => x + y, 0) / a.length; return rms(a.map((v) => v - m)); };
    const cut = (pp: typeof P, speed: number) => {
      const r = rng(11), f = createOneEuro(1), res: number[] = [], raw: number[] = [];
      for (let i = 0; i < 900; i++) {
        const base = speed * scale * i * dtMs / 1000, v = base + gauss(r) * 0.012 * scale;
        const o = f.filter([v], i * dtMs, pp, scale)[0];
        if (i > 60) { res.push(o - base); raw.push(v - base); }
      }
      return 1 - sd(res) / sd(raw); // std around the mean: constant lag is not jitter
    };
    expect(cut(P, 0.3)).toBeGreaterThanOrEqual(0.45);
    expect(cut(P, 1)).toBeGreaterThan(cut({ ...P, slowHigh: undefined }, 1));
  });
});
