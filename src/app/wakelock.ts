// Keeps the screen awake while the run screen is visible. Released on hide, re-requested on resume.
type Sentinel = { release(): Promise<void> };
let lock: Sentinel | null = null;

export async function holdAwake() {
  try {
    const wl = (navigator as unknown as { wakeLock?: { request(t: 'screen'): Promise<Sentinel> } }).wakeLock;
    if (wl && !lock) lock = await wl.request('screen');
  } catch { lock = null; }
}
export function releaseAwake() { void lock?.release().catch(() => {}); lock = null; }
