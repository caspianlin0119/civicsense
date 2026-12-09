import * as localRepo from './repo';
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
} from './contract';
import type { AdminReportView, AnalyticsSummary, DeletionLog, DuplicateReviewStatus, ReportWithRelations } from '../types';

/**
 * 数据后端选择器
 * ---------------
 * DATA_BACKEND=local     本地 JSON（默认）：零依赖，适合本地演示与离线评审
 * DATA_BACKEND=supabase  PostgreSQL + PostGIS + RLS：生产部署
 *
 * 这里对两套实现做**结构性检查**（`const local: DataRepository`），
 * 任何一方的签名不一致都会在编译期报错。
 */

export type DataBackendName = 'local' | 'supabase';

export function dataBackend(): DataBackendName {
  const raw = (process.env.DATA_BACKEND ?? 'local').trim().toLowerCase();
  return raw === 'supabase' ? 'supabase' : 'local';
}

export function isSupabaseBackend(): boolean {
  return dataBackend() === 'supabase';
}

/** 编译期契约检查：本地实现必须完整满足 DataRepository */
const local: DataRepository = localRepo;

let supabaseModule: Promise<DataRepository> | null = null;

/** Supabase 实现按需加载，未启用时不会进入任何 bundle */
async function supabase(): Promise<DataRepository> {
  if (!supabaseModule) {
    supabaseModule = import('./supabase/repo').then((mod) => mod.supabaseRepository);
  }
  return supabaseModule;
}

async function pick(): Promise<DataRepository> {
  return isSupabaseBackend() ? supabase() : local;
}

/* ------------------------------------------------------------------ */
/* 对外 API：与 @/lib/db/repo 的函数一一对应                            */
/* ------------------------------------------------------------------ */

export async function listMapPoints(query: MapQuery = {}): Promise<MapPointsResult> {
  return (await pick()).listMapPoints(query);
}

export async function getPublicReport(ref: string): Promise<PublicReportDetail | null> {
  return (await pick()).getPublicReport(ref);
}

export async function getRecentPublicReports(limit = 6): Promise<ReportWithRelations[]> {
  return (await pick()).getRecentPublicReports(limit);
}

export async function getPublicStats(): Promise<PublicStats> {
  return (await pick()).getPublicStats();
}

export async function getAnalytics(): Promise<AnalyticsSummary> {
  return (await pick()).getAnalytics();
}

export async function getHeatPoints() {
  return (await pick()).getHeatPoints();
}

export async function createReport(input: CreateReportInput): Promise<CreateReportResult> {
  return (await pick()).createReport(input);
}

export async function getAdminReport(ref: string): Promise<AdminReportView | null> {
  return (await pick()).getAdminReport(ref);
}

export async function listAdminReports(query: AdminListQuery = {}): Promise<AdminListResult> {
  return (await pick()).listAdminReports(query);
}

export async function updateReportStatus(
  ref: string,
  input: StatusUpdateInput,
): Promise<AdminReportView> {
  return (await pick()).updateReportStatus(ref, input);
}

export async function upsertPriority(
  ref: string,
  input: PriorityUpdateInput,
): Promise<PriorityUpdateResult> {
  return (await pick()).upsertPriority(ref, input);
}

export async function reviewDuplicateCandidate(
  ref: string,
  candidateId: string,
  reviewStatus: DuplicateReviewStatus,
): Promise<AdminReportView> {
  return (await pick()).reviewDuplicateCandidate(ref, candidateId, reviewStatus);
}

export async function deleteReport(
  ref: string,
  input: DeleteReportInput,
): Promise<DeleteReportResult> {
  return (await pick()).deleteReport(ref, input);
}

export async function getExportRows(query: AdminListQuery = {}): Promise<ExportRow[]> {
  return (await pick()).getExportRows(query);
}

export async function getDeletionLog(limit = 10): Promise<DeletionLog[]> {
  return (await pick()).getDeletionLog(limit);
}

export async function getReviewQueue(limit = 6): Promise<AdminReportView[]> {
  return (await pick()).getReviewQueue(limit);
}

export async function getDashboardData(): Promise<DashboardData> {
  return (await pick()).getDashboardData();
}

export async function getSuggestionForReport(ref: string): Promise<CpiSuggestion | null> {
  return (await pick()).getSuggestionForReport(ref);
}

/* 类型再导出，页面只从 backend 引入即可 */
export type {
  AdminListQuery,
  AdminListResult,
  CreateReportInput,
  CreateReportResult,
  DashboardData,
  ExportRow,
  MapQuery,
  MapPointsResult,
  PriorityUpdateInput,
  PublicReportDetail,
  PublicStats,
  StatusUpdateInput,
  CpiSuggestion,
};
