// GPU capability detection for float render targets (after WebGL-Fluid-Simulation getSupportedFormat, MIT).
export interface Fmt { internal: number; format: number; type: number }
export interface Caps {
  halfFloat: boolean;
  floatRender: boolean;
  rgba16: Fmt | null; rg16: Fmt | null; r16: Fmt | null;
  /** Best format for exact-precision state (particles): RGBA32F if renderable, else RGBA16F. */
  state: Fmt | null;
  maxTexture: number;
}

function renderable(gl: WebGL2RenderingContext, f: Fmt): boolean {
  const t = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texImage2D(gl.TEXTURE_2D, 0, f.internal, 4, 4, 0, f.format, f.type, null);
  const fb = gl.createFramebuffer()!;
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
  const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.deleteFramebuffer(fb); gl.deleteTexture(t);
  return ok;
}

/** R16F -> RG16F -> RGBA16F fallback chain. */
function supported(gl: WebGL2RenderingContext, f: Fmt): Fmt | null {
  if (renderable(gl, f)) return f;
  if (f.internal === gl.R16F) return supported(gl, { internal: gl.RG16F, format: gl.RG, type: f.type });
  if (f.internal === gl.RG16F) return supported(gl, { internal: gl.RGBA16F, format: gl.RGBA, type: f.type });
  return null;
}

export function detectCaps(gl: WebGL2RenderingContext): Caps {
  const floatRender = !!gl.getExtension('EXT_color_buffer_float');
  const halfExt = !!gl.getExtension('EXT_color_buffer_half_float');
  const T = gl.HALF_FLOAT;
  const rgba16 = supported(gl, { internal: gl.RGBA16F, format: gl.RGBA, type: T });
  const rg16 = supported(gl, { internal: gl.RG16F, format: gl.RG, type: T });
  const r16 = supported(gl, { internal: gl.R16F, format: gl.RED, type: T });
  const f32: Fmt = { internal: gl.RGBA32F, format: gl.RGBA, type: gl.FLOAT };
  const state = floatRender && renderable(gl, f32) ? f32 : rgba16;
  return {
    halfFloat: (floatRender || halfExt) && !!rgba16,
    floatRender, rgba16, rg16, r16, state,
    maxTexture: gl.getParameter(gl.MAX_TEXTURE_SIZE) as number,
  };
}
