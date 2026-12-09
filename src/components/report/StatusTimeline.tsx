import { STATUSES } from '@/lib/constants';
import type { ReportStatusHistory } from '@/lib/types';
import { formatDateTime } from '@/lib/utils';

export function StatusTimeline({
  history,
  compact = false,
}: {
  history: ReportStatusHistory[];
  compact?: boolean;
}) {
  if (history.length === 0) {
    return <p className="text-[12px] text-muted">暂无状态记录。</p>;
  }

  return (
    <ol className="relative space-y-0">
      {history.map((event, index) => {
        const meta = STATUSES[event.new_status];
        const last = index === history.length - 1;
        return (
          <li key={event.id} className="relative flex gap-3 pb-4 last:pb-0">
            <div className="relative flex w-3 shrink-0 flex-col items-center">
              <span
                className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full ring-4 ring-white"
                style={{ backgroundColor: meta.color }}
              />
              {!last ? <span className="mt-0.5 w-px flex-1 bg-line" /> : null}
            </div>
            <div className="min-w-0 flex-1 pb-0.5">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="text-[12.5px] font-medium text-ink">{meta.label}</span>
                {event.old_status && event.old_status !== event.new_status ? (
                  <span className="mono text-[10px] text-muted-soft">
                    ← {STATUSES[event.old_status].label}
                  </span>
                ) : null}
                <span className="mono ml-auto text-[10px] text-muted-soft">
                  {formatDateTime(event.created_at)}
                </span>
              </div>
              {event.note ? (
                <p className="mt-0.5 text-[11.5px] leading-relaxed text-muted">{event.note}</p>
              ) : null}
              {!compact ? (
                <p className="mt-0.5 mono text-[9.5px] uppercase tracking-[0.08em] text-muted-soft">
                  by {event.changed_by ?? 'resident'}
                </p>
              ) : null}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
