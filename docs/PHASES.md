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

## P6 · Hoàn thiện đa thiết bị + PWA [TODO]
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

## Backlog (not scheduled)
See docs/spec/roadmap.md: pose/arm tracking, holistic body, segmentation occlusion, new effects.
