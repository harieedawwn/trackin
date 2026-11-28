import { describe, it, expect } from 'vitest';
import { createVideoTexture } from '../src/gl/video-texture';

// Regression: both ping-pong slots must be allocated with texImage2D before texSubImage2D,
// otherwise every other camera frame renders black (flicker).
describe('video texture slots', () => {
  it('allocates each slot before sub-uploading into it', () => {
    let bound: unknown = null;
    const allocated = new Set<unknown>();
    const errors: string[] = [];
    const gl = {
      TEXTURE_2D: 1, RGBA: 2, UNSIGNED_BYTE: 3, TEXTURE_MIN_FILTER: 4, TEXTURE_MAG_FILTER: 5, LINEAR: 6,
      TEXTURE_WRAP_S: 7, TEXTURE_WRAP_T: 8, CLAMP_TO_EDGE: 9, UNPACK_FLIP_Y_WEBGL: 10,
      createTexture: () => ({}),
      bindTexture: (_: number, t: unknown) => { bound = t; },
      texParameteri: () => {}, pixelStorei: () => {},
      texImage2D: () => { allocated.add(bound); },
      texSubImage2D: () => { if (!allocated.has(bound)) errors.push('sub-upload into unallocated slot'); },
    } as unknown as WebGL2RenderingContext;
    const vt = createVideoTexture(gl);
    const src = {} as TexImageSource;
    for (let i = 0; i < 6; i++) vt.upload(src, 640, 480);
    vt.upload(src, 1280, 720); vt.upload(src, 1280, 720); vt.upload(src, 1280, 720);
    expect(errors).toEqual([]);
  });
});
