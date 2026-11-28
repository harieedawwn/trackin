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
import { createHud, renderStrip } from './app/hud';
import { createSheet } from './app/sheet';
import { classify, renderError, type ErrKind } from './app/errors';
import { holdAwake, releaseAwake } from './app/wakelock';
import { audio } from './audio';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>('gl'), video = $<HTMLVideoElement>('cam'), snap = $<HTMLCanvasElement>('snap');
const screens = ['s-start', 's-load', 's-error'].map((id) => $(id));
type Mode = 'start' | 'load' | 'error' | 'camera' | 'demo';
let mode: Mode = 'start';
let stage: Stage | null = null, demo: Demo | null = null;
let run: Awaited<ReturnType<typeof startRun>> | null = null;
let origin: [number, number] = [0, 0];

function show(id: string | null) { screens.forEach((s) => { s.hidden = s.id !== id; s.classList.remove('leaving'); }); }
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---- static copy ----
document.querySelectorAll<HTMLElement>('.wordmark').forEach((m) => { m.innerHTML = MARK + `<span>${S.brand}</span>`; });
$('title').innerHTML = S.titleLines.map((l) => `<span>${l}</span>`).join('');
renderStrip($('gesture-strip'));
$('privacy').textContent = S.privacy;
$('btn-start').textContent = S.start;
$('load-text').textContent = S.loading;
audio.setEnabled(settings.get().sound);

// ---- HUD + sheet ----
const hud = createHud({
  openSettings: (from) => sheet.open(from),
  switchCamera: () => { void run?.switchCamera().then(() => settings.set('camera', run!.facing)); },
  soundChanged: (on) => { audio.setEnabled(on); sheet.setSoundChecked(on); if (on) audio.tap(); },
});
const sheet = createSheet({
  canSwitchCamera: () => !$('btn-switch').hidden,
  cameraMode: () => mode === 'camera',
  onFacing: (f) => { void run?.setFacing(f); },
  onQuality: (q) => stage?.setQuality(q),
  onSmooth: () => run?.setSmooth(),
  onSound: (on) => { audio.setEnabled(on); hud.paintSound(); if (on) audio.tap(); },
});

// ---- stage + start-screen demo ----
try {
  stage = createStage(canvas);
  stage.setQuality(settings.get().quality);
  demo = createDemo(stage, { frame: (now, k, o, b) => hud.frame(now, k, o, b, 0) });
  demo.start(true);
} catch (e) {
  if ((e as { kind?: string }).kind === 'nowebgl') fail('nowebgl'); else throw e;
}

function fail(kind: ErrKind) {
  demo?.stop(); run?.stop(); run = null; hud.hide(); releaseAwake();
  mode = 'error';
  renderError(kind, { retry: () => { void go(); }, demo: () => enterDemo() });
  show('s-error');
}

function enterDemo() {
  if (!stage || !demo) return;
  mode = 'demo';
  show(null); hud.setSwitchVisible(false); hud.show(false);
  demo.start(false); void holdAwake();
}

/** Circle reveal from the start button; demo frame fades out behind it. Reduced motion: crossfade. */
function reveal(done: () => void) {
  const dur = reduced() ? UI.reducedMs : UI.revealMs;
  const [x, y] = origin, r = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  const ease = 'cubic-bezier(.16,1,.3,1)';
  const frames: Keyframe[] = reduced()
    ? [{ opacity: 0 }, { opacity: 1 }]
    : [{ clipPath: `circle(0px at ${x}px ${y}px)` }, { clipPath: `circle(${r}px at ${x}px ${y}px)` }];
  snap.style.opacity = '1';
  const a = canvas.animate(frames, { duration: dur, easing: ease });
  snap.animate([{ opacity: 1 }, { opacity: 0 }], { duration: dur, easing: ease, fill: 'forwards' }).finished
    .then(() => { snap.style.opacity = '0'; }).catch(() => {});
  a.finished.then(done, done);
}

async function go() {
  if (!stage || !demo) return;
  audio.unlock(); audio.tap();
  mode = 'load';
  const r0 = $('btn-start').getBoundingClientRect();
  if (r0.width) origin = [r0.left + r0.width / 2, r0.top + r0.height / 2];
  if (!demo.running) demo.start(true);
  show('s-load');
  const bar = $('load-bar');
  bar.style.width = '0';
  try {
    run = await startRun(stage, video, (f) => {
      bar.style.width = Math.round(f * 100) + '%';
      $('load-text').textContent = `${S.loadingPct.replace('…', '')} ${Math.round(f * 100)}%`;
    }, { frame: (now, k, o, b, seen) => hud.frame(now, k, o, b, seen), onGesture: (e) => hud.onGesture(e) });
    mode = 'camera';
    await demo.capture(snap);
    demo.stop();
    hud.setSwitchVisible(false); hud.show(true);
    void run.canSwitch.then((m) => { if (mode === 'camera') hud.setSwitchVisible(m); });
    show(null);
    reveal(() => {});
    void holdAwake();
  } catch (e) {
    run = null;
    fail(classify((e as { kind?: string }).kind));
  }
}

$('btn-start').onclick = () => { void go(); };

// Tab hidden: demo/run loops pause themselves (run via Boot.onPause); audio and wake lock follow here.
window.Boot?.onPause(() => { demo?.stop(); audio.suspend(); releaseAwake(); });
window.Boot?.onResume(() => {
  audio.resume();
  if (mode === 'start' || mode === 'load') demo?.start(true);
  else if (mode === 'demo') demo?.start(false);
  if (mode === 'camera' || mode === 'demo') void holdAwake();
});

// Test / automation hooks.
(window as unknown as { __app: unknown }).__app = {
  mode: () => mode,
  demo: () => demo?.pointer,
  enterDemo,
  fail: (k: ErrKind) => fail(k),
};

// `?demo` opens demo mode directly (pointer-driven fire + HUD): used by device checks and soak tests.
if (stage && new URLSearchParams(location.search).has('demo')) enterDemo();

// Offline support: the service worker is generated only by `vite build` (dist/sw.js), so it is skipped in dev.
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  addEventListener('load', () => { navigator.serviceWorker.register(import.meta.env.BASE_URL + 'sw.js').catch(() => {}); });
}
