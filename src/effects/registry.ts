// Effect registry: one line per effect. A picker appears in the UI only when there are >= 2.
import type { Effect } from './types';
import { createFire } from './fire';
import { createBubbles } from './bubble';

export const EFFECTS: Record<string, () => Effect> = {
  fire: createFire,
  bubble: createBubbles,
};
