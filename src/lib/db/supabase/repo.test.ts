import { describe, expect, it } from 'vitest';
import { createSupabaseRepository } from './repo';
import type {
  Filter,
  MutationResult,
  RpcResult,
  Row,
  SelectOptions,
  SelectResult,
  SupabaseGateway,
} from './gateway';
import { NotFoundError, ValidationError } from '../../errors';

/**
 * 契约测试：用假的 Gateway 检查 Supabase 仓储实现
 *  - 是否按预期调用表 / RPC（名称、参数、过滤条件）
 *  - 是否把数据库行正确映射为领域对象
 *  - 是否正确处理「不存在」「非法路径」等失败分支
 * 不需要真实数据库，也不访问网络。
 */

type SelectHandler = (table: string, options: SelectOptions) => Partial<SelectResult<Row>>;
type InsertHandler = (table: string, rows: Row | Row[]) => Partial<MutationResult<Row>>;
type RpcHandler = (fn: string, args?: Record<string, unknown>) => Partial<RpcResult<unknown>>;

class FakeGateway implements SupabaseGateway {
  selects: Array<{ table: string; options: SelectOptions }> = [];
  inserts: Array<{ table: string; rows: Row | Row[] }> = [];
  updates: Array<{ table: string; patch: Row; match: unknown }> = [];
  upserts: Array<{ table: string; rows: Row | Row[]; onConflict: string }> = [];
  rpcs: Array<{ fn: string; args?: Record<string, unknown> }> = [];

  constructor(
    private handlers: {
      select?: SelectHandler;
      insert?: InsertHandler;
      rpc?: RpcHandler;
    } = {},
  ) {}

  async select<T = Row>(table: string, options: SelectOptions = {}): Promise<SelectResult<T>> {
    this.selects.push({ table, options });
    const result = this.handlers.select?.(table, options) ?? {};
    return {
      data: (result.data ?? []) as T[],
      count: result.count ?? null,
      error: result.error ?? null,
    };
  }

  async insert<T = Row>(table: string, rows: Row | Row[]): Promise<MutationResult<T>> {
    this.inserts.push({ table, rows });
    const result = this.handlers.insert?.(table, rows) ?? {};
    const data = result.data ?? (Array.isArray(rows) ? rows : [rows]);
    return { data: data as T[], error: result.error ?? null };
  }

  async upsert<T = Row>(table: string, rows: Row | Row[], onConflict: string): Promise<MutationResult<T>> {
    this.upserts.push({ table, rows, onConflict });
    return { data: (Array.isArray(rows) ? rows : [rows]) as T[], error: null };
  }

  async update<T = Row>(table: string, patch: Row, match: unknown): Promise<MutationResult<T>> {
    this.updates.push({ table, patch, match });
    return { data: [] as T[], error: null };
  }

  async rpc<T = unknown>(fn: string, args: Record<string, unknown> = {}): Promise<RpcResult<T>> {
    this.rpcs.push({ fn, args });
    const result = this.handlers.rpc?.(fn, args) ?? {};
    return { data: (result.data ?? null) as T | null, error: result.error ?? null };
  }

  filtersOf(table: string): Filter[] {
    // 取该表的第一次查询（主查询），隐藏计数查询在前者之后
    const call = this.selects.find((item) => item.table === table);
    return call?.options.filters ?? [];
  }
}

const BASE_ROW = {
  id: '11111111-1111-1111-1111-111111111111',
  public_id: 'CS-2026-0001',
  category: 'road_damage',
  confirmed_category: 'road_damage',
  description: '人行道砖块松动',
  latitude: 31.583,
  longitude: 120.301,
  public_latitude: 31.5836,
  public_longitude: 120.3017,
  location_accuracy_m: 15,
  location_source: 'geolocation',
  status: 'confirmed',
  is_public: true,
  created_at: '2026-12-01T08:00:00.000Z',
  updated_at: '2026-12-02T08:00:00.000Z',
  created_by: null,
  review_note: null,
};

describe('listMapPoints', () => {
  it('默认只查公开点位，并把 bbox 转成经纬度范围过滤', async () => {
    const gateway = new FakeGateway({
      select: (table, options) => {
        if (table !== 'map_points_api') return { count: 0 };
        const isHiddenCount = (options.filters ?? []).some(
          (filter) => filter.column === 'is_public' && filter.value === false,
        );
        return isHiddenCount
          ? { data: [], count: 3 }
          : { data: [{ ...BASE_ROW, thumbnail: 'seed/a.jpg', cpi: 3.2 }], count: 1 };
      },
    });
    const repo = createSupabaseRepository(gateway);

    const result = await repo.listMapPoints({
      bbox: { minLat: 31.5, maxLat: 31.6, minLng: 120.2, maxLng: 120.4 },
      categories: ['road_damage'],
      minCpi: 2,
      limit: 50,
    });

    const filters = gateway.filtersOf('map_points_api');
    expect(filters).toContainEqual({ column: 'is_public', op: 'eq', value: true });
    expect(filters).toContainEqual({ column: 'category', op: 'in', value: ['road_damage'] });
    expect(filters).toContainEqual({ column: 'cpi', op: 'gte', value: 2 });
    expect(filters.some((f) => f.column === 'latitude' && f.op === 'gte')).toBe(true);
    expect(filters.some((f) => f.column === 'longitude' && f.op === 'lte')).toBe(true);

    expect(result.points).toHaveLength(1);
    expect(result.points[0]).toMatchObject({
      public_id: 'CS-2026-0001',
      category: 'road_damage',
      cpi: 3.2,
      thumbnail: 'seed/a.jpg',
    });
    expect(result.total).toBe(1);
    expect(result.hiddenUnreviewed).toBe(3);
  });

  it('includeUnreviewed 时不再过滤 is_public，且隐藏数为 0', async () => {
    const gateway = new FakeGateway({ select: () => ({ data: [], count: 0 }) });
    const repo = createSupabaseRepository(gateway);

    const result = await repo.listMapPoints({ includeUnreviewed: true });
    const filters = gateway.filtersOf('map_points_api');

    expect(filters.some((f) => f.column === 'is_public')).toBe(false);
    expect(result.hiddenUnreviewed).toBe(0);
  });
});

describe('getPublicReport', () => {
  it('不存在时返回 null', async () => {
    const gateway = new FakeGateway({ select: () => ({ data: [] }) });
    const repo = createSupabaseRepository(gateway);
    expect(await repo.getPublicReport('CS-2026-9999')).toBeNull();
  });

  it('公开报告使用模糊坐标，且不下发 AI 原始结果', async () => {
    const gateway = new FakeGateway({
      select: (table) => {
        if (table === 'reports_api') {
          return {
            data: [
              {
                ...BASE_ROW,
                report_images: [],
                report_status_history: [],
                priority_scores: { id: 'p1', report_id: BASE_ROW.id, severity: 4, exposure: 3, frequency: 2, duration: 2, cpi: 3.4, reason: '', updated_by: null, updated_at: BASE_ROW.updated_at },
                ai_classifications: [
                  { id: 'a1', report_id: BASE_ROW.id, category: 'road_damage', confidence: 0.9, reason: 'r', model_name: 'm', model_version: '1', available: true, created_at: BASE_ROW.created_at },
                ],
              },
            ],
          };
        }
        return { data: [] };
      },
    });
    const repo = createSupabaseRepository(gateway);
    const report = await repo.getPublicReport('CS-2026-0001');

    expect(report).not.toBeNull();
    expect(report?.visibility).toBe('public');
    expect(report?.display_latitude).toBeCloseTo(31.5836, 3);
    expect(report?.ai).toBeNull();
    expect(report?.priority?.cpi).toBeCloseTo(3.4, 2);
    expect(report?.blur_offset_m).toBeGreaterThan(0);
  });

  it('未公开报告标记为 restricted 并给出模糊坐标', async () => {
    const gateway = new FakeGateway({
      select: (table) =>
        table === 'reports_api'
          ? { data: [{ ...BASE_ROW, is_public: false, status: 'pending_review', confirmed_category: null }] }
          : { data: [] },
    });
    const repo = createSupabaseRepository(gateway);
    const report = await repo.getPublicReport('CS-2026-0001');

    expect(report?.visibility).toBe('restricted');
    expect(report?.display_latitude).not.toBe(BASE_ROW.latitude);
  });
});

describe('createReport', () => {
  it('拒绝路径非法的照片', async () => {
    const gateway = new FakeGateway();
    const repo = createSupabaseRepository(gateway);

    await expect(
      repo.createReport({
        category: 'road_damage',
        description: 'x',
        latitude: 31.58,
        longitude: 120.3,
        location_accuracy_m: null,
        location_source: 'manual',
        image_paths: ['../../etc/passwd'],
      }),
    ).rejects.toBeInstanceOf(ValidationError);
    expect(gateway.inserts).toHaveLength(0);
  });

  it('依次写入报告、图片、历史与优先级', async () => {
    const gateway = new FakeGateway({
      select: () => ({ data: [] }),
      insert: (table) => {
        if (table === 'reports') {
          return { data: [{ ...BASE_ROW, status: 'pending_review', is_public: false, confirmed_category: null }] };
        }
        if (table === 'priority_scores') {
          return { data: [{ id: 'p1', report_id: BASE_ROW.id, severity: 3, exposure: 2, frequency: 1, duration: 1, cpi: 2.5, reason: '建议', updated_by: null, updated_at: BASE_ROW.updated_at }] };
        }
        return { data: [] };
      },
    });
    const repo = createSupabaseRepository(gateway);

    const result = await repo.createReport({
      category: 'road_damage',
      description: '人行道破损',
      latitude: 31.583,
      longitude: 120.301,
      location_accuracy_m: 12,
      location_source: 'geolocation',
      image_paths: ['uploads/2026/12/abcdef0123456789abcdef01.jpg'],
    });

    expect(gateway.inserts.map((item) => item.table)).toEqual([
      'reports',
      'report_images',
      'report_status_history',
      'priority_scores',
    ]);
    expect(result.report.status).toBe('pending_review');
    expect(result.report.is_public).toBe(false);
    expect(result.priority.cpi).toBeCloseTo(2.5, 2);
  });
});

describe('管理端写入', () => {
  it('updateReportStatus 通过 RPC 写入并映射错误', async () => {
    const gateway = new FakeGateway({
      select: (table) => (table === 'reports_api' ? { data: [{ ...BASE_ROW, status: 'confirmed' }] } : { data: [] }),
      rpc: () => ({ data: { ok: true, public_id: 'CS-2026-0001' } }),
    });
    const repo = createSupabaseRepository(gateway);

    const updated = await repo.updateReportStatus('CS-2026-0001', {
      status: 'confirmed',
      note: '现场已核实',
      confirmed_category: 'road_damage',
      actor: 'admin@civicsense.local',
    });

    expect(gateway.rpcs[0]).toMatchObject({
      fn: 'api_update_status',
      args: {
        p_ref: 'CS-2026-0001',
        p_status: 'confirmed',
        p_note: '现场已核实',
        p_category: 'road_damage',
      },
    });
    expect(updated.status).toBe('confirmed');
  });

  it('RPC 返回「不存在」时抛出 NotFoundError', async () => {
    const gateway = new FakeGateway({ rpc: () => ({ error: { message: '报告不存在' } }) });
    const repo = createSupabaseRepository(gateway);

    await expect(
      repo.updateReportStatus('CS-2026-9999', { status: 'confirmed', note: 'x', actor: 'a' }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it('deleteReport 调用事务型 RPC 并返回删除结果', async () => {
    const gateway = new FakeGateway({
      rpc: () => ({ data: { public_id: 'CS-2026-0001', removed_images: 2 } }),
    });
    const repo = createSupabaseRepository(gateway);

    const result = await repo.deleteReport('CS-2026-0001', { actor: 'a', reason: '测试数据' });
    expect(gateway.rpcs[0].fn).toBe('api_delete_report');
    expect(result).toEqual({ public_id: 'CS-2026-0001', removed_images: 2 });
  });

  it('reviewDuplicateCandidate 更新候选状态', async () => {
    const gateway = new FakeGateway({
      select: (table) =>
        table === 'reports_api'
          ? { data: [{ ...BASE_ROW, duplicate_candidates: [{ id: 'd1', report_id: BASE_ROW.id, candidate_report_id: 'x', distance_m: 12, time_gap_hours: 3, score: 0.8, reasons: [], review_status: 'pending', created_at: BASE_ROW.created_at, candidate: { id: 'x', public_id: 'CS-2026-0002' } }], report_status_history: [] }] }
          : { data: [] },
    });
    const repo = createSupabaseRepository(gateway);

    await repo.reviewDuplicateCandidate('CS-2026-0001', 'd1', 'confirmed');
    expect(gateway.updates[0]).toMatchObject({
      table: 'duplicate_candidates',
      patch: { review_status: 'confirmed' },
    });
  });
});

describe('listAdminReports', () => {
  it('把嵌套行映射为管理端视图（图片排序、取最新 AI）', async () => {
    const gateway = new FakeGateway({
      select: (table) =>
        table === 'reports_api'
          ? {
              count: 1,
              data: [
                {
                  ...BASE_ROW,
                  report_images: [
                    { id: 'i2', report_id: BASE_ROW.id, storage_path: 'uploads/b.jpg', mime_type: 'image/jpeg', size_bytes: 1, created_at: '2026-12-02T00:00:00Z' },
                    { id: 'i1', report_id: BASE_ROW.id, storage_path: 'uploads/a.jpg', mime_type: 'image/jpeg', size_bytes: 1, created_at: '2026-12-01T00:00:00Z' },
                  ],
                  ai_classifications: [
                    { id: 'a1', report_id: BASE_ROW.id, category: 'other', confidence: 0.4, reason: '旧', model_name: 'm', model_version: '1', available: true, created_at: '2026-12-01T00:00:00Z' },
                    { id: 'a2', report_id: BASE_ROW.id, category: 'road_damage', confidence: 0.88, reason: '新', model_name: 'm', model_version: '1', available: true, created_at: '2026-12-03T00:00:00Z' },
                  ],
                  priority_scores: [],
                  report_status_history: [],
                  duplicate_candidates: [],
                },
              ],
            }
          : { data: [] },
    });
    const repo = createSupabaseRepository(gateway);

    const result = await repo.listAdminReports({ page: 1, pageSize: 12 });
    const item = result.items[0];

    expect(result.total).toBe(1);
    expect(item.images.map((image) => image.storage_path)).toEqual(['uploads/a.jpg', 'uploads/b.jpg']);
    expect(item.ai?.reason).toBe('新');
    expect(item.ai?.category).toBe('road_damage');
    expect(item.latitude).toBeCloseTo(31.583, 3);
  });
});

describe('getPublicStats', () => {
  it('缺少的类别补 0，保持四类齐全', async () => {
    const gateway = new FakeGateway({
      rpc: () => ({
        data: {
          total: 12,
          resolved: 5,
          pending: 3,
          inProgress: 2,
          averageHours: 40.5,
          coverageDays: 30,
          byCategory: [{ category: 'road_damage', count: 4 }],
        },
      }),
    });
    const repo = createSupabaseRepository(gateway);
    const stats = await repo.getPublicStats();

    expect(stats.byCategory).toHaveLength(4);
    expect(stats.byCategory.find((item) => item.category === 'road_damage')?.count).toBe(4);
    expect(stats.byCategory.find((item) => item.category === 'other')?.count).toBe(0);
    expect(stats.averageHours).toBeCloseTo(40.5, 1);
  });
});
