import { describe, expect, test } from 'vitest';
import { thinFilmRGB, filmReflectance, buildFilmLUT } from '../src/effects/bubble/thinfilm';

const sat = (c: number[]) => { const mx = Math.max(...c), mn = Math.min(...c); return mx > 1e-6 ? (mx - mn) / mx : 0; };
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

describe('thin-film LUT', () => {
  test('black film: reflectance -> 0 as thickness -> 0, at any angle', () => {
    for (const c of [1, 0.7, 0.3]) for (const v of thinFilmRGB(0, c)) expect(v).toBeLessThan(1e-6);
    expect(Math.max(...thinFilmRGB(10, 1))).toBeLessThan(0.005);
  });
  test('single-wavelength reflectance peaks near 4r^2/(1+r^2)^2 for soap at normal incidence', () => {
    const r = (1.33 - 1) / 2.33, peak = 4 * r * r / (1 + r * r) ** 2;
    let mx = 0;
    for (let d = 0; d < 400; d += 1) mx = Math.max(mx, filmReflectance(d, 1, 550));
    expect(mx).toBeCloseTo(peak, 3);
  });
  test('coloured bands mid-range: magenta, green and gold all appear between 300 and 520 nm', () => {
    const cs = [] as number[][];
    for (let d = 300; d <= 520; d += 5) cs.push(thinFilmRGB(d, 1));
    expect(mean(cs.map(sat))).toBeGreaterThan(0.7);
    expect(cs.some(([r, g, b]) => g < 0.3 * Math.min(r, b))).toBe(true);           // magenta / purple
    expect(cs.some(([r, g, b]) => g > 1.5 * Math.max(r, b))).toBe(true);           // green
    expect(cs.some(([r, g, b]) => r > g && g > 3 * b && r > 1.5 * b)).toBe(true); // gold / orange
  });
  test('large thickness washes out to pastel', () => {
    const mid: number[] = [], big: number[] = [];
    for (let d = 300; d <= 500; d += 10) mid.push(sat(thinFilmRGB(d, 1)));
    for (let d = 1050; d <= 1200; d += 10) big.push(sat(thinFilmRGB(d, 1)));
    expect(mean(big)).toBeLessThan(0.6 * mean(mid));
  });
  test('grazing angles reflect more (visible rim) and the LUT layout is thickness x cos', () => {
    const lum = (c: number[]) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    let a = 0, b = 0;
    for (let d = 200; d <= 900; d += 20) { a += lum(thinFilmRGB(d, 1)); b += lum(thinFilmRGB(d, 0.1)); }
    expect(b).toBeGreaterThan(3 * a);
    const lut = buildFilmLUT(64, 8);
    expect(lut.length).toBe(64 * 8 * 4);
    expect(lut[0]).toBeLessThan(1e-6); // d = 0 column is black
  });
});
