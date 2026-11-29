import { describe, it, expect } from 'vitest';
import { planBlur, nextBlurState } from '../src/camera/exposure';

describe('blur guard planning', () => {
  it('plans 1/250 s (40 units of 100 us), clamped to the camera range', () => {
    expect(planBlur({ exposureMode: ['continuous', 'manual'], exposureTime: { min: 3, max: 2047, step: 1 } })?.exposureTime).toBe(40);
    expect(planBlur({ exposureMode: ['manual'], exposureTime: { min: 100, max: 2000, step: 1 } })?.exposureTime).toBe(100);
  });
  it('is unsupported without manual exposure or exposureTime', () => {
    expect(planBlur({ exposureMode: ['continuous'] })).toBeNull();
    expect(planBlur({ exposureMode: ['manual'] })).toBeNull();
    expect(planBlur({})).toBeNull();
  });
  it('raises iso (or brightness) to compensate when offered', () => {
    const p = planBlur({ exposureMode: ['manual'], exposureTime: { min: 1, max: 500 }, iso: { min: 100, max: 800, step: 50 } });
    expect(p?.extras.iso).toBe(450);
    const q = planBlur({ exposureMode: ['manual'], exposureTime: { min: 1, max: 500 }, brightness: { min: 0, max: 100, step: 1 } });
    expect(q?.extras.brightness).toBe(65);
  });
});

describe('blur guard state', () => {
  it('reverts when too dark, retries only after the hold-off and when auto exposure sees enough light', () => {
    let s = nextBlurState('short', 0.05, 1000, 0);
    expect(s).toBe('reverted');
    s = nextBlurState(s, 0.5, 5000, 1000); // too soon
    expect(s).toBe('reverted');
    s = nextBlurState(s, 0.2, 20000, 1000); // not bright enough
    expect(s).toBe('reverted');
    s = nextBlurState(s, 0.5, 20000, 1000);
    expect(s).toBe('short');
  });
  it('does not change when bright enough or off', () => {
    expect(nextBlurState('short', 0.4, 100, 0)).toBe('short');
    expect(nextBlurState('off', 0.01, 100, 0)).toBe('off');
    expect(nextBlurState('unsupported', 0.01, 100, 0)).toBe('unsupported');
  });
});
