import { describe, expect, it } from 'vitest';
import { createReportSchema, prioritySchema, reportQuerySchema, statusPatchSchema } from './validation';

const validPayload = {
  category: 'road_damage',
  description: '人行道地砖松动',
  latitude: 30.2872,
  longitude: 120.1472,
  location_accuracy_m: 25,
  location_source: 'geolocation',
  image_paths: ['2026/12/abcdefabcdefabcdefabcd.jpg'],
};

describe('createReportSchema', () => {
  it('accepts a valid payload and applies defaults', () => {
    const parsed = createReportSchema.safeParse({
      category: 'road_damage',
      latitude: 30.2872,
      longitude: 120.1472,
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.description).toBe('');
      expect(parsed.data.image_paths).toEqual([]);
      expect(parsed.data.location_source).toBe('manual');
    }
  });

  it('accepts the full payload', () => {
    expect(createReportSchema.safeParse(validPayload).success).toBe(true);
  });

  it('rejects an unknown category', () => {
    const parsed = createReportSchema.safeParse({ ...validPayload, category: 'pothole' });
    expect(parsed.success).toBe(false);
  });

  it('rejects out-of-range coordinates', () => {
    expect(
      createReportSchema.safeParse({ ...validPayload, latitude: 130 }).success,
    ).toBe(false);
    expect(
      createReportSchema.safeParse({ ...validPayload, longitude: -200 }).success,
    ).toBe(false);
  });

  it('rejects swapped coordinates', () => {
    const parsed = createReportSchema.safeParse({
      ...validPayload,
      latitude: 120.1472,
      longitude: 30.2872,
    });
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      expect(parsed.error.issues[0].message).toContain('颠倒');
    }
  });

  it('rejects too many photos and over-long descriptions', () => {
    expect(
      createReportSchema.safeParse({
        ...validPayload,
        image_paths: ['a.jpg', 'b.jpg', 'c.jpg', 'd.jpg'],
      }).success,
    ).toBe(false);
    expect(
      createReportSchema.safeParse({ ...validPayload, description: 'x'.repeat(601) }).success,
    ).toBe(false);
  });
});

describe('statusPatchSchema', () => {
  it('requires a meaningful note', () => {
    expect(statusPatchSchema.safeParse({ status: 'confirmed', note: 'ok' }).success).toBe(false);
    expect(statusPatchSchema.safeParse({ status: 'confirmed', note: '现场已核实' }).success).toBe(true);
  });

  it('rejects unknown statuses', () => {
    expect(statusPatchSchema.safeParse({ status: 'done', note: '现场已核实' }).success).toBe(false);
  });
});

describe('prioritySchema', () => {
  it('enforces the 1–5 range for every factor', () => {
    const ok = { severity: 3, exposure: 2, frequency: 1, duration: 4, reason: '按证据打分' };
    expect(prioritySchema.safeParse(ok).success).toBe(true);
    expect(prioritySchema.safeParse({ ...ok, severity: 0 }).success).toBe(false);
    expect(prioritySchema.safeParse({ ...ok, duration: 6 }).success).toBe(false);
  });

  it('requires a scoring reason', () => {
    expect(
      prioritySchema.safeParse({ severity: 3, exposure: 2, frequency: 1, duration: 4, reason: 'x' })
        .success,
    ).toBe(false);
  });
});

describe('reportQuerySchema', () => {
  it('parses bbox and numeric query params', () => {
    const parsed = reportQuerySchema.safeParse({
      bbox: '120.1,30.2,120.2,30.3',
      days: '7',
      minCpi: '3.5',
      limit: '50',
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.days).toBe(7);
      expect(parsed.data.minCpi).toBe(3.5);
      expect(parsed.data.limit).toBe(50);
    }
  });

  it('rejects a malformed bbox', () => {
    expect(reportQuerySchema.safeParse({ bbox: '120.1,30.2,120.2' }).success).toBe(false);
    expect(reportQuerySchema.safeParse({ bbox: 'a,b,c,d' }).success).toBe(false);
  });

  it('rejects out-of-range limits', () => {
    expect(reportQuerySchema.safeParse({ limit: '501' }).success).toBe(false);
    expect(reportQuerySchema.safeParse({ days: '999' }).success).toBe(false);
  });
});
