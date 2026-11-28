// Minimal typing for tools/web-ui-kit/boot.js (window.Boot).
interface BootApi {
  guard<T extends (...a: never[]) => unknown>(fn: T, label?: string): T;
  onPause(fn: () => void): void;
  onResume(fn: () => void): void;
  watchCanvas(c: HTMLCanvasElement): void;
  store: { get<T>(k: string, def: T): T; set(k: string, v: unknown): void };
  env: { touch: boolean; inApp: boolean; inAppName: string; ios: boolean; android: boolean; mobile: boolean };
}
interface Window { Boot: BootApi }
