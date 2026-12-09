import { describe, expect, it } from 'vitest';
import { resolveUploadPath, sniffImageMime } from './storage';

function jpegBuffer(): Buffer {
  const buffer = Buffer.alloc(32, 0);
  buffer[0] = 0xff;
  buffer[1] = 0xd8;
  buffer[2] = 0xff;
  return buffer;
}

function pngBuffer(): Buffer {
  return Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
}

function webpBuffer(): Buffer {
  const buffer = Buffer.alloc(20, 0);
  buffer.write('RIFF', 0, 'ascii');
  buffer.write('WEBP', 8, 'ascii');
  return buffer;
}

describe('sniffImageMime', () => {
  it('detects jpeg by magic bytes', () => {
    expect(sniffImageMime(jpegBuffer())).toBe('image/jpeg');
  });

  it('detects png by magic bytes', () => {
    expect(sniffImageMime(pngBuffer())).toBe('image/png');
  });

  it('detects webp by RIFF/WEBP marker', () => {
    expect(sniffImageMime(webpBuffer())).toBe('image/webp');
  });

  it('rejects unknown or truncated content', () => {
    expect(sniffImageMime(Buffer.from('GIF89a............'))).toBeNull();
    expect(sniffImageMime(Buffer.from('<?php echo 1; ?>'))).toBeNull();
    expect(sniffImageMime(Buffer.alloc(4, 0))).toBeNull();
  });
});

describe('resolveUploadPath', () => {
  it('accepts the generated storage layout', () => {
    const resolved = resolveUploadPath('2026/12/abcdef0123456789abcdef01.jpg');
    expect(resolved).not.toBeNull();
    expect(resolved?.endsWith('abcdef0123456789abcdef01.jpg')).toBe(true);
  });

  it('accepts the uploads/ prefix produced by the API', () => {
    expect(resolveUploadPath('uploads/2026/12/abcdef0123456789abcdef01.png')).not.toBeNull();
  });

  it('blocks path traversal', () => {
    expect(resolveUploadPath('../../etc/passwd')).toBeNull();
    expect(resolveUploadPath('2026/12/../../../secret.jpg')).toBeNull();
    expect(resolveUploadPath('2026/12/abcdef0123456789abcdef01.jpg/../../../x')).toBeNull();
  });

  it('blocks absolute paths and unexpected extensions', () => {
    expect(resolveUploadPath('/etc/passwd')).toBeNull();
    expect(resolveUploadPath('C:/Windows/win.ini')).toBeNull();
    expect(resolveUploadPath('2026/12/abcdef0123456789abcdef01.php')).toBeNull();
  });

  it('blocks names that do not match the random hex pattern', () => {
    expect(resolveUploadPath('2026/12/not-a-random-name.jpg')).toBeNull();
    expect(resolveUploadPath('seed/road-pothole-big.jpg')).toBeNull();
  });
});

