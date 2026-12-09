import { redirect } from 'next/navigation';
import { Eye } from 'lucide-react';
import AdminShell from '@/components/admin/AdminShell';
import { getSession } from '@/lib/auth';
import { isReadOnlyMode } from '@/lib/db/store';

export const dynamic = 'force-dynamic';

/**
 * 管理后台外层布局：每个请求都在服务端校验会话。
 * 注意：隐藏前端按钮不等于安全，所有管理接口另外调用 requireAdmin()。
 */
export default async function ConsoleLayout({ children }: { children: React.ReactNode }) {
  const [session, readOnly] = await Promise.all([getSession(), isReadOnlyMode()]);
  if (!session) redirect('/admin/login');

  return (
    <AdminShell admin={{ name: session.name, email: session.email }}>
      {readOnly ? (
        <div className="mb-5 flex items-start gap-2 rounded-xl border border-amber/30 bg-amber-soft/70 px-4 py-3">
          <Eye className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber" />
          <p className="text-[11.5px] leading-relaxed text-[#8a4f11]">
            只读演示环境：数据不会被保存，审核与删除操作已禁用。要启用完整功能，请部署自己的实例并接入数据库。
          </p>
        </div>
      ) : null}
      <div className="mx-auto max-w-[1320px] px-5 py-7 lg:px-8 lg:py-8">{children}</div>
    </AdminShell>
  );
}
