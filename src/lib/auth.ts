import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';
import { AppError } from './errors';

export const SESSION_COOKIE = 'civicsense_admin';
const SESSION_TTL_SECONDS = 60 * 60 * 8;

function resolveSecret(): string {
  const secret = process.env.AUTH_SECRET;
  if (secret && secret.length >= 16) return secret;
  // 开发兜底：仅用于本地演示，正式部署必须设置 AUTH_SECRET
  return 'civicsense-dev-secret-do-not-use-in-production';
}

export function adminCredentials() {
  return {
    email: (process.env.ADMIN_EMAIL ?? 'admin@civicsense.local').toLowerCase(),
    password: process.env.ADMIN_PASSWORD ?? 'CivicSense2026',
    displayName: process.env.ADMIN_NAME ?? '社区管理员',
  };
}

export interface AdminSession {
  sub: 'admin';
  email: string;
  name: string;
  iat: number;
  exp: number;
}

function base64url(input: Buffer | string): string {
  return Buffer.from(input).toString('base64url');
}

function sign(payload: string): string {
  return createHmac('sha256', resolveSecret()).update(payload).digest('base64url');
}

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

export function verifyCredentials(email: string, password: string): boolean {
  const admin = adminCredentials();
  const emailOk = safeEqual(email.trim().toLowerCase(), admin.email);
  const passwordOk = safeEqual(password, admin.password);
  return emailOk && passwordOk;
}

export function createSessionToken(now: Date = new Date()): string {
  const admin = adminCredentials();
  const iat = Math.floor(now.getTime() / 1000);
  const payload: AdminSession = {
    sub: 'admin',
    email: admin.email,
    name: admin.displayName,
    iat,
    exp: iat + SESSION_TTL_SECONDS,
  };
  const body = base64url(JSON.stringify(payload));
  return `${body}.${sign(body)}`;
}

export function verifySessionToken(token: string | undefined | null): AdminSession | null {
  if (!token) return null;
  const [body, signature] = token.split('.');
  if (!body || !signature) return null;
  if (!safeEqual(signature, sign(body))) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as AdminSession;
    if (payload.sub !== 'admin') return null;
    if (!Number.isFinite(payload.exp) || payload.exp * 1000 < Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}

export async function getSession(): Promise<AdminSession | null> {
  const store = await cookies();
  return verifySessionToken(store.get(SESSION_COOKIE)?.value);
}

export class AuthError extends AppError {
  constructor(message = '需要管理员权限') {
    super(message, 401, 'unauthorized');
    this.name = 'AuthError';
  }
}

/** 服务端强制校验管理员权限 —— 隐藏前端按钮不构成任何保护 */
export async function requireAdmin(): Promise<AdminSession> {
  const session = await getSession();
  if (!session) throw new AuthError();
  return session;
}

export function sessionCookieOptions() {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: SESSION_TTL_SECONDS,
  };
}

/** 生成一次性 CSRF token（表单侧使用），签名后放入隐藏字段 */
export function createFormToken(): string {
  const nonce = randomBytes(9).toString('base64url');
  return `${nonce}.${sign(nonce)}`;
}
