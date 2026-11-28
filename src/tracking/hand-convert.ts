import type { HandLandmarkerResult } from '@mediapipe/tasks-vision';
import type { RawHand } from './types';

/** MediaPipe result -> flat Float32Array hands. Shared by main-thread and worker trackers. */
export function toRawHands(r: HandLandmarkerResult): RawHand[] {
  const hands: RawHand[] = [];
  for (let i = 0; i < r.landmarks.length; i++) {
    const lm = new Float32Array(63);
    const wl = new Float32Array(63);
    r.landmarks[i].forEach((p, k) => { lm[k * 3] = p.x; lm[k * 3 + 1] = p.y; lm[k * 3 + 2] = p.z; });
    r.worldLandmarks[i]?.forEach((p, k) => { wl[k * 3] = p.x; wl[k * 3 + 1] = p.y; wl[k * 3 + 2] = p.z; });
    const cat = r.handedness[i]?.[0];
    hands.push({ handedness: cat?.categoryName === 'Left' ? 'Left' : 'Right', score: cat?.score ?? 0, landmarks: lm, world: wl });
  }
  return hands;
}
