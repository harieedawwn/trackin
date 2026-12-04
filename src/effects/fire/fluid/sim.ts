// Fire simulation: fluid core (velocity/pressure at sim res) + scalar fields (fuel/temp/soot/premix at dye res).
import { Pass } from '../../../gl/pass';
import type { Caps } from '../../../gl/caps';
import { createDouble, createTarget, deleteDouble, deleteTarget, clearTarget, sizeForShort, type Double, type Target } from '../../../gl/targets';
import type { Tier } from '../../../core/quality';
import * as F from './shaders';
import * as C from '../combustion';
import type { Emitter } from '../source';
import { FIRE_CONST as K, type FireParams } from '../params';

export function createSim(gl: WebGL2RenderingContext, caps: Caps, tier: Tier, w: number, h: number) {
  const short = Math.min(w, h);
  const [sw, sh] = sizeForShort(w, h, Math.min(tier.sim, short));
  const [dw, dh] = sizeForShort(w, h, Math.min(tier.dye, short));
  const simScale = Math.min(sw, sh) / 200;
  const rgba = caps.rgba16!, rg = caps.rg16!, r = caps.r16!;
  const vel = createDouble(gl, sw, sh, rg);
  const pres = createDouble(gl, sw, sh, r);
  const div = createTarget(gl, sw, sh, r);
  const curl = createTarget(gl, sw, sh, r);
  const sc = createDouble(gl, dw, dh, rgba);
  const hat = createTarget(gl, dw, dh, rgba), back = createTarget(gl, dw, dh, rgba);

  const p = {
    advect: new Pass(gl, F.ADVECT), mac: new Pass(gl, F.MACCORMACK), div: new Pass(gl, F.DIVERGENCE),
    curl: new Pass(gl, F.CURL), vort: new Pass(gl, F.VORTICITY), pres: new Pass(gl, F.PRESSURE),
    grad: new Pass(gl, F.GRADIENT), scale: new Pass(gl, F.SCALE),
    injS: new Pass(gl, C.INJECT_SCALARS), injV: new Pass(gl, C.INJECT_VELOCITY),
    comb: new Pass(gl, C.COMBUST), buoy: new Pass(gl, C.BUOYANCY),
  };
  const aspect: [number, number] = [w / short, h / short];
  const velToUv: [number, number] = [short / w, short / h];
  const seg = new Float32Array(16), p0 = new Float32Array(16), p1 = new Float32Array(16);
  let time = 0;

  function emitterUniforms(pass: Pass, em: Emitter[], fl: number) {
    const n = Math.min(em.length, K.maxSources);
    for (let i = 0; i < n; i++) {
      const e = em[i];
      seg.set([e.a[0], e.a[1], e.b[0], e.b[1]], i * 4);
      p0.set([e.radius, e.fuel, Math.max(0, e.temp - K.ambient), e.blue], i * 4);
      p1.set([e.vel[0], e.vel[1], e.lift, e.life], i * 4);
    }
    pass.i('uCount', n).v4('uSeg', seg).v4('uP0', p0).v4('uP1', p1)
      .f('uAspect', aspect[0], aspect[1]).f('uTime', time).f('uFlicker', fl);
  }

  function advectScalars(dt: number) {
    const sx = sc.texel[0], sy = sc.texel[1];
    if (!tier.maccormack) {
      p.advect.use().f('uTexel', sx, sy).tex('uVelocity', vel.read.tex).tex('uSource', sc.read.tex)
        .f('uVelToUv', velToUv[0], velToUv[1]).f('uDt', dt).f('uDiss', 0).draw(sc.write);
      sc.swap(); return;
    }
    p.advect.use().f('uTexel', sx, sy).tex('uVelocity', vel.read.tex).tex('uSource', sc.read.tex)
      .f('uVelToUv', velToUv[0], velToUv[1]).f('uDt', dt).f('uDiss', 0).draw(hat);
    p.advect.use().f('uTexel', sx, sy).tex('uVelocity', vel.read.tex).tex('uSource', hat.tex)
      .f('uVelToUv', velToUv[0], velToUv[1]).f('uDt', -dt).f('uDiss', 0).draw(back);
    p.mac.use().f('uTexel', sx, sy).tex('uVelocity', vel.read.tex).tex('uSource', sc.read.tex)
      .tex('uHat', hat.tex).tex('uBack', back.tex).f('uVelToUv', velToUv[0], velToUv[1]).f('uSrcTexel', sx, sy)
      .f('uDt', dt).f('uDiss', 0).draw(sc.write);
    sc.swap();
  }

  function step(dt: number, em: Emitter[], q: FireParams) {
    time += dt;
    gl.disable(gl.BLEND);
    const sx = sc.texel[0], sy = sc.texel[1];
    const vx = vel.texel[0], vy = vel.texel[1];
    if (em.length) {
      emitterUniforms(p.injS.use(), em, q.flicker);
      p.injS.f('uDt', dt).f('uTexel', sx, sy).tex('uSource', sc.read.tex).draw(sc.write); sc.swap();
      emitterUniforms(p.injV.use(), em, q.flicker);
      p.injV.f('uDt', dt).f('uTexel', vx, vy).tex('uSource', vel.read.tex).draw(vel.write); vel.swap();
    }
    p.comb.use().f('uTexel', sx, sy).tex('uSource', sc.read.tex).f('uDt', dt).f('uAmb', K.ambient)
      .f('uIgnite', q.ignite).f('uBurn', q.burnRate).f('uHeat', q.heat).f('uSoot', q.sootYield)
      .f('uCool', q.cool).f('uRad', q.radiative).f('uFuelDiss', q.fuelDiss).f('uSootDiss', q.sootDiss)
      .draw(sc.write);
    sc.swap();
    p.buoy.use().f('uTexel', vx, vy).tex('uVelocity', vel.read.tex).tex('uScalars', sc.read.tex)
      .f('uAspect', aspect[0], aspect[1]).f('uDt', dt).f('uBuoy', q.buoyancy).f('uSootW', q.sootWeight)
      .f('uTurb', q.turbulence).f('uTime', time)
      .draw(vel.write);
    vel.swap();
    p.curl.use().f('uTexel', vx, vy).tex('uVelocity', vel.read.tex).draw(curl);
    p.vort.use().f('uTexel', vx, vy).tex('uVelocity', vel.read.tex).tex('uCurl', curl.tex)
      .tex('uScalars', sc.read.tex).f('uCurlK', q.vorticity).f('uDt', dt).f('uAmb', K.ambient)
      .f('uSimScale', simScale).draw(vel.write);
    vel.swap();
    p.div.use().f('uTexel', vx, vy).tex('uVelocity', vel.read.tex).draw(div);
    p.scale.use().f('uTexel', pres.texel[0], pres.texel[1]).tex('uSource', pres.read.tex).f('uK', q.pressureDiss).draw(pres.write);
    pres.swap();
    // Bind program, texel size, and divergence ONCE outside the Jacobi loop; only swap uPressure on unit 1.
    p.pres.use().f('uTexel', pres.texel[0], pres.texel[1]).texAt('uDivergence', 0, div.tex);
    for (let i = 0; i < tier.pressureIters; i++) {
      p.pres.texAt('uPressure', 1, pres.read.tex).draw(pres.write);
      pres.swap();
    }
    p.grad.use().f('uTexel', vx, vy).tex('uPressure', pres.read.tex).tex('uVelocity', vel.read.tex).draw(vel.write);
    vel.swap();
    p.advect.use().f('uTexel', vx, vy).tex('uVelocity', vel.read.tex).tex('uSource', vel.read.tex)
      .f('uVelToUv', velToUv[0], velToUv[1]).f('uDt', dt).f('uDiss', q.velDiss).draw(vel.write);
    vel.swap();
    advectScalars(dt);
  }

  function clear() {
    for (const t of [vel.read, vel.write, pres.read, pres.write, sc.read, sc.write, hat, back, div, curl]) clearTarget(gl, t);
  }

  function dispose() {
    for (const d of [vel, pres, sc] as Double[]) deleteDouble(gl, d);
    for (const t of [div, curl, hat, back] as Target[]) deleteTarget(gl, t);
    for (const x of Object.values(p)) x.dispose();
  }

  return {
    step, clear, dispose,
    get scalars() { return sc.read; },
    get velocity() { return vel.read; },
    dye: [dw, dh] as const, sim: [sw, sh] as const, velToUv, aspect,
    get time() { return time; },
  };
}
export type FireSim = ReturnType<typeof createSim>;
