// Fire Lab: the full fire pipeline driven by the pointer, over a dark plate or the live camera.
import '../styles/tokens.css';
import './lab.css';
import { S } from '../app/strings';
import { createGL, resizeCanvas } from '../gl/context';
import { createFire } from '../effects/fire';
import { pickStartTier, createGovernor, TIERS, type TierName } from '../core/quality';
import { coverFit } from '../camera/cover-fit';
import { createCamera, CameraFail } from '../camera/camera';
import { createFrameSource } from '../camera/frame-source';
import { createVideoTexture } from '../gl/video-texture';
import { createPlate } from './plate';
import { createPointerHand } from './pointer';
import { createPanel } from './panel';
import { LAB } from './params';
import { createAudition } from './audition';
import type { GestureEvent } from '../effects/types';

const app = document.getElementById('app')!;
app.innerHTML = `<canvas id="gl"></canvas><video id="cam" playsinline muted></video>
<div id="lab-hud"><span class="mark">trackin</span><div class="right"><span id="fps" class="plate"></span></div></div>
<div id="lab-err" class="plate" hidden></div>`;
const canvas = app.querySelector<HTMLCanvasElement>('#gl')!;
const video = app.querySelector<HTMLVideoElement>('#cam')!;
const fpsEl = app.querySelector<HTMLElement>('#fps')!;
const errEl = app.querySelector<HTMLElement>('#lab-err')!;
const showErr = (t: string) => { errEl.textContent = t; errEl.hidden = false; };

const info = createGL(canvas);
if (!info) showErr(S.noWebgl);
else start(info.gl);

function start(gl: WebGL2RenderingContext) {
  const fx = createFire();
  const pointer = createPointerHand((e: GestureEvent) => { fx.onGesture(e); kick(); });
  let plate = createPlate(gl), vtex = createVideoTexture(gl), slot = -1;
  const cam = createCamera(video);
  const frames = createFrameSource(video, () => { slot = vtex.upload(video, video.videoWidth, video.videoHeight); kick(); });
  let raf = 0, last = 0, lost = false, dirty = 2, manualTier = false;
  let fc = 0, fAcc = 0, fps = 0, lastShown = 0;

  try { fx.init(gl, TIERS.medium); } catch { showErr(S.lab.noFire); return; }
  const caps = fx.caps!;
  const startTier = pickStartTier({ halfFloat: caps.halfFloat, mobile: window.Boot?.env.mobile ?? false,
    screenShortPx: Math.min(innerWidth, innerHeight) * Math.min(devicePixelRatio || 1, LAB.dprMax), maxTexture: caps.maxTexture });
  fx.setTier(startTier);
  const gov = createGovernor(startTier, (t) => { fx.setTier(t); kick(); });

  const panel = createPanel(document.getElementById('lab-hud')!.querySelector('.right')! as HTMLElement, {
    params: fx.params,
    onChange: () => kick(),
    onTier: (t) => {
      manualTier = t !== 'auto'; gov.enabled = !manualTier;
      if (t !== 'auto') { gov.force(t, performance.now()); fx.setTier(t); }
      kick();
    },
    onCamera: () => { void toggleCamera(); },
    tierInfo: () => fx.tier.name,
  }, innerWidth >= LAB.wideSheetPx);
  document.getElementById('lab-hud')!.querySelector('.right')!.prepend(panel.toggle);
  app.append(document.getElementById('sheet')!);
  createAudition(document.getElementById('sheet')!);

  async function toggleCamera() {
    if (cam.active) { frames.stop(); cam.stop(); slot = -1; panel.setCameraLabel(false); kick(); return; }
    try { await cam.start('user'); frames.start(); panel.setCameraLabel(true); errEl.hidden = true; }
    catch (e) {
      const k = e instanceof CameraFail ? e.kind : 'unsupported';
      showErr(k === 'denied' ? S.noPermission : k === 'none' ? S.noCamera : k === 'busy' ? S.camBusy : S.noCamera);
    }
  }

  function frame(now: number) {
    raf = 0;
    if (lost) return;
    const dt = last ? (now - last) / 1000 : 1 / 60;
    if (last && fx.awake) {
      gov.frame(now - last, now);
      fc++; fAcc += now - last;
      if (now - lastShown > 500) { fps = Math.round(1000 * fc / fAcc); fc = 0; fAcc = 0; lastShown = now; }
    }
    last = now;
    const { w, h } = resizeCanvas(canvas, LAB.dprMax);
    pointer.setSize(w, h);
    fx.step(dt, { t: now, width: w, height: h, hands: pointer.hands() });
    const camOn = cam.active && slot >= 0;
    const scene = camOn
      ? { tex: vtex.get(slot), fit: coverFit(video.videoWidth, video.videoHeight, w, h, cam.mirror) }
      : { tex: plate.get(w, h), fit: coverFit(w, h, w, h, false) };
    fx.render({ fbo: null, width: w, height: h, scene });
    fpsEl.textContent = fx.awake
      ? `${fps} ${S.lab.fps} · ${S.lab.tiers[fx.tier.name]} · ${fx.simSize[0]}×${fx.simSize[1]}`
      : S.lab.sleeping;
    if (dirty > 0) dirty--;
    // No idle work: keep the loop only while fire burns, the camera runs, or a redraw is pending.
    if (fx.awake || dirty > 0 || pointer.down) raf = requestAnimationFrame(frame);
    else last = 0;
  }
  function kick() { dirty = Math.max(dirty, 1); if (!raf && !lost && !document.hidden) raf = requestAnimationFrame(frame); }

  // Pointer: press = ignite, vertical drag = openness, flick up = release. Coordinates in canvas px.
  const toPx = (e: PointerEvent): [number, number] => {
    const r = canvas.getBoundingClientRect(), k = canvas.width / r.width;
    return [(e.clientX - r.left) * k, (e.clientY - r.top) * k];
  };
  canvas.addEventListener('pointerdown', (e) => { canvas.setPointerCapture(e.pointerId); pointer.press(...toPx(e), e.timeStamp); });
  canvas.addEventListener('pointermove', (e) => pointer.move(...toPx(e), e.timeStamp));
  const end = (e: PointerEvent) => pointer.up(e.timeStamp);
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);
  addEventListener('resize', kick);

  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lost = true; cancelAnimationFrame(raf); raf = 0; });
  canvas.addEventListener('webglcontextrestored', () => {
    // Rebuild every GPU resource; params, tier, sources and camera state are kept.
    try { fx.init(gl, fx.tier); } catch { showErr(S.lab.noFire); return; }
    plate = createPlate(gl); vtex = createVideoTexture(gl); slot = -1;
    lost = false; last = 0; kick();
  });

  window.Boot?.onPause(() => { cancelAnimationFrame(raf); raf = 0; last = 0; if (cam.active) { frames.stop(); cam.stop(); slot = -1; panel.setCameraLabel(false); } });
  window.Boot?.onResume(() => kick());

  // Test/automation hooks (canvas px).
  (window as unknown as { __lab: unknown }).__lab = {
    press: (x: number, y: number) => pointer.press(x, y, performance.now()),
    move: (x: number, y: number) => pointer.move(x, y, performance.now()),
    open: (o: number) => { pointer.open(o); kick(); },
    release: (vx: number, vy: number) => pointer.up(performance.now(), [vx, vy]),
    up: () => pointer.up(performance.now() + 1000),
    fps: () => fps, awake: () => fx.awake, tier: () => fx.tier.name,
    setTier: (t: TierName) => { gov.enabled = false; fx.setTier(t); kick(); },
    size: () => [canvas.width, canvas.height],
    loseContext: () => { const x = gl.getExtension('WEBGL_lose_context'); x?.loseContext(); setTimeout(() => x?.restoreContext(), 800); },
    lost: () => lost,
  };
  kick();
}
