import type { RawHand } from '../src/tracking/types';

/** Seeded PRNG so noisy tests are reproducible. */
export function rng(seed = 1) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}
export const gauss = (r: () => number) => Math.sqrt(-2 * Math.log(r() + 1e-9)) * Math.cos(2 * Math.PI * r());

/**
 * Synthetic hand. cx, cy in normalized image coords; size = wrist->middleMCP in normalized units.
 * ratio = r = |thumb tip - index tip| / handSize (world). Everything else is a plausible fan.
 */
export function synthHand(cx: number, cy: number, size: number, ratio: number, handedness: 'Left' | 'Right' = 'Right', jitter?: { r: () => number; px: number }): RawHand {
  const lm = new Float32Array(63), wl = new Float32Array(63);
  const put = (i: number, x: number, y: number, z = 0) => {
    lm[i * 3] = x; lm[i * 3 + 1] = y; lm[i * 3 + 2] = z;
    wl[i * 3] = (x - cx) * 0.2 / size; wl[i * 3 + 1] = (y - cy) * 0.2 / size; wl[i * 3 + 2] = z * 0.2 / size;
  };
  put(0, cx, cy + size / 2);
  for (let f = 0; f < 5; f++) {
    const ang = -0.6 + f * 0.3; // fan
    for (let j = 1; j <= 4; j++) {
      const L = size * (0.4 + 0.25 * j);
      put(f === 0 ? j : 1 + f * 4 + (j - 1), cx + Math.sin(ang) * L, cy + size / 2 - Math.cos(ang) * L);
    }
  }
  put(9, cx, cy - size / 2); // middle MCP exactly one size above wrist
  // place thumb tip and index tip at the requested world gap
  const gapN = ratio * size;
  put(4, cx - gapN / 2, cy - size * 0.9);
  put(8, cx + gapN / 2, cy - size * 0.9);
  if (jitter) for (let i = 0; i < 63; i += 3) {
    const dx = gauss(jitter.r) * jitter.px, dy = gauss(jitter.r) * jitter.px;
    lm[i] += dx; lm[i + 1] += dy; wl[i] += dx * 0.2 / size; wl[i + 1] += dy * 0.2 / size;
  }
  return { handedness, score: 0.9, landmarks: lm, world: wl };
}

/**
 * Rewrites the world joints 2,4,5,8 so that |thumb tip - index tip| = ratio * handSize (0.2 m) and the angle between
 * the thumb ray 2->4 and the index ray 5->8 is exactly `angleDeg`. Screen landmarks are left alone.
 */
export function withRays(h: RawHand, ratio: number, angleDeg: number): RawHand {
  const wl = new Float32Array(h.world);
  const set = (i: number, x: number, y: number, z = 0) => { wl[i * 3] = x; wl[i * 3 + 1] = y; wl[i * 3 + 2] = z; };
  const gap = ratio * 0.2, a = angleDeg * Math.PI / 180, L = 0.07;
  set(5, 0.02, -0.05); set(8, 0.02, -0.13); // index ray points up
  const t4: [number, number] = [0.02 - gap, -0.13]; // thumb tip left of the index tip at the requested gap
  set(4, t4[0], t4[1]);
  set(2, t4[0] + L * Math.sin(a), t4[1] + L * Math.cos(a)); // ray 2->4 = (-sin a, -cos a), rotated by `a` from "up"
  return { ...h, world: wl };
}
