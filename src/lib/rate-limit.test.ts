import { afterEach, describe, expect, it, vi } from 'vitest';
import { checkRateLimit } from './rate-limit';

afterEach(() => {
  vi.useRealTimers();
});

describe('checkRateLimit', () => {
  it('allows requests up to the limit then blocks', () => {
    const key = `test-${Math.random()}`;
    const options = { limit: 3, windowMs: 60_000 };

    expect(checkRateLimit(key, options).ok).toBe(true);
    expect(checkRateLimit(key, options).ok).toBe(true);
    const third = checkRateLimit(key, options);
    expect(third.ok).toBe(true);
    expect(third.remaining).toBe(0);

    const fourth = checkRateLimit(key, options);
    expect(fourth.ok).toBe(false);
    expect(fourth.retryAfterSeconds).toBeGreaterThan(0);
  });

  it('keeps separate buckets per key', () => {
    const options = { limit: 1, windowMs: 60_000 };
    const a = `a-${Math.random()}`;
    const b = `b-${Math.random()}`;

    expect(checkRateLimit(a, options).ok).toBe(true);
    expect(checkRateLimit(a, options).ok).toBe(false);
    expect(checkRateLimit(b, options).ok).toBe(true);
  });

  it('frees the bucket after the window elapses', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-09T10:00:00.000Z'));
    const key = `window-${Math.random()}`;
    const options = { limit: 1, windowMs: 10_000 };

    expect(checkRateLimit(key, options).ok).toBe(true);
    expect(checkRateLimit(key, options).ok).toBe(false);

    vi.setSystemTime(new Date('2026-12-09T10:00:11.000Z'));
    expect(checkRateLimit(key, options).ok).toBe(true);
  });
});
