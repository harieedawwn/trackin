import { describe, it, expect } from 'vitest';
import { createGovernor, pickStartTier, p90 } from '../src/core/quality';

describe('quality', () => {
  it('picks start tier from caps', () => {
    expect(pickStartTier({ halfFloat: false, mobile: false, screenShortPx: 1080, maxTexture: 8192 })).toBe('low');
    expect(pickStartTier({ halfFloat: true, mobile: true, screenShortPx: 1080, maxTexture: 8192 })).toBe('medium');
    expect(pickStartTier({ halfFloat: true, mobile: false, screenShortPx: 1080, maxTexture: 8192 })).toBe('high');
  });
  it('p90', () => { expect(p90([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])).toBe(10); });
  it('steps down after 2 s of slow frames, at most once per 10 s', () => {
    const seen: string[] = [];
    const g = createGovernor('high', (t) => seen.push(t));
    let now = 20000;
    for (let i = 0; i < 400; i++) { g.frame(30, now); now += 16; }
    expect(seen).toEqual(['medium']);
    for (let i = 0; i < 200; i++) { g.frame(30, now); now += 16; } // 3.2 s more: still inside the 10 s gap
    expect(seen).toEqual(['medium']);
    for (let i = 0; i < 400; i++) { g.frame(30, now); now += 16; }
    expect(seen).toEqual(['medium', 'low']);
  });
  it('steps up only after 8 s of fast frames', () => {
    const seen: string[] = [];
    const g = createGovernor('low', (t) => seen.push(t));
    let now = 20000;
    for (let i = 0; i < 400; i++) { g.frame(8, now); now += 16; }
    expect(seen).toEqual([]);
    for (let i = 0; i < 200; i++) { g.frame(8, now); now += 16; }
    expect(seen).toEqual(['medium']);
  });
  it('GPU contention: fire awake + inference p90 > 1.5x no-fire baseline for 1 s steps down; healthy inference does not', () => {
    const seen: string[] = [];
    const g = createGovernor('high', (t) => seen.push(t));
    let now = 20000;
    for (let i = 0; i < 60; i++) { g.inference(10, false, now); now += 33; } // baseline 10 ms, no fire
    for (let i = 0; i < 100; i++) { g.inference(12, true, now); now += 33; } // fire on, fine
    expect(seen).toEqual([]);
    for (let i = 0; i < 20; i++) { g.inference(24, true, now); now += 33; } // slow but < 1 s of it in p90 terms
    for (let i = 0; i < 60; i++) { g.inference(24, true, now); now += 33; }
    expect(seen).toEqual(['medium']);
    // no baseline at all -> never acts
    const s2: string[] = [];
    const g2 = createGovernor('high', (t) => s2.push(t));
    for (let i = 0; i < 200; i++) { g2.inference(50, true, now); now += 33; }
    expect(s2).toEqual([]);
  });
});
