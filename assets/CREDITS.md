# Credits

| What | Source | License | Used in |
|---|---|---|---|
| web-ui-kit (boot.js, fit.js, ui-kit.css, check_devices.mjs) | user's own skill kit | own | tools/web-ui-kit |
| MediaPipe Tasks Vision + Hand Landmarker model | google-ai-edge/mediapipe | Apache-2.0 | src/tracking |
| WebGL-Fluid-Simulation (shaders adapted: advection, divergence, curl, vorticity, pressure, gradient; format detection) | github.com/PavelDoGreat/WebGL-Fluid-Simulation | MIT | src/effects/fire/fluid, src/gl/caps.ts |
| CIE 1931 colour-matching multi-lobe fit (Wyman, Sloan, Shirley 2013, JCGT 2(2)) | published formula | n/a (algorithm) | src/effects/fire/blackbody.ts |
| Lucide icons | lucide.dev | ISC | src/app/icons (from P5) |
| Archivo font | @fontsource-variable/archivo | OFL-1.1 | src/styles (from P5) |

- Archivo variable font via `@fontsource-variable/archivo` — SIL Open Font License 1.1 (self-hosted, bundled by Vite).
- Lucide icons (sliders-horizontal, switch-camera, volume-2, volume-x, x) — ISC License, https://lucide.dev (inlined in `src/app/icons.ts`).
- trackin brand mark and gesture drawings — original, drawn for this project.
- CIE 1931 colour matching functions: analytic multi-lobe fit from Wyman, Sloan & Shirley, "Simple Analytic Approximations to the CIE XYZ Color Matching Functions", JCGT 2(2), 2013 (published coefficients, re-implemented in `src/effects/bubble/thinfilm.ts`).
