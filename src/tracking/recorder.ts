import { RECORDER } from './params';
import type { PipelineHand } from './pipeline';

const r = (a: ArrayLike<number>, dp: number) => Array.from(a, (v) => +v.toFixed(dp));

/** Records landmarks only (no images): raw + filtered, per frame. */
export function createRecorder() {
  let frames: unknown[] = [];
  let startT = -1, active = false;
  let meta: Record<string, unknown> = {};
  return {
    start(m: Record<string, unknown>) { frames = []; startT = -1; active = true; meta = m; },
    get active() { return active; },
    /** Returns true when the recording is complete. */
    push(t: number, hands: PipelineHand[]): boolean {
      if (!active) return false;
      if (startT < 0) startT = t;
      frames.push({
        t: +(t - startT).toFixed(1),
        hands: hands.map((h) => ({
          id: h.id, handedness: h.handedness, score: +h.score.toFixed(3), coasting: h.coasting,
          raw: r(h.rawScreen, 1), screen: r(h.screen, 1), world: r(h.world, 4),
          scalePx: +h.scalePx.toFixed(1), r: +h.pinch.r.toFixed(3), openness: +h.pinch.openness.toFixed(3),
        })),
      });
      if (t - startT >= RECORDER.seconds * 1000) { active = false; return true; }
      return false;
    },
    progress(t: number) { return startT < 0 ? 0 : Math.min(1, (t - startT) / (RECORDER.seconds * 1000)); },
    toJSON() { return JSON.stringify({ version: 1, seconds: RECORDER.seconds, ...meta, frames }); },
    get size() { return frames.length; },
  };
}
