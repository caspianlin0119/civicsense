import { createClient, type SupabaseClient } from '@supabase/supabase-js';

/**
 * 极薄的 Supabase 访问层
 * ----------------------
 * 只暴露 4 个动作：select / insert / update / rpc。
 * 好处：
 *   1. 仓储逻辑（src/lib/db/supabase/repo.ts）不直接依赖 PostgREST 的链式 API，
 *      可以用假的 Gateway 做契约测试（见 repo.test.ts），不需要真实数据库；
 *   2. 连接与环境变量在第一次调用时才创建，模块导入本身不会抛错。
 */

export type Row = Record<string, unknown>;

export type FilterOp = 'eq' | 'neq' | 'in' | 'gte' | 'lte' | 'gt' | 'lt' | 'like' | 'ilike' | 'is';

export interface Filter {
  column: string;
  op: FilterOp;
  value: unknown;
}

export interface SelectOptions {
  /** PostgREST select 表达式，例如 '*, report_images(*)' */
  select?: string;
  filters?: Filter[];
  /** 原始 OR 过滤表达式，例如 'id.eq.x,public_id.eq.y' */
  or?: string;
  order?: { column: string; ascending?: boolean };
  limit?: number;
  offset?: number;
  /** 返回精确总数（与分页结果一起） */
  withCount?: boolean;
  /** 仅取数量（不返回行） */
  countOnly?: boolean;
}

export interface GatewayError {
  message: string;
  code?: string;
}

export interface SelectResult<T> {
  data: T[];
  count: number | null;
  error: GatewayError | null;
}

export interface MutationResult<T> {
  data: T[];
  error: GatewayError | null;
}

export interface RpcResult<T> {
  data: T | null;
  error: GatewayError | null;
}

export interface SupabaseGateway {
  select<T = Row>(table: string, options?: SelectOptions): Promise<SelectResult<T>>;
  insert<T = Row>(table: string, rows: Row | Row[], select?: string): Promise<MutationResult<T>>;
  upsert<T = Row>(
    table: string,
    rows: Row | Row[],
    onConflict: string,
    select?: string,
  ): Promise<MutationResult<T>>;
  update<T = Row>(
    table: string,
    patch: Row,
    match: Filter[] | Row,
  ): Promise<MutationResult<T>>;
  rpc<T = unknown>(fn: string, args?: Record<string, unknown>): Promise<RpcResult<T>>;
}

export class SupabaseConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SupabaseConfigError';
  }
}

function toFilters(match: Filter[] | Row): Filter[] {
  if (Array.isArray(match)) return match;
  return Object.entries(match).map(([column, value]) => ({
    column,
    op: value === null ? ('is' as FilterOp) : ('eq' as FilterOp),
    value,
  }));
}

function applyFilters<T extends { [key: string]: unknown }>(builder: T, filters: Filter[]): T {
  let query = builder;
  for (const filter of filters) {
    const apply = query[filter.op] as (column: string, value: unknown) => T;
    if (typeof apply !== 'function') {
      throw new Error(`不支持的筛选操作: ${filter.op}`);
    }
    query = apply.call(query, filter.column, filter.value);
  }
  return query;
}

export function supabaseEnv(): { url: string; key: string } {
  const url = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
  const key =
    process.env.SUPABASE_SERVICE_ROLE_KEY ??
    process.env.SUPABASE_ANON_KEY ??
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??
    '';

  if (!url || !key) {
    throw new SupabaseConfigError(
      'DATA_BACKEND=supabase 需要设置 SUPABASE_URL 与 SUPABASE_SERVICE_ROLE_KEY（仅在服务端使用）',
    );
  }
  return { url, key };
}

export function createSupabaseGateway(clientFactory?: () => SupabaseClient): SupabaseGateway {
  let client: SupabaseClient | null = null;

  const getClient = (): SupabaseClient => {
    if (!client) {
      if (clientFactory) {
        client = clientFactory();
      } else {
        const { url, key } = supabaseEnv();
        client = createClient(url, key, {
          auth: { persistSession: false, autoRefreshToken: false },
          global: { headers: { 'x-application-name': 'civicsense' } },
        });
      }
    }
    return client;
  };

  return {
    async select<T = Row>(table: string, options: SelectOptions = {}) {
      const selectExpr = options.select ?? '*';
      const countOption = options.countOnly || options.withCount ? { count: 'exact' as const } : undefined;
      const builder = getClient()
        .from(table)
        .select(selectExpr, options.countOnly ? { ...countOption, head: true } : countOption);

      let query = applyFilters(
        builder as unknown as { [key: string]: unknown },
        options.filters ?? [],
      ) as unknown as typeof builder;

      if (options.or) {
        query = query.or(options.or) as typeof query;
      }

      if (options.order) {
        query = query.order(options.order.column, {
          ascending: options.order.ascending ?? false,
        }) as typeof query;
      }
      if (typeof options.offset === 'number' || typeof options.limit === 'number') {
        const from = options.offset ?? 0;
        const to = from + (options.limit ?? 20) - 1;
        query = query.range(from, to) as typeof query;
      }

      const { data, count, error } = await query;
      return {
        data: (data ?? []) as T[],
        count: count ?? null,
        error: error ? { message: error.message, code: error.code } : null,
      };
    },

    async insert<T = Row>(table: string, rows: Row | Row[], select = '*') {
      const { data, error } = await getClient().from(table).insert(rows).select(select);
      return {
        data: (data ?? []) as T[],
        error: error ? { message: error.message, code: error.code } : null,
      };
    },

    async upsert<T = Row>(table: string, rows: Row | Row[], onConflict: string, select = '*') {
      const { data, error } = await getClient()
        .from(table)
        .upsert(rows, { onConflict })
        .select(select);
      return {
        data: (data ?? []) as T[],
        error: error ? { message: error.message, code: error.code } : null,
      };
    },

    async update<T = Row>(table: string, patch: Row, match: Filter[] | Row) {
      const filters = toFilters(match);
      let query = getClient().from(table).update(patch) as unknown as {
        [key: string]: unknown;
      };
      query = applyFilters(query, filters);
      const builder = query as unknown as {
        select: () => Promise<{
          data: unknown[] | null;
          error: { message: string; code?: string } | null;
        }>;
      };
      const { data, error } = await builder.select();
      return {
        data: (data ?? []) as T[],
        error: error ? { message: error.message, code: error.code } : null,
      };
    },

    async rpc<T = unknown>(fn: string, args: Record<string, unknown> = {}) {
      const { data, error } = await getClient().rpc(fn, args);
      return {
        data: (data ?? null) as T | null,
        error: error ? { message: error.message, code: error.code } : null,
      };
    },
  };
}
