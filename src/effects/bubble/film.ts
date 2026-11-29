// Soap film on the finger ring (docs/spec/bubble.md#film-on-the-ring): spline outline glued to the
// filtered landmarks, forms rim-inward, billows against the motion, tears on pop, fades when blown.
import { BUBBLE_CONST as K } from './params';

/** Closed uniform Catmull-Rom through polygon points (x,y pairs) -> n points. */
export function closedSpline<T extends Float32Array>(p: ArrayLike<number>, n: number, out: T): T {
  const m = p.length / 2;
  const P = (i: number, c: number) => p[((i % m + m) % m) * 2 + c];
  for (let k = 0; k < n; k++) {
    const u = k / n * m, i = Math.floor(u), t = u - i, t2 = t * t, t3 = t2 * t;
    for (let c = 0; c < 2; c++) {
      const p0 = P(i - 1, c), p1 = P(i, c), p2 = P(i + 1, c), p3 = P(i + 2, c);
      out[k * 2 + c] = 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
    }
  }
  return out;
}

export interface Film {
  id: number; pts: Float32Array; cx: number; cy: number; radius: number;
  /** 0..1 formation; wipe 0..1 tear progress (pop); fade 1..0 after a blow or hand loss. */
  form: number; wipe: number; wipeAng: number; fade: number;
  mode: 'live' | 'pop' | 'used';
  tilt: [number, number]; seed: number; hasShape: boolean;
}

export function createFilms(rand: () => number = Math.random) {
  const films = new Map<number, Film>();
  const make = (id: number): Film => ({ id, pts: new Float32Array(K.ringPts * 2), cx: 0, cy: 0, radius: 1, form: 0, wipe: 0, wipeAng: 0, fade: 1, mode: 'live', tilt: [0, 0], seed: rand() * 100, hasShape: false });

  return {
    films,
    form(id: number) { const f = make(id); const old = films.get(id); if (old?.hasShape) { f.pts.set(old.pts); f.cx = old.cx; f.cy = old.cy; f.radius = old.radius; f.hasShape = true; } films.set(id, f); },
    pop(id: number) { const f = films.get(id); if (f && f.mode === 'live') { f.mode = 'pop'; f.wipeAng = rand() * Math.PI * 2; } },
    used(id: number) { const f = films.get(id); if (f && f.mode === 'live') f.mode = 'used'; },
    /** shapes: hand id -> ring polygon (px) + velocity (px/s) + hand size (px). */
    step(dt: number, shapes: Map<number, { ring: ArrayLike<number>; vel: [number, number]; scalePx: number }>) {
      for (const [id, f] of films) {
        const s = shapes.get(id);
        if (s) {
          closedSpline(s.ring, K.ringPts, f.pts);
          let x = 0, y = 0;
          for (let k = 0; k < K.ringPts; k++) { x += f.pts[k * 2]; y += f.pts[k * 2 + 1]; }
          f.cx = x / K.ringPts; f.cy = y / K.ringPts;
          let r = 0;
          for (let k = 0; k < K.ringPts; k++) r = Math.max(r, Math.hypot(f.pts[k * 2] - f.cx, f.pts[k * 2 + 1] - f.cy));
          f.radius = Math.max(1, r); f.hasShape = true;
          // Billow: the film bulges against the motion (spring towards the target tilt).
          const k = 1 - Math.exp(-dt * K.billowSpring), sc = Math.max(1, s.scalePx);
          let tx = -s.vel[0] / sc * K.billowPerSpeed, ty = -s.vel[1] / sc * K.billowPerSpeed;
          const tl = Math.hypot(tx, ty);
          if (tl > K.billowMax) { tx *= K.billowMax / tl; ty *= K.billowMax / tl; }
          f.tilt[0] += (tx - f.tilt[0]) * k; f.tilt[1] += (ty - f.tilt[1]) * k;
        } else if (f.mode === 'live') f.mode = 'used'; // hand gone without a pop event: fade out
        f.form = Math.min(1, f.form + dt / K.formS);
        if (f.mode === 'pop') f.wipe = Math.min(1, f.wipe + dt / K.wipeS);
        if (f.mode === 'used') f.fade = Math.max(0, f.fade - dt / K.usedS);
        if (!f.hasShape || f.wipe >= 1 || f.fade <= 0) films.delete(id);
      }
    },
    clear() { films.clear(); },
    get alive() { return films.size > 0; },
  };
}
export type Films = ReturnType<typeof createFilms>;
