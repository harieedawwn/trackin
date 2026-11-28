// "Âm thanh" audition section: 3 variants per sound, play buttons, a pick per sound (copied as JSON).
import { S } from '../app/strings';
import { audio } from '../audio';
import { AUDIO } from '../audio/params';

type Kind = 'bed' | 'crackle' | 'ignite' | 'release' | 'tap';
const KINDS: Kind[] = ['bed', 'crackle', 'ignite', 'release', 'tap'];

export function createAudition(sheet: HTMLElement) {
  const sec = document.createElement('section');
  sec.className = 'grp'; sec.id = 'audition';
  const h = document.createElement('h2'); h.textContent = S.lab.audition.title; sec.append(h);
  const picks: Record<Kind, number> = { bed: 0, crackle: 0, ignite: 0, release: 0, tap: 0 };
  let holdTimer = 0;

  function play(k: Kind, i: number) {
    const e = audio.unlock();
    if (!e) return;
    audio.setVariant(k, i);
    const f = audio.fireSound();
    window.clearTimeout(holdTimer);
    if (k === 'tap') audio.tap();
    else if (k === 'ignite') f?.ignite();
    else if (k === 'release') f?.release();
    else {
      // Bed and crackle: hold a mid-high level for 2.5 s so both can be heard.
      audio.level(0.8);
      holdTimer = window.setTimeout(() => audio.level(0), 2500);
    }
  }

  for (const k of KINDS) {
    const row = document.createElement('div'); row.className = 'row aud';
    const lbl = document.createElement('span'); lbl.className = 'lbl'; lbl.textContent = S.lab.audition[k]; row.append(lbl);
    const box = document.createElement('div'); box.className = 'seg';
    const n = AUDIO[k].length;
    const btns: HTMLButtonElement[] = [];
    for (let i = 0; i < n; i++) {
      const b = document.createElement('button');
      b.type = 'button'; b.textContent = String(i + 1); b.dataset.kind = k; b.dataset.v = String(i);
      b.setAttribute('aria-pressed', String(i === 0));
      b.onclick = () => { picks[k] = i; btns.forEach((x) => x.setAttribute('aria-pressed', String(x === b))); play(k, i); };
      btns.push(b); box.append(b);
    }
    row.append(box); sec.append(row);
  }
  const copy = document.createElement('button');
  copy.type = 'button'; copy.id = 'btn-copy-sound'; copy.textContent = S.lab.audition.copy;
  copy.onclick = async () => {
    try { await navigator.clipboard.writeText(JSON.stringify({ sound: picks })); copy.textContent = S.lab.copied; }
    catch { copy.textContent = S.lab.copyFail; }
    setTimeout(() => { copy.textContent = S.lab.audition.copy; }, 2000);
  };
  sec.append(copy);
  sheet.append(sec);
}
