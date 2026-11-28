import './styles/tokens.css';
import './styles/app.css';
import { S } from './app/strings';
import { startRun } from './app/run';
import type { CameraError } from './camera/camera';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const screens = ['s-start', 's-load', 's-error'].map((id) => $(id));
function show(id: string | null) { screens.forEach((s) => { s.hidden = s.id !== id; }); }

const errText: Record<string, string> = {
  denied: S.noPermission, none: S.noCamera, busy: S.camBusy, unsupported: S.noCamera,
  nowebgl: S.noWebgl, model: S.modelFail,
};

function fail(kind: CameraError | 'nowebgl' | 'model') {
  $('err-text').textContent = errText[kind];
  show('s-error');
}

async function go() {
  show('s-load');
  $('load-text').textContent = S.loading;
  const bar = $('load-bar');
  bar.style.width = '0';
  try {
    const run = await startRun($<HTMLCanvasElement>('gl'), $<HTMLVideoElement>('cam'), (f) => {
      bar.style.width = Math.round(f * 100) + '%';
      $('load-text').textContent = `${S.loading.replace('…', '')} ${Math.round(f * 100)}%`;
    });
    show(null);
    $('hud').hidden = false;
    if (await run.canSwitch) {
      const b = $('btn-switch');
      b.hidden = false;
      b.textContent = S.switchCam;
      b.onclick = () => { void run.switchCamera(); };
    }
  } catch (e) {
    // CameraFail and the WebGL check carry .kind; anything else came from model/wasm loading.
    const kind = (e as { kind?: string }).kind;
    if (kind === 'nowebgl') return fail('nowebgl');
    fail(isCameraKind(kind) ? kind : 'model');
  }
}

function isCameraKind(k: unknown): k is CameraError {
  return k === 'denied' || k === 'none' || k === 'busy' || k === 'unsupported';
}

$('btn-start').textContent = S.start;
$('btn-retry').textContent = S.retry;
$('btn-start').onclick = () => { void go(); };
$('btn-retry').onclick = () => { void go(); };
