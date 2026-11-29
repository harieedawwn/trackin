// Gesture gating: only the gesture of the active effect runs; switching resets the old one first
// (its die / film:pop events still reach the old effect), so effects never trigger each other.
import { GESTURES } from './registry';
import type { Emit, Gesture } from './types';
import type { PipelineHand } from '../tracking/pipeline';

export function createGestureGate(emit: Emit, id: string) {
  let cur: Gesture = (GESTURES[id] ?? GESTURES.pinch)(emit);
  return {
    get id() { return cur.id; },
    update: (hands: PipelineHand[], t: number) => cur.update(hands, t),
    debug: () => cur.debug(),
    reset: () => cur.reset(),
    /** Resets the running gesture, then starts `next`. */
    set(next: string) { if (next === cur.id) return; cur.reset(); cur = (GESTURES[next] ?? GESTURES.pinch)(emit); },
  };
}
