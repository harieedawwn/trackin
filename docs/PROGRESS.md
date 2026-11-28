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

Next: P2
