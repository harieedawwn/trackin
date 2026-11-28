// Tunable tracking numbers.
export const TRACKING = {
  numHands: 2,
  minDetectionConfidence: 0.5,
  minPresenceConfidence: 0.5,
  minTrackingConfidence: 0.5,
  wasmPath: 'mediapipe/wasm',
  modelPath: 'models/hand_landmarker.task',
  maxVideoFrames: 3,
};

/** Smoothing presets. Screen coords are px, world coords are metres, so beta differs. */
export interface SmoothPreset {
  screen: { minCutoff: number; beta: number; dCutoff: number };
  world: { minCutoff: number; beta: number; dCutoff: number };
  /** Multiplier on minCutoff for fingertips (landmarks 4 and 8). */
  tipBoost: number;
}
export const SMOOTH_PRESETS: Record<'smooth' | 'balanced' | 'snappy', SmoothPreset> = {
  smooth: { screen: { minCutoff: 0.7, beta: 0.004, dCutoff: 1 }, world: { minCutoff: 0.7, beta: 2, dCutoff: 1 }, tipBoost: 1.2 },
  balanced: { screen: { minCutoff: 1.2, beta: 0.008, dCutoff: 1 }, world: { minCutoff: 1.2, beta: 4, dCutoff: 1 }, tipBoost: 1.3 },
  snappy: { screen: { minCutoff: 2.4, beta: 0.02, dCutoff: 1.2 }, world: { minCutoff: 2.4, beta: 8, dCutoff: 1.2 }, tipBoost: 1.3 },
};
export const SMOOTH_DEFAULT = 'balanced' as const;

export const IDENTITY = {
  coastMs: 120,
  /** Hand jump (fraction of screen diagonal in one frame) that resets filters. */
  jumpFrac: 0.25,
  /** Max match distance (fraction of screen diagonal) between frames. */
  matchFrac: 0.35,
  /** Coasting velocity decay per second. */
  coastDecay: 8,
};

export const WORKER = {
  /** Fall back to main thread when average result lag exceeds this many camera frames. */
  maxLagFrames: 2,
  lagWindow: 30,
  initTimeoutMs: 20000,
};

export const RECORDER = { seconds: 5 };
