// Fire render: scalars -> HDR emission (+micro-filament detail, incandescent core, cobalt premixed base, backlit soot),
// then final filmic composite over the scene (aspect-corrected heat haze, warm interactive firelight, bloom, ACES, dither).
import { Pass } from '../../gl/pass';
import { FULLSCREEN_VS } from '../../gl/program';
import { NOISE } from './combustion';

const EMIT = `#version 300 es
precision highp float; precision highp sampler2D;
in vec2 vUv; in vec2 vL; in vec2 vR; in vec2 vT; in vec2 vB;
out vec4 o;
uniform sampler2D uScalars, uLut;
uniform vec2 uAspect;
uniform float uTime, uAmb, uTempScale, uExposure, uSootDark, uMinK, uMaxK, uRefK;
` + NOISE + `
void main(){
  vec4 s = texture(uScalars, vUv);
  // Temperature gradient along flame shear edges drives razor-sharp flickering micro-filaments on ALL tiers.
  float tL = texture(uScalars, vL).g, tR = texture(uScalars, vR).g;
  float tT = texture(uScalars, vT).g, tB = texture(uScalars, vB).g;
  float grad = length(vec2(tR - tL, tT - tB));
  vec2 p = vUv * uAspect;
  float wisp = fbm2(vec2(p.x * 26.0 + sin(p.y * 13.0 - uTime * 5.2) * 0.48, p.y * 16.0 - uTime * 9.5));
  float fine = vnoise(vec2(p.x * 52.0, p.y * 36.0 - uTime * 14.5));
  float detail = (wisp * 0.70 + fine * 0.30 - 0.47) * (0.30 + 1.55 * min(grad * 2.4, 1.0));
  float tempEx = max(0.0, s.g + detail * smoothstep(0.16, 0.92, s.g) * 0.40);

  float K = (tempEx + uAmb) * 1000.0 * uTempScale;
  vec3 c = texture(uLut, vec2(clamp((K - uMinK) / (uMaxK - uMinK), 0.0, 1.0), 0.5)).rgb;
  // Physical Stefan-Boltzmann radiance with crisp core intensity and natural ruby-crimson tip falloff.
  float body = smoothstep(720.0, 1080.0, K);
  float I = pow(max(K, 400.0) / uRefK, 4.0) * body;
  // Extra searing incandescent core brilliance above ~2100 K (gives authentic flame heart).
  float coreBoost = smoothstep(1950.0, 2700.0, K) * 0.75;
  vec3 em = c * I * (1.0 + coreBoost) * uExposure;

  // Crisp translucent cobalt-cyan premixed reaction cradle hugging the flame root.
  float pm = min(s.a, 1.15) * smoothstep(0.18, 0.65, s.g) * (1.0 - smoothstep(1320.0, 1950.0, K));
  vec3 blueCol = mix(vec3(0.04, 0.32, 1.0), vec3(0.20, 0.56, 1.0), smoothstep(0.25, 0.9, wisp));
  em += blueCol * pm * 0.22 * uExposure;

  // Cooled soot absorbs scene light softly AND catches faint warm under-scattering from the flame below.
  float coolMask = 1.0 - smoothstep(1050.0, 1520.0, K);
  float smokeNoise = 0.7 + 0.55 * wisp;
  float soot = (1.0 - exp(-s.b * uSootDark * smokeNoise)) * coolMask;
  float underHeat = texture(uScalars, vUv - vec2(0.0, 0.035 / max(uAspect.y, 0.5))).g;
  em += vec3(0.55, 0.16, 0.03) * soot * smoothstep(0.2, 1.2, underHeat) * 0.18 * uExposure;

  o = vec4(em, clamp(soot, 0.0, 0.82));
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
    // Aspect-corrected rising heat haze: refracts background cleanly above and around the flame.
    vec2 e = uScalarTexel * 1.5;
    float tx = texture(uScalars, uv + vec2(e.x, 0.0)).g - texture(uScalars, uv - vec2(e.x, 0.0)).g;
    float ty = texture(uScalars, uv + vec2(0.0, e.y)).g - texture(uScalars, uv - vec2(0.0, e.y)).g;
    float heat = max(
      texture(uScalars, uv + vec2(0.0, -e.y * 5.0)).g,
      texture(uScalars, uv + vec2(0.0, -e.y * 12.0)).g * 0.65
    );
    vec2 p = uv * uAspect;
    vec2 wob = vec2(sin(p.y * 78.0 - uTime * 13.0), cos(p.x * 64.0 + uTime * 10.5)) * min(heat, 1.1) * 0.38;
    vec2 off = clamp(vec2(tx, ty) * 3.0 + wob, -1.0, 1.0) * uHazePx * uHaze / uRes;
    base = texture(uScene, sceneUv(uv + off)).rgb;

    // Interactive warm firelight on hand/face/surroundings driven by live flame color & flicker.
    vec3 L = vec3(0.0);
    for (int i = 0; i < MAXE; i++) {
      if (i >= uLights) break;
      vec3 c = texture(uWide, uLight4[i].xy).rgb;
      float m = max(max(c.r, c.g), max(c.b, 1e-4));
      vec2 d = (uv - uLight4[i].xy) * uAspect;
      float dist = length(d) / max(uLight4[i].z, 1e-3);
      float f = 1.0 - smoothstep(0.0, 1.0, dist);
      vec3 tint = mix(c / m, vec3(1.0, 0.52, 0.16), 0.32);
      L += tint * min(1.0, m * 4.2) * (f * f) * uLight4[i].w;
    }
    L = min(L, vec3(1.15)) * uLight;
    vec3 lit = base * (1.0 + L) + L * 0.045;
    base = lit / (1.0 + max(lit - 1.0, 0.0));

    vec4 em = texture(uEmit, uv);
    // Soot dims background behind rising smoke; dense flame core gently attenuates bright daylight behind it.
    float fireLum = max(em.r, max(em.g, em.b));
    float fireOcc = smoothstep(0.25, 2.2, fireLum) * 0.48;
    base *= (1.0 - em.a) * (1.0 - fireOcc);

    vec3 bloom = max(texture(uBloom, uv).rgb - uBloomThresh, 0.0) * uBloomK;
    vec3 fireHdr = em.rgb + bloom;
    // Physical linear-space radiance addition + ACES filmic rolloff so fire stays rich & vivid in any lighting.
    vec3 baseLin = pow(max(base, 0.0), vec3(2.2));
    vec3 fireDisp = pow(aces(fireHdr), vec3(1.0 / 2.2));
    vec3 screenMix = 1.0 - (1.0 - base) * (1.0 - fireDisp);
    vec3 physMix = pow(aces(baseLin + fireHdr), vec3(1.0 / 2.2));
    // Blend physical radiance (vivid saturated core) with screen lift (preserves bright-room camera contrast).
    float usePhys = smoothstep(0.05, 0.85, fireLum);
    base = mix(screenMix, physMix, usePhys * 0.65);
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
