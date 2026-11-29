// T4: less motion blur. If the camera exposes manual exposure, ask for a short shutter (about 1/250 s) and back off
// when the picture gets too dark. Pure planner + decision logic, DOM only in `createBlurGuard`.
import { BLUR as B } from './params';

export interface ExposureCaps {
  exposureMode?: string[];
  /** Chrome reports exposureTime in units of 100 microseconds. */
  exposureTime?: { min?: number; max?: number; step?: number };
  exposureCompensation?: { min?: number; max?: number; step?: number };
  brightness?: { min?: number; max?: number; step?: number };
  iso?: { min?: number; max?: number; step?: number };
}

export interface BlurPlan { exposureTime: number; extras: Record<string, number> }

const clamp = (v: number, r?: { min?: number; max?: number; step?: number }) => {
  if (!r) return v;
  let x = Math.min(r.max ?? v, Math.max(r.min ?? v, v));
  if (r.step && r.min != null) x = r.min + Math.round((x - r.min) / r.step) * r.step;
  return x;
};

/** Constraints for a short shutter, or null when the camera has no manual exposure. */
export function planBlur(c: ExposureCaps): BlurPlan | null {
  if (!c.exposureMode?.includes('manual') || !c.exposureTime) return null;
  const exposureTime = clamp(B.targetShutterS * 10000, c.exposureTime);
  const extras: Record<string, number> = {};
  // Brighten what the short shutter loses: gain/brightness if the driver offers them (compensation only acts in auto modes).
  if (c.iso?.max != null && c.iso.min != null) extras.iso = clamp(c.iso.min + (c.iso.max - c.iso.min) * B.isoFrac, c.iso);
  else if (c.brightness?.max != null && c.brightness.min != null) extras.brightness = clamp(c.brightness.min + (c.brightness.max - c.brightness.min) * B.brightnessFrac, c.brightness);
  return { exposureTime, extras };
}

export type BlurState = 'off' | 'short' | 'reverted' | 'unsupported';

/** Decides the next state from the mean luma (0..1) of the picture. Hysteresis + a hold-off avoid flapping. */
export function nextBlurState(s: BlurState, luma: number, now: number, since: number): BlurState {
  if (s === 'short' && luma < B.lumaMin) return 'reverted';
  if (s === 'reverted' && now - since >= B.retryMs && luma > B.lumaRetry) return 'short';
  return s;
}

export function createBlurGuard(track: MediaStreamTrack, onChange?: (s: BlurState) => void) {
  const caps = (track.getCapabilities?.() ?? {}) as unknown as ExposureCaps;
  const plan = planBlur(caps);
  let state: BlurState = plan ? 'off' : 'unsupported';
  let since = 0;
  const set = (s: BlurState, now: number) => { if (s !== state) { state = s; since = now; onChange?.(s); } };

  const apply = async (s: BlurState) => {
    if (!plan) return;
    try {
      const adv: Record<string, unknown> = s === 'short'
        ? { exposureMode: 'manual', exposureTime: plan.exposureTime, ...plan.extras }
        : { exposureMode: 'continuous' };
      await track.applyConstraints({ advanced: [adv as MediaTrackConstraintSet] });
    } catch { set('unsupported', performance.now()); }
  };

  return {
    get state() { return state; },
    get supported() { return !!plan; },
    get shutterMs() { return plan ? plan.exposureTime / 10 : 0; },
    /** User choice: auto = on when supported. */
    async enable(on: boolean) {
      if (!plan) return;
      const now = performance.now();
      if (on && (state === 'off' || state === 'reverted')) { set('short', now); await apply('short'); }
      else if (!on && state !== 'off') { set('off', now); await apply('off'); }
    },
    /** Feed the mean luma now and then (about once a second). */
    async tick(luma: number, now: number) {
      const n = nextBlurState(state, luma, now, since);
      if (n === state) return;
      set(n, now);
      await apply(n);
    },
  };
}
export type BlurGuard = ReturnType<typeof createBlurGuard>;

/** Mean luma 0..1 of the video on a tiny canvas (cheap: 16x16). */
export function createLumaProbe() {
  const c = typeof document !== 'undefined' ? document.createElement('canvas') : null;
  if (c) { c.width = c.height = 16; }
  const g = c?.getContext('2d', { willReadFrequently: true });
  return (video: HTMLVideoElement): number => {
    if (!g) return 1;
    try {
      g.drawImage(video, 0, 0, 16, 16);
      const d = g.getImageData(0, 0, 16, 16).data;
      let s = 0;
      for (let i = 0; i < d.length; i += 4) s += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
      return s / (256 * 255);
    } catch { return 1; }
  };
}
