'use client';

import { useState } from 'react';
import { Flame, MapPin } from 'lucide-react';
import ReportMap, { type DensityPoint, type MapPointData } from '@/components/map/ReportMap';
import { Card, SectionLabel } from '@/components/ui/display';
import { MAP_DEFAULT_CENTER } from '@/lib/constants';
import { cn } from '@/lib/utils';

export default function DensityMapCard({
  density,
  densityMax,
  markers,
}: {
  density: DensityPoint[];
  densityMax: number;
  markers: MapPointData[];
}) {
  const [mode, setMode] = useState<'density' | 'points'>('density');

  return (
    <Card className="overflow-hidden">
      <div className="flex items-center justify-between border-b border-line px-4 py-3">
        <div>
          <SectionLabel>Density · 报告密度</SectionLabel>
          <p className="mt-1 text-[13px] font-semibold text-ink">网格聚合热力与点位分布</p>
        </div>
        <div className="flex rounded-lg border border-line p-0.5">
          <button
            type="button"
            onClick={() => setMode('density')}
            className={cn(
              'inline-flex items-center gap-1 rounded-md px-2 py-1 text-[10.5px]',
              mode === 'density' ? 'bg-ink text-white' : 'text-muted',
            )}
          >
            <Flame className="h-3 w-3" />
            密度
          </button>
          <button
            type="button"
            onClick={() => setMode('points')}
            className={cn(
              'inline-flex items-center gap-1 rounded-md px-2 py-1 text-[10.5px]',
              mode === 'points' ? 'bg-ink text-white' : 'text-muted',
            )}
          >
            <MapPin className="h-3 w-3" />
            点位
          </button>
        </div>
      </div>

      <div className="h-[360px]">
        <ReportMap
          density={mode === 'density' ? density : null}
          densityMax={densityMax}
          points={mode === 'points' ? markers : []}
          center={MAP_DEFAULT_CENTER}
          zoom={14}
          showControls={false}
          ariaLabel="报告密度地图"
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-2.5">
        <span className="flex items-center gap-2">
          <span className="text-[10px] text-muted">低</span>
          <span
            className="h-1.5 w-24 rounded-full"
            style={{ background: 'linear-gradient(90deg,#0e6f58,#c2711d,#9f1239)' }}
          />
          <span className="text-[10px] text-muted">高</span>
        </span>
        <span className="text-[10px] text-muted-soft">
          {density.length} 个网格 · 密度只表示报告集中程度，不等同于真实风险等级
        </span>
      </div>
    </Card>
  );
}
