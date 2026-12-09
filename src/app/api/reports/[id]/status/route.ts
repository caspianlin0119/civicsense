import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth';
import { updateReportStatus, upsertPriority } from '@/lib/db/backend';
import { toErrorResponse } from '@/lib/errors';
import { statusPatchSchema, prioritySchema } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** 更新报告状态并写入 report_status_history */
export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireAdmin();
    const { id } = await context.params;
    const json = await request.json().catch(() => null);
    const parsed = statusPatchSchema.safeParse(json);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? '参数不正确', code: 'validation_error' },
        { status: 422 },
      );
    }

    const updated = await updateReportStatus(id, {
      status: parsed.data.status,
      note: parsed.data.note,
      confirmed_category: parsed.data.confirmed_category,
      actor: session.email,
    });

    return NextResponse.json({ report: updated });
  } catch (error) {
    const { status, body } = toErrorResponse(error);
    return NextResponse.json(body, { status });
  }
}

/** 同时支持 PUT 更新优先级，方便审核面板一次性提交 */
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

    const result = await upsertPriority(id, {
      ...parsed.data,
      actor: session.email,
    });

    return NextResponse.json({
      priority: result.priority,
      parts: result.parts.parts,
      cpi: result.parts.cpi,
    });
  } catch (error) {
    const { status, body } = toErrorResponse(error);
    return NextResponse.json(body, { status });
  }
}

