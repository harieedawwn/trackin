// Run-screen numbers.
export const FIRE_RUN = {
  /** Max device pixel ratio for the fire canvas. */
  dprMax: 2,
};

export const READOUT = {
  /** Pyrometer scale ticks (the last one marks "fully open"). */
  ticks: 9,
  /** One-pole smoothing of the displayed temperature (s). */
  tau: 0.25,
  wdthLo: 75, wdthHi: 110,
};

export const UI = {
  /** Gesture strip on the run screen fades after the first ignite, and returns after this long without a hand (ms). */
  noHandMs: 6000,
  revealMs: 520,
  reducedMs: 150,
  /** Idle time after a pointer fire dies before the start-screen demo fire relights (ms). */
  demoRelightMs: 1500,
  /** Demo fire position (fractions of the canvas) and breathing. */
  demoWide: [0.74, 0.55] as [number, number],
  demoTall: [0.55, 0.3] as [number, number],
  demoOpen: [0.35, 0.75] as [number, number],
  demoBreathHz: 0.12,
};
