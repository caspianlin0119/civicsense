import { describe, expect, it } from 'vitest';
import {
  haversineMeters,
  isValidLatitude,
  isValidLongitude,
  looksSwapped,
  pointInBBox,
  privacyBlur,
} from './geo';

describe('haversineMeters', () => {
  it('returns 0 for the same point', () => {
    expect(haversineMeters({ lat: 30.28, lng: 120.14 }, { lat: 30.28, lng: 120.14 })).toBe(0);
  });

  it('measures ~111m per 0.001 degree of latitude', () => {
    const distance = haversineMeters({ lat: 30.28, lng: 120.14 }, { lat: 30.281, lng: 120.14 });
    expect(distance).toBeGreaterThan(105);
    expect(distance).toBeLessThan(118);
  });

  it('is symmetric', () => {
    const a = { lat: 30.2872, lng: 120.1472 };
    const b = { lat: 30.2901, lng: 120.1502 };
    expect(haversineMeters(a, b)).toBeCloseTo(haversineMeters(b, a), 6);
  });
});

describe('privacyBlur', () => {
  const point = { lat: 30.2872, lng: 120.1472 };

  it('never returns the exact coordinate', () => {
    const blurred = privacyBlur(point, 'rpt_0001', 90);
    expect(blurred.lat).not.toBe(point.lat);
    expect(blurred.lng).not.toBe(point.lng);
  });

  it('is deterministic for the same seed', () => {
    const first = privacyBlur(point, 'rpt_0001', 90);
    const second = privacyBlur(point, 'rpt_0001', 90);
    expect(first).toEqual(second);
  });

  it('produces a different location for a different seed', () => {
    const first = privacyBlur(point, 'rpt_0001', 90);
    const second = privacyBlur(point, 'rpt_0002', 90);
    expect(first.lat === second.lat && first.lng === second.lng).toBe(false);
  });

  it('keeps the offset within a plausible radius of the grid size', () => {
    const blurred = privacyBlur(point, 'rpt_0007', 90);
    expect(blurred.offsetMeters).toBeGreaterThan(0);
    expect(blurred.offsetMeters).toBeLessThan(260);
  });

  it('round-trips through haversine consistently with the reported offset', () => {
    const blurred = privacyBlur(point, 'rpt_0011', 90);
    const measured = haversineMeters(point, blurred);
    expect(Math.abs(measured - blurred.offsetMeters)).toBeLessThan(2);
  });
});

describe('bbox and coordinate guards', () => {
  const bbox = { minLat: 30.26, maxLat: 30.31, minLng: 120.12, maxLng: 120.18 };

  it('detects points inside and outside the box', () => {
    expect(pointInBBox({ lat: 30.28, lng: 120.15 }, bbox)).toBe(true);
    expect(pointInBBox({ lat: 30.4, lng: 120.15 }, bbox)).toBe(false);
    expect(pointInBBox({ lat: 30.28, lng: 120.3 }, bbox)).toBe(false);
  });

  it('validates latitude and longitude ranges', () => {
    expect(isValidLatitude(30)).toBe(true);
    expect(isValidLatitude(91)).toBe(false);
    expect(isValidLatitude(Number.NaN)).toBe(false);
    expect(isValidLongitude(-180)).toBe(true);
    expect(isValidLongitude(181)).toBe(false);
  });

  it('flags swapped lat/lng pairs', () => {
    expect(looksSwapped(120.1472, 30.2872)).toBe(true);
    expect(looksSwapped(30.2872, 120.1472)).toBe(false);
  });
});
