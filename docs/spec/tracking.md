# Tracking spec

Goal: the effect looks physically attached to the fingers on every device. Accuracy and *visual sync* matter more than raw fps.

## Model and runtime
- `@mediapipe/tasks-vision` latest stable (1.2.x in Nov 2026). Pin exact version in package.json.
- Copy `node_modules/@mediapipe/tasks-vision/wasm/*` into `public/mediapipe/wasm/` at build (small Vite plugin or `scripts/copy-wasm.mjs`). `FilesetResolver.forVisionTasks(BASE_URL + 'mediapipe/wasm')`.
- Model: `hand_landmarker.task` float16 v1
  `https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task`
  - `scripts/fetch-models.mjs` downloads it to `public/models/` and verifies SHA-256 (record the hash in the script on first successful fetch).
  - CI (deploy workflow) runs fetch-models before build. The file is gitignored.
  - If the Claude Code sandbox cannot reach storage.googleapis.com: do not block. Unit tests must not need the model. Note it in PROGRESS.
- Options: `runningMode: "VIDEO"`, `numHands: 2`, `delegate: "GPU"` with automatic fallback to `"CPU"` if creation throws. Confidences start at 0.5 / 0.5 / 0.5 and are tunable in `src/tracking/params.ts`.
- Use both `landmarks` (normalized image coords) and `worldLandmarks` (metric, hand-centred) and `handedness`.

## Camera
- `getUserMedia({ audio:false, video:{ facingMode, width:{ideal:1280}, height:{ideal:720}, frameRate:{ideal:60} } })`. Read back the real settings and show them in the debug panel.
- Front camera is mirrored on screen (flip in the shader, not CSS). Landmarks are mirrored consistently in one place (`camera/frame-source.ts`).
- Switch front/back on devices with >1 camera. Stop all tracks on pause/hide; resume on show.
- Cover-fit the video to the screen (crop, never letterbox). One function maps normalized landmark → screen px through the same crop + mirror transform the video shader uses. Unit-test it with portrait and landscape crops.

## Frame loop {#frame-sync}
Main idea: **render the frame you inferred on, together with its landmarks.**
1. `video.requestVideoFrameCallback((now, meta) => …)` fires once per decoded camera frame. Timestamp for MediaPipe = `meta.mediaTime * 1000` (strictly increasing; if not, +1 ms).
2. In that callback: upload the current video frame to a WebGL texture slot (`texImage2D` from the video element or a `VideoFrame`), then run `detectForVideo` on the same frame.
3. Store `{texture slot, landmarks, timestamp}` as the latest *synced* frame. The render loop (rAF) always draws the latest synced pair: video texture + effect at those landmarks. Use 2 texture slots (ping-pong) so the frame being uploaded is never the one being drawn.
4. Fallback when rVFC is missing: rAF loop, run only when `video.currentTime` changed.
5. Display latency = one inference time, but the effect never slides off the fingers. Show `inference ms`, `camera fps`, `tracking fps`, `render fps` in the debug panel.

### Worker mode (P2, auto)
Inference on the main thread competes with the fluid sim. Where supported (`OffscreenCanvas` + WebGL in workers + `VideoFrame` transfer), run HandLandmarker in a module Worker:
- main: `new VideoFrame(video)` → keep one clone for display, transfer the other to the worker.
- worker: `detectForVideo(frame, ts)`, close frame, post landmarks back with ts.
- main: when results for ts arrive, draw the kept frame (as texture) with those landmarks, then close older frames. Never hold more than 3 VideoFrames (they pin camera buffers).
- If worker init fails or results lag > 2 frames on average, fall back to main-thread mode. Setting: `Tự động / Luồng chính / Worker` in debug panel only.

## Smoothing
- **One Euro filter** per landmark per axis on screen-px coords and on world coords, time from timestamps (not wall clock). `src/tracking/filters/one-euro.ts`, unit tested (step input, noise reduction, lag under fast motion).
- Start params (screen px): `minCutoff 1.2`, `beta 0.02` (px units; tune) — P2 measured: beta 0.02 amplifies 2 px jitter, so `Cân bằng` ships with beta 0.008 (see params.ts), `dCutoff 1.0`. Fingertips (4, 8) may use a slightly higher minCutoff than the palm. All in `params.ts`, live-tunable in the debug panel, with 3 presets: `Mượt` / `Cân bằng` / `Nhạy`. Default `Cân bằng`.
- Optional prediction: extrapolate filtered landmarks by `k × inferenceMs` using the filter's derivative, clamped. Off in sync mode; only for a future low-latency mode.

## Hand identity and loss
- MediaPipe gives no stable ids. `hand-id.ts` matches hands between frames by wrist + middle MCP distance (greedy is fine for 2 hands), with handedness as tie-break. Each id owns its filters and its effect instance.
- Coasting: when a hand disappears, keep the last pose for up to 120 ms with decaying velocity, then emit `lost`. Reappearing within the coast window keeps the id and filter state.
- Reset filters when a hand jumps > 25% of the screen diagonal in one frame (re-detection).

## Output contract (`src/tracking/types.ts`)
```ts
interface TrackedHand {
  id: number; handedness: 'Left'|'Right'; score: number;
  screen: Float32Array;  // 21*3, px in display space after crop+mirror, z relative
  world: Float32Array;   // 21*3, metres, filtered
  scalePx: number;       // wrist→middleMCP distance in screen px (for sizing effects)
  coasting: boolean; t: number; // ms, frame timestamp
}
interface TrackerFrame { t: number; hands: TrackedHand[]; videoSlot: number; }
```
Trackers implement `{ id, init(), process(frame) , dispose() }` and register in `src/tracking/registry.ts` so pose/holistic can be added later (roadmap.md).

## Recording real data (for tests and tuning)
Debug panel has `Ghi 5 giây`: records raw + filtered TrackerFrames (landmarks only, no images) to JSON, then offers `Tải về` and `Sao chép`. The user drops files into `tests/fixtures/`. Gesture and filter tests replay them. Until real fixtures exist, generate synthetic sequences (`tests/synth.ts`): pinch closing/opening at different hand distances, with jitter noise.

## Debug overlay (toggle in settings: `Hiện khung tay`)
Thin skeleton lines + joint dots in the design's neutral colour, pinch distance, openness bar, state name, the stats above. Keep it cheap (one draw call, same WebGL context).
