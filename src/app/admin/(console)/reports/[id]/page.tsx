import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import ReviewConsole from '@/components/admin/ReviewConsole';
import { getAdminReport, getSuggestionForReport } from '@/lib/db/backend';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: '审核报告',
};

export default async function AdminReportDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const report = await getAdminReport(decodeURIComponent(id));
  if (!report) notFound();

  const suggestion = await getSuggestionForReport(report.id);

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <nav className="flex items-center gap-1.5 text-[11px] text-muted">
            <Link href="/admin" className="hover:text-ink">
              仪表盘
            </Link>
            <span className="text-muted-soft">/</span>
            <Link href="/admin/reports" className="hover:text-ink">
              报告审核
            </Link>
            <span className="text-muted-soft">/</span>
            <span className="mono text-ink">{report.public_id}</span>
          </nav>
          <h1 className="mt-2 text-[22px] font-semibold tracking-[-0.02em] text-ink">审核报告</h1>
        </div>
        <Link
          href="/admin/reports"
          className="inline-flex items-center gap-1.5 rounded-lg border border-line-strong px-3 py-1.5 text-[11.5px] text-ink-soft hover:bg-paper"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          返回列表
        </Link>
      </header>

      <ReviewConsole report={report} suggestion={suggestion} />
    </div>
  );
}

