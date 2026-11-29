# Fire spec

Target: someone watching the screen believes there is real fire in the user's hand. Reference look: a real gas/wood flame filmed at night: hot white-yellow core near the source, orange body, red-dark tips that break into curling tongues, thin smoke above, a few embers, and warm light on the fingers.

The one strong idea: **the fire is a real 2D fluid simulation in screen space**, fed from the gap between the fingers. Motion (flicker, licking tongues, trailing when the hand moves, the fireball curling as it rises) comes from physics, not from looping sprites. No sprite sheets, no video loops, no cartoon particles.

## Pipeline per frame (WebGL2, `src/effects/fire/`)
1. **Inject** (per active hand): splat fuel + temperature + velocity along the thumb→index segment (capsule-shaped Gaussian, width ∝ hand.scalePx). Modulate injection with time-varying curl noise so the base flickers. Add hand velocity (screen px/s, from filtered landmarks) to injected velocity so the flame trails when the hand moves.
2. **Combustion**: fuel burns at rate k → raises temperature, emits soot. Temperature cools each step (Newtonian + radiative term ∝ T⁴-like, tunable). Hot gas → buoyancy force upward ∝ (T − T_ambient).
3. **Fluid step** (adapt WebGL-Fluid-Simulation): advection (MacCormack/BFECC for crisp tongues; semi-Lagrangian fallback on low tier), vorticity confinement (this makes the licking tongues: tune carefully), divergence, pressure Jacobi (20 iters high, 10 low), gradient subtract. Velocity dissipation small; fuel/temperature/soot dissipation tunable.
4. **Render fire**: temperature → emission colour via a **blackbody ramp** (≈ 900 K deep red → 1300 K orange → 1800 K yellow → 2400 K+ warm white; precomputed 256×1 LUT texture from a Planck approximation, not hand-picked colours). Emission ∝ T⁴ normalised, then a filmic tonemap (ACES fitted). Soot drawn as thin dark absorption above the flame.
5. **Heat haze**: refract the camera texture above and around the flame using the temperature field + small animated noise (offset ≤ 3 px at 1080p). Subtle: seen, not noticed.
6. **Embers**: GPU particles (point sprites or instanced quads, 256–2048 by tier) spawned from the hottest cells, advected by the sim velocity texture plus a little noise, cooling along the blackbody ramp, stretched along velocity (motion streak). Few and small. They are spice.
7. **Light on the scene**: the camera image gets warm light from each fire: colour = average fire colour, intensity = fire energy with the sim's own flicker. P8: compact falloff `(1 − smoothstep(d/R))²`, exactly 0 at R ≈ 2.5 hand sizes (`lightRadius` 14 × flame radius), added luminance capped at +35% (`light` 0.35, multiplicative on the video, soft shoulder), so only the flame's surroundings are lit. Bloom adds only the part above `bloomThresh` (0.5), so the faint halo never lifts the picture (lab: mean frame luma 32 → 17, corners 13–20 → 8–18). This is a major realism cue; tune it to be believable, not theatrical.
8. **Bloom only on fire emission** (dual-filter Kawase, 4–5 levels high tier, 2–3 low), composited additively. The UI layer is never bloomed.
9. **Composite order**: video (+haze, +scene light) → soot → fire emission → embers → bloom. Final output gets a tiny dither to avoid banding.

## Sizing and life cycle (driven by gesture events)
- `ignite`: 150–250 ms birth: a small blue-ish premix base flashes then the yellow flame grows (blue = low-temperature *base* tint only, at the injection line, subtle).
- `intensity(o)`: fuel rate, injection temperature, capsule width and buoyancy scale with eased `o`, and with `hand.scalePx` (perspective). At o=0 the flame is a small pilot flame; at o≈0.9 it is a big roaring flame ~2–3 hand-heights tall.
- `release(pos, vel)`: injection detaches into a moving emitter that rises along `vel` (mostly up, 400–900 px/s scaled by screen), with fuel decaying to 0 over ~0.6 s. The sim turns it into a rolling fireball that curls, breaks up, leaves smoke and embers, and is gone in ~1.5 s. A short brightness bump on release, plus extra embers.
- `die` (hand lost): injection stops; the existing fire burns out naturally (~0.4 s).
- Fire must never pop in or out. Every change is ramped.

## Quality tiers (`src/core/quality.ts`)
| Tier | sim grid (short side) | dye/temperature res | pressure iters | advection | embers | bloom levels |
|---|---|---|---|---|---|---|
| high | 256 | 1024 | 20 | MacCormack | 2048 | 5 |
| medium | 160 | 640 | 14 | MacCormack | 768 | 4 |
| low | 112 | 384 | 8 | semi-Lagrangian | 256 | 2 |
- Pick start tier from GPU caps (half-float render targets, linear filtering of half-float; see WebGL-Fluid-Simulation `getSupportedFormat`) and screen size; then adapt: if render frame time p90 > 20 ms for 2 s, step down; if < 11 ms for 8 s, step up (max once per 10 s). iOS: verify `EXT_color_buffer_half_float`/`OES_texture_half_float_linear` paths.
- Handle `webglcontextlost/restored`: rebuild everything, keep app state.

## Fire Lab (`lab.html`, phase P3)
A standalone page with the full fire pipeline over a dark photo-like background (or the live camera if allowed), the source driven by pointer/touch: press = ignite, vertical drag distance = openness, flick up = release. A compact side sheet with grouped sliders for every param in `fire/params.ts`, 3 presets (`Nến`, `Lửa trại`, `Đuốc`), `Sao chép thông số` (copies JSON), tier switch, fps readout. The user tunes here and pastes JSON into INBOX; the chosen preset becomes the default in params.ts.

## Not allowed
Sprite-sheet flames, video flames, CSS/DOM particles, flat orange gradients, rainbow or neon-colour fire, constant-size flames, effects that keep running when no hand is burning (idle sim must sleep after the last ember fades).
