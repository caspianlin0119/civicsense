import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, Camera, Eye, Info, MapPin, ShieldCheck } from 'lucide-react';
import ReportMap from '@/components/map/ReportMap';
import { CategoryBadge, StatusBadge } from '@/components/ui/badge';
import { ButtonLink } from '@/components/ui/button';
import { Alert, Card, KeyValue, Meter, SectionLabel } from '@/components/ui/display';
import { StatusTimeline } from '@/components/report/StatusTimeline';
import ImageGallery from '@/components/report/ImageGallery';
import { CATEGORIES } from '@/lib/constants';
import { cpiBucket } from '@/lib/algorithms/cpi';
import { getPublicReport } from '@/lib/db/backend';
import { formatDistance } from '@/lib/algorithms/geo';
import { formatDateTime } from '@/lib/utils';

export const dynamic = 'force-dynamic';

/** 静态导出时预生成所有公开报告；服务端渲染模式下该函数会被忽略 */
export async function generateStaticParams() {
  try {
    const { listMapPoints } = await import('@/lib/db/backend');
    const { points } = await listMapPoints({ limit: 500 });
    return points.map((point) => ({ id: point.public_id }));
  } catch {
    return [];
  }
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const report = await getPublicReport(decodeURIComponent(id));
  if (!report) return { title: '报告不存在' };
  return {
    title: `${report.public_id} · ${CATEGORIES[report.confirmed_category ?? report.category].label}`,
    description: report.description.slice(0, 120),
  };
}

export default async function ReportDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const report = await getPublicReport(decodeURIComponent(id));
  if (!report) notFound();

  const category = report.confirmed_category ?? report.category;
  const bucket = report.priority ? cpiBucket(report.priority.cpi) : null;
  const restricted = report.visibility === 'restricted';

  return (
    <div className="mx-auto max-w-[1100px] px-5 py-8">
      <div className="flex items-center justify-between gap-3">
        <Link
          href="/map"
          className="inline-flex items-center gap-1.5 text-[12px] text-muted transition-colors hover:text-ink"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          返回地图
        </Link>
        <ButtonLink href="/report/new" size="sm" variant="secondary">
          <Camera className="h-3.5 w-3.5" />
          报告新问题
        </ButtonLink>
      </div>

      <header className="mt-5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="mono text-[11px] uppercase tracking-[0.12em] text-muted-soft">
            {report.public_id}
          </span>
          <CategoryBadge category={category} />
          <StatusBadge status={report.status} />
          {restricted ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-paper-deep px-2 py-0.5 text-[10.5px] text-muted">
              <Eye className="h-3 w-3" />
              未公开
            </span>
          ) : null}
        </div>
        <h1 className="mt-3 max-w-3xl text-[24px] font-semibold leading-snug tracking-[-0.02em] text-ink">
          {report.description || '（提交者未填写补充描述）'}
        </h1>
        <p className="mt-2 mono text-[11px] text-muted-soft">
          提交于 {formatDateTime(report.created_at)} · 更新于 {formatDateTime(report.updated_at)}
        </p>
      </header>

      {restricted ? (
        <Alert tone="warning" className="mt-5" title="这条报告仍在审核中">
          <p className="text-[12px] leading-relaxed">
            未审核的报告不会出现在公开地图上，位置只以模糊形式展示。审核人员确认后，它会自动进入公开地图。
          </p>
        </Alert>
      ) : null}

      {report.duplicate_of ? (
        <Alert tone="neutral" className="mt-3" title="已判定为重复报告">
          <p className="text-[12px] leading-relaxed">
            经人工确认，本报告与{' '}
            <Link href={`/reports/${report.duplicate_of.public_id}`} className="font-medium text-civic underline">
              {report.duplicate_of.public_id}
            </Link>{' '}
            描述同一问题（匹配度 {Math.round(report.duplicate_of.score * 100)}%）。原始记录保留，方便追溯。
          </p>
        </Alert>
      ) : null}

      <div className="mt-6 grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-5">
          <Card className="overflow-hidden">
            <ImageGallery
              images={report.images.map((image) => ({ id: image.id, storage_path: image.storage_path }))}
              publicId={report.public_id}
            />
            <div className="flex items-center justify-between px-4 py-2.5">
              <span className="text-[11px] text-muted-soft">
                {report.images.length} 张照片
              </span>

            </div>
          </Card>

          <Card className="overflow-hidden">
            <div className="h-[320px]">
              <ReportMap
                points={[
                  {
                    id: report.id,
                    public_id: report.public_id,
                    category,
                    status: report.status,
                    latitude: report.display_latitude,
                    longitude: report.display_longitude,
                    created_at: report.created_at,
                    thumbnail: report.images[0]?.storage_path ?? null,
                    cpi: report.priority?.cpi ?? null,
                    description: report.description,
                  },
                ]}
                privacyCircle={{
                  lat: report.display_latitude,
                  lng: report.display_longitude,
                  radiusM: 90,
                }}
                center={{ lat: report.display_latitude, lng: report.display_longitude }}
                zoom={16}
                showControls={false}
                cluster={false}
                ariaLabel="报告位置（隐私模糊）"
              />
            </div>
            <div className="border-t border-line px-4 py-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-[12px] text-ink">
                  <MapPin className="h-3.5 w-3.5 text-civic" />
                  <span className="mono">
                    {report.display_latitude.toFixed(5)}, {report.display_longitude.toFixed(5)}
                  </span>
                </div>
                <span className="text-[11px] text-muted">模糊处理，精确位置仅管理员可见</span>
              </div>
              <div className="mt-2 flex items-center gap-1.5 text-[11px] text-muted-soft">
                <ShieldCheck className="h-3.5 w-3.5" />
                定位来源：
                {report.location_source === 'geolocation'
                  ? `浏览器定位${report.location_accuracy_m ? `（精度 ±${report.location_accuracy_m} 米）` : ''}`
                  : '用户在地图上手动选点'}
              </div>
            </div>
          </Card>

          <div className="grid gap-4 sm:grid-cols-2">
            <Card className="p-4">
              <SectionLabel>Nearby · 同片区聚集</SectionLabel>
              <p className="mt-2 text-[13px] text-ink">
                150 米范围内另有 <span className="num font-semibold">{report.nearby.nearby}</span> 条报告
              </p>
              <p className="mt-1 text-[11.5px] leading-relaxed text-muted">
                其中同类问题 {report.nearby.same_category} 条
                {report.nearby.nearest_m !== null
                  ? `，最近一条相距 ${formatDistance(report.nearby.nearest_m)}。`
                  : '。'}
              </p>
            </Card>
            <Card className="p-4">
              <SectionLabel>Category · 类别确认</SectionLabel>
              <div className="mt-2 flex items-center gap-2">
                <CategoryBadge category={report.category} />
                {report.confirmed_category && report.confirmed_category !== report.category ? (
                  <>
                    <span className="text-[11px] text-muted-soft">→ 人工确认</span>
                    <CategoryBadge category={report.confirmed_category} />
                  </>
                ) : (
                  <span className="text-[11px] text-muted">
                    {report.confirmed_category ? '已由人工确认' : '尚未人工确认'}
                  </span>
                )}
              </div>
              <p className="mt-2 text-[11.5px] leading-relaxed text-muted">
                {CATEGORIES[category].description}
              </p>
            </Card>
          </div>
        </div>

        <div className="space-y-4">
          <Card className="p-4">
            <div className="flex items-center justify-between">
              <SectionLabel>Priority · 优先级</SectionLabel>
              {bucket ? (
                <span
                  className="rounded-full px-2 py-0.5 text-[10.5px] font-medium"
                  style={{ backgroundColor: `${bucket.color}18`, color: bucket.color }}
                >
                  {bucket.label}
                </span>
              ) : null}
            </div>
            {report.priority ? (
              <>
                <div className="mt-2 flex items-end gap-2">
                  <span className="num text-[34px] font-semibold leading-none text-ink">
                    {report.priority.cpi.toFixed(2)}
                  </span>
                  <span className="mb-1 mono text-[10px] uppercase tracking-[0.08em] text-muted-soft">
                    / 5.00
                  </span>
                </div>
                <div className="mt-3 space-y-2">
                  {[
                    ['严重程度', report.priority.severity],
                    ['影响范围', report.priority.exposure],
                    ['重复频次', report.priority.frequency],
                    ['持续时间', report.priority.duration],
                  ].map(([label, value]) => (
                    <div key={label as string} className="flex items-center gap-2.5">
                      <span className="w-16 shrink-0 text-[11px] text-muted">{label}</span>
                      <Meter value={value as number} color="var(--color-civic)" className="flex-1" />
                      <span className="mono w-6 text-right text-[10.5px] text-ink-soft">{value}</span>
                    </div>
                  ))}
                </div>
                <p className="mt-3 flex items-start gap-1.5 rounded-lg bg-paper/80 px-2.5 py-2 text-[10.5px] leading-relaxed text-muted">
                  <Info className="mt-0.5 h-3 w-3 shrink-0" />
                  仅用于排序参考，不代表官方危险等级或维修承诺。
                </p>
              </>
            ) : (
              <p className="mt-2 text-[12px] text-muted">尚未评分。</p>
            )}
          </Card>

          <Card className="p-4">
            <SectionLabel>Timeline · 状态历史</SectionLabel>
            <div className="mt-3">
              <StatusTimeline history={report.history} />
            </div>
          </Card>

          <Card className="p-4">
            <SectionLabel>Meta · 记录信息</SectionLabel>
            <dl className="mt-1 divide-y divide-line/70">
              <KeyValue label="报告编号" value={report.public_id} mono />
              <KeyValue label="提交时间" value={formatDateTime(report.created_at)} />
              <KeyValue label="最近更新" value={formatDateTime(report.updated_at)} />
              <KeyValue label="公开状态" value={restricted ? '仅管理端可见' : '公开地图可见'} />
              <KeyValue label="照片数量" value={`${report.images.length} 张`} />
            </dl>
          </Card>
        </div>
      </div>
    </div>
  );
}



