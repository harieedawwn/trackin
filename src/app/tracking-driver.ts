import { trackers } from '../tracking/registry';
import { WORKER, TRACKING } from '../tracking/params';
import type { RawHand, Tracker } from '../tracking/types';
import type { createVideoTexture } from '../gl/video-texture';

export type Mode = 'auto' | 'main' | 'worker';
export type Active = 'main' | 'worker' | 'init';
type Sink = (slot: number, raw: RawHand[], t: number) => void;

const workerSupported = () =>
  typeof Worker !== 'undefined' && typeof VideoFrame !== 'undefined' && typeof OffscreenCanvas !== 'undefined';

/**
 * Runs inference on camera frames, either on the main thread (same-callback, exact sync) or in a
 * worker (one frame in flight; the kept VideoFrame is uploaded only when its result arrives, so
 * video and landmarks still come from the same camera frame). Falls back to main automatically.
 */
export function createDriver(video: HTMLVideoElement, vtex: ReturnType<typeof createVideoTexture>, sink: Sink) {
  let tracker: Tracker | null = null;
  let worker: Worker | null = null;
  let workerReady = false, workerFailed = false;
  let mode: Mode = 'auto';
  let active: Active = 'init';
  let frameNo = 0;
  let inflight: { ts: number; seq: number; keep: VideoFrame; at: number } | null = null;
  const lags: number[] = [];
  let live = 0, maxLive = 0, inferMs = 0, sentAt = 0;
  let onProgress: ((f: number) => void) | undefined;
  let note = '';

  const track = (d: number) => { live += d; maxLive = Math.max(maxLive, live); if (import.meta.env.DEV && live > TRACKING.maxVideoFrames) throw new Error('too many VideoFrames: ' + live); };
  const closeFrame = (f: VideoFrame) => { f.close(); track(-1); };

  async function ensureMain() {
    if (tracker) return;
    tracker = trackers.hand();
    await tracker.init(onProgress);
  }

  function ensureWorker(): Promise<void> {
    if (worker || workerFailed) return Promise.resolve();
    if (!workerSupported()) { workerFailed = true; note = 'no worker support'; return Promise.resolve(); }
    return new Promise<void>((resolve) => {
      const w = new Worker(new URL('../tracking/hand-worker.ts', import.meta.url), { type: 'module' });
      worker = w;
      const timer = setTimeout(() => failWorker('init timeout'), WORKER.initTimeoutMs);
      const done = () => { clearTimeout(timer); resolve(); };
      w.onerror = () => { failWorker('worker error'); done(); };
      w.onmessage = (e: MessageEvent) => {
        const m = e.data;
        if (m.type === 'ready') { workerReady = true; done(); }
        else if (m.type === 'fail') { failWorker(m.msg); done(); }
        else if (m.type === 'result') onResult(m);
      };
      w.postMessage({ type: 'init', base: new URL(import.meta.env.BASE_URL, location.href).href });
    });
  }

  function failWorker(why: string) {
    const wasReady = workerReady;
    workerFailed = true; workerReady = false; note = why;
    worker?.terminate(); worker = null;
    if (inflight) { closeFrame(inflight.keep); track(-1); inflight = null; }
    if (active === 'worker') active = 'init';
    if (wasReady) void select(); // runtime fallback; during init the awaiting select() continues itself
  }

  function onResult(m: { ts: number; seq: number; hands: RawHand[] }) {
    if (!inflight || inflight.seq !== m.seq) return;
    const { keep } = inflight;
    inflight = null;
    const lag = frameNo - m.seq;
    lags.push(lag); if (lags.length > WORKER.lagWindow) lags.shift();
    inferMs = inferMs * 0.8 + (performance.now() - sentAt) * 0.2;
    const slot = vtex.upload(keep, keep.displayWidth, keep.displayHeight);
    closeFrame(keep); track(-1);
    sink(slot, m.hands, m.ts);
    if (mode === 'auto' && lags.length >= WORKER.lagWindow && lags.reduce((a, b) => a + b, 0) / lags.length > WORKER.maxLagFrames) failWorker('lag');
  }

  /** Picks the backend for the current mode; frames are skipped while it initialises. */
  async function select() {
    const wantWorker = mode !== 'main';
    if (wantWorker) await ensureWorker();
    if (wantWorker && workerReady) { active = 'worker'; return; }
    await ensureMain();
    active = 'main';
  }

  let mono = 0;
  return {
    async init(p?: (f: number) => void) {
      onProgress = p;
      await select();
      p?.(1);
    },
    /** Call once per camera frame. */
    frame(mediaTimeMs: number) {
      frameNo++;
      mono = mediaTimeMs > mono ? mediaTimeMs : mono + 1;
      if (active === 'main' && tracker) {
        const slot = vtex.upload(video, video.videoWidth, video.videoHeight);
        const t0 = performance.now();
        const raw = tracker.process(video, mono);
        inferMs = inferMs * 0.8 + (performance.now() - t0) * 0.2;
        sink(slot, raw, mediaTimeMs);
      } else if (active === 'worker' && worker && !inflight) {
        const vf = new VideoFrame(video, { timestamp: mono * 1000 }); track(1);
        const keep = vf.clone(); track(1);
        inflight = { ts: mono, seq: frameNo, keep, at: performance.now() };
        sentAt = performance.now();
        worker.postMessage({ type: 'frame', frame: vf, ts: mono, seq: frameNo }, [vf]);
        // the transferred frame stays counted until its result returns (worker closes it)
      }
    },
    async setMode(m: Mode) { mode = m; lags.length = 0; if (m === 'worker') { workerFailed = false; note = ''; } await select(); },
    get mode() { return mode; },
    get active() { return active; },
    get delegate() { return active === 'main' ? tracker?.delegate ?? '-' : 'worker'; },
    get inferMs() { return inferMs; },
    get lag() { return lags.length ? lags.reduce((a, b) => a + b, 0) / lags.length : 0; },
    get maxLive() { return maxLive; },
    get live() { return live; },
    get note() { return note; },
    dispose() {
      worker?.postMessage({ type: 'close' }); worker?.terminate(); worker = null;
      if (inflight) { closeFrame(inflight.keep); track(-1); inflight = null; }
      tracker?.dispose(); tracker = null;
    },
  };
}
