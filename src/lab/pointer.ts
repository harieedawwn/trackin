// Pointer/touch -> fire gestures: press = ignite, vertical drag distance = openness, flick up = release.
import type { GestureEvent, EffectHand } from '../effects/types';
import { LAB as L } from './params';

export function createPointerHand(emit: (e: GestureEvent) => void) {
  const id = 1;
  let down = false, x = 0, y = 0, y0 = 0, o = 0, w = 1, h = 1;
  const trail: { t: number; x: number; y: number }[] = [];
  const short = () => Math.min(w, h);

  function hand(): EffectHand[] {
    if (!down) return [];
    const s = short() * L.handScale;
    const half = s * (L.segBase + L.segOpen * o);
    const cx = Math.cos(L.segAngle) * half, cy = Math.sin(L.segAngle) * half;
    return [{ id, seg: [x - cx, y - cy, x + cx, y + cy], scalePx: s }];
  }
  function at(px: number, py: number, t: number) {
    x = px; y = py;
    trail.push({ t, x, y });
    while (trail.length > 2 && t - trail[0].t > L.velWindowMs) trail.shift();
  }
  return {
    setSize(nw: number, nh: number) { w = nw; h = nh; },
    press(px: number, py: number, t: number) {
      down = true; y0 = py; o = 0; trail.length = 0; at(px, py, t);
      emit({ type: 'ignite', handId: id }); emit({ type: 'intensity', handId: id, o: 0 });
    },
    move(px: number, py: number, t: number) {
      if (!down) return;
      at(px, py, t);
      o = Math.min(1, Math.abs(y0 - py) / (L.openRange * short()));
      emit({ type: 'intensity', handId: id, o });
    },
    /** Sets openness directly (test hook). */
    open(v: number) { o = v; emit({ type: 'intensity', handId: id, o }); },
    up(t: number, forceVel?: [number, number]) {
      if (!down) return;
      const a = trail[0], b = trail[trail.length - 1];
      const dt = Math.max(1, b.t - a.t) / 1000;
      const vel: [number, number] = forceVel ?? [(b.x - a.x) / dt, (b.y - a.y) / dt];
      if (t - b.t > L.velWindowMs && !forceVel) { vel[0] = 0; vel[1] = 0; }
      const flick = -vel[1] / short() > L.flickUp;
      if (flick || forceVel) emit({ type: 'release', handId: id, pos: [x, y], vel });
      else emit({ type: 'die', handId: id });
      down = false;
    },
    hands: hand,
    get down() { return down; },
    get openness() { return o; },
  };
}
