// Bubble Lab sliders: one section per BUBBLE_GROUPS entry, appended to the lab sheet (data-fx="bubble").
import { S } from '../app/strings';
import { BUBBLE_DEFS, BUBBLE_GROUPS, type BubbleKey, type BubbleParams } from '../effects/bubble/params';
import { el, decimals } from './panel';

export function addBubbleSliders(sheet: HTMLElement, params: BubbleParams, onChange: () => void) {
  for (const g of Object.keys(BUBBLE_GROUPS) as (keyof typeof BUBBLE_GROUPS)[]) {
    const sec = el('section', 'grp');
    sec.dataset.fx = 'bubble';
    sec.append(el('h2', '', S.bubble.groups[g]));
    for (const k of BUBBLE_GROUPS[g] as readonly BubbleKey[]) {
      const [, min, max, step] = BUBBLE_DEFS[k];
      const lab = el('label', 'slider');
      const r = el('input'); r.type = 'range'; r.min = String(min); r.max = String(max); r.step = String(step); r.dataset.k = k;
      r.value = String(params[k]);
      const out = el('output'); out.value = params[k].toFixed(decimals(step));
      r.oninput = () => { params[k] = Number(r.value); out.value = params[k].toFixed(decimals(step)); onChange(); };
      lab.append(el('span', 'lbl', S.bubble.p[k]), r, out);
      sec.append(lab);
    }
    sheet.append(sec);
  }
}
