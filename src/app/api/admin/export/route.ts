import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth';
import { CATEGORIES, CATEGORY_ORDER, STATUSES, STATUS_ORDER } from '@/lib/constants';
import { toCsv } from '@/lib/csv';
import { getExportRows } from '@/lib/db/backend';
import { toErrorResponse } from '@/lib/errors';
import { parseCsvEnum, reportQuerySchema } from '@/lib/validation';
import type { Category, ReportStatus } from '@/lib/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const HEADERS = [
  '报告编号',
  '确认类别',
  'AI 建议类别',
  'AI 置信度',
  '状态',
  'CPI',
  '严重程度',
  '影响范围',
  '重复频次',
  '持续时间',
  '纬度',
  '经度',
  '定位来源',
  '定位精度(m)',
  '照片数',
  '疑似重复候选',
  '提交时间',
  '更新时间',
  '描述',
];

/**
 * 导出报告汇总 CSV（仅管理员）
 * 尊重与列表一致的筛选条件；BOM、转义与公式注入防护由 src/lib/csv.ts 统一处理。
 */
export async function GET(request: Request) {
  try {
    await requireAdmin();

    const url = new URL(request.url);
    const parsed = reportQuerySchema.parse(Object.fromEntries(url.searchParams.entries()));

    const rows = await getExportRows({
      q: parsed.q,
      categories: parseCsvEnum<Category>(parsed.categories, CATEGORY_ORDER),
      statuses: parseCsvEnum<ReportStatus>(parsed.statuses, STATUS_ORDER),
      days: parsed.days,
      minCpi: parsed.minCpi,
      sort: parsed.sort,
    });

    const csv = toCsv(
      HEADERS,
      rows.map((row) => [
        row.public_id,
        CATEGORIES[row.category as Category]?.label ?? row.category,
        row.ai_category ? CATEGORIES[row.ai_category as Category]?.label ?? row.ai_category : '',
        row.ai_confidence,
        STATUSES[row.status as ReportStatus]?.label ?? row.status,
        row.cpi,
        row.severity,
        row.exposure,
        row.frequency,
        row.duration,
        row.latitude,
        row.longitude,
        row.location_source === 'geolocation' ? '浏览器定位' : '手动选点',
        row.location_accuracy_m,
        row.image_count,
        row.duplicate_candidates,
        row.created_at,
        row.updated_at,
        row.description,
      ]),
    );

    const stamp = new Date().toISOString().slice(0, 10);

    return new Response(csv, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="civicsense-reports-${stamp}.csv"`,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (error) {
    const { status, body } = toErrorResponse(error);
    return NextResponse.json(body, { status });
  }
}
