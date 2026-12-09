'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import {
  ArrowUpRight,
  ChartNoAxesColumn,
  LayoutDashboard,
  LogOut,
  Menu,
  Table2,
  X,
} from 'lucide-react';
import { LogoMark } from '@/components/ui/logo';
import { cn } from '@/lib/utils';

const NAV = [
  { href: '/admin', label: '仪表盘', icon: LayoutDashboard, exact: true },
  { href: '/admin/reports', label: '报告审核', icon: Table2, exact: false },
  { href: '/admin/analytics', label: '数据分析', icon: ChartNoAxesColumn, exact: false },
];

export default function AdminShell({
  children,
  admin,
}: {
  children: React.ReactNode;
  admin: { name: string; email: string };
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  const logout = async () => {
    setLoggingOut(true);
    await fetch('/api/auth/logout', { method: 'POST' });
    router.push('/admin/login');
    router.refresh();
  };

  const nav = (
    <nav className="space-y-1">
      {NAV.map((item) => {
        const active = item.exact ? pathname === item.href : pathname.startsWith(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            className={cn(
              'flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-[13px] font-medium transition-colors',
              active
                ? 'bg-white/10 text-white'
                : 'text-white/55 hover:bg-white/[0.06] hover:text-white/90',
            )}
          >
            <item.icon className="h-4 w-4" strokeWidth={1.8} />
            {item.label}
            {active ? <span className="ml-auto h-1.5 w-1.5 rounded-full bg-civic-glow" /> : null}
          </Link>
        );
      })}
    </nav>
  );

  const footer = (
    <div className="space-y-3">
      <div className="rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2.5">
        <p className="text-[11.5px] font-medium text-white/85">{admin.name}</p>
        <p className="mono mt-0.5 truncate text-[10px] text-white/40">{admin.email}</p>
      </div>
      <Link
        href="/"
        className="flex items-center gap-2 rounded-lg px-3 py-2 text-[12px] text-white/50 transition-colors hover:bg-white/[0.06] hover:text-white/80"
      >
        <ArrowUpRight className="h-3.5 w-3.5" />
        返回站点
      </Link>
      <button
        type="button"
        onClick={logout}
        disabled={loggingOut}
        className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-[12px] text-white/50 transition-colors hover:bg-white/[0.06] hover:text-white/80 disabled:opacity-50"
      >
        <LogOut className="h-3.5 w-3.5" />
        {loggingOut ? '正在退出…' : '退出登录'}
      </button>
    </div>
  );

  return (
    <div className="flex min-h-dvh bg-paper">
      {/* 桌面侧栏 */}
      <aside className="sticky top-0 hidden h-dvh w-[228px] shrink-0 flex-col justify-between border-r border-black/10 bg-ink px-3 py-4 lg:flex">
        <div>
          <Link href="/admin" className="flex items-center gap-2.5 px-2 py-1.5">
            <LogoMark className="h-8 w-8 bg-white/10" />
            <span className="flex flex-col gap-0.5">
              <span className="text-[13.5px] font-semibold tracking-tight text-white">CivicSense</span>
              <span className="font-mono text-[8.5px] uppercase tracking-[0.14em] text-white/35">
                admin console
              </span>
            </span>
          </Link>
          <div className="mt-6">{nav}</div>
        </div>
        {footer}
      </aside>

      {/* 移动端顶栏 */}
      <div className="fixed inset-x-0 top-0 z-40 flex h-14 items-center justify-between border-b border-line bg-surface px-4 lg:hidden">
        <Link href="/admin" className="flex items-center gap-2">
          <LogoMark className="h-7 w-7" />
          <span className="text-[13.5px] font-semibold text-ink">CivicSense</span>
        </Link>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="grid h-9 w-9 place-items-center rounded-lg border border-line text-ink"
          aria-label="打开导航"
        >
          <Menu className="h-4 w-4" />
        </button>
      </div>

      {open ? (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="absolute inset-0 bg-ink/40 backdrop-blur-sm"
            onClick={() => setOpen(false)}
            aria-hidden
          />
          <div className="absolute left-0 top-0 flex h-full w-[250px] flex-col justify-between bg-ink px-3 py-4">
            <div>
              <div className="flex items-center justify-between px-2">
                <div className="flex items-center gap-2">
                  <LogoMark className="h-8 w-8 bg-white/10" />
                  <span className="text-[13.5px] font-semibold text-white">CivicSense</span>
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="grid h-8 w-8 place-items-center rounded-lg text-white/60 hover:bg-white/10"
                  aria-label="关闭导航"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="mt-6">{nav}</div>
            </div>
            {footer}
          </div>
        </div>
      ) : null}

      <div className="min-w-0 flex-1 pt-14 lg:pt-0">{children}</div>
    </div>
  );
}
