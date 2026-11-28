import { IDENTITY as P } from './params';

/** Identity matching input: a detected hand in screen px, 21*3. */
export interface Detection { handedness: 'Left' | 'Right'; pts: Float32Array }

export interface Track {
  id: number;
  handedness: 'Left' | 'Right';
  /** wrist + middle MCP anchor, px. */
  ax: number; ay: number;
  /** anchor velocity px/ms, used while coasting. */
  vx: number; vy: number;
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
      const dt = tr.coasting ? t - tr.lastT : 0;
      const px = tr.ax + tr.vx * Math.min(dt, P.coastMs), py = tr.ay + tr.vy * Math.min(dt, P.coastMs);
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
      const dtMs = Math.max(t - tr.lastT, 1);
      tr.vx = (x - tr.ax) / dtMs; tr.vy = (y - tr.ay) / dtMs;
      tr.ax = x; tr.ay = y; tr.lastT = t; tr.coasting = false;
      tr.handedness = d.handedness;
      tr.pts.set(d.pts);
      matched.push({ track: tr, det: p.di, jumped: dist > jumpD });
    }
    // New tracks for unmatched detections.
    dets.forEach((d, di) => {
      if (usedD.has(di)) return;
      const [x, y] = anchor(d.pts);
      const tr: Track = { id: nextId++, handedness: d.handedness, ax: x, ay: y, vx: 0, vy: 0, lastT: t, pts: new Float32Array(d.pts), coasting: false };
      tracks.push(tr);
      usedT.add(tracks.length - 1);
      matched.push({ track: tr, det: di, jumped: true });
    });
    // Unmatched tracks coast, then are lost.
    const lost: Track[] = [];
    const keep: Track[] = [];
    tracks.forEach((tr, ti) => {
      if (usedT.has(ti)) { keep.push(tr); return; }
      if (t - tr.lastT > P.coastMs) { lost.push(tr); return; }
      tr.coasting = true;
      const dt = Math.min(t - tr.lastT, P.coastMs);
      const k = Math.exp(-P.coastDecay * dt / 1000);
      tr.vx *= k; tr.vy *= k;
      keep.push(tr);
      matched.push({ track: tr, det: -1, jumped: false });
    });
    tracks = keep;
    return { matched, lost };
  }

  return { update, get count() { return tracks.length; }, reset() { tracks = []; } };
}
