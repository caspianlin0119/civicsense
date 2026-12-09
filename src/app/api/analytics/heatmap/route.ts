import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth';
import { getHeatPoints } from '@/lib/db/backend';
import { toErrorResponse } from '@/lib/errors';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * 地图密度数据（仅管理员）
 * 使用网格聚合后的加权点，避免暴露精确到门牌的位置。
 */
export async function GET() {
  try {
    await requireAdmin();
    const points = await getHeatPoints();
    return NextResponse.json({
      points,
      max_weight: points.reduce((acc, p) => Math.max(acc, p.weight), 0),
      note: '密度层表示报告数量集中程度，不等同于真实风险等级。',
    });
  } catch (error) {
    const { status, body } = toErrorResponse(error);
    return NextResponse.json(body, { status });
  }
}

