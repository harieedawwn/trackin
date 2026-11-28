export interface GLInfo { gl: WebGL2RenderingContext; maxTexture: number; floatRender: boolean; }

export function createGL(canvas: HTMLCanvasElement): GLInfo | null {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, premultipliedAlpha: false, powerPreference: 'high-performance' });
  if (!gl) return null;
  return {
    gl,
    maxTexture: gl.getParameter(gl.MAX_TEXTURE_SIZE) as number,
    floatRender: !!gl.getExtension('EXT_color_buffer_float'),
  };
}

export function resizeCanvas(canvas: HTMLCanvasElement, maxDpr = 2): { w: number; h: number; dpr: number } {
  const dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
  const w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  return { w, h, dpr };
}
