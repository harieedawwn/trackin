# Gesture spec: pinch fire

Landmarks: 0 wrist, 4 thumb tip, 8 index tip, 5 index MCP, 9 middle MCP, 17 pinky MCP.

## Measures (per hand, from filtered data)
- `handSize` = |world[0] − world[9]| (3D metres). Fallback when world is noisy: mean of |0−5|, |0−17|, |5−17|.
- `gap` = |world[4] − world[8]| (3D). Use 3D, not image 2D: 2D lies when fingers separate in depth.
- `r` = gap / handSize. Typical: touching ≈ 0.05–0.15, relaxed open ≈ 0.6–0.9, fully spread ≈ 1.1–1.5 on a phone but only ≈ 0.7–0.85 on a laptop webcam (P8: that is why `r` alone cannot decide "fully open").
- `angle` = 3D angle between the thumb ray 2→4 and the index ray 5→8 (world, degrees). Relaxed hand ≈ 35–45°, L-shape ≈ 65–90°. This is the reliable full-open cue on every camera.
- `openness` = smoothstep(rTouchOff, rFull, r) in 0..1.
- `dOpen/dt` from the One Euro derivative (used for the release flick).
- Anchor point (screen px): midpoint of tips 4 and 8, plus the segment 4→8 itself (fire is emitted along it).

## Calibration
- Per-hand rolling max of `r` (60 s half-life) gives `rFull` = clamp(0.92 × maxR, 0.6, 1.6). The max is **seeded** with the default (`rFull` 0.85 / 0.92), so `rFull` moves continuously (a warm-up switch made openness jump and fake a flick). Intensity grows with `openness`.

## State machine (`src/gestures/pinch.ts`, pure, unit tested)
```
IDLE ──r < rTouchOn (0.18) for ≥ 2 frames──▶ IGNITING
IGNITING (150–250 ms flame birth) ──▶ BURNING
BURNING: intensity = ease(openness); fire follows the anchor
BURNING ──held 120 ms of: (A) openness ≥ 0.97 and angle ≥ 50°, or (B) angle ≥ 65° and r ≥ 0.45 (L-shape);
          OR openness ≥ 0.85 and dOpen/dt above flick threshold──▶ RELEASED
BURNING ──hand lost (after coasting)──▶ DYING (source off, fire burns out naturally)
RELEASED: emit fireball event {pos, velocity}; source detaches ──▶ COOLDOWN
COOLDOWN ──r < rTouchOn again (fingers must close)──▶ IGNITING
```
- Hysteresis: `rTouchOn 0.18`, `rTouchOff 0.26`. Closing back to touching while BURNING does not extinguish; it shrinks to the minimum "pilot flame".
- Each tracked hand has its own machine and its own fire. Two hands = two fires.
- Events out: `ignite`, `intensity(0..1)`, `release(pos, vel)`, `die`. Effects and audio subscribe; the gesture never calls the effect directly.

## Tests
- Synthetic: slow open, fast flick, jitter around thresholds (no flicker between states), hand far vs near (same r → same state), loss mid-burn, two hands.
- Fixture replay once real recordings exist (tracking.md#recording).
