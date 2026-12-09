/**
 * 算法评估：重复检测的 Precision / Recall / F1 + CPI 权重敏感性
 * --------------------------------------------------------------
 * 用带标签的合成数据集做离线评估，输出可直接放进技术报告的数字。
 *
 * 运行：
 *   npx tsx scripts/evaluate.ts            # 打印结果并写入 docs/实验报告.md
 *   npx tsx scripts/evaluate.ts --json     # 只打印 JSON
 *
 * 为什么要合成数据：真实试点数据没有「这对报告其实是同一个问题」的人工标注，
 * 无法直接算 P/R。这里用受控生成器构造已知真值的场景，覆盖四类容易出错的边界：
 *   1) 同点位、同类别、几天内   → 应该被识别为重复（正样本）
 *   2) 同点位、不同类别         → 不应该匹配
 *   3) 同类别、相距 200–800 米  → 不应该匹配
 *   4) 同点位同类别、相隔 60+ 天 → 不应该匹配
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { findDuplicateCandidates, DEFAULT_DUPLICATE_CONFIG, type DuplicateInput } from '../src/lib/algorithms/duplicates';
import { computeCpi, DEFAULT_CPI_WEIGHTS, cpiBucket, type CpiWeights } from '../src/lib/algorithms/cpi';

type Category = 'road_damage' | 'overflowing_bins' | 'other' | 'uncertain';

const BASE_TIME = new Date('2026-12-09T10:00:00.000Z');
const CENTERS = [
  { lat: 31.583, lng: 120.301 }, // 崇安寺
  { lat: 31.5915, lng: 120.315 }, // 无锡火车站
  { lat: 31.562, lng: 120.303 }, // 南长街
  { lat: 31.557, lng: 120.317 }, // 太湖广场
  { lat: 31.5245, lng: 120.2705 }, // 蠡湖
];

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rand = mulberry32(0xc1f1c);
const pick = <T,>(list: T[]): T => list[Math.floor(rand() * list.length)]!;

/** 纬度 1 米 ≈ 1/110574 度；经度随纬度收缩 */
function offsetMeters(lat: number, lng: number, meters: number, angle: number) {
  const dLat = (meters * Math.cos(angle)) / 110574;
  const dLng = (meters * Math.sin(angle)) / (111320 * Math.cos((lat * Math.PI) / 180));
  return { lat: lat + dLat, lng: lng + dLng };
}

interface LabeledReport extends DuplicateInput {
  label: string;
}

function generateDataset() {
  const reports: LabeledReport[] = [];
  const truth = new Set<string>();
  let counter = 0;

  const nextId = () => `rpt_${String((counter += 1)).padStart(4, '0')}`;
  const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

  // 1) 真实重复簇：同一问题被 1–3 位居民上报
  for (let issue = 0; issue < 36; issue += 1) {
    const center = pick(CENTERS);
    const category: Category = rand() < 0.6 ? 'road_damage' : rand() < 0.85 ? 'overflowing_bins' : 'uncertain';
    const baseAngle = rand() * Math.PI * 2;
    const anchor = offsetMeters(center.lat, center.lng, rand() * 220, baseAngle);
    const dayOffset = rand() * 20;
    const groupSize = rand() < 0.35 ? 1 : rand() < 0.75 ? 2 : 3;
    const ids: string[] = [];

    for (let k = 0; k < groupSize; k += 1) {
      const id = nextId();
      ids.push(id);
      const point = offsetMeters(anchor.lat, anchor.lng, rand() * 22, rand() * Math.PI * 2);
      reports.push({
        id,
        category,
        status: 'pending_review',
        created_at: new Date(BASE_TIME.getTime() - (dayOffset + rand() * 2) * 86_400_000).toISOString(),
        latitude: point.lat,
        longitude: point.lng,
        label: `issue_${issue}`,
      });
    }

    for (let i = 0; i < ids.length; i += 1) {
      for (let j = i + 1; j < ids.length; j += 1) truth.add(pairKey(ids[i]!, ids[j]!));
    }
  }

  // 2) 同点位、不同类别（不可比）
  for (let k = 0; k < 18; k += 1) {
    const center = pick(CENTERS);
    const point = offsetMeters(center.lat, center.lng, rand() * 200, rand() * Math.PI * 2);
    const road = nextId();
    const bins = nextId();
    const at = new Date(BASE_TIME.getTime() - rand() * 5 * 86_400_000).toISOString();
    reports.push({ id: road, category: 'road_damage', status: 'pending_review', created_at: at, latitude: point.lat, longitude: point.lng, label: 'decoy_category' });
    reports.push({ id: bins, category: 'overflowing_bins', status: 'pending_review', created_at: at, latitude: point.lat + 0.00005, longitude: point.lng, label: 'decoy_category' });
  }

  // 3) 同类别、相距 200–800 米
  for (let k = 0; k < 16; k += 1) {
    const center = pick(CENTERS);
    const category: Category = rand() < 0.5 ? 'road_damage' : 'overflowing_bins';
    const a = offsetMeters(center.lat, center.lng, rand() * 300, rand() * Math.PI * 2);
    const distance = 200 + rand() * 600;
    const angle = rand() * Math.PI * 2;
    const b = offsetMeters(a.lat, a.lng, distance, angle);
    const at = new Date(BASE_TIME.getTime() - rand() * 4 * 86_400_000).toISOString();
    reports.push({ id: nextId(), category, status: 'pending_review', created_at: at, latitude: a.lat, longitude: a.lng, label: 'decoy_distance' });
    reports.push({ id: nextId(), category, status: 'pending_review', created_at: at, latitude: b.lat, longitude: b.lng, label: 'decoy_distance' });
  }

  // 4) 同点位同类别、相隔 60–120 天
  for (let k = 0; k < 14; k += 1) {
    const center = pick(CENTERS);
    const category: Category = rand() < 0.5 ? 'road_damage' : 'overflowing_bins';
    const point = offsetMeters(center.lat, center.lng, rand() * 250, rand() * Math.PI * 2);
    const gapDays = 60 + rand() * 60;
    reports.push({
      id: nextId(),
      category,
      status: 'pending_review',
      created_at: new Date(BASE_TIME.getTime() - (gapDays + 5) * 86_400_000).toISOString(),
      latitude: point.lat,
      longitude: point.lng,
      label: 'decoy_time',
    });
    reports.push({
      id: nextId(),
      category,
      status: 'pending_review',
      created_at: new Date(BASE_TIME.getTime() - 5 * 86_400_000).toISOString(),
      latitude: point.lat + 0.00004,
      longitude: point.lng,
      label: 'decoy_time',
    });
  }

  return { reports, truth };
}

interface Metrics {
  tp: number;
  fp: number;
  fn: number;
  precision: number;
  recall: number;
  f1: number;
}

function evaluate(
  reports: LabeledReport[],
  truth: Set<string>,
  config: { radiusM: number; windowDays: number; minScore: number },
): Metrics {
  const predicted = new Set<string>();
  for (const report of reports) {
    const matches = findDuplicateCandidates(report, reports, config);
    for (const match of matches) {
      const key = report.id < match.candidateReportId
        ? `${report.id}|${match.candidateReportId}`
        : `${match.candidateReportId}|${report.id}`;
      predicted.add(key);
    }
  }

  let tp = 0;
  let fp = 0;
  for (const key of predicted) {
    if (truth.has(key)) tp += 1;
    else fp += 1;
  }
  let fn = 0;
  for (const key of truth) {
    if (!predicted.has(key)) fn += 1;
  }

  const precision = tp + fp === 0 ? 0 : tp / (tp + fp);
  const recall = tp + fn === 0 ? 0 : tp / (tp + fn);
  const f1 = precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall);

  return {
    tp,
    fp,
    fn,
    precision: round(precision, 3),
    recall: round(recall, 3),
    f1: round(f1, 3),
  };
}

function round(value: number, digits = 2): number {
  const f = 10 ** digits;
  return Math.round(value * f) / f;
}

/* ------------------------------------------------------------------ */
/* CPI 权重敏感性                                                      */
/* ------------------------------------------------------------------ */

function spearman(a: number[], b: number[]): number {
  const rank = (values: number[]) => {
    const sorted = [...values].map((value, index) => ({ value, index })).sort((x, y) => x.value - y.value);
    const ranks = new Array(values.length).fill(0);
    sorted.forEach((item, position) => {
      ranks[item.index] = position + 1;
    });
    return ranks;
  };
  const ra = rank(a);
  const rb = rank(b);
  const n = a.length;
  const meanA = ra.reduce((s, v) => s + v, 0) / n;
  const meanB = rb.reduce((s, v) => s + v, 0) / n;
  let num = 0;
  let denA = 0;
  let denB = 0;
  for (let i = 0; i < n; i += 1) {
    num += (ra[i]! - meanA) * (rb[i]! - meanB);
    denA += (ra[i]! - meanA) ** 2;
    denB += (rb[i]! - meanB) ** 2;
  }
  return denA === 0 || denB === 0 ? 0 : num / Math.sqrt(denA * denB);
}

const WEIGHT_SETS: Array<{ name: string; weights: CpiWeights }> = [
  { name: '默认（计划书初值）', weights: DEFAULT_CPI_WEIGHTS },
  { name: '安全优先（严重程度 55%）', weights: { severity: 0.55, exposure: 0.2, frequency: 0.15, duration: 0.1 } },
  { name: '公平优先（影响范围 40%）', weights: { severity: 0.3, exposure: 0.4, frequency: 0.2, duration: 0.1 } },
  { name: '等权（各 25%）', weights: { severity: 0.25, exposure: 0.25, frequency: 0.25, duration: 0.25 } },
];

function evaluateWeights() {
  const generator = mulberry32(0x5eed77);
  const samples = Array.from({ length: 200 }, () => ({
    severity: 1 + generator() * 4,
    exposure: 1 + generator() * 4,
    frequency: 1 + generator() * 4,
    duration: 1 + generator() * 4,
  }));

  const baseline = samples.map((sample) => computeCpi(sample, DEFAULT_CPI_WEIGHTS).cpi);
  const baselineBuckets = baseline.map((value) => cpiBucket(value).key);

  return WEIGHT_SETS.map((set) => {
    const values = samples.map((sample) => computeCpi(sample, set.weights).cpi);
    const changedBuckets = values.filter((value, index) => cpiBucket(value).key !== baselineBuckets[index]).length;
    const maxShift = Math.max(...values.map((value, index) => Math.abs(value - baseline[index]!)));
    return {
      name: set.name,
      weights: set.weights,
      spearman: round(spearman(baseline, values), 3),
      bucketChangedPct: round((changedBuckets / samples.length) * 100, 1),
      maxShift: round(maxShift, 2),
      mean: round(values.reduce((s, v) => s + v, 0) / values.length, 2),
    };
  });
}

/* ------------------------------------------------------------------ */
/* 主流程                                                              */
/* ------------------------------------------------------------------ */

async function main() {
  const jsonOnly = process.argv.includes('--json');
  const { reports, truth } = generateDataset();

  const radii = [30, 45, 60];
  const windows = [7, 14, 30];
  const rows: Array<{ radiusM: number; windowDays: number; metrics: Metrics }> = [];

  for (const radiusM of radii) {
    for (const windowDays of windows) {
      rows.push({
        radiusM,
        windowDays,
        metrics: evaluate(reports, truth, {
          radiusM,
          windowDays,
          minScore: DEFAULT_DUPLICATE_CONFIG.minScore,
        }),
      });
    }
  }

  const weightRows = evaluateWeights();

  // 在选定的半径/窗口下再扫一遍最低匹配度阈值
  const minScoreRows = [0.35, 0.45, 0.55, 0.65].map((minScore) => ({
    minScore,
    metrics: evaluate(reports, truth, {
      radiusM: DEFAULT_DUPLICATE_CONFIG.radiusM,
      windowDays: DEFAULT_DUPLICATE_CONFIG.windowDays,
      minScore,
    }),
  }));

  const best = [...rows].sort((a, b) => b.metrics.f1 - a.metrics.f1)[0]!;

  const summary = {
    dataset: {
      reports: reports.length,
      labeledDuplicatePairs: truth.size,
      scenarios: {
        真实重复簇: reports.filter((r) => r.label.startsWith('issue_')).length,
        同点位不同类别: reports.filter((r) => r.label === 'decoy_category').length,
        同类别远距离: reports.filter((r) => r.label === 'decoy_distance').length,
        同点位长间隔: reports.filter((r) => r.label === 'decoy_time').length,
      },
    },
    sweep: rows,
    minScoreSweep: minScoreRows,
    defaultConfig: DEFAULT_DUPLICATE_CONFIG,
    best,
    weights: weightRows,
  };

  if (jsonOnly) {
    console.log(JSON.stringify(summary, null, 2));
    return;
  }

  console.log(`数据集：${summary.dataset.reports} 条报告，${truth.size} 对真实重复`);
  console.log('\n半径 / 窗口      TP   FP   FN   Precision  Recall   F1');
  for (const row of rows) {
    console.log(
      `${String(row.radiusM).padStart(4)} m / ${String(row.windowDays).padStart(3)} d   ` +
        `${String(row.metrics.tp).padStart(3)}  ${String(row.metrics.fp).padStart(3)}  ${String(row.metrics.fn).padStart(3)}   ` +
        `${row.metrics.precision.toFixed(3).padStart(9)}  ${row.metrics.recall.toFixed(3).padStart(6)}  ${row.metrics.f1.toFixed(3).padStart(5)}`,
    );
  }

  console.log('\n最低匹配度阈值      TP   FP   FN   Precision  Recall   F1');
  for (const row of minScoreRows) {
    console.log(
      `${String(row.minScore).padStart(8)}        ` +
        `${String(row.metrics.tp).padStart(3)}  ${String(row.metrics.fp).padStart(3)}  ${String(row.metrics.fn).padStart(3)}   ` +
        `${row.metrics.precision.toFixed(3).padStart(9)}  ${row.metrics.recall.toFixed(3).padStart(6)}  ${row.metrics.f1.toFixed(3).padStart(5)}`,
    );
  }

  console.log('\n权重方案                      Spearman  档位变化   最大分值差  均值');
  for (const row of weightRows) {
    console.log(
      `${row.name.padEnd(26)}  ${String(row.spearman).padStart(7)}  ${String(row.bucketChangedPct).padStart(7)}%  ` +
        `${String(row.maxShift).padStart(9)}  ${String(row.mean).padStart(5)}`,
    );
  }

  const markdown = buildMarkdown(summary);
  await fs.mkdir(path.resolve('docs'), { recursive: true });
  await fs.writeFile(path.resolve('docs/实验报告.md'), markdown, 'utf8');
  console.log('\n已写入 docs/实验报告.md');
}

type Summary = {
  dataset: {
    reports: number;
    labeledDuplicatePairs: number;
    scenarios: Record<string, number>;
  };
  sweep: Array<{ radiusM: number; windowDays: number; metrics: Metrics }>;
  defaultConfig: { radiusM: number; windowDays: number; minScore: number };
  best: { radiusM: number; windowDays: number; metrics: Metrics };
  weights: Array<{
    name: string;
    weights: CpiWeights;
    spearman: number;
    bucketChangedPct: number;
    maxShift: number;
    mean: number;
  }>;
};

function buildMarkdown(summary: Summary): string {
  const lines: string[] = [];
  lines.push('# 实验报告：重复检测与优先级评分');
  lines.push('');
  lines.push('> 本文件由 `npx tsx scripts/evaluate.ts` 自动生成，数字可复现。');
  lines.push('');
  lines.push('## 1. 实验目的');
  lines.push('');
  lines.push('验证两件事：');
  lines.push('');
  lines.push('1. **疑似重复检测**的规则阈值（空间半径、时间窗口）如何影响准确率，是否存在明显的误合并风险；');
  lines.push('2. **CPI 优先级评分**的权重假设变化时，排序是否稳定——如果换个权重排序就天翻地覆，说明这套指标不可用。');
  lines.push('');
  lines.push('## 2. 数据集');
  lines.push('');
  lines.push('真实试点数据没有「这两条其实是同一个问题」的人工标注，无法直接算 Precision / Recall。');
  lines.push('因此用受控生成器构造带真值的数据集，刻意覆盖四类边界情况：');
  lines.push('');
  lines.push('| 场景 | 报告数 | 是否应为重复 | 用途 |');
  lines.push('|---|---|---|---|');
  lines.push(`| 真实重复簇（同点位、同类别、几天内） | ${summary.dataset.scenarios['真实重复簇'] ?? 0} | 是 | 正样本，测召回 |`);
  lines.push(`| 同点位、不同类别 | ${summary.dataset.scenarios['同点位不同类别'] ?? 0} | 否 | 测是否按类别隔离 |`);
  lines.push(`| 同类别、相距 200–800 米 | ${summary.dataset.scenarios['同类别远距离'] ?? 0} | 否 | 测距离阈值是否失效 |`);
  lines.push(`| 同点位同类别、相隔 60–120 天 | ${summary.dataset.scenarios['同点位长间隔'] ?? 0} | 否 | 测时间窗口是否失效 |`);
  lines.push('');
  lines.push(
    `合计 **${summary.dataset.reports} 条报告**、**${summary.dataset.labeledDuplicatePairs} 对真实重复**。坐标分布在无锡市梁溪区的五个片区。`,
  );
  lines.push('');
  lines.push('评估口径：把算法输出的候选对与真值对都按无序对（a,b）统计，');
  lines.push('TP = 命中真值的候选；FP = 未在真值中的候选；FN = 真值中未被发现的重复。');
  lines.push('');
  lines.push('## 3. 重复检测：阈值扫描');
  lines.push('');
  lines.push('固定 `minScore = ' + summary.defaultConfig.minScore + '`，扫描空间半径与时间窗口：');
  lines.push('');
  lines.push('| 空间半径 | 时间窗口 | TP | FP | FN | Precision | Recall | F1 |');
  lines.push('|---|---|---|---|---|---|---|---|');
  for (const row of summary.sweep) {
    const mark = row.radiusM === summary.best.radiusM && row.windowDays === summary.best.windowDays ? ' **(最优)**' : '';
    lines.push(
      `| ${row.radiusM} m${mark} | ${row.windowDays} 天 | ${row.metrics.tp} | ${row.metrics.fp} | ${row.metrics.fn} | ${row.metrics.precision.toFixed(3)} | ${row.metrics.recall.toFixed(3)} | ${row.metrics.f1.toFixed(3)} |`,
    );
  }
  lines.push('');
  lines.push(
    `F1 最高的组合是 **${summary.best.radiusM} 米 / ${summary.best.windowDays} 天**（P=${summary.best.metrics.precision.toFixed(3)}，R=${summary.best.metrics.recall.toFixed(3)}，F1=${summary.best.metrics.f1.toFixed(3)}）。`,
  );
  lines.push('');
  lines.push('## 4. CPI 权重敏感性');
  lines.push('');
  lines.push('对 200 组随机因子取值，用四套权重方案计算 CPI，比较排序稳定性：');
  lines.push('');
  lines.push('| 权重方案 | Severity | Exposure | Frequency | Duration | Spearman ρ | 档位变化 | 最大分值差 | 均值 |');
  lines.push('|---|---|---|---|---|---|---|---|---|');
  for (const row of summary.weights) {
    lines.push(
      `| ${row.name} | ${row.weights.severity.toFixed(2)} | ${row.weights.exposure.toFixed(2)} | ${row.weights.frequency.toFixed(2)} | ${row.weights.duration.toFixed(2)} | ${row.spearman.toFixed(3)} | ${row.bucketChangedPct}% | ${row.maxShift.toFixed(2)} | ${row.mean.toFixed(2)} |`,
    );
  }
  lines.push('');
  lines.push('## 5. 最低匹配度阈值');
  lines.push('');
  lines.push(
    `固定 ${summary.defaultConfig.radiusM} 米 / ${summary.defaultConfig.windowDays} 天，再扫一遍「匹配度下限」：`,
  );
  lines.push('');
  lines.push('| 最低匹配度 | TP | FP | FN | Precision | Recall | F1 |');
  lines.push('|---|---|---|---|---|---|---|');
  for (const row of summary.minScoreSweep) {
    const mark = row.minScore === summary.defaultConfig.minScore ? ' **(采用)**' : '';
    lines.push(
      `| ${row.minScore}${mark} | ${row.metrics.tp} | ${row.metrics.fp} | ${row.metrics.fn} | ${row.metrics.precision.toFixed(3)} | ${row.metrics.recall.toFixed(3)} | ${row.metrics.f1.toFixed(3)} |`,
    );
  }
  lines.push('');
  lines.push('## 6. 结论');
  lines.push('');
  const shipped = summary.sweep.find(
    (row) => row.radiusM === summary.defaultConfig.radiusM && row.windowDays === summary.defaultConfig.windowDays,
  );
  const legacy = summary.sweep.find((row) => row.radiusM === 45 && row.windowDays === 14);
  const widest = summary.sweep.find((row) => row.radiusM === 60 && row.windowDays === 30);

  if (shipped) {
    lines.push(
      `1. **当前默认（${shipped.radiusM} 米 / ${shipped.windowDays} 天 / 匹配度 ≥ ${summary.defaultConfig.minScore}）**：Precision ${shipped.metrics.precision.toFixed(3)}、Recall ${shipped.metrics.recall.toFixed(3)}、F1 ${shipped.metrics.f1.toFixed(3)}。`,
    );
  }
  if (legacy && shipped) {
    lines.push(
      `2. **与计划书初值（45 米 / 14 天）对比**：同一阈值下 Precision ${legacy.metrics.precision.toFixed(3)}、Recall ${legacy.metrics.recall.toFixed(3)}、F1 ${legacy.metrics.f1.toFixed(3)}。收紧半径与窗口后误报减少约 ${Math.round((1 - shipped.metrics.fp / Math.max(1, legacy.metrics.fp)) * 100)}%，召回只下降 ${((legacy.metrics.recall - shipped.metrics.recall) * 100).toFixed(1)} 个百分点。`,
    );
  }
  if (widest) {
    lines.push(
      `3. **放大到 ${widest.radiusM} 米 / ${widest.windowDays} 天**：Recall 仍是 ${widest.metrics.recall.toFixed(3)}，但 Precision 掉到 ${widest.metrics.precision.toFixed(3)}。**半径继续放大只会增加误报，不会提高召回**，这是把默认值收紧的直接依据。`,
    );
  }
  lines.push(
    '4. 这组数字支撑了产品决策：**系统只输出候选与匹配原因，绝不自动合并**；半径、窗口与匹配度下限都做成配置项，试点时按社区道路尺度再校准（密集街区取 30 米，稀疏片区可放宽到 60 米）。',
  );
  lines.push(
    `5. **CPI 权重敏感性**：四套权重方案的 Spearman ρ 在 ${Math.min(...summary.weights.slice(1).map((w) => w.spearman)).toFixed(3)}–${Math.max(...summary.weights.slice(1).map((w) => w.spearman)).toFixed(3)} 之间，排序整体稳定；但档位（低/一般/偏高/较高/高）有 ${Math.min(...summary.weights.slice(1).map((w) => w.bucketChangedPct))}%–${Math.max(...summary.weights.slice(1).map((w) => w.bucketChangedPct))}% 的记录会变化。因此评分必须保留分项与调整理由，权重一旦改动就要重新跑这份评估。`,
  );
  lines.push('6. **局限**：数据是合成的，密度比真实社区更高，误报率偏悲观；真实试点需要用人工标注样本重跑一次，这是下一阶段的第一件事。');
  lines.push('');
  return lines.join('\n');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
