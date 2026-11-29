# Design

Revised 29/11: minimal UI (see Concept). Older references to the pyrometer readout, demo fire on start, circle reveal and `wdth` animation are obsolete; remove them from code.

Status: direction chosen by the manager. The user still has to approve the fire look (P3 Fire Lab) and the sounds (P5 audition), then lock the results here.

## Concept: minimal instrument (revised 29/11 by user request)
The app will track many things and host many effects, so the UI says nothing about any one effect. Only the wordmark `trackin`, the camera image and the effect. No titles, no slogans, no hints, no readouts, no gesture guides. UI is cheap to render: no live effect behind the start screen, no reveal animations, no animated font axes.

## Bans (UI chrome; the fire render is exempt)
No gradients, neon, glow, bloom or coloured shadows on UI. No frosted glass / `backdrop-filter`. No emoji. No decorative blobs, grids, dots or noise backgrounds. No pill buttons. No "01/02/03" labels. No monospace or wide-tracked caps as decoration. No italic accent word in headlines. No centred hero with a slogan. No column of buttons in the screen centre. No tip boxes or text explaining buttons. Not the SaaS card kit.

## Tokens (`src/styles/tokens.css`, dark only: it is a camera app)
```css
:root{
  --ink:   oklch(0.15 0.008 55);   /* background */
  --ink-2: oklch(0.20 0.010 55);   /* sheet, plates */
  --plate: oklch(0.15 0.008 55 / .62); /* solid plate behind text over video, no blur */
  --line:  oklch(0.95 0.010 80 / .16);
  --paper: oklch(0.95 0.012 80);   /* text */
  --muted: oklch(0.72 0.015 70);
  --ember: oklch(0.70 0.180 48);   /* the only static accent: primary button, focus ring, active switch */
  --live:  var(--ember);           /* set from JS = current fire colour (blackbody LUT) */
  --danger:oklch(0.66 0.170 28);
  --r-1: 3px; --r-2: 6px; --r-sheet: 12px;
  --s-1:4px; --s-2:8px; --s-3:12px; --s-4:16px; --s-5:24px; --s-6:40px; --s-7:64px;
  --ease-in: cubic-bezier(.16,1,.3,1); --ease-move: cubic-bezier(.65,0,.35,1);
  --t-fast:160ms; --t-scene:520ms;
}
```
Contrast: paper on ink ≈ 15:1, ink on ember ≥ 4.5:1 (verify), muted on ink ≥ 4.5:1.

## Type
- One family: **Archivo** (Vietnamese supported), self-hosted via `@fontsource-variable/archivo`. Check that the package ships the `wdth` axis; if not, use weight only.
- Display (start title): wdth 62–75, weight 800, size clamp(64px, 17vw, 220px), line-height 1.15 (diacritics must not clip), tracking −0.02em.
- Readout number: weight 600, `font-variant-numeric: tabular-nums`, size clamp(28px, 7vw, 56px). `wdth` animates 75 → 110 with fire intensity (CSS var set per frame only while burning; transform-free text change is acceptable here because it is one element).
- Text/UI: weight 450–500, 15–16px, buttons line-height ≥ 1.4. Sentence case everywhere.

## Start screen {#start}
- Solid `--ink`. Wordmark `trackin` (Archivo 700, clamp(40px, 9vw, 96px), paper) at the left, vertically centred-ish (optical, slightly above centre). Under it the primary button `Bật camera` (rectangular, --r-2, ember fill, ink text, 48px). Nothing else: no subtitle, no privacy line, no gesture strip, no demo fire.
- Transition to run: 160ms opacity fade. No circle reveal.

## Run screen HUD
- Top-left: brand mark + `trackin` small, 60% opacity. Top-right: settings, sound, camera switch (44px icon buttons on `--plate`, 1px `--line`).
- **Effect switcher** bottom-centre (safe-area aware): a segmented control on `--plate`, one text segment per registered effect (`Lửa`, `Bong bóng`), active segment = ember fill + ink text. Built from the effect registry, persisted. Shown only when ≥ 2 effects exist. Switching fades the old effect out (~200ms) and resets gestures, so effects never trigger each other.
- No readout, no temperature, no gesture strip, no first-run hints.

## Sheet
Bottom sheet on portrait touch, right side panel elsewhere (ui-kit `.sheet`). Solid `--ink-2`, top border `--line`. Rows: label left, control right. Switch and segmented control restyled: square-ish (--r-1), ember when active. Custom slider thumb: a thin vertical bar (2×18px) like an instrument needle.

## Icons {#icons}
Lucide base (ISC), stroke 1.75, 24px grid: `sliders-horizontal`, `switch-camera`, `volume-2`/`volume-x`, `x`. Brand mark (draw it): two strokes forming the thumb–index "V" with a small teardrop flame in the gap. Ship favicon.svg, favicon.ico, apple-touch-icon 180, PWA 192/512 + maskable 512 on `--ink` background.

## Motion
UI feedback 140–200ms, scenes 380–600ms, exits faster than entrances. Pressed = scale .97. No idle UI animation. Reduced motion: crossfades only (the fire itself still runs; it is the content).

## Sound (to audition in P5; record the user's picks here)
- Fire bed: pink/brown noise → lowpass 300→1100 Hz with intensity, gain ∝ intensity, slow random modulation from the sim's energy.
- Crackle: sparse impulses, Poisson rate 2→14/s with intensity, each a 2–8 ms bandpassed noise click (2–6 kHz) with random gain, occasional low "pop".
- Ignite: "phụt": 120 ms noise burst with lowpass sweeping 200→2500 Hz, 300 ms decay, plus a soft low thump.
- Release: bigger whoosh (500 ms), lowpass sweep down, sub rumble 50–70 Hz.
- UI tap: short dry "tách" (white noise 4 ms, highpass 3 kHz) over a low "cộc" (sine 160 Hz dropping 15% over 60 ms, 70 ms decay), pitch ±3%. No arcade blips, bells or ASMR ticks. No music.
- Default on at modest volume after first tap; one mute button; pause when hidden.

## Copy
Short nouns/verbs, standard Vietnamese, no slang, no apologies. All strings in `src/app/strings.ts`.

## Fire defaults (locked in P4)
INBOX had no tuning feedback from the Fire Lab, so the P3 defaults in `src/effects/fire/params.ts` (preset `Lửa trại` values as shipped) are the locked defaults. Change them from user feedback in a later phase.
