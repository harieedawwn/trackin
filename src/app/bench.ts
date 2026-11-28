// Auto inference-mode choice: pure decision + numbers (the driver measures, this decides).
export const BENCH = {
  /** Each backend runs at least this long and for at least this many results (first one is warm-up, ignored). */
  phaseMs: 1500, minResults: 4, maxPhaseMs: 8000,
  /** Tracking fps must reach this fraction of the camera fps for a backend to qualify. */
  minFpsRatio: 0.9,
};

export interface PhaseStat {
  /** p50 of (result ready - camera capture), ms. */
  ageP50: number;
  /** Results per second. */
  fps: number;
}
export type BenchMode = 'main' | 'worker';

/** Lowest display age among backends that keep up with the camera; ties and total failure fall back to main. */
export function chooseMode(main: PhaseStat, worker: PhaseStat | null, camFps: number): BenchMode {
  if (!worker) return 'main';
  const ok = (p: PhaseStat) => p.fps >= BENCH.minFpsRatio * camFps;
  const mOk = ok(main), wOk = ok(worker);
  if (mOk && wOk) return worker.ageP50 < main.ageP50 ? 'worker' : 'main';
  if (wOk) return 'worker';
  if (mOk) return 'main';
  return worker.fps > main.fps * 1.05 ? 'worker' : 'main';
}
