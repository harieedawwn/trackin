// Pyrometer readout (DESIGN.md#readout): peak temperature in the fire's blackbody colour, wdth follows intensity.
import { S } from './strings';
import { blackbodyRGB } from '../effects/fire/blackbody';
import { READOUT } from './params';

interface Row { root: HTMLElement; num: HTMLElement; mark: HTMLElement; k: number }

export function createReadouts(host: HTMLElement) {
  const rows: Row[] = [];
  let smoothK = 0, lastT = 0;

  function make(): Row {
    const root = document.createElement('div'); root.className = 'readout';
    const lab = document.createElement('div'); lab.className = 'lab'; lab.textContent = S.readout.label;
    const num = document.createElement('div'); num.className = 'num none'; num.textContent = S.readout.none;
    const scale = document.createElement('div'); scale.className = 'scale'; scale.setAttribute('aria-hidden', 'true');
    scale.innerHTML = '<i class="line"></i>';
    for (let i = 0; i < READOUT.ticks; i++) {
      const t = document.createElement('i'); t.className = 'tick' + (i === READOUT.ticks - 1 ? ' end' : '');
      t.style.left = (100 * i / (READOUT.ticks - 1)) + '%'; scale.append(t);
    }
    const mark = document.createElement('i'); mark.className = 'mark'; mark.style.left = '0%'; scale.append(mark);
    root.append(lab, num, scale); host.append(root);
    return { root, num, mark, k: 0 };
  }
  const fmt = (k: number) => String(Math.round(k / 10) * 10).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + ' ' + S.readout.unit;

  return {
    /** peakK 0 = no fire; open 0..1 of the primary hand; count = number of hands burning (1 or 2 readouts). */
    update(now: number, peakK: number, open: number, count: number) {
      const dt = lastT ? Math.min(0.1, (now - lastT) / 1000) : 0.016; lastT = now;
      smoothK = peakK > 0 ? (smoothK > 0 ? smoothK + (peakK - smoothK) * (1 - Math.exp(-dt / READOUT.tau)) : peakK) : 0;
      const n = Math.max(1, Math.min(2, count));
      while (rows.length < n) rows.push(make());
      while (rows.length > n) rows.pop()!.root.remove();
      rows.forEach((r, i) => {
        r.root.classList.toggle('compact', n > 1);
        const on = smoothK > 0;
        r.num.classList.toggle('none', !on);
        const txt = on ? fmt(smoothK) : S.readout.none;
        if (r.num.textContent !== txt) r.num.textContent = txt;
        if (on) {
          const [R, G, B] = blackbodyRGB(smoothK);
          const c = (v: number) => Math.round(255 * Math.min(1, Math.max(0, v)) ** (1 / 2.2));
          const col = `rgb(${c(R)},${c(G)},${c(B)})`;
          r.num.style.color = col; r.root.style.setProperty('--live', col);
          r.num.style.setProperty('--wdth', String(Math.round(READOUT.wdthLo + (READOUT.wdthHi - READOUT.wdthLo) * open)));
        } else { r.num.style.color = ''; }
        r.mark.style.left = (on ? 100 * (i === 0 ? open : open) : 0) + '%';
      });
    },
    reset() { smoothK = 0; lastT = 0; },
  };
}
