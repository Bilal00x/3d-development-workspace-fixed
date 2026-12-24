import { describe, expect, it } from 'vitest';
// The API helpers are plain JS (run on Vercel); importing them needs the
// Supabase env vars set in vitest.config.ts.
import { validateUpload, isHttpUrl, contentTypeFor, ALLOWED_EXTENSIONS } from '../api/_lib.js';

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, ...Buffer.alloc(60)]);
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...Buffer.alloc(32)]);
const GLB = Buffer.from([0x67, 0x6c, 0x54, 0x46, 2, 0, 0, 0, ...Buffer.alloc(32)]);

describe('upload validation (server)', () => {
  it('accepts a JPEG named .jpeg and .jpg', () => {
    expect(validateUpload({ buffer: JPEG, filename: 'photo.jpeg' }).ok).toBe(true);
    expect(validateUpload({ buffer: JPEG, filename: 'photo.jpg' }).ok).toBe(true);
  });

  it('rejects content that does not match the extension', () => {
    expect(validateUpload({ buffer: PNG, filename: 'photo.jpg' }).ok).toBe(false);
  });

  it('accepts a binary glTF container', () => {
    expect(validateUpload({ buffer: GLB, filename: 'model.glb' }).ok).toBe(true);
  });

  it('no longer accepts SVG (script-capable) uploads', () => {
    expect(ALLOWED_EXTENSIONS).not.toContain('svg');
    expect(validateUpload({ buffer: Buffer.from('<svg></svg>'), filename: 'x.svg' }).ok).toBe(false);
  });

  it('rejects empty files and unknown extensions', () => {
    expect(validateUpload({ buffer: Buffer.alloc(0), filename: 'a.glb', declaredSize: 0 }).ok).toBe(false);
    expect(validateUpload({ buffer: JPEG, filename: 'a.html' }).ok).toBe(false);
  });
});

describe('storage content type', () => {
  it('derives the type from the extension, never from the client', () => {
    expect(contentTypeFor('png')).toBe('image/png');
    expect(contentTypeFor('txt')).toBe('text/plain; charset=utf-8');
    expect(contentTypeFor('html')).toBe('application/octet-stream');
  });
});

describe('URL checks', () => {
  it('only accepts http(s) links for stored asset URLs', () => {
    expect(isHttpUrl('https://cdn.example.com/a.png')).toBe(true);
    expect(isHttpUrl('javascript:alert(1)')).toBe(false);
    expect(isHttpUrl(undefined)).toBe(false);
  });
});
