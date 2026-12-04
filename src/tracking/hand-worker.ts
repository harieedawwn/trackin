/// <reference lib="webworker" />
// Module worker: runs HandLandmarker on transferred VideoFrames. Protocol in worker-driver.ts.
import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';
import { TRACKING as P } from './params';
import { toRawHands } from './hand-convert';

let lm: HandLandmarker | null = null;
const ctx = self as unknown as DedicatedWorkerGlobalScope;

const CDN_MODEL_URL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

let loaderSrc = '';
/** Module workers have no importScripts, so the wasm loader never sets self.ModuleFactory. Eval it as a classic script. */
function primeLoader() { if (loaderSrc) (0, eval)(loaderSrc); }

async function loadModelBuffer(url: string): Promise<Uint8Array> {
  const tryUrl = async (u: string) => {
    const res = await fetch(u);
    if (!res.ok) throw new Error('model HTTP ' + res.status);
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    if (ct.includes('text/html')) throw new Error('model returned HTML');
    const buf = new Uint8Array(await res.arrayBuffer());
    if (buf.byteLength < 100_000 || buf[0] === 0x3c) throw new Error('invalid model payload');
    return buf;
  };
  try { return await tryUrl(url); } catch { return await tryUrl(CDN_MODEL_URL); }
}

async function init(base: string) {
  const loaderRes = await fetch(base + P.wasmPath + '/vision_wasm_internal.js');
  if (loaderRes.ok) loaderSrc = await loaderRes.text();
  const vision = await FilesetResolver.forVisionTasks(base + P.wasmPath);
  const buf = await loadModelBuffer(base + P.modelPath);
  const mk = (d: 'GPU' | 'CPU') => {
    primeLoader();
    return HandLandmarker.createFromOptions(vision, {
      baseOptions: { modelAssetBuffer: buf.slice(), delegate: d }, runningMode: 'VIDEO', numHands: P.numHands,
      minHandDetectionConfidence: P.minDetectionConfidence, minHandPresenceConfidence: P.minPresenceConfidence,
      minTrackingConfidence: P.minTrackingConfidence,
    });
  };
  let delegate = 'GPU';
  try { lm = await mk('GPU'); } catch { lm = await mk('CPU'); delegate = 'CPU'; }
  ctx.postMessage({ type: 'ready', delegate });
}

ctx.onmessage = async (e: MessageEvent) => {
  const m = e.data;
  if (m.type === 'init') {
    try { await init(m.base); } catch (err) { ctx.postMessage({ type: 'fail', msg: String(err) }); }
  } else if (m.type === 'frame') {
    const frame = m.frame as VideoFrame;
    let hands: ReturnType<typeof toRawHands> = [];
    const t0 = performance.now();
    try { if (lm) hands = toRawHands(lm.detectForVideo(frame as unknown as ImageBitmap, m.ts)); } catch { /* drop frame */ }
    const ms = performance.now() - t0;
    // The VideoFrame goes back with its result: main displays exactly this frame, and only one frame per job stays alive.
    const buffers = [frame as unknown as Transferable, ...hands.flatMap((h) => [h.landmarks.buffer, h.world.buffer])];
    ctx.postMessage({ type: 'result', ts: m.ts, seq: m.seq, hands, ms, frame }, buffers);
  } else if (m.type === 'close') {
    lm?.close(); lm = null; ctx.close();
  }
};
