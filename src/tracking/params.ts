import type { OneEuroParams } from './filters/one-euro';
// Tunable tracking numbers.
export const TRACKING = {
  numHands: 2,
  // T1: lower than MediaPipe defaults so blurred fast hands keep tracking; ghosts are removed by dedupe.ts.
  minDetectionConfidence: 0.4,
  minPresenceConfidence: 0.4,
  minTrackingConfidence: 0.3,
  wasmPath: 'mediapipe/wasm',
  modelPath: 'models/hand_landmarker.task',
  maxVideoFrames: 3,
};

/**
 * Smoothing presets. All speeds are in hand sizes per second (hand size = wrist -> middle MCP), so the
 * same numbers work on any screen resolution and for the metric world coordinates.
 * cutoff = minCutoff + beta * max(0, speed - speedFloor); output leads by derivative x filter delay (gated by speed).
 */
export interface SmoothPreset {
  screen: OneEuroParams;
  world: OneEuroParams;
  /** Multiplier on minCutoff for fingertips (landmarks 4 and 8). */
  tipBoost: number;
}
const P = (minCutoff: number, beta: number, dCutoff: number, speedFloor: number, compLow: number, compHigh: number, comp = 1): OneEuroParams =>
  ({ minCutoff, beta, dCutoff, speedFloor, compLow, compHigh, comp, ...SLOW });
/** T5: slow-motion lead gate, 0.3 -> 1.0 hand sizes/s on a 0.5 Hz smoothed derivative. */
const SLOW = { slowLow: 0.3, slowHigh: 1.0, slowCutoff: 0.5 };
export const SMOOTH_PRESETS: Record<'smooth' | 'balanced' | 'snappy', SmoothPreset> = {
  smooth: { screen: P(0.8, 4, 8, 0.8, 1.0, 2.5), world: P(0.8, 4, 8, 0.8, 1.0, 2.5), tipBoost: 1.2 },
  balanced: { screen: P(1.1, 6, 10, 0.8, 0.9, 2.2), world: P(1.1, 6, 10, 0.8, 0.9, 2.2), tipBoost: 1.3 },
  snappy: { screen: P(1.3, 10, 12, 1.0, 0.8, 2.0), world: P(1.3, 10, 12, 1.0, 0.8, 2.0), tipBoost: 1.3 },
};
export const SMOOTH_DEFAULT = 'balanced' as const;

export const IDENTITY = {
  coastMs: 120,
  /** T3: a hand moving faster than coastFastSpeed (hand sizes/s) is kept alive this long when detection drops (motion blur). */
  coastFastMs: 200, coastFastSpeed: 3,
  /** T2: speed (hand sizes/s) above which a lost hand triggers a fresh IMAGE-mode palm detection. */
  reacquireSpeed: 6,
  /** Hand jump (fraction of screen diagonal in one frame) that resets filters. */
  jumpFrac: 0.25,
  /** Max match distance (fraction of screen diagonal) between frames. */
  matchFrac: 0.35,
  /** Coasting velocity decay per second: travel while coasting = v * (1 - exp(-decay*dt)) / decay. */
  coastDecay: 4,
};

/** Duplicate detection of one hand (docs/PHASES P8 B2). */
export const DEDUPE = { iou: 0.5, anchorSizes: 0.35 };

export const WORKER = {
  /** Frames sent to the worker before a result returns. Each in-flight job owns exactly one VideoFrame. */
  maxInflight: 2,
  /** Fall back to main thread when average result lag exceeds this many camera frames (2 in flight = ~2 behind by design). */
  maxLagFrames: 4,
  lagWindow: 30,
  initTimeoutMs: 20000,
};

export const RECORDER = { seconds: 5 };
