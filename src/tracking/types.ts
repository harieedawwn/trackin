export interface TrackedHand {
  id: number;
  handedness: 'Left' | 'Right';
  score: number;
  /** 21*3, px in display space after crop+mirror, z relative. */
  screen: Float32Array;
  /** 21*3, metres, hand-centred. */
  world: Float32Array;
  /** wrist -> middle MCP distance in screen px. */
  scalePx: number;
  coasting: boolean;
  /** ms, frame timestamp. */
  t: number;
}

export interface TrackerFrame {
  t: number;
  hands: TrackedHand[];
  videoSlot: number;
}

/** Raw detection for one frame: normalized image coords, before crop/mirror. */
export interface RawHand {
  handedness: 'Left' | 'Right';
  score: number;
  landmarks: Float32Array; // 21*3 normalized
  world: Float32Array; // 21*3 metres
}

export interface Tracker {
  id: string;
  init(onProgress?: (fraction: number) => void): Promise<void>;
  /** Runs on the exact frame that was uploaded to the video texture. */
  process(frame: HTMLVideoElement, timestampMs: number): RawHand[];
  readonly delegate: string;
  dispose(): void;
}
