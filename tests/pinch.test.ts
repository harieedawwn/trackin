import { describe, it, expect } from 'vitest';
import { createPinch } from '../src/gestures/pinch';
import { createPinchGesture } from '../src/gestures/hub';
import { createPipeline } from '../src/tracking/pipeline';
import { coverFit } from '../src/camera/cover-fit';
import { synthHand, rng, gauss } from './synth';
import type { GestureEvent } from '../src/effects/types';

const run = (p: ReturnType<typeof createPinch>, rs: number[], t0 = 0, dtMs = 33) => {
  const ev: (string | null)[] = [];
  rs.forEach((r, i) => ev.push(p.update({ r, t: t0 + i * dtMs })));
  return ev.filter(Boolean);
};
const ramp = (a: number, b: number, n: number) => Array.from({ length: n }, (_, i) => a + (b - a) * (i / (n - 1)));

describe('pinch machine', () => {
  it('ignites on touch (2 frames), not on one noisy frame', () => {
    expect(run(createPinch(), [0.5, 0.1, 0.5, 0.1, 0.5])).toEqual([]);
    expect(run(createPinch(), [0.5, 0.1, 0.1, 0.1])).toEqual(['ignite']);
  });
  it('no state flicker under jitter around thresholds', () => {
    const p = createPinch(), g = rng(3);
    const rs = Array.from({ length: 300 }, () => 0.22 + gauss(g) * 0.03); // straddles rTouchOn=0.18 and rTouchOff=0.26
    const ev = run(p, rs);
    expect(ev.filter((e) => e === 'release')).toEqual([]);
    expect(ev.length).toBeLessThanOrEqual(1);
  });
  it('closing back while burning does not extinguish or re-ignite', () => {
    const p = createPinch();
    const ev = run(p, [0.1, 0.1, ...Array(10).fill(0.5), ...Array(10).fill(0.1), ...Array(10).fill(0.5)]);
    expect(ev).toEqual(['ignite']);
    expect(p.burning).toBe(true);
  });
  it('releases when held fully open', () => {
    const p = createPinch();
    const ev = run(p, [0.1, 0.1, ...ramp(0.1, 1.3, 60), ...Array(20).fill(1.3)]);
    expect(ev).toEqual(['ignite', 'release']);
  });
  it('releases on a fast flick before the hold time', () => {
    const p = createPinch();
    const ev = run(p, [0.1, 0.1, ...Array(10).fill(0.1), ...ramp(0.1, 1.1, 8)]);
    expect(ev).toEqual(['ignite', 'release']);
  });
  it('slow open to relaxed (0.8) never releases', () => {
    const p = createPinch();
    const ev = run(p, [0.1, 0.1, ...ramp(0.1, 0.8, 90), ...Array(90).fill(0.8)]);
    expect(ev).toEqual(['ignite']);
  });
  it('after release, fingers must close again to re-ignite', () => {
    const p = createPinch();
    const ev = run(p, [0.1, 0.1, ...ramp(0.1, 1.3, 40), ...Array(20).fill(1.3), ...Array(10).fill(0.6), 0.1, 0.1]);
    expect(ev).toEqual(['ignite', 'release', 'ignite']);
  });
  it('calibration lets a stiff hand (max r 0.8) reach fully open', () => {
    const p = createPinch();
    run(p, [0.1, 0.1, ...Array(80).fill(0.8)]); // 2.6 s of data
    expect(p.rFull).toBeCloseTo(0.95, 2); // clamped floor
    expect(p.openness).toBeGreaterThan(0.6);
  });
  it('coasting frames change nothing', () => {
    const p = createPinch();
    expect(p.update({ r: 0.1, t: 0, coasting: true })).toBeNull();
    expect(p.update({ r: 0.1, t: 33, coasting: true })).toBeNull();
    expect(p.state).toBe('idle');
  });
});

describe('pinch gesture over the pipeline', () => {
  const fit = coverFit(640, 480, 640, 480, false);
  function setup() {
    const ev: GestureEvent[] = [];
    const g = createPinchGesture((e) => ev.push(e));
    const pipe = createPipeline();
    let t = 0;
    const frame = (hands: ReturnType<typeof synthHand>[]) => {
      t += 33;
      return g.update(pipe.process(hands, fit, 640, 480, t).hands, t);
    };
    return { ev, g, frame };
  }
  const types = (ev: GestureEvent[]) => ev.filter((e) => e.type !== 'intensity').map((e) => e.type);

  it('same r gives same events for near and far hands', () => {
    const outs = [0.5, 0.15].map((size) => {
      const s = setup();
      for (let i = 0; i < 6; i++) s.frame([synthHand(0.5, 0.5, size, 0.08)]);
      for (let i = 0; i < 80; i++) s.frame([synthHand(0.5, 0.5, size, 0.08 + (1.3 - 0.08) * Math.min(1, i / 40))]);
      for (let i = 0; i < 20; i++) s.frame([synthHand(0.5, 0.5, size, 1.3)]);
      return types(s.ev);
    });
    expect(outs[0]).toEqual(['ignite', 'release']);
    expect(outs[1]).toEqual(outs[0]);
  });
  it('two hands are independent', () => {
    const s = setup();
    for (let i = 0; i < 10; i++) s.frame([synthHand(0.25, 0.5, 0.2, 0.08, 'Left'), synthHand(0.75, 0.5, 0.2, 0.7, 'Right')]);
    const ig = s.ev.filter((e) => e.type === 'ignite');
    expect(ig.length).toBe(1);
    const hands = s.frame([synthHand(0.25, 0.5, 0.2, 0.08, 'Left'), synthHand(0.75, 0.5, 0.2, 0.7, 'Right')]);
    expect(hands.length).toBe(1);
  });
  it('hand lost mid-burn emits die once', () => {
    const s = setup();
    for (let i = 0; i < 10; i++) s.frame([synthHand(0.5, 0.5, 0.2, 0.08)]);
    for (let i = 0; i < 30; i++) s.frame([]);
    expect(types(s.ev)).toEqual(['ignite', 'die']);
  });
  it('release carries position and an upward velocity for an upward flick', () => {
    const s = setup();
    for (let i = 0; i < 6; i++) s.frame([synthHand(0.5, 0.7, 0.2, 0.08)]);
    for (let i = 0; i < 12; i++) s.frame([synthHand(0.5, 0.7 - i * 0.02, 0.2, 0.08 + i * 0.12)]);
    for (let i = 0; i < 12; i++) s.frame([synthHand(0.5, 0.46 - i * 0.02, 0.2, 1.4)]);
    const rel = s.ev.find((e) => e.type === 'release');
    expect(rel).toBeTruthy();
    if (rel?.type === 'release') expect(rel.vel[1]).toBeLessThan(0);
  });
});
