import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, Download, Filter, Search, SlidersHorizontal } from 'lucide-react';
import { CategoryBadge, StatusBadge } from '@/components/ui/badge';
import { ButtonLink } from '@/components/ui/button';
import { Card, EmptyState, SectionLabel } from '@/components/ui/display';
import { CATEGORIES, CATEGORY_ORDER, STATUSES, STATUS_ORDER } from '@/lib/constants';
import { listAdminReports } from '@/lib/db/backend';
import type { Category, ReportStatus } from '@/lib/types';
import { formatDateTime, imageUrl } from '@/lib/utils';

export const dynamic = 'force-dynamic';

interface SearchParams {
  q?: string;
  status?: string;
  category?: string;
  days?: string;
  minCpi?: string;
  sort?: string;
  page?: string;
}

function buildQuery(base: SearchParams, patch: Partial<SearchParams>): string {
  const params = new URLSearchParams();
  const merged = { ...base, ...patch };
  for (const [key, value] of Object.entries(merged)) {
    if (value && value !== 'all' && value !== '') params.set(key, value);
  }
  const query = params.toString();
  return query ? `?${query}` : '';
}

export default async function AdminReportsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const sp = await searchParams;
  const page = Number(sp.page ?? '1') || 1;
  const status = STATUS_ORDER.includes(sp.status as ReportStatus) ? (sp.status as ReportStatus) : undefined;
  const category = CATEGORY_ORDER.includes(sp.category as Category)
    ? (sp.category as Category)
    : undefined;
  const days = sp.days && sp.days !== 'all' ? Number(sp.days) : undefined;
  const minCpi = sp.minCpi ? Number(sp.minCpi) : undefined;
  const sort = sp.sort === 'priority' ? 'priority' : 'recent';

  const result = await listAdminReports({
    q: sp.q,
    statuses: status ? [status] : [],
    categories: category ? [category] : [],
    days,
    minCpi,
    sort,
    page,
    pageSize: 12,
  });

  if (!result) notFound();

  const activeFilters = [sp.q, sp.status, sp.category, sp.days, sp.minCpi].filter(
    (value) => value && value !== 'all',
  ).length;

  const exportParams = new URLSearchParams();
  if (status) exportParams.set('statuses', status);
  if (category) exportParams.set('categories', category);
  if (days) exportParams.set('days', String(days));
  if (minCpi) exportParams.set('minCpi', String(minCpi));
  if (sp.q) exportParams.set('q', sp.q);
  if (sort === 'priority') exportParams.set('sort', 'priority');
  const exportHref = `/api/admin/export?${exportParams.toString()}`;

  return (
    <div className="space-y-5">
      <header className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <p className="eyebrow">Console · Reports</p>
          <h1 className="mt-2 text-[24px] font-semibold tracking-[-0.025em] text-ink">报告审核</h1>
          <p className="mt-1 text-[12.5px] text-muted">
            共 {result.total} 条符合条件 · 第 {result.page} / {result.pageCount} 页
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a
            href={exportHref}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3.5 text-[12px] font-medium text-ink-soft transition-colors hover:bg-paper"
            download
          >
            <Download className="h-3.5 w-3.5" />
            导出 CSV
          </a>
          <ButtonLink href="/admin" size="sm" variant="secondary">
            <ArrowLeft className="h-3.5 w-3.5" />
            返回仪表盘
          </ButtonLink>
        </div>
      </header>

      {/* 筛选（GET 表单，无需前端状态） */}
      <Card className="p-4">
        <form method="get" className="grid gap-2.5 md:grid-cols-[1.4fr_repeat(4,0.8fr)_auto]">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-soft" />
            <input
              name="q"
              defaultValue={sp.q ?? ''}
              placeholder="搜索编号 / 描述…"
              className="h-9 w-full rounded-lg border border-line-strong bg-surface pl-8 pr-3 text-[12px] focus:border-civic focus:outline-none"
            />
          </div>

          <select
            name="status"
            defaultValue={sp.status ?? 'all'}
            className="h-9 rounded-lg border border-line-strong bg-surface px-2 text-[12px] text-ink focus:border-civic focus:outline-none"
          >
            <option value="all">全部状态</option>
            {STATUS_ORDER.map((item) => (
              <option key={item} value={item}>
                {STATUSES[item].label}
              </option>
            ))}
          </select>

          <select
            name="category"
            defaultValue={sp.category ?? 'all'}
            className="h-9 rounded-lg border border-line-strong bg-surface px-2 text-[12px] text-ink focus:border-civic focus:outline-none"
          >
            <option value="all">全部类别</option>
            {CATEGORY_ORDER.map((item) => (
              <option key={item} value={item}>
                {CATEGORIES[item].label}
              </option>
            ))}
          </select>

          <select
            name="days"
            defaultValue={sp.days ?? 'all'}
            className="h-9 rounded-lg border border-line-strong bg-surface px-2 text-[12px] text-ink focus:border-civic focus:outline-none"
          >
            <option value="all">全部时间</option>
            <option value="7">近 7 天</option>
            <option value="30">近 30 天</option>
            <option value="90">近 90 天</option>
          </select>

          <select
            name="sort"
            defaultValue={sort}
            className="h-9 rounded-lg border border-line-strong bg-surface px-2 text-[12px] text-ink focus:border-civic focus:outline-none"
          >
            <option value="recent">最近提交</option>
            <option value="priority">优先级最高</option>
          </select>

          <div className="flex gap-2">
            <button
              type="submit"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-ink px-3.5 text-[12px] font-medium text-white hover:bg-ink-soft"
            >
              <Filter className="h-3.5 w-3.5" />
              筛选
            </button>
            {activeFilters > 0 ? (
              <Link
                href="/admin/reports"
                className="inline-flex h-9 items-center rounded-lg border border-line-strong px-3 text-[12px] text-muted hover:bg-paper"
              >
                清除
              </Link>
            ) : null}
          </div>
        </form>

        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line/70 pt-3">
          <span className="flex items-center gap-1 text-[10.5px] uppercase tracking-[0.08em] text-muted-soft">
            <SlidersHorizontal className="h-3 w-3" />
            快捷筛选
          </span>
          {STATUS_ORDER.slice(0, 4).map((item) => (
            <Link
              key={item}
              href={`/admin/reports${buildQuery(sp, { status: item, page: '1' })}`}
              className={`rounded-full border px-2.5 py-1 text-[11px] transition-colors ${
                sp.status === item
                  ? 'border-transparent text-white'
                  : 'border-line-strong text-ink-soft hover:bg-paper'
              }`}
              style={sp.status === item ? { backgroundColor: STATUSES[item].color } : undefined}
            >
              {STATUSES[item].label}
            </Link>
          ))}
          <Link
            href={`/admin/reports${buildQuery(sp, { minCpi: '3.6', page: '1' })}`}
            className={`rounded-full border px-2.5 py-1 text-[11px] transition-colors ${
              sp.minCpi ? 'border-transparent bg-amber text-white' : 'border-line-strong text-ink-soft hover:bg-paper'
            }`}
          >
            CPI ≥ 3.6
          </Link>

        </div>
      </Card>

      {/* 列表 */}
      {result.items.length === 0 ? (
        <EmptyState
          icon={<Filter className="h-5 w-5" />}
          title="没有符合条件的报告"
          description="尝试清除筛选条件，或换一个关键词。"
          action={
            <Link href="/admin/reports" className="text-[12px] font-medium text-civic hover:underline">
              清除全部筛选
            </Link>
          }
        />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px] text-left">
              <thead>
                <tr className="border-b border-line bg-paper/60 text-[10.5px] uppercase tracking-[0.08em] text-muted">
                  <th className="px-4 py-2.5 font-medium">报告</th>
                  <th className="px-4 py-2.5 font-medium">类别</th>
                  <th className="px-4 py-2.5 font-medium">状态</th>
                  <th className="px-4 py-2.5 font-medium">CPI</th>
                  <th className="px-4 py-2.5 font-medium">坐标（精确）</th>
                  <th className="px-4 py-2.5 font-medium">提交时间</th>
                  <th className="px-4 py-2.5 text-right font-medium">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line/60">
                {result.items.map((report) => (
                  <tr key={report.id} className="text-[12px] transition-colors hover:bg-paper/50">
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-2.5">
                        <div className="h-10 w-10 shrink-0 overflow-hidden rounded-md bg-paper-deep">
                          {report.images[0] ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={imageUrl(report.images[0].storage_path)}
                              alt=""
                              className="h-full w-full object-cover"
                            />
                          ) : null}
                        </div>
                        <div className="min-w-0">
                          <Link
                            href={`/admin/reports/${report.public_id}`}
                            className="mono text-[10.5px] text-civic hover:underline"
                          >
                            {report.public_id}
                          </Link>
                          <p className="line-clamp-1 max-w-[240px] text-[11.5px] text-ink-soft">
                            {report.description || '（无描述）'}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-2.5">
                      <CategoryBadge
                        category={report.confirmed_category ?? report.category}
                        size="sm"
                        withIcon={false}
                      />
                    </td>
                    <td className="px-4 py-2.5">
                      <StatusBadge status={report.status} size="sm" />
                    </td>
                    <td className="mono px-4 py-2.5 text-[11px]">
                      {report.priority?.cpi.toFixed(2) ?? '—'}
                    </td>
                    <td className="mono px-4 py-2.5 text-[10.5px] text-muted">
                      {report.latitude.toFixed(5)}, {report.longitude.toFixed(5)}
                    </td>
                    <td className="px-4 py-2.5 text-[10.5px] text-muted">
                      {formatDateTime(report.created_at)}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <Link
                        href={`/admin/reports/${report.public_id}`}
                        className="inline-flex items-center rounded-md border border-line-strong px-2 py-1 text-[10.5px] text-ink-soft hover:bg-paper"
                      >
                        审核
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* 分页 */}
      {result.pageCount > 1 ? (
        <div className="flex items-center justify-between">
          <SectionLabel>
            Page {result.page} of {result.pageCount}
          </SectionLabel>
          <div className="flex gap-1.5">
            {Array.from({ length: result.pageCount }).map((_, index) => {
              const target = index + 1;
              const active = target === result.page;
              return (
                <Link
                  key={target}
                  href={`/admin/reports${buildQuery(sp, { page: String(target) })}`}
                  className={`grid h-8 w-8 place-items-center rounded-md border text-[11.5px] ${
                    active
                      ? 'border-ink bg-ink text-white'
                      : 'border-line-strong text-ink-soft hover:bg-paper'
                  }`}
                >
                  {target}
                </Link>
              );
            })}
          </div>
        </div>
      ) : null}
    </div>
  );
}


