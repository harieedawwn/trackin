import { createCamera } from '../camera/camera';
import { coverFit } from '../camera/cover-fit';
import { createFrameSource } from '../camera/frame-source';
import { createGL, resizeCanvas } from '../gl/context';
import { createVideoTexture } from '../gl/video-texture';
import { createVideoPass } from '../gl/video-pass';
import { createSkeletonOverlay } from './skeleton-overlay';
import { createRate } from '../core/stats';
import { createPipeline, type PipelineHand } from '../tracking/pipeline';
import { createRecorder } from '../tracking/recorder';
import { createDriver } from './tracking-driver';
import { createDebugPanel } from './debug-panel';
import { S } from './strings';

const $ = (id: string) => document.getElementById(id)!;

interface Synced { slot: number; hands: PipelineHand[]; t: number }

/**
 * Frame sync: the driver uploads camera frame N into a texture slot and delivers its landmarks
 * together; the sink stores {slot, hands} as ONE object. The rAF loop only draws that stored pair,
 * so landmarks of frame N are never drawn over video frame N+k (worker mode keeps the VideoFrame
 * until its result arrives, then uploads it). The next upload targets the other slot.
 */
export async function startRun(canvas: HTMLCanvasElement, video: HTMLVideoElement, onProgress: (f: number) => void) {
  const g = createGL(canvas);
  if (!g) throw Object.assign(new Error('webgl2'), { kind: 'nowebgl' });
  const { gl } = g;
  window.Boot?.watchCanvas(canvas);

  const cam = createCamera(video);
  const vtex = createVideoTexture(gl);
  const drawVideo = createVideoPass(gl);
  const drawSkeleton = createSkeletonOverlay(gl);
  const camFps = createRate(), trackFps = createRate(), renderFps = createRate();
  const pipeline = createPipeline();
  const recorder = createRecorder();
  let synced: Synced | null = null;
  let panel: ReturnType<typeof createDebugPanel> | null = null;

  const driver = createDriver(video, vtex, (slot, raw, t) => {
    trackFps.tick();
    const sw = canvas.clientWidth, sh = canvas.clientHeight;
    const fit = coverFit(video.videoWidth, video.videoHeight, sw, sh, cam.mirror);
    const out = pipeline.process(raw, fit, sw, sh, t);
    synced = { slot, hands: out.hands, t };
    if (recorder.active) {
      const done = recorder.push(t, out.hands);
      panel?.recordProgress(recorder.progress(t));
      if (done) panel?.recordDone();
    }
  });
  await driver.init(onProgress); // throws -> model error screen
  await cam.start();

  const frames = createFrameSource(video, (mediaTimeMs) => { camFps.tick(); driver.frame(mediaTimeMs); });

  panel = createDebugPanel($('debug'), {
    setPreset: (p) => pipeline.setPreset(p),
    setMode: (m) => { void driver.setMode(m); },
    startRecord: () => recorder.start({ mode: driver.active, preset: pipeline.preset, ua: navigator.userAgent }),
    getRecording: () => (recorder.size ? recorder.toJSON() : null),
  });
  const dbgBtn = $('dbg-toggle');
  dbgBtn.textContent = S.debug.toggle;
  dbgBtn.onclick = () => { $('debug').hidden = !$('debug').hidden; };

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
      drawSkeleton(synced.hands.map((x) => x.screen), w, h, dpr);
    }
    if (now - lastStats > 250) {
      lastStats = now;
      const i = cam.info, s = S.stats;
      statsEl.textContent =
        `${s.camera} ${camFps.value.toFixed(0)} fps\n${s.tracking} ${trackFps.value.toFixed(0)} fps\n${s.render} ${renderFps.value.toFixed(0)} fps\n` +
        `${s.inference} ${driver.inferMs.toFixed(1)} ms\n${s.delegate} ${driver.delegate}\n${s.resolution} ${i.width}×${i.height}\n` +
        `${s.mode} ${driver.active}${driver.note ? ' (' + driver.note + ')' : ''}  ${s.lag} ${driver.lag.toFixed(1)}  ${s.frames} ${driver.live}/${driver.maxLive}`;
      if (!$('debug').hidden) panel?.showMeasures(synced?.hands ?? []);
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
    async switchCamera() { await cam.toggle(); synced = null; pipeline.reset(); },
  };
}
