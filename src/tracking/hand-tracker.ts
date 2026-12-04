import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';
import { TRACKING as P } from './params';
import { toRawHands } from './hand-convert';
import type { Tracker } from './types';

const base = import.meta.env.BASE_URL;
const CDN_MODEL_URL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

function isValidModel(bytes: Uint8Array): boolean {
  // Real hand_landmarker.task is ~7.8 MB (ZIP/PK archive starting with 'PK' or flatbuffer, never HTML).
  if (bytes.byteLength < 100_000) return false;
  if (bytes[0] === 0x3c /* '<' */) return false;
  return true;
}

async function fetchOne(url: string, onProgress?: (f: number) => void): Promise<Uint8Array> {
  const res = await fetch(url);
  if (!res.ok) throw new Error('model HTTP ' + res.status);
  const ct = (res.headers.get('content-type') || '').toLowerCase();
  if (ct.includes('text/html')) throw new Error('model returned HTML');
  if (!res.body) {
    const out = new Uint8Array(await res.arrayBuffer());
    if (!isValidModel(out)) throw new Error('invalid model payload');
    onProgress?.(1);
    return out;
  }
  const total = Number(res.headers.get('content-length')) || 0;
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    got += value.length;
    if (total) onProgress?.(Math.min(0.95, got / total));
  }
  const out = new Uint8Array(got);
  let o = 0;
  for (const c of chunks) { out.set(c, o); o += c.length; }
  if (!isValidModel(out)) throw new Error('invalid model payload');
  onProgress?.(1);
  return out;
}

async function fetchWithProgress(url: string, onProgress?: (f: number) => void): Promise<Uint8Array> {
  try {
    return await fetchOne(url, onProgress);
  } catch {
    return await fetchOne(CDN_MODEL_URL, onProgress);
  }
}

/** Fetches the model with progress. Exported for the worker-mode tracker. */
export { fetchWithProgress };

export function createHandTracker(): Tracker {
  let landmarker: HandLandmarker | null = null;
  let imageLm: HandLandmarker | null = null, imageBusy = false;
  let delegate = '-';
  let kept: { vision: Awaited<ReturnType<typeof FilesetResolver.forVisionTasks>>; model: Uint8Array } | null = null;

  async function create(vision: Awaited<ReturnType<typeof FilesetResolver.forVisionTasks>>, model: Uint8Array, d: 'GPU' | 'CPU', mode: 'VIDEO' | 'IMAGE' = 'VIDEO') {
    return HandLandmarker.createFromOptions(vision, {
      baseOptions: { modelAssetBuffer: model.slice(), delegate: d },
      runningMode: mode,
      numHands: P.numHands,
      minHandDetectionConfidence: P.minDetectionConfidence,
      minHandPresenceConfidence: P.minPresenceConfidence,
      minTrackingConfidence: P.minTrackingConfidence,
    });
  }

  return {
    id: 'hand',
    get delegate() { return delegate; },
    async init(onProgress) {
      const model = await fetchWithProgress(base + P.modelPath, onProgress);
      const vision = await FilesetResolver.forVisionTasks(base + P.wasmPath);
      kept = { vision, model };
      try {
        landmarker = await create(vision, model, 'GPU');
        delegate = 'GPU';
      } catch {
        landmarker = await create(vision, model, 'CPU');
        delegate = 'CPU';
      }
    },
    process(video, ts) {
      if (!landmarker) return [];
      return toRawHands(landmarker.detectForVideo(video, ts));
    },
    detectImage(video) {
      // The second landmarker is created in the background on first use; until it exists the call returns nothing.
      if (!imageLm) {
        if (!imageBusy && kept) {
          imageBusy = true;
          create(kept.vision, kept.model, delegate === 'CPU' ? 'CPU' : 'GPU', 'IMAGE').then((l) => { imageLm = l; }).catch(() => { /* stays off */ });
        }
        return [];
      }
      return toRawHands(imageLm.detect(video));
    },
    dispose() { landmarker?.close(); imageLm?.close(); landmarker = null; imageLm = null; kept = null; },
  };
}
