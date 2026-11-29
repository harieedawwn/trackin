import type { PipelineHand } from '../src/tracking/pipeline';

/**
 * Synthetic OK-sign hand in screen px: the loop 2,3,4,8,7,6,5 lies on a circle of radius rho * S
 * above the wrist; r = |4-8| / handSize (world). S = wrist -> middle MCP in px.
 */
export function ringHand(id: number, cx: number, cy: number, S: number, rho: number, r: number, t: number, opts: { coasting?: boolean; twist?: boolean } = {}): PipelineHand {
  const sc = new Float32Array(63);
  const put = (i: number, x: number, y: number) => { sc[i * 3] = x; sc[i * 3 + 1] = y; };
  put(0, cx, cy + S / 2); put(9, cx, cy - S / 2);
  for (let i = 1; i < 21; i++) if (i !== 9) put(i, cx + (i % 4) * 2, cy - S * 0.3);
  const ox = cx, oy = cy - S * 0.6, R = rho * S;
  const ang: Record<number, number> = { 2: 240, 3: 180, 4: 110, 8: 70, 7: 20, 6: -30, 5: -80 };
  if (opts.twist) { ang[4] = 20; ang[7] = 110; } // figure-eight: self-intersecting loop
  for (const k of [2, 3, 4, 8, 7, 6, 5]) { const a = ang[k] * Math.PI / 180; put(k, ox + Math.cos(a) * R, oy - Math.sin(a) * R); }
  return {
    id, handedness: 'Right', score: 0.9, screen: sc, world: new Float32Array(63), scalePx: S, coasting: !!opts.coasting, t,
    rawScreen: sc,
    pinch: { handSize: 0.2, gap: r * 0.2, r, openness: 0, angle: 30, dOpen: 0, anchor: [0, 0], seg: [0, 0, 0, 0] },
  } as PipelineHand;
}
