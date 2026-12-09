/**
 * 统计聚合（纯函数）——管理端分析页与 API 共用，
 * 保证仪表盘数字、图表与地图筛选口径一致。
 */

import { CATEGORIES, CATEGORY_ORDER, STATUS_ORDER } from '../constants';
import type {
  AnalyticsSummary,
  Category,
  PriorityScore,
  Report,
  ReportStatus,
  ReportStatusHistory,
} from '../types';
import { haversineMeters } from './geo';
import { cpiBucket } from './cpi';

const DAY_MS = 86_400_000;
const CLOSED = new Set<ReportStatus>(['resolved', 'invalid', 'duplicate']);

export function toDateKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

const BEARINGS = ['北', '东北', '东', '东南', '南', '西南', '西', '西北'] as const;

function bearingLabel(from: { lat: number; lng: number }, to: { lat: number; lng: number }): string {
  const dLat = to.lat - from.lat;
  const dLng = to.lng - from.lng;
  const angle = (Math.atan2(dLng, dLat) * 180) / Math.PI;
  const index = Math.round(((angle + 360) % 360) / 45) % 8;
  return BEARINGS[index];
}

export interface AnalyticsInput {
  reports: Report[];
  priorities: PriorityScore[];
  history: ReportStatusHistory[];
  center?: { lat: number; lng: number };
  days?: number;
  now?: Date;
}

export function buildSummary(input: AnalyticsInput): AnalyticsSummary {
  const now = input.now ?? new Date();
  const days = input.days ?? 30;
  const center = input.center ?? { lat: 31.5762, lng: 120.3042 };
  const { reports, priorities, history } = input;

  const priorityByReport = new Map(priorities.map((p) => [p.report_id, p]));
  /** 计入“问题统计”的记录：判重与无效记录不参与总数、类别与 CPI 计算 */
  const countedReports = reports.filter((r) => r.status !== 'duplicate' && r.status !== 'invalid');

  const cpiValues = countedReports
    .map((r) => priorityByReport.get(r.id)?.cpi)
    .filter((v): v is number => typeof v === 'number');

  const resolvedReports = reports.filter((r) => r.status === 'resolved');
  const resolvableReports = reports.filter((r) => r.status !== 'invalid' && r.status !== 'duplicate');

  const hoursToResolve: number[] = [];
  for (const report of resolvedReports) {
    const resolvedEvent = history
      .filter((h) => h.report_id === report.id && h.new_status === 'resolved')
      .sort((a, b) => a.created_at.localeCompare(b.created_at))[0];
    if (!resolvedEvent) continue;
    const delta = new Date(resolvedEvent.created_at).getTime() - new Date(report.created_at).getTime();
    if (Number.isFinite(delta) && delta >= 0) hoursToResolve.push(delta / 3_600_000);
  }

  const byCategory = CATEGORY_ORDER.map((category) => ({
    category,
    count: countedReports.filter((r) => (r.confirmed_category ?? r.category) === category).length,
  }));

  const byStatus = STATUS_ORDER.map((status) => ({
    status,
    count: reports.filter((r) => r.status === status).length,
  }));

  const startDay = new Date(now.getTime() - (days - 1) * DAY_MS);
  const dailyMap = new Map<string, { created: number; resolved: number }>();
  for (let i = 0; i < days; i += 1) {
    dailyMap.set(toDateKey(new Date(startDay.getTime() + i * DAY_MS)), { created: 0, resolved: 0 });
  }
  for (const report of reports) {
    const key = report.created_at.slice(0, 10);
    const bucket = dailyMap.get(key);
    if (bucket) bucket.created += 1;
  }
  for (const event of history) {
    if (event.new_status !== 'resolved') continue;
    const key = event.created_at.slice(0, 10);
    const bucket = dailyMap.get(key);
    if (bucket) bucket.resolved += 1;
  }

  const buckets = [
    { key: 'low', label: '1.0–2.0', test: (v: number) => v < 2 },
    { key: 'moderate', label: '2.0–2.8', test: (v: number) => v >= 2 && v < 2.8 },
    { key: 'elevated', label: '2.8–3.6', test: (v: number) => v >= 2.8 && v < 3.6 },
    { key: 'high', label: '3.6–4.3', test: (v: number) => v >= 3.6 && v < 4.3 },
    { key: 'critical', label: '4.3–5.0', test: (v: number) => v >= 4.3 },
  ];

  const priorityDistribution = buckets.map((bucket) => ({
    bucket: bucket.label,
    count: cpiValues.filter(bucket.test).length,
  }));

  // 热点：250 米网格聚合
  const cellSizeDeg = 250 / 111_320;
  const cells = new Map<
    string,
    { latSum: number; lngSum: number; count: number; cpiSum: number; cpiCount: number; categories: Map<Category, number> }
  >();

  for (const report of countedReports) {
    const key = `${Math.round(report.latitude / cellSizeDeg)}:${Math.round(report.longitude / cellSizeDeg)}`;
    const cell =
      cells.get(key) ??
      { latSum: 0, lngSum: 0, count: 0, cpiSum: 0, cpiCount: 0, categories: new Map<Category, number>() };
    cell.latSum += report.latitude;
    cell.lngSum += report.longitude;
    cell.count += 1;
    const cpi = priorityByReport.get(report.id)?.cpi;
    if (typeof cpi === 'number') {
      cell.cpiSum += cpi;
      cell.cpiCount += 1;
    }
    const category = report.confirmed_category ?? report.category;
    cell.categories.set(category, (cell.categories.get(category) ?? 0) + 1);
    cells.set(key, cell);
  }

  const hotspots = [...cells.values()]
    .filter((cell) => cell.count >= 2)
    .sort((a, b) => b.count - a.count)
    .slice(0, 5)
    .map((cell, index) => {
      const latitude = cell.latSum / cell.count;
      const longitude = cell.lngSum / cell.count;
      const dominant = [...cell.categories.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'other';
      const distance = Math.round(haversineMeters(center, { lat: latitude, lng: longitude }));
      return {
        label: `${bearingLabel(center, { lat: latitude, lng: longitude })}侧 · ${
          CATEGORIES[dominant].label
        }集中区 · 距中心约 ${distance} 米`,
        key: `hotspot_${index}_${latitude.toFixed(4)}_${longitude.toFixed(4)}`,
        count: cell.count,
        avg_cpi: cell.cpiCount ? Math.round((cell.cpiSum / cell.cpiCount) * 100) / 100 : 0,
        latitude: Math.round(latitude * 1e5) / 1e5,
        longitude: Math.round(longitude * 1e5) / 1e5,
      };
    });

  const categoryStatusMatrix: AnalyticsSummary['category_status_matrix'] = [];
  for (const category of CATEGORY_ORDER) {
    for (const status of STATUS_ORDER) {
      const count = reports.filter(
        (r) => (r.confirmed_category ?? r.category) === category && r.status === status,
      ).length;
      if (count > 0) categoryStatusMatrix.push({ category, status, count });
    }
  }

  return {
    totals: {
      reports: reportedTotal(reports),
      pending: reports.filter((r) => r.status === 'pending_review').length,
      resolved: resolvedReports.length,
      duplicates: reports.filter((r) => r.status === 'duplicate').length,
      avg_cpi: cpiValues.length ? Math.round((cpiValues.reduce((a, b) => a + b, 0) / cpiValues.length) * 100) / 100 : 0,
      resolution_rate: resolvableReports.length
        ? Math.round((resolvedReports.length / resolvableReports.length) * 1000) / 10
        : 0,
      median_hours_to_resolve: median(hoursToResolve),
    },
    by_category: byCategory,
    by_status: byStatus,
    daily: [...dailyMap.entries()].map(([date, v]) => ({ date, created: v.created, resolved: v.resolved })),
    priority_distribution: priorityDistribution,
    hotspots,
    category_status_matrix: categoryStatusMatrix,
  };
}

/** 计入统计的报告数量（排除被判重复与无效的记录） */
export function reportedTotal(reports: Report[]): number {
  return reports.filter((r) => r.status !== 'duplicate' && r.status !== 'invalid').length;
}

export interface HeatPoint {
  lat: number;
  lng: number;
  weight: number;
  count: number;
  dominant: Category;
  avg_cpi: number;
}

/** 网格密度点：供地图热力/密度图层使用（不使用精确到门牌的位置） */
export function buildHeatPoints(
  reports: Report[],
  priorities: PriorityScore[],
  cellMeters = 120,
): HeatPoint[] {
  const cpiByReport = new Map(priorities.map((p) => [p.report_id, p.cpi]));
  const cellDeg = cellMeters / 111_320;
  const cells = new Map<
    string,
    { latSum: number; lngSum: number; count: number; cpiSum: number; categories: Map<Category, number> }
  >();

  for (const report of reports) {
    if (report.status === 'duplicate' || report.status === 'invalid') continue;
    const lat = report.is_public ? report.public_latitude : report.latitude;
    const lng = report.is_public ? report.public_longitude : report.longitude;
    const key = `${Math.round(lat / cellDeg)}:${Math.round(lng / cellDeg)}`;
    const cell = cells.get(key) ?? {
      latSum: 0,
      lngSum: 0,
      count: 0,
      cpiSum: 0,
      categories: new Map<Category, number>(),
    };
    cell.latSum += lat;
    cell.lngSum += lng;
    cell.count += 1;
    cell.cpiSum += cpiByReport.get(report.id) ?? 0;
    const category = report.confirmed_category ?? report.category;
    cell.categories.set(category, (cell.categories.get(category) ?? 0) + 1);
    cells.set(key, cell);
  }

  return [...cells.values()].map((cell) => ({
    lat: cell.latSum / cell.count,
    lng: cell.lngSum / cell.count,
    weight: cell.count,
    count: cell.count,
    dominant: [...cell.categories.entries()].sort((a, b) => b[1] - a[1])[0][0],
    avg_cpi: Math.round((cell.cpiSum / cell.count) * 100) / 100,
  }));
}

/** 统计同一片区内的聚集情况，用于报告详情页的解释面板 */
export function clusterStats(
  report: Report,
  pool: Report[],
  radiusM = 150,
): { nearby: number; sameCategory: number; nearestM: number | null } {
  let nearby = 0;
  let sameCategory = 0;
  let nearestM: number | null = null;
  for (const other of pool) {
    if (other.id === report.id) continue;
    const distance = haversineMeters(
      { lat: report.latitude, lng: report.longitude },
      { lat: other.latitude, lng: other.longitude },
    );
    if (distance > radiusM) continue;
    nearby += 1;
    if ((other.confirmed_category ?? other.category) === (report.confirmed_category ?? report.category)) {
      sameCategory += 1;
    }
    if (nearestM === null || distance < nearestM) nearestM = Math.round(distance);
  }
  return { nearby, sameCategory, nearestM };
}

export { CLOSED, cpiBucket };
