import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';
import { TRACKING as P } from './params';
import type { RawHand, Tracker } from './types';

const base = import.meta.env.BASE_URL;

async function fetchWithProgress(url: string, onProgress?: (f: number) => void): Promise<Uint8Array> {
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error('model HTTP ' + res.status);
  const total = Number(res.headers.get('content-length')) || 0;
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    got += value.length;
    if (total) onProgress?.(Math.min(1, got / total));
  }
  const out = new Uint8Array(got);
  let o = 0;
  for (const c of chunks) { out.set(c, o); o += c.length; }
  onProgress?.(1);
  return out;
}

export function createHandTracker(): Tracker {
  let landmarker: HandLandmarker | null = null;
  let delegate = '-';

  async function create(vision: Awaited<ReturnType<typeof FilesetResolver.forVisionTasks>>, model: Uint8Array, d: 'GPU' | 'CPU') {
    return HandLandmarker.createFromOptions(vision, {
      baseOptions: { modelAssetBuffer: model, delegate: d },
      runningMode: 'VIDEO',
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
      const r = landmarker.detectForVideo(video, ts);
      const hands: RawHand[] = [];
      for (let i = 0; i < r.landmarks.length; i++) {
        const lm = new Float32Array(63);
        const wl = new Float32Array(63);
        r.landmarks[i].forEach((p, k) => { lm[k * 3] = p.x; lm[k * 3 + 1] = p.y; lm[k * 3 + 2] = p.z; });
        r.worldLandmarks[i]?.forEach((p, k) => { wl[k * 3] = p.x; wl[k * 3 + 1] = p.y; wl[k * 3 + 2] = p.z; });
        const cat = r.handedness[i]?.[0];
        hands.push({
          handedness: cat?.categoryName === 'Left' ? 'Left' : 'Right',
          score: cat?.score ?? 0,
          landmarks: lm,
          world: wl,
        });
      }
      return hands;
    },
    dispose() { landmarker?.close(); landmarker = null; },
  };
}
