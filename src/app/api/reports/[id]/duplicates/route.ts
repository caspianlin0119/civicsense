import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth';
import { getAdminReport, reviewDuplicateCandidate } from '@/lib/db/backend';
import { toErrorResponse } from '@/lib/errors';
import { duplicateReviewSchema } from '@/lib/validation';
import { duplicateTier } from '@/lib/algorithms/duplicates';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** 查看某条报告的疑似重复候选（含匹配原因，不自动合并） */
export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    await requireAdmin();
    const { id } = await context.params;
    const report = await getAdminReport(id);
    if (!report) return NextResponse.json({ error: '报告不存在', code: 'not_found' }, { status: 404 });

    return NextResponse.json({
      candidates: report.duplicate_candidates.map((candidate) => ({
        ...candidate,
        tier: duplicateTier(candidate.score),
      })),
    });
  } catch (error) {
    const { status, body } = toErrorResponse(error);
    return NextResponse.json(body, { status });
  }
}

/** 人工确认 / 排除重复候选 */
export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    await requireAdmin();
    const { id } = await context.params;
    const json = await request.json().catch(() => null);
    const parsed = duplicateReviewSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? '参数不正确', code: 'validation_error' },
        { status: 422 },
      );
    }

    const report = await reviewDuplicateCandidate(id, parsed.data.candidate_id, parsed.data.review_status);
    return NextResponse.json({ report });
  } catch (error) {
    const { status, body } = toErrorResponse(error);
    return NextResponse.json(body, { status });
  }
}

