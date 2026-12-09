import { describe, expect, it } from 'vitest';
import { findDuplicateCandidates, duplicateTier, type DuplicateInput } from './duplicates';

const base = new Date('2026-12-01T08:00:00.000Z');

function makeReport(overrides: Partial<DuplicateInput> = {}): DuplicateInput {
  return {
    id: 'rpt_target',
    category: 'road_damage',
    status: 'pending_review',
    created_at: base.toISOString(),
    latitude: 30.2872,
    longitude: 120.1472,
    ...overrides,
  };
}

describe('findDuplicateCandidates', () => {
  it('returns a candidate for the same place, category and time', () => {
    const target = makeReport();
    const other = makeReport({
      id: 'rpt_other',
      created_at: new Date(base.getTime() + 2 * 3_600_000).toISOString(),
      latitude: 30.2873,
      longitude: 120.14725,
    });

    const matches = findDuplicateCandidates(target, [other]);
    expect(matches).toHaveLength(1);
    expect(matches[0].candidateReportId).toBe('rpt_other');
    expect(matches[0].score).toBeGreaterThan(0.8);
    expect(duplicateTier(matches[0].score).key).toBe('high');
    expect(matches[0].reasons).toHaveLength(3);
  });

  it('ignores reports beyond the distance threshold', () => {
    const target = makeReport();
    const far = makeReport({ id: 'rpt_far', latitude: 30.3, longitude: 120.1472 });
    expect(findDuplicateCandidates(target, [far])).toHaveLength(0);
  });

  it('ignores reports outside the time window', () => {
    const target = makeReport();
    const old = makeReport({
      id: 'rpt_old',
      created_at: new Date(base.getTime() - 30 * 86_400_000).toISOString(),
    });
    expect(findDuplicateCandidates(target, [old])).toHaveLength(0);
  });

  it('ignores incompatible categories', () => {
    const target = makeReport({ category: 'road_damage' });
    const bins = makeReport({ id: 'rpt_bins', category: 'overflowing_bins' });
    expect(findDuplicateCandidates(target, [bins])).toHaveLength(0);
  });

  it('treats "uncertain" as comparable when configured', () => {
    const target = makeReport({ category: 'uncertain' });
    const bins = makeReport({ id: 'rpt_bins', category: 'overflowing_bins' });
    expect(findDuplicateCandidates(target, [bins])).toHaveLength(1);
    expect(
      findDuplicateCandidates(target, [bins], { includeComparableCategories: false }),
    ).toHaveLength(0);
  });

  it('never matches the report against itself', () => {
    const target = makeReport();
    expect(findDuplicateCandidates(target, [target])).toHaveLength(0);
  });

  it('skips already closed reports', () => {
    const target = makeReport();
    const resolved = makeReport({ id: 'rpt_done', status: 'resolved' });
    expect(findDuplicateCandidates(target, [resolved])).toHaveLength(0);
    expect(findDuplicateCandidates(target, [resolved], { excludeClosedStatuses: false })).toHaveLength(1);
  });

  it('respects a custom radius and window', () => {
    const target = makeReport();
    const other = makeReport({
      id: 'rpt_other',
      latitude: 30.2876,
      longitude: 120.1472,
      created_at: new Date(base.getTime() + 5 * 86_400_000).toISOString(),
    });
    expect(findDuplicateCandidates(target, [other])).toHaveLength(0);
    expect(findDuplicateCandidates(target, [other], { radiusM: 120, windowDays: 14 })).toHaveLength(1);
  });

  it('sorts matches by descending score', () => {
    const target = makeReport();
    const near = makeReport({ id: 'rpt_near', latitude: 30.28725, longitude: 120.14721 });
    const farther = makeReport({
      id: 'rpt_farther',
      latitude: 30.2874,
      longitude: 120.1472,
      created_at: new Date(base.getTime() + 6 * 3_600_000).toISOString(),
    });

    const matches = findDuplicateCandidates(target, [farther, near]);
    expect(matches.map((match) => match.candidateReportId)).toEqual(['rpt_near', 'rpt_farther']);
    expect(matches[0].score).toBeGreaterThan(matches[1].score);
  });

  it('keeps the score inside [0, 1]', () => {
    const target = makeReport();
    const other = makeReport({ id: 'rpt_x', latitude: 30.28721, longitude: 120.14721 });
    const [match] = findDuplicateCandidates(target, [other]);
    expect(match.score).toBeGreaterThan(0);
    expect(match.score).toBeLessThanOrEqual(1);
  });
});

describe('duplicateTier', () => {
  it('maps scores to readable tiers', () => {
    expect(duplicateTier(0.91).key).toBe('high');
    expect(duplicateTier(0.65).key).toBe('medium');
    expect(duplicateTier(0.5).key).toBe('low');
  });
});
