import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CPI_WEIGHTS,
  computeCpi,
  cpiBucket,
  resolveWeights,
  suggestCpiInputs,
} from './cpi';

describe('resolveWeights', () => {
  it('returns the default weights unchanged', () => {
    const { weights, warnings } = resolveWeights();
    expect(weights).toEqual(DEFAULT_CPI_WEIGHTS);
    expect(warnings).toHaveLength(0);
  });

  it('normalises weights that do not sum to 1', () => {
    const { weights, warnings } = resolveWeights({ severity: 4, exposure: 2, frequency: 2, duration: 2 });
    const sum = weights.severity + weights.exposure + weights.frequency + weights.duration;
    expect(sum).toBeCloseTo(1, 6);
    expect(warnings[0]).toContain('归一化');
  });

  it('rejects negative weights and falls back to defaults for them', () => {
    const { weights, warnings } = resolveWeights({ severity: -1 });
    expect(weights.severity).toBeGreaterThan(0);
    expect(warnings.some((warning) => warning.includes('非法'))).toBe(true);
  });
});

describe('computeCpi', () => {
  it('applies the documented formula', () => {
    const result = computeCpi({ severity: 5, exposure: 4, frequency: 3, duration: 2 });
    // 0.4*5 + 0.25*4 + 0.2*3 + 0.15*2 = 2 + 1 + 0.6 + 0.3 = 3.9
    expect(result.cpi).toBeCloseTo(3.9, 2);
  });

  it('produces parts that sum back to the total', () => {
    const result = computeCpi({ severity: 4, exposure: 3, frequency: 2, duration: 5 });
    const sum = result.parts.reduce((acc, part) => acc + part.weighted, 0);
    expect(sum).toBeCloseTo(result.cpi, 2);
  });

  it('clamps out-of-range inputs and reports warnings', () => {
    const result = computeCpi({ severity: 12, exposure: -5, frequency: 3, duration: 3 });
    expect(result.parts.find((part) => part.key === 'severity')?.value).toBe(5);
    expect(result.parts.find((part) => part.key === 'exposure')?.value).toBe(1);
    expect(result.warnings.length).toBeGreaterThanOrEqual(2);
  });

  it('keeps the score inside [1, 5]', () => {
    expect(computeCpi({ severity: 1, exposure: 1, frequency: 1, duration: 1 }).cpi).toBe(1);
    expect(computeCpi({ severity: 5, exposure: 5, frequency: 5, duration: 5 }).cpi).toBe(5);
  });

  it('treats missing values as the minimum and flags it', () => {
    const result = computeCpi({ severity: 4 });
    expect(result.parts.find((part) => part.key === 'exposure')?.value).toBe(1);
    expect(result.warnings.some((warning) => warning.includes('缺失'))).toBe(true);
  });

  it('honours custom weights', () => {
    const result = computeCpi(
      { severity: 5, exposure: 1, frequency: 1, duration: 1 },
      { severity: 1, exposure: 0, frequency: 0, duration: 0 },
    );
    expect(result.cpi).toBe(5);
  });
});

describe('cpiBucket', () => {
  it('buckets scores into readable levels', () => {
    expect(cpiBucket(1.5).key).toBe('low');
    expect(cpiBucket(2.5).key).toBe('moderate');
    expect(cpiBucket(3).key).toBe('elevated');
    expect(cpiBucket(4).key).toBe('high');
    expect(cpiBucket(4.8).key).toBe('critical');
  });
});

describe('suggestCpiInputs', () => {
  it('raises frequency when nearby reports exist', () => {
    const quiet = suggestCpiInputs({
      category: 'road_damage',
      description: '路面有破损',
      daysOpen: 1,
      nearbySameCategoryCount: 0,
      nearbyTotalCount: 0,
      hasImage: true,
    });
    const busy = suggestCpiInputs({
      category: 'road_damage',
      description: '路面有破损',
      daysOpen: 1,
      nearbySameCategoryCount: 3,
      nearbyTotalCount: 5,
      hasImage: true,
    });
    expect(busy.input.frequency).toBeGreaterThan(quiet.input.frequency);
    expect(busy.input.exposure).toBeGreaterThan(quiet.input.exposure);
  });

  it('raises duration for older reports', () => {
    const fresh = suggestCpiInputs({
      category: 'overflowing_bins',
      description: '桶满溢',
      daysOpen: 0,
      nearbySameCategoryCount: 0,
      nearbyTotalCount: 0,
      hasImage: true,
    });
    const old = suggestCpiInputs({
      category: 'overflowing_bins',
      description: '桶满溢',
      daysOpen: 40,
      nearbySameCategoryCount: 0,
      nearbyTotalCount: 0,
      hasImage: true,
    });
    expect(fresh.input.duration).toBe(1);
    expect(old.input.duration).toBe(5);
  });

  it('always returns factors inside 1–5 and an explanation list', () => {
    const suggestion = suggestCpiInputs({
      category: 'road_damage',
      description: '严重塌陷，深度明显，整块铺装缺失',
      daysOpen: 100,
      nearbySameCategoryCount: 20,
      nearbyTotalCount: 30,
      hasImage: false,
    });
    for (const value of Object.values(suggestion.input)) {
      expect(value).toBeGreaterThanOrEqual(1);
      expect(value).toBeLessThanOrEqual(5);
    }
    expect(suggestion.rationale.length).toBeGreaterThan(0);
  });
});
