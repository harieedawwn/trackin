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
