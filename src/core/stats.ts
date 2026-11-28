import { CORE } from './params';

/** Counts events and reports a rate per second over a sliding window. */
export function createRate() {
  let count = 0, since = performance.now(), rate = 0;
  return {
    tick() {
      count++;
      const now = performance.now();
      if (now - since >= CORE.statsWindowMs) { rate = (count * 1000) / (now - since); count = 0; since = now; }
    },
    get value() { return rate; },
    reset() { count = 0; since = performance.now(); rate = 0; },
  };
}
