// Fire effect: wires sources -> sim -> embers -> emission -> bloom -> composite. Implements Effect.
import type { Effect, EffectFrame, GestureEvent, RenderTarget } from '../types';
import { TIERS, type Tier, type TierName } from '../../core/quality';
import { detectCaps, type Caps } from '../../gl/caps';
import { createTarget, deleteTarget, clearTarget, type Target } from '../../gl/targets';
import { createSim, type FireSim } from './fluid/sim';
import { createSources, type Emitter } from './source';
import { createBloom } from './bloom';
import { createEmbers } from './embers';
import { createFireRender } from './render';
import { createLUTTexture } from './blackbody';
import { FIRE_CONST as K, defaultParams, type FireParams } from './params';

type Parts = { sim: FireSim; bloom: ReturnType<typeof createBloom>; embers: ReturnType<typeof createEmbers>; emit: Target; w: number; h: number };

export function createFire(): Effect & {
  params: FireParams; caps: Caps | null; tier: Tier; setTier(t: TierName): void;
  /** Estimated peak flame temperature in K (0 when nothing burns). */
  readonly peakK: number;
  readonly simSize: readonly [number, number]; readonly dyeSize: readonly [number, number];
} {
  let gl: WebGL2RenderingContext;
  let caps: Caps | null = null;
  let tier: Tier = TIERS.medium;
  let parts: Parts | null = null;
  let lut: WebGLTexture | null = null;
  let render: ReturnType<typeof createFireRender>;
  const sources = createSources();
  const params = defaultParams();
  let awake = false, short = 1;
  let emitters: Emitter[] = [];
  const light = new Float32Array(16);
  let lightCount = 0;

  function build(w: number, h: number) {
    drop();
    const sim = createSim(gl, caps!, tier, w, h);
    const emit = createTarget(gl, sim.dye[0], sim.dye[1], caps!.rgba16!);
    const bloom = createBloom(gl, caps!.rgba16!, emit.w, emit.h, tier.bloomLevels);
    const embers = createEmbers(gl, caps!.state!, tier.embers);
    parts = { sim, bloom, embers, emit, w, h };
  }
  function drop() {
    if (!parts) return;
    parts.sim.dispose(); parts.bloom.dispose(); parts.embers.dispose(); deleteTarget(gl, parts.emit);
    parts = null;
  }

  function updateLights() {
    const n = Math.min(emitters.length, K.maxSources);
    if (n === 0) return; // keep last positions; the sampled fire fades by itself
    lightCount = n;
    for (let i = 0; i < n; i++) {
      const e = emitters[i];
      const cx = (e.a[0] + e.b[0]) / 2, cy = (e.a[1] + e.b[1]) / 2;
      const up = e.radius * 1.4 / (parts ? parts.sim.aspect[1] : 1);
      light.set([cx, cy + up, params.lightRadius * e.radius, 1], i * 4);
    }
  }

  const fx = {
    id: 'fire', needs: ['hand'] as const, gesture: 'pinch', params,
    get caps() { return caps; },
    get tier() { return tier; },
    get awake() { return awake; },
    get peakK() {
      if (!awake) return 0;
      let m = 0;
      for (const e of emitters) m = Math.max(m, e.temp * e.life);
      return m < 0.05 ? 0 : (K.ambient + m) * 1000;
    },
    get simSize() { return parts ? parts.sim.sim : [0, 0] as const; },
    get dyeSize() { return parts ? parts.sim.dye : [0, 0] as const; },
    init(g: WebGL2RenderingContext, t: Tier) {
      gl = g; tier = t; caps = detectCaps(gl);
      if (!caps.halfFloat) throw new Error('no half-float render targets');
      lut = createLUTTexture(gl, K.lutSize, K.lutMinK, K.lutMaxK);
      render = createFireRender(gl);
      parts = null;
    },
    setTier(n: TierName) {
      if (tier.name === n) return;
      tier = TIERS[n];
      if (parts) build(parts.w, parts.h);
    },
    onGesture(e: GestureEvent) { sources.onGesture(e, params, short); if (e.type === 'ignite') awake = true; },
    step(dt: number, f: EffectFrame) {
      short = Math.min(f.width, f.height);
      if (!parts || parts.w !== f.width || parts.h !== f.height) build(f.width, f.height);
      const P = parts!;
      dt = Math.min(dt, K.maxDt);
      emitters = sources.update(dt, f, params);
      const want = sources.count > 0 || sources.idleFor() < K.sleepAfter;
      if (!want) {
        if (awake) { P.sim.clear(); P.embers.clear(); clearTarget(gl, P.emit); lightCount = 0; }
        awake = false;
        return;
      }
      awake = true;
      updateLights();
      const n = dt > K.substepAbove && tier.name === 'high' ? 2 : 1;
      for (let i = 0; i < n; i++) P.sim.step(dt / n, emitters, params);
      P.embers.step(dt, emitters, params, P.sim.scalars, P.sim.velocity, P.sim.aspect, P.sim.velToUv);
      for (const e of emitters) e.burst = 0;
    },
    render(t: RenderTarget) {
      const P = parts;
      const c = render.composite;
      if (P && awake) {
        gl.disable(gl.BLEND);
        render.emit.use().f('uTexel', P.emit.texel[0], P.emit.texel[1]).tex('uScalars', P.sim.scalars.tex).tex('uLut', lut!)
          .f('uAspect', P.sim.aspect[0], P.sim.aspect[1]).f('uTime', P.sim.time)
          .f('uAmb', K.ambient).f('uTempScale', params.tempScale).f('uExposure', params.exposure)
          .f('uSootDark', params.sootDark).f('uMinK', K.lutMinK).f('uMaxK', K.lutMaxK).f('uRefK', K.emitRefK)
          .draw(P.emit);
        P.embers.draw(P.emit, lut!, params, P.sim.velToUv, short);
        const b = P.bloom.run(P.emit);
        c.use().tex('uScene', t.scene.tex).tex('uScalars', P.sim.scalars.tex).tex('uEmit', P.emit.tex)
          .tex('uBloom', b.bloom.tex).tex('uWide', b.wide.tex)
          .f('uScalarTexel', P.sim.scalars.texel[0], P.sim.scalars.texel[1]).f('uAspect', P.sim.aspect[0], P.sim.aspect[1])
          .f('uHaze', params.haze).f('uHazePx', K.hazeMaxPx * short / K.hazeRefPx)
          .f('uBloomK', params.bloom * b.norm).f('uBloomThresh', params.bloomThresh).f('uLight', params.light).f('uFire', 1)
          .i('uLights', lightCount).v4('uLight4', light);
      } else {
        c.use().tex('uScene', t.scene.tex).f('uFire', 0);
      }
      const fit = t.scene.fit;
      c.f('uScale', fit.uvScale[0], fit.uvScale[1]).f('uOffset', fit.uvOffset[0], fit.uvOffset[1])
        .f('uMirror', fit.mirror ? 1 : 0).f('uRes', t.width, t.height)
        .f('uTime', P ? P.sim.time : 0).f('uDither', params.dither);
      gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
      gl.viewport(0, 0, t.width, t.height);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    dispose() {
      drop(); render?.dispose(); if (lut) gl.deleteTexture(lut); lut = null; sources.clear();
    },
  };
  return fx;
}
