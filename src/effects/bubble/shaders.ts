// Bubble GLSL: shared thin-film shading (thickness field, LUT, env reflection, window highlights),
// instanced sphere quads, ring film fan, refraction offsets, droplets, env blur and scene pass.

/** Scene UV from screen uv (y-down) with the cover-fit transform (same as gl/video-pass.ts). */
const FIT = `uniform vec2 uScale; uniform vec2 uOffset; uniform float uMirror;
vec2 sceneUv(vec2 s){ vec2 v = uScale * s + uOffset; if (uMirror > 0.5) v.x = 1.0 - v.x; return v; }`;

const FILM = `
uniform sampler2D uLut; uniform sampler2D uEnv;
uniform float uDMin, uDMax, uSwirl, uSwirlScale, uDrain, uGain, uEnvK, uHi, uRim, uTime;
// Smooth trigonometric noise (cheap, swirly), 0..1.
float sw(vec3 p){ return 0.5 + 0.5 * sin(p.x * 1.9 + 1.6 * sin(p.y * 1.7 + p.z * 1.3)) * cos(p.y * 1.4 + 1.4 * sin(p.z * 1.9 + p.x * 1.1)); }
float fbm(vec3 p){ return 0.65 * sw(p) + 0.35 * sw(p.yzx * 2.3 + 3.1); }
// Thickness (nm): domain-warped swirls rotating slowly (Marangoni), drained to the top, black film at end of life.
float thickness(vec3 N, float seed, float thin){
  float t = uTime * uSwirl;
  vec3 p = N * uSwirlScale + seed;
  float a = t * 0.35; p.xz = mat2(cos(a), -sin(a), sin(a), cos(a)) * p.xz;
  vec2 w = vec2(sw(p * 0.8 + vec3(0.0, t * 0.4, 0.0)), sw(p.zxy * 0.8 + vec3(5.2, -t * 0.3, 1.3)));
  float n = fbm(p + 1.5 * vec3(w - 0.5, 0.0));
  float d = mix(uDMin, uDMax, clamp(n * 1.25 - 0.12, 0.0, 1.0));
  d *= 1.0 - uDrain * 0.6 * N.y;                                   // top (N.y > 0) thinner, bottom thicker
  d *= 1.0 - thin * smoothstep(0.6 - 1.4 * thin, 1.0 - 0.6 * thin, N.y + 0.1 * n);
  return max(d, 0.0);
}
vec2 rbox(vec2 p, vec2 b, float r){ vec2 q = abs(p) - b; return vec2(length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r, 0.0); }
// Reflected colour of the film; .a = coverage for premultiplied compositing.
vec4 filmShade(vec3 N, float d, float fadeK){
  float c = clamp(N.z, 0.0, 1.0);
  vec3 refl = texture(uLut, vec2(d / 1200.0, c)).rgb;
  vec3 R = reflect(vec3(0.0, 0.0, -1.0), N);
  vec3 env = texture(uEnv, clamp(vec2(0.5 - R.x * 0.42, 0.5 - R.y * 0.42), 0.0, 1.0)).rgb;
  // Soft window highlights: a large one from the upper left, a weaker one opposite.
  float w1 = 1.0 - smoothstep(-0.1, 0.16, rbox(R.xy - vec2(-0.4, 0.44), vec2(0.2, 0.14), 0.07).x);
  float w2 = 1.0 - smoothstep(-0.04, 0.1, rbox(R.xy - vec2(0.48, -0.5), vec2(0.08, 0.05), 0.04).x);
  float win = (w1 + 0.3 * w2) * smoothstep(0.0, 0.3, R.z) * uHi;
  vec3 light = env * uEnvK + vec3(0.05) + vec3(2.2) * win;
  // The window shows thin-film colour, plus a little white specular so it reads as a reflection, not a sticker.
  vec3 col = refl * uGain * light + vec3(0.55) * win * win + uRim * pow(1.0 - c, 3.0) * env * uEnvK * 0.3;
  col *= fadeK;
  float a = clamp(dot(col, vec3(0.3, 0.5, 0.2)) * 0.6, 0.0, 0.7);
  return vec4(col, a);
}`;

/** Instanced bubble quad: iA = (x, y, r, seed), iB = (stretch, angle, thin, alpha). */
export const BUBBLE_VS = `#version 300 es
layout(location=0) in vec2 aCorner;
layout(location=1) in vec4 iA; layout(location=2) in vec4 iB;
uniform vec2 uRes;
out vec2 vQ; out float vSeed; out float vThin; out float vAlpha; out float vAng; out float vPx;
void main(){
  float maj = 1.0 + iB.x, mn = 1.0 / maj;
  vec2 p = aCorner * 1.04 * vec2(maj, mn) * iA.z;
  float c = cos(iB.y), s = sin(iB.y);
  vec2 w = iA.xy + vec2(c * p.x - s * p.y, s * p.x + c * p.y);
  vQ = aCorner * 1.04; vSeed = iA.w; vThin = iB.z; vAlpha = iB.w; vAng = iB.y; vPx = 1.0 / max(iA.z * mn, 1.0);
  gl_Position = vec4(w.x / uRes.x * 2.0 - 1.0, 1.0 - w.y / uRes.y * 2.0, 0.0, 1.0);
}`;

export const BUBBLE_FS = `#version 300 es
precision highp float;
${FILM}
in vec2 vQ; in float vSeed; in float vThin; in float vAlpha; in float vAng; in float vPx;
out vec4 o;
void main(){
  float rr = dot(vQ, vQ);
  float edge = 1.0 - smoothstep(1.0 - 2.0 * vPx, 1.0, sqrt(rr));
  if (edge <= 0.0) discard;
  // Disk coords -> screen orientation (y up) -> sphere normal facing the viewer.
  float c = cos(vAng), s = sin(vAng);
  vec2 q = vec2(c * vQ.x - s * vQ.y, s * vQ.x + c * vQ.y) * vec2(1.0, -1.0);
  vec3 N = vec3(q, sqrt(max(0.0, 1.0 - min(rr, 1.0))));
  float d = thickness(N, vSeed, vThin);
  o = filmShade(N, d, 1.0) * edge * vAlpha;
}`;

/** Ring film fan: aPos = px, aRim = 0 at the centre, 1 on the outline. */
export const RING_VS = `#version 300 es
layout(location=0) in vec2 aPos; layout(location=1) in float aRim;
uniform vec2 uRes;
out vec2 vPos; out float vRim;
void main(){ vPos = aPos; vRim = aRim; gl_Position = vec4(aPos.x / uRes.x * 2.0 - 1.0, 1.0 - aPos.y / uRes.y * 2.0, 0.0, 1.0); }`;

export const RING_FS = `#version 300 es
precision highp float;
${FILM}
uniform vec2 uCenter; uniform float uRadius; uniform vec2 uTilt; uniform float uForm, uWipe, uWipeAng, uFade, uSeed, uThick;
in vec2 vPos; in float vRim;
out vec4 o;
void main(){
  vec2 q = (vPos - uCenter) / uRadius * vec2(1.0, -1.0);
  float bulge = 1.0 - min(1.0, dot(q, q));
  vec3 N = normalize(vec3(q * 0.22 + vec2(uTilt.x, -uTilt.y) * bulge, 1.0));
  // Forms from the rim inward, starts thick (washed colours) and thins.
  float m = smoothstep(1.0 - uForm * 1.15, 1.0 - uForm * 1.15 + 0.18, vRim);
  float ang = abs(mod(atan(q.y, q.x) - uWipeAng + 3.14159265, 6.2831853) - 3.14159265);
  m *= smoothstep(uWipe * 3.3, uWipe * 3.3 + 0.25, ang);
  m *= 1.0 - smoothstep(0.93, 1.0, vRim) * 0.6;                    // fingers cover the very edge
  float d = thickness(vec3(q * 0.9, 0.45), uSeed, 0.0) * mix(uThick, 1.0, uForm);
  vec4 c = filmShade(N, d, uFade);
  c.rgb += c.rgb * uRim * smoothstep(0.75, 0.95, vRim) * 1.5;      // thicker meniscus at the wand
  o = c * m;
}`;

/** Refraction offsets (px, additive into a half-float target): the background shifts toward the rim. */
export const DISP_FS = `#version 300 es
precision highp float;
in vec2 vQ; in float vSeed; in float vThin; in float vAlpha; in float vAng; in float vPx;
uniform float uRefract;
out vec4 o;
void main(){
  float rr = dot(vQ, vQ);
  if (rr >= 1.0) discard;
  float c = cos(vAng), s = sin(vAng);
  vec2 q = vec2(c * vQ.x - s * vQ.y, s * vQ.x + c * vQ.y);
  o = vec4(q * rr * uRefract * vAlpha * (1.0 - smoothstep(0.85, 1.0, rr)), 0.0, 0.0);
}`;

export const DROP_FS = `#version 300 es
precision mediump float;
in vec2 vQ; in float vSeed; in float vThin; in float vAlpha; in float vAng; in float vPx;
out vec4 o;
void main(){ float rr = dot(vQ, vQ); if (rr >= 1.0) discard; float k = (1.0 - rr) * vAlpha * 0.6; o = vec4(vec3(0.85, 0.9, 1.0) * k, k * 0.6); }`;

/** Small blurred copy of the scene used as a fake environment map. */
export const ENV_FS = `#version 300 es
precision mediump float;
uniform sampler2D uScene; ${FIT}
in vec2 vUv; out vec4 o;
void main(){
  vec2 s = vec2(vUv.x, 1.0 - vUv.y);
  vec3 c = vec3(0.0);
  for (int i = -2; i <= 2; i++) for (int j = -2; j <= 2; j++) c += texture(uScene, sceneUv(clamp(s + vec2(i, j) * 0.022, 0.0, 1.0))).rgb;
  o = vec4(c / 25.0, 1.0);
}`;

/** Scene (camera or plate) with optional refraction offsets. */
export const SCENE_FS = `#version 300 es
precision highp float;
uniform sampler2D uScene; uniform sampler2D uDisp; uniform float uUseDisp; uniform vec2 uRes; ${FIT}
in vec2 vUv; out vec4 o;
void main(){
  vec2 s = vec2(vUv.x, 1.0 - vUv.y);
  if (uUseDisp > 0.5) s += texture(uDisp, vUv).xy / uRes;             // offsets are px, y-down
  o = vec4(texture(uScene, sceneUv(s)).rgb, 1.0);
}`;
