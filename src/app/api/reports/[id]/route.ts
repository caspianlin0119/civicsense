import { NextResponse } from 'next/server';
import { getSession, requireAdmin } from '@/lib/auth';
import { deleteReport, getAdminReport, getPublicReport } from '@/lib/db/backend';
import { toErrorResponse, ValidationError } from '@/lib/errors';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * 报告详情
 * 公开字段与管理员字段分离：未登录只能拿到隐私化坐标，
 * 精确坐标与审核信息只在管理端镜像中返回。
 */
export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const session = await getSession();

    if (session) {
      const adminView = await getAdminReport(id);
      if (!adminView) return NextResponse.json({ error: '报告不存在', code: 'not_found' }, { status: 404 });
      return NextResponse.json({ scope: 'admin', report: adminView });
    }

    const publicView = await getPublicReport(id);
    if (!publicView) return NextResponse.json({ error: '报告不存在', code: 'not_found' }, { status: 404 });
    return NextResponse.json({
      scope: 'public',
      report: {
        id: publicView.id,
        public_id: publicView.public_id,
        category: publicView.confirmed_category ?? publicView.category,
        status: publicView.status,
        description: publicView.description,
        latitude: publicView.display_latitude,
        longitude: publicView.display_longitude,
        blur_offset_m: publicView.blur_offset_m,
        visibility: publicView.visibility,
        created_at: publicView.created_at,
        updated_at: publicView.updated_at,
        images: publicView.images,
        priority: publicView.priority ? { cpi: publicView.priority.cpi } : null,
      },
    });
  } catch (error) {
    const { status, body } = toErrorResponse(error);
    return NextResponse.json(body, { status });
  }
}

/**
 * 删除报告（仅管理员）
 * 按数据保留策略：连带删除图片与关联记录，写入一条最小化的删除留痕。
 */
export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireAdmin();
    const { id } = await context.params;
    const json = (await request.json().catch(() => null)) as { reason?: string } | null;
    const reason = (json?.reason ?? '').trim();

    if (reason.length < 3) {
      throw new ValidationError('请填写至少 3 个字的删除原因', { reason: '请填写删除原因' });
    }

    const result = await deleteReport(id, { actor: session.email, reason });
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    const { status, body } = toErrorResponse(error);
    return NextResponse.json(body, { status });
  }
}

