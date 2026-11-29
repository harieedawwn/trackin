// Thin-film interference LUT for a soap film (n = 1.33) in air (docs/spec/bubble.md#rendering).
// Airy two-interface reflectance (s and p averaged) integrated over the visible spectrum with the
// CIE 1931 colour matching functions (multi-lobe fit, Wyman, Sloan & Shirley 2013) -> linear sRGB.
// Normalised so a spectrally flat reflectance R gives grey (R, R, R).

export const FILM = { n: 1.33, maxNm: 1200, lambda0: 380, lambda1: 780, lambdaStep: 10 };

const g = (x: number, mu: number, s1: number, s2: number) => { const t = (x - mu) / (x < mu ? s1 : s2); return Math.exp(-0.5 * t * t); };
export function cie(l: number): [number, number, number] {
  return [
    1.056 * g(l, 599.8, 37.9, 31.0) + 0.362 * g(l, 442.0, 16.0, 26.7) - 0.065 * g(l, 501.1, 20.4, 26.2),
    0.821 * g(l, 568.8, 46.9, 40.5) + 0.286 * g(l, 530.9, 16.3, 31.1),
    1.217 * g(l, 437.0, 11.8, 36.0) + 0.681 * g(l, 459.0, 26.0, 13.8),
  ];
}
const xyzToRgb = (x: number, y: number, z: number): [number, number, number] => [
  3.2406 * x - 1.5372 * y - 0.4986 * z,
  -0.9689 * x + 1.8758 * y + 0.0415 * z,
  0.0557 * x - 0.2040 * y + 1.0570 * z,
];

/** Spectral reflectance of the film at one wavelength. cosI = cos of the incidence angle in air. */
export function filmReflectance(dNm: number, cosI: number, lambdaNm: number, n = FILM.n): number {
  const ci = Math.min(1, Math.max(1e-4, cosI));
  const si = Math.sqrt(1 - ci * ci), st = si / n, ct = Math.sqrt(1 - st * st);
  const rs = (ci - n * ct) / (ci + n * ct), rp = (n * ci - ct) / (n * ci + ct);
  const cd = Math.cos(4 * Math.PI * n * dNm * ct / lambdaNm);
  // r23 = -r12 for a free-standing film (the "+ pi" phase flip).
  const airy = (r: number) => { const a = r * r, b = -2 * a * cd; return (2 * a + b) / (1 + a * a + b); };
  return 0.5 * (airy(rs) + airy(rp));
}

const SPEC = (() => {
  const ls: number[] = [], cmf: [number, number, number][] = [];
  for (let l = FILM.lambda0; l <= FILM.lambda1; l += FILM.lambdaStep) { ls.push(l); cmf.push(cie(l)); }
  let X = 0, Y = 0, Z = 0;
  for (const c of cmf) { X += c[0]; Y += c[1]; Z += c[2]; }
  const white = xyzToRgb(X, Y, Z);
  return { ls, cmf, white };
})();

/** Linear sRGB reflectance (white-balanced so a flat spectrum is grey). */
export function thinFilmRGB(dNm: number, cosI: number): [number, number, number] {
  let X = 0, Y = 0, Z = 0;
  for (let i = 0; i < SPEC.ls.length; i++) {
    const r = filmReflectance(dNm, cosI, SPEC.ls[i]), c = SPEC.cmf[i];
    X += r * c[0]; Y += r * c[1]; Z += r * c[2];
  }
  const rgb = xyzToRgb(X, Y, Z), w = SPEC.white;
  return [Math.max(0, rgb[0] / w[0]), Math.max(0, rgb[1] / w[1]), Math.max(0, rgb[2] / w[2])];
}

/** LUT: x = thickness 0..maxNm, y = cos(incidence) 0..1, RGBA float (A = luminance). */
export function buildFilmLUT(w = 256, h = 32): Float32Array {
  const out = new Float32Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    const c = (y + 0.5) / h;
    for (let x = 0; x < w; x++) {
      const d = x / (w - 1) * FILM.maxNm;
      const [r, gg, b] = thinFilmRGB(d, c), o = (y * w + x) * 4;
      out[o] = r; out[o + 1] = gg; out[o + 2] = b; out[o + 3] = 0.2126 * r + 0.7152 * gg + 0.0722 * b;
    }
  }
  return out;
}

export function createFilmLUTTexture(gl: WebGL2RenderingContext, w = 256, h = 32): WebGLTexture {
  const t = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.FLOAT, buildFilmLUT(w, h));
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return t;
}
