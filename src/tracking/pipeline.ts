import { mapPoint, type CoverFit } from '../camera/cover-fit';
import { createOneEuro, type OneEuroParams } from './filters/one-euro';
import { dedupeHands } from './dedupe';
import { createHandIdentity, coastTravel, type Track } from './hand-id';
import { SMOOTH_PRESETS, SMOOTH_DEFAULT, type SmoothPreset } from './params';
import { createPinchMeasures, type PinchMeasures } from '../gestures/measures';
import type { RawHand, TrackedHand } from './types';

export interface PipelineHand extends TrackedHand { pinch: PinchMeasures; rawScreen: Float32Array }
export interface PipelineOut { hands: PipelineHand[]; lostIds: number[] }

interface HandState { sf: ReturnType<typeof createOneEuro>; wf: ReturnType<typeof createOneEuro>; pm: ReturnType<typeof createPinchMeasures>; last?: PipelineHand }

const MIN_SCALE_PX = 12, MIN_SCALE_M = 0.03;
const isTip = (i: number) => { const k = Math.floor(i / 3); return k === 4 || k === 8; };

/** Raw detections (normalized image coords) -> identified, filtered, display-space hands. */
export function createPipeline() {
  const ident = createHandIdentity();
  const states = new Map<number, HandState>();
  let preset: SmoothPreset = SMOOTH_PRESETS[SMOOTH_DEFAULT];
  let resetCount = 0;

  const params = (base: OneEuroParams, tipBoost: number) => {
    const tip = { ...base, minCutoff: base.minCutoff * tipBoost };
    return (i: number) => (isTip(i) ? tip : base);
  };

  function process(rawIn: RawHand[], fit: CoverFit, sw: number, sh: number, t: number): PipelineOut {
    const diag = Math.hypot(sw, sh);
    const screensIn = rawIn.map((h) => {
      const out = new Float32Array(63);
      for (let k = 0; k < 21; k++) {
        const [x, y] = mapPoint(fit, h.landmarks[k * 3], h.landmarks[k * 3 + 1]);
        // z is normalized by image width like x, so z * displayed width is "px" and shares the hand-size scale.
        out[k * 3] = x; out[k * 3 + 1] = y; out[k * 3 + 2] = h.landmarks[k * 3 + 2] * fit.dw;
      }
      return out;
    });
    // One physical hand can come back twice: keep the higher score.
    const keep = rawIn.length > 1 ? dedupeHands(rawIn.map((h, i) => ({ pts: screensIn[i], score: h.score }))) : rawIn.map((_, i) => i);
    const raw = keep.map((i) => rawIn[i]), screens = keep.map((i) => screensIn[i]);
    const res = ident.update(raw.map((h, i) => ({ handedness: h.handedness, pts: screens[i] })), t, diag);
    const hands: PipelineHand[] = [];
    for (const { track, det, jumped } of res.matched) {
      let st = states.get(track.id);
      if (!st) { st = { sf: createOneEuro(63), wf: createOneEuro(63), pm: createPinchMeasures() }; states.set(track.id, st); }
      if (det < 0) { // coasting: shift last pose by decayed velocity, no filtering
        if (st.last) hands.push(coast(st.last, track, t));
        continue;
      }
      if (jumped && st.sf.ready) { st.sf.reset(); st.wf.reset(); st.pm.reset(); resetCount++; }
      const r = raw[det];
      // Speeds are measured in hand sizes/s: scale = this frame's raw wrist -> middle MCP length.
      const px = screens[det];
      const scalePx = Math.max(MIN_SCALE_PX, Math.hypot(px[0] - px[27], px[1] - px[28]));
      const worldSize = Math.max(MIN_SCALE_M, Math.hypot(r.world[0] - r.world[27], r.world[1] - r.world[28], r.world[2] - r.world[29]));
      const screen = st.sf.filter(px, t, params(preset.screen, preset.tipBoost), scalePx);
      const world = st.wf.filter(r.world, t, params(preset.world, preset.tipBoost), worldSize);
      const sc = new Float32Array(screen), wc = new Float32Array(world);
      const h: PipelineHand = {
        id: track.id, handedness: track.handedness, score: r.score, screen: sc, world: wc,
        scalePx: Math.hypot(sc[0] - sc[27], sc[1] - sc[28]), coasting: false, t,
        pinch: st.pm.update(wc, sc, t), rawScreen: screens[det],
      };
      st.last = h;
      hands.push(h);
    }
    for (const tr of res.lost) states.delete(tr.id);
    return { hands, lostIds: res.lost.map((l) => l.id) };
  }

  function coast(last: PipelineHand, tr: Track, t: number): PipelineHand {
    const dt = Math.min(Math.max(0, t - tr.lastT), tr.coastMs);
    const dx = coastTravel(tr.vx, dt), dy = coastTravel(tr.vy, dt); // constant velocity with decay
    const s = new Float32Array(last.screen);
    for (let k = 0; k < 21; k++) { s[k * 3] += dx; s[k * 3 + 1] += dy; }
    return { ...last, screen: s, coasting: true, t, pinch: { ...last.pinch, anchor: [last.pinch.anchor[0] + dx, last.pinch.anchor[1] + dy] } };
  }

  return {
    process,
    /** A fast-moving hand is currently missing from detections (T2 trigger). */
    fastLost: () => ident.fastLost(),
    setPreset(p: SmoothPreset) { preset = p; },
    get preset() { return preset; },
    get resets() { return resetCount; },
    reset() { ident.reset(); states.clear(); },
  };
}

