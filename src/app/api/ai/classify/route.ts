import { NextResponse } from 'next/server';
import { classifyImage, isAiConfigured, unavailableResult } from '@/lib/ai/classify';
import { signClassification } from '@/lib/ai/token';
import { toErrorResponse } from '@/lib/errors';
import { checkRateLimit, clientIpFromRequest } from '@/lib/rate-limit';
import { readUpload } from '@/lib/storage';
import { classifySchema } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * 图像分类
 * 未配置模型时返回 available:false 的明确降级结果，前端必须允许人工选择类别。
 * 成功时附带短期签名令牌，创建报告时可回传以保存「AI 原始输出」。
 */
export async function POST(request: Request) {
  const limit = checkRateLimit(`classify:${clientIpFromRequest(request)}`, {
    limit: 20,
    windowMs: 60_000,
  });
  if (!limit.ok) {
    return NextResponse.json(
      { error: '识别请求过于频繁，请稍后再试', code: 'rate_limited' },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfterSeconds) } },
    );
  }

  try {
    const json = await request.json().catch(() => null);
    const parsed = classifySchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? '缺少图片路径', code: 'validation_error' },
        { status: 422 },
      );
    }

    const file = await readUpload(parsed.data.image_path);
    if (!file) {
      return NextResponse.json({ error: '图片不存在或已失效', code: 'not_found' }, { status: 404 });
    }
    if (file.buffer.length > 6 * 1024 * 1024) {
      return NextResponse.json({ error: '图片过大，无法识别', code: 'too_large' }, { status: 413 });
    }

    const result = isAiConfigured()
      ? await classifyImage({
          imageBase64: file.buffer.toString('base64'),
          mimeType: file.mime,
        })
      : unavailableResult('未配置视觉模型：请在 .env.local 设置 AI_PROVIDER 与 AI_API_KEY');

    if (!result.available) {
      return NextResponse.json({
        available: false,
        category: 'uncertain',
        confidence: 0,
        reason: result.reason,
        model_name: result.model_name,
        model_version: result.model_version,
        hint: '你可以直接手动选择类别，仍可正常提交。',
      });
    }

    const { token } = signClassification(result, parsed.data.image_path);

    return NextResponse.json({
      available: true,
      category: result.category,
      confidence: result.confidence,
      reason: result.reason,
      model_name: result.model_name,
      model_version: result.model_version,
      token,
    });
  } catch (error) {
    const { status, body } = toErrorResponse(error);
    return NextResponse.json(body, { status });
  }
}
