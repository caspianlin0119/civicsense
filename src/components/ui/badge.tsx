import {
  CircleHelp,
  ScanEye,
  TrafficCone,
  Trash2,
  type LucideIcon,
} from 'lucide-react';
import { CATEGORIES, STATUSES } from '@/lib/constants';
import type { Category, ReportStatus } from '@/lib/types';
import { cn } from '@/lib/utils';

const CATEGORY_ICONS: Record<Category, LucideIcon> = {
  road_damage: TrafficCone,
  overflowing_bins: Trash2,
  other: CircleHelp,
  uncertain: ScanEye,
};

export function CategoryIcon({
  category,
  className,
  strokeWidth = 1.8,
}: {
  category: Category;
  className?: string;
  strokeWidth?: number;
}) {
  const Icon = CATEGORY_ICONS[category];
  return <Icon className={className} strokeWidth={strokeWidth} />;
}

export function CategoryBadge({
  category,
  size = 'md',
  className,
  withIcon = true,
}: {
  category: Category;
  size?: 'sm' | 'md';
  className?: string;
  withIcon?: boolean;
}) {
  const meta = CATEGORIES[category];
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full font-medium',
        size === 'sm' ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs',
        className,
      )}
      style={{ backgroundColor: meta.tint, color: meta.color }}
    >
      {withIcon ? <CategoryIcon category={category} className="h-3.5 w-3.5" /> : null}
      {meta.label}
    </span>
  );
}

export function StatusBadge({
  status,
  size = 'md',
  className,
}: {
  status: ReportStatus;
  size?: 'sm' | 'md';
  className?: string;
}) {
  const meta = STATUSES[status];
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full font-medium',
        size === 'sm' ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs',
        className,
      )}
      style={{ backgroundColor: meta.tint, color: meta.color }}
    >
      <span
        className="inline-block h-1.5 w-1.5 rounded-full"
        style={{ backgroundColor: meta.color }}
        aria-hidden
      />
      {meta.label}
    </span>
  );
}

export function Dot({ color, className }: { color: string; className?: string }) {
  return (
    <span
      className={cn('inline-block h-2 w-2 shrink-0 rounded-full', className)}
      style={{ backgroundColor: color }}
      aria-hidden
    />
  );
}

export function Chip({
  active,
  children,
  onClick,
  color,
  count,
  className,
}: {
  active: boolean;
  children: React.ReactNode;
  onClick?: () => void;
  color?: string;
  count?: number;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors',
        active
          ? 'border-transparent bg-ink text-white'
          : 'border-line-strong bg-surface text-ink-soft hover:border-ink/25 hover:bg-paper',
        className,
      )}
      style={
        active && color
          ? { backgroundColor: color, borderColor: color, color: '#fff' }
          : undefined
      }
    >
      {color && !active ? <Dot color={color} className="h-1.5 w-1.5" /> : null}
      {children}
      {typeof count === 'number' ? (
        <span className={cn('mono text-[10px]', active ? 'text-white/70' : 'text-muted-soft')}>{count}</span>
      ) : null}
    </button>
  );
}
