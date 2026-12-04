import { CAMERA as C } from './params';
import { planCandidates, fpsMatches, type CamPref } from './plan';

export type CameraError = 'denied' | 'none' | 'busy' | 'unsupported';
export type MirrorMode = 'auto' | 'on' | 'off';

export class CameraFail extends Error {
  constructor(public kind: CameraError, msg = kind) { super(msg); }
}

export interface CameraDevice {
  deviceId: string;
  label: string;
  groupId: string;
}

export interface CameraInfo {
  width: number;
  height: number;
  fps: number;
  facing: 'user' | 'environment';
  pref: CamPref;
  /** how the mode was reached */
  via: string;
  deviceId: string;
  label: string;
}

export interface StartCameraOpts {
  facing?: 'user' | 'environment';
  deviceId?: string;
  pref?: CamPref;
  /** When true, omits deviceId and facingMode so browsers like Firefox let the user choose another camera in the prompt. */
  promptNew?: boolean;
}

export function classifyError(e: unknown): CameraError {
  const n = (e as DOMException)?.name;
  if (n === 'NotAllowedError' || n === 'SecurityError') return 'denied';
  if (n === 'NotFoundError' || n === 'OverconstrainedError') return 'none';
  if (n === 'NotReadableError' || n === 'AbortError') return 'busy';
  return 'unsupported';
}

/** Formats a camera device label cleanly when the browser omits or obscures labels before permission. */
export function formatCameraLabel(label: string, index: number): string {
  const clean = label.trim().replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)\s*$/i, '');
  return clean || `Camera ${index + 1}`;
}

/** Determines whether the camera feed should be horizontally mirrored based on user preference, facingMode, and device label. */
export function inferMirror(facing: 'user' | 'environment', label: string, mode: MirrorMode): boolean {
  if (mode === 'on') return true;
  if (mode === 'off') return false;
  if (/\b(back|rear|environment|sau)\b/i.test(label)) return false;
  if (/\b(front|user|facetime|trước|truoc)\b/i.test(label)) return true;
  return facing === 'user';
}

/** Enumerates all available video input devices cleanly. */
export async function listVideoDevices(): Promise<CameraDevice[]> {
  if (!navigator.mediaDevices?.enumerateDevices) return [];
  try {
    const all = await navigator.mediaDevices.enumerateDevices();
    return all
      .filter((d) => d.kind === 'videoinput')
      .map((d, i) => ({
        deviceId: d.deviceId,
        label: formatCameraLabel(d.label, i),
        groupId: d.groupId,
      }));
  } catch {
    return [];
  }
}

export function createCamera(video: HTMLVideoElement) {
  let stream: MediaStream | null = null;
  let facing: 'user' | 'environment' = 'user';
  let pref: CamPref = 'smooth';
  let mirrorMode: MirrorMode = 'auto';
  let info: CameraInfo = { width: 0, height: 0, fps: 0, facing, pref, via: '-', deviceId: '', label: '' };

  async function openStream(opts: StartCameraOpts, p: CamPref): Promise<MediaStream> {
    const base: MediaTrackConstraints = {
      width: { ideal: C.idealWidth },
      height: { ideal: C.idealHeight },
      frameRate: { ideal: p === 'smooth' ? C.idealFps : C.sharpFps },
    };
    if (opts.promptNew) {
      return navigator.mediaDevices.getUserMedia({ audio: false, video: base });
    }
    if (opts.deviceId) {
      try {
        return await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { ...base, deviceId: { exact: opts.deviceId } },
        });
      } catch (e) {
        const err = classifyError(e);
        // Saved device was unplugged -> fall back gracefully to default camera instead of failing.
        if (err === 'none') {
          return navigator.mediaDevices.getUserMedia({ audio: false, video: base });
        }
        throw e;
      }
    }
    const want = opts.facing ?? facing;
    try {
      return await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { ...base, facingMode: { ideal: want } },
      });
    } catch (e) {
      if (classifyError(e) === 'none') {
        return navigator.mediaDevices.getUserMedia({ audio: false, video: base });
      }
      throw e;
    }
  }

  async function start(opts: StartCameraOpts = {}): Promise<CameraInfo> {
    const p = opts.pref ?? pref;
    pref = p;
    stop();
    if (!navigator.mediaDevices?.getUserMedia) throw new CameraFail('unsupported');
    try {
      stream = await openStream(opts, p);
    } catch (e) {
      throw new CameraFail(classifyError(e));
    }
    const track = stream.getVideoTracks()[0];
    const st = track?.getSettings?.();
    if (st?.facingMode === 'environment' || st?.facingMode === 'user') facing = st.facingMode;
    else if (opts.facing) facing = opts.facing;
    video.srcObject = stream;
    const via = track ? await applyPlan(track, p) : 'default';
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
        await track.applyConstraints({
          width: { ideal: c.w },
          height: { ideal: c.h },
          frameRate: p === 'smooth' ? { exact: c.fps } : { ideal: c.fps },
        });
        if (fpsMatches(track.getSettings().frameRate, c.fps)) return `${c.h}p${c.fps}`;
      } catch { /* not supported at this size: try the next */ }
    }
    return cands.length ? 'fallback' : 'default';
  }

  const read = (via: string): CameraInfo => {
    const tr = stream?.getVideoTracks()[0];
    const s = tr?.getSettings?.();
    const actualFacing = s?.facingMode === 'environment' ? 'environment' : s?.facingMode === 'user' ? 'user' : facing;
    return {
      width: video.videoWidth || s?.width || 0,
      height: video.videoHeight || s?.height || 0,
      fps: s?.frameRate ?? 0,
      facing: actualFacing,
      pref,
      via,
      deviceId: s?.deviceId ?? '',
      label: formatCameraLabel(tr?.label ?? '', 0),
    };
  };
  video.addEventListener('resize', () => { if (stream) info = read(info.via); });

  function stop() {
    stream?.getTracks().forEach((t) => t.stop());
    stream = null;
    video.srcObject = null;
  }

  async function hasMultiple(): Promise<boolean> {
    const d = await listVideoDevices();
    return d.length > 1;
  }

  return {
    start,
    stop,
    hasMultiple,
    listDevices: listVideoDevices,
    setMirrorMode(m: MirrorMode) { mirrorMode = m; },
    get mirrorMode() { return mirrorMode; },
    get info() { return info; },
    /** Front camera is mirrored on screen by default; can be overridden via mirrorMode. */
    get mirror() { return inferMirror(info.facing, info.label, mirrorMode); },
    get active() { return !!stream; },
    get track() { return stream?.getVideoTracks()[0] ?? null; },
    async toggle() { return start({ facing: facing === 'user' ? 'environment' : 'user', pref }); },
  };
}
