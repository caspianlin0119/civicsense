'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  ArrowUpRight,
  HardDrive,
  ImageIcon,
  Loader2,
  MapPin,
  Trash2,
} from 'lucide-react';
import { CategoryBadge, StatusBadge } from '@/components/ui/badge';
import { Button, ButtonLink } from '@/components/ui/button';
import { Card, EmptyState, SectionLabel } from '@/components/ui/display';
import { clearMyReports, forgetReport, readMyReports, type MyReportEntry } from '@/lib/client/my-reports';
import type { Category, ReportStatus } from '@/lib/types';
import { formatDateTime, imageUrl } from '@/lib/utils';
import RelativeTime from '@/components/ui/relative-time';

interface LoadedReport {
  entry: MyReportEntry;
  status: ReportStatus | null;
  category: Category;
  description: string;
  thumbnail: string | null;
  cpi: number | null;
  missing: boolean;
}

interface ApiReport {
  id: string;
  public_id: string;
  category: Category;
  status: ReportStatus;
  description: string;
  created_at: string;
  images?: Array<{ storage_path: string }>;
  priority?: { cpi: number } | null;
}

export default function MyReportsList() {
  const [entries, setEntries] = useState<MyReportEntry[]>([]);
  const [reports, setReports] = useState<LoadedReport[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async (list: MyReportEntry[]) => {
    if (list.length === 0) {
      setReports([]);
      setLoading(false);
      return;
    }

    const results = await Promise.all(
      list.map(async (entry): Promise<LoadedReport> => {
        try {
          const response = await fetch(`/api/reports/${encodeURIComponent(entry.public_id)}`, {
            cache: 'no-store',
          });
          if (!response.ok) throw new Error('not found');
          const payload = (await response.json()) as { report?: ApiReport; scope?: string };
          const report = payload.report;
          if (!report) throw new Error('empty');
          return {
            entry,
            status: report.status,
            category: report.category,
            description: report.description,
            thumbnail: report.images?.[0]?.storage_path ?? null,
            cpi: report.priority?.cpi ?? null,
            missing: false,
          };
        } catch {
          return {
            entry,
            status: null,
            category: entry.category,
            description: '',
            thumbnail: null,
            cpi: null,
            missing: true,
          };
        }
      }),
    );

    setReports(results);
    setLoading(false);
  }, []);

  useEffect(() => {
    const list = readMyReports();
    setEntries(list);
    void load(list);
  }, [load]);

  const handleForget = (publicId: string) => {
    forgetReport(publicId);
    const next = readMyReports();
    setEntries(next);
    setReports((prev) => prev.filter((item) => item.entry.public_id !== publicId));
  };

  const handleClear = () => {
    clearMyReports();
    setEntries([]);
    setReports([]);
  };

  return (
    <div className="mx-auto max-w-[900px] px-5 py-10">
      <nav className="flex items-center gap-1.5 text-[11.5px] text-muted">
        <Link href="/" className="hover:text-ink">
          首页
        </Link>
        <span className="text-muted-soft">/</span>
        <span className="text-ink">我的报告</span>
      </nav>

      <header className="mt-4 flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <p className="eyebrow">My reports · 本机记录</p>
          <h1 className="mt-2 text-[26px] font-semibold tracking-[-0.025em] text-ink">我的报告</h1>
          <p className="mt-1.5 max-w-lg text-[12.5px] leading-relaxed text-muted">
            不注册账号也能追踪自己提交过的问题。记录只保存在这台设备的浏览器里，不会上传，
            换浏览器或清除网站数据后会丢失。
          </p>
        </div>
        {entries.length > 0 ? (
          <Button variant="ghost" size="sm" onClick={handleClear}>
            <Trash2 className="h-3.5 w-3.5" />
            清空本机记录
          </Button>
        ) : null}
      </header>

      <div className="mt-6 space-y-2.5">
        {loading ? (
          <Card className="flex items-center gap-2 px-4 py-6 text-[12.5px] text-muted">
            <Loader2 className="h-4 w-4 animate-spin" />
            正在读取报告状态…
          </Card>
        ) : null}

        {!loading && reports.length === 0 ? (
          <EmptyState
            icon={<MapPin className="h-5 w-5" />}
            title="还没有提交过报告"
            description="提交一条问题后，编号会自动记录在这里，方便随时查看处理进度。"
            action={
              <ButtonLink href="/report/new" size="sm">
                提交一条报告
                <ArrowRight className="h-3.5 w-3.5" />
              </ButtonLink>
            }
          />
        ) : null}

        {reports.map((item) => (
          <Card key={item.entry.public_id} className="overflow-hidden">
            <div className="flex items-stretch">
              <div className="h-auto w-24 shrink-0 bg-paper-deep">
                {item.thumbnail ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={imageUrl(item.thumbnail)}
                    alt=""
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="grid h-full place-items-center text-muted-soft">
                    <ImageIcon className="h-5 w-5" strokeWidth={1.4} />
                  </div>
                )}
              </div>

              <div className="min-w-0 flex-1 px-4 py-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="mono text-[11px] text-ink">{item.entry.public_id}</span>
                  <CategoryBadge category={item.category} size="sm" />
                  {item.status ? <StatusBadge status={item.status} size="sm" /> : null}
                  {item.missing ? (
                    <span className="rounded-full bg-paper-deep px-2 py-0.5 text-[10.5px] text-muted">
                      记录不可访问
                    </span>
                  ) : null}
                  {typeof item.cpi === 'number' ? (
                    <span className="mono ml-auto rounded-md bg-paper-deep px-1.5 py-0.5 text-[10px] text-ink-soft">
                      CPI {item.cpi.toFixed(2)}
                    </span>
                  ) : null}
                </div>

                <p className="mt-1.5 line-clamp-2 text-[12.5px] leading-relaxed text-ink-soft">
                  {item.missing
                    ? '这条记录已被删除，或当前无法访问。'
                    : item.description || '（未填写补充描述）'}
                </p>

                <div className="mt-2 flex flex-wrap items-center gap-3 text-[11px] text-muted-soft">
                  <span>提交于 {formatDateTime(item.entry.created_at)}</span>
                  <span>·</span>
                  <span><RelativeTime value={item.entry.created_at} /></span>
                  <div className="ml-auto flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleForget(item.entry.public_id)}
                      className="text-[11px] text-muted hover:text-rose"
                    >
                      从本机移除
                    </button>
                    {!item.missing ? (
                      <Link
                        href={`/reports/${item.entry.public_id}`}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-civic hover:underline"
                      >
                        查看详情
                        <ArrowUpRight className="h-3 w-3" />
                      </Link>
                    ) : null}
                  </div>
                </div>
              </div>
            </div>
          </Card>
        ))}
      </div>

      {reports.length > 0 ? (
        <Card className="mt-6 p-4">
          <div className="flex items-start gap-2.5">
            <HardDrive className="mt-0.5 h-4 w-4 shrink-0 text-muted-soft" strokeWidth={1.6} />
            <div>
              <SectionLabel>说明</SectionLabel>
              <p className="mt-1.5 text-[11.5px] leading-relaxed text-muted">
                这份记录只保存在当前浏览器里，不会上传，也不会同步到其它设备。
              </p>
            </div>
          </div>
        </Card>
      ) : null}
    </div>
  );
}


