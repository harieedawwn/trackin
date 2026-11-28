import { describe, it, expect } from 'vitest';
import { coverFit, mapPoint, unmapPoint } from '../src/camera/cover-fit';

describe('coverFit', () => {
  it('landscape video in portrait screen crops the sides', () => {
    const f = coverFit(1280, 720, 360, 800, false);
    expect(f.dh).toBeCloseTo(800);
    expect(f.dw).toBeCloseTo(1422.2, 0);
    expect(f.ox).toBeLessThan(0);
    expect(f.oy).toBeCloseTo(0);
    const [cx, cy] = mapPoint(f, 0.5, 0.5);
    expect(cx).toBeCloseTo(180); expect(cy).toBeCloseTo(400);
  });
  it('portrait video in landscape screen crops top and bottom', () => {
    const f = coverFit(720, 1280, 1000, 500, false);
    expect(f.dw).toBeCloseTo(1000);
    expect(f.oy).toBeLessThan(0);
    expect(f.ox).toBeCloseTo(0);
    const [x, y] = mapPoint(f, 0, 0);
    expect(x).toBeCloseTo(0); expect(y).toBeCloseTo(f.oy);
  });
  it('mirror flips x only', () => {
    const f = coverFit(1280, 720, 1280, 720, true);
    const [x, y] = mapPoint(f, 0.1, 0.25);
    expect(x).toBeCloseTo(1280 * 0.9); expect(y).toBeCloseTo(180);
  });
  it('unmap inverts map', () => {
    for (const mirror of [false, true]) {
      const f = coverFit(1280, 720, 390, 844, mirror);
      const [px, py] = mapPoint(f, 0.3, 0.7);
      const [nx, ny] = unmapPoint(f, px, py);
      expect(nx).toBeCloseTo(0.3); expect(ny).toBeCloseTo(0.7);
    }
  });
  it('shader uv transform agrees with mapPoint (screen corner -> video uv)', () => {
    const f = coverFit(1280, 720, 360, 800, false);
    // screen uv (0,0) must sample video uv = offset; map that back with mapPoint
    const u = f.uvOffset[0], v = f.uvOffset[1];
    const [px, py] = mapPoint(f, u, v);
    expect(px).toBeCloseTo(0); expect(py).toBeCloseTo(0);
    const u1 = f.uvScale[0] + f.uvOffset[0], v1 = f.uvScale[1] + f.uvOffset[1];
    const [qx, qy] = mapPoint(f, u1, v1);
    expect(qx).toBeCloseTo(360); expect(qy).toBeCloseTo(800);
  });
});
