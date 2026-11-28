# Roadmap (not scheduled yet; architecture must allow it)

## Trackers (registry in `src/tracking/registry.ts`)
- `hand` (now): HandLandmarker, 21 points × up to 2 hands.
- `pose` (next): PoseLandmarker (lite/full/heavy by tier), 33 body points incl. shoulders, elbows, wrists → arm effects. Same frame-sync loop, same One Euro filters, same identity/coasting logic generalised to "subjects".
- `holistic` (later): HolisticLandmarker for body + both hands + face in one pass. Prefer it over running hand+pose separately (cost). Hand landmarks from holistic must still pass through the same filter path so effects don't care which tracker produced them.
- Segmentation (optional): person mask (ImageSegmenter / pose segmentation) so effects can go *behind* the body or be occluded by fingers.

Design consequence now: effects consume a `TrackerFrame` with typed subjects (`hands[]`, later `bodies[]`), never MediaPipe results directly. The camera, frame sync, filters and quality tiers are shared.

## Effects (registry in `src/effects/registry.ts`)
Each effect: `{ id, needs: ['hand'] | ['pose'] …, init(gl, tier), onGesture(evt), step(dt, frame), render(target), dispose() }`. Fire reuses the fluid sim; future effects (smoke, water, lightning, ice, energy beams between hands, arm flames) can share `fluid/` and `embers/`.
An effect picker in the UI appears only when there are ≥ 2 effects.

## Gestures (registry in `src/gestures/registry.ts`)
Now: `pinch`. Later: open palm, fist, point, two-hand distance, swipe, arm raise. Each is a pure state machine with unit tests and fixture replays.
