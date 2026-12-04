import './styles/fonts.css';
import './styles/tokens.css';
import './styles/app.css';
import { S } from './app/strings';
import { MARK } from './app/icons';
import { UI } from './app/params';
import { settings } from './app/settings';
import { createStage, type Stage } from './app/stage';
import { createDemo, type Demo } from './app/demo';
import { startRun } from './app/run';
import { createHud } from './app/hud';
import { createSwitcher } from './app/switcher';
import { createSheet } from './app/sheet';
import { createCameraPicker } from './app/camera-picker';
import { classify, renderError, type ErrKind } from './app/errors';
import { holdAwake, releaseAwake } from './app/wakelock';
import { audio } from './audio';
import type { StartCameraOpts } from './camera/camera';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>('gl'), video = $<HTMLVideoElement>('cam');
const screens = ['s-start', 's-load', 's-error'].map((id) => $(id));
type Mode = 'start' | 'load' | 'error' | 'camera' | 'demo';
let mode: Mode = 'start';
let stage: Stage | null = null, demo: Demo | null = null;
let run: Awaited<ReturnType<typeof startRun>> | null = null;

/** Shows one screen. The screen that was visible fades out over UI.fadeMs (opacity only) when `fade` is set. */
function show(id: string | null, fade = false) {
  screens.forEach((s) => {
    const was = !s.hidden;
    s.classList.remove('leaving');
    if (s.id === id) { s.hidden = false; return; }
    if (fade && was) { s.classList.add('leaving'); setTimeout(() => { if (s.classList.contains('leaving')) { s.hidden = true; s.classList.remove('leaving'); } }, UI.fadeMs); }
    else s.hidden = true;
  });
}

// ---- static copy ----
document.querySelectorAll<HTMLElement>('.wordmark, .brand').forEach((m) => { m.innerHTML = MARK + `<span>${S.brand}</span>`; });
$('btn-start').textContent = S.start;
$('btn-choose-cam').textContent = S.chooseCam;
$('load-text').textContent = S.loading;
audio.setEnabled(settings.get().sound);

// ---- HUD + sheet + camera picker ----
createSwitcher($('switcher'), {
  onPick: (id) => { stage?.setEffect(id); audio.tap(); },
});

const camPicker = createCameraPicker({
  getActive: () => (mode === 'camera' && run ? run.info : null),
  onSelectDevice: async (deviceId) => {
    settings.set('cameraId', deviceId);
    if (mode === 'camera' && run) {
      await run.selectDevice(deviceId);
    } else {
      await go({ deviceId });
    }
  },
  onPromptOther: async () => {
    if (mode === 'camera' && run) {
      await run.promptOtherCamera();
    } else {
      settings.set('cameraId', '');
      await go({ promptNew: true, deviceId: '' });
    }
  },
});

const hud = createHud({
  openSettings: (from) => { camPicker.close(); sheet.open(from); },
  openCameraPicker: (from) => { sheet.close(); camPicker.open(from); },
  soundChanged: (on) => { audio.setEnabled(on); sheet.setSoundChecked(on); if (on) audio.tap(); },
});

const sheet = createSheet({
  getCameraLabel: () => (mode === 'camera' && run ? run.info.label : S.settings.cameraChange),
  openCameraPicker: (from) => camPicker.open(from),
  onMirror: (m) => run?.setMirror(m),
  onQuality: (q) => stage?.setQuality(q),
  onSmooth: () => run?.setSmooth(),
  onSound: (on) => { audio.setEnabled(on); hud.paintSound(); if (on) audio.tap(); },
  cameraMode: () => mode === 'camera',
});

// ---- stage ----
try {
  stage = createStage(canvas, settings.get().effect);
  stage.setQuality(settings.get().quality);
  demo = createDemo(stage);
} catch (e) {
  if ((e as { kind?: string }).kind === 'nowebgl') fail('nowebgl'); else throw e;
}

function fail(kind: ErrKind) {
  demo?.stop(); void run?.stop(); run = null;
  camPicker.close(); sheet.close(); hud.hide(); releaseAwake();
  mode = 'error';
  renderError(kind, { retry: () => { void go(); }, demo: () => enterDemo() });
  show('s-error');
}

function enterDemo() {
  if (!stage || !demo) return;
  mode = 'demo';
  show(null, true);
  hud.setSwitchVisible(true);
  hud.show();
  demo.start(); void holdAwake();
}

async function go(camOpts?: StartCameraOpts) {
  if (!stage || !demo) return;
  audio.unlock(); audio.tap();
  demo.stop();
  if (run) { await run.stop(); run = null; }
  mode = 'load';
  show('s-load', true);
  const bar = $('load-bar');
  bar.style.width = '0';
  $('load-text').textContent = S.loading;
  try {
    run = await startRun(stage, video, (f) => {
      bar.style.width = Math.round(f * 100) + '%';
      $('load-text').textContent = `${S.loadingPct.replace('…', '')} ${Math.round(f * 100)}%`;
    }, camOpts);
    mode = 'camera';
    hud.setSwitchVisible(true);
    hud.show();
    show(null, true);
    void holdAwake();
  } catch (e) {
    run = null;
    fail(classify((e as { kind?: string }).kind));
  }
}

$('btn-start').onclick = () => { void go(); };
$('btn-choose-cam').onclick = () => { camPicker.open($('btn-choose-cam')); };

// Tab hidden: demo/run loops pause themselves (run via Boot.onPause); audio and wake lock follow here.
window.Boot?.onPause(() => { demo?.stop(); audio.suspend(); releaseAwake(); });
window.Boot?.onResume(() => {
  audio.resume();
  if (mode === 'demo') demo?.start();
  if (mode === 'camera' || mode === 'demo') void holdAwake();
});

// Test / automation hooks.
(window as unknown as { __app: unknown }).__app = {
  mode: () => mode,
  demo: () => demo?.pointer,
  effect: () => stage?.effectId,
  awake: () => stage?.fx.awake ?? false,
  tier: () => stage?.gov.tier ?? 'low',
  setTier: (t: 'high' | 'medium' | 'low') => stage?.setQuality(t),
  enterDemo,
  openCameraPicker: () => camPicker.open($('btn-switch')),
  fail: (k: ErrKind) => fail(k),
};

// `?demo` or `?autostart=1` opens pointer-driven fire + HUD directly.
const qs = new URLSearchParams(location.search);
if (stage && (qs.has('demo') || qs.get('autostart') === '1')) enterDemo();

// Offline support: the service worker is generated only by `vite build` (dist/sw.js), so it is skipped in dev.
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  addEventListener('load', () => { navigator.serviceWorker.register(import.meta.env.BASE_URL + 'sw.js').catch(() => {}); });
}
