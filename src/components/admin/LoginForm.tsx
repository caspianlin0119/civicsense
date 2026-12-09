'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, KeyRound, Loader2, Mail, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Alert } from '@/components/ui/display';

export default function LoginForm({ demoEmail, demoPassword }: { demoEmail: string; demoPassword: string }) {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const payload = (await response.json()) as { ok?: boolean; error?: string };
      if (!response.ok || !payload.ok) {
        throw new Error(payload.error ?? '登录失败');
      }
      router.push('/admin');
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : '登录失败');
      setLoading(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      {error ? (
        <Alert tone="error" title="无法登录">
          <p className="text-[12px]">{error}</p>
        </Alert>
      ) : null}

      <div>
        <label htmlFor="email" className="mb-1.5 block text-[12px] font-medium text-ink">
          管理员邮箱
        </label>
        <div className="relative">
          <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-soft" />
          <input
            id="email"
            type="email"
            autoComplete="username"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="admin@civicsense.local"
            required
            className="h-11 w-full rounded-lg border border-line-strong bg-surface pl-9 pr-3 text-[13px] text-ink placeholder:text-muted-soft focus:border-civic focus:outline-none"
          />
        </div>
      </div>

      <div>
        <label htmlFor="password" className="mb-1.5 block text-[12px] font-medium text-ink">
          密码
        </label>
        <div className="relative">
          <KeyRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-soft" />
          <input
            id="password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="••••••••"
            required
            className="h-11 w-full rounded-lg border border-line-strong bg-surface pl-9 pr-3 text-[13px] text-ink placeholder:text-muted-soft focus:border-civic focus:outline-none"
          />
        </div>
      </div>

      <Button type="submit" className="w-full" disabled={loading}>
        {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
        {loading ? '正在验证…' : '进入管理后台'}
      </Button>

      <div className="rounded-lg border border-dashed border-line-strong bg-paper/70 px-3 py-2.5">
        <p className="text-[11px] font-medium text-ink-soft">演示账号</p>
        <p className="mono mt-1 text-[10.5px] leading-relaxed text-muted">
          {demoEmail} / {demoPassword}
        </p>
        <button
          type="button"
          onClick={() => {
            setEmail(demoEmail);
            setPassword(demoPassword);
          }}
          className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-medium text-civic hover:underline"
        >
          填入演示账号
          <ArrowRight className="h-3 w-3" />
        </button>
      </div>
    </form>
  );
}
