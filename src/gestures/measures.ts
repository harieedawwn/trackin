import { createOneEuro } from '../tracking/filters/one-euro';
import { PINCH as P } from './params';

export interface PinchMeasures {
  handSize: number; gap: number; r: number; openness: number;
  /** Degrees between thumb ray 2->4 and index ray 5->8 (3D, world). */
  angle: number;
  /** openness change per second (One Euro derivative). */
  dOpen: number;
  /** Midpoint of thumb tip (4) and index tip (8), px. */
  anchor: [number, number];
  /** Segment 4 -> 8, px. */
  seg: [number, number, number, number];
}

const dist3 = (a: ArrayLike<number>, i: number, j: number) =>
  Math.hypot(a[i * 3] - a[j * 3], a[i * 3 + 1] - a[j * 3 + 1], a[i * 3 + 2] - a[j * 3 + 2]);

export const smoothstep = (e0: number, e1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

/** handSize = |wrist - middle MCP| in 3D; falls back to mean of |0-5|,|0-17|,|5-17| when noisy. */
export function handSize(world: ArrayLike<number>): number {
  const s = dist3(world, 0, 9);
  if (s >= P.minHandSize) return s;
  return (dist3(world, 0, 5) + dist3(world, 0, 17) + dist3(world, 5, 17)) / 3;
}

/** Angle in degrees between ray a0->a1 and ray b0->b1 (world coords). */
export function rayAngle(w: ArrayLike<number>, a0: number, a1: number, b0: number, b1: number): number {
  const ux = w[a1 * 3] - w[a0 * 3], uy = w[a1 * 3 + 1] - w[a0 * 3 + 1], uz = w[a1 * 3 + 2] - w[a0 * 3 + 2];
  const vx = w[b1 * 3] - w[b0 * 3], vy = w[b1 * 3 + 1] - w[b0 * 3 + 1], vz = w[b1 * 3 + 2] - w[b0 * 3 + 2];
  const n = Math.hypot(ux, uy, uz) * Math.hypot(vx, vy, vz);
  if (n < 1e-9) return 0;
  return Math.acos(Math.max(-1, Math.min(1, (ux * vx + uy * vy + uz * vz) / n))) * 180 / Math.PI;
}

/** Pure measures for one frame (no derivative). */
export function pinchRaw(world: ArrayLike<number>, screen: ArrayLike<number>, rFull = P.rFull) {
  const size = handSize(world);
  const gap = dist3(world, 4, 8);
  const r = size > 1e-6 ? gap / size : 0;
  const openness = smoothstep(P.rTouchOff, rFull, r);
  const anchor: [number, number] = [(screen[12] + screen[24]) / 2, (screen[13] + screen[25]) / 2];
  const seg: [number, number, number, number] = [screen[12], screen[13], screen[24], screen[25]];
  return { handSize: size, gap, r, openness, angle: rayAngle(world, 2, 4, 5, 8), anchor, seg };
}

/** Stateful per-hand measures that also yield dOpen/dt. */
export function createPinchMeasures() {
  const f = createOneEuro(1);
  const pr = { minCutoff: P.openCutoff, beta: P.openBeta, dCutoff: P.openDCutoff };
  const one = new Float32Array(1);
  return {
    update(world: ArrayLike<number>, screen: ArrayLike<number>, tMs: number): PinchMeasures {
      const m = pinchRaw(world, screen);
      one[0] = m.openness;
      f.filter(one, tMs, pr);
      return { ...m, dOpen: f.deriv(0) };
    },
    reset() { f.reset(); },
  };
}
