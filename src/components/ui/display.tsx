import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export function Card({
  children,
  className,
  as: Tag = 'div',
}: {
  children: ReactNode;
  className?: string;
  as?: 'div' | 'section' | 'article' | 'li';
}) {
  return <Tag className={cn('card-surface', className)}>{children}</Tag>;
}

export function SectionLabel({
  children,
  className,
  tone = 'muted',
}: {
  children: ReactNode;
  className?: string;
  tone?: 'muted' | 'light' | 'civic';
}) {
  return (
    <p
      className={cn(
        'eyebrow',
        tone === 'light' && 'text-white/55',
        tone === 'civic' && 'text-civic',
        className,
      )}
    >
      {children}
    </p>
  );
}

export function StatBlock({
  value,
  label,
  hint,
  size = 'md',
  align = 'left',
  className,
}: {
  value: ReactNode;
  label: string;
  hint?: string;
  size?: 'sm' | 'md' | 'lg';
  align?: 'left' | 'center';
  className?: string;
}) {
  return (
    <div className={cn(align === 'center' && 'text-center', className)}>
      <div
        className={cn(
          'num font-semibold text-ink',
          size === 'lg' && 'text-[34px] leading-none',
          size === 'md' && 'text-2xl leading-none',
          size === 'sm' && 'text-lg leading-none',
        )}
      >
        {value}
      </div>
      <div className={cn('mt-2 text-[12px] text-muted', align === 'center' && 'mx-auto')}>{label}</div>
      {hint ? <div className="mt-0.5 text-[11px] text-muted-soft">{hint}</div> : null}
    </div>
  );
}

export function Divider({ className }: { className?: string }) {
  return <div className={cn('h-px w-full bg-line', className)} />;
}

export function Alert({
  tone = 'info',
  title,
  children,
  className,
  action,
}: {
  tone?: 'info' | 'success' | 'warning' | 'error' | 'neutral';
  title?: string;
  children?: ReactNode;
  className?: string;
  action?: ReactNode;
}) {
  const styles: Record<string, string> = {
    info: 'bg-blue-soft/70 border-blue/20 text-[#17327a]',
    success: 'bg-civic-soft border-civic/20 text-civic-deep',
    warning: 'bg-amber-soft border-amber/25 text-[#8a4f11]',
    error: 'bg-rose-soft border-rose/25 text-[#7d0e2d]',
    neutral: 'bg-paper-deep border-line text-ink-soft',
  };
  return (
    <div className={cn('rounded-xl border px-4 py-3 text-[13px] leading-relaxed', styles[tone], className)}>
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          {title ? <p className="mb-0.5 font-semibold">{title}</p> : null}
          {children}
        </div>
        {action ? <div className="shrink-0">{action}</div> : null}
      </div>
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center rounded-xl border border-dashed border-line-strong px-6 py-14 text-center',
        className,
      )}
    >
      {icon ? <div className="mb-3 text-muted-soft">{icon}</div> : null}
      <p className="text-sm font-medium text-ink">{title}</p>
      {description ? <p className="mt-1 max-w-sm text-[13px] text-muted">{description}</p> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export function Spinner({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        'inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent align-[-2px] opacity-70',
        className,
      )}
      aria-hidden
    />
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('animate-pulse rounded-md bg-paper-deep', className)} />;
}

export function Meter({
  value,
  max = 5,
  color,
  className,
  segments = 5,
}: {
  value: number;
  max?: number;
  color?: string;
  className?: string;
  segments?: number;
}) {
  const filled = Math.round((value / max) * segments);
  return (
    <div className={cn('flex items-center gap-[3px]', className)} aria-hidden>
      {Array.from({ length: segments }).map((_, index) => (
        <span
          key={index}
          className="h-1.5 flex-1 rounded-full"
          style={{
            backgroundColor: index < filled ? color ?? 'var(--color-civic)' : 'rgba(16,26,31,0.09)',
          }}
        />
      ))}
    </div>
  );
}

export function KeyValue({
  label,
  value,
  mono,
  className,
}: {
  label: string;
  value: ReactNode;
  mono?: boolean;
  className?: string;
}) {
  return (
    <div className={cn('flex items-baseline justify-between gap-4 py-2', className)}>
      <dt className="text-[12px] text-muted">{label}</dt>
      <dd className={cn('text-right text-[13px] font-medium text-ink', mono && 'mono text-[12px]')}>
        {value}
      </dd>
    </div>
  );
}
