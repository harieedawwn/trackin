// Web Audio context: created and resumed on the first user gesture (iOS needs this), shared noise buffers.
import { AUDIO } from './params';

export interface Engine {
  readonly ctx: AudioContext;
  readonly out: GainNode;
  white: AudioBuffer;
  brown: AudioBuffer;
  noise(buf: AudioBuffer, loop?: boolean): AudioBufferSourceNode;
}

function makeNoise(ctx: AudioContext, brown: boolean) {
  const n = ctx.sampleRate * 2;
  const b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0);
  let last = 0;
  for (let i = 0; i < n; i++) {
    const w = Math.random() * 2 - 1;
    if (brown) { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w;
  }
  return b;
}

let engine: Engine | null = null;

/** Call from a user gesture. Returns null when Web Audio is missing. */
export function unlockAudio(): Engine | null {
  if (engine) { if (engine.ctx.state === 'suspended') void engine.ctx.resume(); return engine; }
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  const ctx = new AC();
  const out = ctx.createGain();
  out.gain.value = AUDIO.master;
  out.connect(ctx.destination);
  const white = makeNoise(ctx, false), brown = makeNoise(ctx, true);
  engine = {
    ctx, out, white, brown,
    noise(buf, loop = false) {
      const s = ctx.createBufferSource();
      s.buffer = buf; s.loop = loop;
      return s;
    },
  };
  void ctx.resume();
  return engine;
}

export function getEngine(): Engine | null { return engine; }
