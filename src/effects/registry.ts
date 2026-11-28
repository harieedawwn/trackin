// Effect registry: one line per effect. A picker appears in the UI only when there are >= 2.
import type { Effect } from './types';
import { createFire } from './fire';

export const EFFECTS: Record<string, () => Effect> = {
  fire: createFire,
};
