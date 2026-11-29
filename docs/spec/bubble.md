# Bubble effect spec (soap film + soap bubbles)

Target: looks like a real soap film on a bubble wand and real soap bubbles filmed by a webcam. Almost invisible in the middle, colour lives in the swirling thin-film bands and the rim, with a soft window highlight. References: user's photos (rainbow swirls on a clear sphere, reflections of the room). No cartoon bubbles, no white outlines, no flat rainbow gradients, no sprite textures.

## Gesture: ring (`src/gestures/ring.ts`, pure, unit tested)
The hand forms a loop with thumb and index (OK sign, user's photos 2 and 3). Only active when the selected effect is `Bong bóng`; the fire pinch is not running then (effect switcher, DESIGN.md#run-screen-hud).
- **Closed**: thumb tip 4 touches index tip 8: r = |4−8| / handSize < 0.22 (hysteresis off at 0.32). Same 3D measures as pinch (gesture.md#measures).
- **Hole open**: 2D polygon through screen landmarks 2,3,4,8,7,6,5 has area / scalePx² ≥ 0.06 (off < 0.04) and does not self-intersect. A tight fist-pinch has no hole → no film.
- Both true for 2 frames → `film:form`. Either false for 3 frames → `film:pop` (film bursts).
- **Blow**: while the film is READY, ring-centre speed v (hand sizes/s, from the One Euro derivative) above `vBlow` (≈ 2.5, tune) starts a stroke. Bubbles out during the stroke: count = clamp(1 + floor((vPeak − vBlow) / vStep), 1, 6) (`vStep` ≈ 1.5), so a gentle wave makes 1–2 and a strong swing makes 5–6. Then the film is "used up" and re-forms after 350 ms (like re-dipping). Stroke cooldown 250 ms.
- Events: `film:form`, `film:pop`, `blow {count, pos, vel, ringRadius}`. Two hands → two independent rings.
- Thresholds in `gestures/params.ts`; tests: synthetic ring open/close, fist (no hole), slow move (no blow), fast swing count scaling, jitter near thresholds (no flicker).

## Film on the ring
- Shape: the ring polygon smoothed with a closed Catmull-Rom spline to 32 points, triangle fan from the centroid. Re-built every frame from the filtered landmarks (glued to the fingers).
- Forms in 200–250 ms: the film grows from the rim inward (radial mask), thickness starts thick (washed colours) and thins.
- Billow: the film bulges against the hand motion (normal tilt ∝ velocity, max ~25°) just before a blow; a spring brings it back.
- `film:pop`: the film tears from one point on the rim (fast radial wipe, 60 ms) plus a few droplets.

## Bubbles (`src/effects/bubble/`)
CPU particles, ≤ 64 high / 32 medium / 16 low tier.
- Spawn at the ring centre, offset along the motion; radius = ringRadius × rand(0.55, 1.1) (first bubble of a stroke is the largest); initial velocity = 0.6 × hand velocity + small random spread.
- Motion: air drag (velocity half-life ≈ 0.6 s), very slight sinking (gravity 15–30 px/s² scaled to screen), gentle curl-noise turbulence, never overlapping too much (soft separation).
- Shape: born stretched along velocity, settles to round with a damped wobble (2–3 oscillations, 2nd-order spring on the ellipse axes).
- Life: 4–9 s random. Before popping the top thins to "black film" (colour fades out at the top). Pop: disappears within 1–2 frames, replaced by a quick ring of 6–12 tiny droplets that fly out and fade (120 ms).
- Index tip (8) of any tracked hand entering a bubble pops it (cheap, fun).

## Rendering (WebGL2, one pass per bubble batch, instanced quads)
Each bubble quad is shaded as a sphere: from the disk coordinate get normal N and view angle θ.
1. **Thin-film interference LUT** (built once in JS, `bubble/thinfilm.ts`): 2D texture, x = film thickness 0–1200 nm, y = cos θ (0–1), value = RGB reflectance. Physically: soap film n = 1.33 in air, two-beam interference with Fresnel amplitudes, phase δ = 4π n d cosθt / λ + π, integrated over the visible spectrum (≥ 16 wavelength samples, CIE 1931 colour matching → linear sRGB). Unit test: at d → 0 reflectance → 0 (black film); at ~300–500 nm strong magenta/green/gold bands; large d → washed-out pastel.
2. **Thickness field** d(N, t): base 250–900 nm; drainage so the top is thinner and the bottom thicker; swirling bands from 3D noise on the sphere normal, domain-warped and rotated slowly (Marangoni swirls); per-bubble random seed. The ring film uses the same field in 2D.
3. **Fresnel and transparency**: final colour = reflectance(d, cosθ) × environment + small rim tint; alpha comes from reflectance, so the centre is nearly invisible and the rim is visible. No outline.
4. **Environment reflection**: reflect the camera image: sample the video texture at a mirrored, shrunk, mip-blurred position from the reflected direction (fake env map), plus 1–2 soft rectangular "window" highlights from a fixed upper-left light (the classic bubble highlight), a weaker one opposite.
5. **Refraction**: background behind the bubble shifts by ≤ 1.5 px towards the rim (very subtle).
6. Composite premultiplied over the video. No bloom on bubbles. Correct sorting is not needed (additive-ish, low alpha).

## Lab and tuning
`lab.html` gets an effect switch. Bubble lab: hold the pointer = ring film at the pointer; drag fast = blow (speed → count); sliders for thickness range, swirl speed, drainage, reflectance gain, highlight, life, sink, drag, wobble; `Sao chép thông số`.

## Sound (Web Audio, quiet)
- Pop: 3–5 ms highpassed noise click (2–4 kHz) + 15 ms sine ~700 Hz ±10%, very low gain; at most 1 per 40 ms.
- Blow: soft breath noise, lowpass rising with stroke speed, 150–300 ms.
- No continuous sound for the film.

## Not allowed
Sprite bubbles, white outlines, opaque bubbles, flat rainbow gradients, bloom/glow on bubbles, bubbles spawning without a blow, the fire pinch triggering while `Bong bóng` is selected.
