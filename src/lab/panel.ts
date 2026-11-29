// Fire Lab side sheet: presets, tier, camera, copy JSON, grouped sliders for every fire param.
import { S } from '../app/strings';
import { FIRE_GROUPS, FIRE_DEFS, presetParams, type FireKey, type FireParams, type PresetName, type GroupName } from '../effects/fire/params';
import type { TierName } from '../core/quality';

export interface PanelHooks {
  params: FireParams;
  onChange(): void;
  onTier(t: TierName | 'auto'): void;
  onCamera(): void;
  tierInfo(): string;
  /** Effect switch (lab only): ids in order + current. */
  effects?: { ids: string[]; current: string; pick(id: string): void };
  /** JSON copied by `Sao chép thông số` (defaults to the fire params). */
  copyJSON?(): string;
}

export const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
};
export const decimals = (step: number) => Math.max(0, -Math.floor(Math.log10(step) + 1e-9));

function seg<T extends string>(items: [T, string][], pick: (v: T) => void, initial: T) {
  const box = el('div', 'seg');
  const btns = items.map(([v, label]) => {
    const b = el('button', '', label);
    b.type = 'button';
    b.setAttribute('aria-pressed', String(v === initial));
    b.onclick = () => { btns.forEach((x) => x.setAttribute('aria-pressed', String(x === b))); pick(v); };
    box.append(b);
    return b;
  });
  return { box, clear() { btns.forEach((x) => x.setAttribute('aria-pressed', 'false')); } };
}

export function createPanel(root: HTMLElement, h: PanelHooks, openByDefault: boolean) {
  const sheet = el('aside', 'sheet'); sheet.id = 'sheet';
  sheet.hidden = !openByDefault;
  const toggle = el('button', 'icon-btn', S.lab.params); toggle.id = 'sheet-toggle'; toggle.type = 'button';
  toggle.setAttribute('aria-expanded', String(openByDefault));
  toggle.onclick = () => {
    sheet.hidden = !sheet.hidden;
    toggle.setAttribute('aria-expanded', String(!sheet.hidden));
    toggle.textContent = sheet.hidden ? S.lab.params : S.lab.close;
  };
  if (openByDefault) toggle.textContent = S.lab.close;

  const inputs = new Map<FireKey, { r: HTMLInputElement; out: HTMLOutputElement }>();
  const sync = () => inputs.forEach(({ r, out }, k) => {
    r.value = String(h.params[k]);
    out.value = h.params[k].toFixed(decimals(FIRE_DEFS[k][3]));
  });

  const top = el('div', 'sheet-top');
  const tierRow = el('div', 'row'); tierRow.append(el('span', 'lbl', S.lab.tier));
  const tiers = seg<TierName | 'auto'>([['auto', S.lab.tiers.auto], ['high', S.lab.tiers.high], ['medium', S.lab.tiers.medium], ['low', S.lab.tiers.low]], h.onTier, 'auto');
  tierRow.append(tiers.box);
  const presets = seg<PresetName>([['candle', S.lab.presets.candle], ['campfire', S.lab.presets.campfire], ['torch', S.lab.presets.torch]],
    (n) => { Object.assign(h.params, presetParams(n)); sync(); h.onChange(); }, 'campfire');
  const acts = el('div', 'row');
  const cam = el('button', 'quiet', S.lab.useCamera); cam.id = 'btn-camera'; cam.type = 'button'; cam.onclick = h.onCamera;
  const copy = el('button', '', S.lab.copy); copy.id = 'btn-copy'; copy.type = 'button';
  const note = el('span', 'note'); note.id = 'copy-note'; note.setAttribute('role', 'status');
  copy.onclick = async () => {
    const json = h.copyJSON?.() ?? JSON.stringify({ tier: h.tierInfo(), params: h.params }, null, 1);
    let ok = false;
    try { await navigator.clipboard.writeText(json); ok = true; } catch {
      const ta = el('textarea'); ta.value = json; document.body.append(ta); ta.select();
      try { ok = document.execCommand('copy'); } catch { ok = false; }
      ta.remove();
    }
    note.textContent = ok ? S.lab.copied : S.lab.copyFail;
    setTimeout(() => { note.textContent = ''; }, 2000);
  };
  acts.append(cam, copy, note);
  presets.box.dataset.fx = 'fire';
  if (h.effects) {
    const fxRow = el('div', 'row'); fxRow.append(el('span', 'lbl', S.effectPicker));
    const fxSeg = seg<string>(h.effects.ids.map((id) => [id, S.effects[id] ?? id]), (id) => h.effects!.pick(id), h.effects.current);
    fxSeg.box.id = 'lab-effect';
    fxRow.append(fxSeg.box);
    top.append(fxRow);
  }
  top.append(tierRow, presets.box, acts);
  sheet.append(top);

  for (const g of Object.keys(FIRE_GROUPS) as GroupName[]) {
    const sec = el('section', 'grp');
    sec.dataset.fx = 'fire';
    sec.append(el('h2', '', S.lab.groups[g]));
    for (const k of Object.keys(FIRE_GROUPS[g]) as FireKey[]) {
      const [, min, max, step] = FIRE_DEFS[k];
      const lab = el('label', 'slider');
      const name = el('span', 'lbl', S.fire.p[k]);
      const r = el('input'); r.type = 'range'; r.min = String(min); r.max = String(max); r.step = String(step); r.dataset.k = k;
      const out = el('output');
      r.oninput = () => {
        h.params[k] = Number(r.value);
        out.value = h.params[k].toFixed(decimals(step));
        presets.clear();
        h.onChange();
      };
      lab.append(name, r, out);
      sec.append(lab);
      inputs.set(k, { r, out });
    }
    sheet.append(sec);
  }
  sync();
  root.append(sheet);
  return {
    toggle, sync, sheet,
    /** Shows only the sections of one effect (data-fx). */
    showEffect(id: string) { sheet.querySelectorAll<HTMLElement>('[data-fx]').forEach((e) => { e.hidden = e.dataset.fx !== id; }); },
    setCameraLabel(on: boolean) { cam.textContent = on ? S.lab.usePlate : S.lab.useCamera; },
  };
}
