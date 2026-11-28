import { CAMERA as C } from './params';

export type CameraError = 'denied' | 'none' | 'busy' | 'unsupported';
export class CameraFail extends Error {
  constructor(public kind: CameraError, msg = kind) { super(msg); }
}

export interface CameraInfo { width: number; height: number; fps: number; facing: 'user' | 'environment'; }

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
  let info: CameraInfo = { width: 0, height: 0, fps: 0, facing };

  async function start(want: 'user' | 'environment' = facing): Promise<CameraInfo> {
    stop();
    if (!navigator.mediaDevices?.getUserMedia) throw new CameraFail('unsupported');
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: want,
          width: { ideal: C.idealWidth }, height: { ideal: C.idealHeight }, frameRate: { ideal: C.idealFps },
        },
      });
    } catch (e) { throw new CameraFail(classifyError(e)); }
    facing = want;
    video.srcObject = stream;
    await video.play();
    const s = stream.getVideoTracks()[0].getSettings();
    info = { width: video.videoWidth, height: video.videoHeight, fps: s.frameRate ?? 0, facing };
    return info;
  }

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
    async toggle() { return start(facing === 'user' ? 'environment' : 'user'); },
  };
}
