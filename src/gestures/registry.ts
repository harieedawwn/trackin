// Gesture registry: one line per gesture.
import type { Emit, Gesture } from './types';
import { createPinchGesture } from './hub';

export const GESTURES: Record<string, (emit: Emit) => Gesture> = {
  pinch: createPinchGesture,
};
