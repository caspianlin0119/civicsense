import fs from 'node:fs/promises';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { UPLOAD_LIMITS } from './constants';
import { UPLOAD_DIR } from './db/store';

/**
 * 上传文件处理
 * - 服务端二次校验 MIME 与文件头，不只信任客户端声明的 Content-Type
 * - 使用随机文件名，避免路径穿越与文件名注入
 * - 只允许 jpg / png / webp，单文件 ≤ 6MB，每次 ≤ 3 张
 */

const MIME_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

export const CONTENT_TYPE_BY_EXT: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};

export function sniffImageMime(buffer: Buffer): string | null {
  if (buffer.length < 12) return null;
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'image/jpeg';
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'image/png';
  }
  if (
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

export interface UploadResult {
  path: string;
  mime_type: string;
  size_bytes: number;
}

export class UploadError extends Error {
  status = 400;
  constructor(message: string) {
    super(message);
    this.name = 'UploadError';
  }
}

export async function saveUpload(file: File): Promise<UploadResult> {
  if (file.size === 0) throw new UploadError('文件为空');
  if (file.size > UPLOAD_LIMITS.maxBytesPerFile) {
    throw new UploadError(`单张照片不能超过 ${Math.round(UPLOAD_LIMITS.maxBytesPerFile / 1024 / 1024)} MB`);
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const sniffed = sniffImageMime(buffer);
  if (!sniffed) throw new UploadError('仅支持 JPG / PNG / WEBP 图片');

  const declared = file.type?.toLowerCase() ?? '';
  if (declared && declared !== sniffed) {
    throw new UploadError('文件类型与内容不一致，已拒绝上传');
  }

  const ext = MIME_EXT[sniffed];
  const now = new Date();
  const yyyy = String(now.getUTCFullYear());
  const mm = String(now.getUTCMonth() + 1).padStart(2, '0');
  const filename = `${randomBytes(12).toString('hex')}.${ext}`;
  const relative = `${yyyy}/${mm}/${filename}`;
  const absoluteDir = path.join(UPLOAD_DIR, yyyy, mm);
  await fs.mkdir(absoluteDir, { recursive: true });
  await fs.writeFile(path.join(absoluteDir, filename), buffer, { mode: 0o600 });

  return { path: relative, mime_type: sniffed, size_bytes: buffer.length };
}

/** 安全解析上传相对路径，阻断 ../ 与绝对路径 */
export function resolveUploadPath(relativePath: string): string | null {
  const normalized = relativePath.replace(/^uploads\//, '').replaceAll('\\', '/');
  if (!normalized || normalized.includes('..') || normalized.startsWith('/')) return null;
  if (!/^[0-9]{4}\/[0-9]{2}\/[a-f0-9]{24}\.(jpg|png|webp)$/.test(normalized)) return null;
  const absolute = path.resolve(UPLOAD_DIR, normalized);
  const root = path.resolve(UPLOAD_DIR);
  if (!absolute.startsWith(root + path.sep)) return null;
  return absolute;
}

export async function readUpload(relativePath: string): Promise<{ buffer: Buffer; mime: string } | null> {
  const absolute = resolveUploadPath(relativePath);
  if (!absolute) return null;
  try {
    const buffer = await fs.readFile(absolute);
    const ext = absolute.split('.').pop() ?? 'jpg';
    return { buffer, mime: CONTENT_TYPE_BY_EXT[ext] ?? 'application/octet-stream' };
  } catch {
    return null;
  }
}

export async function uploadExists(relativePath: string): Promise<boolean> {
  const absolute = resolveUploadPath(relativePath);
  if (!absolute) return false;
  try {
    const stat = await fs.stat(absolute);
    return stat.isFile();
  } catch {
    return false;
  }
}

/**
 * 删除一个已上传文件。只在数据库记录删除成功后调用，
 * 避免「文件没了但记录还在」的不一致状态。
 */
export async function deleteUpload(relativePath: string): Promise<boolean> {
  const absolute = resolveUploadPath(relativePath);
  if (!absolute) return false;
  try {
    await fs.unlink(absolute);
    return true;
  } catch {
    return false;
  }
}

/** 计算客户端上传路径在数据库中的存储形式 */
export function toStoragePath(relativePath: string): string {
  return `uploads/${relativePath.replace(/^uploads\//, '')}`;
}
