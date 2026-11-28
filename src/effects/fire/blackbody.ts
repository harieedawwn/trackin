// Blackbody colour LUT: Planck spectrum integrated against the CIE 1931 observer
// (multi-lobe Gaussian fit, Wyman, Sloan & Shirley 2013), converted to linear sRGB, normalised to max = 1.
const g = (x: number, mu: number, s1: number, s2: number) => {
  const t = (x - mu) / (x < mu ? s1 : s2);
  return Math.exp(-0.5 * t * t);
};
const xBar = (l: number) => 1.056 * g(l, 599.8, 37.9, 31) + 0.362 * g(l, 442, 16, 26.7) - 0.065 * g(l, 501.1, 20.4, 26.2);
const yBar = (l: number) => 0.821 * g(l, 568.8, 46.9, 40.5) + 0.286 * g(l, 530.9, 16.3, 31.1);
const zBar = (l: number) => 1.217 * g(l, 437, 11.8, 36) + 0.681 * g(l, 459, 26, 13.8);

const C2 = 1.4388e7; // hc/k in nm*K
function planck(lnm: number, T: number) { return 1 / (Math.pow(lnm, 5) * (Math.exp(C2 / (lnm * T)) - 1)); }

/** Linear sRGB chromaticity of a blackbody at T kelvin, max channel = 1. */
export function blackbodyRGB(T: number): [number, number, number] {
  let X = 0, Y = 0, Z = 0;
  for (let l = 380; l <= 780; l += 5) {
    const b = planck(l, T);
    X += b * xBar(l); Y += b * yBar(l); Z += b * zBar(l);
  }
  let r = 3.2406 * X - 1.5372 * Y - 0.4986 * Z;
  let gg = -0.9689 * X + 1.8758 * Y + 0.0415 * Z;
  let bb = 0.0557 * X - 0.204 * Y + 1.057 * Z;
  r = Math.max(r, 0); gg = Math.max(gg, 0); bb = Math.max(bb, 0);
  const m = Math.max(r, gg, bb) || 1;
  return [r / m, gg / m, bb / m];
}

/** RGBA float data, n texels from minK to maxK. */
export function blackbodyLUT(n: number, minK: number, maxK: number): Float32Array {
  const out = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const c = blackbodyRGB(minK + (maxK - minK) * i / (n - 1));
    out.set([c[0], c[1], c[2], 1], i * 4);
  }
  return out;
}

export function createLUTTexture(gl: WebGL2RenderingContext, n: number, minK: number, maxK: number): WebGLTexture {
  const t = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, n, 1, 0, gl.RGBA, gl.FLOAT, blackbodyLUT(n, minK, maxK));
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return t;
}
