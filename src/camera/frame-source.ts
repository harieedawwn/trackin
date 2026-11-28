// Fires once per decoded camera frame. rVFC where available; rAF + currentTime change otherwise.
/** captureMs is on the performance.now() clock; `source` says which timestamp it came from. */
export interface FrameInfo { captureMs: number; source: 'capture' | 'receive' | 'callback' }
export type FrameCb = (mediaTimeMs: number, info: FrameInfo) => void;

/** Best available capture time for a decoded frame: captureTime (camera), else receiveTime, else the callback time (an upper bound on freshness). */
export function captureInfo(now: number, meta: Partial<VideoFrameCallbackMetadata>): FrameInfo {
  if (meta.captureTime != null && meta.captureTime > 0) return { captureMs: meta.captureTime, source: 'capture' };
  if (meta.receiveTime != null && meta.receiveTime > 0) return { captureMs: meta.receiveTime, source: 'receive' };
  return { captureMs: now, source: 'callback' };
}

export function createFrameSource(video: HTMLVideoElement, cb: FrameCb) {
  let running = false;
  let handle = 0;
  let lastTime = -1;
  const hasRvfc = 'requestVideoFrameCallback' in video;

  const onRvfc = (now: number, meta: VideoFrameCallbackMetadata) => {
    if (!running) return;
    cb(meta.mediaTime * 1000, captureInfo(now, meta));
    handle = video.requestVideoFrameCallback(onRvfc);
  };
  const onRaf = () => {
    if (!running) return;
    if (video.currentTime !== lastTime && video.readyState >= 2) {
      lastTime = video.currentTime;
      cb(video.currentTime * 1000, { captureMs: performance.now(), source: 'callback' });
    }
    handle = requestAnimationFrame(onRaf);
  };

  return {
    start() {
      if (running) return;
      running = true; lastTime = -1;
      handle = hasRvfc ? video.requestVideoFrameCallback(onRvfc) : requestAnimationFrame(onRaf);
    },
    stop() {
      running = false;
      if (hasRvfc) video.cancelVideoFrameCallback(handle); else cancelAnimationFrame(handle);
    },
  };
}
