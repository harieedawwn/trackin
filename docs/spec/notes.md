# Research notes (Nov 2026, manager)

- `@mediapipe/tasks-vision` latest stable on npm: **1.2.3** (nightly 1.3.0-rc). The npm package ships the wasm folder (~31 MB unpacked incl. SIMD variants); self-host it. Check the package's TypeScript types for any API change from the 0.10.x examples found online.
- Hand Landmarker = palm detector + landmark model; in VIDEO/LIVE_STREAM mode the palm detector only re-runs when presence confidence drops below `minHandPresenceConfidence`, so tracking is cheaper and steadier than re-detecting every frame. VIDEO mode is synchronous and never drops frames (we drive it from rVFC ourselves).
- The model file is NOT on npm. Host: storage.googleapis.com (blocked from the manager sandbox; likely blocked in Claude Code cloud too unless added under Custom network access). GitHub Actions can fetch it, so CI fetches it at build.
- Fire references to study (all MIT unless noted, check before copying):
  - PavelDoGreat/WebGL-Fluid-Simulation: WebGL1/2 stable fluids, mobile capability detection, bloom. Base for our sim.
  - three.js `webgpu_volume_fire` example: 3D grid fluid fire (too heavy for phones; ideas for combustion/colour).
  - Alfred Fuller "Real-time procedural volumetric fire" (used by @wolffo/three-fire, yomotsu/VolumetricFire): noise-raymarched flame; looks good static but does not react to motion. Not our main approach.
- Why 2D screen-space fluid instead of 3D volume: phones. A 2D sim at 160–256 cells gives real tongues, trailing and a believable fireball at 60 fps on mid-range phones; a 3D volume does not.
- One Euro filter (Casiez et al. 2012) is the standard for jitter-vs-lag in landmark tracking; tune minCutoff for stillness, beta for fast motion.
- Glue trick: draw the camera frame that was inferred, not the newest frame (tracking.md#frame-sync). It costs one inference of display delay but removes the visible slip that makes most hand-effect demos look cheap.
