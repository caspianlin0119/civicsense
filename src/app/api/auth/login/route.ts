import { NextResponse } from 'next/server';
import { createSessionToken, sessionCookieOptions, SESSION_COOKIE, verifyCredentials } from '@/lib/auth';
import { checkRateLimit, clientIpFromRequest } from '@/lib/rate-limit';
import { loginSchema } from '@/lib/validation';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  const ip = clientIpFromRequest(request);
  const limit = checkRateLimit(`login:${ip}`, { limit: 8, windowMs: 5 * 60_000 });
  if (!limit.ok) {
    return NextResponse.json(
      { error: `尝试次数过多，请 ${limit.retryAfterSeconds} 秒后再试`, code: 'rate_limited' },
      { status: 429 },
    );
  }

  const json = await request.json().catch(() => null);
  const parsed = loginSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? '请输入邮箱与密码', code: 'validation_error' },
      { status: 422 },
    );
  }

  if (!verifyCredentials(parsed.data.email, parsed.data.password)) {
    // 不区分「邮箱不存在」与「密码错误」，避免账号枚举
    return NextResponse.json({ error: '邮箱或密码不正确', code: 'invalid_credentials' }, { status: 401 });
  }

  const response = NextResponse.json({ ok: true });
  response.cookies.set(SESSION_COOKIE, createSessionToken(), sessionCookieOptions());
  return response;
}
