import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth';
import { getSuggestionForReport, upsertPriority } from '@/lib/db/backend';
import { toErrorResponse } from '@/lib/errors';
import { prioritySchema } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** 读取系统给出的 CPI 分值建议（管理员可覆盖） */
export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    await requireAdmin();
    const { id } = await context.params;
    const suggestion = await getSuggestionForReport(id);
    if (!suggestion) return NextResponse.json({ error: '报告不存在', code: 'not_found' }, { status: 404 });
    return NextResponse.json(suggestion);
  } catch (error) {
    const { status, body } = toErrorResponse(error);
    return NextResponse.json(body, { status });
  }
}

/** 创建或更新优先级评分 */
export async function PUT(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireAdmin();
    const { id } = await context.params;
    const json = await request.json().catch(() => null);
    const parsed = prioritySchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? '评分参数不正确', code: 'validation_error' },
        { status: 422 },
      );
    }
    const result = await upsertPriority(id, { ...parsed.data, actor: session.email });
    return NextResponse.json({
      priority: result.priority,
      parts: result.parts.parts,
      cpi: result.parts.cpi,
      explanation: result.parts.explanation,
    });
  } catch (error) {
    const { status, body } = toErrorResponse(error);
    return NextResponse.json(body, { status });
  }
}

