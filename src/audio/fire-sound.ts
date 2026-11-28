// Fire sound: continuous bed + Poisson crackle (driven by intensity), one-shot ignite and release.
import type { Engine } from './engine';
import { AUDIO } from './params';

export interface FireSound {
  /** level 0..1 (0 = silent); call every frame while a fire exists. */
  setLevel(level: number): void;
  ignite(): void;
  release(): void;
  setVariants(v: { bed?: number; crackle?: number; ignite?: number; release?: number }): void;
  /** Stops all scheduling (tab hidden); the bed is muted. */
  suspend(): void;
  dispose(): void;
}

export function createFireSound(e: Engine): FireSound {
  const { ctx } = e;
  const pick = { bed: 0, crackle: 0, ignite: 0, release: 0 };
  let level = 0, smooth = 0, nextCrackle = 0, last = 0, wobT = 0, wob = 0;

  const bedGain = ctx.createGain(); bedGain.gain.value = 0;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = AUDIO.bed[0].lpLo;
  const src = e.noise(e.brown, true);
  src.connect(lp); lp.connect(bedGain); bedGain.connect(e.out);
  src.start();
  const crackBus = ctx.createGain(); crackBus.gain.value = 0; crackBus.connect(e.out);

  function crackle(t: number, v: typeof AUDIO.crackle[number], lvl: number) {
    const pop = Math.random() < v.pop;
    const g = ctx.createGain(), bp = ctx.createBiquadFilter();
    bp.type = pop ? 'lowpass' : 'bandpass';
    bp.frequency.value = pop ? 380 : v.bpLo + Math.random() * (v.bpHi - v.bpLo);
    bp.Q.value = pop ? 0.7 : 2.5;
    const dur = pop ? 0.05 : 0.002 + Math.random() * 0.006;
    const a = v.gain * (0.25 + Math.random() * 0.75) * (pop ? 1.4 : 1) * (0.4 + 0.6 * lvl);
    g.gain.setValueAtTime(a, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const n = e.noise(e.white);
    n.connect(bp); bp.connect(g); g.connect(crackBus);
    n.start(t, Math.random()); n.stop(t + dur + 0.01);
  }

  /** Called per frame from `setLevel`: smooths the level, updates bed filter and schedules crackles. */
  function tick() {
    const t = ctx.currentTime, dt = last ? Math.min(0.1, t - last) : 0.016;
    last = t;
    smooth += (level - smooth) * (1 - Math.exp(-dt / AUDIO.bedTau));
    const b = AUDIO.bed[pick.bed], c = AUDIO.crackle[pick.crackle];
    wobT -= dt;
    if (wobT <= 0) { wobT = 0.15 + Math.random() * 0.3; wob = (Math.random() * 2 - 1) * b.wobble; }
    const g = b.gain * smooth * (1 + wob * 0.5);
    bedGain.gain.setTargetAtTime(g, t, 0.05);
    lp.frequency.setTargetAtTime(b.lpLo + (b.lpHi - b.lpLo) * smooth * (1 + wob * 0.3), t, 0.05);
    crackBus.gain.setTargetAtTime(smooth > 0.01 ? 1 : 0, t, 0.05);
    if (smooth < 0.02) { nextCrackle = 0; return; }
    const rate = c.rateLo + (c.rateHi - c.rateLo) * smooth;
    if (nextCrackle < t) nextCrackle = t;
    while (nextCrackle < t + AUDIO.crackleAhead) {
      crackle(nextCrackle, c, smooth);
      nextCrackle += -Math.log(1 - Math.random()) / rate;
    }
  }

  return {
    setLevel(l) { level = Math.max(0, Math.min(1, l)); tick(); },
    ignite() {
      const v = AUDIO.ignite[pick.ignite], t = ctx.currentTime;
      const lpf = ctx.createBiquadFilter(); lpf.type = 'lowpass'; lpf.Q.value = 0.9;
      lpf.frequency.setValueAtTime(v.sweepLo, t);
      lpf.frequency.exponentialRampToValueAtTime(v.sweepHi, t + v.dur);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(v.gain, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t + v.dur + v.decay);
      const n = e.noise(e.white); n.connect(lpf); lpf.connect(g); g.connect(e.out);
      n.start(t, Math.random()); n.stop(t + v.dur + v.decay + 0.05);
      const th = ctx.createOscillator(), tg = ctx.createGain();
      th.frequency.setValueAtTime(90, t); th.frequency.exponentialRampToValueAtTime(48, t + 0.18);
      tg.gain.setValueAtTime(v.thump * 0.6, t); tg.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
      th.connect(tg); tg.connect(e.out); th.start(t); th.stop(t + 0.25);
    },
    release() {
      const v = AUDIO.release[pick.release], t = ctx.currentTime;
      const lpf = ctx.createBiquadFilter(); lpf.type = 'lowpass'; lpf.Q.value = 0.7;
      lpf.frequency.setValueAtTime(v.sweepHi, t);
      lpf.frequency.exponentialRampToValueAtTime(v.sweepLo, t + v.dur);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(v.gain, t + 0.04);
      g.gain.exponentialRampToValueAtTime(0.0001, t + v.dur);
      const n = e.noise(e.white); n.connect(lpf); lpf.connect(g); g.connect(e.out);
      n.start(t, Math.random()); n.stop(t + v.dur + 0.05);
      const r = ctx.createOscillator(), rg = ctx.createGain();
      r.frequency.value = v.rumbleHz;
      rg.gain.setValueAtTime(0.0001, t); rg.gain.exponentialRampToValueAtTime(v.gain * 0.7, t + 0.08);
      rg.gain.exponentialRampToValueAtTime(0.0001, t + v.dur + 0.3);
      r.connect(rg); rg.connect(e.out); r.start(t); r.stop(t + v.dur + 0.35);
    },
    setVariants(v) { Object.assign(pick, v); },
    suspend() { level = 0; smooth = 0; bedGain.gain.value = 0; crackBus.gain.value = 0; nextCrackle = 0; last = 0; },
    dispose() { try { src.stop(); } catch { /* already stopped */ } bedGain.disconnect(); crackBus.disconnect(); },
  };
}
