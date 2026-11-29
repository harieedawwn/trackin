// Fire render: scalars -> HDR emission (+soot opacity), then the final composite over the scene
// (heat haze, scene light, soot, fire, bloom, ACES, dither). docs/spec/fire.md steps 4, 5, 7, 8, 9.
import { Pass } from '../../gl/pass';
import { FULLSCREEN_VS } from '../../gl/program';

const EMIT = `#version 300 es
precision highp float; precision highp sampler2D;
in vec2 vUv; out vec4 o;
uniform sampler2D uScalars, uLut;
uniform float uAmb, uTempScale, uExposure, uSootDark, uMinK, uMaxK, uRefK;
void main(){
  vec4 s = texture(uScalars, vUv);
  float K = (s.g + uAmb) * 1000.0 * uTempScale;
  vec3 c = texture(uLut, vec2((K - uMinK) / (uMaxK - uMinK), 0.5)).rgb;
  float I = pow(K / uRefK, 4.0) * smoothstep(750.0, 1050.0, K);
  vec3 em = c * I * uExposure;
  // Premixed blue base: faint, only where fresh fuel meets heat at the injection line.
  float pm = min(s.a, 1.0) * smoothstep(0.15, 0.6, s.g) * (1.0 - smoothstep(1300.0, 1900.0, K));
  em += vec3(0.12, 0.3, 1.0) * pm * 0.1 * uExposure;
  float soot = (1.0 - exp(-s.b * uSootDark)) * (1.0 - smoothstep(1100.0, 1500.0, K));
  o = vec4(em, soot);
}`;

const COMPOSITE = `#version 300 es
precision highp float; precision highp sampler2D;
in vec2 vUv; out vec4 o;
#define MAXE 4
uniform sampler2D uScene, uScalars, uEmit, uBloom, uWide;
uniform vec2 uScale, uOffset; uniform float uMirror;
uniform vec2 uRes, uScalarTexel, uAspect;
uniform float uHaze, uHazePx, uBloomK, uBloomThresh, uLight, uTime, uDither, uFire;
uniform int uLights; uniform vec4 uLight4[MAXE]; // pos.xy uv, radius S, strength
vec2 sceneUv(vec2 uv){
  vec2 s = vec2(uv.x, 1.0 - uv.y);
  vec2 v = uScale * s + uOffset;
  if (uMirror > 0.5) v.x = 1.0 - v.x;
  return v;
}
float h12(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec3 aces(vec3 x){ return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
void main(){
  vec2 uv = vUv;
  vec3 base;
  if (uFire > 0.5) {
    // Heat haze: refract along the temperature gradient plus a little animated wobble.
    vec2 e = uScalarTexel * 1.5;
    float tx = texture(uScalars, uv + vec2(e.x, 0.0)).g - texture(uScalars, uv - vec2(e.x, 0.0)).g;
    float ty = texture(uScalars, uv + vec2(0.0, e.y)).g - texture(uScalars, uv - vec2(0.0, e.y)).g;
    float heat = texture(uScalars, uv + vec2(0.0, -e.y * 4.0)).g;
    vec2 wob = vec2(sin(uv.y * 90.0 + uTime * 11.0), cos(uv.x * 70.0 - uTime * 9.0)) * min(heat, 1.0) * 0.35;
    vec2 off = clamp(vec2(tx, ty) * 3.0 + wob, -1.0, 1.0) * uHazePx * uHaze / uRes;
    base = texture(uScene, sceneUv(uv + off)).rgb;
    // Scene light: hue/flicker sampled from the widest bloom level at each flame. Compact falloff (exactly 0 at the
    // radius), so only the surroundings of the flame are lit; the added luminance is capped at uLight (~ +35%).
    vec3 L = vec3(0.0);
    for (int i = 0; i < MAXE; i++) {
      if (i >= uLights) break;
      vec3 c = texture(uWide, uLight4[i].xy).rgb;
      float m = max(max(c.r, c.g), max(c.b, 1e-4));
      vec2 d = (uv - uLight4[i].xy) * uAspect;
      float f = 1.0 - smoothstep(0.0, 1.0, length(d) / uLight4[i].z);
      L += (c / m) * min(1.0, m * 4.0) * (f * f) * uLight4[i].w;
    }
    L = min(L, vec3(1.0)) * uLight;
    vec3 lit = base * (1.0 + L);
    base = lit / (1.0 + max(lit - 1.0, 0.0)); // soft shoulder, never clips hard
    vec4 em = texture(uEmit, uv);
    base *= 1.0 - em.a;
    // Bloom only above a threshold: the faint wide halo never lifts the picture around the flame.
    vec3 fire = em.rgb + max(texture(uBloom, uv).rgb - uBloomThresh, 0.0) * uBloomK;
    vec3 m = pow(aces(fire), vec3(1.0 / 2.2));
    base = 1.0 - (1.0 - base) * (1.0 - m);
  } else {
    base = texture(uScene, sceneUv(uv)).rgb;
  }
  base += (h12(gl_FragCoord.xy + fract(uTime) * 61.0) - 0.5) * uDither / 255.0;
  o = vec4(base, 1.0);
}`;

export function createFireRender(gl: WebGL2RenderingContext) {
  return {
    emit: new Pass(gl, EMIT),
    composite: new Pass(gl, COMPOSITE, FULLSCREEN_VS),
    dispose() { this.emit.dispose(); this.composite.dispose(); },
  };
}
