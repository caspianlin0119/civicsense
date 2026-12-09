import Link from 'next/link';
import {
  ArrowUpRight,
  CalendarClock,
  CircleDot,
  Clock,
  Gauge,
  Inbox,
  TrendingUp,
  Waypoints,
} from 'lucide-react';
import { CategoryBar, PriorityBar, StatusDonut, TrendChart } from '@/components/admin/Charts';
import { CategoryBadge, StatusBadge } from '@/components/ui/badge';
import { ButtonLink } from '@/components/ui/button';
import { Card, EmptyState, Meter, SectionLabel } from '@/components/ui/display';
import { PILOT_AREA } from '@/lib/constants';
import { getDashboardData } from '@/lib/db/backend';
import { formatDateTime, formatHours, imageUrl } from '@/lib/utils';
import RelativeTime from '@/components/ui/relative-time';

export const dynamic = 'force-dynamic';

export default async function AdminDashboardPage() {
  const { summary, queue, recent, duplicateWatch } = await getDashboardData();

  const kpis = [
    {
      label: '待审核',
      value: summary.totals.pending,
      hint: '需要人工核实',
      color: '#B4661A',
      icon: Inbox,
    },
    {
      label: '已确认',
      value: summary.by_status.find((item) => item.status === 'confirmed')?.count ?? 0,
      hint: '问题真实存在',
      color: '#1D4ED8',
      icon: CircleDot,
    },
    {
      label: '处理中',
      value: summary.by_status.find((item) => item.status === 'in_progress')?.count ?? 0,
      hint: '已进入处置流程',
      color: '#6D3BD1',
      icon: Clock,
    },
    {
      label: '已处理',
      value: summary.totals.resolved,
      hint: `解决率 ${summary.totals.resolution_rate}%`,
      color: '#0F7A5F',
      icon: TrendingUp,
    },
    {
      label: '平均 CPI',
      value: summary.totals.avg_cpi.toFixed(2),
      hint: '全部有效报告',
      color: '#E2701F',
      icon: Gauge,
    },
    {
      label: '处理中位时长',
      value: formatHours(summary.totals.median_hours_to_resolve),
      hint: '从提交到标记完成',
      color: '#5B6780',
      icon: CalendarClock,
    },
  ];

  return (
    <div className="space-y-6">
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="eyebrow">Console · {PILOT_AREA.city}</p>
          <h1 className="mt-2 text-[24px] font-semibold tracking-[-0.025em] text-ink">仪表盘</h1>
          <p className="mt-1 text-[12.5px] text-muted">
            {PILOT_AREA.name} · 共 {summary.totals.reports} 条计入统计的报告 · 更新于{' '}
            {formatDateTime(new Date())}
          </p>
        </div>
        <div className="flex gap-2">
          <ButtonLink href="/admin/reports?status=pending_review" size="sm" variant="secondary">
            打开审核队列
            <ArrowUpRight className="h-3.5 w-3.5" />
          </ButtonLink>
          <ButtonLink href="/admin/analytics" size="sm">
            数据分析
          </ButtonLink>
        </div>
      </header>

      {/* KPI */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {kpis.map((item) => (
          <Card key={item.label} className="p-4">
            <div className="flex items-center justify-between">
              <p className="text-[11.5px] text-muted">{item.label}</p>
              <item.icon className="h-3.5 w-3.5" style={{ color: item.color }} strokeWidth={2} />
            </div>
            <p className="num mt-2.5 text-[25px] font-semibold leading-none text-ink">{item.value}</p>
            <p className="mt-2 text-[10.5px] text-muted-soft">{item.hint}</p>
          </Card>
        ))}
      </div>

      {/* 趋势 + 状态分布 */}
      <div className="grid gap-4 xl:grid-cols-[1.6fr_1fr]">
        <Card className="p-5">
          <div className="flex items-center justify-between">
            <div>
              <SectionLabel>Trend · 最近 30 天</SectionLabel>
              <p className="mt-1.5 text-[14px] font-semibold text-ink">新增与完成处理</p>
            </div>
            <div className="flex items-center gap-3">
              <span className="flex items-center gap-1.5 text-[10.5px] text-muted">
                <span className="h-2 w-2 rounded-full bg-civic" />
                新增
              </span>
              <span className="flex items-center gap-1.5 text-[10.5px] text-muted">
                <span className="h-2 w-2 rounded-full bg-amber" />
                完成
              </span>
            </div>
          </div>
          <div className="mt-3">
            <TrendChart data={summary.daily} />
          </div>
        </Card>

        <Card className="p-5">
          <SectionLabel>Status · 状态分布</SectionLabel>
          <p className="mt-1.5 text-[14px] font-semibold text-ink">当前队列构成</p>
          <div className="mt-4">
            <StatusDonut data={summary.by_status} />
          </div>
        </Card>
      </div>

      {/* 审核队列 + 重复提醒 */}
      <div className="grid gap-4 xl:grid-cols-[1.55fr_1fr]">
        <Card className="overflow-hidden">
          <div className="flex items-center justify-between border-b border-line px-5 py-4">
            <div>
              <SectionLabel>Queue · 待审核</SectionLabel>
              <p className="mt-1.5 text-[14px] font-semibold text-ink">按优先级排序的新报告</p>
            </div>
            <Link
              href="/admin/reports?status=pending_review"
              className="inline-flex items-center gap-1 text-[11.5px] font-medium text-civic"
            >
              全部
              <ArrowUpRight className="h-3 w-3" />
            </Link>
          </div>

          {queue.length === 0 ? (
            <EmptyState className="m-4 border-line" icon={<Inbox className="h-5 w-5" />} title="队列已清空" description="当前没有待审核的报告。" />
          ) : (
            <div className="divide-y divide-line/70">
              {queue.map((report) => (
                <Link
                  key={report.id}
                  href={`/admin/reports/${report.public_id}`}
                  className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-paper/70"
                >
                  <div className="h-11 w-11 shrink-0 overflow-hidden rounded-lg bg-paper-deep">
                    {report.images[0] ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={imageUrl(report.images[0].storage_path)}
                        alt=""
                        className="h-full w-full object-cover"
                      />
                    ) : null}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="mono text-[10.5px] text-muted-soft">{report.public_id}</span>
                      <CategoryBadge category={report.confirmed_category ?? report.category} size="sm" withIcon={false} />
                      {report.duplicate_candidates.some((item) => item.review_status === 'pending') ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-rose-soft px-1.5 py-0.5 text-[9.5px] text-rose">
                          <Waypoints className="h-2.5 w-2.5" />
                          疑似重复
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-0.5 line-clamp-1 text-[12px] text-ink-soft">{report.description}</p>
                  </div>
                  <div className="hidden shrink-0 text-right sm:block">
                    <p className="mono text-[12px] font-medium text-ink">
                      {(report.priority?.cpi ?? 0).toFixed(2)}
                    </p>
                    <p className="text-[9.5px] text-muted-soft">CPI</p>
                  </div>
                  <div className="w-16 shrink-0 text-right">
                    <p className="text-[10.5px] text-muted"><RelativeTime value={report.created_at} /></p>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </Card>

        <div className="space-y-4">
          <Card className="p-5">
            <div className="flex items-center justify-between">
              <div>
                <SectionLabel>Duplicates · 疑似重复</SectionLabel>
                <p className="mt-1.5 text-[14px] font-semibold text-ink">等待人工判断</p>
              </div>
              <Waypoints className="h-4 w-4 text-rose" strokeWidth={1.8} />
            </div>
            <div className="mt-3 space-y-2">
              {duplicateWatch.length === 0 ? (
                <p className="rounded-lg bg-paper-deep/60 px-3 py-3 text-[11.5px] text-muted">
                  当前没有待处理的重复候选。
                </p>
              ) : (
                duplicateWatch.map((item) => (
                  <Link
                    key={`${item.report_id}-${item.candidate_public_id}`}
                    href={`/admin/reports/${item.report_public_id}`}
                    className="block rounded-lg border border-line px-3 py-2.5 transition-colors hover:border-line-strong hover:bg-paper/60"
                  >
                    <div className="flex items-center justify-between">
                      <span className="mono text-[10.5px] text-ink">
                        {item.report_public_id} ↔ {item.candidate_public_id ?? '—'}
                      </span>
                      <span className="mono text-[10px] text-rose">
                        {Math.round(item.score * 100)}%
                      </span>
                    </div>
                    <p className="mt-1 text-[10.5px] text-muted">
                      相距 {item.distance_m} 米 · 相隔 {item.time_gap_hours < 24 ? `${item.time_gap_hours} 小时` : `${(item.time_gap_hours / 24).toFixed(1)} 天`}
                    </p>
                  </Link>
                ))
              )}
            </div>
            <p className="mt-3 text-[10.5px] leading-relaxed text-muted-soft">
              系统只提示候选并给出匹配原因，从不自动合并两条报告。
            </p>
          </Card>

       </div>
      </div>

      {/* 分类 + 优先级 + 最近 */}
      <div className="grid gap-4 xl:grid-cols-3">
        <Card className="p-5">
          <SectionLabel>Category · 类别构成</SectionLabel>
          <div className="mt-1">
            <CategoryBar data={summary.by_category} />
          </div>
        </Card>
        <Card className="p-5">
          <SectionLabel>Priority · CPI 分布</SectionLabel>
          <div className="mt-1">
            <PriorityBar data={summary.priority_distribution} />
          </div>
        </Card>
        <Card className="p-5">
          <SectionLabel>Hotspots · 热点片区</SectionLabel>
          <ul className="mt-3 space-y-2.5">
            {summary.hotspots.length === 0 ? (
              <li className="text-[11.5px] text-muted">暂无聚集明显的片区。</li>
            ) : (
              summary.hotspots.map((spot) => (
                <li key={spot.key ?? spot.label}>
                  <div className="flex items-start justify-between gap-2">
                    <span className="line-clamp-2 text-[11.5px] leading-snug text-ink-soft">{spot.label}</span>
                    <span className="mono shrink-0 text-[10.5px] text-muted">{spot.count} 条</span>
                  </div>
                  <Meter
                    value={spot.avg_cpi}
                    color={spot.avg_cpi >= 3.6 ? '#E2701F' : '#0F7A5F'}
                    className="mt-1"
                  />
                </li>
              ))
            )}
          </ul>
          <p className="mt-3 text-[10px] leading-relaxed text-muted-soft">
            网格聚合结果，仅表示报告集中程度，不等同于真实风险等级。
          </p>
        </Card>
      </div>

      {/* 最近报告 */}
      <Card className="overflow-hidden">
        <div className="flex items-center justify-between border-b border-line px-5 py-4">
          <div>
            <SectionLabel>Recent · 最近提交</SectionLabel>
            <p className="mt-1.5 text-[14px] font-semibold text-ink">最新 6 条记录</p>
          </div>
          <Link href="/admin/reports" className="inline-flex items-center gap-1 text-[11.5px] font-medium text-civic">
            全部报告
            <ArrowUpRight className="h-3 w-3" />
          </Link>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left">
            <thead>
              <tr className="border-b border-line bg-paper/60 text-[10.5px] uppercase tracking-[0.08em] text-muted">
                <th className="px-4 py-2 font-medium">编号</th>
                <th className="px-4 py-2 font-medium">类别</th>
                <th className="px-4 py-2 font-medium">描述</th>
                <th className="px-4 py-2 font-medium">状态</th>
                <th className="px-4 py-2 font-medium">CPI</th>
                <th className="px-4 py-2 font-medium">提交时间</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line/60">
              {recent.map((report) => (
                <tr key={report.id} className="text-[12px] transition-colors hover:bg-paper/50">
                  <td className="px-4 py-2.5">
                    <Link href={`/admin/reports/${report.public_id}`} className="mono text-[11px] text-civic">
                      {report.public_id}
                    </Link>
                  </td>
                  <td className="px-4 py-2.5">
                    <CategoryBadge category={report.confirmed_category ?? report.category} size="sm" withIcon={false} />
                  </td>
                  <td className="max-w-[280px] px-4 py-2.5">
                    <span className="line-clamp-1 text-ink-soft">{report.description}</span>
                  </td>
                  <td className="px-4 py-2.5">
                    <StatusBadge status={report.status} size="sm" />
                  </td>
                  <td className="mono px-4 py-2.5 text-[11px] text-ink-soft">
                    {report.priority?.cpi.toFixed(2) ?? '—'}
                  </td>
                  <td className="px-4 py-2.5 text-[11px] text-muted"><RelativeTime value={report.created_at} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <p className="pb-2 text-[10.5px] text-muted-soft">统计不含被判重复与无效的记录；解决率 = 已处理 / 有效报告。</p>
    </div>
  );
}






