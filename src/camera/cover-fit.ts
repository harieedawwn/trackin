// One transform shared by the video shader and the landmark mapping, so they never disagree.
export interface CoverFit {
  /** Displayed video size in px (>= screen on both axes). */
  dw: number; dh: number;
  /** Top-left of the displayed video in screen px (<= 0). */
  ox: number; oy: number;
  mirror: boolean;
  /** Shader: videoUV = uvScale * screenUV + uvOffset (screenUV y-down, before mirror). */
  uvScale: [number, number];
  uvOffset: [number, number];
}

export function coverFit(vw: number, vh: number, sw: number, sh: number, mirror: boolean): CoverFit {
  const s = Math.max(sw / vw, sh / vh);
  const dw = vw * s, dh = vh * s;
  const ox = (sw - dw) / 2, oy = (sh - dh) / 2;
  return {
    dw, dh, ox, oy, mirror,
    uvScale: [sw / dw, sh / dh],
    uvOffset: [-ox / dw, -oy / dh],
  };
}

/** Normalized image coords (0..1, y-down) -> screen px. */
export function mapPoint(f: CoverFit, nx: number, ny: number): [number, number] {
  const x = f.mirror ? 1 - nx : nx;
  return [f.ox + x * f.dw, f.oy + ny * f.dh];
}

/** Inverse of mapPoint: screen px -> normalized image coords. */
export function unmapPoint(f: CoverFit, px: number, py: number): [number, number] {
  const x = (px - f.ox) / f.dw;
  return [f.mirror ? 1 - x : x, (py - f.oy) / f.dh];
}

/** CPU twin of the video fragment shader (gl/video-pass.ts): screen px (y-down, CSS or canvas px of a w x h screen) -> video uv. */
export function shaderUV(f: CoverFit, sx: number, sy: number, w: number, h: number): [number, number] {
  const u = f.uvScale[0] * (sx / w) + f.uvOffset[0];
  const v = f.uvScale[1] * (sy / h) + f.uvOffset[1];
  return [f.mirror ? 1 - u : u, v];
}

/** Pixel size of a decoded frame: VideoFrame.displayWidth/Height (worker mode) or the element's videoWidth/Height. */
export function frameSize(src: { displayWidth?: number; displayHeight?: number; videoWidth?: number; videoHeight?: number }): [number, number] {
  return [src.displayWidth ?? src.videoWidth ?? 0, src.displayHeight ?? src.videoHeight ?? 0];
}
