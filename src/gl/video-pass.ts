import { createProgram, FULLSCREEN_VS } from './program';
import type { CoverFit } from '../camera/cover-fit';

const FS = `#version 300 es
precision mediump float;
uniform sampler2D uVideo;
uniform vec2 uScale; uniform vec2 uOffset; uniform float uMirror;
in vec2 vUv; out vec4 o;
void main(){
  vec2 s = vec2(vUv.x, 1.0 - vUv.y);          // screen uv, y-down
  vec2 v = uScale * s + uOffset;              // same transform as cover-fit.ts
  if (uMirror > 0.5) v.x = 1.0 - v.x;
  o = vec4(texture(uVideo, v).rgb, 1.0);
}`;

export function createVideoPass(gl: WebGL2RenderingContext) {
  const prog = createProgram(gl, FULLSCREEN_VS, FS);
  const u = {
    video: gl.getUniformLocation(prog, 'uVideo'),
    scale: gl.getUniformLocation(prog, 'uScale'),
    offset: gl.getUniformLocation(prog, 'uOffset'),
    mirror: gl.getUniformLocation(prog, 'uMirror'),
  };
  const vao = gl.createVertexArray();
  const draw = (tex: WebGLTexture, fit: CoverFit) => {
    // The fire pipeline may leave an FBO bound or blending on when it goes to sleep.
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.disable(gl.BLEND);
    gl.useProgram(prog);
    gl.bindVertexArray(vao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.uniform1i(u.video, 0);
    gl.uniform2f(u.scale, fit.uvScale[0], fit.uvScale[1]);
    gl.uniform2f(u.offset, fit.uvOffset[0], fit.uvOffset[1]);
    gl.uniform1f(u.mirror, fit.mirror ? 1 : 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  draw.dispose = () => { gl.deleteProgram(prog); gl.deleteVertexArray(vao); };
  return draw;
}
