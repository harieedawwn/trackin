// Bubble rendering: env blur -> refraction offsets -> scene -> ring films -> bubbles -> droplets.
// Premultiplied "over" blending onto the scene; no bloom.
import { Pass } from '../../gl/pass';
import { createProgram, FULLSCREEN_VS } from '../../gl/program';
import { createTarget, deleteTarget, clearTarget, sizeForShort, type Target } from '../../gl/targets';
import type { Fmt } from '../../gl/caps';
import type { RenderTarget } from '../types';
import { BUBBLE_VS, BUBBLE_FS, RING_VS, RING_FS, DISP_FS, DROP_FS, ENV_FS, SCENE_FS } from './shaders';
import { createFilmLUTTexture } from './thinfilm';
import { BUBBLE_CONST as K, type BubbleParams } from './params';
import type { Film } from './film';

const INST = 8; // floats per instance

function uniforms(gl: WebGL2RenderingContext, prog: WebGLProgram) {
  const cache = new Map<string, WebGLUniformLocation | null>();
  return (n: string) => { if (!cache.has(n)) cache.set(n, gl.getUniformLocation(prog, n)); return cache.get(n)!; };
}

export function createBubbleRender(gl: WebGL2RenderingContext, half: Fmt | null) {
  const lut = createFilmLUTTexture(gl);
  const env = new Pass(gl, ENV_FS, FULLSCREEN_VS), scene = new Pass(gl, SCENE_FS, FULLSCREEN_VS);
  const progs = { bubble: createProgram(gl, BUBBLE_VS, BUBBLE_FS), disp: createProgram(gl, BUBBLE_VS, DISP_FS), drop: createProgram(gl, BUBBLE_VS, DROP_FS), ring: createProgram(gl, RING_VS, RING_FS) };
  const U = { bubble: uniforms(gl, progs.bubble), disp: uniforms(gl, progs.disp), drop: uniforms(gl, progs.drop), ring: uniforms(gl, progs.ring) };
  let envT: Target | null = null, dispT: Target | null = null;
  const ringData = new Float32Array((K.ringPts + 2) * 3);

  // Instanced quad VAO.
  const quad = gl.createBuffer()!, ibuf = gl.createBuffer()!, vao = gl.createVertexArray()!;
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ARRAY_BUFFER, ibuf);
  for (let a = 1; a <= 2; a++) {
    gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 4, gl.FLOAT, false, INST * 4, (a - 1) * 16); gl.vertexAttribDivisor(a, 1);
  }
  // Ring fan VAO.
  const rbuf = gl.createBuffer()!, rvao = gl.createVertexArray()!;
  gl.bindVertexArray(rvao);
  gl.bindBuffer(gl.ARRAY_BUFFER, rbuf);
  gl.bufferData(gl.ARRAY_BUFFER, ringData.byteLength, gl.DYNAMIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 12, 0);
  gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 12, 8);
  gl.bindVertexArray(null);

  function filmUniforms(u: (n: string) => WebGLUniformLocation | null, p: BubbleParams, time: number) {
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, lut); gl.uniform1i(u('uLut'), 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, envT!.tex); gl.uniform1i(u('uEnv'), 1);
    gl.uniform1f(u('uDMin'), Math.min(p.dMin, p.dMax)); gl.uniform1f(u('uDMax'), Math.max(p.dMin, p.dMax));
    gl.uniform1f(u('uSwirl'), p.swirl); gl.uniform1f(u('uSwirlScale'), p.swirlScale); gl.uniform1f(u('uDrain'), p.drain);
    gl.uniform1f(u('uGain'), p.gain); gl.uniform1f(u('uEnvK'), p.env); gl.uniform1f(u('uHi'), p.highlight);
    gl.uniform1f(u('uRim'), p.rim); gl.uniform1f(u('uTime'), time);
  }

  function drawInstances(prog: WebGLProgram, u: (n: string) => WebGLUniformLocation | null, n: number, w: number, h: number) {
    gl.useProgram(prog);
    gl.uniform2f(u('uRes'), w, h);
    gl.bindVertexArray(vao);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
  }

  return {
    /** inst: INST floats per bubble (x, y, r, seed, stretch, angle, thin, alpha); drops likewise. */
    draw(t: RenderTarget, p: BubbleParams, o: { bubbles: Float32Array; nb: number; drops: Float32Array; nd: number; films: Iterable<Film>; time: number; envShort: number; refract: boolean; refractScale: number }) {
      const { width: w, height: h } = t, fit = t.scene.fit;
      const fitU = (pass: Pass) => pass.f('uScale', fit.uvScale[0], fit.uvScale[1]).f('uOffset', fit.uvOffset[0], fit.uvOffset[1]).f('uMirror', fit.mirror ? 1 : 0);
      gl.disable(gl.BLEND); gl.bindVertexArray(null);
      // 1. Environment: small blurred copy of the scene.
      const [ew, eh] = sizeForShort(w, h, o.envShort);
      if (!envT || envT.w !== ew || envT.h !== eh) { if (envT) deleteTarget(gl, envT); envT = createTarget(gl, ew, eh, { internal: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE }); }
      fitU(env.use().tex('uScene', t.scene.tex)).draw(envT);
      // 2. Refraction offsets (additive, half float).
      const useDisp = o.refract && !!half && o.nb > 0 && p.refract > 0;
      if (useDisp) {
        const dw = Math.max(1, Math.round(w * o.refractScale)), dh = Math.max(1, Math.round(h * o.refractScale));
        if (!dispT || dispT.w !== dw || dispT.h !== dh) { if (dispT) deleteTarget(gl, dispT); dispT = createTarget(gl, dw, dh, half!); }
        clearTarget(gl, dispT);
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
        gl.bindBuffer(gl.ARRAY_BUFFER, ibuf); gl.bufferData(gl.ARRAY_BUFFER, o.bubbles.subarray(0, o.nb * INST), gl.STREAM_DRAW);
        gl.useProgram(progs.disp); gl.uniform1f(U.disp('uRefract'), p.refract * Math.min(w, h) / K.refShort);
        drawInstances(progs.disp, U.disp, o.nb, w, h);
        gl.disable(gl.BLEND);
      }
      // 3. Scene.
      gl.bindVertexArray(null);
      const sp = fitU(scene.use().tex('uScene', t.scene.tex)).f('uUseDisp', useDisp ? 1 : 0).f('uRes', w, h);
      if (useDisp) sp.tex('uDisp', dispT!.tex);
      gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo); gl.viewport(0, 0, w, h);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      // 4. Films, bubbles, droplets: premultiplied over.
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      const ru = U.ring;
      gl.useProgram(progs.ring); filmUniforms(ru, p, o.time); gl.uniform2f(ru('uRes'), w, h);
      gl.bindVertexArray(rvao); gl.bindBuffer(gl.ARRAY_BUFFER, rbuf);
      for (const f of o.films) {
        ringData[0] = f.cx; ringData[1] = f.cy; ringData[2] = 0;
        for (let k = 0; k <= K.ringPts; k++) { const j = k % K.ringPts; ringData.set([f.pts[j * 2], f.pts[j * 2 + 1], 1], (k + 1) * 3); }
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, ringData);
        gl.uniform2f(ru('uCenter'), f.cx, f.cy); gl.uniform1f(ru('uRadius'), f.radius); gl.uniform2f(ru('uTilt'), f.tilt[0], f.tilt[1]);
        gl.uniform1f(ru('uForm'), f.form); gl.uniform1f(ru('uWipe'), f.wipe); gl.uniform1f(ru('uWipeAng'), f.wipeAng);
        gl.uniform1f(ru('uFade'), f.fade); gl.uniform1f(ru('uSeed'), f.seed); gl.uniform1f(ru('uThick'), K.formThick);
        gl.drawArrays(gl.TRIANGLE_FAN, 0, K.ringPts + 2);
      }
      if (o.nb > 0) {
        gl.bindBuffer(gl.ARRAY_BUFFER, ibuf); gl.bufferData(gl.ARRAY_BUFFER, o.bubbles.subarray(0, o.nb * INST), gl.STREAM_DRAW);
        gl.useProgram(progs.bubble); filmUniforms(U.bubble, p, o.time);
        drawInstances(progs.bubble, U.bubble, o.nb, w, h);
      }
      if (o.nd > 0) {
        gl.bindBuffer(gl.ARRAY_BUFFER, ibuf); gl.bufferData(gl.ARRAY_BUFFER, o.drops.subarray(0, o.nd * INST), gl.STREAM_DRAW);
        drawInstances(progs.drop, U.drop, o.nd, w, h);
      }
      gl.bindVertexArray(null);
      gl.disable(gl.BLEND);
    },
    dispose() {
      gl.deleteTexture(lut); env.dispose(); scene.dispose();
      Object.values(progs).forEach((p) => gl.deleteProgram(p));
      [quad, ibuf, rbuf].forEach((b) => gl.deleteBuffer(b)); gl.deleteVertexArray(vao); gl.deleteVertexArray(rvao);
      if (envT) deleteTarget(gl, envT); if (dispT) deleteTarget(gl, dispT); envT = dispT = null;
    },
  };
}
export const BUBBLE_INST = INST;
