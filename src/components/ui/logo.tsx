import Link from 'next/link';
import { cn } from '@/lib/utils';

export function LogoMark({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        'relative grid h-9 w-9 shrink-0 place-items-center overflow-hidden rounded-[11px] bg-ink text-paper',
        className,
      )}
    >
      <span
        className="absolute inset-0 opacity-[0.18]"
        style={{
          backgroundImage:
            'linear-gradient(to right, #fff 1px, transparent 1px), linear-gradient(to bottom, #fff 1px, transparent 1px)',
          backgroundSize: '9px 9px',
        }}
        aria-hidden
      />
      <svg viewBox="0 0 24 24" className="relative h-[19px] w-[19px]" fill="none" aria-hidden>
        <path
          d="M12 21s6.4-6.1 6.4-10.6A6.4 6.4 0 0 0 5.6 10.4C5.6 14.9 12 21 12 21Z"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <circle cx="12" cy="10.3" r="2.1" fill="currentColor" />
      </svg>
    </span>
  );
}

export function Logo({ href = '/', className }: { href?: string; className?: string }) {
  return (
    <Link href={href} className={cn('group flex items-center gap-2.5', className)}>
      <LogoMark />
      <span className="flex flex-col gap-1">
        <span className="text-[15px] font-semibold leading-none tracking-tight text-ink">CivicSense</span>
        <span className="font-mono text-[9.5px] uppercase leading-none tracking-[0.14em] text-muted-soft">
          社区设施 · 问题地图
        </span>
      </span>
    </Link>
  );
}
