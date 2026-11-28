import { createCamera } from '../camera/camera';
import { coverFit, mapPoint, type CoverFit } from '../camera/cover-fit';
import { createFrameSource } from '../camera/frame-source';
import { createGL, resizeCanvas } from '../gl/context';
import { createVideoTexture } from '../gl/video-texture';
import { createVideoPass } from '../gl/video-pass';
import { createSkeletonOverlay } from './skeleton-overlay';
import { createRate } from '../core/stats';
import { createMonotonic } from '../tracking/timestamp';
import { trackers } from '../tracking/registry';
import { S } from './strings';

interface Synced { slot: number; hands: Float32Array[]; fit: CoverFit; t: number }

/**
 * Frame sync: the rVFC callback uploads camera frame N into a texture slot, runs inference
 * on that same frame, and stores {slot, hands} as ONE object. The rAF loop only ever draws
 * the latest stored pair, so landmarks of frame N are never drawn over video frame N+k.
 * The slot being written next is the other one, so the slot we draw is never overwritten mid-draw.
 */
export async function startRun(canvas: HTMLCanvasElement, video: HTMLVideoElement, onProgress: (f: number) => void) {
  const g = createGL(canvas);
  if (!g) throw Object.assign(new Error('webgl2'), { kind: 'nowebgl' });
  const { gl } = g;
  window.Boot?.watchCanvas(canvas);

  const tracker = trackers.hand();
  await tracker.init(onProgress); // throws -> model error screen

  const cam = createCamera(video);
  await cam.start();

  const vtex = createVideoTexture(gl);
  const drawVideo = createVideoPass(gl);
  const drawSkeleton = createSkeletonOverlay(gl);
  const mono = createMonotonic();
  const camFps = createRate(), trackFps = createRate(), renderFps = createRate();
  let inferMs = 0;
  let synced: Synced | null = null;

  const frames = createFrameSource(video, (mediaTimeMs) => {
    camFps.tick();
    const slot = vtex.upload(video);
    const t0 = performance.now();
    const raw = tracker.process(video, mono(mediaTimeMs));
    inferMs = inferMs * 0.8 + (performance.now() - t0) * 0.2;
    trackFps.tick();
    const fit = coverFit(video.videoWidth, video.videoHeight, canvas.clientWidth, canvas.clientHeight, cam.mirror);
    const hands = raw.map((h) => {
      const out = new Float32Array(63);
      for (let k = 0; k < 21; k++) {
        const [x, y] = mapPoint(fit, h.landmarks[k * 3], h.landmarks[k * 3 + 1]);
        out[k * 3] = x; out[k * 3 + 1] = y; out[k * 3 + 2] = h.landmarks[k * 3 + 2];
      }
      return out;
    });
    synced = { slot, hands, fit, t: mediaTimeMs };
  });

  let raf = 0, running = false;
  const statsEl = document.getElementById('stats')!;
  let lastStats = 0;

  const loop = (now: number) => {
    if (!running) return;
    raf = requestAnimationFrame(loop);
    renderFps.tick();
    const { w, h, dpr } = resizeCanvas(canvas);
    gl.viewport(0, 0, w, h);
    if (synced) {
      // Re-fit each frame for rotation/resize; landmarks were mapped with the fit of their own frame.
      const fit = coverFit(video.videoWidth, video.videoHeight, canvas.clientWidth, canvas.clientHeight, cam.mirror);
      drawVideo(vtex.get(synced.slot), fit);
      drawSkeleton(synced.hands, w, h, dpr);
    }
    if (now - lastStats > 250) {
      lastStats = now;
      const i = cam.info, s = S.stats;
      statsEl.textContent =
        `${s.camera} ${camFps.value.toFixed(0)} fps\n${s.tracking} ${trackFps.value.toFixed(0)} fps\n${s.render} ${renderFps.value.toFixed(0)} fps\n` +
        `${s.inference} ${inferMs.toFixed(1)} ms\n${s.delegate} ${tracker.delegate}\n${s.resolution} ${i.width}×${i.height}`;
    }
  };

  function resume() {
    if (running) return;
    running = true;
    frames.start();
    raf = requestAnimationFrame(loop);
  }
  async function pause() {
    running = false;
    frames.stop();
    cancelAnimationFrame(raf);
    cam.stop();
  }
  const resumeAll = async () => { if (!cam.active) await cam.start(); resume(); };

  window.Boot?.onPause(() => { void pause(); });
  window.Boot?.onResume(() => { void resumeAll(); });
  resume();

  return {
    canSwitch: cam.hasMultiple(),
    async switchCamera() { await cam.toggle(); synced = null; },
  };
}
