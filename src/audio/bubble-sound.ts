// Bubble sounds: a tiny pop (highpassed noise click + short sine) and a soft breath for a blow. Quiet.
import type { Engine } from './engine';
import { AUDIO } from './params';

let lastPop = 0;

export function playPop(e: Engine) {
  const v = AUDIO.pop, { ctx } = e, t = ctx.currentTime;
  if ((t - lastPop) * 1000 < v.minGapMs) return;
  lastPop = t;
  const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = v.hpLo + Math.random() * (v.hpHi - v.hpLo);
  const cg = ctx.createGain();
  cg.gain.setValueAtTime(v.gain, t); cg.gain.exponentialRampToValueAtTime(0.0001, t + v.clickMs / 1000);
  const n = e.noise(e.white);
  n.connect(hp); hp.connect(cg); cg.connect(e.out);
  n.start(t, Math.random()); n.stop(t + 0.01);
  const o = ctx.createOscillator(), og = ctx.createGain();
  o.frequency.value = v.toneHz * (1 + (Math.random() * 2 - 1) * v.toneJitter);
  og.gain.setValueAtTime(v.gain * 0.5, t); og.gain.exponentialRampToValueAtTime(0.0001, t + v.toneMs / 1000);
  o.connect(og); og.connect(e.out);
  o.start(t); o.stop(t + v.toneMs / 1000 + 0.01);
}

/** k = 0..1 stroke strength (bubble count / max). */
export function playBlow(e: Engine, k: number) {
  const v = AUDIO.blow, { ctx } = e, t = ctx.currentTime;
  const dur = v.durLo + (v.durHi - v.durLo) * k;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass';
  lp.frequency.setValueAtTime(v.lpLo, t); lp.frequency.linearRampToValueAtTime(v.lpLo + (v.lpHi - v.lpLo) * (0.4 + 0.6 * k), t + dur * 0.4);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v.gain * (0.6 + 0.4 * k), t + dur * 0.3);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  const n = e.noise(e.white);
  n.connect(lp); lp.connect(g); g.connect(e.out);
  n.start(t, Math.random()); n.stop(t + dur + 0.02);
}
