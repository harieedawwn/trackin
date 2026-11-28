// Run HUD: icon buttons, pyrometer readouts, first-run gesture strip.
import { S } from './strings';
import { ICON, GESTURE } from './icons';
import { createReadouts } from './readout';
import { settings } from './settings';
import { UI } from './params';
import type { GestureEvent } from '../effects/types';

const $ = (id: string) => document.getElementById(id)!;

export function renderStrip(host: HTMLElement) {
  host.textContent = '';
  for (const k of ['touch', 'open', 'full'] as const) {
    const li = document.createElement('li');
    li.innerHTML = GESTURE[k];
    const t = document.createElement('span'); t.textContent = S.gestures[k]; li.append(t);
    host.append(li);
  }
}

export interface HudHooks { openSettings(from: HTMLElement): void; switchCamera(): void; soundChanged(on: boolean): void }

export function createHud(h: HudHooks) {
  const hud = $('hud'), strip = $('run-strip');
  const readouts = createReadouts($('readouts'));
  const bSet = $('btn-settings'), bSnd = $('btn-sound'), bSw = $('btn-switch');
  bSet.innerHTML = ICON.sliders; bSet.setAttribute('aria-label', S.hud.settings);
  bSw.innerHTML = ICON.switchCam; bSw.setAttribute('aria-label', S.switchCam);
  bSet.onclick = () => h.openSettings(bSet);
  bSw.onclick = () => h.switchCamera();
  function paintSound() {
    const on = settings.get().sound;
    bSnd.innerHTML = on ? ICON.volumeOn : ICON.volumeOff;
    bSnd.setAttribute('aria-label', on ? S.hud.soundOff : S.hud.soundOn);
    bSnd.setAttribute('aria-pressed', String(!on));
  }
  bSnd.onclick = () => { settings.set('sound', !settings.get().sound); paintSound(); h.soundChanged(settings.get().sound); };
  paintSound();
  renderStrip(strip);

  let cameraMode = false, stripShown = false, noHandSince = 0, igniteSeen = settings.get().seenStrip;
  function showStrip(v: boolean) {
    if (v === stripShown) return;
    stripShown = v;
    if (v) { strip.hidden = false; void strip.offsetWidth; strip.classList.remove('fade'); }
    else { strip.classList.add('fade'); setTimeout(() => { if (!stripShown) strip.hidden = true; }, UI.revealMs); }
  }

  return {
    show(camera: boolean) {
      cameraMode = camera; hud.hidden = false; noHandSince = 0;
      showStrip(camera && !igniteSeen);
    },
    hide() { hud.hidden = true; },
    setSwitchVisible(v: boolean) { bSw.hidden = !v; },
    paintSound,
    onGesture(e: GestureEvent) {
      if (e.type === 'ignite') { igniteSeen = true; settings.set('seenStrip', true); showStrip(false); noHandSince = 0; }
    },
    /** Per drawn frame. `seen` = hands currently tracked (camera mode only). */
    frame(now: number, peakK: number, open: number, burning: number, seen: number) {
      readouts.update(now, peakK, open, burning);
      if (!cameraMode) return;
      if (seen > 0) { noHandSince = 0; if (igniteSeen) showStrip(false); }
      else {
        if (!noHandSince) noHandSince = now;
        else if (now - noHandSince > UI.noHandMs) showStrip(true);
      }
    },
  };
}
export type Hud = ReturnType<typeof createHud>;
