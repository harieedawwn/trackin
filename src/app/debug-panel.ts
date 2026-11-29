import { S } from './strings';
import { SMOOTH_PRESETS, type SmoothPreset } from '../tracking/params';
import type { Mode } from './tracking-driver';
import type { CamPref } from '../camera/plan';
import type { HandDebug } from '../gestures/types';
import type { PipelineHand } from '../tracking/pipeline';

interface Hooks {
  setPreset(p: SmoothPreset): void;
  setMode(m: Mode): void;
  startRecord(): void;
  getRecording(): string | null;
  getMetrics(): string;
  getCamPref(): CamPref;
  setCamPref(p: CamPref): void;
  getBlur(): 'auto' | 'off';
  setBlur(v: 'auto' | 'off'): void;
  getReacquire(): 'off' | 'on';
  setReacquire(v: 'off' | 'on'): void;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids);
  return e;
}

/** Debug-only panel: smoothing presets + live sliders, inference mode, recorder, per-hand measures. */
export function createDebugPanel(root: HTMLElement, hooks: Hooks) {
  const D = S.debug;
  const cur: SmoothPreset = structuredClone(SMOOTH_PRESETS.balanced);
  const push = () => hooks.setPreset(cur);

  const presetRow = el('div', { className: 'row' });
  const pbtns = (Object.keys(SMOOTH_PRESETS) as (keyof typeof SMOOTH_PRESETS)[]).map((k) => {
    const b = el('button', { type: 'button', className: 'quiet', textContent: D.presets[k] });
    b.onclick = () => {
      Object.assign(cur, structuredClone(SMOOTH_PRESETS[k]));
      pbtns.forEach((x) => x.classList.toggle('on', x === b));
      sliders.forEach((s) => s.sync());
      push();
    };
    if (k === 'balanced') b.classList.add('on');
    presetRow.append(b);
    return b;
  });

  // All filter numbers are in hand sizes per second, so the sliders mean the same on every screen.
  const both = (f: (q: SmoothPreset['screen']) => void) => { f(cur.screen); f(cur.world); };
  const defs: { label: string; get(): number; set(v: number): void; min: number; max: number; step: number }[] = [
    { label: D.minCutoff, get: () => cur.screen.minCutoff, set: (v) => both((q) => { q.minCutoff = v; }), min: 0.1, max: 6, step: 0.1 },
    { label: D.beta, get: () => cur.screen.beta, set: (v) => both((q) => { q.beta = v; }), min: 0, max: 30, step: 0.5 },
    { label: D.dCutoff, get: () => cur.screen.dCutoff, set: (v) => both((q) => { q.dCutoff = v; }), min: 1, max: 30, step: 1 },
    { label: D.speedFloor, get: () => cur.screen.speedFloor ?? 0, set: (v) => both((q) => { q.speedFloor = v; }), min: 0, max: 3, step: 0.1 },
    { label: D.comp, get: () => cur.screen.comp ?? 0, set: (v) => both((q) => { q.comp = v; }), min: 0, max: 1, step: 0.1 },
    { label: D.tipBoost, get: () => cur.tipBoost, set: (v) => { cur.tipBoost = v; }, min: 1, max: 3, step: 0.1 },
  ];
  const sliders = defs.map((d) => {
    const input = el('input', { type: 'range', min: String(d.min), max: String(d.max), step: String(d.step), value: String(d.get()) });
    const val = el('span', { textContent: String(d.get()) });
    input.oninput = () => { d.set(+input.value); val.textContent = (+input.value).toString(); pbtns.forEach((x) => x.classList.remove('on')); push(); };
    const label = el('label', {}, el('span', { textContent: d.label }), input, val);
    root.append(label);
    return { sync() { input.value = String(d.get()); val.textContent = String(d.get()); } };
  });

  const modeSel = el('select', { ariaLabel: D.mode });
  (['auto', 'main', 'worker'] as Mode[]).forEach((m) => modeSel.append(el('option', { value: m, textContent: D.modes[m] })));
  modeSel.onchange = () => hooks.setMode(modeSel.value as Mode);

  const rec = el('button', { type: 'button', className: 'quiet', textContent: D.record });
  const dl = el('button', { type: 'button', className: 'quiet', textContent: D.download, hidden: true });
  const cp = el('button', { type: 'button', className: 'quiet', textContent: D.copy, hidden: true });
  rec.onclick = () => { rec.disabled = true; rec.textContent = D.recording; dl.hidden = cp.hidden = true; hooks.startRecord(); };
  dl.onclick = () => {
    const json = hooks.getRecording(); if (!json) return;
    const a = el('a', { href: URL.createObjectURL(new Blob([json], { type: 'application/json' })), download: `trackin-${Date.now()}.json` });
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  cp.onclick = async () => {
    const json = hooks.getRecording(); if (!json) return;
    try { await navigator.clipboard.writeText(json); cp.textContent = D.copied; setTimeout(() => { cp.textContent = D.copy; }, 1500); } catch { /* clipboard blocked */ }
  };
  const prefSel = el('select', { ariaLabel: D.camPref });
  (['smooth', 'sharp'] as CamPref[]).forEach((p) => prefSel.append(el('option', { value: p, textContent: `${D.camPref}: ${D.camPrefs[p]}` })));
  prefSel.value = hooks.getCamPref();
  prefSel.onchange = () => hooks.setCamPref(prefSel.value as CamPref);
  const blurSel = el('select', { ariaLabel: D.blur });
  (['auto', 'off'] as const).forEach((v) => blurSel.append(el('option', { value: v, textContent: `${D.blur}: ${D.blurOpts[v]}` })));
  blurSel.value = hooks.getBlur();
  blurSel.onchange = () => hooks.setBlur(blurSel.value as 'auto' | 'off');
  const reSel = el('select', { ariaLabel: D.reacquire });
  (['off', 'on'] as const).forEach((v) => reSel.append(el('option', { value: v, textContent: `${D.reacquire}: ${D.reacquireOpts[v]}` })));
  reSel.value = hooks.getReacquire();
  reSel.onchange = () => hooks.setReacquire(reSel.value as 'off' | 'on');
  const cm = el('button', { type: 'button', className: 'quiet', textContent: D.copyMetrics });
  cm.onclick = async () => {
    try { await navigator.clipboard.writeText(hooks.getMetrics()); cm.textContent = D.copied; setTimeout(() => { cm.textContent = D.copyMetrics; }, 1500); } catch { /* clipboard blocked */ }
  };
  const measures = el('pre', { id: 'measures' });
  root.prepend(presetRow);
  root.append(el('div', { className: 'row' }, modeSel, prefSel), el('div', { className: 'row' }, blurSel, reSel), el('div', { className: 'row' }, cm, rec, dl, cp), measures);

  return {
    recordDone() { rec.disabled = false; rec.textContent = D.record; dl.hidden = cp.hidden = false; },
    recordProgress(f: number) { if (rec.disabled) rec.textContent = `${D.recording} ${Math.round(f * 100)}%`; },
    showMeasures(hands: PipelineHand[], g: HandDebug[] = []) {
      measures.textContent = hands.length ? hands.map((h) => {
        const m = h.pinch;
        return `${D.hand} #${h.id} ${h.handedness}${h.coasting ? ' (' + D.coasting + ')' : ''}\n` +
          ` ${D.state} ${S.debug.states[g.find((x) => x.id === h.id)?.state as 'idle'] ?? '—'}  rFull ${(g.find((x) => x.id === h.id)?.rFull ?? 0).toFixed(2)}\n` +
          ` r ${m.r.toFixed(2)}  ${D.open} ${m.openness.toFixed(2)}  d/dt ${m.dOpen.toFixed(1)}\n` +
          ` gap ${(m.gap * 100).toFixed(1)}cm  size ${(m.handSize * 100).toFixed(1)}cm  px ${h.scalePx.toFixed(0)}`;
      }).join('\n') : D.noHand;
    },
    setModeLabel(m: Mode) { modeSel.value = m; },
  };
}
