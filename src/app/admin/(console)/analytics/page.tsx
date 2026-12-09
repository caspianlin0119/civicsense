import { Activity, ArrowUpRight, Gauge, Timer, TrendingUp } from 'lucide-react';
import { CategoryBar, PriorityBar, StatusDonut, TrendChart } from '@/components/admin/Charts';
import DensityMapCard from '@/components/admin/DensityMapCard';
import { ButtonLink } from '@/components/ui/button';
import { Card, SectionLabel } from '@/components/ui/display';
import { CATEGORIES, CATEGORY_ORDER, STATUSES, STATUS_ORDER } from '@/lib/constants';
import { getAnalytics, getHeatPoints, listMapPoints } from '@/lib/db/backend';
import { formatHours, pct } from '@/lib/utils';

export const dynamic = 'force-dynamic';

export default async function AnalyticsPage() {
  const [summary, heat, markers] = await Promise.all([
    getAnalytics(),
    getHeatPoints(),
    listMapPoints({ limit: 400, includeUnreviewed: true }),
  ]);

  const densityMax = heat.reduce((acc, point) => Math.max(acc, point.weight), 1);
  const matrix = new Map<string, number>();
  for (const cell of summary.category_status_matrix) {
    matrix.set(`${cell.category}:${cell.status}`, cell.count);
  }
  const maxCell = Math.max(1, ...summary.category_status_matrix.map((cell) => cell.count));

  const kpis = [
    {
      label: '报告总数',
      value: summary.totals.reports,
      hint: '不含被判重复的记录',
      icon: Activity,
      color: '#0F7A5F',
    },
    {
      label: '解决率',
      value: `${summary.totals.resolution_rate}%`,
      hint: `已处理 ${summary.totals.resolved} 条`,
      icon: TrendingUp,
      color: '#1D4ED8',
    },
    {
      label: '平均 CPI',
      value: summary.totals.avg_cpi.toFixed(2),
      hint: '1.0 – 5.0 区间',
      icon: Gauge,
      color: '#E2701F',
    },
    {
      label: '处理中位时长',
      value: formatHours(summary.totals.median_hours_to_resolve),
      hint: '提交 → 标记完成',
      icon: Timer,
      color: '#6D3BD1',
    },
  ];

  return (
    <div className="space-y-5">
      <header className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <p className="eyebrow">Console · Analytics</p>
          <h1 className="mt-2 text-[24px] font-semibold tracking-[-0.025em] text-ink">数据分析</h1>
          <p className="mt-1 text-[12.5px] text-muted">
            按类别、状态与时间统计，不含被判重复与无效的记录。
          </p>
        </div>
        <ButtonLink href="/map" size="sm" variant="secondary">
          在公开地图查看
          <ArrowUpRight className="h-3.5 w-3.5" />
        </ButtonLink>
      </header>

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {kpis.map((item) => (
          <Card key={item.label} className="p-4">
            <div className="flex items-center justify-between">
              <p className="text-[11.5px] text-muted">{item.label}</p>
              <item.icon className="h-3.5 w-3.5" style={{ color: item.color }} strokeWidth={2} />
            </div>
            <p className="num mt-2.5 text-[26px] font-semibold leading-none text-ink">{item.value}</p>
            <p className="mt-2 text-[10.5px] text-muted-soft">{item.hint}</p>
          </Card>
        ))}
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.6fr_1fr]">
        <Card className="p-5">
          <SectionLabel>Trend · 最近 30 天</SectionLabel>
          <p className="mt-1.5 text-[14px] font-semibold text-ink">新增与完成处理趋势</p>
          <div className="mt-3">
            <TrendChart data={summary.daily} />
          </div>
        </Card>
        <Card className="p-5">
          <SectionLabel>Status · 状态分布</SectionLabel>
          <p className="mt-1.5 text-[14px] font-semibold text-ink">队列构成</p>
          <div className="mt-4">
            <StatusDonut data={summary.by_status} />
          </div>
        </Card>
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <Card className="p-5">
          <SectionLabel>Category · 类别构成</SectionLabel>
          <div className="mt-1">
            <CategoryBar data={summary.by_category} />
          </div>
          <ul className="mt-2 space-y-1">
            {summary.by_category.map((item) => (
              <li key={item.category} className="flex items-center justify-between text-[10.5px] text-muted">
                <span className="flex items-center gap-1.5">
                  <span
                    className="h-1.5 w-1.5 rounded-full"
                    style={{ backgroundColor: CATEGORIES[item.category].color }}
                  />
                  {CATEGORIES[item.category].label}
                </span>
                <span className="mono">
                  {item.count} · {pct(item.count, summary.totals.reports)}%
                </span>
              </li>
            ))}
          </ul>
        </Card>

        <Card className="p-5">
          <SectionLabel>Priority · CPI 分布</SectionLabel>
          <div className="mt-1">
            <PriorityBar data={summary.priority_distribution} />
          </div>
          <p className="mt-2 text-[10.5px] leading-relaxed text-muted-soft">
            CPI = 0.40×严重程度 + 0.25×影响范围 + 0.20×重复频次 + 0.15×持续时间；权重可配置并保留评分依据。
          </p>
        </Card>

        <Card className="p-5">
          <SectionLabel>Hotspots · 热点片区</SectionLabel>
          <ul className="mt-3 space-y-2">
            {summary.hotspots.map((spot, index) => (
              <li key={spot.key ?? spot.label} className="flex items-start gap-2">
                <span className="mono mt-0.5 text-[10px] text-muted-soft">0{index + 1}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[11.5px] text-ink-soft">{spot.label}</p>
                  <p className="mono text-[10px] text-muted-soft">
                    {spot.count} 条 · 平均 CPI {spot.avg_cpi.toFixed(2)}
                  </p>
                </div>
              </li>
            ))}
            {summary.hotspots.length === 0 ? (
              <li className="text-[11.5px] text-muted">暂无 2 条以上的聚集网格。</li>
            ) : null}
          </ul>
        </Card>
      </div>

      <div className="grid gap-4 xl:grid-cols-[1fr_1.25fr]">
        <Card className="self-start overflow-hidden">
          <div className="border-b border-line px-4 py-3">
            <SectionLabel>Matrix · 类别 × 状态</SectionLabel>
            <p className="mt-1 text-[13px] font-semibold text-ink">交叉分布</p>
          </div>
          <div className="overflow-x-auto p-3">
            <table className="w-full min-w-[420px] border-separate border-spacing-1 text-[10.5px]">
              <thead>
                <tr>
                  <th className="text-left font-medium text-muted-soft" />
                  {STATUS_ORDER.map((status) => (
                    <th key={status} className="px-1 pb-1 text-center font-medium text-muted">
                      {STATUSES[status].label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {CATEGORY_ORDER.map((category) => (
                  <tr key={category}>
                    <td className="whitespace-nowrap py-1 pr-2 text-[10.5px] text-ink-soft">
                      {CATEGORIES[category].label}
                    </td>
                    {STATUS_ORDER.map((status) => {
                      const count = matrix.get(`${category}:${status}`) ?? 0;
                      const intensity = count / maxCell;
                      return (
                        <td
                          key={status}
                          className="h-8 rounded-md text-center align-middle"
                          style={{
                            backgroundColor: count
                              ? `${CATEGORIES[category].color}${Math.round(18 + intensity * 62)
                                  .toString(16)
                                  .padStart(2, '0')}`
                              : '#F1EFE9',
                            color: count && intensity > 0.55 ? '#fff' : '#4b5a61',
                          }}
                        >
                          <span className="mono">{count || ''}</span>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="px-4 pb-3 text-[10px] leading-relaxed text-muted-soft">
            颜色深浅表示该组合的记录数量；空白表示该组合没有记录。
          </p>
        </Card>

        <DensityMapCard
          density={heat}
          densityMax={densityMax}
          markers={markers.points}
        />
      </div>
    </div>
  );
}

