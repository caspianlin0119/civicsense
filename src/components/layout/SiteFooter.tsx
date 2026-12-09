import Link from 'next/link';
import { LogoMark } from '@/components/ui/logo';
import { PILOT_AREA } from '@/lib/constants';

const LINKS = [
  {
    title: '常用',
    items: [
      { href: '/map', label: '问题地图' },
      { href: '/report/new', label: '提交问题' },
      { href: '/my-reports', label: '我的报告' },
    ],
  },
  {
    title: '管理员',
    items: [
      { href: '/admin', label: '管理后台' },
      { href: '/admin/reports', label: '报告审核' },
      { href: '/admin/analytics', label: '数据分析' },
    ],
  },
];

export default function SiteFooter() {
  return (
    <footer className="relative overflow-hidden bg-ink text-paper">
      <div className="pointer-events-none absolute inset-0 grid-lines opacity-60" aria-hidden />
      <div
        className="pointer-events-none absolute -right-24 -top-32 h-72 w-72 rounded-full blur-3xl"
        style={{ background: 'radial-gradient(circle, rgba(14,111,88,0.55), transparent 65%)' }}
        aria-hidden
      />

      <div className="relative mx-auto max-w-[1220px] px-5 py-12">
        <div className="grid gap-10 sm:grid-cols-[1.6fr_repeat(2,1fr)]">
          <div>
            <div className="flex items-center gap-2.5">
              <LogoMark className="bg-white/10" />
              <span className="text-[15px] font-semibold tracking-tight">CivicSense</span>
            </div>
            <p className="mt-4 max-w-xs text-[13px] leading-relaxed text-white/60">
              {PILOT_AREA.city}
              {PILOT_AREA.name}的社区问题地图。发现公共设施问题，拍照、标点、提交，
              处理进度随时可查。
            </p>
          </div>

          {LINKS.map((group) => (
            <div key={group.title}>
              <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-white/40">{group.title}</p>
              <ul className="mt-4 space-y-2.5">
                {group.items.map((item) => (
                  <li key={item.href + item.label}>
                    <Link
                      href={item.href}
                      className="text-[13px] text-white/70 transition-colors hover:text-white"
                    >
                      {item.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="mt-10 rounded-xl border border-white/10 bg-white/[0.04] px-4 py-3 text-[11.5px] leading-relaxed text-white/55">
          本系统由社区志愿团队维护，不代表任何政府部门接单或承诺维修；问题状态反映的是本站记录的进度，
          最终处置以相关部门为准。地图点位经过模糊处理，不会精确到门牌。
        </div>

        <div className="mt-6 flex flex-col gap-2 border-t border-white/10 pt-5 font-mono text-[10.5px] uppercase tracking-[0.1em] text-white/35 sm:flex-row sm:items-center sm:justify-between">
          <span>© 2026 CivicSense</span>
          <span>{PILOT_AREA.city} {PILOT_AREA.name}</span>
        </div>
      </div>
    </footer>
  );
}
