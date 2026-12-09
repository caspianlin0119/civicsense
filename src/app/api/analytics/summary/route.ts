import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth';
import { getAnalytics } from '@/lib/db/backend';
import { toErrorResponse } from '@/lib/errors';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** 统计摘要（仅管理员） */
export async function GET() {
  try {
    await requireAdmin();
    const summary = await getAnalytics();
    return NextResponse.json(summary);
  } catch (error) {
    const { status, body } = toErrorResponse(error);
    return NextResponse.json(body, { status });
  }
}

