import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { CATEGORY_ORDER, STATUS_ORDER } from '@/lib/constants';
import { createReport, listMapPoints } from '@/lib/db/backend';
import { toErrorResponse, ValidationError } from '@/lib/errors';
import { checkRateLimit, clientIpFromRequest } from '@/lib/rate-limit';
import { createReportSchema, parseCsvEnum, reportQuerySchema } from '@/lib/validation';
import type { BBox } from '@/lib/algorithms/geo';
import type { Category, ReportStatus } from '@/lib/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** 按地图视野 / 筛选条件查询报告点位 */
export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const parsed = reportQuerySchema.parse(Object.fromEntries(url.searchParams.entries()));
    const session = await getSession();

    let bbox: BBox | undefined;
    if (parsed.bbox) {
      // minLng,minLat,maxLng,maxLat
      const [minLng, minLat, maxLng, maxLat] = parsed.bbox.split(',').map(Number);
      bbox = { minLng, minLat, maxLng, maxLat };
    }

    const includeUnreviewed =
      url.searchParams.get('includeUnreviewed') === '1' && Boolean(session);

    const result = await listMapPoints({
      bbox,
      categories: parseCsvEnum<Category>(parsed.categories, CATEGORY_ORDER),
      statuses: parseCsvEnum<ReportStatus>(parsed.statuses, STATUS_ORDER),
      days: parsed.days,
      minCpi: parsed.minCpi,
      q: parsed.q,
      limit: parsed.limit ?? 300,
      offset: parsed.offset ?? 0,
      includeUnreviewed,
    });

    return NextResponse.json({
      points: result.points,
      total: result.total,
      hiddenUnreviewed: result.hiddenUnreviewed,
      scope: includeUnreviewed ? 'admin' : 'public',
    });
  } catch (error) {
    const { status, body } = toErrorResponse(error);
    return NextResponse.json(body, { status });
  }
}

/** 居民提交报告 */
export async function POST(request: Request) {
  const limit = checkRateLimit(`report:${clientIpFromRequest(request)}`, {
    limit: 12,
    windowMs: 60_000,
  });
  if (!limit.ok) {
    return NextResponse.json(
      { error: '提交过于频繁，请稍后再试', code: 'rate_limited' },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfterSeconds) } },
    );
  }

  try {
    const json = await request.json().catch(() => null);
    const parsed = createReportSchema.safeParse(json);
    if (!parsed.success) {
      const fields: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path.length ? issue.path.join('.') : '_form';
        if (!fields[key]) fields[key] = issue.message;
      }
      throw new ValidationError('提交内容不完整或格式不正确', fields);
    }

    const { report, duplicates, priority } = await createReport({
      category: parsed.data.category,
      description: parsed.data.description,
      latitude: parsed.data.latitude,
      longitude: parsed.data.longitude,
      location_accuracy_m: parsed.data.location_accuracy_m ?? null,
      location_source: parsed.data.location_source,
      image_paths: parsed.data.image_paths,
    });

    return NextResponse.json(
      {
        id: report.id,
        public_id: report.public_id,
        status: report.status,
        category: report.category,
        created_at: report.created_at,
        location: { latitude: report.public_latitude, longitude: report.public_longitude },
        duplicate_candidates: duplicates.length,
        priority_suggestion: priority.cpi,
      },
      { status: 201 },
    );
  } catch (error) {
    const { status, body } = toErrorResponse(error);
    return NextResponse.json(body, { status });
  }
}

