// Fires once per decoded camera frame. rVFC where available; rAF + currentTime change otherwise.
export type FrameCb = (mediaTimeMs: number) => void;

export function createFrameSource(video: HTMLVideoElement, cb: FrameCb) {
  let running = false;
  let handle = 0;
  let lastTime = -1;
  const hasRvfc = 'requestVideoFrameCallback' in video;

  const onRvfc = (_now: number, meta: VideoFrameCallbackMetadata) => {
    if (!running) return;
    cb(meta.mediaTime * 1000);
    handle = video.requestVideoFrameCallback(onRvfc);
  };
  const onRaf = () => {
    if (!running) return;
    if (video.currentTime !== lastTime && video.readyState >= 2) {
      lastTime = video.currentTime;
      cb(video.currentTime * 1000);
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
