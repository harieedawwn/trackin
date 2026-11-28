// Camera mode planning from track capabilities (docs/spec/tracking.md#camera).
export type CamPref = 'smooth' | 'sharp';
export interface CamCaps { height?: { max?: number }; frameRate?: { max?: number } }
export interface CamCandidate { w: number; h: number; fps: number }

export const CAM_PLAN = {
  /** Heights tried for 60 fps, largest first. Never above 720. */
  smoothHeights: [720, 540, 480, 360],
  smoothFps: 60,
  sharp: { w: 1280, h: 720, fps: 30 },
  /** A candidate counts as applied when the reported fps is within this of the request. */
  fpsSlack: 5,
};

const widthFor = (h: number) => Math.round((h * 16) / 9);

/** Candidates to try in order with applyConstraints. 'smooth' = 60 fps at the largest height <= 720 that works; 'sharp' = 30 fps at 720p. */
export function planCandidates(caps: CamCaps, pref: CamPref): CamCandidate[] {
  const maxH = caps.height?.max ?? 720;
  if (pref === 'sharp') return [{ ...CAM_PLAN.sharp, h: Math.min(CAM_PLAN.sharp.h, maxH), w: widthFor(Math.min(CAM_PLAN.sharp.h, maxH)) }];
  if ((caps.frameRate?.max ?? 0) < CAM_PLAN.smoothFps - CAM_PLAN.fpsSlack) return [];
  return CAM_PLAN.smoothHeights.filter((h) => h <= maxH).map((h) => ({ w: widthFor(h), h, fps: CAM_PLAN.smoothFps }));
}

export const fpsMatches = (got: number | undefined, want: number) => got != null && got >= want - CAM_PLAN.fpsSlack;
