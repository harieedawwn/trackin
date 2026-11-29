// Effect switcher: a segmented control with one segment per registered effect (docs/DESIGN.md#run-screen-hud).
// Built from the effect registry, persisted in settings, hidden while only one effect exists.
import { EFFECTS } from '../effects/registry';
import { S } from './strings';
import { settings } from './settings';

export interface SwitcherOpts {
  /** Effect ids in display order. Defaults to the registry. */
  ids?: string[];
  onPick(id: string): void;
}

export function createSwitcher(host: HTMLElement, o: SwitcherOpts) {
  const ids = o.ids ?? Object.keys(EFFECTS);
  host.textContent = '';
  host.hidden = ids.length < 2;
  host.setAttribute('role', 'group');
  host.setAttribute('aria-label', S.effectPicker);
  let cur = ids.includes(settings.get().effect) ? settings.get().effect : ids[0];
  const btns = ids.map((id) => {
    const b = document.createElement('button');
    b.type = 'button'; b.dataset.effect = id; b.textContent = S.effects[id] ?? id;
    b.onclick = () => select(id, true);
    host.append(b);
    return b;
  });
  function select(id: string, notify: boolean) {
    if (!ids.includes(id)) return;
    const changed = id !== cur;
    cur = id;
    btns.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.effect === id)));
    if (changed || notify) settings.set('effect', id);
    if (changed) o.onPick(id);
  }
  select(cur, false);
  return { get current() { return cur; }, get visible() { return !host.hidden; }, select: (id: string) => select(id, false) };
}
export type Switcher = ReturnType<typeof createSwitcher>;
