import { afterEach, describe, expect, it, vi } from 'vitest';
import { signClassification, verifyClassification } from './token';
import type { ClassificationResult } from './classify';

const result: ClassificationResult = {
  category: 'road_damage',
  confidence: 0.82,
  reason: '路面存在明显坑洞',
  model_name: 'test-model',
  model_version: '1',
  available: true,
};

afterEach(() => {
  vi.useRealTimers();
});

describe('classification token', () => {
  it('round-trips the signed payload', () => {
    const { token } = signClassification(result, '2026/12/abcdefabcdefabcdefabcd.jpg');
    const payload = verifyClassification(token);
    expect(payload).not.toBeNull();
    expect(payload?.category).toBe('road_damage');
    expect(payload?.confidence).toBe(0.82);
    expect(payload?.image_path).toBe('2026/12/abcdefabcdefabcdefabcd.jpg');
    expect(payload?.available).toBe(true);
  });

  it('rejects a tampered body', () => {
    const { token } = signClassification(result, 'a.jpg');
    const [body, signature] = token.split('.');
    const tamperedBody = Buffer.from(
      JSON.stringify({
        ...JSON.parse(Buffer.from(body, 'base64url').toString('utf8')),
        category: 'overflowing_bins',
      }),
    ).toString('base64url');
    expect(verifyClassification(`${tamperedBody}.${signature}`)).toBeNull();
  });

  it('rejects a tampered signature', () => {
    const { token } = signClassification(result, 'a.jpg');
    const [body] = token.split('.');
    expect(verifyClassification(`${body}.deadbeef`)).toBeNull();
  });

  it('rejects malformed or missing tokens', () => {
    expect(verifyClassification(undefined)).toBeNull();
    expect(verifyClassification('')).toBeNull();
    expect(verifyClassification('only-one-part')).toBeNull();
    expect(verifyClassification('a.b.c')).toBeNull();
  });

  it('expires after 15 minutes', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-09T10:00:00.000Z'));
    const { token } = signClassification(result, 'a.jpg');
    expect(verifyClassification(token)).not.toBeNull();

    vi.setSystemTime(new Date('2026-12-09T10:14:00.000Z'));
    expect(verifyClassification(token)).not.toBeNull();

    vi.setSystemTime(new Date('2026-12-09T10:16:00.000Z'));
    expect(verifyClassification(token)).toBeNull();
  });
});
