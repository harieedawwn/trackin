// Fire-specific passes on top of the fluid core: injection, combustion, buoyancy.
// Scalar field RGBA: r = fuel, g = temperature excess over ambient (kK), b = soot, a = premix (blue base).
export const NOISE = `
float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p){
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm2(vec2 p){
  return 0.65 * vnoise(p) + 0.35 * vnoise(p * 2.13 + vec2(13.7, 7.1));
}`;

const H = `#version 300 es
precision highp float; precision highp sampler2D;
in vec2 vUv; out vec4 o;
#define MAXE 4
uniform int uCount;
uniform vec4 uSeg[MAXE];  // a.xy, b.xy (uv)
uniform vec4 uP0[MAXE];   // radius S, fuel, temp excess, blue
uniform vec4 uP1[MAXE];   // vel.xy S/s, lift S/s, life
uniform vec2 uAspect;     // uv -> S
uniform float uTime, uDt, uFlicker;
` + NOISE + `
float capsule(vec2 p, vec2 a, vec2 b, out float t){
  vec2 pa = p - a, ba = b - a;
  t = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-8), 0.0, 1.0);
  return length(pa - ba * t);
}
// Gaussian capsule weight with multi-octave upward-advected organic flicker (aspect-corrected).
float weight(int i, out float flick, out float baseMask){
  vec2 p = vUv * uAspect; float t;
  vec2 a = uSeg[i].xy * uAspect, b = uSeg[i].zw * uAspect;
  float d = capsule(p, a, b, t);
  float r = uP0[i].x;
  vec2 np = vec2(t * 3.2 + float(i) * 7.1 + p.x * 11.0, uTime * 8.2 - p.y * 13.5);
  float n = fbm2(np);
  flick = mix(1.0, 0.25 + 1.55 * n, uFlicker);
  // Hotter and richer in the middle of the gap so the flame tapers into natural tongues.
  float mid = 0.42 + 0.58 * sin(3.14159 * t);
  vec2 closest = mix(a, b, t);
  // Premixed blue zone hugs tightly underneath the inner fuel core (realistic hydrocarbon flame cradle).
  baseMask = exp(-d * d / max(r * r * 0.42, 1e-6)) * smoothstep(r * 0.42, -r * 0.22, p.y - closest.y);
  return exp(-d * d / (r * r)) * mid;
}
`;

export const INJECT_SCALARS = H + `
uniform sampler2D uSource;
void main(){
  vec4 s = texture(uSource, vUv);
  for (int i = 0; i < MAXE; i++) {
    if (i >= uCount) break;
    float fl, bm; float g = weight(i, fl, bm);
    s.r += uP0[i].y * g * fl * uDt;
    s.g = max(s.g, uP0[i].z * g * mix(1.0, fl, 0.48));
    s.a += uP0[i].w * bm * uDt * 8.5;
  }
  o = s;
}`;

export const INJECT_VELOCITY = H + `
uniform sampler2D uSource;
void main(){
  vec2 v = texture(uSource, vUv).xy;
  for (int i = 0; i < MAXE; i++) {
    if (i >= uCount) break;
    float fl, bm; float g = weight(i, fl, bm);
    vec2 target = uP1[i].xy + vec2((fl - 1.0) * 0.42 * uP1[i].z, uP1[i].z * fl);
    v = mix(v, target, clamp(g * 0.65, 0.0, 1.0));
  }
  o = vec4(v, 0.0, 1.0);
}`;

export const COMBUST = `#version 300 es
precision highp float; precision highp sampler2D;
in vec2 vUv; out vec4 o;
uniform sampler2D uSource;
uniform float uDt, uAmb, uIgnite, uBurn, uHeat, uSoot, uCool, uRad, uFuelDiss, uSootDiss;
void main(){
  vec4 s = texture(uSource, vUv);
  float T = s.g + uAmb;
  float ign = smoothstep(uIgnite - 0.18, uIgnite + 0.18, T);
  float burn = s.r * (1.0 - exp(-uBurn * uDt)) * ign;
  s.r -= burn;
  s.g += burn * uHeat;
  s.b += burn * uSoot;
  T = s.g + uAmb;
  float a4 = uAmb * uAmb * uAmb * uAmb;
  s.g -= uDt * (uCool * s.g + uRad * (T * T * T * T - a4));
  s.g = max(s.g, 0.0);
  s.r /= 1.0 + uFuelDiss * uDt;
  s.b /= 1.0 + uSootDiss * uDt;
  s.a /= 1.0 + 10.5 * uDt;
  o = s;
}`;

export const BUOYANCY = `#version 300 es
precision highp float; precision highp sampler2D;
in vec2 vUv; out vec4 o;
uniform sampler2D uVelocity, uScalars;
uniform vec2 uAspect;
uniform float uDt, uBuoy, uSootW, uTurb, uTime;
` + NOISE + `
void main(){
  vec2 v = texture(uVelocity, vUv).xy;
  vec4 s = texture(uScalars, vUv);
  vec2 f = vec2(0.0, uBuoy * s.g - uSootW * s.b);
  // Aspect-corrected 2-octave convective turbulence so portrait mobile & landscape desktop dance identically.
  vec2 p = vUv * uAspect * 12.5 + vec2(0.0, -uTime * 2.6);
  vec2 n = vec2(fbm2(p), fbm2(p + vec2(17.3, 9.4))) - 0.5;
  float activeHeat = smoothstep(0.08, 0.9, s.g) * min(s.g, 1.6);
  f += uTurb * activeHeat * n * 2.2;
  o = vec4(v + f * uDt, 0.0, 1.0);
}`;
