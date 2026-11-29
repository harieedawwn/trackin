// Scale-aware One Euro filter with lag compensation. Time comes from frame timestamps (ms), never the wall clock.
//
// Speed is measured in "scale units per second" (scale = hand size in the same unit as the signal), so one
// parameter set behaves identically on a 390 px phone and a 1920 px desktop.
export interface OneEuroParams {
  /** Hz, cutoff of a still hand. */
  minCutoff: number;
  /** Hz added per (hand size / s) of speed above `speedFloor`. */
  beta: number;
  /** Hz, cutoff of the derivative estimate (high = motion onset seen within ~1 frame). */
  dCutoff: number;
  /** Speed (sizes/s) treated as noise: ignored when raising the cutoff. */
  speedFloor?: number;
  /** Lag compensation gate (sizes/s): 0 below `compLow`, full above `compHigh`. comp = 0 turns it off. */
  compLow?: number; compHigh?: number; comp?: number;
  /**
   * Slow-motion compensation (T5): a second, heavily smoothed derivative (`slowCutoff` Hz) gates the same lead from
   * `slowLow` to `slowHigh` sizes/s. Frame noise averages out of it, a steady slow move does not, so slow trailing
   * is compensated without amplifying still-hand jitter. Off when slowHigh is unset.
   */
  slowLow?: number; slowHigh?: number; slowCutoff?: number;
}

const alpha = (cutoff: number, dt: number) => {
  const tau = 1 / (2 * Math.PI * cutoff);
  return 1 / (1 + tau / dt);
};
const smooth = (e0: number, e1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - e0) / Math.max(1e-6, e1 - e0)));
  return t * t * (3 - 2 * t);
};

/** Filters N independent channels (e.g. 63 landmark values) with one shared timeline. */
export function createOneEuro(n: number) {
  const x = new Float32Array(n), dx = new Float32Array(n), ds = new Float32Array(n), prev = new Float32Array(n);
  let lastT = -1, init = false;
  return {
    /**
     * `scale`: size of one unit of motion (e.g. hand size in px); speed = |d signal / dt| / scale.
     * Output = low-passed value + gated derivative x delay (never past the raw sample, so no overshoot).
     */
    filter(input: ArrayLike<number>, tMs: number, p: OneEuroParams | ((i: number) => OneEuroParams), scale = 1, out = new Float32Array(n)): Float32Array {
      if (!init) {
        for (let i = 0; i < n; i++) { x[i] = prev[i] = input[i]; dx[i] = 0; ds[i] = 0; out[i] = input[i]; }
        init = true; lastT = tMs;
        return out;
      }
      const dt = Math.max((tMs - lastT) / 1000, 1e-3);
      lastT = tMs;
      const sc = Math.max(scale, 1e-9);
      for (let i = 0; i < n; i++) {
        const q = typeof p === 'function' ? p(i) : p;
        const d = (input[i] - prev[i]) / dt / sc; // sizes/s
        prev[i] = input[i];
        dx[i] += alpha(q.dCutoff, dt) * (d - dx[i]);
        if (q.slowHigh) ds[i] += alpha(q.slowCutoff ?? 2, dt) * (d - ds[i]);
        const speed = Math.max(0, Math.abs(dx[i]) - (q.speedFloor ?? 0));
        const cutoff = q.minCutoff + q.beta * speed;
        x[i] += alpha(cutoff, dt) * (input[i] - x[i]);
        let o = x[i];
        if (q.comp) {
          // Fast gate leads with the fast derivative; below it the slow gate leads with the smooth one (no noise toggling).
          const gS = q.slowHigh ? smooth(q.slowLow ?? 0.4, q.slowHigh, Math.abs(ds[i])) : 0;
          const gF = smooth(q.compLow ?? 0.8, q.compHigh ?? 2, Math.abs(dx[i]));
          const v = (gF * dx[i] + (1 - gF) * gS * ds[i]) * q.comp;
          const lead = v * sc / (2 * Math.PI * cutoff); // derivative x filter delay
          const gap = input[i] - x[i];
          // clamp: only toward the raw sample and never beyond it
          o += lead * gap > 0 ? (Math.abs(lead) < Math.abs(gap) ? lead : gap) : 0;
        }
        out[i] = o;
      }
      return out;
    },
    /** Last derivative of channel i, in signal units per second (needs the same `scale` as the last filter call). */
    deriv(i: number, scale = 1) { return dx[i] * scale; },
    reset() { init = false; },
    get ready() { return init; },
  };
}
