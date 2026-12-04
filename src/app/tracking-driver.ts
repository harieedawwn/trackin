import { trackers } from '../tracking/registry';
import { WORKER, TRACKING } from '../tracking/params';
import { BENCH, chooseMode, type PhaseStat, type BenchMode } from './bench';
import { frameSize } from '../camera/cover-fit';
import type { RawHand, Tracker } from '../tracking/types';
import type { createVideoTexture } from '../gl/video-texture';

export type Mode = 'auto' | 'main' | 'worker';
export type Active = 'main' | 'worker' | 'init';
/** Per-frame facts the sink needs: capture time (performance.now clock), decoded frame size, own timings. */
export interface FrameMeta { captureMs: number; vw: number; vh: number; uploadMs: number; inferMs: number }
type Sink = (slot: number, raw: RawHand[], t: number, meta: FrameMeta) => void;

const workerSupported = () =>
  typeof Worker !== 'undefined' && typeof VideoFrame !== 'undefined' && typeof OffscreenCanvas !== 'undefined';
const STORE_KEY = 'trackin.driver';

interface Job { ts: number; seq: number; captureMs: number; sentAt: number; uploadMs: number }

/**
 * Runs inference on camera frames, either on the main thread (same-callback, exact sync) or in a
 * worker (up to 2 frames in flight; the VideoFrame travels to the worker and comes back WITH its
 * result, so the frame drawn is the frame inferred). `auto` benchmarks both for ~1.5 s each after the
 * camera starts, remembers the winner per camera, and falls back to main.
 */
export interface DriverOpts {
  /** T2 trigger: true while a fast-moving hand is missing from the detections. */
  wantReacquire?: () => boolean;
}

export function createDriver(video: HTMLVideoElement, vtex: ReturnType<typeof createVideoTexture>, sink: Sink, opts: DriverOpts = {}) {
  let tracker: Tracker | null = null;
  let worker: Worker | null = null;
  let workerReady = false, workerFailed = false;
  let mode: Mode = 'auto';
  let active: Active = 'init';
  let frameNo = 0;
  const jobs: Job[] = [];
  const lags: number[] = [];
  let live = 0, maxLive = 0, inferMs = 0;
  let onProgress: ((f: number) => void) | undefined;
  let note = '';
  let benchNote = '';
  let benchRun = 0;
  // T2 second-chance palm detection (main thread only): tries, hits (found a hand the VIDEO tracker missed), mean ms.
  let reacquireOn = false;
  const reacq = { tries: 0, hits: 0, ms: 0 };
  let phase: { which: BenchMode; calls: number; results: number; ages: number[]; start: number } | null = null;

  let generation = 0;
  const track = (d: number) => { live = Math.max(0, live + d); maxLive = Math.max(maxLive, live); };
  const closeFrame = (f: VideoFrame) => { try { f.close(); } catch { /* already closed */ } track(-1); };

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
    track(-jobs.length); jobs.length = 0;
    if (active === 'worker') active = 'init';
    if (wasReady) void select('main');
  }

  function onResult(m: { ts: number; seq: number; hands: RawHand[]; ms: number; frame: VideoFrame }) {
    const job = jobs.shift();
    if (!job || job.seq !== m.seq || active !== 'worker') { closeFrame(m.frame); return; }
    lags.push(frameNo - m.seq); if (lags.length > WORKER.lagWindow) lags.shift();
    inferMs = inferMs * 0.8 + m.ms * 0.2;
    const t0 = performance.now();
    const [vw, vh] = frameSize(m.frame);
    const slot = vtex.upload(m.frame, vw, vh);
    closeFrame(m.frame);
    deliver('worker', slot, m.hands, m.ts, { captureMs: job.captureMs, vw, vh, uploadMs: performance.now() - t0, inferMs: m.ms });
    if (mode === 'auto' && !phase && lags.length >= WORKER.lagWindow && lags.reduce((a, b) => a + b, 0) / lags.length > WORKER.maxLagFrames) failWorker('lag');
  }

  /** One place where results reach the app; also feeds the benchmark. */
  function deliver(src: BenchMode, slot: number, raw: RawHand[], t: number, meta: FrameMeta) {
    sink(slot, raw, t, meta);
    if (phase && phase.which === src) { phase.results++; if (phase.results > 1) phase.ages.push(performance.now() - meta.captureMs); }
  }

  /** Picks the backend. `want` overrides the mode (used by the benchmark result). */
  async function select(want?: Active) {
    const wantWorker = want ? want === 'worker' : mode === 'worker';
    if (wantWorker) await ensureWorker();
    if (wantWorker && workerReady) { active = 'worker'; return; }
    await ensureMain();
    active = 'main';
  }

  const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

  async function runPhase(which: BenchMode): Promise<{ stat: PhaseStat; camFps: number } | null> {
    if (which === 'worker' && !workerReady) return null;
    active = which;
    const p = { which, calls: 0, results: 0, ages: [] as number[], start: performance.now() };
    phase = p;
    for (;;) {
      await wait(100);
      const el = performance.now() - p.start;
      if (el >= BENCH.maxPhaseMs || (el >= BENCH.phaseMs && p.results >= BENCH.minResults)) break;
    }
    phase = null;
    const el = (performance.now() - p.start) / 1000;
    const ages = [...p.ages].sort((a, b) => a - b);
    return { stat: { ageP50: ages.length ? ages[Math.floor(ages.length / 2)] : Infinity, fps: p.results / el }, camFps: p.calls / el };
  }

  /** Measures main vs worker (auto mode only) unless a result for this camera key is remembered. */
  async function bench(key: string) {
    if (mode !== 'auto') return;
    const run = ++benchRun;
    const saved = window.Boot?.store.get<{ key?: string; mode?: BenchMode }>(STORE_KEY, {});
    if (saved?.key === key && (saved.mode === 'main' || saved.mode === 'worker')) {
      await select(saved.mode); benchNote = `remembered ${saved.mode}`; return;
    }
    benchNote = 'measuring…';
    await ensureMain();
    await ensureWorker();
    if (run !== benchRun) return;
    const a = await runPhase('main');
    const b = await runPhase('worker');
    if (run !== benchRun) return;
    const camFps = Math.max(a?.camFps ?? 0, b?.camFps ?? 0);
    const pick = a ? chooseMode(a.stat, b?.stat ?? null, camFps) : 'main';
    await select(pick);
    if (pick === 'worker') { tracker?.dispose(); tracker = null; }
    benchNote = `${pick} (main ${fmt(a?.stat)} · worker ${fmt(b?.stat)})`;
    window.Boot?.store.set(STORE_KEY, { key, mode: pick });
  }
  const fmt = (s?: PhaseStat) => (s ? `${s.ageP50.toFixed(0)}ms ${s.fps.toFixed(0)}fps` : 'n/a');

  let mono = 0;
  return {
    async init(p?: (f: number) => void) {
      onProgress = p;
      await ensureMain();
      active = mode === 'worker' ? active : 'main';
      if (mode === 'worker') await select();
      p?.(1);
    },
    /** Call once per camera frame. */
    frame(mediaTimeMs: number, captureMs: number) {
      if (video.readyState < 2 || video.videoWidth <= 0 || video.videoHeight <= 0) return;
      frameNo++;
      if (phase) phase.calls++;
      mono = mediaTimeMs > mono ? mediaTimeMs : mono + 1;
      if (active === 'main' && tracker) {
        const t0 = performance.now();
        const [vw, vh] = frameSize(video);
        const slot = vtex.upload(video, vw, vh);
        const t1 = performance.now();
        let raw: RawHand[] = [];
        try {
          raw = tracker.process(video, mono);
          if (reacquireOn && raw.length < TRACKING.numHands && tracker.detectImage && opts.wantReacquire?.()) {
            const r0 = performance.now();
            const extra = tracker.detectImage(video);
            if (extra.length || reacq.tries) { reacq.tries++; reacq.ms = reacq.ms * 0.8 + (performance.now() - r0) * 0.2; if (extra.length > raw.length) reacq.hits++; }
            if (extra.length) raw = raw.concat(extra);
          }
        } catch { /* skip single malformed frame safely */ }
        const ms = performance.now() - t1;
        inferMs = inferMs * 0.8 + ms * 0.2;
        deliver('main', slot, raw, mediaTimeMs, { captureMs, vw, vh, uploadMs: t1 - t0, inferMs: ms });
      } else if (active === 'worker' && worker && jobs.length < WORKER.maxInflight && live < TRACKING.maxVideoFrames) {
        try {
          const vf = new VideoFrame(video, { timestamp: mono * 1000 }); track(1);
          const seq = ++generation * 1_000_000 + frameNo;
          jobs.push({ ts: mono, seq, captureMs, sentAt: performance.now(), uploadMs: 0 });
          worker.postMessage({ type: 'frame', frame: vf, ts: mono, seq }, [vf]);
        } catch { /* camera frame momentarily unavailable during switch */ }
      }
    },
    /** Invalidates stale in-flight jobs on camera switch. */
    flush() { generation++; jobs.length = 0; lags.length = 0; },
    bench,
    setReacquire(on: boolean) { reacquireOn = on; },
    get reacq() { return reacq; },
    /** Forget the saved choice's effect and measure again for this camera. */
    rebench(key: string) { window.Boot?.store.set(STORE_KEY, {}); return bench(key); },
    async setMode(m: Mode) { mode = m; lags.length = 0; benchRun++; phase = null; if (m === 'worker') { workerFailed = false; note = ''; } if (m === 'auto') { benchNote = ''; } await select(m === 'auto' ? 'main' : undefined); },
    get mode() { return mode; },
    get active() { return active; },
    get delegate() { return active === 'main' ? tracker?.delegate ?? '-' : 'worker'; },
    get inferMs() { return inferMs; },
    get lag() { return lags.length ? lags.reduce((a, b) => a + b, 0) / lags.length : 0; },
    get maxLive() { return maxLive; },
    get live() { return live; },
    get note() { return note; },
    get benchNote() { return benchNote; },
    dispose() {
      benchRun++; phase = null;
      worker?.postMessage({ type: 'close' }); worker?.terminate(); worker = null;
      track(-jobs.length); jobs.length = 0;
      tracker?.dispose(); tracker = null;
    },
  };
}
