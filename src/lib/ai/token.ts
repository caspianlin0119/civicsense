import { createHmac, timingSafeEqual } from 'node:crypto';
import type { ClassificationResult } from './classify';

/**
 * AI 分类结果的短期签名令牌
 * ---------------------------------
 * 分类接口在返回结果时附上 HMAC 令牌，创建报告时必须回传该令牌。
 * 这样服务端可以确认 AI 结果确实来自本服务，而不是前端伪造的字段，
 * 同时避免把「AI 原始输出」与「人工最终类别」混在一起。
 */

const TTL_MS = 15 * 60 * 1000;

function secret(): string {
  return process.env.AUTH_SECRET && process.env.AUTH_SECRET.length >= 16
    ? process.env.AUTH_SECRET
    : 'civicsense-dev-secret-do-not-use-in-production';
}

function sign(payload: string): string {
  return createHmac('sha256', secret()).update(payload).digest('base64url');
}

export interface ClassificationPayload {
  category: ClassificationResult['category'];
  confidence: number;
  reason: string;
  model_name: string;
  model_version: string;
  available: boolean;
  image_path: string;
  issued_at: number;
}

export function signClassification(
  result: ClassificationResult,
  imagePath: string,
): { token: string; payload: ClassificationPayload } {
  const payload: ClassificationPayload = {
    category: result.category,
    confidence: result.confidence,
    reason: result.reason,
    model_name: result.model_name,
    model_version: result.model_version,
    available: result.available,
    image_path: imagePath,
    issued_at: Date.now(),
  };
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return { token: `${body}.${sign(body)}`, payload };
}

export function verifyClassification(token: string | undefined): ClassificationPayload | null {
  if (!token) return null;
  const [body, signature] = token.split('.');
  if (!body || !signature) return null;
  const expected = sign(body);
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as ClassificationPayload;
    if (!Number.isFinite(payload.issued_at) || Date.now() - payload.issued_at > TTL_MS) return null;
    return payload;
  } catch {
    return null;
  }
}
