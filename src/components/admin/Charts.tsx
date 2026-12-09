'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { CATEGORIES, STATUSES } from '@/lib/constants';
import type { AnalyticsSummary } from '@/lib/types';

const TOOLTIP_STYLE = {
  borderRadius: 10,
  border: '1px solid #e3e0d7',
  fontSize: 12,
  padding: '6px 10px',
  boxShadow: '0 12px 30px -18px rgba(16,26,31,0.35)',
  background: '#fff',
} as const;

const LABEL_STYLE = { fontSize: 11, color: '#63737b' } as const;

const AXIS = {
  tick: { fontSize: 10.5, fill: '#8a979d', fontFamily: 'var(--font-mono)' },
  axisLine: false,
  tickLine: false,
} as const;

/**
 * 先测量容器宽度，再用显式 width/height 渲染图表。
 * 这样避免响应式容器在首屏测量为 0 时把内部坐标系锁定在错误尺寸上
 * （表现为图形缩在左下角、坐标轴缺失）。
 */
function ChartFrame({
  height,
  children,
}: {
  height: number;
  children: (size: { width: number; height: number }) => ReactNode;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(0);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;

    const measure = (value: number) => {
      const next = Math.max(0, Math.floor(value));
      setWidth((prev) => (Math.abs(prev - next) > 1 ? next : prev));
    };

    measure(element.getBoundingClientRect().width);
    const observer = new ResizeObserver((entries) => {
      measure(entries[0]?.contentRect.width ?? 0);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={ref} className="w-full min-w-0" style={{ height }}>
      {width > 0 ? children({ width, height }) : null}
    </div>
  );
}

export function TrendChart({ data }: { data: AnalyticsSummary['daily'] }) {
  const formatted = data.map((item) => ({ ...item, label: item.date.slice(5) }));

  return (
    <ChartFrame height={232}>
      {({ width, height }) => (
        <AreaChart width={width} height={height} data={formatted} margin={{ top: 8, right: 4, left: -18, bottom: 0 }}>
          <defs>
            <linearGradient id="fillCreated" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#0e6f58" stopOpacity={0.28} />
              <stop offset="100%" stopColor="#0e6f58" stopOpacity={0.02} />
            </linearGradient>
            <linearGradient id="fillResolved" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#c2711d" stopOpacity={0.22} />
              <stop offset="100%" stopColor="#c2711d" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="#eae7df" vertical={false} />
          <XAxis dataKey="label" {...AXIS} interval={4} />
          <YAxis {...AXIS} width={38} allowDecimals={false} />
          <Tooltip contentStyle={TOOLTIP_STYLE} labelStyle={LABEL_STYLE} />
          <Area
            type="monotone"
            dataKey="created"
            name="新增报告"
            stroke="#0e6f58"
            strokeWidth={1.8}
            fill="url(#fillCreated)"
            isAnimationActive={false}
          />
          <Area
            type="monotone"
            dataKey="resolved"
            name="完成处理"
            stroke="#c2711d"
            strokeWidth={1.6}
            fill="url(#fillResolved)"
            isAnimationActive={false}
          />
        </AreaChart>
      )}
    </ChartFrame>
  );
}

export function CategoryBar({ data }: { data: AnalyticsSummary['by_category'] }) {
  const formatted = data.map((item) => ({
    name: CATEGORIES[item.category].label,
    count: item.count,
    color: CATEGORIES[item.category].color,
  }));

  return (
    <ChartFrame height={216}>
      {({ width, height }) => (
        <BarChart width={width} height={height} data={formatted} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#eae7df" vertical={false} />
          <XAxis dataKey="name" {...AXIS} />
          <YAxis {...AXIS} width={38} allowDecimals={false} />
          <Tooltip contentStyle={TOOLTIP_STYLE} labelStyle={LABEL_STYLE} />
          <Bar dataKey="count" name="报告数" radius={[6, 6, 0, 0]} maxBarSize={54} isAnimationActive={false}>
            {formatted.map((entry) => (
              <Cell key={entry.name} fill={entry.color} />
            ))}
          </Bar>
        </BarChart>
      )}
    </ChartFrame>
  );
}

export function StatusDonut({ data }: { data: AnalyticsSummary['by_status'] }) {
  const formatted = data
    .filter((item) => item.count > 0)
    .map((item) => ({
      name: STATUSES[item.status].label,
      value: item.count,
      color: STATUSES[item.status].color,
    }));
  const total = formatted.reduce((acc, item) => acc + item.value, 0);

  return (
    <div className="flex items-center gap-4">
      <div className="relative h-[168px] w-[168px] shrink-0">
        <PieChart width={168} height={168}>
          <Pie
            data={formatted}
            dataKey="value"
            nameKey="name"
            innerRadius={52}
            outerRadius={76}
            paddingAngle={2}
            stroke="#fff"
            strokeWidth={2}
            isAnimationActive={false}
          >
            {formatted.map((entry) => (
              <Cell key={entry.name} fill={entry.color} />
            ))}
          </Pie>
          <Tooltip contentStyle={TOOLTIP_STYLE} labelStyle={LABEL_STYLE} />
        </PieChart>
        <div className="pointer-events-none absolute inset-0 grid place-items-center">
          <div className="text-center">
            <div className="num text-[22px] font-semibold leading-none text-ink">{total}</div>
            <div className="mt-1 text-[10px] text-muted-soft">全部记录</div>
          </div>
        </div>
      </div>
      <ul className="min-w-0 flex-1 space-y-1.5">
        {formatted.map((item) => (
          <li key={item.name} className="flex items-center gap-2 text-[11.5px]">
            <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: item.color }} />
            <span className="text-ink-soft">{item.name}</span>
            <span className="mono ml-auto text-[10.5px] text-muted">{item.value}</span>
          </li>
        ))}
        <li className="pt-1 text-[9.5px] leading-relaxed text-muted-soft">
          含无效与重复记录；问题总数只统计有效报告
        </li>
      </ul>
    </div>
  );
}

export function PriorityBar({ data }: { data: AnalyticsSummary['priority_distribution'] }) {
  const colors = ['#5B6780', '#0F7A5F', '#B4661A', '#E2701F', '#9F1239'];
  const formatted = data.map((item, index) => ({
    name: item.bucket,
    count: item.count,
    color: colors[index] ?? '#5B6780',
  }));

  return (
    <ChartFrame height={200}>
      {({ width, height }) => (
        <BarChart width={width} height={height} data={formatted} margin={{ top: 8, right: 8, left: -22, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#eae7df" vertical={false} />
          <XAxis dataKey="name" {...AXIS} />
          <YAxis {...AXIS} width={38} allowDecimals={false} />
          <Tooltip contentStyle={TOOLTIP_STYLE} labelStyle={LABEL_STYLE} />
          <Bar dataKey="count" name="报告数" radius={[5, 5, 0, 0]} maxBarSize={44} isAnimationActive={false}>
            {formatted.map((entry) => (
              <Cell key={entry.name} fill={entry.color} />
            ))}
          </Bar>
        </BarChart>
      )}
    </ChartFrame>
  );
}
