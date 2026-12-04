// Two texture slots. The slot being uploaded is never the slot being drawn.
export function createVideoTexture(gl: WebGL2RenderingContext) {
  const tex: WebGLTexture[] = [0, 1].map(() => {
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  });
  let writeSlot = 0;
  // Size is tracked PER SLOT: each texture needs its own texImage2D allocation before
  // texSubImage2D works. A shared size left slot 1 unallocated -> every other frame black.
  const size = [[0, 0], [0, 0]];

  return {
    /** Uploads a video element or VideoFrame into the write slot; returns that slot index. */
    upload(video: TexImageSource, vw: number, vh: number): number {
      const slot = writeSlot;
      gl.bindTexture(gl.TEXTURE_2D, tex[slot]);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      if (size[slot][0] !== vw || size[slot][1] !== vh) {
        size[slot][0] = vw; size[slot][1] = vh;
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);
      } else {
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, video);
      }
      writeSlot = 1 - writeSlot;
      return slot;
    },
    get(slot: number) { return tex[slot]; },
    dispose() { tex.forEach((t) => gl.deleteTexture(t)); },
  };
}
