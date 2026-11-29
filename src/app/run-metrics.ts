// Debug metrics for the run screen: rolling p50/p95 of every stage plus "display age".
import { createSeries } from '../core/series';
import { createRate } from '../core/stats';
import type { FrameInfo } from '../camera/frame-source';

export const METRICS = { bench: new URLSearchParams(location.search).has('bench'), logEveryMs: 1000 };

export function createRunMetrics() {
  const cam = createRate(), track = createRate(), render = createRate(), lostFast = createRate();
  const upload = createSeries(), infer = createSeries(), pipeline = createSeries(), draw = createSeries(), age = createSeries(), trail = createSeries();
  let ageSource: FrameInfo['source'] = 'callback';
  const r1 = (x: number) => +x.toFixed(1);
  const pair = (s: ReturnType<typeof createSeries>) => ({ p50: r1(s.p50), p95: r1(s.p95) });

  return {
    cam, track, render, lostFast,
    upload, infer, pipeline, draw, age, trail,
    setAgeSource(s: FrameInfo['source']) { ageSource = s; },
    get ageSource() { return ageSource; },
    /** JSON-able snapshot (ms unless noted). `extra` carries mode/camera/tier facts known by the caller. */
    snapshot(extra: Record<string, unknown>) {
      return {
        t: Math.round(performance.now()),
        fps: { camera: r1(cam.value), tracking: r1(track.value), render: r1(render.value), lostWhileMoving: r1(lostFast.value) },
        ms: { upload: pair(upload), inference: pair(infer), pipeline: pair(pipeline), render: pair(draw), displayAge: pair(age) },
        displayAgeFrom: ageSource,
        trailError: pair(trail), // mean raw<->filtered distance, in hand sizes
        ...extra,
      };
    },
    text(extra: Record<string, string>) {
      const f = (s: ReturnType<typeof createSeries>, d = 1) => `${s.p50.toFixed(d)} / ${s.p95.toFixed(d)}`;
      return [
        `fps  cam ${cam.value.toFixed(0)} · track ${track.value.toFixed(0)} · draw ${render.value.toFixed(0)}`,
        `ms p50/p95`,
        ` upload ${f(upload)}`, ` infer  ${f(infer)}`, ` pipe   ${f(pipeline, 2)}`, ` render ${f(draw)}`,
        ` age    ${f(age, 0)} (${ageSource})`,
        ` trail  ${f(trail, 3)} size`,
        ...Object.entries(extra).map(([k, v]) => `${k} ${v}`),
      ].join('\n');
    },
  };
}
export type RunMetrics = ReturnType<typeof createRunMetrics>;
