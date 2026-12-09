/**
 * Civic Priority Index（CPI）—— 可解释的优先级评分
 *
 *   CPI = 0.40 × Severity + 0.25 × Exposure + 0.20 × Frequency + 0.15 × Duration
 *
 * 四项均为 1–5 分。权重只是初始研究假设，必须可配置、可复算、可解释；
 * 结果仅用于排序，不代表官方危险等级、维修承诺或专业工程评估。
 */

import { clamp } from './geo';

export interface CpiWeights {
  severity: number;
  exposure: number;
  frequency: number;
  duration: number;
}

export const DEFAULT_CPI_WEIGHTS: CpiWeights = {
  severity: 0.4,
  exposure: 0.25,
  frequency: 0.2,
  duration: 0.15,
};

export type CpiFactorKey = keyof CpiWeights;

export const CPI_FACTORS: Array<{
  key: CpiFactorKey;
  label: string;
  en: string;
  hint: string;
  scale: [string, string];
}> = [
  {
    key: 'severity',
    label: '严重程度',
    en: 'Severity',
    hint: '可见问题的严重程度（1 轻微 → 5 明显影响通行或公共使用）',
    scale: ['轻微', '明显影响'],
  },
  {
    key: 'exposure',
    label: '影响范围',
    en: 'Exposure',
    hint: '潜在受影响的使用者范围（1 很小 → 5 影响较多使用者）',
    scale: ['影响很小', '影响较多'],
  },
  {
    key: 'frequency',
    label: '重复频次',
    en: 'Frequency',
    hint: '重复报告或反复出现情况（1 单次 → 5 多次独立报告）',
    scale: ['单次报告', '多次报告'],
  },
  {
    key: 'duration',
    label: '持续时间',
    en: 'Duration',
    hint: '问题已持续的时长（1 刚发现 → 5 持续较长时间）',
    scale: ['刚发现', '持续较久'],
  },
];

export interface CpiInput {
  severity: number;
  exposure: number;
  frequency: number;
  duration: number;
}

export interface CpiPart {
  key: CpiFactorKey;
  label: string;
  value: number;
  weight: number;
  weighted: number;
  /** 该维度对总分的占比（0–1），用于堆叠条 */
  share: number;
}

export interface CpiResult {
  cpi: number;
  parts: CpiPart[];
  weights: CpiWeights;
  warnings: string[];
  explanation: string[];
}

/** 权重归一化：若用户配置的和不为 1，按比例归一并在 warnings 中说明 */
export function resolveWeights(partial?: Partial<CpiWeights>): {
  weights: CpiWeights;
  warnings: string[];
} {
  const merged: CpiWeights = { ...DEFAULT_CPI_WEIGHTS, ...(partial ?? {}) };
  const keys = Object.keys(merged) as CpiFactorKey[];
  const warnings: string[] = [];

  for (const key of keys) {
    if (!Number.isFinite(merged[key]) || merged[key] < 0) {
      warnings.push(`权重 ${key} 非法（${String(merged[key])}），已回退为默认值`);
      merged[key] = DEFAULT_CPI_WEIGHTS[key];
    }
  }

  const sum = keys.reduce((acc, key) => acc + merged[key], 0);
  if (sum <= 0) {
    warnings.push('权重之和为 0，已回退为默认权重');
    return { weights: { ...DEFAULT_CPI_WEIGHTS }, warnings };
  }
  if (Math.abs(sum - 1) > 1e-6) {
    warnings.push(`权重之和为 ${sum.toFixed(3)}，已按比例归一化`);
    for (const key of keys) merged[key] = merged[key] / sum;
  }

  return { weights: merged, warnings };
}

export function round(value: number, digits = 2): number {
  const f = 10 ** digits;
  return Math.round(value * f) / f;
}

/** 计算 CPI；输入会被裁剪到 1–5，非法值记为 1 并产生警告 */
export function computeCpi(
  input: Partial<CpiInput>,
  weightsInput?: Partial<CpiWeights>,
): CpiResult {
  const { weights, warnings } = resolveWeights(weightsInput);
  const keys = Object.keys(weights) as CpiFactorKey[];

  const values = {} as CpiInput;
  for (const key of keys) {
    const raw = input[key];
    if (raw === undefined || raw === null || Number.isNaN(Number(raw))) {
      values[key] = 1;
      warnings.push(`${key} 缺失，按最低分 1 计算`);
      continue;
    }
    const numeric = Number(raw);
    const clamped = clamp(numeric, 1, 5);
    if (clamped !== numeric) {
      warnings.push(`${key}=${numeric} 超出 1–5，已裁剪为 ${clamped}`);
    }
    values[key] = round(clamped, 2);
  }

  let cpi = 0;
  for (const key of keys) cpi += weights[key] * values[key];
  cpi = round(clamp(cpi, 1, 5), 2);

  const parts: CpiPart[] = CPI_FACTORS.map((factor) => {
    const weighted = round(weights[factor.key] * values[factor.key], 3);
    return {
      key: factor.key,
      label: factor.label,
      value: values[factor.key],
      weight: round(weights[factor.key], 3),
      weighted,
      share: cpi > 0 ? round(weighted / cpi, 3) : 0,
    };
  });

  const explanation = [
    `CPI = ${parts
      .map((p) => `${p.weight.toFixed(2)}×${p.value}`)
      .join(' + ')} = ${cpi}`,
    ...parts.map(
      (p) =>
        `${p.label} ${p.value}/5 × 权重 ${(p.weight * 100).toFixed(0)}% → 贡献 ${p.weighted.toFixed(2)} 分`,
    ),
  ];

  return { cpi, parts, weights, warnings, explanation };
}

export type CpiBucket = 'low' | 'moderate' | 'elevated' | 'high' | 'critical';

/** 把连续分数分成便于阅读的档位 */
export function cpiBucket(cpi: number): { key: CpiBucket; label: string; color: string } {
  if (cpi < 2) return { key: 'low', label: '较低', color: '#5B6780' };
  if (cpi < 2.8) return { key: 'moderate', label: '一般', color: '#0F7A5F' };
  if (cpi < 3.6) return { key: 'elevated', label: '偏高', color: '#B4661A' };
  if (cpi < 4.3) return { key: 'high', label: '较高', color: '#E2701F' };
  return { key: 'critical', label: '高', color: '#9F1239' };
}

/* ------------------------------------------------------------------ */
/* 因子建议：让管理员从证据出发，而不是凭感觉拖滑块                       */
/* ------------------------------------------------------------------ */

export interface CpiSuggestionContext {
  category: string;
  description: string;
  daysOpen: number;
  nearbySameCategoryCount: number;
  nearbyTotalCount: number;
  hasImage: boolean;
}

export interface CpiSuggestion {
  input: CpiInput;
  rationale: string[];
}

const SEVERITY_KEYWORDS: Array<{ words: string[]; delta: number; label: string }> = [
  { words: ['塌陷', '大坑', '深度', '整块', '严重', '连续'], delta: 1, label: '描述中出现影响通行的强证据' },
  { words: ['松动', '裂缝', '轻微', '少量', '边缘'], delta: -0.5, label: '描述显示问题范围有限' },
];

/**
 * 从报告证据推导一组建议分值。这是**建议**，管理员可全部覆盖，
 * 覆盖原因会写入 priority_scores.reason。
 */
export function suggestCpiInputs(ctx: CpiSuggestionContext): CpiSuggestion {
  const rationale: string[] = [];
  const baseSeverity = ctx.category === 'road_damage' ? 3 : ctx.category === 'overflowing_bins' ? 2.5 : 2;

  let severity = baseSeverity;
  for (const rule of SEVERITY_KEYWORDS) {
    if (rule.words.some((word) => ctx.description.includes(word))) {
      severity += rule.delta;
      rationale.push(rule.label);
    }
  }
  if (ctx.hasImage) severity += 0.5;
  else rationale.push('缺少照片证据，严重程度按较低估计');
  severity = clamp(round(severity, 1), 1, 5);

  // 影响范围：附近报告越多，越可能影响较多使用者
  const exposure = clamp(1 + Math.min(4, Math.floor(ctx.nearbyTotalCount / 2)), 1, 5);
  rationale.push(`附近 ${ctx.nearbyTotalCount} 条其它报告，影响范围估计 ${exposure}/5`);

  // 重复频次：14 天内同类报告数
  const frequency = clamp(1 + Math.min(4, ctx.nearbySameCategoryCount), 1, 5);
  rationale.push(`14 天内同类报告 ${ctx.nearbySameCategoryCount} 条，重复频次 ${frequency}/5`);

  // 持续时间：按开放天数分档
  let duration = 1;
  if (ctx.daysOpen > 2) duration = 2;
  if (ctx.daysOpen > 7) duration = 3;
  if (ctx.daysOpen > 14) duration = 4;
  if (ctx.daysOpen > 30) duration = 5;
  rationale.push(`已开放 ${Math.max(0, Math.round(ctx.daysOpen))} 天，持续时间 ${duration}/5`);

  return {
    input: { severity, exposure, frequency, duration },
    rationale,
  };
}
