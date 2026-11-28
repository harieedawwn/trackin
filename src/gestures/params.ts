// Pinch measure numbers (docs/spec/gesture.md#measures). State machine thresholds arrive in P4.
export const PINCH = {
  rTouchOn: 0.18,
  rTouchOff: 0.26,
  /** Default "fully open" r before calibration exists. */
  rFull: 1.25,
  /** One Euro for openness derivative. */
  openCutoff: 3, openBeta: 0, openDCutoff: 2,
  /** Below this handSize (m) world data is treated as noisy and the MCP fallback is used. */
  minHandSize: 0.04,
};

/** State machine + calibration (docs/spec/gesture.md#state-machine). */
export const PINCH_SM = {
  /** Frames r must stay below rTouchOn to ignite. */
  confirmFrames: 2,
  /** Flame birth time before BURNING accepts a release (ms). */
  igniteMs: 200,
  /** Release: openness >= fullOpen held fullHoldMs, or openness >= flickOpen with dOpen/dt >= flickRate (1/s). */
  fullOpen: 0.97, fullHoldMs: 120,
  flickOpen: 0.85, flickRate: 4,
  /** Time constant (ms) of the openness derivative used for the flick. */
  dOpenTauMs: 60,
  /** Per-hand rolling max of r, used to seed rFull. */
  calHalfLifeMs: 10000, calMinMs: 2000, calFactor: 0.92, rFullMin: 0.95, rFullMax: 1.6,
  /** Hand velocity window for the release velocity (ms). */
  velWindowMs: 80,
};
