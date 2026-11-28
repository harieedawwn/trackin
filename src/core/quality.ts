// Quality tiers (docs/spec/fire.md#quality-tiers) and the adaptive governor.
export type TierName = 'high' | 'medium' | 'low';
export interface Tier {
  name: TierName;
  sim: number; dye: number; pressureIters: number;
  maccormack: boolean; embers: number; bloomLevels: number;
}

export const TIERS: Record<TierName, Tier> = {
  high:   { name: 'high',   sim: 256, dye: 1024, pressureIters: 20, maccormack: true,  embers: 2048, bloomLevels: 5 },
  medium: { name: 'medium', sim: 160, dye: 640,  pressureIters: 14, maccormack: true,  embers: 768,  bloomLevels: 4 },
  low:    { name: 'low',    sim: 112, dye: 384,  pressureIters: 8,  maccormack: false, embers: 256,  bloomLevels: 2 },
};
export const ORDER: TierName[] = ['low', 'medium', 'high'];

export const QUALITY = {
  downMs: 20, downHoldMs: 2000,
  upMs: 11, upHoldMs: 8000,
  minGapMs: 10000,
  windowFrames: 60,
  /** Fire awake and inference p90 above this multiple of its no-fire median for inferHoldMs -> step down (GPU contention). */
  inferRatio: 1.5, inferHoldMs: 1000, inferWindow: 60, inferMinSamples: 20, baseWindow: 90,
};

export interface StartHints { halfFloat: boolean; mobile: boolean; screenShortPx: number; maxTexture: number }

export function pickStartTier(h: StartHints): TierName {
  if (!h.halfFloat || h.maxTexture < 2048) return 'low';
  if (h.mobile || h.screenShortPx < 700) return 'medium';
  return 'high';
}

export function p90(xs: number[]): number {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(s.length * 0.9))];
}

export function p50(xs: number[]): number {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}

/** Feed render frame times; steps the tier down after sustained slow frames, up after sustained fast ones. */
export function createGovernor(start: TierName, onChange: (t: TierName) => void, q = QUALITY) {
  let tier = start;
  const win: number[] = [];
  let slowSince = -1, fastSince = -1, lastChange = -Infinity;
  let enabled = true;
  const inf: number[] = [], base: number[] = [];
  let infSlowSince = -1;
  function set(t: TierName, now: number) {
    if (t === tier) return;
    tier = t; lastChange = now; slowSince = fastSince = infSlowSince = -1; win.length = 0; inf.length = 0;
    onChange(t);
  }
  return {
    get tier() { return tier; },
    get enabled() { return enabled; },
    set enabled(v: boolean) { enabled = v; slowSince = fastSince = -1; win.length = 0; },
    /** Inference time per result. Without fire it builds the baseline; with fire awake a p90 above ratio x baseline steps the tier down. */
    inference(ms: number, fireAwake: boolean, now: number) {
      if (!enabled) return;
      if (!fireAwake) {
        base.push(ms); if (base.length > q.baseWindow) base.shift();
        inf.length = 0; infSlowSince = -1;
        return;
      }
      inf.push(ms); if (inf.length > q.inferWindow) inf.shift();
      if (base.length < q.inferMinSamples || inf.length < q.inferMinSamples) return;
      const b = p50(base);
      infSlowSince = p90(inf) > q.inferRatio * b ? (infSlowSince < 0 ? now : infSlowSince) : -1;
      const i = ORDER.indexOf(tier);
      if (infSlowSince >= 0 && now - infSlowSince >= q.inferHoldMs && now - lastChange >= q.minGapMs && i > 0) set(ORDER[i - 1], now);
    },
    /** Forces a tier (manual switch). */
    force(t: TierName, now: number) { set(t, now); },
    frame(frameMs: number, now: number) {
      if (!enabled) return;
      win.push(frameMs);
      if (win.length > q.windowFrames) win.shift();
      if (win.length < q.windowFrames / 2) return;
      const p = p90(win);
      slowSince = p > q.downMs ? (slowSince < 0 ? now : slowSince) : -1;
      fastSince = p < q.upMs ? (fastSince < 0 ? now : fastSince) : -1;
      if (now - lastChange < q.minGapMs) return;
      const i = ORDER.indexOf(tier);
      if (slowSince >= 0 && now - slowSince >= q.downHoldMs && i > 0) set(ORDER[i - 1], now);
      else if (fastSince >= 0 && now - fastSince >= q.upHoldMs && i < ORDER.length - 1) set(ORDER[i + 1], now);
    },
  };
}
