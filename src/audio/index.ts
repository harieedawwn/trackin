// App audio facade: sound on/off (persisted), fire sound driven by gesture events + sim energy, UI taps.
import type { GestureEvent } from '../effects/types';
import { unlockAudio, getEngine, type Engine } from './engine';
import { createFireSound, type FireSound } from './fire-sound';
import { playTap } from './ui-sound';

let on = true;
const variant = { bed: 0, crackle: 0, ignite: 0, release: 0, tap: 0 };

export const audio = {
  get enabled() { return on; },
  setEnabled(v: boolean) { on = v; if (!v) fire?.suspend(); },
  /** Must run inside a user gesture the first time. */
  unlock(): Engine | null {
    const e = unlockAudio();
    if (e && !fire) { fire = createFireSound(e); fire.setVariants(variant); }
    return e;
  },
  tap() { const e = getEngine(); if (e && audio.enabled) playTap(e, variant.tap); },
  /** Gesture events from the pinch hub or the pointer. */
  onGesture(ev: GestureEvent) {
    if (!fire || !audio.enabled) return;
    if (ev.type === 'ignite') fire.ignite();
    else if (ev.type === 'release') fire.release();
  },
  /** Per frame while a fire burns: level 0..1; call with 0 when nothing burns. */
  level(l: number) { if (fire && audio.enabled) fire.setLevel(l); else fire?.suspend(); },
  suspend() { fire?.suspend(); const e = getEngine(); if (e && e.ctx.state === 'running') void e.ctx.suspend(); },
  resume() { const e = getEngine(); if (e && e.ctx.state === 'suspended') void e.ctx.resume(); },
  setVariant(k: keyof typeof variant, i: number) { variant[k] = i; fire?.setVariants(variant); },
  fireSound(): FireSound | null { return fire; },
};
let fire: FireSound | null = null;
