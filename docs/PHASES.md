# Phases

One phase per session. Read only your block and the sections it lists. Statuses: [TODO] [DOING] [DONE] [PARTIAL].

Model policy: Sonnet 5.5 · medium by default. Opus only for a phase that builds a brand-new rendering core (P3). Future effects reuse `fire/fluid`, embers, bloom and the gesture registry, so they are Sonnet phases. If a phase fails twice on the same thing: raise effort one step on the same model, then fix the spec, before considering Opus.

## P1 · Nền móng: camera + tracking đồng bộ khung hình [DONE]
Read: CLAUDE.md, docs/spec/tracking.md (all), docs/spec/app.md#deploy, tools/web-ui-kit/ (skim boot.js API)
Do:
- Scaffold Vite + TS strict, Vitest, Playwright (chromium only). `base: '/trackin/'`. Pages: `index.html`, `lab.html` (lab can be an empty shell for now).
- `scripts/copy-wasm.mjs` (or Vite plugin) and `scripts/fetch-models.mjs` with SHA-256 check; `public/models/` gitignored.
- `.github/workflows/deploy.yml` exactly as app.md#deploy (runs only when head commit message contains `[deploy]`).
- boot.js first in `<head>`; viewport meta per web-ui-kit.
- `src/gl/`: WebGL2 context, capability detection, program/FBO helpers, video texture with 2 ping-pong slots.
- `src/camera/`: getUserMedia per spec, front/back switch, mirror, cover-fit mapping (unit-tested).
- `src/tracking/`: types.ts, registry, hand tracker (VIDEO mode, GPU→CPU fallback), rVFC-driven frame sync exactly as tracking.md#frame-sync.
- Temporary bare run screen: a plain `Bật camera` button, then full-bleed video drawn by WebGL + debug skeleton overlay + stats (camera fps, tracking fps, render fps, inference ms, delegate, resolution).
- Pause everything on tab hide; resume on show.
Done when:
- [ ] `npm test` passes (cover-fit mapping incl. mirror, portrait and landscape; timestamp monotonic helper).
- [ ] `npm run build` passes; deploy workflow file valid.
- [ ] Skeleton is drawn from the same frame as the video (code path reviewed against the spec; explain in PROGRESS how it is guaranteed).
- [ ] Missing model file shows the `Không tải được mô hình.` screen instead of crashing.
Model: Sonnet 5.5 · medium — spec is exact, mostly plumbing
Deploy: yes (user tests tracking on a phone) · Screenshots: ≤2

## P2 · Tracking dính: lọc, nhận dạng tay, worker, ghi dữ liệu [DONE]
Read: docs/spec/tracking.md#smoothing → end, docs/spec/gesture.md#measures
Do:
- One Euro filter (screen + world), params.ts, 3 presets, live sliders in a debug panel.
- Hand identity matching, coasting 120 ms, jump reset.
- `scalePx`, pinch measures (`r`, openness, dOpen/dt, anchor segment) shown live in the debug overlay.
- Worker inference mode with VideoFrame handling and automatic fallback (tracking.md#worker-mode). Stats show which mode is active.
- Recorder `Ghi 5 giây` → `Tải về` / `Sao chép` JSON; `tests/synth.ts` synthetic sequences; fixture replay helper.
- Apply any user notes in INBOX about how the P1 build felt on their phone.
Done when:
- [ ] Unit tests: One Euro (noise reduction on still hand ≥ 70% RMS, lag < 1 frame-equivalent on a fast move), identity (two crossing hands keep ids), coasting, jump reset.
- [ ] Worker mode works in Chromium in the Playwright smoke test with a fake camera (`--use-fake-device-for-media-stream`), or is reported clearly as fallback.
- [ ] Never more than 3 live VideoFrames (assert in debug build).
Model: Sonnet 5.5 · medium — spec is exact; worker mode has automatic fallback, so if it gets messy mark that part PARTIAL instead of guessing
Deploy: yes · Screenshots: ≤2

## P3 · Phòng thử lửa (Fire Lab) [DONE]
Read: docs/spec/fire.md (all), docs/DESIGN.md#bans (UI of the lab only)
Do:
- Fetch WebGL-Fluid-Simulation from GitHub, adapt its sim core into `src/effects/fire/fluid/` (credit it). Add combustion, temperature, soot, buoyancy, MacCormack advection.
- Blackbody LUT, filmic tonemap, soot, heat haze, embers, scene light, fire-only bloom, dither: exactly the pipeline in fire.md.
- Quality tiers + adaptive stepping + context-loss recovery.
- `lab.html`: pointer-driven source (press = ignite, vertical drag = openness, flick up = release), sliders for every param, presets `Nến` / `Lửa trại` / `Đuốc`, `Sao chép thông số`, tier switch, fps. Background: a dark photo-like plate, or the live camera if the user taps `Dùng camera`.
- The fire module exposes the effect interface from roadmap.md so P4 only wires it to gestures.
Done when:
- [ ] Lab runs at ≥ 50 fps on the `medium` tier in headless Chromium (report measured fps; real phones are tested by the user).
- [ ] Screenshot sequence shows: pilot flame, big flame, fireball mid-flight, burnt-out (send as one contact sheet, ≤ 4 frames).
- [ ] No sprites, no texture flames; sim sleeps when no fire and no embers.
Model: Opus 5.5 · medium — the only Opus phase: builds the shared fluid/render core every future effect reuses
Deploy: yes (user opens /trackin/lab.html on phone and desktop) · Screenshots: ≤4
**User checkpoint after P3**: tune in the lab, paste the JSON + comments into docs/INBOX.md. Next phase locks them.

## P4 · Lửa theo tay [DONE]
Read: docs/spec/gesture.md (all), docs/spec/fire.md#sizing, docs/INBOX.md (fire feedback)
Do:
- Lock the user's chosen lab preset into `fire/params.ts`; note it in DESIGN.md.
- `src/gestures/pinch.ts` state machine + registry + events, exactly per gesture.md, with calibration.
- Wire: per hand id → its own fire instance; segment injection between tips 4→8; hand velocity into injection; release → moving emitter fireball; die on loss.
- Scene light follows each fire. Optional stretch (only if time allows inside this phase): finger obstacle capsules so flames wrap around fingers.
- Debug overlay shows state + r + openness per hand.
Done when:
- [ ] Gesture tests pass (synthetic + any fixtures in tests/fixtures/): no state flicker under jitter, same result for near/far hands, release on flick and on full-open hold, two hands independent.
- [ ] Demo mode (pointer) and camera mode use the same event path.
- [ ] Fire never pops: all transitions ramped (review + screenshot pair).
Model: Sonnet 5.5 · medium — pure state machine + tests; feel is tuned from user feedback in INBOX
Deploy: yes · Screenshots: ≤3

## P5 · Giao diện + âm thanh [DONE]
Read: docs/DESIGN.md (all), docs/spec/app.md#screens → #devices, tools/web-ui-kit/ui-kit.css (restyle, don't ship default theme)
Do:
- tokens.css from DESIGN.md; Archivo self-hosted (Vietnamese + latin subsets); strings.ts.
- Start screen with live demo fire, loading progress, run HUD with the readout (live colour + wdth), settings sheet, debug panel moved inside `Gỡ lỗi`, all error/edge states from app.md, in-app browser handling, wake lock, first-run gesture strip, the circle reveal transition.
- Icons + brand mark + full favicon/PWA icon set.
- Audio: synthesized fire bed, crackle, ignite, release, UI tap per DESIGN.md#sound, driven by gesture events and sim energy. Add a `Âm thanh` audition section in lab.html with 2–3 variants per sound.
- `npm run check:devices` on start screen, run screen (demo mode), and with the sheet open; fix every FAIL.
Done when:
- [ ] check_devices passes on all 7 profiles (or SKIPPED is reported with the 5 manual checks listed).
- [ ] Contact sheet reviewed: nothing clipped, no Vietnamese diacritics cut, no banned style.
- [ ] Every app.md error state reachable and screenshotted once (≤ 1 contact sheet).
Model: Sonnet 5.5 · medium — tokens, layout and sound recipes are pre-written in DESIGN.md; follow them literally
Deploy: yes · Screenshots: ≤4 (contact sheets count as one)
**User checkpoint after P5**: open the audition section, pick sounds, write picks + UI comments in INBOX.

## P6 · Sửa tracking: nhanh, sát, không trễ [DONE]
User report: tracking feels slow, delayed and offset from the fingers. Manager review found these causes (fix all of them; measure before and after):
- **D1 Filter lag = the offset.** One Euro runs in screen px with a tiny `beta` (0.008/px) and `dCutoff 1 Hz`. When the hand moves, the cutoff stays near 1–2 Hz, so filtered landmarks trail the video frame by ~50–150 ms. Worse on phones: fewer px per movement → even lower cutoff. In sync mode this trailing is the only thing that can make fire slide off the fingers.
- **D2 Worker mode halves the rate.** Only one frame in flight and the display advances only when a result returns, plus postMessage latency. `auto` prefers the worker without measuring.
- **D3 No end-to-end latency numbers**, so nobody can see where time goes.
- **D4 GPU contention.** Fluid sim and MediaPipe GPU delegate share the GPU; the quality governor only watches render time, not inference time.
- **D5 Camera fps unchecked.** Many phones give 30 fps at 720p but 60 fps at lower sizes.
Read: docs/spec/tracking.md (all), src/tracking/*, src/app/tracking-driver.ts, src/app/run.ts, src/camera/*, src/core/quality.ts
Do:
1. **Measure first** (debug panel, `Gỡ lỗi`): rolling p50/p95 of: camera fps, upload ms, inference ms, pipeline ms, render ms, and **display age** = time from capture (`rVFC meta.captureTime`, else `meta.expectedDisplayTime`/`now` approximation, say which) to the frame being drawn. Draw raw landmarks (small dots) and filtered landmarks (skeleton) together; show **trail error** = mean raw↔filtered distance in hand-size units. `?bench` logs one JSON line per second to the console, and the panel gets `Sao chép số đo`.
2. **Filter rewrite (D1)**: make it resolution-independent: speed measured in hand sizes per second (`|dx| / scalePx`), so the same params work on a 390 px phone and a 1920 px desktop. Raise `dCutoff` so motion onset is detected within ~1 frame. Add **lag compensation**: output = filtered + derivative × estimated filter delay (τ = 1/(2π·cutoff)), clamped to avoid overshoot. Retune the 3 presets to: still hand jitter reduced ≥ 60% RMS; at 3 hand-sizes/s, lag ≤ 8 ms. World-coordinate filter gets the same treatment (pinch measures use it).
3. **Driver (D2)**: `auto` = benchmark main vs worker ~1.5 s each after the camera starts, pick the lower p50 display age that still keeps tracking fps ≥ 90% of camera fps; remember the choice per device (safe storage), re-benchmark on camera change. Worker mode allows 2 frames in flight (still ≤ 3 live VideoFrames). Default/fallback: main.
4. **Camera (D5)**: read `track.getCapabilities()`; prefer 60 fps at the largest height ≤ 720 that supports it, else 30 fps at 720p. Debug setting `Ưu tiên: Mượt / Nét`. Show the chosen mode in stats.
5. **GPU contention (D4)**: governor also steps the fire tier down while the fire is awake if inference p90 > 1.5× its no-fire baseline for 1 s; steps back up by the existing rules.
6. **Mapping check**: unit test that a landmark at normalized (u,v) maps to the exact screen px where the video shader samples (u,v), for portrait/landscape, mirror on/off, DPR 1/2/3, and in worker mode (VideoFrame displayWidth vs videoWidth).
7. Fire source must use the filtered + compensated tips 4→8 of the same frame; no extra smoothing inside the fire source beyond intensity easing.
8. Update docs/spec/tracking.md#smoothing with the new units and params.
Done when:
- [ ] New unit tests: lag ≤ 8 ms at 3 hand-sizes/s and ≥ 60% jitter reduction, giving the same results at 390×844 and 1920×1080 (resolution independence); lag-compensation no overshoot > 2% hand size on a step stop.
- [ ] Mapping tests pass for all listed cases.
- [ ] Headless fake-camera run shows the benchmark choosing a mode and the latency numbers in the panel (1 screenshot).
- [ ] PROGRESS lists before/after numbers measured headless and exactly what the user should test on the phone.
Model: Sonnet 5.5 · high — tracking failed the user's test once; per model policy raise effort one step before considering Opus
Deploy: yes · Screenshots: ≤2
**User checkpoint after P6**: on the phone open `Cài đặt → Gỡ lỗi`, wave the hand, press `Sao chép số đo` and `Ghi 5 giây`, paste both into INBOX with how it feels.

## P7 · Hoàn thiện đa thiết bị + PWA [PARTIAL: tier tuning, iOS, rotation, Lighthouse left]
Read: docs/spec/app.md#devices → end, docs/spec/fire.md#quality-tiers, docs/INBOX.md
Do:
- Lock the user's sound picks; apply INBOX UI feedback.
- Service worker + manifest + offline caching of wasm/model with version key; `?v=<build>` cache busting.
- Tier tuning: start-tier heuristics per GPU caps, verify adaptive stepping, iOS half-float paths, rotation and resume-from-background, context loss.
- Final pass: memory (no growing VideoFrame/texture count over 5 min soak in headless), no work when hidden, Lighthouse PWA/perf sanity.
- Short user guide section in README (Vietnamese): how to use, supported browsers.
Done when:
- [ ] 5-minute headless soak in demo mode: stable memory, no errors.
- [ ] Second load works offline (Playwright offline test).
- [ ] check_devices still passes.
Model: Sonnet 5.5 · medium — clear checklist, testable
Deploy: yes · Screenshots: ≤2

## P8 · Sửa lửa, tracking nhanh hơn, UI tối giản [DONE]
User report 29/11: phone OK (a bit laggy); on desktop the fire never releases at full spread and keeps growing; the whole picture turns white-yellow; two identical readouts for one hand; wants faster tracking for quick moves on a cheap laptop webcam; wants a minimal UI with only `trackin`.
Read: docs/DESIGN.md (Concept, Start screen, Run screen HUD), docs/spec/gesture.md, docs/spec/tracking.md#smoothing, src/gestures/*, src/tracking/*, src/effects/fire/params.ts + render.ts (scene light, bloom), src/app/*
Do:
- **B1 release never fires (desktop)**: `rFullMin 0.95` is above what a webcam gives for a fully spread hand (world r ≈ 0.7–0.85), so openness tops out < 0.97 and only grows the fire. Fix: full-open = held 120 ms of (openness ≥ 0.97 with `rFullMin` ≈ 0.6 and calibration half-life 60 s) **or** 3D angle between thumb ray 2→4 and index ray 5→8 ≥ ~65° (L-shape). Flick rule stays. Tests: L-shape at r 0.75 releases; relaxed hand (angle 35–45°, r 0.75) held 5 s does not; existing pinch tests updated, not deleted.
- **B2 duplicate hand**: MediaPipe can return the same hand twice (`numHands 2`). Dedupe raw detections before identity: same hand if bbox IoU > 0.5 or anchors closer than 0.35 hand size → keep the higher score. Unit test.
- **B3 scene light too strong**: the frame washes out. Scene light falloff radius ≈ 2.5 hand sizes, max added luminance ≈ +35% at the flame, 0 at the edge; bloom only on the flame core (threshold); pixels outside the flame never clip to white. Lab screenshot before/after.
- **T1** confidences: detection 0.4, presence 0.4, tracking 0.3 (keeps tracking through blur; B2 dedupe guards ghosts). Report false positives seen in headless.
- **T2 fast re-acquire**: a second HandLandmarker in IMAGE mode (fresh palm detection) runs on a frame only when the VIDEO tracker lost a hand that was moving or speed > ~6 hand sizes/s. Behind a param, kept on only if the bench shows it helps; debug shows `bắt lại ms` and `mất khung/s khi di chuyển`.
- **T3 coasting**: up to 200 ms when the hand was fast, constant-velocity extrapolation with decay, so effects don't die during 2–4 blurred frames.
- **T4 less motion blur**: if `getCapabilities()` offers manual exposure, debug option `Giảm nhòe` (`Tự động`/`Tắt`): shorter exposure (≈ 1/250 s) + raise exposure compensation/brightness if available; revert when mean luma drops too low. Note per browser what worked.
- **T5 slow trailing**: P6 left ≈ 59 ms lag at 1 hand size/s (comp gated off). Lower the gate (≈ 0.4 hs/s) with a jitter guard so slow moves don't trail; keep still-hand jitter cut ≥ 55%.
- **UI minimal** per DESIGN.md: start = wordmark `trackin` + `Bật camera` only; remove title, gesture strip, privacy line, start-screen demo fire, circle reveal, readout, first-run hints, `wdth` animation; delete dead code and strings. Keep demo mode only as the no-camera fallback. Add the **effect switcher** component (registry-driven, persisted, hidden while only 1 effect exists).
- `npm run check:devices` start + run (`?demo`) + sheet open.
Done when:
- [ ] Tests for B1, B2, T3, T5 pass; all old tests pass or are updated with a reason.
- [ ] Lab screenshot shows the flame lighting only its surroundings.
- [ ] check_devices 7/7 (or SKIPPED + manual list); start screen screenshot shows only `trackin` + button.
- [ ] PROGRESS lists what the user must test on the laptop (release, fast swing, `Giảm nhòe`).
Model: Sonnet 5.5 · high — tracking work again + subtle gesture bug; Sonnet held up in P6
Deploy: yes · Screenshots: ≤3

## P9 · Bong bóng xà phòng [TODO]
Read: docs/spec/bubble.md (all), docs/spec/roadmap.md#effects, docs/DESIGN.md#run-screen-hud, src/effects/types.ts + registry.ts, src/gestures/registry.ts + hub.ts, src/lab/*
Do:
- Ring gesture + events, gesture gating by the selected effect (only the active effect's gestures run; switching resets them).
- `src/effects/bubble/`: thin-film LUT (spectral, unit tested), ring film glued to the fingers, bubbles (physics, wobble, life, black film, pop + droplets, fingertip pop), sphere shading with env reflection from the camera texture, window highlights, subtle refraction, tiers.
- Register the effect → switcher shows `Lửa` · `Bong bóng`.
- Lab: effect switch, bubble pointer controls, sliders, `Sao chép thông số`.
- Sounds: pop, blow (audio/params.ts), quiet.
Done when:
- [ ] Unit tests: LUT (black film at d→0, coloured bands mid-range, pastel at large d), ring gesture (open/close, fist has no hole, slow move no blow, count grows with swing speed, no flicker), gating (pinch never fires while `Bong bóng` is active and vice versa).
- [ ] Lab contact sheet (≤ 4 frames): film on a ring, a stroke releasing bubbles, many bubbles over a room-like plate, a pop.
- [ ] Headless medium tier with 32 bubbles ≥ 50 fps; effect sleeps when no film and no bubbles.
Model: Opus 5.5 · medium — new rendering core (thin film), per model policy
Deploy: yes · Screenshots: ≤4
**User checkpoint after P9**: try both effects on the laptop and phone, write what feels off in INBOX.

## Backlog (not scheduled)
See docs/spec/roadmap.md: pose/arm tracking, holistic body, segmentation occlusion, new effects.
