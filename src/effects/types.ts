// Effect interface (docs/spec/roadmap.md#effects). Effects never see MediaPipe results directly.
import type { Tier } from '../core/quality';
import type { CoverFit } from '../camera/cover-fit';

export interface EffectHand {
  id: number;
  /** Thumb tip -> index tip, px in canvas space. */
  seg: [number, number, number, number];
  /** Hand size in canvas px (perspective). */
  scalePx: number;
}
export interface EffectFrame { t: number; width: number; height: number; hands: EffectHand[] }

export type GestureEvent =
  | { type: 'ignite'; handId: number }
  | { type: 'intensity'; handId: number; o: number }
  | { type: 'release'; handId: number; pos: [number, number]; vel: [number, number] }
  | { type: 'die'; handId: number };

/** What the effect composites over: the camera (or a plate) texture and its cover-fit. */
export interface Scene { tex: WebGLTexture; fit: CoverFit }
export interface RenderTarget { fbo: WebGLFramebuffer | null; width: number; height: number; scene: Scene }

export interface Effect {
  readonly id: string;
  readonly needs: readonly ('hand' | 'pose')[];
  init(gl: WebGL2RenderingContext, tier: Tier): void;
  onGesture(e: GestureEvent): void;
  step(dt: number, frame: EffectFrame): void;
  render(target: RenderTarget): void;
  /** False when nothing burns and nothing glows: callers may skip the loop. */
  readonly awake: boolean;
  dispose(): void;
}
