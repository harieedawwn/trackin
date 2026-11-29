// Pinch gesture for all tracked hands: one state machine per hand id -> GestureEvents (same events the lab pointer emits).
import { createPinch, type Pinch } from './pinch';
import { PINCH_SM as M } from './params';
import type { Emit, Gesture } from './types';
import type { EffectHand } from '../effects/types';

interface Slot { m: Pinch; trail: { t: number; x: number; y: number }[]; live: boolean; r: number }

export function createPinchGesture(emit: Emit): Gesture {
  const slots = new Map<number, Slot>();

  const velocity = (s: Slot): [number, number] => {
    const a = s.trail[0], b = s.trail[s.trail.length - 1];
    const dt = Math.max(1, b.t - a.t) / 1000;
    return [(b.x - a.x) / dt, (b.y - a.y) / dt];
  };

  return {
    id: 'pinch',
    update(hands, t) {
      const out: EffectHand[] = [];
      const seen = new Set<number>();
      for (const h of hands) {
        seen.add(h.id);
        let s = slots.get(h.id);
        if (!s) { s = { m: createPinch(), trail: [], live: false, r: 0 }; slots.set(h.id, s); }
        const [ax, ay] = h.pinch.anchor;
        s.trail.push({ t, x: ax, y: ay });
        while (s.trail.length > 2 && t - s.trail[0].t > M.velWindowMs) s.trail.shift();
        s.r = h.pinch.r;
        const ev = s.m.update({ r: h.pinch.r, angle: h.pinch.angle, t, coasting: h.coasting });
        if (ev === 'ignite') { s.live = true; emit({ type: 'ignite', handId: h.id }); }
        else if (ev === 'release') { s.live = false; emit({ type: 'release', handId: h.id, pos: [ax, ay], vel: velocity(s) }); }
        if (s.live) {
          emit({ type: 'intensity', handId: h.id, o: s.m.openness });
          out.push({ id: h.id, seg: [h.pinch.seg[0], h.pinch.seg[1], h.pinch.seg[2], h.pinch.seg[3]], scalePx: h.scalePx });
        }
      }
      // Hand lost (after coasting): the fire stops feeding and burns out.
      for (const [id, s] of slots) {
        if (seen.has(id)) continue;
        if (s.live) emit({ type: 'die', handId: id });
        slots.delete(id);
      }
      return out;
    },
    debug() { return [...slots].map(([id, s]) => ({ id, state: s.m.state, r: s.r, openness: s.m.openness, rFull: s.m.rFull })); },
    reset() { for (const [id, s] of slots) if (s.live) emit({ type: 'die', handId: id }); slots.clear(); },
  };
}
