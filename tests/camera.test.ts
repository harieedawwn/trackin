import { describe, expect, it } from 'vitest';
import { classifyError, formatCameraLabel, inferMirror } from '../src/camera/camera';

describe('camera helpers', () => {
  it('formats device labels and strips USB hardware IDs', () => {
    expect(formatCameraLabel('Logitech BRIO (046d:085e)', 0)).toBe('Logitech BRIO');
    expect(formatCameraLabel('  OBS Virtual Camera  ', 1)).toBe('OBS Virtual Camera');
    expect(formatCameraLabel('', 0)).toBe('Camera 1');
    expect(formatCameraLabel('   ', 2)).toBe('Camera 3');
  });

  it('infers horizontal mirroring from mode, label, and facing', () => {
    expect(inferMirror('user', 'Integrated Webcam', 'on')).toBe(true);
    expect(inferMirror('user', 'Integrated Webcam', 'off')).toBe(false);
    expect(inferMirror('environment', 'Back Camera', 'on')).toBe(true);
    expect(inferMirror('user', 'Rear Camera', 'auto')).toBe(false);
    expect(inferMirror('environment', 'Camera sau', 'auto')).toBe(false);
    expect(inferMirror('environment', 'Front FaceTime HD', 'auto')).toBe(true);
    expect(inferMirror('user', 'OBS Virtual Camera', 'auto')).toBe(true);
    expect(inferMirror('environment', 'USB Capture', 'auto')).toBe(false);
  });

  it('classifies MediaDevices DOMExceptions accurately', () => {
    expect(classifyError({ name: 'NotAllowedError' })).toBe('denied');
    expect(classifyError({ name: 'SecurityError' })).toBe('denied');
    expect(classifyError({ name: 'NotFoundError' })).toBe('none');
    expect(classifyError({ name: 'OverconstrainedError' })).toBe('none');
    expect(classifyError({ name: 'NotReadableError' })).toBe('busy');
    expect(classifyError({ name: 'AbortError' })).toBe('busy');
    expect(classifyError(new Error('unknown'))).toBe('unsupported');
  });
});
