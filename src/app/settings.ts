// Persisted user settings (Boot.store never throws).
import type { SmoothPreset } from '../tracking/params';
import { SMOOTH_PRESETS } from '../tracking/params';
import type { MirrorMode } from '../camera/camera';

export type QualityPick = 'auto' | 'high' | 'medium' | 'low';
export type SmoothName = keyof typeof SMOOTH_PRESETS;
export interface Settings {
  sound: boolean;
  camera: 'user' | 'environment';
  cameraId: string;
  mirror: MirrorMode;
  quality: QualityPick;
  skeleton: boolean;
  smooth: SmoothName;
  effect: string;
  camPref: 'smooth' | 'sharp';
  blur: 'auto' | 'off';
  reacquire: 'off' | 'on';
}

const KEY = 'trackin.settings';
const DEF: Settings = {
  sound: true,
  camera: 'user',
  cameraId: '',
  mirror: 'auto',
  quality: 'auto',
  skeleton: false,
  smooth: 'balanced',
  effect: 'fire',
  camPref: 'smooth',
  blur: 'auto',
  reacquire: 'off',
};
const listeners = new Set<(s: Settings, k: keyof Settings) => void>();
const saved = window.Boot?.store.get<Partial<Settings>>(KEY, {}) ?? {};
let cur: Settings = { ...DEF, ...saved, effect: 'fire' };
if (!(cur.smooth in SMOOTH_PRESETS)) cur.smooth = DEF.smooth;

export const settings = {
  get: () => cur,
  set<K extends keyof Settings>(k: K, v: Settings[K]) {
    cur = { ...cur, [k]: v };
    window.Boot?.store.set(KEY, cur);
    listeners.forEach((f) => f(cur, k));
  },
  on(f: (s: Settings, k: keyof Settings) => void) { listeners.add(f); },
  smoothPreset(): SmoothPreset { return SMOOTH_PRESETS[cur.smooth]; },
};
