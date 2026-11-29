// Pinch state machine (docs/spec/gesture.md#state-machine). Pure: no DOM, no GL, time is passed in.
import { PINCH as P, PINCH_SM as M } from './params';
import { smoothstep } from './measures';

export type PinchState = 'idle' | 'igniting' | 'burning' | 'cooldown';
export type PinchOut = 'ignite' | 'release' | null;

export interface PinchInput {
  /** r = 3D thumb-index gap / handSize. */
  r: number;
  /** Frame time, ms (monotonic). */
  t: number;
  /** Angle (deg) between thumb ray 2->4 and index ray 5->8, 3D. Omitted = unknown (angle rules are skipped). */
  angle?: number;
  /** True while the pipeline is only coasting (no fresh detection): hold state, no new transitions. */
  coasting?: boolean;
}

export function createPinch() {
  let state: PinchState = 'idle';
  let low = 0, since = 0, fullSince = -1;
  let maxR = P.rFull / M.calFactor, lastT = -1;
  let openness = 0, prevO = 0, dOpen = 0;

  // maxR starts at the default and decays toward the hand's real range, so rFull never jumps.
  const rFull = () => Math.min(M.rFullMax, Math.max(M.rFullMin, M.calFactor * maxR));

  return {
    /** Advances one frame; returns an edge event (ignite / release) or null. */
    update(inp: PinchInput): PinchOut {
      const { r, t } = inp;
      const dt = lastT < 0 ? 0 : Math.max(0, t - lastT);
      lastT = t;
      if (inp.coasting) return null;
      // Calibration: decaying rolling max of r.
      maxR = Math.max(r, maxR * Math.pow(0.5, dt / M.calHalfLifeMs));
      openness = smoothstep(P.rTouchOff, rFull(), r);
      if (dt > 0) {
        const raw = (openness - prevO) / (dt / 1000), k = 1 - Math.exp(-dt / M.dOpenTauMs);
        dOpen += (raw - dOpen) * k;
      }
      prevO = openness;

      if (state === 'idle' || state === 'cooldown') {
        low = r < P.rTouchOn ? low + 1 : 0;
        if (low >= M.confirmFrames) { state = 'igniting'; since = t; low = 0; fullSince = -1; return 'ignite'; }
        return null;
      }
      if (state === 'igniting') {
        if (t - since >= M.igniteMs) state = 'burning';
        return null;
      }
      // burning: closing again never extinguishes (shrinks to the pilot flame).
      const a = inp.angle;
      const legA = openness >= M.fullOpen && (a === undefined || a >= M.fullMinAngle);
      const legB = a !== undefined && a >= M.openAngle && r >= M.angleMinR;
      if (legA || legB) { if (fullSince < 0) fullSince = t; } else fullSince = -1;
      const held = fullSince >= 0 && t - fullSince >= M.fullHoldMs;
      const flick = openness >= M.flickOpen && dOpen >= M.flickRate;
      if (held || flick) { state = 'cooldown'; low = 0; fullSince = -1; return 'release'; }
      return null;
    },
    get state() { return state; },
    get burning() { return state === 'igniting' || state === 'burning'; },
    get openness() { return openness; },
    get dOpen() { return dOpen; },
    get rFull() { return rFull(); },
  };
}
export type Pinch = ReturnType<typeof createPinch>;
