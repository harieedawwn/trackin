import type { OneEuroParams } from './filters/one-euro';
// Tunable tracking numbers.
export const TRACKING = {
  numHands: 2,
  // Lower than MediaPipe defaults so fast or dim-light hands stay locked; ghosts are removed by dedupe.ts.
  minDetectionConfidence: 0.38,
  minPresenceConfidence: 0.38,
  minTrackingConfidence: 0.28,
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
/** T5: slow-motion lead gate, 0.30 -> 1.0 hand sizes/s on a 0.5 Hz smoothed derivative. */
const SLOW = { slowLow: 0.30, slowHigh: 1.0, slowCutoff: 0.5 };
export const SMOOTH_PRESETS: Record<'smooth' | 'balanced' | 'snappy', SmoothPreset> = {
  smooth:   { screen: P(0.9, 5, 9, 0.8, 0.95, 2.3), world: P(0.9, 5, 9, 0.8, 0.95, 2.3), tipBoost: 1.3 },
  balanced: { screen: P(1.05, 8.5, 12, 0.85, 0.85, 2.1), world: P(1.05, 8.5, 12, 0.85, 0.85, 2.1), tipBoost: 1.55 },
  snappy:   { screen: P(1.05, 11, 13, 1.25, 0.95, 2.0), world: P(1.05, 11, 13, 1.25, 0.95, 2.0), tipBoost: 1.65 },
};
export const SMOOTH_DEFAULT = 'balanced' as const;

export const IDENTITY = {
  coastMs: 130,
  /** T3: a hand moving faster than coastFastSpeed (hand sizes/s) is kept alive this long when detection drops (motion blur). */
  coastFastMs: 220, coastFastSpeed: 2.8,
  /** T2: speed (hand sizes/s) above which a lost hand triggers a fresh IMAGE-mode palm detection. */
  reacquireSpeed: 5.5,
  /** Hand jump (fraction of screen diagonal in one frame) that resets filters. */
  jumpFrac: 0.25,
  /** Max match distance (fraction of screen diagonal) between frames. */
  matchFrac: 0.38,
  /** Coasting velocity decay per second: travel while coasting = v * (1 - exp(-decay*dt)) / decay. */
  coastDecay: 4,
};

/** Duplicate detection of one hand (docs/PHASES P8 B2). */
export const DEDUPE = { iou: 0.5, anchorSizes: 0.35 };

export const WORKER = {
  /** Single frame in flight: zero queue buildup, lowest possible worker latency while keeping main thread silky smooth. */
  maxInflight: 1,
  /** Fall back to main thread when average result lag exceeds this many camera frames. */
  maxLagFrames: 3,
  lagWindow: 30,
  initTimeoutMs: 20000,
};

export const RECORDER = { seconds: 5 };
