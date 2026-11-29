// Pinch measure numbers (docs/spec/gesture.md#measures). State machine thresholds arrive in P4.
export const PINCH = {
  rTouchOn: 0.18,
  rTouchOff: 0.26,
  /** Default "fully open" r; also seeds the calibration so rFull moves continuously (no jump after a warm-up). */
  rFull: 0.85,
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
  /**
   * Release: held fullHoldMs of (A) openness >= fullOpen with thumb/index angle >= fullMinAngle (when known),
   * or (B) thumb ray 2->4 vs index ray 5->8 angle >= openAngle (L-shape) with r >= angleMinR;
   * or openness >= flickOpen with dOpen/dt >= flickRate (1/s).
   * A webcam world r for a fully spread hand is only ~0.7-0.85, so the angle is the reliable cue.
   */
  fullOpen: 0.97, fullHoldMs: 120,
  openAngle: 65, fullMinAngle: 50, angleMinR: 0.45,
  flickOpen: 0.85, flickRate: 4,
  /** Time constant (ms) of the openness derivative used for the flick. */
  dOpenTauMs: 60,
  /** Per-hand rolling max of r, used to seed rFull. */
  calHalfLifeMs: 60000, calFactor: 0.92, rFullMin: 0.6, rFullMax: 1.6,
  /** Hand velocity window for the release velocity (ms). */
  velWindowMs: 80,
};

/** Ring (soap-film wand) gesture (docs/spec/bubble.md#gesture-ring). */
export const RING = {
  /** Thumb tip 4 touches index tip 8: r = |4-8| / handSize (world), with hysteresis. */
  rOn: 0.22, rOff: 0.32,
  /** Hole: area of polygon 2,3,4,8,7,6,5 / scalePx^2, with hysteresis; must not self-intersect. */
  holeOn: 0.06, holeOff: 0.04,
  /** Both true this many frames -> film:form; either false this many frames -> film:pop. */
  formFrames: 2, popFrames: 3,
  /** Blow: ring-centre speed (hand sizes/s) that starts a stroke; the stroke ends below vBlow * endFrac or after strokeMaxMs. */
  vBlow: 2.5, vStep: 1.5, endFrac: 0.6, strokeMaxMs: 260, maxCount: 6,
  /** Film re-forms this long after a blow (re-dip); strokes are at least cooldownMs apart. */
  reformMs: 350, cooldownMs: 250,
  /** Time constant of the ring-centre velocity smoothing (ms). */
  velTauMs: 35,
};
