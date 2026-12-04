import { createProgram } from './program';
import type { Target } from './targets';

/** Fullscreen vertex shader with 4-neighbour texel offsets (vUv y-up, 0..1). */
export const NEIGHBOUR_VS = `#version 300 es
uniform vec2 uTexel;
out vec2 vUv; out vec2 vL; out vec2 vR; out vec2 vT; out vec2 vB;
void main(){
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUv = p;
  vL = vUv - vec2(uTexel.x, 0.0); vR = vUv + vec2(uTexel.x, 0.0);
  vT = vUv + vec2(0.0, uTexel.y); vB = vUv - vec2(0.0, uTexel.y);
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

/** A fullscreen program with cached uniform locations and a tiny chainable setter API. */
export class Pass {
  readonly prog: WebGLProgram;
  private loc = new Map<string, WebGLUniformLocation | null>();
  private unit = 0;
  constructor(private gl: WebGL2RenderingContext, fs: string, vs = NEIGHBOUR_VS) {
    this.prog = createProgram(gl, vs, fs);
  }
  private u(n: string) {
    let l = this.loc.get(n);
    if (l === undefined) { l = this.gl.getUniformLocation(this.prog, n); this.loc.set(n, l); }
    return l;
  }
  use(): this { this.gl.useProgram(this.prog); this.unit = 0; return this; }
  tex(n: string, t: WebGLTexture): this {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0 + this.unit);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.uniform1i(this.u(n), this.unit++);
    return this;
  }
  /** Binds a texture directly to a fixed unit without resetting other bound units (fast inner-loop swaps). */
  texAt(n: string, unit: number, t: WebGLTexture): this {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.uniform1i(this.u(n), unit);
    return this;
  }
  f(n: string, x: number, y?: number, z?: number, w?: number): this {
    const gl = this.gl, l = this.u(n);
    if (w !== undefined) gl.uniform4f(l, x, y!, z!, w);
    else if (z !== undefined) gl.uniform3f(l, x, y!, z);
    else if (y !== undefined) gl.uniform2f(l, x, y);
    else gl.uniform1f(l, x);
    return this;
  }
  i(n: string, x: number): this { this.gl.uniform1i(this.u(n), x); return this; }
  v4(n: string, a: Float32Array): this { this.gl.uniform4fv(this.u(n), a); return this; }
  /** Draws a fullscreen triangle into t (or the canvas when t is null with w,h). */
  draw(t: Target | null, w = 0, h = 0): void {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.fbo : null);
    gl.viewport(0, 0, t ? t.w : w, t ? t.h : h);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  dispose() { this.gl.deleteProgram(this.prog); }
}
