import { createProgram } from '../gl/program';

// Hand bones as index pairs (MediaPipe topology).
const BONES = [0,1,1,2,2,3,3,4, 0,5,5,6,6,7,7,8, 5,9,9,10,10,11,11,12, 9,13,13,14,14,15,15,16, 13,17,17,18,18,19,19,20, 0,17];

const VS = `#version 300 es
in vec2 aPos; uniform vec2 uRes; uniform float uSize;
void main(){ vec2 c = aPos / uRes * 2.0 - 1.0; gl_Position = vec4(c.x, -c.y, 0.0, 1.0); gl_PointSize = uSize; }`;
const FS = `#version 300 es
precision mediump float; uniform vec4 uColor; out vec4 o;
void main(){ o = uColor; }`;

/** Skeleton lines + joint dots in screen px, two draw calls in the shared context. */
export function createSkeletonOverlay(gl: WebGL2RenderingContext) {
  const prog = createProgram(gl, VS, FS);
  const uRes = gl.getUniformLocation(prog, 'uRes');
  const uSize = gl.getUniformLocation(prog, 'uSize');
  const uColor = gl.getUniformLocation(prog, 'uColor');
  const vao = gl.createVertexArray();
  const buf = gl.createBuffer();
  const idx = gl.createBuffer();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, 2 * 21 * 2 * 4, gl.DYNAMIC_DRAW); // up to 2 hands
  const loc = gl.getAttribLocation(prog, 'aPos');
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idx);
  const lines = new Uint16Array(BONES.length * 2 * 1);
  for (let h = 0; h < 2; h++) BONES.forEach((b, i) => { lines[h * BONES.length + i] = b + h * 21; });
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, lines, gl.STATIC_DRAW);
  gl.bindVertexArray(null);

  const data = new Float32Array(2 * 21 * 2);

  const fill = (hands: Float32Array[], n: number, dpr: number) => {
    for (let i = 0; i < n; i++) for (let k = 0; k < 21; k++) {
      data[(i * 21 + k) * 2] = hands[i][k * 3] * dpr;
      data[(i * 21 + k) * 2 + 1] = hands[i][k * 3 + 1] * dpr;
    }
  };

  /** hands: 21*3 arrays in screen px (filtered). `raw`: the unfiltered detections, drawn as small dots to see the trail. */
  const draw = (hands: Float32Array[], w: number, h: number, dpr: number, raw?: Float32Array[]) => {
    const n = Math.min(hands.length, 2);
    if (!n) return;
    fill(hands, n, dpr);
    gl.useProgram(prog);
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, n * 42);
    gl.uniform2f(uRes, w, h);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.uniform4f(uColor, 0.95, 0.93, 0.88, 0.8);
    gl.drawElements(gl.LINES, BONES.length * n, gl.UNSIGNED_SHORT, 0);
    gl.uniform1f(uSize, 6 * dpr);
    gl.uniform4f(uColor, 0.95, 0.93, 0.88, 1);
    gl.drawArrays(gl.POINTS, 0, n * 21);
    if (raw) {
      fill(raw, Math.min(raw.length, n), dpr);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, n * 42);
      gl.uniform1f(uSize, 3 * dpr);
      gl.uniform4f(uColor, 0.45, 0.8, 1, 0.95);
      gl.drawArrays(gl.POINTS, 0, n * 21);
    }
    gl.disable(gl.BLEND);
  };
  draw.dispose = () => { gl.deleteProgram(prog); gl.deleteVertexArray(vao); gl.deleteBuffer(buf); gl.deleteBuffer(idx); };
  return draw;
}
