import type {
  AdminListQuery,
  AdminListResult,
  CreateReportInput,
  CreateReportResult,
  CpiSuggestion,
  DashboardData,
  DataRepository,
  DeleteReportInput,
  DeleteReportResult,
  ExportRow,
  MapQuery,
  MapPointsResult,
  PriorityUpdateInput,
  PriorityUpdateResult,
  PublicReportDetail,
  PublicStats,
  StatusUpdateInput,
} from '../contract';
import type {
  AdminReportView,
  AiClassification,
  AnalyticsSummary,
  Category,
  DeletionLog,
  DuplicateCandidate,
  DuplicateReviewStatus,
  MapPoint,
  PriorityScore,
  Report,
  ReportImage,
  ReportStatus,
  ReportWithRelations,
} from '../../types';
import { PRIVACY_GRID_METERS, CATEGORY_ORDER, MAP_DEFAULT_CENTER } from '../../constants';
import { buildHeatPoints, buildSummary, clusterStats } from '../../algorithms/analytics';
import { computeCpi, suggestCpiInputs } from '../../algorithms/cpi';
import { findDuplicateCandidates } from '../../algorithms/duplicates';
import { haversineMeters, metersToLat, metersToLng, privacyBlur } from '../../algorithms/geo';
import { AppError, NotFoundError, ValidationError } from '../../errors';
import { daysBetween } from '../../utils';
import { createSupabaseGateway, type SupabaseGateway, type Filter } from './gateway';

/**
 * Supabase 仓储实现
 * -----------------
 * 服务端使用 service role 连接，**RLS 会被绕过**，因此所有可见性规则
 * （未审核不公开、精确坐标不下发）都在本文件中显式实现；
 * docs/schema.sql 里的 RLS 是第二道防线，用于防住「把 anon key 暴露到浏览器」这类误用。
 *
 * 与本地实现的差异（均已在下文标注）：
 *   - 分析/密度/优先级建议复用同一套纯函数，数字口径完全一致；
 *   - 报告创建是 4 次独立写入（报告→图片→历史→评分），不做跨表事务；
 *   - 重复候选只统计「新报告 → 旧报告」方向。
 */

/* ------------------------------------------------------------------ */
/* 行类型与映射                                                        */
/* ------------------------------------------------------------------ */

interface ReportRow {
  id: string;
  public_id: string;
  category: Category;
  confirmed_category: Category | null;
  description: string | null;
  latitude: number | string;
  longitude: number | string;
  public_latitude?: number | string | null;
  public_longitude?: number | string | null;
  location_accuracy_m: number | null;
  location_source: string | null;
  status: ReportStatus;
  is_public: boolean;
  created_at: string;
  updated_at: string;
  created_by: string | null;
  review_note: string | null;
  report_images?: ImageRow[];
  ai_classifications?: AiRow[];
  priority_scores?: PriorityRow | PriorityRow[] | null;
  duplicate_candidates?: CandidateRow[];
  report_status_history?: HistoryRow[];
}

interface ImageRow {
  id: string;
  report_id: string;
  storage_path: string;
  mime_type: string;
  size_bytes: number;
  created_at: string;
}

interface AiRow {
  id: string;
  report_id: string;
  category: Category;
  confidence: number | string;
  reason: string;
  model_name: string;
  model_version: string;
  available: boolean;
  created_at: string;
}

interface PriorityRow {
  id: string;
  report_id: string;
  severity: number | string;
  exposure: number | string;
  frequency: number | string;
  duration: number | string;
  cpi: number | string;
  reason: string;
  updated_by: string | null;
  updated_at: string;
}

interface CandidateRow {
  id: string;
  report_id: string;
  candidate_report_id: string;
  distance_m: number | string;
  time_gap_hours: number | string;
  score: number | string;
  reasons: DuplicateCandidate['reasons'];
  review_status: DuplicateReviewStatus;
  created_at: string;
  candidate?: { id: string; public_id: string } | Array<{ id: string; public_id: string }> | null;
  report?: { public_id: string } | Array<{ public_id: string }> | null;
}

interface HistoryRow {
  id: string;
  report_id: string;
  old_status: ReportStatus | null;
  new_status: ReportStatus;
  changed_by: string | null;
  note: string;
  created_at: string;
}

function num(value: unknown, fallback = 0): number {
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function one<T>(value: T | T[] | null | undefined): T | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const IMAGE_PATH_RE = /^uploads\/[0-9]{4}\/[0-9]{2}\/[a-f0-9]{24}\.(jpg|png|webp)$/;

function unblurredToReport(row: ReportRow): Report {
  return {
    id: row.id,
    public_id: row.public_id,
    category: row.category,
    confirmed_category: row.confirmed_category ?? null,
    description: row.description ?? '',
    latitude: num(row.latitude),
    longitude: num(row.longitude),
    public_latitude: num(row.public_latitude ?? row.latitude),
    public_longitude: num(row.public_longitude ?? row.longitude),
    location_accuracy_m: row.location_accuracy_m === null ? null : num(row.location_accuracy_m),
    location_source: row.location_source === 'geolocation' ? 'geolocation' : 'manual',
    status: row.status,
    is_public: Boolean(row.is_public),
    created_at: row.created_at,
    updated_at: row.updated_at,
    created_by: row.created_by ?? null,
    review_note: row.review_note ?? null,
  };
}

function toImage(row: ImageRow): ReportImage {
  return {
    id: row.id,
    report_id: row.report_id,
    storage_path: row.storage_path,
    mime_type: row.mime_type,
    size_bytes: num(row.size_bytes),
    created_at: row.created_at,
  };
}

function toAi(row: AiRow | null): AiClassification | null {
  if (!row) return null;
  return {
    id: row.id,
    report_id: row.report_id,
    category: row.category,
    confidence: num(row.confidence),
    reason: row.reason,
    model_name: row.model_name,
    model_version: row.model_version,
    available: Boolean(row.available),
    created_at: row.created_at,
  };
}

function toPriority(row: PriorityRow | null): PriorityScore | null {
  if (!row) return null;
  return {
    id: row.id,
    report_id: row.report_id,
    severity: num(row.severity),
    exposure: num(row.exposure),
    frequency: num(row.frequency),
    duration: num(row.duration),
    cpi: num(row.cpi),
    reason: row.reason,
    updated_by: row.updated_by ?? null,
    updated_at: row.updated_at,
  };
}

function toCandidate(row: CandidateRow, ownReportId: string): DuplicateCandidate & { candidate_public_id: string | null } {
  const other = row.report_id === ownReportId ? one(row.candidate) : one(row.report);
  return {
    id: row.id,
    report_id: row.report_id,
    candidate_report_id: row.candidate_report_id,
    distance_m: num(row.distance_m),
    time_gap_hours: num(row.time_gap_hours),
    score: num(row.score),
    reasons: row.reasons ?? [],
    review_status: row.review_status,
    created_at: row.created_at,
    candidate_public_id: other?.public_id ?? null,
  };
}

function latestAi(rows: AiRow[] | undefined): AiRow | null {
  if (!rows?.length) return null;
  return [...rows].sort((a, b) => b.created_at.localeCompare(a.created_at))[0] ?? null;
}

function toReportWithRelations(row: ReportRow): ReportWithRelations {
  return {
    ...unblurredToReport(row),
    images: (row.report_images ?? []).map(toImage).sort((a, b) => a.created_at.localeCompare(b.created_at)),
    ai: toAi(latestAi(row.ai_classifications)),
    priority: toPriority(one(row.priority_scores)),
  };
}

function toAdminView(row: ReportRow): AdminReportView {
  const base = toReportWithRelations(row);
  return {
    ...base,
    duplicate_candidates: (row.duplicate_candidates ?? []).map((item) => toCandidate(item, row.id)),
    history: (row.report_status_history ?? []).sort((a, b) => a.created_at.localeCompare(b.created_at)),
  };
}

const ADMIN_SELECT =
  '*, report_images(*), ai_classifications(*), priority_scores(*), report_status_history(*), duplicate_candidates!duplicate_candidates_report_id_fkey(*, candidate:candidate_report_id(id, public_id))';

/* ------------------------------------------------------------------ */
/* 小工具                                                              */
/* ------------------------------------------------------------------ */

function fail(error: { message: string } | null, fallback: string): never {
  throw new AppError(error?.message ?? fallback, 502, 'backend_error');
}

function sanitizeSearch(value: string): string {
  return value.replace(/[,()*%]/g, ' ').trim();
}

function lookupFilter(ref: string): string {
  return UUID_RE.test(ref) ? `id.eq.${ref},public_id.eq.${ref}` : `public_id.eq.${ref}`;
}

function publicStatuses(): ReportStatus[] {
  return ['confirmed', 'in_progress', 'resolved'];
}

function bboxFilters(lat: number, lng: number, radiusM: number): Filter[] {
  const dLat = metersToLat(radiusM);
  const dLng = metersToLng(radiusM, lat);
  return [
    { column: 'latitude', op: 'gte', value: lat - dLat },
    { column: 'latitude', op: 'lte', value: lat + dLat },
    { column: 'longitude', op: 'gte', value: lng - dLng },
    { column: 'longitude', op: 'lte', value: lng + dLng },
  ];
}

/* ------------------------------------------------------------------ */
/* 仓储实现                                                            */
/* ------------------------------------------------------------------ */

export function createSupabaseRepository(gateway: SupabaseGateway): DataRepository {
  async function selectReports(
    table: 'reports_api' | 'reports',
    options: Parameters<SupabaseGateway['select']>[1],
  ): Promise<{ rows: ReportRow[]; count: number | null }> {
    const { data, count, error } = await gateway.select<ReportRow>(table, options);
    if (error) fail(error, '查询报告失败');
    return { rows: data, count };
  }

  async function fetchReportRow(ref: string, select = ADMIN_SELECT): Promise<ReportRow | null> {
    const { rows } = await selectReports('reports_api', {
      select,
      or: lookupFilter(ref),
      limit: 1,
    });
    return rows[0] ?? null;
  }

  /** 取一个坐标附近的报告（用于重复检测与 CPI 建议），只取必要的列 */
  async function nearbyReports(lat: number, lng: number, radiusM = 150) {
    const { rows } = await selectReports('reports_api', {
      select: 'id, public_id, category, confirmed_category, status, latitude, longitude, created_at, description',
      filters: bboxFilters(lat, lng, radiusM + 60),
      limit: 400,
    });
    return rows
      .map((row) => ({
        id: row.id,
        public_id: row.public_id,
        category: row.confirmed_category ?? row.category,
        status: row.status,
        created_at: row.created_at,
        latitude: num(row.latitude),
        longitude: num(row.longitude),
        description: row.description ?? '',
      }))
      .filter((row) => haversineMeters({ lat, lng }, { lat: row.latitude, lng: row.longitude }) <= radiusM + 60);
  }

  async function listMapPoints(query: MapQuery = {}): Promise<MapPointsResult> {
    const filters: Filter[] = [];
    if (!query.includeUnreviewed) filters.push({ column: 'is_public', op: 'eq', value: true });
    if (query.categories?.length) filters.push({ column: 'category', op: 'in', value: query.categories });
    if (query.statuses?.length) filters.push({ column: 'status', op: 'in', value: query.statuses });
    if (query.days) {
      filters.push({
        column: 'created_at',
        op: 'gte',
        value: new Date(Date.now() - query.days * 86_400_000).toISOString(),
      });
    }
    if (query.minCpi) filters.push({ column: 'cpi', op: 'gte', value: query.minCpi });
    if (query.bbox) {
      filters.push(
        { column: 'latitude', op: 'gte', value: query.bbox.minLat },
        { column: 'latitude', op: 'lte', value: query.bbox.maxLat },
        { column: 'longitude', op: 'gte', value: query.bbox.minLng },
        { column: 'longitude', op: 'lte', value: query.bbox.maxLng },
      );
    }

    const search = query.q ? sanitizeSearch(query.q) : '';
    const limit = query.limit ?? 300;
    const offset = query.offset ?? 0;

    const { data, count, error } = await gateway.select<
      MapPoint & { is_public: boolean; description: string | null }
    >('map_points_api', {
      select: 'id, public_id, category, status, latitude, longitude, created_at, thumbnail, cpi, description, is_public',
      filters,
      or: search ? `public_id.ilike.*${search}*,description.ilike.*${search}*` : undefined,
      order: { column: query.minCpi ? 'cpi' : 'created_at', ascending: false },
      limit,
      offset,
      withCount: true,
    });
    if (error) fail(error, '查询地图点位失败');

    const points: MapPoint[] = data.map((row) => ({
      id: row.id,
      public_id: row.public_id,
      category: row.category,
      status: row.status,
      latitude: num(row.latitude),
      longitude: num(row.longitude),
      created_at: row.created_at,
      thumbnail: row.thumbnail ?? null,
      cpi: row.cpi === null || row.cpi === undefined ? null : num(row.cpi),
      description: row.description ?? '',
    }));

    // 服务端使用 service role，RLS 不生效，这里显式统计待审核数量
    const hidden = await gateway.select('map_points_api', {
      filters: [{ column: 'is_public', op: 'eq', value: false }],
      countOnly: true,
    });

    return {
      points,
      total: count ?? points.length,
      hiddenUnreviewed: query.includeUnreviewed ? 0 : hidden.count ?? 0,
    };
  }

  async function getPublicReport(ref: string): Promise<PublicReportDetail | null> {
    const row = await fetchReportRow(
      ref,
      '*, report_images(*), report_status_history(*), priority_scores(*)',
    );
    if (!row) return null;

    const report = toReportWithRelations(row);
    const isPublic = report.is_public && !['invalid', 'duplicate'].includes(report.status);
    const blurred = privacyBlur(
      { lat: report.latitude, lng: report.longitude },
      report.id,
      PRIVACY_GRID_METERS,
    );

    const nearby = await nearbyReports(report.latitude, report.longitude, 150);
    const stats = clusterStats(report, nearby.map((item) => ({ ...item } as unknown as Report)), 150);

    const { data: duplicates } = await gateway.select<CandidateRow>('duplicate_candidates', {
      select: '*, candidate:candidate_report_id(id, public_id)',
      filters: [
        { column: 'report_id', op: 'eq', value: report.id },
        { column: 'review_status', op: 'eq', value: 'confirmed' },
      ],
      limit: 1,
    });
    const duplicateRow = duplicates[0];
    const duplicateTarget = duplicateRow ? one(duplicateRow.candidate) : null;

    return {
      ...report,
      // 公开页面不回传 AI 原始结果
      ai: null,
      display_latitude: isPublic ? report.public_latitude : blurred.lat,
      display_longitude: isPublic ? report.public_longitude : blurred.lng,
      blur_offset_m: blurred.offsetMeters,
      visibility: isPublic ? 'public' : 'restricted',
      duplicate_of: duplicateTarget
        ? {
            id: duplicateTarget.id,
            public_id: duplicateTarget.public_id,
            score: num(duplicateRow.score),
            reasons: duplicateRow.reasons ?? [],
          }
        : null,
      nearby: { nearby: stats.nearby, same_category: stats.sameCategory, nearest_m: stats.nearestM },
      history: (row.report_status_history ?? []).sort((a, b) => a.created_at.localeCompare(b.created_at)),
    };
  }

  async function getRecentPublicReports(limit = 6): Promise<ReportWithRelations[]> {
    const { rows } = await selectReports('reports_api', {
      select: '*, report_images(*), priority_scores(*)',
      filters: [
        { column: 'is_public', op: 'eq', value: true },
        { column: 'status', op: 'in', value: publicStatuses() },
      ],
      order: { column: 'created_at', ascending: false },
      limit,
    });
    return rows.map(toReportWithRelations);
  }

  async function getPublicStats(): Promise<PublicStats> {
    const { data, error } = await gateway.rpc<PublicStats>('api_public_stats');
    if (error) fail(error, '读取公开统计失败');
    if (!data) {
      return {
        total: 0,
        resolved: 0,
        pending: 0,
        inProgress: 0,
        averageHours: null,
        byCategory: CATEGORY_ORDER.map((category) => ({ category, count: 0 })),
        coverageDays: 1,
      };
    }
    return {
      ...data,
      byCategory: CATEGORY_ORDER.map(
        (category) => data.byCategory?.find((item) => item.category === category) ?? { category, count: 0 },
      ),
    };
  }

  async function loadAnalyticsInput() {
    const [reportsResult, prioritiesResult, historyResult] = await Promise.all([
      selectReports('reports_api', { select: '*', limit: 5000 }),
      gateway.select<PriorityRow>('priority_scores', { select: '*', limit: 5000 }),
      gateway.select<HistoryRow>('report_status_history', { select: '*', limit: 20000 }),
    ]);
    if (reportsResult.count && reportsResult.count > reportsResult.rows.length) {
      // 超过 5000 条时分析口径会退化，提示改用 SQL 聚合
      console.warn('[civicsense] analytics 只读取了前 5000 条报告，建议在 Supabase 侧改用物化视图');
    }
    if (prioritiesResult.error) fail(prioritiesResult.error, '读取优先级失败');
    if (historyResult.error) fail(historyResult.error, '读取状态历史失败');

    return {
      reports: reportsResult.rows.map(unblurredToReport),
      priorities: prioritiesResult.data.map((row) => toPriority(row) as PriorityScore),
      history: historyResult.data,
    };
  }

  async function getAnalytics(): Promise<AnalyticsSummary> {
    const input = await loadAnalyticsInput();
    return buildSummary({ ...input, center: MAP_DEFAULT_CENTER, days: 30 });
  }

  async function getHeatPoints() {
    const input = await loadAnalyticsInput();
    return buildHeatPoints(input.reports, input.priorities, 120);
  }

  async function createReport(input: CreateReportInput): Promise<CreateReportResult> {
    for (const path of input.image_paths) {
      // 服务端使用 service role，必须在这里挡住任意路径
      if (!IMAGE_PATH_RE.test(path)) {
        throw new ValidationError('照片路径不合法，请重新上传', { image_paths: '照片路径不合法' });
      }
    }

    const nearby = await nearbyReports(input.latitude, input.longitude, 150);
    const now = new Date().toISOString();

    const { data: inserted, error } = await gateway.insert<ReportRow>('reports', {
      category: input.category,
      description: input.description.trim(),
      latitude: input.latitude,
      longitude: input.longitude,
      location_accuracy_m: input.location_accuracy_m,
      location_source: input.location_source,
      status: 'pending_review',
      is_public: false,
    }, '*');
    if (error || !inserted[0]) fail(error, '创建报告失败');
    const created = inserted[0];

    if (input.image_paths.length > 0) {
      const imagesResult = await gateway.insert('report_images', input.image_paths.map((path) => ({
        report_id: created.id,
        storage_path: path,
        mime_type: path.endsWith('.png') ? 'image/png' : path.endsWith('.webp') ? 'image/webp' : 'image/jpeg',
        size_bytes: 0,
      })));
      if (imagesResult.error) fail(imagesResult.error, '保存照片元数据失败');
    }

    await gateway.insert('report_status_history', {
      report_id: created.id,
      old_status: null,
      new_status: 'pending_review',
      note: '居民提交报告',
    });

    const matches = findDuplicateCandidates(
      {
        id: created.id,
        category: created.category,
        status: created.status,
        created_at: created.created_at,
        latitude: num(created.latitude),
        longitude: num(created.longitude),
      },
      nearby.map((item) => ({ ...item })),
    ).slice(0, 5);

    let duplicates: DuplicateCandidate[] = [];
    if (matches.length > 0) {
      const rows = matches.map((match) => ({
        report_id: created.id,
        candidate_report_id: match.candidateReportId,
        distance_m: match.distanceM,
        time_gap_hours: match.timeGapHours,
        score: match.score,
        reasons: match.reasons,
        review_status: 'pending' as const,
      }));
      const dupResult = await gateway.insert<CandidateRow>('duplicate_candidates', rows);
      if (dupResult.error) fail(dupResult.error, '保存重复候选失败');
      duplicates = dupResult.data.map((row) => toCandidate(row, created.id));
    }

    const suggestion = suggestCpiInputs({
      category: created.category,
      description: created.description ?? '',
      daysOpen: 0,
      nearbySameCategoryCount: nearby.filter((item) => item.category === created.category).length,
      nearbyTotalCount: nearby.length,
      hasImage: input.image_paths.length > 0,
    });
    const cpi = computeCpi(suggestion.input);
    const priorityResult = await gateway.insert<PriorityRow>('priority_scores', {
      report_id: created.id,
      severity: suggestion.input.severity,
      exposure: suggestion.input.exposure,
      frequency: suggestion.input.frequency,
      duration: suggestion.input.duration,
      cpi: cpi.cpi,
      reason: `系统建议分值：${suggestion.rationale.join('；')}`,
    });
    if (priorityResult.error || !priorityResult.data[0]) fail(priorityResult.error, '保存优先级失败');

    void now;

    return {
      report: unblurredToReport(created),
      duplicates,
      priority: toPriority(priorityResult.data[0]) as PriorityScore,
    };
  }

  async function getAdminReport(ref: string): Promise<AdminReportView | null> {
    const row = await fetchReportRow(ref);
    return row ? toAdminView(row) : null;
  }

  async function listAdminReports(query: AdminListQuery = {}): Promise<AdminListResult> {
    const filters: Filter[] = [];
    if (query.categories?.length) {
      filters.push({ column: 'confirmed_category', op: 'in', value: query.categories });
    }
    if (query.statuses?.length) filters.push({ column: 'status', op: 'in', value: query.statuses });
    if (query.days) {
      filters.push({
        column: 'created_at',
        op: 'gte',
        value: new Date(Date.now() - query.days * 86_400_000).toISOString(),
      });
    }

    const search = query.q ? sanitizeSearch(query.q) : '';
    const pageSize = query.pageSize ?? 12;
    const page = Math.max(1, query.page ?? 1);

    const { data, count, error } = await gateway.select<ReportRow>('reports_api', {
      select: ADMIN_SELECT,
      filters,
      or: search ? `public_id.ilike.*${search}*,description.ilike.*${search}*` : undefined,
      order: { column: 'created_at', ascending: false },
      limit: pageSize,
      offset: (page - 1) * pageSize,
      withCount: true,
    });
    if (error) fail(error, '查询报告列表失败');

    let items = data.map(toAdminView);
    if (query.minCpi) {
      items = items.filter((item) => (item.priority?.cpi ?? 0) >= query.minCpi!);
    }
    if (query.sort === 'priority') {
      items = [...items].sort((a, b) => (b.priority?.cpi ?? 0) - (a.priority?.cpi ?? 0));
    }

    const total = count ?? items.length;
    return {
      items,
      total,
      page,
      pageSize,
      pageCount: Math.max(1, Math.ceil(total / pageSize)),
    };
  }

  async function updateReportStatus(ref: string, input: StatusUpdateInput): Promise<AdminReportView> {
    const { data, error } = await gateway.rpc<{ ok?: boolean; public_id?: string }>('api_update_status', {
      p_ref: ref,
      p_status: input.status,
      p_note: input.note,
      p_category: input.confirmed_category ?? null,
      p_actor: input.actor,
    });
    if (error) {
      if (/不存在/.test(error.message)) throw new NotFoundError('报告不存在');
      if (/不允许/.test(error.message)) throw new AppError(error.message, 409, 'conflict');
      fail(error, '更新状态失败');
    }
    const publicId = data?.public_id;
    if (!publicId) throw new NotFoundError('报告不存在');
    const updated = await getAdminReport(publicId);
    if (!updated) throw new NotFoundError('报告不存在');
    return updated;
  }

  async function upsertPriority(
    ref: string,
    input: PriorityUpdateInput,
  ): Promise<PriorityUpdateResult> {
    const report = await getAdminReport(ref);
    if (!report) throw new NotFoundError('报告不存在');

    const result = computeCpi(input);
    const { error } = await gateway.upsert(
      'priority_scores',
      {
        report_id: report.id,
        severity: input.severity,
        exposure: input.exposure,
        frequency: input.frequency,
        duration: input.duration,
        cpi: result.cpi,
        reason: input.reason.trim(),
        updated_by: null,
        updated_at: new Date().toISOString(),
      },
      'report_id',
    );
    if (error) fail(error, '保存优先级失败');

    const { data } = await gateway.select<PriorityRow>('priority_scores', {
      filters: [{ column: 'report_id', op: 'eq', value: report.id }],
      limit: 1,
    });
    const priority = toPriority(data[0]);
    if (!priority) fail(null, '保存优先级失败');

    return { priority: priority!, parts: result };
  }

  async function reviewDuplicateCandidate(
    ref: string,
    candidateId: string,
    reviewStatus: DuplicateReviewStatus,
  ): Promise<AdminReportView> {
    const report = await getAdminReport(ref);
    if (!report) throw new NotFoundError('报告不存在');

    const { error } = await gateway.update(
      'duplicate_candidates',
      { review_status: reviewStatus },
      [{ column: 'id', op: 'eq', value: candidateId }],
    );
    if (error) fail(error, '更新重复候选失败');

    const updated = await getAdminReport(report.public_id);
    if (!updated) throw new NotFoundError('报告不存在');
    return updated;
  }

  async function deleteReport(ref: string, input: DeleteReportInput): Promise<DeleteReportResult> {
    const { data, error } = await gateway.rpc<{ public_id?: string; removed_images?: number }>(
      'api_delete_report',
      { p_ref: ref, p_actor: input.actor, p_reason: input.reason },
    );
    if (error) {
      if (/不存在/.test(error.message)) throw new NotFoundError('报告不存在');
      fail(error, '删除报告失败');
    }
    return {
      public_id: data?.public_id ?? ref,
      removed_images: data?.removed_images ?? 0,
    };
  }

  async function getExportRows(query: AdminListQuery = {}): Promise<ExportRow[]> {
    const { items } = await listAdminReports({ ...query, page: 1, pageSize: 5000 });
    return items.map((report) => ({
      public_id: report.public_id,
      category: report.confirmed_category ?? report.category,
      ai_category: report.ai?.category ?? '',
      ai_confidence: report.ai ? Number(report.ai.confidence.toFixed(3)) : null,
      status: report.status,
      cpi: report.priority?.cpi ?? null,
      severity: report.priority?.severity ?? null,
      exposure: report.priority?.exposure ?? null,
      frequency: report.priority?.frequency ?? null,
      duration: report.priority?.duration ?? null,
      latitude: report.latitude,
      longitude: report.longitude,
      location_source: report.location_source,
      location_accuracy_m: report.location_accuracy_m,
      image_count: report.images.length,
      duplicate_candidates: report.duplicate_candidates.length,
      created_at: report.created_at,
      updated_at: report.updated_at,
      description: report.description,
    }));
  }

  async function getDeletionLog(limit = 10): Promise<DeletionLog[]> {
    const { data, error } = await gateway.select<DeletionLog>('report_deletion_log', {
      select: '*',
      order: { column: 'deleted_at', ascending: false },
      limit,
    });
    if (error) fail(error, '读取删除留痕失败');
    return data;
  }

  async function getReviewQueue(limit = 6): Promise<AdminReportView[]> {
    const { items } = await listAdminReports({
      statuses: ['pending_review'],
      pageSize: Math.max(limit, 12),
    });
    return [...items]
      .sort((a, b) => (b.priority?.cpi ?? 0) - (a.priority?.cpi ?? 0) || b.created_at.localeCompare(a.created_at))
      .slice(0, limit);
  }

  async function getDashboardData(): Promise<DashboardData> {
    const [summary, queue, recentResult, watchResult] = await Promise.all([
      getAnalytics(),
      getReviewQueue(8),
      selectReports('reports_api', {
        select: '*, report_images(*), priority_scores(*)',
        filters: [{ column: 'status', op: 'neq', value: 'duplicate' }],
        order: { column: 'created_at', ascending: false },
        limit: 6,
      }),
      gateway.select<CandidateRow>('duplicate_candidates', {
        select: '*, report:report_id(public_id), candidate:candidate_report_id(public_id)',
        filters: [{ column: 'review_status', op: 'eq', value: 'pending' }],
        order: { column: 'score', ascending: false },
        limit: 5,
      }),
    ]);

    if (watchResult.error) fail(watchResult.error, '读取重复候选失败');

    return {
      summary,
      queue,
      recent: recentResult.rows.map(toReportWithRelations),
      duplicateWatch: watchResult.data.map((row) => ({
        report_id: row.report_id,
        report_public_id: one(row.report)?.public_id ?? '',
        candidate_public_id: one(row.candidate)?.public_id ?? null,
        score: num(row.score),
        distance_m: num(row.distance_m),
        time_gap_hours: num(row.time_gap_hours),
        review_status: row.review_status,
        reasons: row.reasons ?? [],
      })),
    };
  }

  async function getSuggestionForReport(ref: string): Promise<CpiSuggestion | null> {
    const row = await fetchReportRow(ref, '*');
    if (!row) return null;
    const report = unblurredToReport(row);
    const nearby = await nearbyReports(report.latitude, report.longitude, 150);
    const suggestion = suggestCpiInputs({
      category: report.confirmed_category ?? report.category,
      description: report.description,
      daysOpen: daysBetween(report.created_at),
      nearbySameCategoryCount: nearby.filter(
        (item) => item.category === (report.confirmed_category ?? report.category),
      ).length,
      nearbyTotalCount: nearby.length,
      hasImage: true,
    });
    return { input: suggestion.input, rationale: suggestion.rationale };
  }

  return {
    listMapPoints,
    getPublicReport,
    getRecentPublicReports,
    getPublicStats,
    getAnalytics,
    getHeatPoints,
    createReport,
    getAdminReport,
    listAdminReports,
    updateReportStatus,
    upsertPriority,
    reviewDuplicateCandidate,
    deleteReport,
    getExportRows,
    getDeletionLog,
    getReviewQueue,
    getDashboardData,
    getSuggestionForReport,
  };
}

/** 默认实例：连接在首次调用时创建，导入本模块不会抛错 */
export const supabaseRepository: DataRepository = createSupabaseRepository(createSupabaseGateway());

