// Bubble particles on the CPU (docs/spec/bubble.md#bubbles): spawn from a blow, drag, slight sinking,
// curl-noise drift, soft separation, damped stretch wobble, life -> black film -> pop + droplets.
import { BUBBLE_CONST as K, type BubbleParams } from './params';

export interface Bubble { x: number; y: number; vx: number; vy: number; r: number; seed: number; age: number; life: number; s: number; sv: number; ang: number }
export interface Drop { x: number; y: number; vx: number; vy: number; age: number; r: number }
export interface Blow { pos: [number, number]; vel: [number, number]; ringRadius: number; count: number }

/** Divergence-free drift field (curl of a sum of sines), unit-ish magnitude. */
function curl(x: number, y: number, t: number): [number, number] {
  const a = 0.0061, b = 0.0047;
  // psi = sin(a x + .31 t) cos(b y - .23 t) + .5 sin(b x * 1.7 - .17 t + 1) sin(a y * 1.9 + .29 t)
  const dpdy = -Math.sin(a * x + 0.31 * t) * Math.sin(b * y - 0.23 * t) * b
    + 0.5 * Math.sin(b * 1.7 * x - 0.17 * t + 1) * Math.cos(a * 1.9 * y + 0.29 * t) * a * 1.9;
  const dpdx = Math.cos(a * x + 0.31 * t) * Math.cos(b * y - 0.23 * t) * a
    + 0.5 * Math.cos(b * 1.7 * x - 0.17 * t + 1) * Math.sin(a * 1.9 * y + 0.29 * t) * b * 1.7;
  return [dpdy / 0.006, -dpdx / 0.006];
}

export function createBubbleSim(rand: () => number = Math.random) {
  const bubbles: Bubble[] = [];
  const drops: Drop[] = [];
  let time = 0, pops = 0;
  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

  function pop(i: number) {
    const b = bubbles[i];
    const n = Math.round(lerp(K.dropMin, K.dropMax, rand()));
    for (let k = 0; k < n && drops.length < K.maxDrops; k++) {
      const a = (k + rand() * 0.6) / n * Math.PI * 2, sp = K.dropSpeed * b.r * (0.6 + 0.6 * rand());
      drops.push({ x: b.x + Math.cos(a) * b.r * 0.9, y: b.y + Math.sin(a) * b.r * 0.9, vx: Math.cos(a) * sp + b.vx, vy: Math.sin(a) * sp + b.vy, age: 0, r: Math.max(1.5, b.r * 0.045) });
    }
    bubbles.splice(i, 1);
    pops++;
  }

  return {
    bubbles, drops,
    get time() { return time; },
    /** Spawns `count` bubbles from one stroke; oldest bubbles pop when over `max`. */
    spawn(e: Blow, p: BubbleParams, short: number, max: number) {
      const sp = Math.hypot(e.vel[0], e.vel[1]);
      const dx = sp > 1e-3 ? e.vel[0] / sp : 0, dy = sp > 1e-3 ? e.vel[1] / sp : -1;
      const stretch = Math.min(K.stretchMax, K.stretchPerSpeed * sp / Math.max(1, short));
      for (let i = 0; i < e.count; i++) {
        while (bubbles.length >= max) pop(0);
        const r = e.ringRadius * (i === 0 ? K.rFirst : lerp(K.rMin, K.rMax, rand()));
        const off = e.ringRadius * (0.3 + i * K.strokeSpacing);
        const jx = (rand() * 2 - 1) * K.spread * sp, jy = (rand() * 2 - 1) * K.spread * sp;
        bubbles.push({
          x: e.pos[0] + dx * off + (rand() - 0.5) * e.ringRadius * 0.4, y: e.pos[1] + dy * off + (rand() - 0.5) * e.ringRadius * 0.4,
          vx: e.vel[0] * p.handVel * (1 - 0.12 * i) + jx, vy: e.vel[1] * p.handVel * (1 - 0.12 * i) + jy,
          r, seed: rand() * 100, age: 0, life: lerp(p.lifeMin, Math.max(p.lifeMin, p.lifeMax), rand()),
          s: stretch, sv: 0, ang: Math.atan2(dy, dx),
        });
      }
    },
    /** Advances everything; returns how many bubbles popped this step. tips = index fingertips (px). */
    step(dt: number, p: BubbleParams, w: number, h: number, tips: [number, number][]): number {
      pops = 0;
      dt = Math.min(dt, K.maxDt);
      time += dt;
      const short = Math.min(w, h), scale = short / K.refShort;
      const drag = Math.pow(0.5, dt / p.dragHalf);
      const om = 2 * Math.PI * K.wobbleHz, z = K.wobbleZeta;
      for (const b of bubbles) {
        b.age += dt;
        b.vx *= drag; b.vy = b.vy * drag + p.sink * scale * dt;
        const [cx, cy] = curl(b.x / scale, b.y / scale, time + b.seed);
        b.x += (b.vx + cx * p.turb * scale) * dt; b.y += (b.vy + cy * p.turb * scale) * dt;
        b.sv += (-om * om * b.s - 2 * z * om * b.sv) * dt; b.s += b.sv * dt;
      }
      // Soft separation (n <= 64: O(n^2) is fine).
      for (let i = 0; i < bubbles.length; i++) for (let j = i + 1; j < bubbles.length; j++) {
        const a = bubbles[i], c = bubbles[j];
        const dx = c.x - a.x, dy = c.y - a.y, d = Math.hypot(dx, dy) || 1e-3, min = (a.r + c.r) * 0.85;
        if (d >= min) continue;
        const push = (min - d) * Math.min(1, K.separate * dt) * 0.5;
        a.x -= dx / d * push; a.y -= dy / d * push; c.x += dx / d * push; c.y += dy / d * push;
      }
      for (let i = bubbles.length - 1; i >= 0; i--) {
        const b = bubbles[i], m = b.r * K.offscreen;
        if (b.x < -m || b.y < -m || b.x > w + m || b.y > h + m) { bubbles.splice(i, 1); continue; }
        if (b.age >= b.life || (b.age > K.tipGrace && tips.some(([tx, ty]) => Math.hypot(tx - b.x, ty - b.y) < b.r * 0.9))) pop(i);
      }
      for (let i = drops.length - 1; i >= 0; i--) {
        const d = drops[i];
        d.age += dt; d.x += d.vx * dt; d.y += d.vy * dt; d.vx *= 0.9; d.vy = d.vy * 0.9 + 400 * scale * dt;
        if (d.age >= K.dropLife) drops.splice(i, 1);
      }
      return pops;
    },
    /** Black-film amount 0..1 near the end of life. */
    thin: (b: Bubble) => Math.min(1, Math.max(0, (b.age - (b.life - K.blackS)) / K.blackS)),
    popAll() { for (let i = bubbles.length - 1; i >= 0; i--) pop(i); },
    clear() { bubbles.length = 0; drops.length = 0; },
    get alive() { return bubbles.length > 0 || drops.length > 0; },
  };
}
export type BubbleSim = ReturnType<typeof createBubbleSim>;
