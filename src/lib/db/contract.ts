import type { BBox } from '../algorithms/geo';
import type { CpiInput, CpiResult } from '../algorithms/cpi';
import type { HeatPoint } from '../algorithms/analytics';
import type {
  AdminReportView,
  AnalyticsSummary,
  Category,
  DeletionLog,
  DuplicateCandidate,
  DuplicateReviewStatus,
  MapPoint,
  PriorityScore,
  Report,
  ReportStatus,
  ReportStatusHistory,
  ReportWithRelations,
} from '../types';

/**
 * 数据层契约
 * ----------
 * 页面与 API 只依赖本文件中的类型与 `DataRepository`。
 * 具体实现有两套，由环境变量 DATA_BACKEND 选择：
 *   - local    本地 JSON 存储（默认，零依赖，见 src/lib/db/repo.ts）
 *   - supabase PostgreSQL + PostGIS + RLS（见 src/lib/db/supabase/repo.ts）
 * 切换实现不需要改动任何页面代码。
 */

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

export interface MapPointsResult {
  points: MapPoint[];
  total: number;
  hiddenUnreviewed: number;
}

export interface PublicReportDetail extends ReportWithRelations {
  /** 公开页面只给隐私化坐标 */
  display_latitude: number;
  display_longitude: number;
  blur_offset_m: number;
  visibility: 'public' | 'restricted';
  duplicate_of: {
    id: string;
    public_id: string;
    score: number;
    reasons: DuplicateCandidate['reasons'];
  } | null;
  nearby: { nearby: number; same_category: number; nearest_m: number | null };
  history: ReportStatusHistory[];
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

export interface StatusUpdateInput {
  status: ReportStatus;
  note: string;
  confirmed_category?: Category;
  actor: string;
}

export interface PriorityUpdateInput {
  severity: number;
  exposure: number;
  frequency: number;
  duration: number;
  reason: string;
  actor: string;
}

export interface DeleteReportInput {
  actor: string;
  reason: string;
}

export interface DeleteReportResult {
  public_id: string;
  removed_images: number;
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

export interface DuplicateWatchItem {
  report_id: string;
  report_public_id: string;
  candidate_public_id: string | null;
  score: number;
  distance_m: number;
  time_gap_hours: number;
  review_status: DuplicateReviewStatus;
  reasons: DuplicateCandidate['reasons'];
}

export interface DashboardData {
  summary: AnalyticsSummary;
  queue: AdminReportView[];
  recent: ReportWithRelations[];
  duplicateWatch: DuplicateWatchItem[];
}

export interface CpiSuggestion {
  input: CpiInput;
  rationale: string[];
}

export interface PriorityUpdateResult {
  priority: PriorityScore;
  parts: CpiResult;
}

/** 两套实现共同遵守的接口 */
export interface DataRepository {
  listMapPoints(query?: MapQuery): Promise<MapPointsResult>;
  getPublicReport(ref: string): Promise<PublicReportDetail | null>;
  getRecentPublicReports(limit?: number): Promise<ReportWithRelations[]>;
  getPublicStats(): Promise<PublicStats>;
  getAnalytics(): Promise<AnalyticsSummary>;
  getHeatPoints(): Promise<HeatPoint[]>;
  createReport(input: CreateReportInput): Promise<CreateReportResult>;
  getAdminReport(ref: string): Promise<AdminReportView | null>;
  listAdminReports(query?: AdminListQuery): Promise<AdminListResult>;
  updateReportStatus(ref: string, input: StatusUpdateInput): Promise<AdminReportView>;
  upsertPriority(ref: string, input: PriorityUpdateInput): Promise<PriorityUpdateResult>;
  reviewDuplicateCandidate(
    ref: string,
    candidateId: string,
    reviewStatus: DuplicateReviewStatus,
  ): Promise<AdminReportView>;
  deleteReport(ref: string, input: DeleteReportInput): Promise<DeleteReportResult>;
  getExportRows(query?: AdminListQuery): Promise<ExportRow[]>;
  getDeletionLog(limit?: number): Promise<DeletionLog[]>;
  getReviewQueue(limit?: number): Promise<AdminReportView[]>;
  getDashboardData(): Promise<DashboardData>;
  getSuggestionForReport(ref: string): Promise<CpiSuggestion | null>;
}

export type { HeatPoint };
