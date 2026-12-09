import { loadDb, mutateDb } from './store';
import {
  ALLOWED_TRANSITIONS,
  CATEGORY_ORDER,
  MAP_DEFAULT_CENTER,
  PRIVACY_GRID_METERS,
  STATUSES,
} from '../constants';
import type {
  AdminReportView,
  AiClassification,
  AnalyticsSummary,
  Category,
  Database,
  DeletionLog,
  DuplicateCandidate,
  DuplicateReason,
  DuplicateReviewStatus,
  MapPoint,
  PriorityScore,
  Report,
  ReportImage,
  ReportStatus,
  ReportStatusHistory,
  ReportWithRelations,
} from '../types';
import { haversineMeters, privacyBlur, type BBox, type LatLng } from '../algorithms/geo';
import { computeCpi, suggestCpiInputs } from '../algorithms/cpi';
import { findDuplicateCandidates } from '../algorithms/duplicates';
import { buildHeatPoints, buildSummary, clusterStats, type HeatPoint } from '../algorithms/analytics';
import { daysBetween, newId, nextPublicId } from '../utils';
import { ConflictError, NotFoundError, ValidationError } from '../errors';
import { uploadExists, deleteUpload } from '../storage';

const DUPLICATE_LOOKBACK_DAYS = 21;
const PUBLIC_STATUSES: ReportStatus[] = ['confirmed', 'in_progress', 'resolved'];

/* ------------------------------------------------------------------ */
/* 查询工具                                                            */
/* ------------------------------------------------------------------ */

export interface MapQuery {
  bbox?: BBox;
  categories?: Category[];
  statuses?: ReportStatus[];
  days?: number;
  minCpi?: number;
  q?: string;
  limit?: number;
  offset?: number;
  includeUnreviewed?: boolean;
}

function imagesFor(db: Database, reportId: string): ReportImage[] {
  return db.report_images.filter((img) => img.report_id === reportId);
}

function aiFor(db: Database, reportId: string): AiClassification | null {
  return (
    db.ai_classifications
      .filter((ai) => ai.report_id === reportId)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))[0] ?? null
  );
}

function priorityFor(db: Database, reportId: string): PriorityScore | null {
  return db.priority_scores.find((p) => p.report_id === reportId) ?? null;
}

function toReportWithRelations(db: Database, report: Report): ReportWithRelations {
  return {
    ...report,
    images: imagesFor(db, report.id),
    ai: aiFor(db, report.id),
    priority: priorityFor(db, report.id),
  };
}

function matchesQuery(report: Report, query: MapQuery, cpi: number | null): boolean {
  const category = report.confirmed_category ?? report.category;
  if (query.categories?.length && !query.categories.includes(category)) return false;
  if (query.statuses?.length && !query.statuses.includes(report.status)) return false;
  if (query.days) {
    const created = new Date(report.created_at).getTime();
    if (Number.isFinite(created)) {
      const ageDays = (Date.now() - created) / 86_400_000;
      if (ageDays > query.days) return false;
    }
  }
  if (query.minCpi && (cpi === null || cpi < query.minCpi)) return false;
  if (query.bbox) {
    const lat = report.is_public ? report.public_latitude : report.latitude;
    const lng = report.is_public ? report.public_longitude : report.longitude;
    if (
      lat < query.bbox.minLat ||
      lat > query.bbox.maxLat ||
      lng < query.bbox.minLng ||
      lng > query.bbox.maxLng
    ) {
      return false;
    }
  }
  if (query.q) {
    const needle = query.q.trim().toLowerCase();
    if (needle) {
      const haystack = `${report.public_id} ${report.description} ${category}`.toLowerCase();
      if (!haystack.includes(needle)) return false;
    }
  }
  return true;
}

/* ------------------------------------------------------------------ */
/* 公开地图 / 居民端                                                    */
/* ------------------------------------------------------------------ */

export async function listMapPoints(query: MapQuery = {}): Promise<{
  points: MapPoint[];
  total: number;
  hiddenUnreviewed: number;
}> {
  const db = await loadDb();
  const cpiByReport = new Map(db.priority_scores.map((p) => [p.report_id, p.cpi]));

  const visible = db.reports.filter((report) => {
    if (report.is_public) return !['invalid', 'duplicate'].includes(report.status);
    return Boolean(query.includeUnreviewed) && !['invalid', 'duplicate'].includes(report.status);
  });

  const filtered = visible.filter((report) =>
    matchesQuery(report, { ...query, bbox: undefined }, cpiByReport.get(report.id) ?? null),
  );

  const inBBox = query.bbox
    ? filtered.filter((report) => {
        const point = report.is_public
          ? { lat: report.public_latitude, lng: report.public_longitude }
          : { lat: report.latitude, lng: report.longitude };
        return (
          point.lat >= query.bbox!.minLat &&
          point.lat <= query.bbox!.maxLat &&
          point.lng >= query.bbox!.minLng &&
          point.lng <= query.bbox!.maxLng
        );
      })
    : filtered;

  const sorted = [...inBBox].sort((a, b) => {
    if (query.minCpi) {
      return (cpiByReport.get(b.id) ?? 0) - (cpiByReport.get(a.id) ?? 0);
    }
    return b.created_at.localeCompare(a.created_at);
  });

  const limit = query.limit ?? 300;
  const offset = query.offset ?? 0;
  const slice = sorted.slice(offset, offset + limit);

  const points: MapPoint[] = slice.map((report) => {
    const images = imagesFor(db, report.id);
    const point = report.is_public
      ? { lat: report.public_latitude, lng: report.public_longitude }
      : { lat: report.latitude, lng: report.longitude };
    return {
      id: report.id,
      public_id: report.public_id,
      category: report.confirmed_category ?? report.category,
      status: report.status,
      latitude: point.lat,
      longitude: point.lng,
      created_at: report.created_at,
      thumbnail: images[0]?.storage_path ?? null,
      cpi: cpiByReport.get(report.id) ?? null,
      description: report.description,
    };
  });

  const hiddenUnreviewed = db.reports.filter(
    (r) => !r.is_public && !['invalid', 'duplicate'].includes(r.status),
  ).length;

  return { points, total: sorted.length, hiddenUnreviewed: query.includeUnreviewed ? 0 : hiddenUnreviewed };
}

export interface PublicReportDetail extends ReportWithRelations {
  /** 公开页面只给隐私化坐标 */
  display_latitude: number;
  display_longitude: number;
  blur_offset_m: number;
  visibility: 'public' | 'restricted';
  duplicate_of: { id: string; public_id: string; score: number; reasons: DuplicateReason[] } | null;
  nearby: { nearby: number; same_category: number; nearest_m: number | null };
  history: ReportStatusHistory[];
}

export async function getPublicReport(ref: string): Promise<PublicReportDetail | null> {
  const db = await loadDb();
  const report =
    db.reports.find((r) => r.id === ref) ?? db.reports.find((r) => r.public_id.toLowerCase() === ref.toLowerCase());
  if (!report) return null;

  const blurred = privacyBlur(
    { lat: report.latitude, lng: report.longitude },
    report.id,
    PRIVACY_GRID_METERS,
  );

  const isPublic = report.is_public && !['invalid', 'duplicate'].includes(report.status);
  const dupRelation = db.duplicate_candidates.find(
    (c) => c.report_id === report.id && c.review_status === 'confirmed',
  );
  const dupTarget = dupRelation
    ? db.reports.find((r) => r.id === dupRelation.candidate_report_id)
    : undefined;

  return {
    ...toReportWithRelations(db, report),
    display_latitude: isPublic ? report.public_latitude : blurred.lat,
    display_longitude: isPublic ? report.public_longitude : blurred.lng,
    blur_offset_m: blurred.offsetMeters,
    visibility: isPublic ? 'public' : 'restricted',
    duplicate_of: dupTarget
      ? {
          id: dupTarget.id,
          public_id: dupTarget.public_id,
          score: dupRelation!.score,
          reasons: dupRelation!.reasons,
        }
      : null,
    nearby: (() => {
      const stats = clusterStats(report, db.reports, 150);
      return { nearby: stats.nearby, same_category: stats.sameCategory, nearest_m: stats.nearestM };
    })(),
    history: db.report_status_history
      .filter((h) => h.report_id === report.id)
      .sort((a, b) => a.created_at.localeCompare(b.created_at)),
  };
}

export async function getRecentPublicReports(limit = 6): Promise<ReportWithRelations[]> {
  const db = await loadDb();
  return db.reports
    .filter((r) => r.is_public && !['invalid', 'duplicate'].includes(r.status))
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, limit)
    .map((r) => toReportWithRelations(db, r));
}

export interface PublicStats {
  total: number;
  resolved: number;
  pending: number;
  inProgress: number;
  averageHours: number | null;
  byCategory: Array<{ category: Category; count: number }>;
  coverageDays: number;
}

export async function getPublicStats(): Promise<PublicStats> {
  const db = await loadDb();
  const visible = db.reports.filter((r) => r.is_public && !['invalid', 'duplicate'].includes(r.status));
  const resolved = db.reports.filter((r) => r.status === 'resolved');

  const durations: number[] = [];
  for (const report of resolved) {
    const event = db.report_status_history
      .filter((h) => h.report_id === report.id && h.new_status === 'resolved')
      .sort((a, b) => a.created_at.localeCompare(b.created_at))[0];
    if (!event) continue;
    const hours =
      (new Date(event.created_at).getTime() - new Date(report.created_at).getTime()) / 3_600_000;
    if (Number.isFinite(hours) && hours >= 0) durations.push(hours);
  }

  const oldest = db.reports.reduce((acc, r) => (r.created_at < acc ? r.created_at : acc), db.seeded_at);

  return {
    total: visible.length,
    resolved: resolved.length,
    pending: db.reports.filter((r) => r.status === 'pending_review').length,
    inProgress: db.reports.filter((r) => r.status === 'in_progress').length,
    averageHours: durations.length ? durations.reduce((a, b) => a + b, 0) / durations.length : null,
    byCategory: CATEGORY_ORDER.map((category) => ({
      category,
      count: visible.filter((r) => (r.confirmed_category ?? r.category) === category).length,
    })),
    coverageDays: Math.max(1, Math.round(daysBetween(oldest))),
  };
}

export async function getAnalytics(): Promise<AnalyticsSummary> {
  const db = await loadDb();
  return buildSummary({
    reports: db.reports,
    priorities: db.priority_scores,
    history: db.report_status_history,
    center: MAP_DEFAULT_CENTER,
    days: 30,
  });
}

export async function getHeatPoints(): Promise<HeatPoint[]> {
  const db = await loadDb();
  return buildHeatPoints(db.reports, db.priority_scores, 120);
}

/* ------------------------------------------------------------------ */
/* 创建报告                                                            */
/* ------------------------------------------------------------------ */

export interface CreateReportInput {
  category: Category;
  description: string;
  latitude: number;
  longitude: number;
  location_accuracy_m: number | null;
  location_source: 'geolocation' | 'manual';
  image_paths: string[];
}

export interface CreateReportResult {
  report: Report;
  duplicates: DuplicateCandidate[];
  priority: PriorityScore;
}

export async function createReport(input: CreateReportInput): Promise<CreateReportResult> {
  // 服务端再次确认图片真实存在，避免只信任前端
  for (const relative of input.image_paths) {
    const exists = await uploadExists(relative);
    if (!exists) throw new ValidationError('照片已失效，请重新上传', { image_paths: '照片已失效，请重新上传' });
  }

  return mutateDb((db) => {
    const id = newId('rpt');
    const now = new Date().toISOString();
    const blurred = privacyBlur(
      { lat: input.latitude, lng: input.longitude },
      id,
      PRIVACY_GRID_METERS,
    );

    const report: Report = {
      id,
      public_id: nextPublicId(db.reports.map((r) => r.public_id)),
      category: input.category,
      confirmed_category: null,
      description: input.description.trim(),
      latitude: Number(input.latitude.toFixed(6)),
      longitude: Number(input.longitude.toFixed(6)),
      public_latitude: Number(blurred.lat.toFixed(6)),
      public_longitude: Number(blurred.lng.toFixed(6)),
      location_accuracy_m: input.location_accuracy_m,
      location_source: input.location_source,
      status: 'pending_review',
      is_public: false,
      created_at: now,
      updated_at: now,
      created_by: null,
      review_note: null,
    };

    db.reports.push(report);

    for (const path of input.image_paths) {
      db.report_images.push({
        id: newId('img'),
        report_id: id,
        storage_path: path.startsWith('uploads/') ? path : `uploads/${path}`,
        mime_type: path.endsWith('.png') ? 'image/png' : path.endsWith('.webp') ? 'image/webp' : 'image/jpeg',
        size_bytes: 0,
        created_at: now,
      });
    }

    db.report_status_history.push({
      id: newId('hst'),
      report_id: id,
      old_status: null,
      new_status: 'pending_review',
      changed_by: null,
      note: '居民提交报告',
      created_at: now,
    });

    // 疑似重复候选
    const cutoff = Date.now() - DUPLICATE_LOOKBACK_DAYS * 86_400_000;
    const pool = db.reports.filter(
      (r) => r.id !== id && new Date(r.created_at).getTime() >= cutoff,
    );
    const matches = findDuplicateCandidates(
      {
        id,
        category: report.category,
        status: report.status,
        created_at: report.created_at,
        latitude: report.latitude,
        longitude: report.longitude,
      },
      pool,
    ).slice(0, 5);

    const duplicates: DuplicateCandidate[] = matches.map((match) => ({
      id: newId('dup'),
      report_id: id,
      candidate_report_id: match.candidateReportId,
      distance_m: match.distanceM,
      time_gap_hours: match.timeGapHours,
      score: match.score,
      reasons: match.reasons,
      review_status: 'pending',
      created_at: now,
    }));
    db.duplicate_candidates.push(...duplicates);

    // 初始优先级建议
    const nearby = db.reports.filter(
      (r) =>
        r.id !== id &&
        haversineMeters(
          { lat: r.latitude, lng: r.longitude },
          { lat: report.latitude, lng: report.longitude },
        ) <= 150,
    );
    const suggestion = suggestCpiInputs({
      category: report.category,
      description: report.description,
      daysOpen: 0,
      nearbySameCategoryCount: nearby.filter(
        (r) => (r.confirmed_category ?? r.category) === report.category,
      ).length,
      nearbyTotalCount: nearby.length,
      hasImage: input.image_paths.length > 0,
    });
    const cpi = computeCpi(suggestion.input);
    const priority: PriorityScore = {
      id: newId('pri'),
      report_id: id,
      severity: suggestion.input.severity,
      exposure: suggestion.input.exposure,
      frequency: suggestion.input.frequency,
      duration: suggestion.input.duration,
      cpi: cpi.cpi,
      reason: `系统建议分值：${suggestion.rationale.join('；')}`,
      updated_by: null,
      updated_at: now,
    };
    db.priority_scores.push(priority);

    return { report, duplicates, priority };
  });
}

/* ------------------------------------------------------------------ */
/* 管理端                                                              */
/* ------------------------------------------------------------------ */

export async function getAdminReport(ref: string): Promise<AdminReportView | null> {
  const db = await loadDb();
  const report =
    db.reports.find((r) => r.id === ref) ?? db.reports.find((r) => r.public_id.toLowerCase() === ref.toLowerCase());
  if (!report) return null;

  const candidates = db.duplicate_candidates
    .filter((c) => c.report_id === report.id || c.candidate_report_id === report.id)
    .map((c) => {
      const otherId = c.report_id === report.id ? c.candidate_report_id : c.report_id;
      const other = db.reports.find((r) => r.id === otherId);
      return { ...c, candidate_public_id: other?.public_id ?? null };
    })
    .sort((a, b) => b.score - a.score);

  const history = db.report_status_history
    .filter((h) => h.report_id === report.id)
    .sort((a, b) => a.created_at.localeCompare(b.created_at));

  return {
    ...toReportWithRelations(db, report),
    duplicate_candidates: candidates,
    history,
  };
}

export interface AdminListQuery {
  q?: string;
  categories?: Category[];
  statuses?: ReportStatus[];
  days?: number;
  minCpi?: number;
  sort?: 'recent' | 'priority';
  page?: number;
  pageSize?: number;
}

export interface AdminListResult {
  items: AdminReportView[];
  total: number;
  page: number;
  pageSize: number;
  pageCount: number;
}

export async function listAdminReports(query: AdminListQuery = {}): Promise<AdminListResult> {
  const db = await loadDb();
  const cpiByReport = new Map(db.priority_scores.map((p) => [p.report_id, p.cpi]));

  const filtered = db.reports.filter((report) => {
    if (!matchesQuery(report, { ...query, bbox: undefined }, cpiByReport.get(report.id) ?? null)) return false;
    return true;
  });

  const sorted = [...filtered].sort((a, b) => {
    if (query.sort === 'priority') {
      return (cpiByReport.get(b.id) ?? 0) - (cpiByReport.get(a.id) ?? 0);
    }
    return b.created_at.localeCompare(a.created_at);
  });

  const pageSize = query.pageSize ?? 12;
  const page = Math.max(1, query.page ?? 1);
  const pageCount = Math.max(1, Math.ceil(sorted.length / pageSize));
  const slice = sorted.slice((page - 1) * pageSize, page * pageSize);

  return {
    items: slice.map((report) => {
      const candidates = db.duplicate_candidates
        .filter((c) => c.report_id === report.id || c.candidate_report_id === report.id)
        .map((c) => {
          const otherId = c.report_id === report.id ? c.candidate_report_id : c.report_id;
          const other = db.reports.find((r) => r.id === otherId);
          return { ...c, candidate_public_id: other?.public_id ?? null };
        })
        .sort((a, b) => b.score - a.score);
      return {
        ...toReportWithRelations(db, report),
        duplicate_candidates: candidates,
        history: db.report_status_history.filter((h) => h.report_id === report.id),
      } satisfies AdminReportView;
    }),
    total: sorted.length,
    page,
    pageSize,
    pageCount,
  };
}

export interface StatusUpdateInput {
  status: ReportStatus;
  note: string;
  confirmed_category?: Category;
  actor: string;
}

export async function updateReportStatus(ref: string, input: StatusUpdateInput): Promise<AdminReportView> {
  return mutateDb((db) => {
    const report =
      db.reports.find((r) => r.id === ref) ??
      db.reports.find((r) => r.public_id.toLowerCase() === ref.toLowerCase());
    if (!report) throw new NotFoundError('报告不存在');

    if (report.status !== input.status) {
      const allowed = ALLOWED_TRANSITIONS[report.status] ?? [];
      if (!allowed.includes(input.status)) {
        throw new ConflictError(
          `不允许从「${STATUSES[report.status].label}」直接变更为「${STATUSES[input.status].label}」`,
        );
      }
    }

    const now = new Date().toISOString();
    const previous = report.status;

    report.status = input.status;
    report.updated_at = now;
    report.review_note = input.note.trim();
    if (input.confirmed_category) report.confirmed_category = input.confirmed_category;
    if (PUBLIC_STATUSES.includes(input.status)) report.is_public = true;
    if (input.status === 'invalid' || input.status === 'duplicate') report.is_public = false;

    if (previous !== input.status) {
      db.report_status_history.push({
        id: newId('hst'),
        report_id: report.id,
        old_status: previous,
        new_status: input.status,
        changed_by: input.actor,
        note: input.note.trim(),
        created_at: now,
      });
    }

    return buildAdminView(db, report);
  });
}

function buildAdminView(db: Database, report: Report): AdminReportView {
  return {
    ...toReportWithRelations(db, report),
    duplicate_candidates: db.duplicate_candidates
      .filter((c) => c.report_id === report.id || c.candidate_report_id === report.id)
      .map((c) => {
        const otherId = c.report_id === report.id ? c.candidate_report_id : c.report_id;
        const other = db.reports.find((r) => r.id === otherId);
        return { ...c, candidate_public_id: other?.public_id ?? null };
      })
      .sort((a, b) => b.score - a.score),
    history: db.report_status_history
      .filter((h) => h.report_id === report.id)
      .sort((a, b) => a.created_at.localeCompare(b.created_at)),
  };
}

export interface PriorityUpdateInput {
  severity: number;
  exposure: number;
  frequency: number;
  duration: number;
  reason: string;
  actor: string;
}

export async function upsertPriority(
  ref: string,
  input: PriorityUpdateInput,
): Promise<{ priority: PriorityScore; parts: ReturnType<typeof computeCpi> }> {
  return mutateDb((db) => {
    const report =
      db.reports.find((r) => r.id === ref) ??
      db.reports.find((r) => r.public_id.toLowerCase() === ref.toLowerCase());
    if (!report) throw new NotFoundError('报告不存在');

    const result = computeCpi(input);
    const now = new Date().toISOString();
    let priority = db.priority_scores.find((p) => p.report_id === report.id);

    if (priority) {
      priority.severity = input.severity;
      priority.exposure = input.exposure;
      priority.frequency = input.frequency;
      priority.duration = input.duration;
      priority.cpi = result.cpi;
      priority.reason = input.reason.trim();
      priority.updated_by = input.actor;
      priority.updated_at = now;
    } else {
      priority = {
        id: newId('pri'),
        report_id: report.id,
        severity: input.severity,
        exposure: input.exposure,
        frequency: input.frequency,
        duration: input.duration,
        cpi: result.cpi,
        reason: input.reason.trim(),
        updated_by: input.actor,
        updated_at: now,
      };
      db.priority_scores.push(priority);
    }

    report.updated_at = now;
    return { priority, parts: result };
  });
}

export async function reviewDuplicateCandidate(
  ref: string,
  candidateId: string,
  reviewStatus: DuplicateReviewStatus,
): Promise<AdminReportView> {
  return mutateDb((db) => {
    const report =
      db.reports.find((r) => r.id === ref) ??
      db.reports.find((r) => r.public_id.toLowerCase() === ref.toLowerCase());
    if (!report) throw new NotFoundError('报告不存在');

    const candidate = db.duplicate_candidates.find((c) => c.id === candidateId);
    if (!candidate) throw new NotFoundError('重复候选不存在');

    candidate.review_status = reviewStatus;
    report.updated_at = new Date().toISOString();

    return buildAdminView(db, report);
  });
}

/* ------------------------------------------------------------------ */
/* 删除与导出（数据保留策略）                                           */
/* ------------------------------------------------------------------ */

export interface DeleteReportInput {
  actor: string;
  reason: string;
}

export interface DeleteReportResult {
  public_id: string;
  removed_images: number;
}

/**
 * 物理删除一条报告及其全部关联记录，并写入最小化的删除留痕。
 * 顺序：数据库先删（保证一致性）→ 再删磁盘文件（失败只影响存储占用）。
 */
export async function deleteReport(
  ref: string,
  input: DeleteReportInput,
): Promise<DeleteReportResult> {
  const db = await loadDb();
  const target =
    db.reports.find((r) => r.id === ref) ??
    db.reports.find((r) => r.public_id.toLowerCase() === ref.toLowerCase());
  if (!target) throw new NotFoundError('报告不存在');

  const imagePaths = db.report_images
    .filter((image) => image.report_id === target.id)
    .map((image) => image.storage_path);

  const result = await mutateDb((database) => {
    const report =
      database.reports.find((r) => r.id === target.id) ??
      throwNotFound();
    const removedImages = database.report_images.filter((i) => i.report_id === report.id).length;

    const now = new Date().toISOString();
    database.deletion_log = [
      ...(database.deletion_log ?? []),
      {
        id: newId('del'),
        report_public_id: report.public_id,
        category: report.confirmed_category ?? report.category,
        status: report.status,
        created_at: report.created_at,
        deleted_by: input.actor,
        deleted_at: now,
        reason: input.reason.trim(),
        removed_images: removedImages,
      },
    ];

    database.reports = database.reports.filter((r) => r.id !== report.id);
    database.report_images = database.report_images.filter((i) => i.report_id !== report.id);
    database.ai_classifications = database.ai_classifications.filter((i) => i.report_id !== report.id);
    database.priority_scores = database.priority_scores.filter((i) => i.report_id !== report.id);
    database.report_status_history = database.report_status_history.filter((i) => i.report_id !== report.id);
    database.duplicate_candidates = database.duplicate_candidates.filter(
      (c) => c.report_id !== report.id && c.candidate_report_id !== report.id,
    );

    return { public_id: report.public_id, removed_images: removedImages };
  });

  for (const path of imagePaths) {
    if (path.startsWith('uploads/')) {
      await deleteUpload(path.replace(/^uploads\//, ''));
    }
  }

  return result;
}

function throwNotFound(): never {
  throw new NotFoundError('报告不存在');
}

export interface ExportRow {
  public_id: string;
  category: string;
  ai_category: string;
  ai_confidence: number | null;
  status: string;
  cpi: number | null;
  severity: number | null;
  exposure: number | null;
  frequency: number | null;
  duration: number | null;
  latitude: number;
  longitude: number;
  location_source: string;
  location_accuracy_m: number | null;
  image_count: number;
  duplicate_candidates: number;
  created_at: string;
  updated_at: string;
  description: string;
}

/** 导出用：复用列表筛选条件，返回全部命中记录（不分页展示用） */
export async function getExportRows(query: AdminListQuery = {}): Promise<ExportRow[]> {
  const { items } = await listAdminReports({ ...query, page: 1, pageSize: 100_000 });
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

export async function getDeletionLog(limit = 10): Promise<DeletionLog[]> {
  const db = await loadDb();
  return [...(db.deletion_log ?? [])].sort((a, b) => b.deleted_at.localeCompare(a.deleted_at)).slice(0, limit);
}
/* ------------------------------------------------------------------ */
/* 管理端辅助查询                                                       */
/* ------------------------------------------------------------------ */

export interface QueueItem extends AdminReportView {
  cpi: number;
}

export async function getReviewQueue(limit = 6): Promise<AdminReportView[]> {
  const db = await loadDb();
  return db.reports
    .filter((r) => r.status === 'pending_review')
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, limit)
    .map((r) => buildAdminView(db, r));
}

export async function getDashboardData(): Promise<{
  summary: AnalyticsSummary;
  queue: AdminReportView[];
  recent: ReportWithRelations[];
  duplicateWatch: Array<{
    report_id: string;
    report_public_id: string;
    candidate_public_id: string | null;
    score: number;
    distance_m: number;
    time_gap_hours: number;
    review_status: DuplicateReviewStatus;
    reasons: DuplicateReason[];
  }>;
}> {
  const db = await loadDb();
  const summary = buildSummary({
    reports: db.reports,
    priorities: db.priority_scores,
    history: db.report_status_history,
    center: MAP_DEFAULT_CENTER,
    days: 30,
  });

  const queue = db.reports
    .filter((r) => r.status === 'pending_review')
    .sort((a, b) => {
      const aCpi = priorityFor(db, a.id)?.cpi ?? 0;
      const bCpi = priorityFor(db, b.id)?.cpi ?? 0;
      if (bCpi !== aCpi) return bCpi - aCpi;
      return b.created_at.localeCompare(a.created_at);
    })
    .slice(0, 8)
    .map((r) => buildAdminView(db, r));

  const recent = db.reports
    .filter((r) => r.status !== 'duplicate')
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, 6)
    .map((r) => toReportWithRelations(db, r));

  const duplicateWatch = db.duplicate_candidates
    .filter((c) => c.review_status === 'pending')
    .sort((a, b) => b.score - a.score)
    .slice(0, 5)
    .map((c) => ({
      report_id: c.report_id,
      report_public_id: db.reports.find((r) => r.id === c.report_id)?.public_id ?? '',
      candidate_public_id: db.reports.find((r) => r.id === c.candidate_report_id)?.public_id ?? null,
      score: c.score,
      distance_m: c.distance_m,
      time_gap_hours: c.time_gap_hours,
      review_status: c.review_status,
      reasons: c.reasons,
    }));

  return { summary, queue, recent, duplicateWatch };
}

export async function getSuggestionForReport(ref: string): Promise<{
  input: ReturnType<typeof suggestCpiInputs>['input'];
  rationale: string[];
} | null> {
  const db = await loadDb();
  const report =
    db.reports.find((r) => r.id === ref) ?? db.reports.find((r) => r.public_id === ref);
  if (!report) return null;
  const nearby = db.reports.filter(
    (r) =>
      r.id !== report.id &&
      haversineMeters(
        { lat: r.latitude, lng: r.longitude },
        { lat: report.latitude, lng: report.longitude },
      ) <= 150,
  );
  return suggestCpiInputs({
    category: report.confirmed_category ?? report.category,
    description: report.description,
    daysOpen: daysBetween(report.created_at),
    nearbySameCategoryCount: nearby.filter(
      (r) => (r.confirmed_category ?? r.category) === (report.confirmed_category ?? report.category),
    ).length,
    nearbyTotalCount: nearby.length,
    hasImage: imagesFor(db, report.id).length > 0,
  });
}

export function distanceM(a: LatLng, b: LatLng): number {
  return haversineMeters(a, b);
}

export { CATEGORY_ORDER, STATUSES };
