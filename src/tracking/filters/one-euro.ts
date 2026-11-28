// One Euro filter (Casiez et al.). Time comes from frame timestamps (ms), never the wall clock.
export interface OneEuroParams { minCutoff: number; beta: number; dCutoff: number }

const alpha = (cutoff: number, dt: number) => {
  const tau = 1 / (2 * Math.PI * cutoff);
  return 1 / (1 + tau / dt);
};

/** Filters N independent channels (e.g. 63 landmark values) with one shared timeline. */
export function createOneEuro(n: number) {
  const x = new Float32Array(n), dx = new Float32Array(n);
  let lastT = -1, init = false;
  return {
    /** deriv is units/second after the call. */
    filter(input: ArrayLike<number>, tMs: number, p: OneEuroParams | ((i: number) => OneEuroParams), out = new Float32Array(n)): Float32Array {
      if (!init) {
        for (let i = 0; i < n; i++) { x[i] = input[i]; dx[i] = 0; out[i] = input[i]; }
        init = true; lastT = tMs;
        return out;
      }
      const dt = Math.max((tMs - lastT) / 1000, 1e-3);
      lastT = tMs;
      for (let i = 0; i < n; i++) {
        const q = typeof p === 'function' ? p(i) : p;
        const d = (input[i] - x[i]) / dt;
        dx[i] += alpha(q.dCutoff, dt) * (d - dx[i]);
        const cutoff = q.minCutoff + q.beta * Math.abs(dx[i]);
        x[i] += alpha(cutoff, dt) * (input[i] - x[i]);
        out[i] = x[i];
      }
      return out;
    },
    /** Last derivative of channel i, units/second. */
    deriv(i: number) { return dx[i]; },
    reset() { init = false; },
    get ready() { return init; },
  };
}
