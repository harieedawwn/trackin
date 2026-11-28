// The one GL context + fire effect + quality governor, shared by the start-screen demo and the run screen.
import { createGL } from '../gl/context';
import { createFire } from '../effects/fire';
import { createPlate } from '../lab/plate';
import { pickStartTier, createGovernor, TIERS, type TierName } from '../core/quality';
import type { QualityPick } from './settings';
import { FIRE_RUN } from './params';

export function createStage(canvas: HTMLCanvasElement) {
  const info = createGL(canvas);
  if (!info) throw Object.assign(new Error('webgl2'), { kind: 'nowebgl' });
  const { gl } = info;
  window.Boot?.watchCanvas(canvas);
  const fx = createFire();
  try { fx.init(gl, TIERS.medium); } catch { throw Object.assign(new Error('no half float'), { kind: 'nowebgl' }); }
  const caps = fx.caps!;
  const startTier = pickStartTier({ halfFloat: caps.halfFloat, mobile: window.Boot?.env.mobile ?? false,
    screenShortPx: Math.min(innerWidth, innerHeight) * Math.min(devicePixelRatio || 1, FIRE_RUN.dprMax), maxTexture: caps.maxTexture });
  fx.setTier(startTier);
  const gov = createGovernor(startTier, (t) => fx.setTier(t));
  let plate = createPlate(gl);
  const restored: (() => void)[] = [];
  const stage = {
    gl, fx, gov, canvas, lost: false,
    plate: (w: number, h: number) => plate.get(w, h),
    setQuality(q: QualityPick) {
      gov.enabled = q === 'auto';
      if (q !== 'auto') { gov.force(q as TierName, performance.now()); fx.setTier(q as TierName); }
    },
    onRestored(f: () => void) { restored.push(f); },
  };
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); stage.lost = true; });
  canvas.addEventListener('webglcontextrestored', () => {
    try { fx.init(gl, fx.tier); plate = createPlate(gl); } catch { return; }
    stage.lost = false; restored.forEach((f) => f());
  });
  return stage;
}
export type Stage = ReturnType<typeof createStage>;
