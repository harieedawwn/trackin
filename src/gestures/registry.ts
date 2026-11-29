// Gesture registry: one line per gesture. Effects name theirs in `Effect.gesture`.
import type { Emit, Gesture } from './types';
import { createPinchGesture } from './hub';
import { createRingGesture } from './ring-hub';

export const GESTURES: Record<string, (emit: Emit) => Gesture> = {
  pinch: createPinchGesture,
  ring: createRingGesture,
};
