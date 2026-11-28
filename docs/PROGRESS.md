# Progress

Append-only. Newest entry at the bottom. Keep the "Next" line as the last line.

## P0 · Manager setup · DONE
- Wrote CLAUDE.md, docs/PHASES.md, docs/DESIGN.md, docs/spec/{tracking,gesture,fire,app,roadmap,notes}.md, docs/INBOX.md, assets/CREDITS.md.
- Vendored tools/web-ui-kit (boot.js, fit.js, ui-kit.css, check_devices.mjs).
- No product code yet.
- Gotcha: storage.googleapis.com (model host) is blocked in the manager sandbox. CI fetches the model; tests must not depend on it.

## P1 · Nền móng: camera + tracking đồng bộ khung hình · DONE
- Vite 8 + TS strict + Vitest + Playwright (smoke in `tests/e2e`, run with `PW_CHROMIUM=/opt/pw-browsers/chromium npx playwright test --trace off` in the sandbox). `base: '/trackin/'`, pages `index.html` + `lab.html` (empty shell). boot.js is inlined as first script in `<head>` by a small Vite plugin (`<!--BOOT-->`).
- `scripts/copy-wasm.mjs` (runs in dev/build), `scripts/fetch-models.mjs` (SHA-256 recorded: fbc2a300…cde1; storage.googleapis.com WAS reachable in this session). Deploy workflow per app.md#deploy.
- `src/gl/` context, program, fbo, 2-slot video texture, video pass. `src/camera/` cover-fit (+unit tests), camera (front/back, error classes), frame-source (rVFC, rAF fallback). `src/tracking/` types, registry, hand-tracker (VIDEO mode, GPU→CPU fallback, model download with progress), monotonic timestamps.
- Temp run screen: Bật camera → loading bar → full-bleed WebGL video + skeleton overlay + stats panel (camera/tracking/render fps, inference ms, delegate, resolution) + camera switch if >1 camera. Errors: permission, no camera, busy, no WebGL2, model failed (`Không tải được mô hình.`).
- Tab hide: `Boot.onPause` stops frame source, rAF and camera tracks; `onResume` restarts them.
- **Frame-sync guarantee**: in the rVFC callback, frame N is uploaded to a texture slot, inference runs on the same video element in the same callback (synchronous), and `{slot, hands}` is stored as one object. rAF draws only that stored pair; the next upload targets the other slot. Landmarks are mapped with the cover-fit of their own frame.
- Verified: `npm test` (8 pass), `npm run build`, Playwright smoke (missing model → error screen; fake camera → stats live, GPU delegate on SwiftShader, ~340 ms inference there, so fps numbers are meaningless).
- Left / not done: real-device check (phone) pending; rotation re-maps video via fresh fit but stored hands keep the old fit until the next inference frame; settings, start-screen art, worker mode, smoothing are P2+. Stats strings are in strings.ts but the debug panel is always on in this temp screen.
- Gotchas: Vitest config must import `defineConfig` from `vitest/config`. MediaPipe logs a harmless NORM_RECT warning. Needs `@types/node` for vite.config.ts.

## P2 · Tracking dính: lọc, nhận dạng tay, worker, ghi dữ liệu · DONE
- `src/tracking/filters/one-euro.ts` (multi-channel, timestamp-driven, exposes derivative). Presets `Mượt/Cân bằng/Nhạy` in `tracking/params.ts`; screen and world have separate params, fingertips (4, 8) get `tipBoost`×minCutoff. Beta for `Cân bằng` tuned down to 0.008 (0.02 failed the ≥70% RMS test with 2 px jitter).
- `hand-id.ts` (greedy anchor matching + handedness tie-break, coasting 120 ms with decayed velocity, jump flag) and `pipeline.ts` (raw → cover-fit/mirror → ids → One Euro screen+world → `scalePx` + pinch measures; jump > 25% diag resets filters). `gestures/measures.ts` (handSize, gap, r, openness, dOpen/dt, anchor, segment 4→8); numbers in `gestures/params.ts`. No calibration yet (P4).
- Worker mode: `tracking/hand-worker.ts` (module worker) + `app/tracking-driver.ts` (auto / main / worker, one frame in flight, kept VideoFrame uploaded only when its result arrives, live-frame counter asserted ≤3 in DEV, auto fallback on init failure or avg lag > 2 frames). Stats show mode, lag, live/max VideoFrames. Playwright: worker mode ACTIVE in Chromium with fake camera; max live frames 2.
- Debug panel (button `Gỡ lỗi`): presets, live sliders, mode select, per-hand measures, `Ghi 5 giây` → `Tải về` / `Sao chép` (landmarks only, raw+filtered, JSON). `tests/synth.ts` synthetic hands.
- Tests: 15 unit (One Euro noise/lag/step, identity crossing, coasting, jump reset, pipeline measures) + 3 Playwright all pass; `npm run build` OK.
- Left: fixture replay helper not written (no real recordings yet; `tests/synth.ts` is the stand-in) → add when the first JSON lands in `tests/fixtures/`. Real-phone check of worker mode and One Euro feel pending. INBOX had no P1 phone notes.
- Gotchas: tasks-vision cannot load its wasm loader in a module worker (`ModuleFactory not set`); worker fetches the loader text and `eval`s it before each create (`primeLoader`). `vtex.upload` now takes `(src, w, h)`. SwiftShader inference ~400–600 ms so fps numbers are meaningless; tests wait for `Suy luận > 0` instead.

Next: P3
