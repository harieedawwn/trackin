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
- Options: `runningMode: "VIDEO"`, `numHands: 2`, `delegate: "GPU"` with automatic fallback to `"CPU"` if creation throws. Confidences (P8/T1): detection 0.4, presence 0.4, tracking 0.3 (keeps tracking through motion blur; ghost hands are removed by `dedupe.ts`), tunable in `src/tracking/params.ts`.
- Use both `landmarks` (normalized image coords) and `worldLandmarks` (metric, hand-centred) and `handedness`.

## Camera
- `getUserMedia({ audio:false, video:{ facingMode, width:{ideal:1280}, height:{ideal:720}, frameRate:{ideal:60} } })`, then `track.getCapabilities()` plans the mode (`camera/plan.ts`): `Mượt` (default) = 60 fps at the largest height ≤ 720 the camera accepts (`applyConstraints` with exact fps, tried 720/540/480/360), `Nét` = 30 fps at 720p. Chosen mode shown in stats; the pref is a debug setting.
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

## Smoothing {#smoothing}
- **One Euro filter with lag compensation**, per landmark per axis, on screen coords and on world coords, time from timestamps (not wall clock). `src/tracking/filters/one-euro.ts`.
- **Units are hand sizes, not px.** Each call gets `scale` = this frame's raw wrist→middle-MCP length (screen px, or metres for world). Speed = `|d signal/dt| / scale` in hand sizes per second, so the same params work on a 390 px phone and a 1920 px desktop (unit-tested: same motion in hand sizes → same output in hand sizes). Screen z is `normalized z × displayed video width` so it shares the px scale.
- cutoff = `minCutoff + beta × max(0, speed − speedFloor)` (Hz). The derivative is low-passed at `dCutoff` (10–12 Hz, so motion onset shows within ~1 frame; the old 1 Hz was the main source of trailing).
- **Lag compensation:** output = filtered + `derivative × 1/(2π·cutoff)`, gated by speed (0 below `compLow`, 1 above `compHigh`, so still-hand jitter is not amplified) and clamped to lie between the filtered value and the raw sample (no overshoot past the raw hand: step-stop overshoot ≤ 2% hand size is tested).
- Presets (`params.ts`; `Mượt` / `Cân bằng` / `Nhạy`, default `Cân bằng`): minCutoff 0.8 / 1.1 / 1.3 Hz, beta 4 / 6 / 10, dCutoff 8 / 10 / 12, speedFloor 0.8 / 0.8 / 1.0, tips ×1.2–1.3 minCutoff. Tested at 30 and 60 fps, hand 120 and 380 px, jitter 1.2% of hand size: still-hand RMS cut ≥ 60%, steady lag at 3 hand-sizes/s ≈ 0 ms (≤ 8 ms required). - **Slow-motion lead (P8/T5):** a second derivative low-passed at 0.5 Hz gates the same lead from 0.3 to 1.0 hand sizes/s (frame noise averages out of it, a steady slow move does not), and the lead below the fast gate uses that smooth derivative so it never toggles with noise. Lag at 1 hand-size/s: 59-68 ms → ≈ 0 ms; at 0.5: 145 → 116 ms; still-hand jitter cut stays 70% (≥ 55% required). While moving slowly the output carries about as much jitter as before (tested at 0.3 size/s ≥ 45% cut).
- Fire and gestures use the filtered + compensated tips 4→8 of the same frame; the fire source adds no position smoothing (only intensity easing and flame velocity for advection).

## Less motion blur (P8/T4, debug option `Giảm nhòe`)
`camera/exposure.ts`: when `getCapabilities()` lists `exposureMode: manual` and `exposureTime`, request a ~1/250 s shutter (40 units of 100 µs, clamped) plus `iso` (50% of range) or `brightness` (65%) if offered. Every ~30 frames a 16×16 luma probe runs; below 0.10 mean luma it reverts to `continuous` exposure and retries after 15 s once auto exposure reads > 0.30. Option `Tự động` (default) / `Tắt`; the stats show state and shutter. Expected support (not verified on hardware): Chrome desktop with UVC webcams that expose manual exposure, Chrome Android on some back cameras; Safari and Firefox expose no exposure constraints, so the option reports `camera không hỗ trợ` there.

## Latency metrics (debug panel, `?bench`)
- Rolling p50/p95 of: camera fps, upload ms, inference ms (worker: the worker's own detect time), pipeline ms (identity + filters + measures), render ms (CPU submit time of the draw), **display age** = draw time − camera capture time, and **trail error** = mean raw↔filtered landmark distance in hand sizes.
- Capture time comes from `requestVideoFrameCallback` `meta.captureTime` (camera frames, performance.now clock); if the browser gives none, `receiveTime`, else the callback time (an optimistic lower bound). The panel names which one is in use. Display age excludes the panel's scan-out time.
- Raw detections are drawn as small blue dots, filtered landmarks as the skeleton, while the debug panel is open. `?bench` prints one JSON line per second to the console; `Sao chép số đo` copies the current snapshot (plus mode, camera, tier, UA).

## Inference mode (auto)
`auto` starts on the main thread, then benchmarks main vs worker ~1.5 s each (first result of each ignored): lowest p50 display age among backends whose tracking fps ≥ 90% of camera fps; ties, a failed worker or no qualifier fall back to main. The result is stored per camera (`facing|pref|WxH@fps`) in safe storage and re-measured when the camera changes. Worker mode keeps up to 2 frames in flight; each job owns exactly one VideoFrame, which travels to the worker and comes back with its result (≤ 3 live frames).

## Hand identity and loss
- MediaPipe gives no stable ids. `hand-id.ts` matches hands between frames by wrist + middle MCP distance (greedy is fine for 2 hands), with handedness as tie-break. Each id owns its filters and its effect instance.
- Coasting (P8/T3): when a hand disappears, keep its last pose and extrapolate with the smoothed velocity at the last detection, decaying (`coastDecay` 4/s; travel = v·(1−e^(−k·dt))/k). Window = 120 ms, **200 ms when the hand was moving faster than 3 hand sizes/s** (motion blur drops 2–4 frames); then emit `lost`. Reappearing within the coast window keeps the id and filter state.
- **Duplicates (P8/B2):** one physical hand can come back twice with `numHands 2`. Before identity, detections whose bounding boxes overlap (IoU > 0.5) or whose wrist/MCP anchors are closer than 0.35 hand sizes are one hand; the higher score wins (`dedupe.ts`).
- **Fast re-acquire (P8/T2, debug option `Bắt lại nhanh`, off by default):** a second HandLandmarker in IMAGE mode (fresh palm detection, created lazily) runs on the same frame only when the VIDEO tracker returned fewer than 2 hands while an identified hand was coasting and had been moving faster than 6 hand sizes/s. Main-thread inference only. Results are appended to the VIDEO result and de-duplicated. The debug panel shows hits/tries, `bắt lại` ms and `mất khung khi di chuyển` per second so the user can judge it; it stays off until real-device numbers say it helps.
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
