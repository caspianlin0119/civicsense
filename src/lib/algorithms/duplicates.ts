/**
 * 疑似重复报告检测（规则算法，可解释、不自动合并）
 *
 * 三条硬性条件：
 *  1) 空间：两条报告距离 < radiusM
 *  2) 时间：提交时间间隔 < windowDays
 *  3) 类别：相同，或属于可比较类别（任一方为 other / uncertain）
 * 满足条件后给出 0–1 的匹配度与逐条原因，交给审核人员人工确认。
 *
 * 匹配度 = 0.50 × 距离接近度 + 0.30 × 时间接近度 + 0.20 × 类别一致性
 * 其中距离接近度使用平方衰减 `1 - (d/r)^2`，时间接近度使用线性衰减。
 * 阈值与权重均可配置；依据见 docs/实验报告.md。
 */

import type { Category, DuplicateReason } from '../types';
import { clamp, haversineMeters, type LatLng } from './geo';

export interface DuplicateConfig {
  /** 空间阈值（米）。默认 30；社区道路尺度可调 30–60 */
  radiusM: number;
  /** 时间窗口（天）。默认 7 */
  windowDays: number;
  /** 低于该匹配度的候选不返回 */
  minScore: number;
  /** 是否把 other / uncertain 视为可比较类别 */
  includeComparableCategories: boolean;
  /** 已处理 / 无效的报告不再作为候选 */
  excludeClosedStatuses: boolean;
}

export const DEFAULT_DUPLICATE_CONFIG: DuplicateConfig = {
  // 依据 docs/实验报告.md 的三轮扫描确定：
  //   半径 30 米 / 窗口 7 天 / 最低匹配度 0.55 → P=0.756、R=0.939、F1=0.838
  //   对比计划书初值 45 米 / 14 天 / 0.45（P=0.465、R=1.000、F1=0.635），误报减少约三分之二。
  // 系统只提示不自动合并，因此优先保住召回；密集街区可再收紧，稀疏片区可放宽到 60 米。
  radiusM: 30,
  windowDays: 7,
  minScore: 0.55,
  includeComparableCategories: true,
  excludeClosedStatuses: true,
};

/** 三个维度的权重（和为 1） */
export const DUPLICATE_WEIGHTS = {
  distance: 0.5,
  time: 0.3,
  category: 0.2,
} as const;

export interface DuplicateInput {
  id: string;
  category: Category;
  status: string;
  created_at: string;
  latitude: number;
  longitude: number;
}

export interface DuplicateMatch {
  candidateReportId: string;
  distanceM: number;
  timeGapHours: number;
  score: number;
  categoryMatch: 'same' | 'comparable';
  reasons: DuplicateReason[];
}

const CLOSED_STATUSES = new Set(['resolved', 'invalid', 'duplicate']);

function categoryScore(a: Category, b: Category, includeComparable: boolean): {
  score: number;
  match: 'same' | 'comparable' | 'none';
} {
  if (a === b) return { score: 1, match: 'same' };
  const comparable = includeComparable && (a === 'other' || a === 'uncertain' || b === 'other' || b === 'uncertain');
  return comparable ? { score: 0.5, match: 'comparable' } : { score: 0, match: 'none' };
}

function round(value: number, digits = 2): number {
  const f = 10 ** digits;
  return Math.round(value * f) / f;
}

/**
 * 为一条目标报告找出疑似重复候选，按匹配度降序排列。
 * 纯函数：不读写数据库，便于单元测试。
 */
export function findDuplicateCandidates(
  target: DuplicateInput,
  pool: DuplicateInput[],
  config: Partial<DuplicateConfig> = {},
): DuplicateMatch[] {
  const cfg: DuplicateConfig = { ...DEFAULT_DUPLICATE_CONFIG, ...config };
  const windowHours = cfg.windowDays * 24;
  const targetTime = new Date(target.created_at).getTime();
  if (!Number.isFinite(targetTime)) return [];

  const matches: DuplicateMatch[] = [];

  for (const candidate of pool) {
    if (candidate.id === target.id) continue;
    if (cfg.excludeClosedStatuses && CLOSED_STATUSES.has(candidate.status)) continue;

    const candidateTime = new Date(candidate.created_at).getTime();
    if (!Number.isFinite(candidateTime)) continue;

    const timeGapHours = Math.abs(targetTime - candidateTime) / 3_600_000;
    if (timeGapHours > windowHours) continue;

    const distanceM = haversineMeters(
      { lat: target.latitude, lng: target.longitude } satisfies LatLng,
      { lat: candidate.latitude, lng: candidate.longitude } satisfies LatLng,
    );
    if (distanceM > cfg.radiusM) continue;

    const cat = categoryScore(target.category, candidate.category, cfg.includeComparableCategories);
    if (cat.match === 'none') continue;

    // 距离衰减用平方曲线：近处衰减慢、逼近阈值时快速下降。
    // 线性衰减在收紧半径（30 米）后会把「相距 10 米」也压到中等分，与实际直觉不符。
    const distanceRatio = clamp(distanceM / cfg.radiusM, 0, 1);
    const distanceScore = 1 - distanceRatio ** 2;
    const timeScore = 1 - clamp(timeGapHours / windowHours, 0, 1);

    const score =
      DUPLICATE_WEIGHTS.distance * distanceScore +
      DUPLICATE_WEIGHTS.time * timeScore +
      DUPLICATE_WEIGHTS.category * cat.score;

    if (score < cfg.minScore) continue;

    const reasons: DuplicateReason[] = [
      {
        code: 'distance',
        label: '空间接近',
        detail: `相距 ${Math.round(distanceM)} 米，阈值 ${cfg.radiusM} 米`,
        contribution: round(DUPLICATE_WEIGHTS.distance * distanceScore, 3),
      },
      {
        code: 'time',
        label: '时间接近',
        detail:
          timeGapHours < 24
            ? `提交时间相差 ${round(timeGapHours, 1)} 小时`
            : `提交时间相差 ${round(timeGapHours / 24, 1)} 天`,
        contribution: round(DUPLICATE_WEIGHTS.time * timeScore, 3),
      },
      {
        code: 'category',
        label: cat.match === 'same' ? '类别相同' : '类别可比较',
        detail:
          cat.match === 'same'
            ? `双方类别均为 ${target.category}`
            : `一侧为 ${target.category} / ${candidate.category}，无法排除同一问题`,
        contribution: round(DUPLICATE_WEIGHTS.category * cat.score, 3),
      },
    ];

    matches.push({
      candidateReportId: candidate.id,
      distanceM: Math.round(distanceM),
      timeGapHours: round(timeGapHours, 1),
      score: round(score, 3),
      categoryMatch: cat.match,
      reasons,
    });
  }

  return matches.sort((a, b) => b.score - a.score || a.distanceM - b.distanceM);
}

/** 匹配度分档，用于前端文案/颜色 */
export function duplicateTier(score: number): {
  key: 'low' | 'medium' | 'high';
  label: string;
} {
  if (score >= 0.8) return { key: 'high', label: '高度相似' };
  if (score >= 0.6) return { key: 'medium', label: '中等相似' };
  return { key: 'low', label: '低度相似' };
}
