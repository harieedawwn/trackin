import { IDENTITY as P } from './params';

/** Identity matching input: a detected hand in screen px, 21*3. */
export interface Detection { handedness: 'Left' | 'Right'; pts: Float32Array }

export interface Track {
  id: number;
  handedness: 'Left' | 'Right';
  /** wrist + middle MCP anchor, px. */
  ax: number; ay: number;
  /** anchor velocity px/ms at the last real detection (smoothed), used while coasting. */
  vx: number; vy: number;
  /** Hand size (wrist -> middle MCP, px) at the last detection. */
  size: number;
  /** How long this track may coast (ms): longer when it was moving fast. */
  coastMs: number;
  lastT: number;
  /** Last pose, px (21*3). */
  pts: Float32Array;
  coasting: boolean;
}

export interface MatchResult {
  /** [track, detectionIndex|-1 (coasting)] pairs for live tracks. */
  matched: { track: Track; det: number; jumped: boolean }[];
  /** Tracks dropped this frame (coast expired). */
  lost: Track[];
}

const anchor = (p: Float32Array): [number, number] => [
  (p[0] + p[9 * 3]) / 2, (p[1] + p[9 * 3 + 1]) / 2,
];

/** Extrapolated travel while coasting for `dt` ms: constant velocity with exponential decay. */
export const coastTravel = (v: number, dt: number) => v * (1 - Math.exp(-P.coastDecay * dt / 1000)) / (P.coastDecay / 1000);

const handSize = (p: Float32Array) => Math.max(1, Math.hypot(p[0] - p[27], p[1] - p[28]));

/** Greedy matcher for <= 2 hands. Anchor = mean of wrist and middle MCP; handedness breaks ties. */
export function createHandIdentity() {
  let nextId = 1;
  let tracks: Track[] = [];

  function update(dets: Detection[], t: number, diag: number): MatchResult {
    const maxD = P.matchFrac * diag, jumpD = P.jumpFrac * diag;
    const pairs: { ti: number; di: number; cost: number }[] = [];
    tracks.forEach((tr, ti) => dets.forEach((d, di) => {
      const [x, y] = anchor(d.pts);
      // Compare to predicted position while coasting so a moving hand re-links.
      const dt = tr.coasting ? Math.min(t - tr.lastT, tr.coastMs) : 0;
      const px = tr.ax + coastTravel(tr.vx, dt), py = tr.ay + coastTravel(tr.vy, dt);
      const dist = Math.hypot(x - px, y - py);
      const cost = dist + (tr.handedness === d.handedness ? 0 : 0.05 * diag);
      if (dist <= maxD || dist <= jumpD * 4) pairs.push({ ti, di, cost });
    }));
    pairs.sort((a, b) => a.cost - b.cost);
    const usedT = new Set<number>(), usedD = new Set<number>();
    const matched: MatchResult['matched'] = [];
    for (const p of pairs) {
      if (usedT.has(p.ti) || usedD.has(p.di)) continue;
      usedT.add(p.ti); usedD.add(p.di);
      const tr = tracks[p.ti], d = dets[p.di];
      const [x, y] = anchor(d.pts);
      const dist = Math.hypot(x - tr.ax, y - tr.ay);
      const jumped = dist > jumpD;
      const dtMs = Math.max(t - tr.lastT, 1);
      // Smoothed velocity: one frame difference is too noisy to extrapolate from.
      const k = tr.coasting || jumped ? 0 : 0.4;
      tr.vx = (x - tr.ax) / dtMs * (1 - k) + tr.vx * k; tr.vy = (y - tr.ay) / dtMs * (1 - k) + tr.vy * k;
      tr.size = handSize(d.pts);
      tr.coastMs = Math.hypot(tr.vx, tr.vy) * 1000 / tr.size >= P.coastFastSpeed ? P.coastFastMs : P.coastMs;
      tr.ax = x; tr.ay = y; tr.lastT = t; tr.coasting = false;
      tr.handedness = d.handedness;
      tr.pts.set(d.pts);
      matched.push({ track: tr, det: p.di, jumped });
    }
    // New tracks for unmatched detections.
    dets.forEach((d, di) => {
      if (usedD.has(di)) return;
      const [x, y] = anchor(d.pts);
      const tr: Track = { id: nextId++, handedness: d.handedness, ax: x, ay: y, vx: 0, vy: 0, size: handSize(d.pts), coastMs: P.coastMs, lastT: t, pts: new Float32Array(d.pts), coasting: false };
      tracks.push(tr);
      usedT.add(tracks.length - 1);
      matched.push({ track: tr, det: di, jumped: true });
    });
    // Unmatched tracks coast, then are lost.
    const lost: Track[] = [];
    const keep: Track[] = [];
    tracks.forEach((tr, ti) => {
      if (usedT.has(ti)) { keep.push(tr); return; }
      if (t - tr.lastT > tr.coastMs) { lost.push(tr); return; }
      tr.coasting = true;
      keep.push(tr);
      matched.push({ track: tr, det: -1, jumped: false });
    });
    tracks = keep;
    return { matched, lost };
  }

  /** T2: true when a hand that was moving fast (>= P.reacquireSpeed hand sizes/s) is currently coasting (no detection). */
  const fastLost = () => tracks.some((tr) => tr.coasting && Math.hypot(tr.vx, tr.vy) * 1000 / tr.size >= P.reacquireSpeed);

  return { update, fastLost, get count() { return tracks.length; }, reset() { tracks = []; } };
}
