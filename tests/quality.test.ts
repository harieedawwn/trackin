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
});
