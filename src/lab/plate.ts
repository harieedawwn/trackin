// Procedural dark "photo-like" background plate (a dim room with a table), rendered once per size.
import { Pass } from '../gl/pass';
import { FULLSCREEN_VS } from '../gl/program';
import { createTarget, deleteTarget, type Target } from '../gl/targets';

const FS = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 o;
uniform vec2 uRes;
float h(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * n(p); p *= 2.03; a *= 0.5; } return s; }
void main(){
  vec2 px = vUv * uRes; float sh = min(uRes.x, uRes.y);
  vec2 p = (px - 0.5 * uRes) / sh;
  float horizon = -0.28;
  vec3 wall = vec3(0.055, 0.048, 0.044) * (0.75 + 0.5 * fbm(p * 3.0 + 4.0));
  wall *= 1.0 - 0.35 * smoothstep(0.0, 1.0, abs(p.x));                    // falloff to the sides
  wall += vec3(0.02, 0.016, 0.012) * smoothstep(0.9, -0.2, length(p - vec2(-0.6, 0.35)));
  float y = p.y - horizon;
  vec2 tp = vec2(p.x / max(0.12, -y + 0.12), -y);                          // perspective table coords
  float grain = fbm(vec2(tp.x * 1.5, tp.y * 40.0)) * 0.6 + fbm(tp * vec2(0.8, 9.0)) * 0.4;
  vec3 table = mix(vec3(0.035, 0.022, 0.014), vec3(0.075, 0.048, 0.03), grain);
  table *= 0.65 + 0.35 * smoothstep(-0.9, 0.0, y);
  vec3 c = y > 0.0 ? wall : table;
  c += vec3(0.03, 0.025, 0.02) * exp(-abs(y) * 120.0);                      // table edge highlight
  c *= 1.0 - 0.45 * dot(p * 0.9, p * 0.9);                                  // lens vignette
  c += (h(px) - 0.5) * 0.012;                                               // film grain
  o = vec4(max(c, 0.0), 1.0);
}`;

export function createPlate(gl: WebGL2RenderingContext) {
  const pass = new Pass(gl, FS, FULLSCREEN_VS);
  let t: Target | null = null;
  return {
    get(w: number, h: number): WebGLTexture {
      if (!t || t.w !== w || t.h !== h) {
        if (t) deleteTarget(gl, t);
        t = createTarget(gl, w, h, { internal: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE });
        gl.disable(gl.BLEND);
        pass.use().f('uRes', w, h).draw(t);
      }
      return t.tex;
    },
    dispose() { if (t) deleteTarget(gl, t); pass.dispose(); t = null; },
  };
}
