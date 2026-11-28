// UI tap: dry "tách" (4 ms highpassed noise) over a low "cộc" (sine dropping ~15%). No blips, no bells.
import type { Engine } from './engine';
import { AUDIO } from './params';

export function playTap(e: Engine, variant = 0) {
  const v = AUDIO.tap[variant] ?? AUDIO.tap[0];
  const { ctx } = e, t = ctx.currentTime;
  const pitch = 1 + (Math.random() * 2 - 1) * AUDIO.tapPitchJitter;
  const g = ctx.createGain();
  g.gain.setValueAtTime(v.gain, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + v.decay);
  const body = ctx.createOscillator();
  body.frequency.setValueAtTime(v.bodyHz * pitch, t);
  body.frequency.exponentialRampToValueAtTime(v.bodyHz * pitch * (1 - v.drop), t + 0.06);
  body.connect(g); g.connect(e.out);
  body.start(t); body.stop(t + v.decay + 0.02);

  const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = v.clickHp * pitch;
  const cg = ctx.createGain();
  cg.gain.setValueAtTime(v.gain * 0.6, t);
  cg.gain.exponentialRampToValueAtTime(0.0001, t + 0.004);
  const n = e.noise(e.white);
  n.connect(hp); hp.connect(cg); cg.connect(e.out);
  n.start(t, Math.random()); n.stop(t + 0.01);
}
