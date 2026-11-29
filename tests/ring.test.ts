import { describe, expect, test } from 'vitest';
import { createRingGesture } from '../src/gestures/ring-hub';
import { blowCount, polyArea, ringPoly, selfIntersects } from '../src/gestures/ring';
import { RING } from '../src/gestures/params';
import type { GestureEvent } from '../src/effects/types';
import { ringHand } from './ring-synth';
import { rng } from './synth';

const S = 160, DT = 1000 / 60;
function run(frames: (i: number) => Parameters<typeof ringHand> | null) {
  const evs: (GestureEvent & { i: number })[] = [];
  let i = 0;
  const g = createRingGesture((e) => evs.push({ ...e, i }));
  for (; ; i++) { const a = frames(i); if (!a) break; g.update([ringHand(...a)], a[6]); }
  return { evs, types: evs.map((e) => e.type), g };
}

describe('ring measures', () => {
  test('OK sign has a hole, a tight fist pinch has none, a figure-eight self-intersects', () => {
    const big = ringPoly(ringHand(1, 300, 300, S, 0.3, 0.1, 0).screen), tiny = ringPoly(ringHand(1, 300, 300, S, 0.08, 0.1, 0).screen);
    expect(polyArea(big) / S / S).toBeGreaterThan(RING.holeOn);
    expect(polyArea(tiny) / S / S).toBeLessThan(RING.holeOff);
    expect(selfIntersects(big)).toBe(false);
    expect(selfIntersects(ringPoly(ringHand(1, 300, 300, S, 0.3, 0.1, 0, { twist: true }).screen))).toBe(true);
  });
  test('count = clamp(1 + floor((vPeak - vBlow) / vStep), 1, 6)', () => {
    expect(blowCount(2.6)).toBe(1); expect(blowCount(4.1)).toBe(2); expect(blowCount(9)).toBe(5); expect(blowCount(40)).toBe(6);
  });
});

describe('ring gesture', () => {
  test('closing the ring forms a film after 2 frames; opening pops it after 3', () => {
    const { evs } = run((i) => (i < 40 ? [1, 300, 300, S, 0.3, i < 20 ? 0.1 : 0.6, i * DT] : null));
    expect(evs.map((e) => [e.type, e.i])).toEqual([['film:form', 1], ['film:pop', 22]]);
  });
  test('fist (no hole) and figure-eight never form a film', () => {
    expect(run((i) => (i < 60 ? [1, 300, 300, S, 0.08, 0.1, i * DT] : null)).types).toEqual([]);
    const tw = createRingGesture(() => { throw new Error('event'); });
    for (let i = 0; i < 60; i++) tw.update([ringHand(1, 300, 300, S, 0.3, 0.1, i * DT, { twist: true })], i * DT);
  });
  test('slow move does not blow', () => {
    const v = 1.5 * S; // 1.5 hand sizes/s
    let x = 200;
    const { types } = run((i) => { if (i >= 240) return null; x += v * DT / 1000 * (i % 120 < 60 ? 1 : -1); return [1, x, 300, S, 0.3, 0.1, i * DT]; });
    expect(types.filter((t) => t === 'blow')).toEqual([]);
  });
  test('a swing blows once; the count grows with swing speed; the film re-forms after ~350 ms', () => {
    const swing = (speed: number) => {
      // still 20 frames, swing 12 frames at `speed` hand sizes/s, then still again.
      let x = 200;
      const r = run((i) => {
        if (i >= 80) return null;
        if (i >= 20 && i < 32) x += speed * S * DT / 1000;
        return [1, x, 300, S, 0.3, 0.1, i * DT];
      });
      return r;
    };
    const counts = [3.2, 5, 8, 12].map((v) => {
      const r = swing(v), blows = r.evs.filter((e) => e.type === 'blow');
      expect(blows).toHaveLength(1);
      const forms = r.evs.filter((e) => e.type === 'film:form');
      expect(forms).toHaveLength(2); // initial + re-dip
      expect((forms[1].i - blows[0].i) * DT).toBeGreaterThanOrEqual(RING.reformMs - DT);
      return (blows[0] as Extract<GestureEvent, { type: 'blow' }>).count;
    });
    for (let k = 1; k < counts.length; k++) expect(counts[k]).toBeGreaterThanOrEqual(counts[k - 1]);
    expect(counts[0]).toBeLessThanOrEqual(2);
    expect(counts[3]).toBeGreaterThanOrEqual(5);
  });
  test('blow carries position, velocity direction and ring radius', () => {
    let x = 200;
    const { evs } = run((i) => { if (i >= 60) return null; if (i >= 20 && i < 30) x += 8 * S * DT / 1000; return [1, x, 300, S, 0.3, 0.1, i * DT]; });
    const b = evs.find((e) => e.type === 'blow') as Extract<GestureEvent, { type: 'blow' }>;
    expect(b.vel[0]).toBeGreaterThan(0); expect(Math.abs(b.vel[1])).toBeLessThan(1);
    expect(b.ringRadius).toBeGreaterThan(0.2 * S); expect(b.ringRadius).toBeLessThan(0.35 * S);
  });
  test('no flicker: jitter around the thresholds keeps one film', () => {
    const rnd = rng(7);
    const { types } = run((i) => (i < 300 ? [1, 300 + (rnd() - 0.5) * 2, 300, S, i < 5 ? 0.3 : 0.2 + rnd() * 0.035, 0.18 + rnd() * 0.12, i * DT] : null));
    expect(types).toEqual(['film:form']);
  });
  test('coasting frames keep the film; a lost hand pops it; two hands are independent', () => {
    const evs: string[] = [];
    const g = createRingGesture((e) => evs.push(`${e.type}:${e.handId}`));
    for (let i = 0; i < 10; i++) g.update([ringHand(1, 200, 300, S, 0.3, 0.1, i * DT), ringHand(2, 500, 300, S, 0.3, 0.6, i * DT)], i * DT);
    for (let i = 10; i < 16; i++) g.update([ringHand(1, 200, 300, S, 0.3, 0.9, i * DT, { coasting: true })], i * DT);
    expect(evs).toEqual(['film:form:1']);
    g.update([], 20 * DT);
    expect(evs).toEqual(['film:form:1', 'film:pop:1']);
  });
});
