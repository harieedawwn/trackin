import { describe, it, expect } from 'vitest';
import { createMonotonic } from '../src/tracking/timestamp';

describe('createMonotonic', () => {
  it('passes increasing values through', () => {
    const m = createMonotonic();
    expect([m(1), m(5), m(9)]).toEqual([1, 5, 9]);
  });
  it('bumps equal and decreasing values by 1 ms', () => {
    const m = createMonotonic();
    expect([m(10), m(10), m(4), m(20)]).toEqual([10, 11, 12, 20]);
  });
  it('is strictly increasing on messy input', () => {
    const m = createMonotonic();
    let prev = -Infinity;
    for (const t of [3, 3, 2, 100, 100, 99, 101, 101]) { const o = m(t); expect(o).toBeGreaterThan(prev); prev = o; }
  });
});
