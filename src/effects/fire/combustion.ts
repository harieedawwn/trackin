// Fire-specific passes on top of the fluid core: injection, combustion, buoyancy.
// Scalar field RGBA: r = fuel, g = temperature excess over ambient (kK), b = soot, a = premix (blue base).
export const NOISE = `
float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p){
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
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
// Gaussian capsule weight and a flicker factor that varies along the segment and in time.
float weight(int i, out float flick){
  vec2 p = vUv * uAspect; float t;
  float d = capsule(p, uSeg[i].xy * uAspect, uSeg[i].zw * uAspect, t);
  float r = uP0[i].x;
  float n = vnoise(vec2(t * 3.0 + float(i) * 7.1 + p.x * 9.0, uTime * 7.0 - p.y * 11.0));
  flick = mix(1.0, 0.3 + 1.4 * n, uFlicker);
  // Hotter and richer in the middle of the gap so the flame tapers to a tip.
  float mid = 0.45 + 0.55 * sin(3.14159 * t);
  return exp(-d * d / (r * r)) * mid;
}
`;

export const INJECT_SCALARS = H + `
uniform sampler2D uSource;
void main(){
  vec4 s = texture(uSource, vUv);
  for (int i = 0; i < MAXE; i++) {
    if (i >= uCount) break;
    float fl; float g = weight(i, fl);
    s.r += uP0[i].y * g * fl * uDt;
    s.g = max(s.g, uP0[i].z * g * mix(1.0, fl, 0.5));
    s.a += uP0[i].w * g * uDt * 6.0;
  }
  o = s;
}`;

export const INJECT_VELOCITY = H + `
uniform sampler2D uSource;
void main(){
  vec2 v = texture(uSource, vUv).xy;
  for (int i = 0; i < MAXE; i++) {
    if (i >= uCount) break;
    float fl; float g = weight(i, fl);
    vec2 target = uP1[i].xy + vec2((fl - 1.0) * 0.35 * uP1[i].z, uP1[i].z * fl);
    v = mix(v, target, clamp(g * 0.6, 0.0, 1.0));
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
  float ign = smoothstep(uIgnite - 0.2, uIgnite + 0.2, T);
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
  s.a /= 1.0 + 9.0 * uDt;
  o = s;
}`;

export const BUOYANCY = `#version 300 es
precision highp float; precision highp sampler2D;
in vec2 vUv; out vec4 o;
uniform sampler2D uVelocity, uScalars;
uniform float uDt, uBuoy, uSootW, uTurb, uTime;
` + NOISE + `
void main(){
  vec2 v = texture(uVelocity, vUv).xy;
  vec4 s = texture(uScalars, vUv);
  vec2 f = vec2(0.0, uBuoy * s.g - uSootW * s.b);
  vec2 q = vUv * 14.0 + vec2(0.0, -uTime * 2.2);
  vec2 n = vec2(vnoise(q), vnoise(q + 17.3)) - 0.5;
  f += uTurb * min(s.g, 1.5) * n * 2.0;
  o = vec4(v + f * uDt, 0.0, 1.0);
}`;
