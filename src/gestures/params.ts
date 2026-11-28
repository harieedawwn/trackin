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
