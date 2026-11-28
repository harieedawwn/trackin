// Pointer-driven fire over the dark plate: start-screen demo and "demo mode" of the run screen.
// An unattended auto flame breathes at the demo spot; touching the canvas takes over (press = ignite,
// vertical drag = openness, flick up = release), and the auto flame relights after the pointer is idle.
import type { Stage } from './stage';
import { createPointerHand } from '../lab/pointer';
import { coverFit } from '../camera/cover-fit';
import { resizeCanvas } from '../gl/context';
import { UI, FIRE_RUN } from './params';
import { audio } from '../audio';
import type { GestureEvent } from '../effects/types';

export interface DemoHooks {
  /** Called every drawn frame with the current peak temperature and primary openness. */
  frame?(now: number, peakK: number, open: number, hands: number): void;
}

export function createDemo(stage: Stage, hooks: DemoHooks = {}) {
  const { fx, canvas } = stage;
  let raf = 0, last = 0, running = false, userDown = false, autoOn = false, idleSince = 0, auto = true;
  let cw = 1, ch = 1;
  let snapTo: { c: HTMLCanvasElement; done: () => void } | null = null;
  const emit = (e: GestureEvent) => { fx.onGesture(e); audio.onGesture(e); };
  const pointer = createPointerHand(emit);

  const spot = (): [number, number] => {
    const p = cw > ch ? UI.demoWide : UI.demoTall;
    return [p[0] * cw, p[1] * ch];
  };

  function frame(now: number) {
    raf = 0;
    if (!running) return;
    if (stage.lost) { raf = requestAnimationFrame(frame); return; }
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 1 / 60;
    if (last && fx.awake) stage.gov.frame(now - last, now);
    last = now;
    const { w, h } = resizeCanvas(canvas, FIRE_RUN.dprMax);
    cw = w; ch = h; pointer.setSize(w, h);
    // Auto flame (only when the user is not touching and auto mode is on).
    if (auto && !userDown) {
      if (!autoOn && idleSince && now - idleSince > UI.demoRelightMs) { const [x, y] = spot(); pointer.press(x, y, now); autoOn = true; }
      if (autoOn) {
        const [lo, hi] = UI.demoOpen;
        pointer.open(lo + (hi - lo) * (0.5 + 0.5 * Math.sin(now / 1000 * 2 * Math.PI * UI.demoBreathHz)));
      }
    }
    fx.step(dt, { t: now, width: w, height: h, hands: pointer.hands() });
    const scene = { tex: stage.plate(w, h), fit: coverFit(w, h, w, h, false) };
    fx.render({ fbo: null, width: w, height: h, scene });
    audio.level(fx.awake ? Math.min(1, fx.peakK / 2000) * (0.3 + 0.7 * pointer.openness) : 0);
    if (snapTo) { // copy this frame while the drawing buffer is still valid (reveal transition)
      const c = snapTo.c; c.width = w; c.height = h; c.getContext('2d')?.drawImage(canvas, 0, 0); snapTo.done(); snapTo = null;
    }
    hooks.frame?.(now, fx.peakK, pointer.openness, pointer.down ? 1 : 0);
    raf = requestAnimationFrame(frame);
  }

  const toPx = (e: PointerEvent): [number, number] => {
    const r = canvas.getBoundingClientRect(), k = canvas.width / r.width;
    return [(e.clientX - r.left) * k, (e.clientY - r.top) * k];
  };
  const onDown = (e: PointerEvent) => {
    if (!running) return;
    audio.unlock();
    if (autoOn) { pointer.up(e.timeStamp, undefined); autoOn = false; }
    userDown = true; canvas.setPointerCapture(e.pointerId); pointer.press(...toPx(e), e.timeStamp);
  };
  const onMove = (e: PointerEvent) => { if (userDown) pointer.move(...toPx(e), e.timeStamp); };
  const onUp = (e: PointerEvent) => { if (userDown) { userDown = false; pointer.up(e.timeStamp); idleSince = performance.now(); } };
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);

  return {
    /** auto: relight the unattended flame (start screen); false in demo mode of the run screen. */
    start(autoFlame = true) {
      if (running) return;
      running = true; auto = autoFlame; last = 0; idleSince = performance.now() - UI.demoRelightMs - 1;
      raf = requestAnimationFrame(frame);
    },
    stop() {
      running = false; cancelAnimationFrame(raf); raf = 0;
      if (autoOn || userDown) { pointer.up(performance.now() + 1000); }
      autoOn = false; userDown = false; audio.level(0);
    },
    get running() { return running; },
    /** Copies the next drawn frame into `c`; resolves at once when the demo is not running. */
    capture(c: HTMLCanvasElement) {
      return new Promise<void>((res) => { if (!running) return res(); snapTo = { c, done: res }; setTimeout(res, 300); });
    },
    /** Test hook: same as touching the canvas centre. */
    pointer,
  };
}
export type Demo = ReturnType<typeof createDemo>;
