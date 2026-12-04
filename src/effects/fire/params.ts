// Every tunable number of the fire. Units: S = screen short side, T in kK (1000 K), times in s.
// [default, min, max, step]. Slider labels live in src/app/strings.ts (S.fire.p).
type Def = readonly [number, number, number, number];

export const FIRE_GROUPS = {
  source: {
    radPilot: [0.14, 0.03, 0.6, 0.01], radFull: [0.30, 0.05, 1.2, 0.01],
    fuelPilot: [8.8, 0, 20, 0.1], fuelFull: [14.5, 0, 40, 0.1],
    tempPilot: [1.56, 0.5, 3, 0.01], tempFull: [1.66, 0.5, 3, 0.01],
    liftPilot: [0.36, 0, 2, 0.01], liftFull: [0.92, 0, 3, 0.01],
    handVel: [0.68, 0, 1.5, 0.01], flicker: [0.68, 0, 1, 0.01],
    blue: [0.55, 0, 2, 0.01], openTau: [0.06, 0.01, 0.5, 0.01],
    birth: [0.14, 0.05, 0.6, 0.01], fade: [0.14, 0.03, 0.6, 0.01],
  },
  combustion: {
    burnRate: [8.8, 0.5, 30, 0.1], heat: [1.08, 0, 3, 0.01], ignite: [0.76, 0.3, 2, 0.01],
    sootYield: [0.20, 0, 1.5, 0.01], cool: [2.15, 0, 6, 0.01], radiative: [0.022, 0, 0.2, 0.001],
    fuelDiss: [0.85, 0, 6, 0.01], sootDiss: [1.05, 0, 6, 0.01],
  },
  motion: {
    buoyancy: [1.85, 0, 8, 0.01], sootWeight: [0.22, 0, 3, 0.01], vorticity: [30, 0, 80, 0.5],
    turbulence: [1.32, 0, 4, 0.01], velDiss: [0.78, 0, 4, 0.01], pressureDiss: [0.8, 0, 1, 0.01],
  },
  look: {
    exposure: [0.98, 0.1, 4, 0.01], tempScale: [1.04, 0.6, 1.6, 0.01], sootDark: [1.55, 0, 10, 0.05],
    haze: [1.18, 0, 3, 0.01], light: [0.42, 0, 1, 0.01], lightRadius: [15, 2, 40, 0.5],
    bloom: [0.65, 0, 3, 0.01], bloomThresh: [0.42, 0, 3, 0.01], dither: [1, 0, 2, 0.01],
  },
  embers: {
    emberRate: [26, 0, 200, 1], emberLife: [1.45, 0.2, 4, 0.01], emberSize: [1.8, 0.5, 6, 0.1],
    emberStreak: [0.026, 0, 0.2, 0.001], emberSpawnT: [1.35, 0.5, 3, 0.01],
    emberCool: [0.58, 0, 3, 0.01], emberDrag: [3.2, 0, 15, 0.1],
  },
  release: {
    relSpeed: [0.72, 0.2, 1.5, 0.01], relFuelLife: [0.7, 0.1, 2, 0.01],
    relBoost: [0.58, 0, 2, 0.01], relEmbers: [95, 0, 400, 1],
  },
} as const satisfies Record<string, Record<string, Def>>;

type Groups = typeof FIRE_GROUPS;
export type FireKey = { [G in keyof Groups]: keyof Groups[G] }[keyof Groups] & string;
export type FireParams = Record<FireKey, number>;
export type GroupName = keyof Groups;

export const FIRE_DEFS: Record<FireKey, Def> = Object.assign({}, ...Object.values(FIRE_GROUPS));

export function defaultParams(): FireParams {
  const p = {} as FireParams;
  for (const k of Object.keys(FIRE_DEFS) as FireKey[]) p[k] = FIRE_DEFS[k][0];
  return p;
}

/** Overrides on top of the defaults. 'campfire' is the default look. */
export const FIRE_PRESETS: Record<'candle' | 'campfire' | 'torch', Partial<FireParams>> = {
  candle: {
    radPilot: 0.13, radFull: 0.22, fuelPilot: 5, fuelFull: 7.5, liftPilot: 0.12, liftFull: 0.34,
    flicker: 0.28, vorticity: 12, turbulence: 0.45, buoyancy: 1.5, sootYield: 0.08, emberRate: 6, relEmbers: 30,
  },
  campfire: {},
  torch: {
    radFull: 0.54, fuelFull: 18, tempFull: 1.72, liftFull: 0.92, vorticity: 36, turbulence: 1.5,
    buoyancy: 2.3, sootYield: 0.38, sootDark: 2.8, emberRate: 65, relEmbers: 160, light: 0.52,
  },
};
export type PresetName = keyof typeof FIRE_PRESETS;

export function presetParams(n: PresetName): FireParams {
  return { ...defaultParams(), ...FIRE_PRESETS[n] };
}

/** Fixed physical constants (not tunable in the lab). */
export const FIRE_CONST = {
  ambient: 0.3,          // kK
  lutMinK: 500, lutMaxK: 3200, lutSize: 256,
  emitRefK: 1800,        // T^4 normalisation
  maxDt: 1 / 30, substepAbove: 1 / 40, // substeps only on the high tier (slow devices step down instead)
  maxSources: 4,
  sleepAfter: 4.5,       // s after the last injection; covers burn-out and the longest ember
  hazeMaxPx: 3, hazeRefPx: 1080,
  releaseMinUp: 0.4,     // S/s
};
