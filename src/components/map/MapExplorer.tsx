'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ChevronLeft,
  Crosshair,
  Flame,
  Layers,
  ListFilter,
  Loader2,
  MapPin,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import ReportMap, { type BBoxValue, type DensityPoint, type MapPointData } from './ReportMap';
import { ReportRow } from '@/components/report/ReportCard';
import { CategoryBadge, StatusBadge } from '@/components/ui/badge';
import { Button, ButtonLink } from '@/components/ui/button';
import { EmptyState, Meter } from '@/components/ui/display';
import { CATEGORIES, CATEGORY_ORDER, MAP_DEFAULT_CENTER, STATUSES, STATUS_ORDER } from '@/lib/constants';
import type { Category, ReportStatus } from '@/lib/types';
import { IS_STATIC_DEMO } from '@/lib/runtime';
import { cn } from '@/lib/utils';

interface MapExplorerProps {
  initialPoints: MapPointData[];
  initialTotal: number;
  hiddenUnreviewed: number;
  isAdmin: boolean;
}

type Duration = 'all' | '7' | '30' | '90';

const DURATION_OPTIONS: Array<{ value: Duration; label: string }> = [
  { value: 'all', label: '全部时间' },
  { value: '7', label: '近 7 天' },
  { value: '30', label: '近 30 天' },
  { value: '90', label: '近 90 天' },
];

export default function MapExplorer({
  initialPoints,
  initialTotal,
  hiddenUnreviewed,
  isAdmin,
}: MapExplorerProps) {
  const [points, setPoints] = useState<MapPointData[]>(initialPoints);
  const [total, setTotal] = useState(initialTotal);
  const [hidden, setHidden] = useState(hiddenUnreviewed);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [categories, setCategories] = useState<Category[]>([]);
  const [statuses, setStatuses] = useState<ReportStatus[]>([]);
  const [duration, setDuration] = useState<Duration>('all');
  const [minCpi, setMinCpi] = useState(1);
  const [query, setQuery] = useState('');
  const [includeUnreviewed, setIncludeUnreviewed] = useState(false);

  const [view, setView] = useState<'points' | 'density'>('points');
  const [density, setDensity] = useState<DensityPoint[] | null>(null);
  const [densityMax, setDensityMax] = useState(1);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [bbox, setBbox] = useState<BBoxValue | null>(null);
  const [panel, setPanel] = useState<'none' | 'filters' | 'list'>('none');
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const selected = useMemo(
    () => points.find((point) => point.id === selectedId) ?? null,
    [points, selectedId],
  );

  const handleBounds = useCallback((box: BBoxValue) => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => setBbox(box), 320);
  }, []);

  const fetchPoints = useCallback(async () => {
    // 静态导出没有服务端 API：数据与筛选都在浏览器内完成
    if (IS_STATIC_DEMO) return;
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (bbox) {
        params.set(
          'bbox',
          `${bbox.minLng.toFixed(5)},${bbox.minLat.toFixed(5)},${bbox.maxLng.toFixed(5)},${bbox.maxLat.toFixed(5)}`,
        );
      }
      if (categories.length) params.set('categories', categories.join(','));
      if (statuses.length) params.set('statuses', statuses.join(','));
      if (duration !== 'all') params.set('days', duration);
      if (minCpi > 1) params.set('minCpi', String(minCpi));
      if (query.trim()) params.set('q', query.trim());
      if (isAdmin && includeUnreviewed) params.set('includeUnreviewed', '1');

      const response = await fetch(`/api/reports?${params.toString()}`, { cache: 'no-store' });
      const payload = (await response.json()) as {
        points?: MapPointData[];
        total?: number;
        hiddenUnreviewed?: number;
        error?: string;
      };
      if (!response.ok) throw new Error(payload.error ?? '加载失败');
      setPoints(payload.points ?? []);
      setTotal(payload.total ?? 0);
      setHidden(payload.hiddenUnreviewed ?? 0);
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载失败');
    } finally {
      setLoading(false);
    }
  }, [bbox, categories, statuses, duration, minCpi, query, includeUnreviewed, isAdmin]);

  useEffect(() => {
    void fetchPoints();
  }, [fetchPoints]);

  // 静态演示：不发请求，用构建时的点位在浏览器内筛选
  useEffect(() => {
    if (!IS_STATIC_DEMO) return;
    let list = initialPoints;
    if (categories.length) list = list.filter((point) => categories.includes(point.category));
    if (statuses.length) list = list.filter((point) => statuses.includes(point.status));
    if (duration !== 'all') {
      const cutoff = Date.now() - Number(duration) * 86_400_000;
      list = list.filter((point) => new Date(point.created_at).getTime() >= cutoff);
    }
    if (minCpi > 1) list = list.filter((point) => (point.cpi ?? 0) >= minCpi);
    const needle = query.trim().toLowerCase();
    if (needle) {
      list = list.filter(
        (point) =>
          point.public_id.toLowerCase().includes(needle) ||
          (point.description ?? '').toLowerCase().includes(needle),
      );
    }
    if (bbox) {
      list = list.filter(
        (point) =>
          point.latitude >= bbox.minLat &&
          point.latitude <= bbox.maxLat &&
          point.longitude >= bbox.minLng &&
          point.longitude <= bbox.maxLng,
      );
    }
    setPoints(list);
    setTotal(list.length);
    setHidden(0);
    setLoading(false);
  }, [categories, statuses, duration, minCpi, query, bbox, initialPoints]);

  const loadDensity = useCallback(async () => {
    if (density) return;
    try {
      const response = await fetch('/api/analytics/heatmap', { cache: 'no-store' });
      if (!response.ok) return;
      const payload = (await response.json()) as { points: DensityPoint[]; max_weight: number };
      setDensity(payload.points);
      setDensityMax(Math.max(1, payload.max_weight));
    } catch {
      /* 忽略：密度层是可选视图 */
    }
  }, [density]);

  useEffect(() => {
    if (view === 'density') void loadDensity();
  }, [view, loadDensity]);

  const activeFilterCount =
    categories.length +
    statuses.length +
    (duration !== 'all' ? 1 : 0) +
    (minCpi > 1 ? 1 : 0) +
    (query.trim() ? 1 : 0);

  const reset = () => {
    setCategories([]);
    setStatuses([]);
    setDuration('all');
    setMinCpi(1);
    setQuery('');
  };

  const list = useMemo(
    () =>
      [...points].sort((a, b) => {
        if (minCpi > 1) return (b.cpi ?? 0) - (a.cpi ?? 0);
        return b.created_at.localeCompare(a.created_at);
      }),
    [points, minCpi],
  );

  return (
    <div className="relative h-[calc(100dvh-4rem)] w-full overflow-hidden bg-paper-deep">
      <div className="absolute inset-0">
        <ReportMap
          points={view === 'points' ? points : []}
          density={view === 'density' ? density : null}
          densityMax={densityMax}
          selectedId={selectedId}
          onSelect={(id) => {
            setSelectedId(id);
            if (id) setPanel('none');
          }}
          onBoundsChange={handleBounds}
          center={MAP_DEFAULT_CENTER}
          zoom={15.1}
          ariaLabel="社区问题地图"
        />
      </div>

      {/* ---------- 左侧筛选栏 ---------- */}
      <aside
        className={cn(
          'absolute left-0 top-0 z-20 flex h-full w-full max-w-[320px] flex-col border-r border-line bg-surface shadow-panel transition-transform duration-300 lg:translate-x-0',
          panel === 'filters' ? 'translate-x-0' : '-translate-x-full',
        )}
      >
        <div className="flex items-start justify-between border-b border-line px-4 pb-3 pt-4">
          <div>
            <p className="eyebrow">Map · 问题地图</p>
            <h1 className="mt-1.5 text-[17px] font-semibold tracking-tight text-ink">公开问题点位</h1>
            <p className="mt-1 text-[11.5px] text-muted">
              <span className="mono">{total}</span> 条符合筛选
              {hidden > 0 ? (
                <span className="text-muted-soft"> · {hidden} 条待审核未显示</span>
              ) : null}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setPanel('none')}
            className="grid h-8 w-8 place-items-center rounded-lg text-muted hover:bg-paper-deep lg:hidden"
            aria-label="关闭筛选"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto thin-scrollbar px-4 py-4">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-medium text-muted">类别</p>
            {activeFilterCount > 0 ? (
              <button
                type="button"
                onClick={reset}
                className="inline-flex items-center gap-1 text-[11px] text-muted hover:text-ink"
              >
                <RotateCcw className="h-3 w-3" />
                重置
              </button>
            ) : null}
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {CATEGORY_ORDER.map((category) => {
              const active = categories.includes(category);
              return (
                <button
                  key={category}
                  type="button"
                  onClick={() =>
                    setCategories((prev) =>
                      prev.includes(category) ? prev.filter((item) => item !== category) : [...prev, category],
                    )
                  }
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-[11.5px] transition-colors',
                    active
                      ? 'border-transparent text-white'
                      : 'border-line-strong bg-surface text-ink-soft hover:bg-paper',
                  )}
                  style={active ? { backgroundColor: CATEGORIES[category].color } : undefined}
                >
                  <span
                    className="h-1.5 w-1.5 rounded-full"
                    style={{ backgroundColor: active ? 'rgba(255,255,255,0.9)' : CATEGORIES[category].color }}
                  />
                  {CATEGORIES[category].label}
                </button>
              );
            })}
          </div>

          <p className="mt-5 text-[11px] font-medium text-muted">状态</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {STATUS_ORDER.map((status) => {
              const active = statuses.includes(status);
              return (
                <button
                  key={status}
                  type="button"
                  onClick={() =>
                    setStatuses((prev) =>
                      prev.includes(status) ? prev.filter((item) => item !== status) : [...prev, status],
                    )
                  }
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-[11.5px] transition-colors',
                    active
                      ? 'border-transparent text-white'
                      : 'border-line-strong bg-surface text-ink-soft hover:bg-paper',
                  )}
                  style={active ? { backgroundColor: STATUSES[status].color } : undefined}
                >
                  {STATUSES[status].label}
                </button>
              );
            })}
          </div>

          <p className="mt-5 text-[11px] font-medium text-muted">时间范围</p>
          <div className="mt-2 grid grid-cols-2 gap-1.5">
            {DURATION_OPTIONS.map((option) => (
              <button
                key={option.value}
                type="button"
                onClick={() => setDuration(option.value)}
                className={cn(
                  'rounded-lg border px-2 py-1.5 text-[11.5px] transition-colors',
                  duration === option.value
                    ? 'border-ink bg-ink text-white'
                    : 'border-line-strong bg-surface text-ink-soft hover:bg-paper',
                )}
              >
                {option.label}
              </button>
            ))}
          </div>

          <div className="mt-5 flex items-center justify-between">
            <p className="text-[11px] font-medium text-muted">优先级下限</p>
            <span className="mono text-[11px] text-ink">CPI ≥ {minCpi.toFixed(1)}</span>
          </div>
          <input
            type="range"
            min={1}
            max={5}
            step={0.1}
            value={minCpi}
            onChange={(event) => setMinCpi(Number(event.target.value))}
            className="mt-2 w-full accent-[var(--color-civic)]"
            aria-label="优先级下限"
          />
          <Meter value={minCpi} color="var(--color-civic)" className="mt-1" />

          <div className="relative mt-5">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-soft" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="搜索编号或描述…"
              className="h-9 w-full rounded-lg border border-line-strong bg-surface pl-8 pr-3 text-[12px] text-ink placeholder:text-muted-soft focus:border-civic focus:outline-none"
            />
          </div>

          {isAdmin ? (
            <label className="mt-4 flex cursor-pointer items-center gap-2 rounded-lg border border-line bg-paper/60 px-3 py-2">
              <input
                type="checkbox"
                checked={includeUnreviewed}
                onChange={(event) => setIncludeUnreviewed(event.target.checked)}
                className="h-3.5 w-3.5 accent-[var(--color-civic)]"
              />
              <span className="text-[11.5px] text-ink-soft">显示待审核报告（仅管理员）</span>
            </label>
          ) : null}
        </div>

        <div className="border-t border-line px-4 py-3">
          <div className="flex items-center justify-between">
            <p className="text-[10.5px] font-medium text-muted">图例</p>
            <div className="flex rounded-lg border border-line p-0.5">
              <button
                type="button"
                onClick={() => setView('points')}
                className={cn(
                  'inline-flex items-center gap-1 rounded-md px-2 py-1 text-[10.5px]',
                  view === 'points' ? 'bg-ink text-white' : 'text-muted',
                )}
              >
                <MapPin className="h-3 w-3" />
                点位
              </button>
              {isAdmin ? (
                <button
                  type="button"
                  onClick={() => setView('density')}
                  className={cn(
                    'inline-flex items-center gap-1 rounded-md px-2 py-1 text-[10.5px]',
                    view === 'density' ? 'bg-ink text-white' : 'text-muted',
                  )}
                >
                  <Flame className="h-3 w-3" />
                  密度
                </button>
              ) : null}
            </div>
          </div>
          <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1">
            {CATEGORY_ORDER.map((category) => (
              <span key={category} className="flex items-center gap-1.5 text-[10.5px] text-muted">
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: CATEGORIES[category].color }}
                />
                {CATEGORIES[category].short}
              </span>
            ))}
          </div>
          <p className="mt-2.5 text-[10px] leading-relaxed text-muted-soft">
            实心 = 已公开，半透明 = 已处理。点位经过模糊处理，只精确到街区。
          </p>
        </div>
      </aside>

      {/* ---------- 右侧列表 ---------- */}
      <aside
        className={cn(
          'absolute right-0 top-0 z-20 flex h-full w-full max-w-[380px] flex-col border-l border-line bg-paper shadow-panel transition-transform duration-300 lg:translate-x-0',
          panel === 'list' ? 'translate-x-0' : 'translate-x-full',
        )}
      >
        <div className="flex items-center justify-between border-b border-line bg-surface px-4 py-3">
          <div>
            <p className="mono text-[10px] uppercase tracking-[0.14em] text-muted-soft">Results</p>
            <p className="mt-0.5 text-[13px] font-medium text-ink">
              {loading ? '正在加载…' : `${list.length} 条点位`}
            </p>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => void fetchPoints()}
              className="grid h-8 w-8 place-items-center rounded-lg text-muted hover:bg-paper-deep"
              aria-label="刷新"
            >
              <Loader2 className={cn('h-3.5 w-3.5', loading && 'animate-spin')} />
            </button>
            <button
              type="button"
              onClick={() => setPanel('none')}
              className="grid h-8 w-8 place-items-center rounded-lg text-muted hover:bg-paper-deep lg:hidden"
              aria-label="关闭列表"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto thin-scrollbar px-2 py-2">
          {error ? (
            <div className="m-2 rounded-lg border border-rose/20 bg-rose-soft px-3 py-2 text-[12px] text-rose">
              {error}
            </div>
          ) : null}

          {selected ? (
            <div className="m-2 rounded-xl border border-civic/30 bg-surface p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="mono text-[10.5px] text-muted-soft">{selected.public_id}</span>
                <button
                  type="button"
                  onClick={() => setSelectedId(null)}
                  className="text-[10.5px] text-muted hover:text-ink"
                >
                  取消选择
                </button>
              </div>
              <p className="mt-1.5 text-[12.5px] leading-relaxed text-ink-soft">{selected.description}</p>
              <div className="mt-2 flex items-center gap-1.5">
                <CategoryBadge category={selected.category} size="sm" />
                <StatusBadge status={selected.status} size="sm" />
              </div>
              <div className="mt-2.5 flex gap-2">
                <ButtonLink href={`/reports/${selected.public_id}`} size="sm" className="flex-1">
                  查看详情
                </ButtonLink>
                <Link
                  href="/report/new"
                  className="inline-flex flex-1 items-center justify-center rounded-lg border border-line-strong px-3 text-[12px] text-ink-soft hover:bg-paper"
                >
                  报告新问题
                </Link>
              </div>
            </div>
          ) : null}

          {list.length === 0 && !loading ? (
            <EmptyState
              className="m-2 border-line"
              icon={<ListFilter className="h-5 w-5" />}
              title="当前条件下没有点位"
              description="试试放宽筛选条件，或拖动地图到其它区域。"
              action={
                <Button variant="secondary" size="sm" onClick={reset}>
                  清除筛选
                </Button>
              }
            />
          ) : null}

          <div className="space-y-0.5">
            {list.map((point) => (
              <ReportRow
                key={point.id}
                active={selectedId === point.id}
                onClick={() => setSelectedId(point.id)}
                report={{
                  id: point.id,
                  public_id: point.public_id,
                  category: point.category,
                  status: point.status,
                  description: point.description ?? '',
                  created_at: point.created_at,
                  thumbnail: point.thumbnail,
                  cpi: point.cpi ?? null,
                }}
              />
            ))}
          </div>
        </div>

        <div className="border-t border-line bg-surface px-4 py-3">
          <ButtonLink href="/report/new" size="sm" className="w-full">
            <Crosshair className="h-3.5 w-3.5" />
            在这里报告一个问题
          </ButtonLink>
        </div>
      </aside>

      {/* ---------- 移动端底部操作条 ---------- */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-30 flex items-end justify-between gap-2 p-3 lg:hidden">
        <div className="pointer-events-auto flex gap-2">
          <button
            type="button"
            onClick={() => setPanel(panel === 'filters' ? 'none' : 'filters')}
            className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-3.5 py-2.5 text-[12px] font-medium text-ink shadow-lift"
          >
            <ListFilter className="h-3.5 w-3.5" />
            筛选
            {activeFilterCount > 0 ? (
              <span className="grid h-4 min-w-4 place-items-center rounded-full bg-civic px-1 text-[9px] text-white">
                {activeFilterCount}
              </span>
            ) : null}
          </button>
          {isAdmin && view === 'density' ? (
            <button
              type="button"
              onClick={() => setView('points')}
              className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-3.5 py-2.5 text-[12px] font-medium text-ink shadow-lift"
            >
              <Layers className="h-3.5 w-3.5" />
              点位
            </button>
          ) : null}
        </div>
        <button
          type="button"
          onClick={() => setPanel(panel === 'list' ? 'none' : 'list')}
          className="pointer-events-auto inline-flex items-center gap-1.5 rounded-full bg-ink px-4 py-2.5 text-[12px] font-medium text-white shadow-lift"
        >
          <ChevronLeft className="h-3.5 w-3.5 rotate-180" />
          列表 {list.length}
        </button>
      </div>

      {view === 'density' ? (
        <div className="pointer-events-none absolute bottom-4 left-1/2 z-10 hidden -translate-x-1/2 items-center gap-2 rounded-full border border-line bg-surface/95 px-3.5 py-2 shadow-card lg:flex">
          <span className="text-[10.5px] text-muted">低</span>
          <span
            className="h-1.5 w-24 rounded-full"
            style={{ background: 'linear-gradient(90deg,#0e6f58,#c2711d,#9f1239)' }}
          />
          <span className="text-[10.5px] text-muted">高</span>
          <span className="text-[10px] text-muted-soft">报告数量分布</span>
        </div>
      ) : null}
    </div>
  );
}


