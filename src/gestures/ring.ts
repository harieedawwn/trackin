// Ring gesture (docs/spec/bubble.md#gesture-ring): thumb + index form a loop with a hole -> soap film;
// a fast swing of the ring blows bubbles. Pure: measures + one state machine per hand, unit tested.
import { RING as R } from './params';

/** Landmark order of the loop polygon: thumb MCP, IP, tip, index tip, DIP, PIP, MCP. */
export const RING_IDS = [2, 3, 4, 8, 7, 6, 5] as const;

/** Loop polygon (x,y pairs, px) from 21 screen landmarks (x,y,z triples). */
export function ringPoly(screen: ArrayLike<number>, out = new Float32Array(RING_IDS.length * 2)): Float32Array {
  RING_IDS.forEach((id, i) => { out[i * 2] = screen[id * 3]; out[i * 2 + 1] = screen[id * 3 + 1]; });
  return out;
}

/** Absolute shoelace area of a closed polygon (x,y pairs). */
export function polyArea(p: ArrayLike<number>): number {
  const n = p.length / 2;
  let a = 0;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    a += p[i * 2] * p[j * 2 + 1] - p[j * 2] * p[i * 2 + 1];
  }
  return Math.abs(a) / 2;
}

const cross = (ax: number, ay: number, bx: number, by: number, cx: number, cy: number) => (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);

/** True when two non-adjacent edges of the closed polygon properly cross. */
export function selfIntersects(p: ArrayLike<number>): boolean {
  const n = p.length / 2;
  for (let i = 0; i < n; i++) {
    const i2 = (i + 1) % n;
    for (let j = i + 1; j < n; j++) {
      const j2 = (j + 1) % n;
      if (j === i2 || j2 === i) continue; // adjacent
      const [ax, ay, bx, by] = [p[i * 2], p[i * 2 + 1], p[i2 * 2], p[i2 * 2 + 1]];
      const [cx, cy, dx, dy] = [p[j * 2], p[j * 2 + 1], p[j2 * 2], p[j2 * 2 + 1]];
      const d1 = cross(ax, ay, bx, by, cx, cy), d2 = cross(ax, ay, bx, by, dx, dy);
      const d3 = cross(cx, cy, dx, dy, ax, ay), d4 = cross(cx, cy, dx, dy, bx, by);
      if (d1 * d2 < 0 && d3 * d4 < 0) return true;
    }
  }
  return false;
}

/** Centroid of the polygon vertices (px). */
export function polyCentre(p: ArrayLike<number>): [number, number] {
  const n = p.length / 2;
  let x = 0, y = 0;
  for (let i = 0; i < n; i++) { x += p[i * 2]; y += p[i * 2 + 1]; }
  return [x / n, y / n];
}

export interface RingInput {
  /** |4-8| / handSize (world). */
  r: number;
  /** Loop area / scalePx^2. */
  hole: number;
  /** Loop polygon does not self-intersect. */
  simple: boolean;
  /** Ring-centre speed, hand sizes/s. */
  speed: number;
  t: number;
  /** Coasting hand (no detection this frame): keep the shape state, only the speed counts. */
  coasting?: boolean;
}
export type RingState = 'none' | 'ready' | 'stroke' | 'used';
export type RingEvent = null | 'form' | 'pop' | { blow: number };

/** count = clamp(1 + floor((vPeak - vBlow) / vStep), 1, maxCount). */
export const blowCount = (vPeak: number) => Math.max(1, Math.min(R.maxCount, 1 + Math.floor((vPeak - R.vBlow) / R.vStep)));

export function createRing() {
  let state: RingState = 'none';
  let closed = false, holeOk = false, good = 0, bad = 0;
  let vPeak = 0, t0 = 0, usedT = 0, lastStroke = -1e9;

  function update(i: RingInput): RingEvent {
    if (!i.coasting) {
      closed = closed ? i.r < R.rOff : i.r < R.rOn;
      holeOk = i.simple && (holeOk ? i.hole >= R.holeOff : i.hole >= R.holeOn);
      if (closed && holeOk) { good++; bad = 0; } else { bad++; good = 0; }
    }
    const both = closed && holeOk;
    switch (state) {
      case 'none':
        if (good >= R.formFrames) { state = 'ready'; return 'form'; }
        return null;
      case 'used':
        if (bad >= R.popFrames) { state = 'none'; return null; }
        if (both && i.t - usedT >= R.reformMs) { state = 'ready'; return 'form'; }
        return null;
      case 'ready':
        if (bad >= R.popFrames) { state = 'none'; return 'pop'; }
        if (i.speed > R.vBlow && i.t - lastStroke >= R.cooldownMs) { state = 'stroke'; vPeak = i.speed; t0 = i.t; }
        return null;
      case 'stroke':
        if (bad >= R.popFrames) { state = 'none'; return 'pop'; }
        vPeak = Math.max(vPeak, i.speed);
        if (i.speed < R.vBlow * R.endFrac || i.t - t0 >= R.strokeMaxMs) {
          state = 'used'; usedT = i.t; lastStroke = i.t;
          return { blow: blowCount(vPeak) };
        }
        return null;
    }
  }
  return {
    update,
    get state() { return state; },
    /** A film is up (ready or mid-stroke). */
    get film() { return state === 'ready' || state === 'stroke'; },
    reset() { state = 'none'; closed = holeOk = false; good = bad = 0; vPeak = 0; lastStroke = -1e9; },
  };
}
export type Ring = ReturnType<typeof createRing>;
