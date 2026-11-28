// Dual-filter (Kawase) bloom on fire emission only. Level 0 = half of the source size.
import { Pass } from '../../gl/pass';
import { createTarget, deleteTarget, type Target } from '../../gl/targets';
import type { Fmt } from '../../gl/caps';

const H = `#version 300 es
precision mediump float; precision mediump sampler2D;
in vec2 vUv; out vec4 o; uniform sampler2D uSource; uniform vec2 uHalf;
`;
const DOWN = H + `void main(){
  vec4 s = texture(uSource, vUv) * 4.0;
  s += texture(uSource, vUv - uHalf) + texture(uSource, vUv + uHalf);
  s += texture(uSource, vUv + vec2(uHalf.x, -uHalf.y)) + texture(uSource, vUv - vec2(uHalf.x, -uHalf.y));
  o = vec4(s.rgb / 8.0, 1.0);
}`;
const UP = H + `void main(){
  vec2 h = uHalf;
  vec4 s = texture(uSource, vUv + vec2(-2.0 * h.x, 0.0)) + texture(uSource, vUv + vec2(2.0 * h.x, 0.0));
  s += texture(uSource, vUv + vec2(0.0, 2.0 * h.y)) + texture(uSource, vUv + vec2(0.0, -2.0 * h.y));
  s += 2.0 * (texture(uSource, vUv + h) + texture(uSource, vUv - h) + texture(uSource, vUv + vec2(h.x, -h.y)) + texture(uSource, vUv + vec2(-h.x, h.y)));
  o = vec4(s.rgb / 12.0, 1.0);
}`;

export function createBloom(gl: WebGL2RenderingContext, fmt: Fmt, w: number, h: number, levels: number) {
  const down = new Pass(gl, DOWN), up = new Pass(gl, UP);
  const lv: Target[] = [];
  let lw = w, lh = h;
  for (let i = 0; i < levels; i++) {
    lw = Math.max(2, lw >> 1); lh = Math.max(2, lh >> 1);
    lv.push(createTarget(gl, lw, lh, fmt));
  }
  return {
    /** Returns {bloom: level 0 after upsampling, wide: the most blurred level (scene light)}. */
    run(src: Target) {
      gl.disable(gl.BLEND);
      let s = src;
      for (const t of lv) {
        down.use().f('uTexel', ...t.texel).f('uHalf', s.texel[0] * 0.5, s.texel[1] * 0.5).tex('uSource', s.tex).draw(t);
        s = t;
      }
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      for (let i = lv.length - 1; i > 0; i--) {
        const from = lv[i];
        up.use().f('uTexel', ...lv[i - 1].texel).f('uHalf', from.texel[0] * 0.5, from.texel[1] * 0.5).tex('uSource', from.tex).draw(lv[i - 1]);
      }
      gl.disable(gl.BLEND);
      return { bloom: lv[0], wide: lv[lv.length - 1] };
    },
    dispose() { lv.forEach((t) => deleteTarget(gl, t)); down.dispose(); up.dispose(); },
  };
}
