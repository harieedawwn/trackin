import { createCamera } from '../camera/camera';
import { coverFit } from '../camera/cover-fit';
import { createFrameSource } from '../camera/frame-source';
import { resizeCanvas } from '../gl/context';
import { createVideoTexture } from '../gl/video-texture';
import { createVideoPass } from '../gl/video-pass';
import { createSkeletonOverlay } from './skeleton-overlay';
import { createRunMetrics, METRICS } from './run-metrics';
import type { CamPref } from '../camera/plan';
import type { EffectHand } from '../effects/types';
import { createPipeline, type PipelineHand } from '../tracking/pipeline';
import { createRecorder } from '../tracking/recorder';
import { createDriver } from './tracking-driver';
import { createBlurGuard, createLumaProbe, type BlurGuard } from '../camera/exposure';
import { BLUR } from '../camera/params';
import { createDebugPanel } from './debug-panel';
import { createGestureGate } from '../gestures/gate';
import { FIRE_RUN } from './params';
import { S } from './strings';
import { fireLevel, type Stage } from './stage';
import { settings } from './settings';
import { audio } from '../audio';

const $ = (id: string) => document.getElementById(id)!;
/** Mean raw <-> filtered distance of one hand over its 21 landmarks, in hand sizes. */
const trailError = (h: PipelineHand) => {
  let sum = 0;
  for (let k = 0; k < 21; k++) sum += Math.hypot(h.screen[k * 3] - h.rawScreen[k * 3], h.screen[k * 3 + 1] - h.rawScreen[k * 3 + 1]);
  return sum / 21 / Math.max(1, h.scalePx);
};

/** Hand coordinates are CSS px of the display; effects work in canvas px. */
const scaleHand = (x: EffectHand, k: number): EffectHand => ({
  id: x.id, scalePx: x.scalePx * k, seg: x.seg.map((v) => v * k) as EffectHand['seg'],
  ring: x.ring ? Array.from(x.ring, (v) => v * k) : undefined,
  tip: x.tip ? [x.tip[0] * k, x.tip[1] * k] : undefined, vel: x.vel ? [x.vel[0] * k, x.vel[1] * k] : undefined,
});

interface Synced { slot: number; hands: PipelineHand[]; t: number; captureMs: number; vw: number; vh: number }

/**
 * Frame sync: the driver uploads camera frame N into a texture slot and delivers its landmarks
 * together; the sink stores {slot, hands} as ONE object. The rAF loop only draws that stored pair,
 * so landmarks of frame N are never drawn over video frame N+k (worker mode keeps the VideoFrame
 * until its result arrives, then uploads it). The next upload targets the other slot.
 */
export async function startRun(stage: Stage, video: HTMLVideoElement, onProgress: (f: number) => void) {
  const { gl, canvas, gov } = stage;

  const cam = createCamera(video);
  const vtex = createVideoTexture(gl);
  const drawVideo = createVideoPass(gl);
  const drawSkeleton = createSkeletonOverlay(gl);
  const m = createRunMetrics();
  const pipeline = createPipeline();
  const recorder = createRecorder();
  let synced: Synced | null = null;
  let hands: EffectHand[] = [];

  // Same event path as the lab pointer: gestures -> active effect (+ audio). Only the active effect's gesture runs.
  const gesture = createGestureGate((e) => {
    // Blow positions are CSS px like the hands; the effect works in canvas px.
    const k = canvas.width / Math.max(1, canvas.clientWidth);
    const ev = e.type === 'blow' ? { ...e, pos: [e.pos[0] * k, e.pos[1] * k] as [number, number], vel: [e.vel[0] * k, e.vel[1] * k] as [number, number], ringRadius: e.ringRadius * k } : e;
    stage.fx.onGesture(ev); audio.onGesture(ev);
  }, stage.fx.gesture);
  const offSwitch = stage.onSwitch(() => gesture.reset(), () => { gesture.set(stage.fx.gesture); hands = []; });
  pipeline.setPreset(settings.smoothPreset());
  let lastNow = 0;
  let panel: ReturnType<typeof createDebugPanel> | null = null;

  const driver = createDriver(video, vtex, (slot, raw, t, meta) => {
    m.track.tick();
    m.upload.push(meta.uploadMs); m.infer.push(meta.inferMs);
    gov.inference(meta.inferMs, stage.fx.awake, performance.now());
    const p0 = performance.now();
    const sw = canvas.clientWidth, sh = canvas.clientHeight;
    // Mapped with the size of the frame that was inferred (worker: VideoFrame display size), not the live element size.
    const fit = coverFit(meta.vw, meta.vh, sw, sh, cam.mirror);
    const out = pipeline.process(raw, fit, sw, sh, t);
    synced = { slot, hands: out.hands, t, captureMs: meta.captureMs, vw: meta.vw, vh: meta.vh };
    hands = gesture.update(out.hands, t);
    m.pipeline.push(performance.now() - p0);
    if (pipeline.fastLost()) m.lostFast.tick();
    const live = out.hands.filter((h) => !h.coasting);
    if (live.length) m.trail.push(live.reduce((a, h) => a + trailError(h), 0) / live.length);
    if (recorder.active) {
      const done = recorder.push(t, out.hands);
      panel?.recordProgress(recorder.progress(t));
      if (done) panel?.recordDone();
    }
  }, { wantReacquire: () => pipeline.fastLost() });
  driver.setReacquire(settings.get().reacquire === 'on');
  await driver.init(onProgress); // throws -> model error screen
  await cam.start(settings.get().camera, settings.get().camPref);

  // T4: short-shutter guard, re-created for every camera track; the probe runs about once a second.
  let blur: BlurGuard | null = null;
  const luma = createLumaProbe();
  let frameNo = 0;
  const setupBlur = () => {
    const tr = cam.track;
    blur = tr ? createBlurGuard(tr) : null;
    if (blur) void blur.enable(settings.get().blur === 'auto');
  };
  setupBlur();

  const frames = createFrameSource(video, (mediaTimeMs, info) => {
    m.cam.tick(); m.setAgeSource(info.source); driver.frame(mediaTimeMs, info.captureMs);
    if (blur && blur.state !== 'off' && ++frameNo % BLUR.probeEveryFrames === 0) void blur.tick(luma(video), performance.now());
  });

  panel = createDebugPanel($('debug'), {
    setPreset: (p) => pipeline.setPreset(p),
    setMode: (mo) => { void driver.setMode(mo).then(() => { if (mo === 'auto') void driver.rebench(benchKey()); }); },
    getMetrics: () => JSON.stringify(m.snapshot(extra())),
    getCamPref: () => settings.get().camPref,
    setCamPref: (p: CamPref) => { settings.set('camPref', p); void restartCamera(); },
    startRecord: () => recorder.start({ mode: driver.active, preset: pipeline.preset, ua: navigator.userAgent }),
    getRecording: () => (recorder.size ? recorder.toJSON() : null),
    getBlur: () => settings.get().blur,
    setBlur: (v) => { settings.set('blur', v); void blur?.enable(v === 'auto'); },
    getReacquire: () => settings.get().reacquire,
    setReacquire: (v) => { settings.set('reacquire', v); driver.setReacquire(v === 'on'); },
  });

  const benchKey = () => `${cam.info.facing}|${cam.info.pref}|${cam.info.width}x${cam.info.height}@${Math.round(cam.info.fps)}`;
  const extra = () => ({
    inference: driver.active, mode: driver.mode, bench: driver.benchNote, delegate: driver.delegate, tier: gov.tier,
    blur: { state: blur?.state ?? 'unsupported', shutterMs: blur?.shutterMs ?? 0 }, reacquire: { on: settings.get().reacquire === 'on', ...driver.reacq },
    camera: { ...cam.info }, lagFrames: +driver.lag.toFixed(1), videoFrames: `${driver.live}/${driver.maxLive}`, ua: navigator.userAgent,
  });
  async function restartCamera(f?: 'user' | 'environment') {
    await cam.start(f ?? cam.info.facing, settings.get().camPref);
    setupBlur();
    synced = null; hands = []; gesture.reset(); pipeline.reset();
    void driver.rebench(benchKey());
  }
  let raf = 0, running = false, dead = false, lastBenchLog = 0;
  const statsEl = document.getElementById('stats')!;
  let lastStats = 0;

  const loop = (now: number) => {
    if (!running) return;
    raf = requestAnimationFrame(loop);
    m.render.tick();
    const r0 = performance.now();
    const { w, h, dpr } = resizeCanvas(canvas, FIRE_RUN.dprMax);
    gl.viewport(0, 0, w, h);
    const dt = lastNow ? Math.min(0.1, (now - lastNow) / 1000) : 1 / 60;
    const fx = stage.current(now);
    if (lastNow && fx.awake) gov.frame(now - lastNow, now);
    lastNow = now;
    if (synced) {
      // Re-fit each frame for rotation/resize; landmarks were mapped with the fit of their own frame.
      const fit = coverFit(synced.vw, synced.vh, canvas.clientWidth, canvas.clientHeight, cam.mirror);
      const tex = vtex.get(synced.slot);
      const k = w / canvas.clientWidth;
      const eh = fx === stage.fx ? hands.map((x) => scaleHand(x, k)) : [];
      fx.step(dt, { t: now, width: w, height: h, hands: eh });
      if (fx.awake) fx.render({ fbo: null, width: w, height: h, scene: { tex, fit } });
      else drawVideo(tex, fit);
      const dbg = gesture.debug();
      const open = dbg.length ? Math.max(...dbg.map((d) => d.openness)) : 0;
      audio.level(fx.awake ? fireLevel(fx) * (0.3 + 0.7 * open) : 0);
      if ('takePops' in fx) audio.pops((fx as { takePops(): number }).takePops());
      const dbgOpen = !$('debug-wrap').hidden;
      if (settings.get().skeleton || dbgOpen) drawSkeleton(synced.hands.map((x) => x.screen), w, h, dpr, dbgOpen ? synced.hands.map((x) => x.rawScreen) : undefined);
      m.age.push(performance.now() - synced.captureMs);
      m.draw.push(performance.now() - r0);
    }
    if (METRICS.bench && now - lastBenchLog > METRICS.logEveryMs) { lastBenchLog = now; console.log(JSON.stringify(m.snapshot(extra()))); }
    if (now - lastStats > 250) {
      lastStats = now;
      const i = cam.info, st = S.stats;
      statsEl.textContent =
        `${st.camera} ${m.cam.value.toFixed(0)} fps\n${st.tracking} ${m.track.value.toFixed(0)} fps\n${st.render} ${m.render.value.toFixed(0)} fps\n` +
        `${st.inference} ${driver.inferMs.toFixed(1)} ms\n${st.delegate} ${driver.delegate}\n${st.resolution} ${i.width}×${i.height} @${i.fps.toFixed(0)} (${i.via}, ${i.pref === 'smooth' ? st.smooth : st.sharp})\n` +
        `${st.mode} ${driver.active}${driver.note ? ' (' + driver.note + ')' : ''}  ${st.lag} ${driver.lag.toFixed(1)}  ${st.frames} ${driver.live}/${driver.maxLive}\n` +
        `${st.bench} ${driver.benchNote || '-'}\n${S.debug.blur} ${S.debug.blurState[blur?.state ?? 'unsupported']}${blur?.shutterMs ? ' ' + blur.shutterMs.toFixed(1) + ' ms' : ''}\n` +
        `${S.debug.reacquire} ${settings.get().reacquire === 'on' ? `${driver.reacq.hits}/${driver.reacq.tries} · ${S.debug.reacquireMs} ${driver.reacq.ms.toFixed(1)} ms` : S.debug.reacquireOpts.off} · ${S.debug.lostMoving} ${m.lostFast.value.toFixed(1)}/s\n${m.text({})}`;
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
  const resumeAll = async () => { if (!cam.active) { await cam.start(); setupBlur(); } resume(); };

  window.Boot?.onPause(() => { if (!dead) void pause(); });
  window.Boot?.onResume(() => { if (!dead) void resumeAll(); });
  resume();
  void driver.bench(benchKey()); // auto mode: measure main vs worker once the camera runs

  return {
    canSwitch: cam.hasMultiple(),
    get facing() { return cam.info.facing; },
    async switchCamera() { await restartCamera(cam.info.facing === 'user' ? 'environment' : 'user'); },
    async setFacing(f: 'user' | 'environment') { if (cam.info.facing !== f) await restartCamera(f); },
    setSmooth() { pipeline.setPreset(settings.smoothPreset()); },
    /** Stops camera, inference and the loop (back to demo mode). Safe to call twice. */
    async stop() { offSwitch(); dead = true; running = false; frames.stop(); cancelAnimationFrame(raf); cam.stop(); gesture.reset(); audio.level(0); },
    resumeLoop: () => { void resumeAll(); },
  };
}
