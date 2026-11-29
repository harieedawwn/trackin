# trackin

Web app: camera → hand tracking → realistic visual effects driven by gestures.
First effect: **fire between thumb and index finger** (touch = ignite, open = grow, open fully = fireball flies away).
Later: more effects, arm tracking, full-body tracking (see docs/spec/roadmap.md). Build every module so that is 1 file + 1 registry line.

Users are Vietnamese. All UI text is Vietnamese (`lang="vi"`). Code, comments and docs are English.

## Stack
- Vite + TypeScript (strict). No UI framework. Vitest for unit tests, Playwright for smoke and device checks.
- Tracking: `@mediapipe/tasks-vision` (pinned, self-hosted wasm + model, no CDN at runtime).
- Rendering: raw WebGL2 (one context, one canvas). Fluid sim adapted from PavelDoGreat/WebGL-Fluid-Simulation (MIT).
- Audio: Web Audio API synthesis, no audio files unless DESIGN.md says otherwise.
- Hosting: GitHub Pages at `/trackin/`, deployed by `.github/workflows/deploy.yml` only for commits whose message contains `[deploy]`.

## Commands (once P1 exists)
- `npm run dev` · `npm run build` · `npm test` · `npm run fetch-models` · `npm run check:devices`

## Code map (target; keep it true as you build)
- `src/main.ts` boot, screen routing
- `src/app/` screens: start, run, error states; settings sheet
- `src/core/` clock, frame loop, quality tiers, events, safe storage
- `src/camera/` getUserMedia, switch front/back, mirror, frame source
- `src/tracking/` tracker interface + registry, hand tracker, worker, One Euro filter, hand identity, coasting
- `src/gestures/` gesture interface + registry; `pinch.ts` + `hub.ts`, `ring.ts` + `ring-hub.ts` (bubble wand), `gate.ts` (only the active effect's gesture runs)
- `src/effects/` effect interface (`types.ts`) + registry; `fire/` (`fluid/` sim core, `combustion.ts`, `source.ts` gesture→emitters, `render.ts` emission + composite incl. haze and scene light, `bloom.ts`, `embers.ts`, `blackbody.ts`, `params.ts`); `bubble/` (`thinfilm.ts` spectral LUT, `bubbles.ts` CPU particles, `film.ts` ring film, `shaders.ts`, `render.ts`, `params.ts`)
- `src/gl/` context, capability detection (`caps.ts`), FBO/program helpers (`targets.ts`, `pass.ts`), video texture
- `src/audio/` fire sound, UI sound, audio unlock
- `src/styles/tokens.css` design tokens from docs/DESIGN.md
- `lab.html` + `src/lab/` Fire Lab (fire driven by pointer, live sliders, plate, `window.__lab` test hooks)
- `tools/web-ui-kit/` boot.js, fit.js, ui-kit.css, check_devices.mjs (vendored, reuse them)

## Hard rules
- **Tracking must feel glued to the fingers.** Effect and video are drawn from the *same* camera frame (docs/spec/tracking.md#frame-sync). Never draw landmarks of frame N over video frame N+k.
- One requestAnimationFrame loop for rendering. Inference driven by `requestVideoFrameCallback`. No `setInterval` loops.
- Files ≤ ~300 lines, single purpose. Tunable numbers live in `params.ts` files, not inline.
- UI text lives in `src/app/strings.ts`.
- No idle work: pause camera, inference, sim and audio when the tab is hidden.
- All third-party code/assets get a line in `assets/CREDITS.md` (source + license).
- Never use `alert/confirm`. Never `100vh` (use `var(--vh100)` from boot.js).
- UI bans and tokens: docs/DESIGN.md. The fire itself may glow and bloom; UI chrome may not.
- No analytics, no network calls except loading own static assets. Camera frames never leave the device.

## Read next
- docs/PHASES.md (your phase block only), docs/PROGRESS.md (end), docs/INBOX.md
- docs/spec/tracking.md · gesture.md · fire.md · app.md · roadmap.md · notes.md
- docs/DESIGN.md for anything visible
