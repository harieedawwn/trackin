import type { Fmt } from './caps';

export interface Target { tex: WebGLTexture; fbo: WebGLFramebuffer; w: number; h: number; texel: [number, number] }
export interface Double { read: Target; write: Target; swap(): void; w: number; h: number; texel: [number, number] }

export function createTarget(gl: WebGL2RenderingContext, w: number, h: number, f: Fmt, linear = true): Target {
  const tex = gl.createTexture()!;
  const filter = linear ? gl.LINEAR : gl.NEAREST;
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, f.internal, w, h, 0, f.format, f.type, null);
  const fbo = gl.createFramebuffer()!;
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  gl.viewport(0, 0, w, h);
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return { tex, fbo, w, h, texel: [1 / w, 1 / h] };
}

export function createDouble(gl: WebGL2RenderingContext, w: number, h: number, f: Fmt, linear = true): Double {
  const d = {
    read: createTarget(gl, w, h, f, linear), write: createTarget(gl, w, h, f, linear),
    w, h, texel: [1 / w, 1 / h] as [number, number],
    swap() { const t = d.read; d.read = d.write; d.write = t; },
  };
  return d;
}

export function clearTarget(gl: WebGL2RenderingContext, t: Target) {
  gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
  gl.viewport(0, 0, t.w, t.h);
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT);
}

export function deleteTarget(gl: WebGL2RenderingContext, t: Target) {
  gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fbo);
}
export function deleteDouble(gl: WebGL2RenderingContext, d: Double) {
  deleteTarget(gl, d.read); deleteTarget(gl, d.write);
}

/** Size with the given short side, matching the aspect of w x h. */
export function sizeForShort(w: number, h: number, short: number): [number, number] {
  const s = Math.max(1, Math.round(short));
  return w >= h ? [Math.round(s * w / h), s] : [s, Math.round(s * h / w)];
}
