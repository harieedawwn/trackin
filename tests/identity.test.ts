import { describe, it, expect } from 'vitest';
import { createHandIdentity } from '../src/tracking/hand-id';
import { createPipeline } from '../src/tracking/pipeline';
import { coverFit } from '../src/camera/cover-fit';
import { synthHand } from './synth';

const W = 800, H = 600, diag = Math.hypot(W, H);
const pts = (cx: number, cy: number) => {
  const h = synthHand(cx / W, cy / H, 0.2, 0.5);
  const o = new Float32Array(63);
  for (let k = 0; k < 21; k++) { o[k * 3] = h.landmarks[k * 3] * W; o[k * 3 + 1] = h.landmarks[k * 3 + 1] * H; }
  return o;
};

describe('hand identity', () => {
  it('two crossing hands keep their ids', () => {
    const id = createHandIdentity();
    let t = 0;
    let first: number[] = [];
    for (let i = 0; i <= 40; i++, t += 16) {
      const a = 100 + i * 15, b = 700 - i * 15; // cross at i ~ 20
      const r = id.update([
        { handedness: 'Left', pts: pts(a, 300) }, { handedness: 'Right', pts: pts(b, 340) },
      ], t, diag);
      const byDet = r.matched.sort((x, y) => x.det - y.det).map((m) => m.track.id);
      if (i === 0) first = byDet;
      else expect(byDet).toEqual(first);
    }
  });
  it('coasts up to 120 ms with the same id, then reports lost', () => {
    const id = createHandIdentity();
    id.update([{ handedness: 'Right', pts: pts(400, 300) }], 0, diag);
    let r = id.update([], 50, diag);
    expect(r.matched[0].track.coasting).toBe(true);
    expect(r.lost).toHaveLength(0);
    r = id.update([{ handedness: 'Right', pts: pts(405, 300) }], 100, diag);
    expect(r.matched[0].track.id).toBe(1);
    r = id.update([], 150, diag);
    r = id.update([], 260, diag);
    expect(r.lost.map((l) => l.id)).toEqual([1]);
  });
  it('re-detection jump resets filters; id kept when within matching range', () => {
    const p = createPipeline();
    const fit = coverFit(640, 480, W, H, false);
    for (let i = 0; i < 10; i++) p.process([synthHand(0.3, 0.5, 0.2, 0.5)], fit, W, H, i * 16);
    expect(p.resets).toBe(0);
    const out = p.process([synthHand(0.7, 0.5, 0.2, 0.5)], fit, W, H, 200); // 40% of width
    expect(p.resets).toBe(1);
    expect(out.hands[0].id).toBe(1);
    // Filter was reset: output equals the raw detection, no smearing from the old position.
    expect(out.hands[0].screen[0]).toBeCloseTo(out.hands[0].rawScreen[0], 3);
  });
  it('pipeline emits pinch measures and scalePx', () => {
    const p = createPipeline();
    const fit = coverFit(640, 480, W, H, false);
    let o = p.process([synthHand(0.5, 0.5, 0.2, 0.1)], fit, W, H, 0);
    for (let i = 1; i < 30; i++) o = p.process([synthHand(0.5, 0.5, 0.2, i < 15 ? 0.1 : 1.3)], fit, W, H, i * 16);
    const h = o.hands[0];
    expect(h.pinch.r).toBeGreaterThan(1.1);
    expect(h.pinch.openness).toBeGreaterThan(0.9);
    expect(h.scalePx).toBeGreaterThan(50);
  });
});

describe('duplicate detections (B2)', () => {
  const fit = coverFit(640, 480, W, H, false);
  it('the same hand returned twice yields one tracked hand (higher score wins)', () => {
    const p = createPipeline();
    let out = p.process([], fit, W, H, 0);
    for (let i = 0; i < 10; i++) {
      const a = synthHand(0.5, 0.5, 0.2, 0.5, 'Right'), b = synthHand(0.505, 0.505, 0.2, 0.5, 'Left');
      a.score = 0.7; b.score = 0.95;
      out = p.process([a, b], fit, W, H, i * 16);
      expect(out.hands).toHaveLength(1);
    }
    expect(out.hands[0].handedness).toBe('Left');
    expect(out.hands[0].score).toBeCloseTo(0.95, 2);
  });
  it('two real hands far apart are both kept', () => {
    const p = createPipeline();
    const out = p.process([synthHand(0.25, 0.5, 0.2, 0.5, 'Left'), synthHand(0.75, 0.5, 0.2, 0.5, 'Right')], fit, W, H, 0);
    expect(out.hands).toHaveLength(2);
  });
  it('a smaller hand close to a bigger one (anchors within 0.35 sizes) counts as a ghost', () => {
    const p = createPipeline();
    const out = p.process([synthHand(0.5, 0.5, 0.2, 0.5), synthHand(0.52, 0.5, 0.12, 0.5)], fit, W, H, 0);
    expect(out.hands).toHaveLength(1);
  });
});

describe('coasting (T3)', () => {
  const fit = coverFit(640, 480, W, H, false);
  it('a fast hand survives 4 blurred frames (66 ms @60fps .. 200 ms) and keeps moving, then re-links with the same id', () => {
    const p = createPipeline();
    let t = 0, x = 0.2;
    let id = 0;
    for (let i = 0; i < 12; i++, t += 16, x += 0.012) { // 0.012*640/ (0.2*480*... ) ~ 4+ hand sizes/s
      const o = p.process([synthHand(x, 0.5, 0.2, 0.5)], fit, W, H, t);
      id = o.hands[0].id;
    }
    const lastX = p.process([synthHand(x, 0.5, 0.2, 0.5)], fit, W, H, t).hands[0].screen[0];
    let prev = lastX;
    for (let k = 1; k <= 11; k++) { // 11 missing frames = 176 ms < 200 ms
      const o = p.process([], fit, W, H, t + k * 16);
      expect(o.hands).toHaveLength(1);
      expect(o.hands[0].coasting).toBe(true);
      expect(o.hands[0].id).toBe(id);
      expect(o.hands[0].screen[0]).toBeGreaterThan(prev); // extrapolated forward
      prev = o.hands[0].screen[0];
    }
    const back = p.process([synthHand(x + 0.15, 0.5, 0.2, 0.5)], fit, W, H, t + 12 * 16);
    expect(back.hands[0].id).toBe(id);
    expect(back.hands[0].coasting).toBe(false);
    // Past 200 ms the hand is gone.
    const gone = p.process([], fit, W, H, t + 12 * 16 + 250);
    expect(gone.lostIds).toEqual([id]);
  });
  it('a still hand is dropped after 120 ms, not 200', () => {
    const p = createPipeline();
    for (let i = 0; i < 6; i++) p.process([synthHand(0.5, 0.5, 0.2, 0.5)], fit, W, H, i * 16);
    expect(p.process([], fit, W, H, 80 + 100).lostIds).toEqual([]);
    expect(p.process([], fit, W, H, 80 + 160).lostIds).toHaveLength(1);
  });
  it('extrapolation decays: travel after 200 ms is below constant-velocity travel', async () => {
    const { coastTravel } = await import('../src/tracking/hand-id');
    expect(coastTravel(1, 200)).toBeLessThan(200);
    expect(coastTravel(1, 200)).toBeGreaterThan(100);
  });
});
