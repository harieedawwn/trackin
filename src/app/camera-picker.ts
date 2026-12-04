// Camera selector popover/sheet: always lets the user view available cameras, pick any deviceId,
// refresh devices (live USB / virtual camera detection), flip front/back on mobile, or re-prompt browser device picker.
import { S } from './strings';
import { ICON } from './icons';
import { listVideoDevices, type CameraDevice, type CameraInfo } from '../camera/camera';

const $ = (id: string) => document.getElementById(id)!;

export interface CameraPickerHooks {
  /** Currently active camera info (null in start/demo mode). */
  getActive(): CameraInfo | null;
  /** Select a specific camera deviceId. */
  onSelectDevice(deviceId: string): Promise<void>;
  /** Switch facingMode (mobile front/back) or re-prompt browser camera selector (desktop Firefox / 1-cam fallback). */
  onPromptOther(): Promise<void>;
}

export function createCameraPicker(hooks: CameraPickerHooks) {
  const modal = $('cam-picker');
  const scrim = $('cam-scrim');
  const titleEl = $('cam-picker-title');
  const closeBtn = $('cam-picker-close');
  const listEl = $('cam-list');
  const hintEl = $('cam-hint');
  const statusEl = $('cam-status');
  const refreshBtn = $('cam-refresh');
  const otherBtn = $('cam-other');

  const T = S.cameraPicker;
  titleEl.textContent = T.title;
  closeBtn.innerHTML = ICON.close;
  closeBtn.setAttribute('aria-label', S.hud.close);
  refreshBtn.innerHTML = `${ICON.refresh}<span>${T.refresh}</span>`;
  otherBtn.textContent = window.Boot?.env.mobile ? T.flip : T.reprompt;

  let opener: HTMLElement | null = null;
  let busy = false;
  const isOpen = () => modal.classList.contains('shown');

  function setBusy(v: boolean, msg = '') {
    busy = v;
    statusEl.textContent = msg;
    refreshBtn.toggleAttribute('disabled', v);
    otherBtn.toggleAttribute('disabled', v);
    listEl.querySelectorAll('button').forEach((b) => { b.disabled = v; });
  }

  async function renderList() {
    const devices: CameraDevice[] = await listVideoDevices();
    const active = hooks.getActive();
    listEl.textContent = '';

    if (!devices.length) {
      hintEl.textContent = T.empty;
      return;
    }

    devices.forEach((dev, i) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'cam-item';
      const isCurrent = !!active && (
        (active.deviceId && dev.deviceId === active.deviceId) ||
        (!active.deviceId && i === 0)
      );
      if (isCurrent) btn.classList.add('active');
      btn.setAttribute('aria-pressed', String(isCurrent));

      const left = document.createElement('span');
      left.className = 'cam-item-main';
      const name = document.createElement('span');
      name.className = 'cam-item-name';
      name.textContent = dev.label;
      left.append(name);

      if (isCurrent && active && active.width > 0) {
        const meta = document.createElement('span');
        meta.className = 'cam-item-meta';
        meta.textContent = `${T.active} · ${active.width}×${active.height}${active.fps ? ` @${Math.round(active.fps)}fps` : ''}`;
        left.append(meta);
      }

      const mark = document.createElement('span');
      mark.className = 'cam-item-check';
      mark.innerHTML = isCurrent ? ICON.check : '';

      btn.append(left, mark);
      btn.onclick = async () => {
        if (busy) return;
        if (isCurrent && active) { close(); return; }
        setBusy(true, T.switching);
        try {
          await hooks.onSelectDevice(dev.deviceId);
          setBusy(false, '');
          await renderList();
          close();
        } catch {
          setBusy(false, T.failed);
        }
      };
      listEl.append(btn);
    });

    hintEl.textContent = devices.length <= 1 ? T.singleHint : '';
  }

  refreshBtn.onclick = async () => {
    if (busy) return;
    statusEl.textContent = '';
    await renderList();
  };

  otherBtn.onclick = async () => {
    if (busy) return;
    setBusy(true, T.switching);
    try {
      await hooks.onPromptOther();
      setBusy(false, '');
      await renderList();
      close();
    } catch {
      setBusy(false, T.failed);
    }
  };

  modal.tabIndex = -1;
  function open(from: HTMLElement) {
    if (isOpen()) return;
    opener = from;
    statusEl.textContent = '';
    modal.hidden = false;
    scrim.hidden = false;
    void modal.offsetWidth;
    modal.classList.add('shown');
    scrim.style.opacity = '1';
    void renderList();
    modal.focus({ preventScroll: true });
  }

  function close() {
    if (!isOpen()) return;
    modal.classList.remove('shown');
    scrim.style.opacity = '0';
    setTimeout(() => { if (!isOpen()) { modal.hidden = true; scrim.hidden = true; } }, 200);
    opener?.focus();
  }

  closeBtn.onclick = close;
  scrim.onclick = close;
  scrim.style.opacity = '0';

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && isOpen()) close();
  });

  // Live refresh when user plugs in a USB webcam or toggles a virtual camera.
  navigator.mediaDevices?.addEventListener?.('devicechange', () => {
    if (isOpen()) void renderList();
  });

  return { open, close, refresh: renderList, get isOpen() { return isOpen(); } };
}
export type CameraPicker = ReturnType<typeof createCameraPicker>;
