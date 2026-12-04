// CPU side of the fire: one emitter per burning hand plus free-flying fireballs.
// Turns gesture events + hand geometry into per-frame injection uniforms. Every change is ramped.
import type { EffectFrame, GestureEvent } from '../types';
import { FIRE_CONST as K, type FireParams } from './params';

export interface Emitter {
  /** Capsule ends, uv (y-up). */
  a: [number, number]; b: [number, number];
  radius: number;   // S
  fuel: number;     // per second at the core
  temp: number;     // kK
  lift: number;     // S/s upward injected velocity
  vel: [number, number]; // S/s, y-up, added to injected velocity
  blue: number;
  life: number;     // 0..1 overall strength (for light/embers)
  burst: number;    // embers to spawn this frame
}

interface Src {
  id: number; free: boolean;
  life: number; want: number;
  oT: number; o: number; age: number;
  seg: [number, number, number, number]; scalePx: number;
  vel: [number, number]; // px/s
  fuel: number; boost: number; burst: number;
}

const ease = (x: number) => x * x * (3 - 2 * x);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
let freeIds = 1 << 20;

export function createSources() {
  const list: Src[] = [];
  let lastActive = -Infinity, clock = 0;

  const byHand = (id: number) => list.find((s) => !s.free && s.id === id);

  function onGesture(e: GestureEvent, p: FireParams, short: number) {
    const s = byHand(e.handId);
    if (e.type === 'ignite') {
      if (s) { s.want = 1; s.burst += 12; return; }
      if (list.length >= K.maxSources) list.shift();
      list.push({ id: e.handId, free: false, life: 0, want: 1, oT: 0, o: 0, age: 0,
        seg: [0, 0, 0, 0], scalePx: 0, vel: [0, 0], fuel: 1, boost: 0.22, burst: 18 });
    } else if (e.type === 'intensity') {
      if (s) s.oT = Math.min(1, Math.max(0, e.o));
    } else if (e.type === 'die') {
      if (s) s.want = 0;
    } else if (e.type === 'release') {
      if (!s) return;
      const i = list.indexOf(s);
      // Mostly up, speed clamped to the spec range (S/s), scaled by screen via S.
      let vx = e.vel[0] / short, vy = -e.vel[1] / short;
      const sp = Math.hypot(vx, vy);
      if (sp < 0.05) { vx = 0; vy = p.relSpeed; }
      vx *= 0.35; vy = Math.max(vy, K.releaseMinUp);
      const n = Math.hypot(vx, vy), want = Math.min(0.95, Math.max(0.45, Math.max(sp, p.relSpeed)));
      const [x, y] = e.pos;
      list[i] = { ...s, id: freeIds++, free: true, want: 0, age: 0,
        seg: [x, y, x, y], vel: [vx / n * want * short, -vy / n * want * short],
        fuel: 1, boost: p.relBoost, burst: p.relEmbers };
    }
    lastActive = clock;
  }

  function update(dt: number, f: EffectFrame, p: FireParams): Emitter[] {
    clock += dt;
    const short = Math.min(f.width, f.height);
    const out: Emitter[] = [];
    for (let i = list.length - 1; i >= 0; i--) {
      const s = list[i];
      s.age += dt;
      if (!s.free) {
        const h = f.hands.find((x) => x.id === s.id);
        if (h) {
          if (s.scalePx > 0 && dt > 0) {
            const k = Math.min(1, dt / 0.042);
            const mx = (h.seg[0] + h.seg[2] - s.seg[0] - s.seg[2]) / 2 / dt;
            const my = (h.seg[1] + h.seg[3] - s.seg[1] - s.seg[3]) / 2 / dt;
            s.vel = [lerp(s.vel[0], mx, k), lerp(s.vel[1], my, k)];
          }
          s.seg = [...h.seg]; s.scalePx = h.scalePx;
        }
        s.boost *= Math.exp(-dt / 0.12);
        const rate = s.want > s.life ? 1 / p.birth : 1 / p.fade;
        s.life = s.want > s.life ? Math.min(s.want, s.life + rate * dt) : Math.max(s.want, s.life - rate * dt);
        s.o += (s.oT - s.o) * Math.min(1, dt / p.openTau);
        if (s.want === 0 && s.life <= 0.001) { list.splice(i, 1); continue; }
      } else {
        const t = s.age / p.relFuelLife;
        s.fuel = Math.pow(Math.max(0, 1 - t), 1.5);
        s.boost *= Math.exp(-dt / 0.15);
        const damp = Math.exp(-0.8 * dt);
        s.vel = [s.vel[0] * damp, s.vel[1] * damp];
        s.seg[0] += s.vel[0] * dt; s.seg[1] += s.vel[1] * dt;
        s.seg[2] = s.seg[0]; s.seg[3] = s.seg[1];
        if (s.fuel <= 0) { list.splice(i, 1); continue; }
      }
      if (s.scalePx <= 0) continue;
      lastActive = clock;
      const o = ease(s.o);
      const scale = s.scalePx / short / 0.2; // 1 at a typical hand size (0.2 S)
      const strength = s.free ? s.fuel : s.life;
      const birth = s.free ? 0 : 1 - ease(Math.min(1, s.age / p.birth));
      const toUv = (x: number, y: number): [number, number] => [x / f.width, 1 - y / f.height];
      const r = lerp(p.radPilot, p.radFull, o) * (s.scalePx / short) * (s.free ? 1.3 : 1);
      out.push({
        a: toUv(s.seg[0], s.seg[1]), b: toUv(s.seg[2], s.seg[3]),
        radius: Math.max(0.004, r),
        fuel: lerp(p.fuelPilot, p.fuelFull, o) * strength * (s.free ? 2 : 1),
        temp: lerp(p.tempPilot, p.tempFull, o) * (0.75 + 0.25 * (1 - birth)) + s.boost,
        lift: lerp(p.liftPilot, p.liftFull, o) * Math.sqrt(scale) * strength,
        vel: [s.vel[0] / short * (s.free ? 1 : p.handVel), -s.vel[1] / short * (s.free ? 1 : p.handVel)],
        blue: p.blue * (1 + 1.5 * birth) * (s.free ? 0 : 1),
        life: strength, burst: s.burst,
      });
      s.burst = 0;
    }
    return out;
  }

  return {
    onGesture, update,
    /** Seconds since anything injected fuel. */
    idleFor: () => clock - lastActive,
    get count() { return list.length; },
    clear() { list.length = 0; },
  };
}
