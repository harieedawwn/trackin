import { describe, it, expect } from 'vitest';
import { chooseMode } from '../src/app/bench';
import { planCandidates } from '../src/camera/plan';
import { createSeries } from '../src/core/series';
import { captureInfo } from '../src/camera/frame-source';

describe('chooseMode', () => {
  it('picks the lower display age when both keep up', () => {
    expect(chooseMode({ ageP50: 60, fps: 29 }, { ageP50: 45, fps: 29 }, 30)).toBe('worker');
    expect(chooseMode({ ageP50: 40, fps: 29 }, { ageP50: 55, fps: 29 }, 30)).toBe('main');
  });
  it('ignores a backend that drops below 90% of camera fps', () => {
    expect(chooseMode({ ageP50: 60, fps: 29 }, { ageP50: 30, fps: 20 }, 30)).toBe('main');
    expect(chooseMode({ ageP50: 80, fps: 12 }, { ageP50: 90, fps: 29 }, 30)).toBe('worker');
  });
  it('falls back to main on ties, missing worker, or when neither keeps up and fps is similar', () => {
    expect(chooseMode({ ageP50: 50, fps: 29 }, { ageP50: 50, fps: 29 }, 30)).toBe('main');
    expect(chooseMode({ ageP50: 50, fps: 29 }, null, 30)).toBe('main');
    expect(chooseMode({ ageP50: 400, fps: 2.4 }, { ageP50: 410, fps: 2.5 }, 30)).toBe('main');
    expect(chooseMode({ ageP50: 400, fps: 2 }, { ageP50: 300, fps: 4 }, 30)).toBe('worker');
  });
});

describe('camera plan', () => {
  it('smooth: 60 fps at the largest height <= 720', () => {
    expect(planCandidates({ height: { max: 1080 }, frameRate: { max: 60 } }, 'smooth').map((c) => c.h)).toEqual([720, 540, 480, 360]);
    expect(planCandidates({ height: { max: 480 }, frameRate: { max: 60 } }, 'smooth').map((c) => c.h)).toEqual([480, 360]);
    expect(planCandidates({ height: { max: 1080 }, frameRate: { max: 30 } }, 'smooth')).toEqual([]);
  });
  it('sharp: 30 fps at 720p', () => {
    expect(planCandidates({ height: { max: 2160 }, frameRate: { max: 60 } }, 'sharp')).toEqual([{ w: 1280, h: 720, fps: 30 }]);
  });
});

describe('series + capture time', () => {
  it('percentiles over a rolling window', () => {
    const s = createSeries(100);
    for (let i = 1; i <= 100; i++) s.push(i);
    expect(s.p50).toBe(51); expect(s.p95).toBe(96);
    for (let i = 0; i < 100; i++) s.push(5);
    expect(s.p95).toBe(5);
  });
  it('captureInfo prefers captureTime, then receiveTime, then the callback time', () => {
    expect(captureInfo(100, { captureTime: 90, receiveTime: 95 })).toEqual({ captureMs: 90, source: 'capture' });
    expect(captureInfo(100, { receiveTime: 95 })).toEqual({ captureMs: 95, source: 'receive' });
    expect(captureInfo(100, {})).toEqual({ captureMs: 100, source: 'callback' });
  });
});
