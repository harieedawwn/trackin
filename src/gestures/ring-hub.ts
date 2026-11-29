// Ring gesture for all tracked hands: one ring state machine per hand id -> film:form / film:pop / blow.
// Every tracked hand is returned (index tip pops bubbles); `ring` is set only while its film is up.
import { createRing, ringPoly, polyArea, polyCentre, selfIntersects, type Ring } from './ring';
import { RING as R } from './params';
import type { Emit, Gesture } from './types';
import type { EffectHand } from '../effects/types';

interface Slot { m: Ring; cx: number; cy: number; vx: number; vy: number; t: number; hole: number; r: number }

export function createRingGesture(emit: Emit): Gesture {
  const slots = new Map<number, Slot>();
  return {
    id: 'ring',
    update(hands, t) {
      const out: EffectHand[] = [];
      const seen = new Set<number>();
      for (const h of hands) {
        seen.add(h.id);
        const poly = ringPoly(h.screen);
        const [cx, cy] = polyCentre(poly);
        let s = slots.get(h.id);
        if (!s) { s = { m: createRing(), cx, cy, vx: 0, vy: 0, t, hole: 0, r: 0 }; slots.set(h.id, s); }
        const dt = t - s.t;
        if (dt > 0) {
          const k = 1 - Math.exp(-dt / R.velTauMs);
          s.vx += ((cx - s.cx) / dt * 1000 - s.vx) * k;
          s.vy += ((cy - s.cy) / dt * 1000 - s.vy) * k;
        }
        s.cx = cx; s.cy = cy; s.t = t;
        const scale = Math.max(1, h.scalePx);
        s.hole = polyArea(poly) / (scale * scale); s.r = h.pinch.r;
        const ev = s.m.update({ r: h.pinch.r, hole: s.hole, simple: !selfIntersects(poly), speed: Math.hypot(s.vx, s.vy) / scale, t, coasting: h.coasting });
        if (ev === 'form') emit({ type: 'film:form', handId: h.id });
        else if (ev === 'pop') emit({ type: 'film:pop', handId: h.id });
        else if (ev) emit({ type: 'blow', handId: h.id, count: ev.blow, pos: [cx, cy], vel: [s.vx, s.vy], ringRadius: Math.sqrt(polyArea(poly) / Math.PI) });
        out.push({
          id: h.id, seg: [h.screen[12], h.screen[13], h.screen[24], h.screen[25]], scalePx: h.scalePx,
          tip: [h.screen[24], h.screen[25]], vel: [s.vx, s.vy], ring: s.m.film ? poly : undefined,
        });
      }
      for (const [id, s] of slots) {
        if (seen.has(id)) continue;
        if (s.m.film) emit({ type: 'film:pop', handId: id });
        slots.delete(id);
      }
      return out;
    },
    debug() { return [...slots].map(([id, s]) => ({ id, state: s.m.state, r: s.r, openness: s.hole, rFull: 0 })); },
    reset() { for (const [id, s] of slots) if (s.m.film) emit({ type: 'film:pop', handId: id }); slots.clear(); },
  };
}
