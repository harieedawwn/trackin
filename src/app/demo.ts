// Demo mode: the no-camera fallback. Pointer-driven fire over the dark plate
// (press = ignite, vertical drag = openness, flick up = release).
import { fireLevel, type Stage } from './stage';
import { createPointerHand } from '../lab/pointer';
import { createBubblePointer } from '../lab/bubble-pointer';
import { coverFit } from '../camera/cover-fit';
import { resizeCanvas } from '../gl/context';
import { FIRE_RUN } from './params';
import { audio } from '../audio';
import type { GestureEvent } from '../effects/types';

export function createDemo(stage: Stage) {
  const { canvas } = stage;
  let raf = 0, last = 0, running = false, userDown = false;
  const emit = (e: GestureEvent) => { stage.fx.onGesture(e); audio.onGesture(e); };
  // One pointer model per gesture; the active effect picks which one runs.
  const pointers = { pinch: createPointerHand(emit), ring: createBubblePointer(emit) };
  let pointer: typeof pointers.pinch | typeof pointers.ring = pointers.pinch;
  const pick = () => { pointer = stage.fx.gesture === 'ring' ? pointers.ring : pointers.pinch; };
  pick();
  stage.onSwitch(() => { if (userDown) { pointer.up(performance.now() + 1000); userDown = false; } }, pick);

  function frame(now: number) {
    raf = 0;
    if (!running) return;
    if (stage.lost) { raf = requestAnimationFrame(frame); return; }
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 1 / 60;
    const fx = stage.current(now);
    if (last && fx.awake) stage.gov.frame(now - last, now);
    last = now;
    const { w, h } = resizeCanvas(canvas, FIRE_RUN.dprMax);
    pointer.setSize(w, h);
    fx.step(dt, { t: now, width: w, height: h, hands: fx === stage.fx ? pointer.hands() : [] });
    const scene = { tex: stage.plate(w, h), fit: coverFit(w, h, w, h, false) };
    fx.render({ fbo: null, width: w, height: h, scene });
    audio.level(fx.awake ? fireLevel(fx) * (0.3 + 0.7 * pointer.openness) : 0);
    if ('takePops' in fx) audio.pops((fx as { takePops(): number }).takePops());
    raf = requestAnimationFrame(frame);
  }

  const toPx = (e: PointerEvent): [number, number] => {
    const r = canvas.getBoundingClientRect(), k = canvas.width / r.width;
    return [(e.clientX - r.left) * k, (e.clientY - r.top) * k];
  };
  const onDown = (e: PointerEvent) => {
    if (!running) return;
    audio.unlock();
    userDown = true; canvas.setPointerCapture(e.pointerId); pointer.press(...toPx(e), e.timeStamp);
  };
  const onMove = (e: PointerEvent) => { if (userDown) pointer.move(...toPx(e), e.timeStamp); };
  const onUp = (e: PointerEvent) => { if (userDown) { userDown = false; pointer.up(e.timeStamp); } };
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);

  return {
    start() {
      if (running) return;
      running = true; last = 0;
      raf = requestAnimationFrame(frame);
    },
    stop() {
      running = false; cancelAnimationFrame(raf); raf = 0;
      if (userDown) pointer.up(performance.now() + 1000);
      userDown = false; audio.level(0);
    },
    get running() { return running; },
    /** Test hook: same as touching the canvas centre. */
    get pointer() { return pointer; },
  };
}
export type Demo = ReturnType<typeof createDemo>;
