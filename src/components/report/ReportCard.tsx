import Link from 'next/link';
import { ArrowUpRight, ImageIcon, MapPin } from 'lucide-react';
import { CategoryBadge, StatusBadge } from '@/components/ui/badge';
import { cn, imageUrl, truncate } from '@/lib/utils';
import RelativeTime from '@/components/ui/relative-time';
import type { Category, ReportStatus } from '@/lib/types';

export interface ReportCardData {
  id: string;
  public_id: string;
  category: Category;
  status: ReportStatus;
  description: string;
  created_at: string;
  thumbnail: string | null;
  cpi: number | null;
}

export function ReportCard({
  report,
  className,
  compact = false,
}: {
  report: ReportCardData;
  className?: string;
  compact?: boolean;
}) {
  return (
    <Link
      href={`/reports/${report.public_id}`}
      className={cn(
        'group card-surface flex flex-col overflow-hidden transition-[transform,box-shadow,border-color] duration-200 hover:-translate-y-0.5 hover:border-line-strong hover:shadow-lift',
        className,
      )}
    >
      <div className={cn('relative overflow-hidden bg-paper-deep', compact ? 'h-28' : 'h-44')}>
        {report.thumbnail ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={imageUrl(report.thumbnail)}
            alt={`${report.public_id} 现场照片`}
            loading="lazy"
            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-muted-soft">
            <ImageIcon className="h-6 w-6" strokeWidth={1.4} />
          </div>
        )}
        <div className="absolute left-2.5 top-2.5">
          <CategoryBadge category={report.category} size="sm" className="shadow-sm backdrop-blur" />
        </div>
        <div className="absolute right-2.5 top-2.5">
          <StatusBadge status={report.status} size="sm" className="shadow-sm backdrop-blur" />
        </div>
      </div>

      <div className={cn('flex flex-1 flex-col', compact ? 'p-3' : 'p-4')}>
        <div className="flex items-center justify-between gap-2">
          <span className="mono text-[11px] tracking-[0.04em] text-muted-soft">{report.public_id}</span>
          {typeof report.cpi === 'number' ? (
            <span className="mono rounded-md bg-paper-deep px-1.5 py-0.5 text-[10px] text-ink-soft">
              CPI {report.cpi.toFixed(2)}
            </span>
          ) : null}
        </div>
        <p
          className={cn(
            'mt-1.5 text-[13px] leading-relaxed text-ink-soft',
            compact ? 'line-clamp-2' : 'line-clamp-3',
          )}
        >
          {truncate(report.description, compact ? 42 : 74)}
        </p>
        <div className="mt-auto flex items-center justify-between pt-3">
          <span className="flex items-center gap-1 text-[11px] text-muted-soft">
            <MapPin className="h-3 w-3" strokeWidth={1.8} />
            <RelativeTime value={report.created_at} />
          </span>
          <ArrowUpRight className="h-3.5 w-3.5 text-muted-soft transition-colors group-hover:text-civic" />
        </div>
      </div>
    </Link>
  );
}

export function ReportRow({
  report,
  active = false,
  onClick,
}: {
  report: ReportCardData;
  active?: boolean;
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'flex w-full items-start gap-3 rounded-xl border p-2.5 text-left transition-colors',
        active
          ? 'border-civic/40 bg-civic-soft/60'
          : 'border-transparent bg-surface hover:border-line hover:bg-paper/70',
      )}
    >
      <div className="h-14 w-14 shrink-0 overflow-hidden rounded-lg bg-paper-deep">
        {report.thumbnail ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={imageUrl(report.thumbnail)}
            alt=""
            loading="lazy"
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="grid h-full w-full place-items-center text-muted-soft">
            <ImageIcon className="h-4 w-4" strokeWidth={1.5} />
          </div>
        )}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <span className="mono text-[10.5px] text-muted-soft">{report.public_id}</span>
          <StatusBadge status={report.status} size="sm" className="scale-[0.92]" />
        </div>
        <p className="mt-1 line-clamp-2 text-[12.5px] leading-snug text-ink-soft">{report.description}</p>
        <div className="mt-1.5 flex items-center gap-2">
          <CategoryBadge category={report.category} size="sm" withIcon={false} className="scale-[0.92]" />
          <span className="text-[10.5px] text-muted-soft"><RelativeTime value={report.created_at} /></span>
          {typeof report.cpi === 'number' ? (
            <span className="ml-auto mono text-[10px] text-muted">CPI {report.cpi.toFixed(2)}</span>
          ) : null}
        </div>
      </div>
    </button>
  );
}

