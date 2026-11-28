import { describe, it, expect } from 'vitest';
import { coverFit, mapPoint, shaderUV, frameSize } from '../src/camera/cover-fit';
import { createPipeline } from '../src/tracking/pipeline';
import { synthHand } from './synth';

// A landmark at normalized (u,v) must land exactly on the screen pixel where the video shader samples (u,v).
const screens = [
  { name: 'portrait phone', w: 390, h: 844 }, { name: 'landscape desktop', w: 1920, h: 1080 },
  { name: 'tablet', w: 820, h: 1180 }, { name: 'narrow 360', w: 360, h: 640 },
];
const videos = [{ w: 1280, h: 720 }, { w: 720, h: 1280 }, { w: 960, h: 540 }, { w: 640, h: 480 }];
const pts: [number, number][] = [[0, 0], [1, 1], [0.5, 0.5], [0.13, 0.82], [0.9, 0.07], [0.31, 0.44]];

describe('landmark -> screen px matches the shader sample', () => {
  for (const sc of screens) for (const v of videos) for (const mirror of [false, true]) for (const dpr of [1, 2, 3]) {
    it(`${sc.name} ${sc.w}x${sc.h} video ${v.w}x${v.h} mirror=${mirror} dpr=${dpr}`, () => {
      const fit = coverFit(v.w, v.h, sc.w, sc.h, mirror);
      for (const [u, vv] of pts) {
        const [px, py] = mapPoint(fit, u, vv);            // CSS px, what tracking returns
        // The renderer works in canvas px = CSS px * dpr; the shader only sees the normalized position.
        const [gu, gv] = shaderUV(fit, px * dpr, py * dpr, sc.w * dpr, sc.h * dpr);
        // The shader samples the visible crop, so points inside the crop must round-trip exactly.
        const inside = px >= -1e-6 && px <= sc.w + 1e-6 && py >= -1e-6 && py <= sc.h + 1e-6;
        if (inside) { expect(gu).toBeCloseTo(u, 5); expect(gv).toBeCloseTo(vv, 5); }
        else { expect(Number.isFinite(gu + gv)).toBe(true); }
      }
    });
  }

  it('worker mode: the frame is mapped with its own displayWidth/Height, not the live video element size', () => {
    // Device rotated while a frame was in flight: video element is already 720x1280, the kept frame is still 1280x720.
    const video = { videoWidth: 720, videoHeight: 1280 };
    const frame = { displayWidth: 1280, displayHeight: 720 };
    const [fw, fh] = frameSize(frame);
    expect([fw, fh]).toEqual([1280, 720]);
    expect(frameSize(video)).toEqual([720, 1280]);
    const fit = coverFit(fw, fh, 390, 844, true);
    const [px, py] = mapPoint(fit, 0.25, 0.6);
    const [gu, gv] = shaderUV(fit, px, py, 390, 844);
    expect(gu).toBeCloseTo(0.25, 5); expect(gv).toBeCloseTo(0.6, 5);
    // with the wrong (live) size the same landmark would be off the shader's sample
    const wrong = coverFit(video.videoWidth, video.videoHeight, 390, 844, true);
    const [wx] = mapPoint(wrong, 0.25, 0.6);
    expect(Math.abs(wx - px)).toBeGreaterThan(10);
  });

  it('pipeline hands (raw, unfiltered first frame) land where the shader samples', () => {
    for (const mirror of [false, true]) {
      const fit = coverFit(1280, 720, 390, 844, mirror);
      const pl = createPipeline();
      const hand = synthHand(0.5, 0.5, 0.15, 0.2);
      const out = pl.process([hand], fit, 390, 844, 0);
      const h = out.hands[0];
      for (const k of [0, 4, 8, 9, 20]) {
        const [gu, gv] = shaderUV(fit, h.screen[k * 3], h.screen[k * 3 + 1], 390, 844);
        expect(gu).toBeCloseTo(hand.landmarks[k * 3], 4); expect(gv).toBeCloseTo(hand.landmarks[k * 3 + 1], 4);
      }
    }
  });
});
