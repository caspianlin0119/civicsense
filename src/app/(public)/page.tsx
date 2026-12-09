import Link from 'next/link';
import { ArrowRight, Camera, CheckCircle2, MapPin, ScanEye, ShieldCheck } from 'lucide-react';
import ReportMap from '@/components/map/ReportMap';
import { ReportCard } from '@/components/report/ReportCard';
import { ButtonLink } from '@/components/ui/button';
import { SectionLabel, StatBlock } from '@/components/ui/display';
import SiteFooter from '@/components/layout/SiteFooter';
import { CATEGORIES, CATEGORY_ORDER, PILOT_AREA } from '@/lib/constants';
import { getPublicStats, getRecentPublicReports, listMapPoints } from '@/lib/db/backend';
import { formatHours, pct } from '@/lib/utils';

export const dynamic = 'force-dynamic';

const STEPS = [
  {
    step: '01',
    icon: Camera,
    title: '拍下现场',
    body: '最多 3 张照片，拍清问题本身就行，不用拍人脸和门牌。',
  },
  {
    step: '02',
    icon: MapPin,
    title: '标出位置',
    body: '用手机定位，或者直接在地图上点一下，位置不准可以拖动微调。',
  },
  {
    step: '03',
    icon: ScanEye,
    title: '选个类别',
    body: '路面破损还是垃圾桶满溢，系统会给建议，你也可以自己改。',
  },
  {
    step: '04',
    icon: CheckCircle2,
    title: '等待处理',
    body: '管理员核实后，问题会出现在公开地图上，处理进度随时能查。',
  },
];

export default async function HomePage() {
  const [stats, recent, mapData] = await Promise.all([
    getPublicStats(),
    getRecentPublicReports(6),
    listMapPoints({ limit: 200 }),
  ]);

  const categoryMax = Math.max(1, ...stats.byCategory.map((item) => item.count));

  return (
    <>
      {/* ---------------- HERO ---------------- */}
      <section className="relative overflow-hidden border-b border-line">
        <div className="pointer-events-none absolute inset-0 grid-dots opacity-[0.55]" aria-hidden />
        <div
          className="pointer-events-none absolute -left-40 top-[-10rem] h-[26rem] w-[26rem] rounded-full blur-3xl"
          style={{ background: 'radial-gradient(circle, rgba(14,111,88,0.16), transparent 68%)' }}
          aria-hidden
        />
        <div className="relative mx-auto max-w-[1220px] px-5 pb-14 pt-12 lg:pb-20 lg:pt-16">
          <div className="grid items-center gap-12 lg:grid-cols-[1.02fr_0.98fr] lg:gap-14">
            <div className="animate-rise">
              <div className="inline-flex items-center gap-2 rounded-full border border-line bg-surface/80 px-3 py-1.5 backdrop-blur">
                <span className="relative flex h-1.5 w-1.5">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-civic opacity-70" />
                  <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-civic" />
                </span>
                <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink-soft">
                  {PILOT_AREA.city} {PILOT_AREA.name}
                </span>
              </div>

              <h1 className="mt-6 text-[40px] font-semibold leading-[1.05] tracking-[-0.035em] text-ink sm:text-[52px] lg:text-[54px]">
                发现问题，
                <br />
                <span className="text-civic">在地图上标出来。</span>
              </h1>

              <p className="mt-6 max-w-[32rem] text-[15px] leading-[1.75] text-muted">
                路面有坑、垃圾桶满溢、护栏缺失——拍张照片、标个位置，就提交给了社区管理员。
                审核通过后问题会出现在公开地图上，处理进度随时能查。
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3">
                <ButtonLink href="/report/new" size="lg">
                  提交一个问题
                  <ArrowRight className="h-4 w-4" strokeWidth={2.2} />
                </ButtonLink>
                <ButtonLink href="/map" variant="secondary" size="lg">
                  <MapPin className="h-4 w-4" strokeWidth={1.9} />
                  看看附近的点位
                </ButtonLink>
              </div>

              <dl className="mt-10 grid max-w-[30rem] grid-cols-3 gap-4 border-t border-line pt-6">
                <StatBlock value={stats.total} label="已在图上公开" />
                <StatBlock value={stats.resolved} label="已完成处理" />
                <StatBlock
                  value={stats.averageHours ? formatHours(stats.averageHours) : '—'}
                  label="平均处理时长"
                />
              </dl>
            </div>

            <div className="relative animate-rise lg:pl-4" style={{ animationDelay: '80ms' }}>
              <div className="card-surface p-1.5 shadow-panel">
                <div className="relative h-[330px] overflow-hidden rounded-[10px] sm:h-[400px]">
                  <ReportMap
                    points={mapData.points}
                    fitToPoints
                    wheelZoom={false}
                    showControls={false}
                    ariaLabel="本片区公开问题点位"
                  />
                  <div className="pointer-events-none absolute left-3 top-3 flex items-center gap-2 rounded-full border border-line/70 bg-white/92 px-2.5 py-1 backdrop-blur">
                    <span className="h-1.5 w-1.5 rounded-full bg-civic" />
                    <span className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-ink-soft">
                      {mapData.total} 个公开点位
                    </span>
                  </div>
                  <div className="pointer-events-none absolute bottom-3 right-3 flex flex-col gap-1.5 rounded-lg border border-line/70 bg-white/92 px-2.5 py-2 backdrop-blur">
                    {CATEGORY_ORDER.slice(0, 3).map((category) => (
                      <span key={category} className="flex items-center gap-1.5 text-[10px] text-ink-soft">
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: CATEGORIES[category].color }}
                        />
                        {CATEGORIES[category].label}
                      </span>
                    ))}
                  </div>
                </div>
                <div className="flex items-center justify-between px-2 py-2">
                  <span className="text-[10.5px] text-muted-soft">
                    点位为模糊处理后的近似位置，不会显示到具体门牌
                  </span>
                  <Link href="/map" className="text-[11px] font-medium text-civic">
                    看地图 →
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ---------------- 流程 ---------------- */}
      <section id="how" className="mx-auto max-w-[1220px] scroll-mt-24 px-5 py-14 lg:py-16">
        <SectionLabel>怎么用</SectionLabel>
        <h2 className="mt-3 text-[26px] font-semibold tracking-[-0.02em] text-ink lg:text-[30px]">
          四步提交，一两分钟
        </h2>

        <div className="mt-8 grid gap-3 md:grid-cols-2 lg:grid-cols-4">
          {STEPS.map((item) => (
            <div
              key={item.step}
              className="group relative flex h-full flex-col rounded-xl border border-line bg-surface p-5 transition-colors hover:border-line-strong"
            >
              <div className="flex items-center justify-between">
                <span className="mono text-[10.5px] tracking-[0.16em] text-muted-soft">{item.step}</span>
                <item.icon className="h-4 w-4 text-civic" strokeWidth={1.8} />
              </div>
              <h3 className="mt-5 text-[15px] font-semibold text-ink">{item.title}</h3>
              <p className="mt-2 text-[12.5px] leading-relaxed text-muted">{item.body}</p>
            </div>
          ))}
        </div>

        <p className="mt-4 flex items-center gap-1.5 text-[11.5px] text-muted-soft">
          <ShieldCheck className="h-3.5 w-3.5" />
          不需要注册，提交后会得到一个报告编号，可以在「我的报告」里查看进度。
        </p>
      </section>

      {/* ---------------- 片区数据 ---------------- */}
      <section className="relative overflow-hidden bg-ink text-paper">
        <div className="pointer-events-none absolute inset-0 grid-lines opacity-50" aria-hidden />
        <div className="relative mx-auto max-w-[1220px] px-5 py-14">
          <div className="grid gap-10 lg:grid-cols-[1fr_1.1fr] lg:items-center">
            <div>
              <SectionLabel tone="light">{PILOT_AREA.city} · {PILOT_AREA.name}</SectionLabel>
              <h2 className="mt-3 text-[26px] font-semibold tracking-[-0.02em] lg:text-[30px]">
                本片区的问题，都在这里
              </h2>
              <p className="mt-3 max-w-md text-[13px] leading-relaxed text-white/55">
                数字来自地图上同一份数据，按类别和状态统计，已处理的问题会保留记录。
              </p>
            </div>

            <div className="grid grid-cols-2 gap-x-6 gap-y-7 sm:grid-cols-4">
              {[
                { value: stats.total, label: '公开点位' },
                { value: stats.pending, label: '等待核实' },
                { value: stats.inProgress, label: '处理中' },
                { value: stats.coverageDays, label: '已记录天数' },
              ].map((item) => (
                <div key={item.label}>
                  <div className="num text-[30px] font-semibold leading-none text-white">{item.value}</div>
                  <div className="mt-2 text-[12px] text-white/70">{item.label}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-10 rounded-xl border border-white/10 bg-white/[0.04] p-5">
            <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-white/40">按类别</p>
            <div className="mt-4 space-y-3">
              {stats.byCategory.map((item) => (
                <div key={item.category} className="flex items-center gap-3">
                  <span className="w-20 shrink-0 text-[11.5px] text-white/70">
                    {CATEGORIES[item.category].label}
                  </span>
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
                    <div
                      className="h-full rounded-full transition-[width] duration-700"
                      style={{
                        width: `${Math.max(4, (item.count / categoryMax) * 100)}%`,
                        backgroundColor: CATEGORIES[item.category].color,
                      }}
                    />
                  </div>
                  <span className="mono w-16 shrink-0 text-right text-[11px] text-white/50">
                    {item.count} 个 · {pct(item.count, stats.total)}%
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ---------------- 最近公开报告 ---------------- */}
      <section id="recent" className="mx-auto max-w-[1220px] scroll-mt-24 px-5 py-14 lg:py-16">
        <div className="flex items-end justify-between gap-4">
          <div>
            <SectionLabel>最近</SectionLabel>
            <h2 className="mt-2 text-[22px] font-semibold tracking-[-0.02em] text-ink">新提交的问题</h2>
          </div>
          <Link href="/map" className="group inline-flex items-center gap-1.5 text-[13px] font-medium text-civic">
            在地图上查看
            <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
          </Link>
        </div>

        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {recent.length === 0 ? (
            <div className="col-span-full rounded-2xl border border-dashed border-line-strong px-6 py-12 text-center">
              <p className="text-[14px] font-medium text-ink">地图上还没有公开的问题</p>
              <p className="mt-1.5 text-[12.5px] text-muted">
                刚上线或刚清空时会出现这种情况。你可以第一个提交。
              </p>
            </div>
          ) : (
            recent.map((report) => (
              <ReportCard
                key={report.id}
                report={{
                  id: report.id,
                  public_id: report.public_id,
                  category: report.confirmed_category ?? report.category,
                  status: report.status,
                  description: report.description,
                  created_at: report.created_at,
                  thumbnail: report.images[0]?.storage_path ?? null,
                  cpi: report.priority?.cpi ?? null,
                }}
              />
            ))
          )}
        </div>

        <div className="mt-8 flex flex-col items-center gap-3 rounded-2xl border border-line bg-surface px-6 py-8 text-center">
          <p className="text-[15px] font-semibold text-ink">你家附近也有类似的问题？</p>
          <p className="max-w-md text-[12.5px] leading-relaxed text-muted">
            拍张照片就能提交，不需要注册。也可以先在地图上看看别人报过没有。
          </p>
          <ButtonLink href="/report/new" className="mt-1">
            <Camera className="h-4 w-4" strokeWidth={1.9} />
            提交一个问题
          </ButtonLink>
        </div>
      </section>

      <SiteFooter />
    </>
  );
}
