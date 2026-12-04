// Stable-fluids core adapted from PavelDoGreat/WebGL-Fluid-Simulation (MIT, see assets/CREDITS.md):
// ported to GLSL ES 3.0, velocity in screen-short-side units per second, open borders,
// and a MacCormack advection path for scalars.
const H = `#version 300 es
precision highp float; precision highp sampler2D;
in vec2 vUv; in vec2 vL; in vec2 vR; in vec2 vT; in vec2 vB;
out vec4 o;
`;

/** Semi-Lagrangian advection. uVelToUv converts S/s to uv/s. */
export const ADVECT = H + `
uniform sampler2D uVelocity, uSource;
uniform vec2 uVelToUv; uniform float uDt, uDiss;
void main(){
  vec2 c = vUv - uDt * texture(uVelocity, vUv).xy * uVelToUv;
  o = texture(uSource, c) / (1.0 + uDiss * abs(uDt));
}`;

/** MacCormack correction: hat + 0.5*(src - back), clamped to the source texels around the backtrace. */
export const MACCORMACK = H + `
uniform sampler2D uVelocity, uSource, uHat, uBack;
uniform vec2 uVelToUv; uniform vec2 uSrcTexel; uniform float uDt, uDiss;
void main(){
  vec2 c = vUv - uDt * texture(uVelocity, vUv).xy * uVelToUv;
  vec2 st = c / uSrcTexel - 0.5;
  vec2 i0 = (floor(st) + 0.5) * uSrcTexel;
  vec4 a = texture(uSource, i0), b = texture(uSource, i0 + vec2(uSrcTexel.x, 0.0));
  vec4 d = texture(uSource, i0 + vec2(0.0, uSrcTexel.y)), e = texture(uSource, i0 + uSrcTexel);
  vec4 lo = min(min(a, b), min(d, e)), hi = max(max(a, b), max(d, e));
  vec4 hat = texture(uHat, vUv);
  vec4 r = hat + 0.5 * (texture(uSource, vUv) - texture(uBack, vUv));
  r = clamp(r, lo, hi);
  o = max(r, 0.0) / (1.0 + uDiss * uDt);
}`;

export const DIVERGENCE = H + `
uniform sampler2D uVelocity;
void main(){
  float L = texture(uVelocity, vL).x, R = texture(uVelocity, vR).x;
  float T = texture(uVelocity, vT).y, B = texture(uVelocity, vB).y;
  vec2 C = texture(uVelocity, vUv).xy;
  if (vL.x < 0.0) L = C.x; if (vR.x > 1.0) R = C.x;   // open borders
  if (vT.y > 1.0) T = C.y; if (vB.y < 0.0) B = -C.y;  // solid floor
  o = vec4(0.5 * (R - L + T - B), 0.0, 0.0, 1.0);
}`;

export const CURL = H + `
uniform sampler2D uVelocity;
void main(){
  float L = texture(uVelocity, vL).y, R = texture(uVelocity, vR).y;
  float T = texture(uVelocity, vT).x, B = texture(uVelocity, vB).x;
  o = vec4(0.5 * (R - L - T + B), 0.0, 0.0, 1.0);
}`;

/** Vorticity confinement, masked by heat and normalized by sim grid scale for identical curls across all tiers/devices. */
export const VORTICITY = H + `
uniform sampler2D uVelocity, uCurl, uScalars;
uniform float uCurlK, uDt, uAmb, uSimScale;
void main(){
  float L = texture(uCurl, vL).x, R = texture(uCurl, vR).x;
  float T = texture(uCurl, vT).x, B = texture(uCurl, vB).x, C = texture(uCurl, vUv).x;
  vec2 f = 0.5 * vec2(abs(T) - abs(B), abs(R) - abs(L));
  f /= length(f) + 1e-4;
  float heat = clamp((texture(uScalars, vUv).g - uAmb) * 1.6, 0.12, 1.0);
  f *= uCurlK * uSimScale * C * heat; f.y = -f.y;
  vec2 v = texture(uVelocity, vUv).xy + f * uDt;
  o = vec4(clamp(v, -22.0, 22.0), 0.0, 1.0);
}`;

export const PRESSURE = H + `
uniform sampler2D uPressure, uDivergence;
void main(){
  float L = texture(uPressure, vL).x, R = texture(uPressure, vR).x;
  float T = texture(uPressure, vT).x, B = texture(uPressure, vB).x;
  float d = texture(uDivergence, vUv).x;
  o = vec4((L + R + B + T - d) * 0.25, 0.0, 0.0, 1.0);
}`;

export const GRADIENT = H + `
uniform sampler2D uPressure, uVelocity;
void main(){
  float L = texture(uPressure, vL).x, R = texture(uPressure, vR).x;
  float T = texture(uPressure, vT).x, B = texture(uPressure, vB).x;
  vec2 v = texture(uVelocity, vUv).xy - vec2(R - L, T - B);
  o = vec4(v, 0.0, 1.0);
}`;

export const SCALE = H + `
uniform sampler2D uSource; uniform float uK;
void main(){ o = uK * texture(uSource, vUv); }`;
