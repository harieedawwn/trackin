import { describe, expect, test } from 'vitest';
import { createGestureGate } from '../src/gestures/gate';
import { createPipeline } from '../src/tracking/pipeline';
import { coverFit } from '../src/camera/cover-fit';
import type { GestureEvent } from '../src/effects/types';
import { synthHand } from './synth';

const DT = 1000 / 60;
const fit = coverFit(640, 480, 640, 480, false);

describe('gesture gating for fire pinch', () => {
  test('pinch gate emits ignite and resets cleanly with die', () => {
    const evs: GestureEvent[] = [];
    const g = createGestureGate((e) => evs.push(e), 'pinch');
    const pipe = createPipeline();
    for (let i = 0; i < 6; i++) {
      const out = pipe.process([synthHand(0.5, 0.5, 0.2, 0.08)], fit, 640, 480, i * DT);
      g.update(out.hands, i * DT);
    }
    expect(evs.some((e) => e.type === 'ignite')).toBe(true);
    evs.length = 0;
    g.reset();
    expect(evs.map((e) => e.type)).toEqual(['die']);
  });

  test('unknown gesture id falls back safely to pinch', () => {
    const g = createGestureGate(() => {}, 'unknown');
    expect(g.id).toBe('pinch');
  });
});
