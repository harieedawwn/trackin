import { describe, expect, test } from 'vitest';
import { createGestureGate } from '../src/gestures/gate';
import type { GestureEvent } from '../src/effects/types';
import { ringHand } from './ring-synth';

const S = 160, DT = 1000 / 60;
const FIRE = new Set(['ignite', 'intensity', 'release', 'die']);
const BUBBLE = new Set(['film:form', 'film:pop', 'blow']);

/** Pinch, spread, swing: a sequence that makes both gestures fire when they run. */
function feed(gate: ReturnType<typeof createGestureGate>, from = 0) {
  let x = 200;
  for (let i = from; i < from + 120; i++) {
    if (i % 60 > 30 && i % 60 < 40) x += 10 * S * DT / 1000;
    const r = i % 60 < 45 ? 0.1 : 0.9;
    gate.update([ringHand(1, x, 300, S, 0.3, r, i * DT)], i * DT);
  }
}

describe('gesture gating by the selected effect', () => {
  test('Bong bóng active: the fire pinch never fires', () => {
    const evs: GestureEvent[] = [];
    const g = createGestureGate((e) => evs.push(e), 'ring');
    feed(g);
    expect(evs.some((e) => BUBBLE.has(e.type))).toBe(true);
    expect(evs.filter((e) => FIRE.has(e.type))).toEqual([]);
  });
  test('Lửa active: no film or blow events', () => {
    const evs: GestureEvent[] = [];
    const g = createGestureGate((e) => evs.push(e), 'pinch');
    feed(g);
    expect(evs.some((e) => e.type === 'ignite')).toBe(true);
    expect(evs.filter((e) => BUBBLE.has(e.type))).toEqual([]);
  });
  test('switching resets the running gesture (die / film:pop reach the old effect) and gates the other', () => {
    const evs: string[] = [];
    const g = createGestureGate((e) => evs.push(e.type), 'pinch');
    for (let i = 0; i < 5; i++) g.update([ringHand(1, 200, 300, S, 0.3, 0.1, i * DT)], i * DT);
    expect(evs).toContain('ignite');
    evs.length = 0;
    g.set('ring');
    expect(evs).toEqual(['die']);
    evs.length = 0;
    feed(g, 10);
    expect(evs.filter((t) => FIRE.has(t))).toEqual([]);
    expect(g.id).toBe('ring');
    for (let i = 200; i < 205; i++) g.update([ringHand(2, 200, 300, S, 0.3, 0.1, i * DT)], i * DT);
    evs.length = 0;
    g.set('pinch');
    expect(evs).toEqual(['film:pop']);
  });
});
