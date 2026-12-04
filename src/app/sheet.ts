// Settings sheet: rows of label + control. Bottom sheet in portrait, side panel otherwise (CSS).
import { S } from './strings';
import { ICON } from './icons';
import { settings, type Settings } from './settings';
import type { MirrorMode } from '../camera/camera';

const $ = (id: string) => document.getElementById(id)!;

function seg<T extends string>(items: [T, string][], cur: T, pick: (v: T) => void) {
  const box = document.createElement('div'); box.className = 'seg'; box.setAttribute('role', 'group');
  const btns = items.map(([v, label]) => {
    const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.dataset.v = v;
    b.setAttribute('aria-pressed', String(v === cur));
    b.onclick = () => { btns.forEach((x) => x.setAttribute('aria-pressed', String(x === b))); pick(v); };
    box.append(b); return b;
  });
  return box;
}
function toggle(label: string, on: boolean, pick: (v: boolean) => void, id: string) {
  const row = document.createElement('label'); row.className = 'row';
  const l = document.createElement('span'); l.className = 'lbl'; l.textContent = label;
  const sw = document.createElement('span'); sw.className = 'switch';
  const i = document.createElement('input'); i.type = 'checkbox'; i.checked = on; i.id = id;
  i.onchange = () => pick(i.checked);
  sw.append(i, document.createElement('span')); row.append(l, sw);
  return { row, input: i };
}
function labelled(label: string, ctl: HTMLElement, id: string) {
  const row = document.createElement('div'); row.className = 'row'; row.id = id;
  const l = document.createElement('span'); l.className = 'lbl'; l.textContent = label;
  row.append(l, ctl); return row;
}

export interface SheetHooks {
  getCameraLabel(): string;
  openCameraPicker(from: HTMLElement): void;
  onMirror(m: MirrorMode): void;
  onQuality(q: Settings['quality']): void;
  onSmooth(): void;
  onSound(on: boolean): void;
  /** Camera tracking exists (hide camera-only rows in demo mode). */
  cameraMode(): boolean;
}

export function createSheet(hooks: SheetHooks) {
  const sheet = $('sheet'), scrim = $('scrim'), body = $('sheet-body'), closeBtn = $('sheet-close');
  $('sheet-title').textContent = S.settings.title;
  closeBtn.innerHTML = ICON.close; closeBtn.setAttribute('aria-label', S.hud.close);
  const st = S.settings, cur = settings.get();
  const rows: HTMLElement[] = [];

  const sound = toggle(st.sound, cur.sound, (v) => { settings.set('sound', v); hooks.onSound(v); }, 'sw-sound');

  const camBtn = document.createElement('button');
  camBtn.type = 'button';
  camBtn.id = 'btn-sheet-camera';
  camBtn.className = 'quiet sheet-cam-btn';
  camBtn.textContent = st.cameraChange;
  camBtn.onclick = () => { close(); hooks.openCameraPicker(camBtn); };
  const cam = labelled(st.camera, camBtn, 'row-camera');

  const mirror = labelled(
    st.mirror,
    seg<MirrorMode>(
      [['auto', st.mirrorOpts.auto], ['on', st.mirrorOpts.on], ['off', st.mirrorOpts.off]],
      cur.mirror,
      (v) => { settings.set('mirror', v); hooks.onMirror(v); },
    ),
    'row-mirror',
  );

  const quality = labelled(
    st.quality,
    seg<Settings['quality']>(
      [['auto', st.qualityOpts.auto], ['high', st.qualityOpts.high], ['medium', st.qualityOpts.medium], ['low', st.qualityOpts.low]],
      cur.quality,
      (v) => { settings.set('quality', v); hooks.onQuality(v); },
    ),
    'row-quality',
  );

  const skel = toggle(st.skeleton, cur.skeleton, (v) => settings.set('skeleton', v), 'sw-skeleton');
  const smooth = labelled(
    st.smooth,
    seg<Settings['smooth']>(
      [['smooth', st.smoothOpts.smooth], ['balanced', st.smoothOpts.balanced], ['snappy', st.smoothOpts.snappy]],
      cur.smooth,
      (v) => { settings.set('smooth', v); hooks.onSmooth(); },
    ),
    'row-smooth',
  );

  const dbgRow = document.createElement('div'); dbgRow.className = 'row link';
  const dbg = document.createElement('button'); dbg.type = 'button'; dbg.id = 'dbg-toggle'; dbg.textContent = st.debug;
  dbg.setAttribute('aria-expanded', 'false');
  dbg.onclick = () => { const w = $('debug-wrap'); w.hidden = !w.hidden; dbg.setAttribute('aria-expanded', String(!w.hidden)); };
  dbgRow.append(dbg);

  rows.push(sound.row, cam, mirror, quality, skel.row, smooth, dbgRow);
  body.prepend(...rows);

  let opener: HTMLElement | null = null;
  const isOpen = () => sheet.classList.contains('shown');
  function refresh() {
    const label = hooks.getCameraLabel();
    camBtn.textContent = label || st.cameraChange;
    mirror.hidden = !hooks.cameraMode();
    skel.row.hidden = smooth.hidden = !hooks.cameraMode();
    dbgRow.hidden = !hooks.cameraMode();
    if (!hooks.cameraMode()) $('debug-wrap').hidden = true;
  }
  sheet.tabIndex = -1;
  function open(from: HTMLElement) {
    if (isOpen()) return;
    opener = from; refresh();
    sheet.hidden = false; scrim.hidden = false;
    void sheet.offsetWidth;
    sheet.classList.add('shown'); scrim.style.opacity = '1';
    sheet.focus({ preventScroll: true });
  }
  function close() {
    if (!isOpen()) return;
    sheet.classList.remove('shown'); scrim.style.opacity = '0';
    setTimeout(() => { if (!isOpen()) { sheet.hidden = true; scrim.hidden = true; } }, 200);
    opener?.focus();
  }
  closeBtn.onclick = close; scrim.onclick = close;
  document.addEventListener('keydown', (e) => {
    if (!isOpen()) return;
    if (e.key === 'Escape') close();
    else if (e.key === 'Tab') {
      const f = [...sheet.querySelectorAll<HTMLElement>('button,input,select')].filter((x) => !x.closest('[hidden]') && !(x as HTMLInputElement).disabled);
      if (!f.length) return;
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  });
  scrim.style.opacity = '0';
  return { open, close, get isOpen() { return isOpen(); }, setSoundChecked(v: boolean) { sound.input.checked = v; } };
}
export type Sheet = ReturnType<typeof createSheet>;
