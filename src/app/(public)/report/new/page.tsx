import type { Metadata } from 'next';
import { MapPin, PencilOff } from 'lucide-react';
import ReportForm from '@/components/report/ReportForm';
import { ButtonLink } from '@/components/ui/button';
import { Alert, Card, SectionLabel } from '@/components/ui/display';
import { isReadOnlyMode } from '@/lib/db/store';
import { IS_STATIC_DEMO } from '@/lib/runtime';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: '提交问题',
  description: '上传现场照片、在地图上确认位置、确认类别并提交一条社区公共设施问题报告。',
};

export default async function NewReportPage() {
  if (IS_STATIC_DEMO || (await isReadOnlyMode())) {
    return (
      <div className="mx-auto max-w-[640px] px-5 py-16">
        <Card className="overflow-hidden">
          <div className="flex items-center gap-3 border-b border-line bg-paper/70 px-6 py-5">
            <span className="grid h-10 w-10 place-items-center rounded-full bg-amber-soft text-amber">
              <PencilOff className="h-5 w-5" strokeWidth={1.9} />
            </span>
            <div>
              <SectionLabel>只读演示</SectionLabel>
              <h1 className="mt-1 text-[19px] font-semibold text-ink">这个站点暂时不能提交</h1>
            </div>
          </div>
          <div className="px-6 py-6">
            <p className="text-[13px] leading-relaxed text-muted">
              当前是静态演示站点（数据为构建时快照），没有服务端可供写入，因此提交入口已关闭。
              你仍然可以查看地图、报告详情和统计页面。
            </p>
            <Alert tone="neutral" className="mt-4">
              <p className="text-[12px] leading-relaxed">
                要启用完整功能（提交、审核、导出），请按项目 README 部署自己的实例：
                本地运行时数据保存在 <span className="mono">.data/</span>，
                线上部署时接入 Supabase（PostgreSQL + PostGIS）。
              </p>
            </Alert>
            <div className="mt-6 flex flex-wrap gap-2.5">
              <ButtonLink href="/map">
                <MapPin className="h-4 w-4" />
                打开问题地图
              </ButtonLink>
              <ButtonLink href="/" variant="secondary">
                返回首页
              </ButtonLink>
            </div>
          </div>
        </Card>
      </div>
    );
  }

  return <ReportForm />;
}

