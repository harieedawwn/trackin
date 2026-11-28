import { describe, it, expect } from 'vitest';
import { createOneEuro } from '../src/tracking/filters/one-euro';
import { SMOOTH_PRESETS } from '../src/tracking/params';
import { rng, gauss } from './synth';

const P = SMOOTH_PRESETS.balanced.screen;
const rms = (a: number[]) => Math.sqrt(a.reduce((s, v) => s + v * v, 0) / a.length);

describe('One Euro', () => {
  it('cuts noise on a still hand by >= 70% RMS', () => {
    const r = rng(7), f = createOneEuro(1);
    const raw: number[] = [], out: number[] = [];
    for (let i = 0; i < 300; i++) {
      const v = 500 + gauss(r) * 2;
      const o = f.filter([v], i * 16.7, P)[0];
      if (i > 30) { raw.push(v - 500); out.push(o - 500); }
    }
    expect(rms(out)).toBeLessThan(rms(raw) * 0.3);
  });
  it('lag on a fast move is under one frame-equivalent', () => {
    const f = createOneEuro(1), dt = 16.7, v = 2; // px/ms = 2000 px/s
    let x = 0, o = 0;
    for (let i = 0; i < 90; i++) { x += v * dt; o = f.filter([x], i * dt, P)[0]; }
    expect((x - o) / (v * dt)).toBeLessThan(1);
  });
  it('step input converges', () => {
    const f = createOneEuro(1);
    f.filter([0], 0, P);
    let o = 0;
    for (let i = 1; i < 120; i++) o = f.filter([100], i * 16.7, P)[0];
    expect(o).toBeGreaterThan(99);
  });
});
