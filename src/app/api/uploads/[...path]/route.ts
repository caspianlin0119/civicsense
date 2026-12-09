import { readUpload } from '@/lib/storage';

export const runtime = 'nodejs';

/** 受控的图片读取路由：只允许读取已校验过的上传路径 */
export async function GET(_request: Request, context: { params: Promise<{ path: string[] }> }) {
  const { path } = await context.params;
  const relative = (path ?? []).join('/');
  const file = await readUpload(relative);
  if (!file) {
    return new Response('Not found', { status: 404 });
  }

  return new Response(new Uint8Array(file.buffer), {
    status: 200,
    headers: {
      'Content-Type': file.mime,
      'Content-Length': String(file.buffer.length),
      'Cache-Control': 'private, max-age=3600',
      'X-Content-Type-Options': 'nosniff',
      'Content-Disposition': 'inline',
    },
  });
}
