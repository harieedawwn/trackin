// Run HUD: brand mark, settings / sound / camera-switch buttons. Nothing else (docs/DESIGN.md#run-screen-hud).
import { S } from './strings';
import { ICON } from './icons';
import { settings } from './settings';

const $ = (id: string) => document.getElementById(id)!;

export interface HudHooks { openSettings(from: HTMLElement): void; switchCamera(): void; soundChanged(on: boolean): void }

export function createHud(h: HudHooks) {
  const hud = $('hud');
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

  return {
    show() { hud.hidden = false; },
    hide() { hud.hidden = true; },
    setSwitchVisible(v: boolean) { bSw.hidden = !v; },
    paintSound,
  };
}
export type Hud = ReturnType<typeof createHud>;
