// The one GL context + effects + quality governor, shared by demo mode and the run screen.
// Effects are created lazily from the registry; only the active one receives gestures.
import { createGL } from '../gl/context';
import { createFire } from '../effects/fire';
import { EFFECTS } from '../effects/registry';
import type { Effect } from '../effects/types';
import { createPlate } from '../lab/plate';
import { pickStartTier, createGovernor, TIERS, type TierName } from '../core/quality';
import type { QualityPick } from './settings';
import { maxCanvasDpr, UI } from './params';

/** Fire peak temperature drives the fire sound; other effects have none. */
export const fireLevel = (fx: Effect) => ('peakK' in fx ? Math.min(1, (fx as { peakK: number }).peakK / 2000) : 0);

function isSoftwareGL(gl: WebGL2RenderingContext): boolean {
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const r = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER) || '');
    return /SwiftShader|llvmpipe|Software|Mesa OffScreen/i.test(r);
  } catch { return false; }
}

export function createStage(canvas: HTMLCanvasElement, initial = 'fire') {
  const info = createGL(canvas);
  if (!info) throw Object.assign(new Error('webgl2'), { kind: 'nowebgl' });
  const { gl } = info;
  window.Boot?.watchCanvas(canvas);
  const fire = createFire();
  try { fire.init(gl, TIERS.medium); } catch { throw Object.assign(new Error('no half float'), { kind: 'nowebgl' }); }
  const caps = fire.caps!;
  const sw = isSoftwareGL(gl);
  const startTier: TierName = sw ? 'low' : pickStartTier({
    halfFloat: caps.halfFloat,
    mobile: window.Boot?.env.mobile ?? false,
    screenShortPx: Math.min(innerWidth, innerHeight) * Math.min(devicePixelRatio || 1, maxCanvasDpr()),
    maxTexture: caps.maxTexture,
  });
  const made = new Map<string, Effect>([['fire', fire]]);
  let tier: TierName = startTier;
  const setTier = (t: TierName) => { tier = t; made.forEach((e) => e.setTier?.(t)); };
  setTier(startTier);
  const gov = createGovernor(startTier, setTier);
  const get = (id: string): Effect => {
    let e = made.get(id);
    if (!e) { e = (EFFECTS[id] ?? EFFECTS.fire)(); e.init(gl, TIERS[tier]); e.setTier?.(tier); made.set(id, e); }
    return e;
  };
  let activeId = EFFECTS[initial] ? initial : 'fire';
  let active = get(activeId), outgoing: Effect | null = null, outUntil = 0;
  let plate = createPlate(gl);
  const restored: (() => void)[] = [];
  const before: (() => void)[] = [], after: (() => void)[] = [];
  const stage = {
    gl, gov, canvas, lost: false,
    /** The active effect (receives gestures). */
    get fx() { return active; },
    get effectId() { return activeId; },
    /** The effect to step and draw now: the old one for a moment after a switch, then the active one. */
    current(now: number): Effect {
      if (outgoing && now < outUntil && outgoing.awake) return outgoing;
      outgoing = null;
      return active;
    },
    setEffect(id: string) {
      if (id === activeId || !EFFECTS[id]) return;
      before.forEach((f) => f()); // gestures reset while the old effect still receives their die/pop events
      active.reset?.();
      outgoing = active; outUntil = performance.now() + UI.switchFadeMs;
      activeId = id; active = get(id);
      after.forEach((f) => f());
    },
    /** Returns an unsubscribe function. */
    onSwitch(b: () => void, a: () => void) {
      before.push(b); after.push(a);
      return () => { before.splice(before.indexOf(b), 1); after.splice(after.indexOf(a), 1); };
    },
    plate: (w: number, h: number) => plate.get(w, h),
    setQuality(q: QualityPick) {
      gov.enabled = q === 'auto';
      if (q !== 'auto') { gov.force(q as TierName, performance.now()); setTier(q as TierName); }
    },
    onRestored(f: () => void) { restored.push(f); },
  };
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); stage.lost = true; });
  canvas.addEventListener('webglcontextrestored', () => {
    try { made.forEach((e) => e.init(gl, TIERS[tier])); fire.setTier(tier); plate = createPlate(gl); } catch { return; }
    stage.lost = false; restored.forEach((f) => f());
  });
  return stage;
}
export type Stage = ReturnType<typeof createStage>;
