import { CAMERA as C } from './params';
import { planCandidates, fpsMatches, type CamPref } from './plan';

export type CameraError = 'denied' | 'none' | 'busy' | 'unsupported';
export class CameraFail extends Error {
  constructor(public kind: CameraError, msg = kind) { super(msg); }
}

export interface CameraInfo { width: number; height: number; fps: number; facing: 'user' | 'environment'; pref: CamPref; /** how the mode was reached */ via: string }

export function classifyError(e: unknown): CameraError {
  const n = (e as DOMException)?.name;
  if (n === 'NotAllowedError' || n === 'SecurityError') return 'denied';
  if (n === 'NotFoundError' || n === 'OverconstrainedError') return 'none';
  if (n === 'NotReadableError' || n === 'AbortError') return 'busy';
  return 'unsupported';
}

export function createCamera(video: HTMLVideoElement) {
  let stream: MediaStream | null = null;
  let facing: 'user' | 'environment' = 'user';
  let pref: CamPref = 'smooth';
  let info: CameraInfo = { width: 0, height: 0, fps: 0, facing, pref, via: '-' };

  async function start(want: 'user' | 'environment' = facing, p: CamPref = pref): Promise<CameraInfo> {
    pref = p;
    stop();
    if (!navigator.mediaDevices?.getUserMedia) throw new CameraFail('unsupported');
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: want,
          width: { ideal: C.idealWidth }, height: { ideal: C.idealHeight }, frameRate: { ideal: p === 'smooth' ? C.idealFps : C.sharpFps },
        },
      });
    } catch (e) { throw new CameraFail(classifyError(e)); }
    facing = want;
    video.srcObject = stream;
    const via = await applyPlan(stream.getVideoTracks()[0], p);
    await video.play();
    info = read(via);
    return info;
  }

  /** Tries the planned (height, fps) candidates; keeps the first the camera accepts. */
  async function applyPlan(track: MediaStreamTrack, p: CamPref): Promise<string> {
    const caps = (track.getCapabilities?.() ?? {}) as MediaTrackCapabilities;
    const cands = planCandidates({ height: caps.height as { max?: number }, frameRate: caps.frameRate as { max?: number } }, p);
    const cur = track.getSettings();
    if (p === 'smooth' && fpsMatches(cur.frameRate, 60) && (cur.height ?? 0) <= 720) return 'default';
    for (const c of cands) {
      try {
        await track.applyConstraints({ width: { ideal: c.w }, height: { ideal: c.h }, frameRate: p === 'smooth' ? { exact: c.fps } : { ideal: c.fps } });
        if (fpsMatches(track.getSettings().frameRate, c.fps)) return `${c.h}p${c.fps}`;
      } catch { /* not supported at this size: try the next */ }
    }
    return cands.length ? 'fallback' : 'default';
  }

  const read = (via: string): CameraInfo => {
    const s = stream?.getVideoTracks()[0]?.getSettings();
    return { width: video.videoWidth || s?.width || 0, height: video.videoHeight || s?.height || 0, fps: s?.frameRate ?? 0, facing, pref, via };
  };
  video.addEventListener('resize', () => { if (stream) info = read(info.via); });

  function stop() {
    stream?.getTracks().forEach((t) => t.stop());
    stream = null;
    video.srcObject = null;
  }

  async function hasMultiple(): Promise<boolean> {
    try {
      const d = await navigator.mediaDevices.enumerateDevices();
      return d.filter((x) => x.kind === 'videoinput').length > 1;
    } catch { return false; }
  }

  return {
    start, stop, hasMultiple,
    get info() { return info; },
    /** Front camera is mirrored on screen. */
    get mirror() { return facing === 'user'; },
    get active() { return !!stream; },
    get track() { return stream?.getVideoTracks()[0] ?? null; },
    async toggle() { return start(facing === 'user' ? 'environment' : 'user'); },
  };
}
