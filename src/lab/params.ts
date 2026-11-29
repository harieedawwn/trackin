// Fire Lab tunables (pointer model, plate).
export const LAB = {
  handScale: 0.2,        // synthetic hand size, fraction of the short side
  openRange: 0.3,        // vertical drag (fraction of short side) for full openness
  segBase: 0.12, segOpen: 0.55, // half segment length / handScale at o = 0 and o = 1
  segAngle: -0.35,       // rad, thumb lower-left -> index upper-right
  flickUp: 1.1,          // upward speed (short sides / s) at release that counts as a flick
  velWindowMs: 90,
  ringRadius: 0.45,      // bubble lab: film radius / synthetic hand size
  wideSheetPx: 900,      // sheet opens by default at or above this width
  dprMax: 2,
};
