import { describe, it, expect } from 'vitest';
import { blackbodyRGB, blackbodyLUT } from '../src/effects/fire/blackbody';

describe('blackbody', () => {
  it('900 K is deep red', () => {
    const [r, g, b] = blackbodyRGB(900);
    expect(r).toBe(1); expect(g).toBeLessThan(0.2); expect(b).toBeLessThan(0.01);
  });
  it('1300 K orange, 1800 K yellow-orange, 2400 K+ warm white', () => {
    const o = blackbodyRGB(1300), y = blackbodyRGB(1800), w = blackbodyRGB(2600);
    expect(o[1]).toBeGreaterThan(0.05); expect(o[1]).toBeLessThan(0.3); // linear sRGB
    expect(y[1]).toBeGreaterThan(o[1]); expect(y[0]).toBe(1);
    expect(w[1]).toBeGreaterThan(y[1]); expect(w[2]).toBeGreaterThan(0.05);
  });
  it('LUT is monotonic in green', () => {
    const l = blackbodyLUT(64, 500, 3200);
    for (let i = 1; i < 64; i++) expect(l[i * 4 + 1]).toBeGreaterThanOrEqual(l[(i - 1) * 4 + 1] - 1e-6);
  });
});
