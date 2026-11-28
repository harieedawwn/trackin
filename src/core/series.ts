/** Rolling window of numbers with percentiles (debug metrics). */
export function createSeries(max = 120) {
  const v: number[] = [];
  const pct = (q: number) => {
    if (!v.length) return 0;
    const s = [...v].sort((a, b) => a - b);
    return s[Math.min(s.length - 1, Math.floor(s.length * q))];
  };
  return {
    push(x: number) { if (Number.isFinite(x)) { v.push(x); if (v.length > max) v.shift(); } },
    get p50() { return pct(0.5); },
    get p95() { return pct(0.95); },
    get last() { return v.length ? v[v.length - 1] : 0; },
    get count() { return v.length; },
    clear() { v.length = 0; },
  };
}
export type Series = ReturnType<typeof createSeries>;
