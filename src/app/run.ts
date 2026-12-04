import { createCamera, type MirrorMode, type StartCameraOpts } from '../camera/camera';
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
import { maxCanvasDpr } from './params';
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
  id: x.id,
  scalePx: x.scalePx * k,
  seg: [x.seg[0] * k, x.seg[1] * k, x.seg[2] * k, x.seg[3] * k],
});

interface Synced { slot: number; hands: PipelineHand[]; t: number; captureMs: number; vw: number; vh: number }

/**
 * Frame sync: the driver uploads camera frame N into a texture slot and delivers its landmarks
 * together; the sink stores {slot, hands} as ONE object. The rAF loop only draws that stored pair,
 * so landmarks of frame N are never drawn over video frame N+k (worker mode keeps the VideoFrame
 * until its result arrives, then uploads it). The next upload targets the other slot.
 */
export async function startRun(
  stage: Stage,
  video: HTMLVideoElement,
  onProgress: (f: number) => void,
  initialCam?: StartCameraOpts,
) {
  const { gl, canvas, gov } = stage;

  const cam = createCamera(video);
  cam.setMirrorMode(settings.get().mirror);
  const vtex = createVideoTexture(gl);
  const drawVideo = createVideoPass(gl);
  const drawSkeleton = createSkeletonOverlay(gl);
  const m = createRunMetrics();
  const pipeline = createPipeline();
  const recorder = createRecorder();
  let synced: Synced | null = null;
  let lastDrawn: Synced | null = null;
  let lastW = 0, lastH = 0;
  let hands: EffectHand[] = [];

  const gesture = createGestureGate((e) => {
    stage.fx.onGesture(e);
    audio.onGesture(e);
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
    const sw = Math.max(1, canvas.clientWidth), sh = Math.max(1, canvas.clientHeight);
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

  try {
    await driver.init(onProgress);
    const cur = settings.get();
    await cam.start({
      facing: initialCam?.facing ?? cur.camera,
      deviceId: initialCam?.deviceId !== undefined ? initialCam.deviceId : cur.cameraId || undefined,
      pref: initialCam?.pref ?? cur.camPref,
      promptNew: initialCam?.promptNew,
    });
    if (cam.info.deviceId) settings.set('cameraId', cam.info.deviceId);
  } catch (e) {
    cam.stop();
    driver.dispose();
    vtex.dispose();
    drawVideo.dispose();
    drawSkeleton.dispose();
    offSwitch();
    throw e;
  }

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
    setCamPref: (p: CamPref) => { settings.set('camPref', p); void restartCamera({ pref: p }); },
    startRecord: () => recorder.start({ mode: driver.active, preset: pipeline.preset, ua: navigator.userAgent }),
    getRecording: () => (recorder.size ? recorder.toJSON() : null),
    getBlur: () => settings.get().blur,
    setBlur: (v) => { settings.set('blur', v); void blur?.enable(v === 'auto'); },
    getReacquire: () => settings.get().reacquire,
    setReacquire: (v) => { settings.set('reacquire', v); driver.setReacquire(v === 'on'); },
  });

  const benchKey = () => `${cam.info.deviceId || cam.info.facing}|${cam.info.pref}|${cam.info.width}x${cam.info.height}@${Math.round(cam.info.fps)}`;
  const extra = () => ({
    inference: driver.active, mode: driver.mode, bench: driver.benchNote, delegate: driver.delegate, tier: gov.tier,
    blur: { state: blur?.state ?? 'unsupported', shutterMs: blur?.shutterMs ?? 0 }, reacquire: { on: settings.get().reacquire === 'on', ...driver.reacq },
    camera: { ...cam.info }, lagFrames: +driver.lag.toFixed(1), videoFrames: `${driver.live}/${driver.maxLive}`, ua: navigator.userAgent,
  });

  async function restartCamera(opts: StartCameraOpts = {}) {
    frames.stop();
    driver.flush();
    synced = null; lastDrawn = null; hands = []; gesture.reset(); pipeline.reset();
    await cam.start({
      facing: opts.facing ?? cam.info.facing,
      deviceId: opts.deviceId,
      pref: opts.pref ?? settings.get().camPref,
      promptNew: opts.promptNew,
    });
    if (cam.info.deviceId) settings.set('cameraId', cam.info.deviceId);
    settings.set('camera', cam.info.facing);
    setupBlur();
    if (running && !dead) frames.start();
    void driver.rebench(benchKey());
  }

  let raf = 0, running = false, dead = false, lastBenchLog = 0;
  const statsEl = document.getElementById('stats')!;
  let lastStats = 0;

  const loop = (now: number) => {
    if (!running) return;
    raf = requestAnimationFrame(loop);
    if (stage.lost) return;
    m.render.tick();
    const r0 = performance.now();
    const { w, h, dpr } = resizeCanvas(canvas, maxCanvasDpr());
    const resized = w !== lastW || h !== lastH;
    lastW = w; lastH = h;
    const dt = lastNow ? Math.min(0.1, (now - lastNow) / 1000) : 1 / 60;
    const fx = stage.current(now);
    if (lastNow && fx.awake) gov.frame(now - lastNow, now);
    lastNow = now;

    if (synced) {
      const dbgOpen = !$('debug-wrap').hidden;
      const showSkel = settings.get().skeleton || dbgOpen;
      // Skip redundant GPU redraws when no fire burns and camera hasn't delivered a newer frame.
      if (fx.awake || synced !== lastDrawn || resized || showSkel) {
        lastDrawn = synced;
        gl.viewport(0, 0, w, h);
        const cw = Math.max(1, canvas.clientWidth), ch = Math.max(1, canvas.clientHeight);
        const fit = coverFit(synced.vw, synced.vh, cw, ch, cam.mirror);
        const tex = vtex.get(synced.slot);
        const k = w / cw;
        const eh = fx === stage.fx ? hands.map((x) => scaleHand(x, k)) : [];
        fx.step(dt, { t: now, width: w, height: h, hands: eh });
        if (fx.awake) fx.render({ fbo: null, width: w, height: h, scene: { tex, fit } });
        else drawVideo(tex, fit);
        const dbg = gesture.debug();
        const open = dbg.length ? Math.max(...dbg.map((d) => d.openness)) : 0;
        audio.level(fx.awake ? fireLevel(fx) * (0.3 + 0.7 * open) : 0);
        if (showSkel) drawSkeleton(synced.hands.map((x) => x.screen), w, h, dpr, dbgOpen ? synced.hands.map((x) => x.rawScreen) : undefined);
        m.age.push(performance.now() - synced.captureMs);
        m.draw.push(performance.now() - r0);
      }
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
    if (running || dead) return;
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
  const resumeAll = async () => {
    if (dead) return;
    try {
      if (!cam.active) {
        const cur = settings.get();
        await cam.start({ facing: cur.camera, deviceId: cur.cameraId || undefined, pref: cur.camPref });
        setupBlur();
      }
      resume();
    } catch { /* camera temporarily busy on resume; user can re-pick from HUD */ }
  };

  window.Boot?.onPause(() => { if (!dead) void pause(); });
  window.Boot?.onResume(() => { if (!dead) void resumeAll(); });
  resume();
  void driver.bench(benchKey());

  return {
    canSwitch: cam.hasMultiple(),
    get info() { return cam.info; },
    get facing() { return cam.info.facing; },
    async selectDevice(deviceId: string) {
      await restartCamera({ deviceId });
    },
    async promptOtherCamera() {
      if (window.Boot?.env.mobile) {
        await restartCamera({ facing: cam.info.facing === 'user' ? 'environment' : 'user', deviceId: '' });
        return;
      }
      const list = await cam.listDevices();
      if (list.length > 1) {
        const idx = list.findIndex((d) => d.deviceId === cam.info.deviceId);
        const next = list[(idx + 1) % list.length];
        await restartCamera({ deviceId: next.deviceId });
      } else {
        // Firefox / single-device permission: re-request bare video so browser lets user choose another camera.
        await restartCamera({ promptNew: true, deviceId: '' });
      }
    },
    setMirror(mode: MirrorMode) { cam.setMirrorMode(mode); lastDrawn = null; },
    setSmooth() { pipeline.setPreset(settings.smoothPreset()); },
    /** Stops camera, inference, GL helpers, and loop cleanly. Safe to call twice. */
    async stop() {
      if (dead) return;
      dead = true; running = false;
      offSwitch(); frames.stop(); cancelAnimationFrame(raf);
      cam.stop(); driver.dispose();
      vtex.dispose(); drawVideo.dispose(); drawSkeleton.dispose();
      gesture.reset(); audio.level(0);
    },
    resumeLoop: () => { void resumeAll(); },
  };
}
