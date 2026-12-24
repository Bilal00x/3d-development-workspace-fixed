import { describe, expect, it } from 'vitest';
import { extensionOf, isHeic, isImageMime, DEFAULT_UPLOAD_SETTINGS } from '../src/lib/uploader';

describe('upload validation helpers', () => {
  it('extracts safe extensions', () => {
    expect(extensionOf('Helmet.glb')).toBe('glb');
    expect(extensionOf('rig.bones.001.FBX')).toBe('fbx');
    expect(extensionOf('no-extension')).toBe('');
    expect(extensionOf('evil.<script>.glb')).toBe('glb');
  });

  it('detects HEIC payloads', () => {
    const heic = new File([new Uint8Array([0, 0, 0, 0])], 'photo.heic', { type: 'image/heic' });
    const jpg = new File([new Uint8Array([0xff, 0xd8, 0xff])], 'photo.jpg', { type: 'image/jpeg' });
    expect(isHeic(heic)).toBe(true);
    expect(isHeic(jpg)).toBe(false);
  });

  it('identifies image mime types', () => {
    expect(isImageMime('image/png')).toBe(true);
    expect(isImageMime('application/octet-stream')).toBe(false);
  });

  it('ships sane defaults for the browser-side pipeline', () => {
    expect(DEFAULT_UPLOAD_SETTINGS.resizeImages).toBe(true);
    expect(DEFAULT_UPLOAD_SETTINGS.maxDimension).toBeGreaterThan(512);
    expect(DEFAULT_UPLOAD_SETTINGS.quality).toBeGreaterThan(0.4);
    expect(DEFAULT_UPLOAD_SETTINGS.chunkThreshold).toBeGreaterThan(1024 * 1024);
  });
});
