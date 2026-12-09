import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowLeft, Lock, MapPinned } from 'lucide-react';
import LoginForm from '@/components/admin/LoginForm';
import { LogoMark } from '@/components/ui/logo';
import { adminCredentials, getSession } from '@/lib/auth';
import { PILOT_AREA } from '@/lib/constants';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: '管理员登录',
};

export default async function AdminLoginPage() {
  const session = await getSession();
  if (session) redirect('/admin');

  const admin = adminCredentials();

  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.05fr_1fr]">
      {/* 左侧品牌区 */}
      <div className="relative hidden overflow-hidden bg-ink p-12 text-paper lg:flex lg:flex-col">
        <div className="pointer-events-none absolute inset-0 grid-lines opacity-60" aria-hidden />
        <div
          className="pointer-events-none absolute -left-20 bottom-0 h-[26rem] w-[26rem] rounded-full blur-3xl"
          style={{ background: 'radial-gradient(circle, rgba(14,111,88,0.5), transparent 68%)' }}
          aria-hidden
        />

        <Link href="/" className="relative flex items-center gap-2.5">
          <LogoMark className="bg-white/10" />
          <span className="text-[15px] font-semibold tracking-tight">CivicSense</span>
        </Link>

        <div className="relative my-auto max-w-md">
          <p className="eyebrow text-white/45">管理后台</p>
          <h1 className="mt-4 text-[32px] font-semibold leading-tight tracking-[-0.03em]">
            核实问题，
            <br />
            更新处理进度。
          </h1>
          <p className="mt-4 text-[13px] leading-relaxed text-white/55">
            在这里查看居民提交的问题、确认类别、合并重复报告，并更新处理状态。
            状态一变，居民端就能看到最新进度。
          </p>
        </div>

        <p className="relative font-mono text-[10px] uppercase tracking-[0.12em] text-white/30">
          {PILOT_AREA.city} {PILOT_AREA.name}
        </p>
      </div>

      {/* 右侧表单 */}
      <div className="flex flex-col justify-center bg-paper px-6 py-12 sm:px-12">
        <div className="mx-auto w-full max-w-[380px]">
          <div className="flex items-center gap-2 lg:hidden">
            <LogoMark />
            <span className="text-[15px] font-semibold tracking-tight text-ink">CivicSense</span>
          </div>

          <div className="mt-8 flex items-center gap-2 lg:mt-0">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-ink text-white">
              <Lock className="h-4 w-4" strokeWidth={1.9} />
            </span>
            <div>
              <p className="eyebrow">Sign in</p>
              <h2 className="text-[17px] font-semibold text-ink">管理员登录</h2>
            </div>
          </div>

          <p className="mt-4 text-[12px] leading-relaxed text-muted">
            居民端无需登录。管理员登录后才能核实报告、更新状态与查看统计。
          </p>

          <div className="mt-6">
            <LoginForm demoEmail={admin.email} demoPassword={admin.password} />
          </div>

          <div className="mt-8 flex items-center justify-between border-t border-line pt-4">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-[11.5px] text-muted hover:text-ink"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              返回站点
            </Link>
            <Link
              href="/map"
              className="inline-flex items-center gap-1.5 text-[11.5px] text-muted hover:text-ink"
            >
              <MapPinned className="h-3.5 w-3.5" />
              公开地图
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

