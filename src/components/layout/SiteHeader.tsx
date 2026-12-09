'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { ArrowUpRight, ClipboardList, Lock, Menu, Plus, X } from 'lucide-react';
import { Logo } from '@/components/ui/logo';
import { ButtonLink } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { IS_STATIC_DEMO } from '@/lib/runtime';

const NAV = [
  { href: '/map', label: '问题地图' },
  { href: '/report/new', label: '提交报告' },
  ...(IS_STATIC_DEMO ? [] : [{ href: '/my-reports', label: '我的报告' }]),
];

export default function SiteHeader({ transparent = false }: { transparent?: boolean }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  return (
    <header
      className={cn(
        'sticky top-0 z-40 border-b transition-colors duration-300',
        transparent && !scrolled
          ? 'border-transparent bg-paper/60'
          : 'border-line bg-paper/88 backdrop-blur-md',
      )}
    >
      <div className="mx-auto flex h-16 max-w-[1220px] items-center justify-between gap-6 px-5">
        <Logo />

        <nav className="hidden items-center gap-1 md:flex">
          {NAV.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  'rounded-lg px-3 py-2 text-[13.5px] font-medium transition-colors',
                  active ? 'bg-ink text-white' : 'text-ink-soft hover:bg-paper-deep hover:text-ink',
                )}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="hidden items-center gap-2 md:flex">
          {IS_STATIC_DEMO ? (
            <span className="rounded-full border border-line bg-surface px-2.5 py-1 text-[10.5px] text-muted">
              静态演示站
            </span>
          ) : null}
          <Link
            href="/admin"
            className={cn(
              'inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-[13px] font-medium text-muted transition-colors hover:bg-paper-deep hover:text-ink',
              IS_STATIC_DEMO && 'hidden',
            )}
          >
            <Lock className="h-3.5 w-3.5" strokeWidth={1.8} />
            管理后台
          </Link>
          <ButtonLink href="/report/new" size="sm">
            <Plus className="h-4 w-4" strokeWidth={2} />
            提交问题
          </ButtonLink>
        </div>

        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          className="grid h-10 w-10 place-items-center rounded-lg border border-line bg-surface text-ink md:hidden"
          aria-label="打开菜单"
          aria-expanded={open}
        >
          {open ? <X className="h-4.5 w-4.5" /> : <Menu className="h-4.5 w-4.5" />}
        </button>
      </div>

      {open ? (
        <div className="border-t border-line bg-surface px-5 pb-5 pt-3 md:hidden">
          <nav className="flex flex-col">
            {NAV.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="flex items-center justify-between border-b border-line/70 py-3 text-sm font-medium text-ink"
              >
                {item.label}
                <ArrowUpRight className="h-4 w-4 text-muted-soft" />
              </Link>
            ))}
            {IS_STATIC_DEMO ? null : (
              <Link href="/admin" className="flex items-center justify-between py-3 text-sm font-medium text-muted">
                管理后台
                <Lock className="h-4 w-4" />
              </Link>
            )}
          </nav>
          <ButtonLink href="/report/new" className="mt-3 w-full" size="md">
            <ClipboardList className="h-4 w-4" />
            提交一个问题
          </ButtonLink>
        </div>
      ) : null}
    </header>
  );
}

