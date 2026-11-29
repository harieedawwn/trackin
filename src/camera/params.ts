export const CAMERA = {
  idealWidth: 1280,
  idealHeight: 720,
  idealFps: 60,
  sharpFps: 30,
};

/** T4: short-shutter mode. */
export const BLUR = {
  targetShutterS: 1 / 250,
  /** Fraction of the iso / brightness range requested to compensate. */
  isoFrac: 0.5, brightnessFrac: 0.65,
  /** Revert to auto exposure below this mean luma (0..1); retry after retryMs once luma (measured in auto) exceeds lumaRetry. */
  lumaMin: 0.1, lumaRetry: 0.3, retryMs: 15000,
  /** Probe period in camera frames. */
  probeEveryFrames: 30,
};
