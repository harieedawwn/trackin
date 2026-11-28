import { createCamera } from '../camera/camera';
import { coverFit } from '../camera/cover-fit';
import { createFrameSource } from '../camera/frame-source';
import { resizeCanvas } from '../gl/context';
import { createVideoTexture } from '../gl/video-texture';
import { createVideoPass } from '../gl/video-pass';
import { createSkeletonOverlay } from './skeleton-overlay';
import { createRate } from '../core/stats';
import type { EffectHand } from '../effects/types';
import { createPipeline, type PipelineHand } from '../tracking/pipeline';
import { createRecorder } from '../tracking/recorder';
import { createDriver } from './tracking-driver';
import { createDebugPanel } from './debug-panel';
import { createPinchGesture } from '../gestures/hub';
import { FIRE_RUN } from './params';
import { S } from './strings';
import type { Stage } from './stage';
import { settings } from './settings';
import { audio } from '../audio';
import type { GestureEvent } from '../effects/types';

const $ = (id: string) => document.getElementById(id)!;

interface Synced { slot: number; hands: PipelineHand[]; t: number }

/**
 * Frame sync: the driver uploads camera frame N into a texture slot and delivers its landmarks
 * together; the sink stores {slot, hands} as ONE object. The rAF loop only draws that stored pair,
 * so landmarks of frame N are never drawn over video frame N+k (worker mode keeps the VideoFrame
 * until its result arrives, then uploads it). The next upload targets the other slot.
 */
export interface RunHooks {
  /** Per drawn frame: peak temperature (K, 0 = none), openness of the primary hand, hands burning, hands seen. */
  frame(now: number, peakK: number, open: number, burning: number, seen: number): void;
  onGesture(e: GestureEvent): void;
}

export async function startRun(stage: Stage, video: HTMLVideoElement, onProgress: (f: number) => void, hooks: RunHooks) {
  const { gl, canvas, fx, gov } = stage;

  const cam = createCamera(video);
  const vtex = createVideoTexture(gl);
  const drawVideo = createVideoPass(gl);
  const drawSkeleton = createSkeletonOverlay(gl);
  const camFps = createRate(), trackFps = createRate(), renderFps = createRate();
  const pipeline = createPipeline();
  const recorder = createRecorder();
  let synced: Synced | null = null;
  let hands: EffectHand[] = [];

  // Same event path as the lab pointer: gestures -> fx.onGesture (+ audio + HUD).
  const gesture = createPinchGesture((e) => { fx.onGesture(e); audio.onGesture(e); hooks.onGesture(e); });
  pipeline.setPreset(settings.smoothPreset());
  let lastNow = 0;
  let panel: ReturnType<typeof createDebugPanel> | null = null;

  const driver = createDriver(video, vtex, (slot, raw, t) => {
    trackFps.tick();
    const sw = canvas.clientWidth, sh = canvas.clientHeight;
    const fit = coverFit(video.videoWidth, video.videoHeight, sw, sh, cam.mirror);
    const out = pipeline.process(raw, fit, sw, sh, t);
    synced = { slot, hands: out.hands, t };
    hands = gesture.update(out.hands, t);
    if (recorder.active) {
      const done = recorder.push(t, out.hands);
      panel?.recordProgress(recorder.progress(t));
      if (done) panel?.recordDone();
    }
  });
  await driver.init(onProgress); // throws -> model error screen
  await cam.start(settings.get().camera);

  const frames = createFrameSource(video, (mediaTimeMs) => { camFps.tick(); driver.frame(mediaTimeMs); });

  panel = createDebugPanel($('debug'), {
    setPreset: (p) => pipeline.setPreset(p),
    setMode: (m) => { void driver.setMode(m); },
    startRecord: () => recorder.start({ mode: driver.active, preset: pipeline.preset, ua: navigator.userAgent }),
    getRecording: () => (recorder.size ? recorder.toJSON() : null),
  });

  let raf = 0, running = false, dead = false;
  const statsEl = document.getElementById('stats')!;
  let lastStats = 0;

  const loop = (now: number) => {
    if (!running) return;
    raf = requestAnimationFrame(loop);
    renderFps.tick();
    const { w, h, dpr } = resizeCanvas(canvas, FIRE_RUN.dprMax);
    gl.viewport(0, 0, w, h);
    const dt = lastNow ? Math.min(0.1, (now - lastNow) / 1000) : 1 / 60;
    if (lastNow && fx.awake) gov.frame(now - lastNow, now);
    lastNow = now;
    if (synced) {
      // Re-fit each frame for rotation/resize; landmarks were mapped with the fit of their own frame.
      const fit = coverFit(video.videoWidth, video.videoHeight, canvas.clientWidth, canvas.clientHeight, cam.mirror);
      const tex = vtex.get(synced.slot);
      // Hand coordinates are in CSS px of the display; the fire works in canvas px.
      const k = w / canvas.clientWidth;
      const eh = hands.map((x) => ({ id: x.id, scalePx: x.scalePx * k, seg: x.seg.map((v) => v * k) as EffectHand['seg'] }));
      fx.step(dt, { t: now, width: w, height: h, hands: eh });
      if (fx.awake) fx.render({ fbo: null, width: w, height: h, scene: { tex, fit } });
      else drawVideo(tex, fit);
      const dbg = gesture.debug();
      const open = dbg.length ? Math.max(...dbg.map((d) => d.openness)) : 0;
      const burning = dbg.filter((d) => d.state === 'burning' || d.state === 'igniting').length;
      audio.level(fx.awake ? Math.min(1, fx.peakK / 2000) * (0.3 + 0.7 * open) : 0);
      hooks.frame(now, fx.peakK, open, burning, synced.hands.length);
      if (settings.get().skeleton) drawSkeleton(synced.hands.map((x) => x.screen), w, h, dpr);
    }
    if (now - lastStats > 250) {
      lastStats = now;
      const i = cam.info, s = S.stats;
      statsEl.textContent =
        `${s.camera} ${camFps.value.toFixed(0)} fps\n${s.tracking} ${trackFps.value.toFixed(0)} fps\n${s.render} ${renderFps.value.toFixed(0)} fps\n` +
        `${s.inference} ${driver.inferMs.toFixed(1)} ms\n${s.delegate} ${driver.delegate}\n${s.resolution} ${i.width}×${i.height}\n` +
        `${s.mode} ${driver.active}${driver.note ? ' (' + driver.note + ')' : ''}  ${s.lag} ${driver.lag.toFixed(1)}  ${s.frames} ${driver.live}/${driver.maxLive}`;
      if (!$('debug-wrap').hidden) panel?.showMeasures(synced?.hands ?? [], gesture.debug());
    }
  };

  function resume() {
    if (running) return;
    running = true;
    frames.start();
    raf = requestAnimationFrame(loop);
  }
  async function pause() {
    running = false; lastNow = 0; gesture.reset(); audio.suspend();
    frames.stop();
    cancelAnimationFrame(raf);
    cam.stop();
  }
  const resumeAll = async () => { if (!cam.active) await cam.start(); resume(); };

  window.Boot?.onPause(() => { if (!dead) void pause(); });
  window.Boot?.onResume(() => { if (!dead) void resumeAll(); });
  resume();

  return {
    canSwitch: cam.hasMultiple(),
    get facing() { return cam.info.facing; },
    async switchCamera() { await cam.toggle(); synced = null; hands = []; gesture.reset(); pipeline.reset(); },
    async setFacing(f: 'user' | 'environment') { if (cam.info.facing !== f) { await cam.start(f); synced = null; hands = []; gesture.reset(); pipeline.reset(); } },
    setSmooth() { pipeline.setPreset(settings.smoothPreset()); },
    /** Stops camera, inference and the loop (back to demo mode). Safe to call twice. */
    async stop() { dead = true; running = false; frames.stop(); cancelAnimationFrame(raf); cam.stop(); gesture.reset(); audio.level(0); },
    resumeLoop: () => { void resumeAll(); },
  };
}
