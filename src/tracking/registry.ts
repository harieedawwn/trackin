import type { Tracker } from './types';
import { createHandTracker } from './hand-tracker';

// One line per tracker. Pose / holistic get added here (docs/spec/roadmap.md).
export const trackers: Record<string, () => Tracker> = {
  hand: createHandTracker,
};
