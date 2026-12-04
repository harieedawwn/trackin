// GPU embers: state in two float textures (MRT ping-pong), spawned from hot cells, advected by the sim velocity,
// cooling along the blackbody ramp with organic twinkle and crisp incandescent streaks.
import { Pass } from '../../gl/pass';
import { createProgram } from '../../gl/program';
import type { Fmt } from '../../gl/caps';
import { NOISE } from './combustion';
import type { Emitter } from './source';
import { FIRE_CONST as K, type FireParams } from './params';
import type { Target } from '../../gl/targets';

const UPDATE = `#version 300 es
precision highp float; precision highp sampler2D;
in vec2 vUv;
layout(location = 0) out vec4 oA; layout(location = 1) out vec4 oB;
#define MAXE 4
uniform sampler2D uA, uB, uVelocity, uScalars;
uniform int uCount; uniform vec4 uSeg[MAXE]; uniform vec4 uP0[MAXE]; uniform vec4 uP1[MAXE];
uniform vec2 uAspect, uVelToUv; uniform float uTime, uDt, uSpawnP, uBurst, uSpawnT, uLife, uCool, uDrag, uAmb;
` + NOISE + `
void main(){
  ivec2 tc = ivec2(gl_FragCoord.xy);
  vec4 A = texelFetch(uA, tc, 0), B = texelFetch(uB, tc, 0);
  vec2 id = vec2(tc) + fract(uTime * 13.17) * 97.0;
  if (B.y <= 0.0) {
    B.y = 0.0;
    if (uCount > 0) {
      float r0 = hash(id), r1 = hash(id + 3.1), r2 = hash(id + 5.7), r3 = hash(id + 9.3), r4 = hash(id + 11.9);
      int e = min(int(r0 * float(uCount)), uCount - 1);
      float rad = uP0[e].x;
      vec2 p = mix(uSeg[e].xy, uSeg[e].zw, r1) * uAspect;
      p += (vec2(r2, r3) - 0.5) * rad * 2.1 + vec2(0.0, r4 * rad * 3.2);
      vec2 uv = p / uAspect;
      float T = texture(uScalars, uv).g + uAmb;
      float prob = uSpawnP * uP1[e].w + uBurst;
      if (hash(id + 21.4) < prob && (T > uSpawnT || uBurst > 0.005)) {
        float spawnT = max(T, uSpawnT + 0.35 * hash(id + 14.2));
        vec2 kick = vec2((hash(id + 1.7) - 0.5) * 0.65, 0.15 + hash(id + 2.9) * 0.55);
        vec2 v = texture(uVelocity, uv).xy + kick;
        A = vec4(uv, v);
        B = vec4(spawnT, uLife * (0.35 + 0.85 * hash(id + 7.7)), hash(id + 4.4), 0.0);
      }
    }
  } else {
    vec2 vs = texture(uVelocity, A.xy).xy;
    // Aspect-corrected swirling air currents so embers curl identically on portrait & landscape screens.
    vec2 q = A.xy * uAspect * 18.0 + vec2(0.0, -uTime * 2.4);
    vec2 n = vec2(vnoise(q + uTime * 1.4), vnoise(q + 31.0 - uTime * 1.4)) - 0.5;
    A.zw += (vs - A.zw) * (1.0 - exp(-uDrag * uDt)) + n * 1.65 * uDt + vec2(0.0, 0.08 * uDt);
    A.xy += A.zw * uDt * uVelToUv;
    B.x = max(B.x - uCool * uDt * (B.x - uAmb), uAmb);
    B.y -= uDt; B.w += uDt;
    if (any(lessThan(A.xy, vec2(-0.05))) || any(greaterThan(A.xy, vec2(1.05)))) B.y = 0.0;
  }
  oA = A; oB = B;
}`;

const DRAW_VS = `#version 300 es
precision highp float; precision highp sampler2D;
uniform sampler2D uA, uB, uLut; uniform int uW; uniform vec2 uRes; uniform vec2 uVelToUv;
uniform float uSize, uStreak, uMinK, uMaxK, uRefK, uGain, uTime;
out vec3 vCol; out vec2 vQ;
void main(){
  ivec2 tc = ivec2(gl_InstanceID % uW, gl_InstanceID / uW);
  vec4 A = texelFetch(uA, tc, 0), B = texelFetch(uB, tc, 0);
  if (B.y <= 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vCol = vec3(0); vQ = vec2(0); return; }
  vec2 c = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)) * 2.0 - 1.0;
  vec2 vpx = A.zw * uVelToUv * uRes;
  float sp = length(vpx);
  vec2 dir = sp > 1e-3 ? vpx / sp : vec2(0.0, 1.0);
  float size = uSize * (0.55 + 0.9 * B.z);
  float len = max(size, size + sp * uStreak);
  float wid = max(size, 1.15);
  vec2 px = A.xy * uRes + dir * c.x * len * 0.5 + vec2(-dir.y, dir.x) * c.y * wid * 0.5;
  float K = B.x * 1000.0;
  float fade = smoothstep(0.0, 0.06, B.w) * smoothstep(0.0, 0.35, B.y);
  // Tumbling ash twinkle: sparks brighten briefly as they catch oxygen.
  float twinkle = 0.65 + 0.45 * sin(uTime * (11.0 + 18.0 * B.z) + B.z * 62.83);
  vCol = texture(uLut, vec2((K - uMinK) / (uMaxK - uMinK), 0.5)).rgb * pow(K / uRefK, 4.0) * fade * twinkle * uGain * (size / wid);
  vQ = c;
  gl_Position = vec4(px / uRes * 2.0 - 1.0, 0.0, 1.0);
}`;

const DRAW_FS = `#version 300 es
precision mediump float;
in vec3 vCol; in vec2 vQ; out vec4 o;
void main(){
  // Tapered incandescent streak: bright pinpoint leading head + soft fading tail.
  float r2 = dot(vQ, vQ);
  if (r2 > 1.0) discard;
  float core = exp(-r2 * 4.8);
  float tail = (1.0 - r2) * (0.65 + 0.35 * vQ.x);
  o = vec4(vCol * (core * 1.45 + tail * 0.55), 0.0);
}`;

interface Mrt { fbo: WebGLFramebuffer; a: WebGLTexture; b: WebGLTexture }

export function createEmbers(gl: WebGL2RenderingContext, fmt: Fmt, count: number) {
  const W = 64, Hh = Math.max(1, Math.ceil(count / W)), n = W * Hh;
  const mk = (): WebGLTexture => {
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texImage2D(gl.TEXTURE_2D, 0, fmt.internal, W, Hh, 0, fmt.format, fmt.type, null);
    return t;
  };
  const mrt = (): Mrt => {
    const a = mk(), b = mk(), fbo = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, a, 0);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, b, 0);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
    gl.viewport(0, 0, W, Hh); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { fbo, a, b };
  };
  let rd = mrt(), wr = mrt();
  const upd = new Pass(gl, UPDATE);
  const drawProg = createProgram(gl, DRAW_VS, DRAW_FS);
  const loc = (s: string) => gl.getUniformLocation(drawProg, s);
  const L = Object.fromEntries(['uA', 'uB', 'uLut', 'uW', 'uRes', 'uVelToUv', 'uSize', 'uStreak', 'uMinK', 'uMaxK', 'uRefK', 'uGain', 'uTime']
    .map((k) => [k, loc(k)]));
  const seg = new Float32Array(16), p0 = new Float32Array(16), p1 = new Float32Array(16);
  let time = 0;

  function step(dt: number, em: Emitter[], q: FireParams, scalars: Target, velocity: Target, aspect: [number, number], velToUv: [number, number]) {
    time += dt;
    const c = Math.min(em.length, K.maxSources);
    let burst = 0;
    for (let i = 0; i < c; i++) {
      const e = em[i];
      seg.set([e.a[0], e.a[1], e.b[0], e.b[1]], i * 4);
      p0.set([e.radius, e.fuel, e.temp, e.blue], i * 4);
      p1.set([e.vel[0], e.vel[1], e.lift, e.life], i * 4);
      burst += e.burst;
    }
    gl.disable(gl.BLEND);
    upd.use().tex('uA', rd.a).tex('uB', rd.b).tex('uVelocity', velocity.tex).tex('uScalars', scalars.tex)
      .i('uCount', c).v4('uSeg', seg).v4('uP0', p0).v4('uP1', p1)
      .f('uAspect', aspect[0], aspect[1]).f('uVelToUv', velToUv[0], velToUv[1]).f('uTime', time).f('uDt', dt)
      .f('uSpawnP', (q.emberRate * dt * 4) / n).f('uBurst', (burst * 3) / n).f('uSpawnT', q.emberSpawnT)
      .f('uLife', q.emberLife).f('uCool', q.emberCool).f('uDrag', q.emberDrag).f('uAmb', K.ambient);
    gl.bindFramebuffer(gl.FRAMEBUFFER, wr.fbo);
    gl.viewport(0, 0, W, Hh);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    const t = rd; rd = wr; wr = t;
  }

  /** Additive draw into the emission target (already bound by caller is not required). */
  function draw(target: Target, lut: WebGLTexture, q: FireParams, velToUv: [number, number], screenShort: number) {
    gl.useProgram(drawProg);
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo);
    gl.viewport(0, 0, target.w, target.h);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    const tx = [rd.a, rd.b, lut];
    tx.forEach((t, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); });
    gl.uniform1i(L.uA, 0); gl.uniform1i(L.uB, 1); gl.uniform1i(L.uLut, 2); gl.uniform1i(L.uW, W);
    gl.uniform2f(L.uRes, target.w, target.h); gl.uniform2f(L.uVelToUv, velToUv[0], velToUv[1]);
    // Scale relative to target short side so embers look identical across tiers and screen sizes.
    const targetShort = Math.min(target.w, target.h);
    gl.uniform1f(L.uSize, Math.max(1.2, q.emberSize * (targetShort / 720) * 1.55));
    gl.uniform1f(L.uStreak, q.emberStreak);
    gl.uniform1f(L.uMinK, K.lutMinK); gl.uniform1f(L.uMaxK, K.lutMaxK); gl.uniform1f(L.uRefK, K.emitRefK);
    gl.uniform1f(L.uGain, q.exposure * 1.65);
    gl.uniform1f(L.uTime, time);
    void screenShort;
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
    gl.disable(gl.BLEND);
  }

  function clear() {
    for (const m of [rd, wr]) { gl.bindFramebuffer(gl.FRAMEBUFFER, m.fbo); gl.viewport(0, 0, W, Hh); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); }
  }
  function dispose() {
    for (const m of [rd, wr]) { gl.deleteTexture(m.a); gl.deleteTexture(m.b); gl.deleteFramebuffer(m.fbo); }
    upd.dispose(); gl.deleteProgram(drawProg);
  }
  return { step, draw, clear, dispose, count: n };
}
