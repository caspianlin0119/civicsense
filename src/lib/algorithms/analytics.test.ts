import { describe, expect, it } from 'vitest';
import { buildHeatPoints, buildSummary } from './analytics';
import { privacyBlur } from './geo';
import type { Report, PriorityScore, ReportStatus, ReportStatusHistory } from '../types';

const now = new Date('2026-12-09T10:00:00.000Z');
const DAY = 86_400_000;

function makeReport(
  id: string,
  overrides: Partial<Report> & { daysAgo?: number; status?: ReportStatus } = {},
): Report {
  const daysAgo = overrides.daysAgo ?? 1;
  const created = new Date(now.getTime() - daysAgo * DAY).toISOString();
  const blurred = privacyBlur({ lat: 30.2872, lng: 120.1472 }, id, 90);
  return {
    id,
    public_id: `CS-2026-${id}`,
    category: 'road_damage',
    confirmed_category: 'road_damage',
    description: 'test',
    latitude: 30.2872,
    longitude: 120.1472,
    public_latitude: blurred.lat,
    public_longitude: blurred.lng,
    location_accuracy_m: 20,
    location_source: 'geolocation',
    status: overrides.status ?? 'confirmed',
    is_public: true,
    created_at: created,
    updated_at: created,
    created_by: null,
    review_note: null,
    ...overrides,
  };
}

function makePriority(reportId: string, cpi: number): PriorityScore {
  return {
    id: `pri_${reportId}`,
    report_id: reportId,
    severity: 4,
    exposure: 3,
    frequency: 2,
    duration: 2,
    cpi,
    reason: 'test',
    updated_by: 'admin',
    updated_at: now.toISOString(),
  };
}

function makeHistory(reportId: string, status: ReportStatus, at: Date): ReportStatusHistory {
  return {
    id: `hst_${reportId}_${status}`,
    report_id: reportId,
    old_status: 'pending_review',
    new_status: status,
    changed_by: 'admin',
    note: 'test',
    created_at: at.toISOString(),
  };
}

describe('buildSummary', () => {
  const reports = [
    makeReport('a', { status: 'resolved', daysAgo: 10 }),
    makeReport('b', { status: 'confirmed', daysAgo: 5 }),
    makeReport('c', { status: 'pending_review', daysAgo: 1, confirmed_category: null }),
    makeReport('d', { status: 'duplicate', daysAgo: 3 }),
    makeReport('e', { status: 'invalid', daysAgo: 2 }),
    makeReport('f', { status: 'overflowing_bins' as ReportStatus, daysAgo: 4, category: 'overflowing_bins' }),
  ];

  const priorities = [
    makePriority('a', 4.2),
    makePriority('b', 3.1),
    makePriority('c', 2),
    makePriority('d', 4.5),
    makePriority('e', 1.2),
    makePriority('f', 3.8),
  ];

  const history = [
    makeHistory('a', 'resolved', new Date(now.getTime() - 9 * DAY)),
    makeHistory('d', 'duplicate', new Date(now.getTime() - 2 * DAY)),
  ];

  const summary = buildSummary({ reports, priorities, history, now, days: 30 });

  it('counts duplicates and invalid reports out of the reported total', () => {
    expect(summary.totals.reports).toBe(4);
    expect(summary.totals.duplicates).toBe(1);
  });

  it('computes resolution rate against resolvable reports', () => {
    // resolvable = all except invalid and duplicate = 4; resolved = 1
    expect(summary.totals.resolution_rate).toBe(25);
  });

  it('averages CPI over valid reports', () => {
    const expected = (4.2 + 3.1 + 2 + 3.8) / 4;
    expect(summary.totals.avg_cpi).toBeCloseTo(expected, 2);
  });

  it('computes median hours to resolve', () => {
    expect(summary.totals.median_hours_to_resolve).toBeCloseTo(24, 1);
  });

  it('produces one daily bucket per day', () => {
    expect(summary.daily).toHaveLength(30);
    expect(summary.daily.every((day) => day.date.match(/^\d{4}-\d{2}-\d{2}$/))).toBe(true);
  });

  it('buckets priorities into five ranges', () => {
    expect(summary.priority_distribution).toHaveLength(5);
    const total = summary.priority_distribution.reduce((acc, bucket) => acc + bucket.count, 0);
    expect(total).toBe(4);
  });

  it('returns category and status breakdowns for every option', () => {
    expect(summary.by_category).toHaveLength(4);
    expect(summary.by_status).toHaveLength(6);
  });
});

describe('buildHeatPoints', () => {
  it('merges nearby reports into weighted cells', () => {
    const reports = [
      makeReport('a'),
      makeReport('b', { latitude: 30.28725, longitude: 120.14722 }),
      makeReport('c', { latitude: 30.3, longitude: 120.16 }),
      makeReport('d', { status: 'duplicate' }),
    ];
    const points = buildHeatPoints(reports, [makePriority('a', 4), makePriority('b', 2)]);
    expect(points.length).toBe(2);
    const biggest = points.sort((x, y) => y.weight - x.weight)[0];
    expect(biggest.weight).toBe(2);
    expect(biggest.dominant).toBe('road_damage');
  });

  it('excludes duplicates and invalid reports', () => {
    const reports = [
      makeReport('a', { status: 'duplicate' }),
      makeReport('b', { status: 'invalid' }),
    ];
    expect(buildHeatPoints(reports, [])).toHaveLength(0);
  });
});
