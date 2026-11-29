import { describe, expect, test } from 'vitest';
import { createBubbleSim } from '../src/effects/bubble/bubbles';
import { createFilms, closedSpline } from '../src/effects/bubble/film';
import { defaultBubbleParams } from '../src/effects/bubble/params';
import { rng } from './synth';

const W = 1280, H = 720, DT = 1 / 60;
const blow = (count: number, vx = 600) => ({ pos: [640, 360] as [number, number], vel: [vx, 0] as [number, number], ringRadius: 50, count });

describe('bubble sim', () => {
  test('a blow spawns count bubbles, first is the largest, moving with the hand', () => {
    const s = createBubbleSim(rng(1)), p = defaultBubbleParams();
    s.spawn(blow(5), p, H, 32);
    expect(s.bubbles).toHaveLength(5);
    expect(Math.max(...s.bubbles.map((b) => b.r))).toBeLessThanOrEqual(s.bubbles[0].r + 6);
    expect(s.bubbles.every((b) => b.vx > 0)).toBe(true);
    expect(s.bubbles[0].s).toBeGreaterThan(0); // born stretched along the motion
  });
  test('the tier cap pops the oldest', () => {
    const s = createBubbleSim(rng(2)), p = defaultBubbleParams();
    for (let i = 0; i < 10; i++) s.spawn(blow(4), p, H, 16);
    expect(s.bubbles.length).toBe(16);
    expect(s.drops.length).toBeGreaterThan(0);
  });
  test('drag, slight sinking, wobble settles, life ends in a pop with droplets, then the sim sleeps', () => {
    const s = createBubbleSim(rng(3)), p = { ...defaultBubbleParams(), turb: 0 };
    s.spawn(blow(1, 800), p, H, 32);
    const b = s.bubbles[0], s0 = b.s, x0 = b.x, y0 = b.y;
    let pops = 0, maxThin = 0;
    for (let i = 0; i < 60; i++) s.step(DT, p, W, H, []);
    expect(Math.abs(b.vx)).toBeLessThan(800 * 0.6 * 0.4);   // half-life 0.6 s
    expect(b.x).toBeGreaterThan(x0);
    for (let i = 0; i < 120; i++) s.step(DT, p, W, H, []);
    expect(Math.abs(b.s)).toBeLessThan(0.1 * s0);            // wobble damped
    expect(b.y).toBeGreaterThan(y0);                          // sinks
    for (let i = 0; i < 60 * 10 && s.bubbles.length; i++) { maxThin = Math.max(maxThin, s.bubbles[0] ? s.thin(s.bubbles[0]) : 0); pops += s.step(DT, p, W, H, []); }
    expect(maxThin).toBeGreaterThan(0.9);                     // black film before the pop
    expect(pops).toBe(1);
    expect(s.drops.length).toBeGreaterThanOrEqual(6);
    for (let i = 0; i < 12; i++) s.step(DT, p, W, H, []);
    expect(s.alive).toBe(false);
  });
  test('index tip pops a bubble, but not the hand that just blew it', () => {
    const s = createBubbleSim(rng(4)), p = defaultBubbleParams();
    s.spawn(blow(1, 0), p, H, 32);
    const tip = (): [number, number] => [s.bubbles[0]?.x ?? 0, s.bubbles[0]?.y ?? 0];
    for (let i = 0; i < 20; i++) expect(s.step(DT, p, W, H, [tip()])).toBe(0);
    let popped = 0;
    for (let i = 0; i < 40; i++) popped += s.step(DT, p, W, H, [tip()]);
    expect(popped).toBe(1);
  });
});

describe('ring film', () => {
  test('closed spline passes through the polygon points', () => {
    const poly = [0, 0, 10, 0, 10, 10, 0, 10];
    const out = closedSpline(poly, 8, new Float32Array(16));
    expect([out[0], out[1], out[4], out[5]]).toEqual([0, 0, 10, 0]);
  });
  test('forms, is used up by a blow, and is removed after the fade; pop tears it away', () => {
    const f = createFilms(rng(5));
    const shape = new Map([[1, { ring: [0, 0, 40, 0, 40, 40, 0, 40, -5, 20, 20, -5, 45, 20], vel: [0, 0] as [number, number], scalePx: 100 }]]);
    f.form(1); f.step(0.1, shape);
    expect(f.films.get(1)!.form).toBeGreaterThan(0.3);
    f.used(1);
    for (let i = 0; i < 10; i++) f.step(DT, new Map());
    expect(f.alive).toBe(false);
    f.form(2); f.step(DT, new Map([[2, shape.get(1)!]])); f.pop(2);
    for (let i = 0; i < 5; i++) f.step(DT, new Map());
    expect(f.alive).toBe(false);
  });
});
