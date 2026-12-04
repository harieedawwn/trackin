// Run-screen numbers.
export const FIRE_RUN = {
  /** Max device pixel ratio for desktop and mobile fire canvases. */
  dprMax: 2,
  mobileDprMax: 1.5,
};

/** Caps mobile DPR to 1.5 (cuts fragment cost ~44% on 3x phones with identical perceived sharpness over 720p video). */
export const maxCanvasDpr = () => (window.Boot?.env.mobile ? FIRE_RUN.mobileDprMax : FIRE_RUN.dprMax);

export const UI = {
  /** Start -> run screen opacity fade (ms). */
  fadeMs: 160,
  /** After an effect switch the old effect keeps drawing this long. */
  switchFadeMs: 200,
};
