import type { EffectHand, GestureEvent } from '../effects/types';
import type { PipelineHand } from '../tracking/pipeline';

export interface HandDebug { id: number; state: string; r: number; openness: number; rFull: number }

/** A gesture turns tracked hands into effect events + the hands that currently feed the effect. */
export interface Gesture {
  readonly id: string;
  update(hands: PipelineHand[], t: number): EffectHand[];
  debug(): HandDebug[];
  reset(): void;
}
export type Emit = (e: GestureEvent) => void;
