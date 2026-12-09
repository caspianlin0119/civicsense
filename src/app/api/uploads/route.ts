import { NextResponse } from 'next/server';
import { UPLOAD_LIMITS } from '@/lib/constants';
import { isReadOnlyMode, READ_ONLY_MESSAGE } from '@/lib/db/store';
import { checkRateLimit, clientIpFromRequest } from '@/lib/rate-limit';
import { saveUpload, UploadError } from '@/lib/storage';
import { toErrorResponse } from '@/lib/errors';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  if (await isReadOnlyMode()) {
    return NextResponse.json({ error: READ_ONLY_MESSAGE, code: 'read_only' }, { status: 503 });
  }

  const limit = checkRateLimit(`upload:${clientIpFromRequest(request)}`, {
    limit: 30,
    windowMs: 60_000,
  });
  if (!limit.ok) {
    return NextResponse.json(
      { error: '上传过于频繁，请稍后再试', code: 'rate_limited' },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfterSeconds) } },
    );
  }

  try {
    const form = await request.formData();
    const entries = [...form.getAll('files'), ...form.getAll('file')];
    const files = entries.filter((entry): entry is File => entry instanceof File);

    if (files.length === 0) {
      return NextResponse.json({ error: '没有收到文件', code: 'no_file' }, { status: 400 });
    }
    if (files.length > UPLOAD_LIMITS.maxFiles) {
      return NextResponse.json(
        { error: `最多上传 ${UPLOAD_LIMITS.maxFiles} 张照片`, code: 'too_many_files' },
        { status: 400 },
      );
    }

    const uploaded = [];
    for (const file of files) {
      const result = await saveUpload(file);
      uploaded.push({
        path: result.path,
        url: `/api/uploads/${result.path}`,
        mime_type: result.mime_type,
        size_bytes: result.size_bytes,
      });
    }

    return NextResponse.json({ files: uploaded }, { status: 201 });
  } catch (error) {
    if (error instanceof UploadError) {
      return NextResponse.json({ error: error.message, code: 'upload_rejected' }, { status: 400 });
    }
    const { status, body } = toErrorResponse(error);
    return NextResponse.json(body, { status });
  }
}
