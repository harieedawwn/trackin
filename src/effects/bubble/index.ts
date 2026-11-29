// Soap bubble effect (docs/spec/bubble.md): ring film on the fingers, blown bubbles with thin-film colour.
import type { Effect, EffectFrame, GestureEvent, RenderTarget } from '../types';
import { TIERS, type Tier, type TierName } from '../../core/quality';
import { detectCaps, type Caps } from '../../gl/caps';
import { createBubbleSim } from './bubbles';
import { createFilms } from './film';
import { createBubbleRender, BUBBLE_INST as INST } from './render';
import { BUBBLE_CONST as K, BUBBLE_TIERS, defaultBubbleParams, type BubbleParams } from './params';

export function createBubbles(): Effect & {
  params: BubbleParams; tier: Tier; caps: Caps | null; setTier(t: TierName): void;
  /** Bubbles popped since the last call (for the pop sound). */
  takePops(): number;
  readonly count: number;
  /** Test hook: one blow at pos with the given speed (px/s) and count. */
  blowAt(x: number, y: number, vx: number, vy: number, radius: number, count: number): void;
} {
  let gl: WebGL2RenderingContext;
  let caps: Caps | null = null;
  let tier: Tier = TIERS.medium;
  let render: ReturnType<typeof createBubbleRender> | null = null;
  const params = defaultBubbleParams();
  const sim = createBubbleSim();
  const films = createFilms();
  let short = 720, pops = 0, clock = 0, binst = new Float32Array(64 * INST);
  const dinst = new Float32Array(K.maxDrops * INST);
  const shapes = new Map<number, { ring: ArrayLike<number>; vel: [number, number]; scalePx: number }>();
  const tips: [number, number][] = [];
  const max = () => BUBBLE_TIERS[tier.name].max;

  const fx = {
    id: 'bubble', needs: ['hand'] as const, gesture: 'ring', params,
    get caps() { return caps; },
    get tier() { return tier; },
    get awake() { return films.alive || sim.alive; },
    get count() { return sim.bubbles.length; },
    init(g: WebGL2RenderingContext, t: Tier) {
      gl = g; tier = t; caps = detectCaps(gl);
      render?.dispose();
      render = createBubbleRender(gl, caps.rgba16);
    },
    setTier(n: TierName) { tier = TIERS[n]; while (sim.bubbles.length > max()) sim.bubbles.shift(); },
    onGesture(e: GestureEvent) {
      if (e.type === 'film:form') films.form(e.handId);
      else if (e.type === 'film:pop') films.pop(e.handId);
      else if (e.type === 'blow') { films.used(e.handId); sim.spawn(e, params, short, max()); }
    },
    blowAt(x: number, y: number, vx: number, vy: number, radius: number, count: number) {
      sim.spawn({ pos: [x, y], vel: [vx, vy], ringRadius: radius, count }, params, short, max());
    },
    takePops() { const n = pops; pops = 0; return n; },
    step(dt: number, f: EffectFrame) {
      short = Math.min(f.width, f.height);
      clock += Math.min(dt, K.maxDt);
      shapes.clear(); tips.length = 0;
      for (const h of f.hands) {
        if (h.ring) shapes.set(h.id, { ring: h.ring, vel: h.vel ?? [0, 0], scalePx: h.scalePx });
        if (h.tip) tips.push(h.tip);
      }
      films.step(dt, shapes);
      if (sim.alive) pops += sim.step(dt, params, f.width, f.height, tips);
    },
    render(t: RenderTarget) {
      const B = sim.bubbles, D = sim.drops;
      if (binst.length < B.length * INST) binst = new Float32Array(B.length * INST);
      B.forEach((b, i) => {
        const born = Math.min(1, b.age / 0.08);
        binst.set([b.x, b.y, b.r, b.seed, b.s * params.wobble, b.ang, sim.thin(b), born], i * INST);
      });
      const nd = Math.min(D.length, K.maxDrops);
      for (let i = 0; i < nd; i++) {
        const d = D[i];
        dinst.set([d.x, d.y, d.r, 0, 0, 0, 0, 1 - d.age / K.dropLife], i * INST);
      }
      const T = BUBBLE_TIERS[tier.name];
      render!.draw(t, params, { bubbles: binst, nb: B.length, drops: dinst, nd, films: films.films.values(), time: clock, envShort: T.envShort, refract: T.refract, refractScale: T.refractScale });
    },
    reset() { sim.popAll(); for (const id of films.films.keys()) films.pop(id); },
    dispose() { render?.dispose(); render = null; sim.clear(); films.clear(); },
  };
  return fx;
}
