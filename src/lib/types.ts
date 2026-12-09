/**
 * CivicSense — 领域类型定义
 * 与 docs/schema.sql 中的表结构一一对应（snake_case 字段名保持一致，
 * 便于后续从本地 JSON 存储平滑迁移到 Supabase / PostgreSQL）。
 */

/** 首版问题类别：仅限照片中可观察到的现象 */
export type Category = 'road_damage' | 'overflowing_bins' | 'other' | 'uncertain';

/** 报告状态机：待核实 → 已确认 → 处理中 → 已处理 / 无效 / 重复 */
export type ReportStatus =
  | 'pending_review'
  | 'confirmed'
  | 'in_progress'
  | 'resolved'
  | 'invalid'
  | 'duplicate';

/** 重复候选的审核状态（系统只提示，从不自动合并） */
export type DuplicateReviewStatus = 'pending' | 'confirmed' | 'dismissed';

/** 用户角色：角色只能由服务端设置，不能被普通用户提交修改 */
export type Role = 'resident' | 'reviewer' | 'admin';

export interface Profile {
  id: string;
  display_name: string;
  role: Role;
  created_at: string;
}

export interface Report {
  id: string;
  /** 面向居民的报告编号，例如 CS-2026-0031 */
  public_id: string;
  /** 用户选择的类别（可能是被 AI 建议影响的初选值） */
  category: Category;
  /** 审核人员最终确认的类别；为空表示尚未确认 */
  confirmed_category: Category | null;
  description: string;
  latitude: number;
  longitude: number;
  /** 公开地图使用的隐私化坐标（网格偏移后） */
  public_latitude: number;
  public_longitude: number;
  /** 浏览器定位精度（米），手动选点时为 null */
  location_accuracy_m: number | null;
  location_source: 'geolocation' | 'manual';
  status: ReportStatus;
  /** 是否允许在公开地图展示（未审核默认 false） */
  is_public: boolean;
  created_at: string;
  updated_at: string;
  created_by: string | null;
  review_note: string | null;
}

export interface ReportImage {
  id: string;
  report_id: string;
  /** 相对存储路径，例如 uploads/2026/12/abc.webp 或 seed/road-01.jpg */
  storage_path: string;
  mime_type: string;
  size_bytes: number;
  created_at: string;
}

export interface AiClassification {
  id: string;
  report_id: string;
  /** 模型原始输出；不允许被人工结果覆盖 */
  category: Category;
  confidence: number;
  reason: string;
  model_name: string;
  model_version: string;
  /** 模型不可用 / 未配置时的降级标记 */
  available: boolean;
  created_at: string;
}

export interface DuplicateCandidate {
  id: string;
  report_id: string;
  candidate_report_id: string;
  distance_m: number;
  time_gap_hours: number;
  /** 0–1 的可解释综合匹配度 */
  score: number;
  /** 匹配原因代码，用于在前端还原解释链路 */
  reasons: DuplicateReason[];
  review_status: DuplicateReviewStatus;
  created_at: string;
}

export interface DuplicateReason {
  code: 'distance' | 'time' | 'category';
  label: string;
  detail: string;
  contribution: number;
}

export interface PriorityScore {
  id: string;
  report_id: string;
  severity: number;
  exposure: number;
  frequency: number;
  duration: number;
  cpi: number;
  reason: string;
  updated_by: string | null;
  updated_at: string;
}

export interface ReportStatusHistory {
  id: string;
  report_id: string;
  old_status: ReportStatus | null;
  new_status: ReportStatus;
  changed_by: string | null;
  note: string;
  created_at: string;
}

/**
 * 删除留痕：报告被物理删除后，保留最小必要的审计信息
 * （不保留照片与精确坐标），用于回答「这条记录为什么不见了」。
 */
export interface DeletionLog {
  id: string;
  report_public_id: string;
  category: Category;
  status: ReportStatus;
  created_at: string;
  deleted_by: string;
  deleted_at: string;
  reason: string;
  removed_images: number;
}

export interface Database {
  version: number;
  seeded_at: string;
  profiles: Profile[];
  reports: Report[];
  report_images: ReportImage[];
  ai_classifications: AiClassification[];
  duplicate_candidates: DuplicateCandidate[];
  priority_scores: PriorityScore[];
  report_status_history: ReportStatusHistory[];
  deletion_log?: DeletionLog[];
}

/* ------------------------------------------------------------------ */
/* 组合视图（API 输出 / 页面消费）                                     */
/* ------------------------------------------------------------------ */

export interface ReportWithRelations extends Report {
  images: ReportImage[];
  ai: AiClassification | null;
  priority: PriorityScore | null;
}

export interface AdminReportView extends ReportWithRelations {
  duplicate_candidates: Array<DuplicateCandidate & { candidate_public_id: string | null }>;
  history: ReportStatusHistory[];
  distance_from_cluster_m?: number;
}

export interface MapPoint {
  id: string;
  public_id: string;
  category: Category;
  status: ReportStatus;
  latitude: number;
  longitude: number;
  created_at: string;
  thumbnail: string | null;
  cpi: number | null;
  description: string;
}

export interface AnalyticsSummary {
  totals: {
    reports: number;
    pending: number;
    resolved: number;
    duplicates: number;
    avg_cpi: number;
    resolution_rate: number;
    median_hours_to_resolve: number | null;
  };
  by_category: Array<{ category: Category; count: number }>;
  by_status: Array<{ status: ReportStatus; count: number }>;
  daily: Array<{ date: string; created: number; resolved: number }>;
  priority_distribution: Array<{ bucket: string; count: number }>;
  hotspots: Array<{
    label: string;
    key?: string;
    count: number;
    avg_cpi: number;
    latitude: number;
    longitude: number;
  }>;
  category_status_matrix: Array<{ category: Category; status: ReportStatus; count: number }>;
}
