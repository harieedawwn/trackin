import { DEDUPE as P } from './params';

/** Minimal view of a detection for dedupe: display-space landmarks (21*3) and score. */
export interface DedupeItem { pts: Float32Array; score: number }

function box(p: Float32Array) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let k = 0; k < 21; k++) {
    const x = p[k * 3], y = p[k * 3 + 1];
    if (x < x0) x0 = x; if (x > x1) x1 = x;
    if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  return { x0, y0, x1, y1 };
}
const iou = (a: ReturnType<typeof box>, b: ReturnType<typeof box>) => {
  const w = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0), h = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
  if (w <= 0 || h <= 0) return 0;
  const inter = w * h, ua = (a.x1 - a.x0) * (a.y1 - a.y0) + (b.x1 - b.x0) * (b.y1 - b.y0) - inter;
  return ua > 0 ? inter / ua : 0;
};
const anchor = (p: Float32Array): [number, number] => [(p[0] + p[27]) / 2, (p[1] + p[28]) / 2];
const size = (p: Float32Array) => Math.max(1e-6, Math.hypot(p[0] - p[27], p[1] - p[28]));

/**
 * MediaPipe can return one physical hand twice (numHands 2). Two detections are "the same hand" when their
 * bounding boxes overlap (IoU > P.iou) or their anchors are closer than P.anchorSizes hand sizes; the higher
 * score wins. Returns the indices to keep, in input order.
 */
export function dedupeHands(items: DedupeItem[]): number[] {
  const order = items.map((_, i) => i).sort((a, b) => items[b].score - items[a].score);
  const boxes = items.map((it) => box(it.pts));
  const kept: number[] = [];
  for (const i of order) {
    const dup = kept.some((j) => {
      const [ax, ay] = anchor(items[i].pts), [bx, by] = anchor(items[j].pts);
      const near = Math.hypot(ax - bx, ay - by) < P.anchorSizes * Math.max(size(items[i].pts), size(items[j].pts));
      return near || iou(boxes[i], boxes[j]) > P.iou;
    });
    if (!dup) kept.push(i);
  }
  return kept.sort((a, b) => a - b);
}
