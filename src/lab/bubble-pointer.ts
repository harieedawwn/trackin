// Pointer/touch -> ring gestures: hold = a soap film at the pointer, drag fast = blow (speed -> count).
// Runs the same ring state machine as the hand gesture, fed with a synthetic closed ring.
import type { GestureEvent, EffectHand } from '../effects/types';
import { createRing } from '../gestures/ring';
import { RING } from '../gestures/params';
import { LAB as L } from './params';

export function createBubblePointer(emit: (e: GestureEvent) => void) {
  const id = 1, ring = createRing(), poly = new Float32Array(14);
  let down = false, x = 0, y = 0, vx = 0, vy = 0, lt = 0, w = 1, h = 1;
  const size = () => Math.min(w, h) * L.handScale;
  const radius = () => size() * L.ringRadius;

  function at(px: number, py: number, t: number) {
    const dt = t - lt;
    if (dt > 0 && lt > 0) {
      const k = 1 - Math.exp(-dt / RING.velTauMs);
      vx += ((px - x) / dt * 1000 - vx) * k; vy += ((py - y) / dt * 1000 - vy) * k;
    }
    x = px; y = py; lt = t;
  }
  return {
    setSize(nw: number, nh: number) { w = nw; h = nh; },
    press(px: number, py: number, t: number) { down = true; ring.reset(); vx = vy = 0; lt = 0; at(px, py, t); },
    move(px: number, py: number, t: number) { if (down) at(px, py, t); },
    up() {
      if (!down) return;
      if (ring.film) emit({ type: 'film:pop', handId: id });
      down = false; ring.reset();
    },
    /** Call once per frame. */
    hands(t = performance.now()): EffectHand[] {
      if (!down) return [];
      if (t - lt > L.velWindowMs) { vx *= 0.5; vy *= 0.5; } // pointer stopped
      const R = radius();
      for (let i = 0; i < 7; i++) { const a = i / 7 * Math.PI * 2; poly[i * 2] = x + Math.cos(a) * R; poly[i * 2 + 1] = y + Math.sin(a) * R; }
      const ev = ring.update({ r: 0, hole: 1, simple: true, speed: Math.hypot(vx, vy) / size(), t });
      if (ev === 'form') emit({ type: 'film:form', handId: id });
      else if (ev && ev !== 'pop') emit({ type: 'blow', handId: id, count: ev.blow, pos: [x, y], vel: [vx, vy], ringRadius: R });
      return [{ id, seg: [x - R, y, x + R, y], scalePx: size(), vel: [vx, vy], ring: ring.film ? poly : undefined }];
    },
    get down() { return down; },
    get openness() { return 0; },
  };
}
