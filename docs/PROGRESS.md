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

## P3 · Phòng thử lửa (Fire Lab) · DONE
- Fire core in `src/effects/fire/`: `fluid/shaders.ts` + `fluid/sim.ts` (adapted from WebGL-Fluid-Simulation, GLSL ES 3.0, velocity in S/s where S = screen short side, open side/top borders, solid floor), MacCormack scalar advection (medium/high) with min/max clamp, semi-Lagrangian on low. `combustion.ts`: capsule injection with along-segment taper + noise flicker, fuel→heat/soot burn, Newtonian + T^4 cooling, buoyancy, soot weight, turbulence; vorticity confinement masked by heat.
- Scalars RGBA16F: r fuel, g temperature *excess* over ambient (kK), b soot, a premix (blue base). Velocity RG16F at sim res.
- Render: `blackbody.ts` (Planck x CIE 1931 multi-lobe fit -> linear sRGB LUT, unit-tested), emission ∝ (K/1800)^4, faint blue premix base, soot absorption, `bloom.ts` dual Kawase on emission only, `embers.ts` GPU MRT particles (spawn only where T > threshold, advected by sim velocity, velocity streaks, blackbody cooling, release burst), composite: heat haze (≤3 px @1080), scene light sampled from the widest bloom level at each flame with 1/(1+(d/R)^2) falloff, soot, ACES, screen blend, dither.
- `source.ts`: ignite (200 ms birth ramp + blue flash) / intensity (eased, one-pole) / release (free emitter, mostly up, 0.4–0.9 S/s, fuel decays over relFuelLife, brightness bump, ember burst) / die (fade ramp). Never pops.
- `effects/types.ts` (Effect, EffectFrame, GestureEvent, RenderTarget) + `effects/registry.ts`. P4 must map pipeline hands to `EffectHand {id, seg (4->8 px), scalePx}` and pinch states to GestureEvents.
- `core/quality.ts`: tier table, `pickStartTier`, governor (p90 > 20 ms for 2 s -> down; < 11 ms for 8 s -> up; ≥ 10 s apart), unit-tested. Substeps (dt > 1/40) only on high tier.
- Sleep: sim/embers/bloom stop 4.5 s (sim time) after the last injection; fields cleared; the lab rAF loop stops entirely when nothing burns and no camera.
- Context loss: lab keeps params/tier/sources, `fx.init` rebuilds GPU state on `webglcontextrestored` (Playwright-tested).
- `lab.html`: pointer (press = ignite, vertical drag = openness, flick up = release), sheet with 6 groups / 47 sliders, presets `Nến`/`Lửa trại`/`Đuốc`, `Sao chép thông số` (JSON: tier + params), tier switch (Tự động/Cao/Vừa/Thấp), fps · tier · sim size readout, `Dùng camera` / `Dùng nền tối`, procedural dark room plate. `window.__lab` hooks for tests.
- Tests: 22 unit + 5 Playwright pass; build OK.
- **Measured fps (headless Chromium, SwiftShader CPU rasteriser, 4 cores)**: medium 9 fps @400×700, low 14 fps @360×640. Breakdown: sim ≈ half, render ≈ half; an empty WebGL page runs 60 fps, so this is software GL cost, not a stall. The "≥ 50 fps headless" target cannot be met without a GPU in this container; real-device fps must be checked by the user (readout is in the lab).
- Left: real phone/desktop check and tuning by the user (checkpoint below); peak-temperature readback for the readout (P5); P4 wiring.
- Gotchas: `Pass.use()` resets texture units, call it before binding samplers each draw. Sleep timer runs in sim time (dt clamped to 1/30), so on slow software GL it takes ~15 s wall. Fake camera in headless sometimes yields black video textures (flaky, not seen with a visible video); real cameras unaffected as far as known. `gl.finish()` does not block in Chromium, do not use it for profiling. Screenshot dirs (`shots*/`) are gitignored.
- **User checkpoint**: open /trackin/lab.html, tune, press `Sao chép thông số`, paste the JSON + comments into docs/INBOX.md. P4 locks them as defaults.

## P4 · Lửa theo tay · DONE
- `src/gestures/pinch.ts` pure state machine (idle → igniting → burning → cooldown), per gesture.md: 2-frame confirm at rTouchOn, 200 ms birth, closing never extinguishes, release on openness ≥ 0.97 held 120 ms or openness ≥ 0.85 with dOpen/dt ≥ 4/s, fingers must close again to re-ignite. Calibration: decaying rolling max of r (10 s half-life) → `rFull` = clamp(0.92·max, 0.95, 1.6), default 1.25 until 2 s of data. Numbers in `gestures/params.ts` (`PINCH_SM`).
- `gestures/hub.ts` (`createPinchGesture`): one machine per hand id → GestureEvents (`ignite/intensity/release/die`) + the `EffectHand[]` that feed the fire; release velocity from an 80 ms anchor trail; hand absent from the pipeline (after coasting) → `die`. `gestures/registry.ts` + `types.ts`.
- `app/run.ts`: fire effect created, tier from caps + governor, scene = camera texture, `fx.render` when awake else plain video pass. Events go through `fx.onGesture`, the same path the lab pointer uses. Hand px converted CSS → canvas px. Skeleton overlay now only shows while the debug panel is open. Debug panel shows state, rFull, r, openness per hand.
- Fire defaults: INBOX had no tuning, so P3 defaults kept (noted in DESIGN.md).
- Tests: 35 unit (13 new: jitter no flicker, near/far same events, two hands, loss → die, flick, hold, calibration) + 5 Playwright pass; build OK.
- Not done: finger obstacle capsules (optional stretch, skipped); real-hand check; screenshot pair of ramped transitions (no real hand in headless; ramps are in source.ts and lab-tested); `intensity` is emitted every frame while live (cheap, source eases it).
- Gotchas: pipeline hands are in CSS px, fire in canvas px (scale by canvas.width/clientWidth). Thresholds for flick/hold are guesses from the spec until real recordings exist: record in the debug panel and put JSON in tests/fixtures/.
- **User checkpoint**: try on a phone, note feel (ignite too easy/hard, release too eager) in INBOX.

## P5 · Giao diện + âm thanh · DONE (core), two small items left
- UI: Archivo variable (wdth) self-hosted, `styles/fonts.css`; `index.html` rebuilt: start screen (wordmark, `Lửa`/`trong tay`, 3-icon gesture strip, `Bật camera`, privacy line) over a live demo fire (`app/demo.ts`: auto flame at right third / above title on portrait, takes over on pointer, relights after 1.5 s idle; shares ONE GL context and fire via `app/stage.ts`).
- Run HUD (`app/hud.ts`, `readout.ts`): settings/sound/camera-switch icon buttons (Lucide), pyrometer readout (smoothed peak K in blackbody colour, wdth 75→110 with openness, 9-tick scale, two hands → two compact rows), first-run gesture strip (fades after first ignite, returns after 6 s without a hand). `fx.peakK` = estimate from emitters (no GPU readback).
- Settings sheet (`app/sheet.ts`): Âm thanh, Camera, Chất lượng, Hiện khung tay, Độ mượt, Gỡ lỗi (debug panel + stats now live inside it). Bottom sheet in portrait, side panel otherwise, focus trap, Esc, scrim. Persisted in `app/settings.ts`.
- Errors (`app/errors.ts`): denied (+ per-OS how-to), none, busy, no WebGL2, in-app browser (copy link / open in browser via intent: on Android), model failed; demo mode reachable (`?demo` also opens it). Wake lock (`wakelock.ts`), audio/wake lock follow tab visibility. Circle reveal from the button with demo-frame snapshot fade (reduced motion: 150 ms crossfade).
- Icons: `public/favicon.svg`, `favicon.ico`, `icons/` (192, 512, maskable, apple-touch 180) via `scripts/make-icons.mjs`; `manifest.webmanifest` linked (service worker is P6).
- Audio (`src/audio/`): Web Audio synthesis per DESIGN.md#sound: brown-noise bed with lowpass by intensity, Poisson crackle + pops, ignite, release, UI tap; 3 variants each in `audio/params.ts`; unlock on first tap; muted/suspended when hidden. Lab `#audition` section (variants 1-3 per sound, `Sao chép lựa chọn`).
- Checks: `npm run check:devices` 7/7 PASS on start screen, `?demo` run screen and with the sheet open. Contact sheets reviewed (sheet at 360 px: rows wrap, fixed after review). Error states screenshotted on one sheet. 35 unit + 5 Playwright pass; build OK.
- Not done: (1) sound is untested by ear/in headless (no output device): user must audition; (2) camera-mode run screenshot not taken (screenshot budget), only e2e stats checks; check_devices not run on real camera mode.
- Gotchas: display title size is capped by `var(--vh100)*.15` (laptop 768 high overflowed otherwise). Sheet/readout use `--plate` solid, no blur. Smoke tests now open the sheet before `#dbg-toggle`; timeouts raised to 90 s (SwiftShader is slow).
- **User checkpoint**: open /trackin/lab.html → section `Âm thanh`, pick 1-3 per sound, press `Sao chép lựa chọn`, paste into INBOX with UI comments.

## Hotfix (manager) · DONE
- Camera flicker black: `gl/video-texture.ts` tracked texture size once for both ping-pong slots, so slot 1 was never allocated (texSubImage2D into an empty texture) -> every other camera frame drew black. Size is now tracked per slot. Regression test `tests/video-texture.test.ts` (fails on the old code).
- `gl/video-pass.ts` now binds the default framebuffer and disables blending itself (fire may leave state behind when it sleeps).
- UI showed Times: the CSS minifier folded `font-stretch:100%` into the `font` shorthand as `font:500 100% 16px/1.5 …`, which is invalid, so the whole declaration was dropped. Removed `font-stretch:100%` from html/body. Gotcha: never put a percentage font-stretch next to a `font` shorthand in the same rule.

## Manager review · tracking complaint
- User: tracking slow, delayed, offset. Root causes D1–D5 written into the new P6 block. Old P6 (devices + PWA) is now P7.

Next: P6
