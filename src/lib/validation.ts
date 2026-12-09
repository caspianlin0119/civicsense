import { z } from 'zod';
import { looksSwapped } from './algorithms/geo';
import { UPLOAD_LIMITS } from './constants';

export const categorySchema = z.enum(['road_damage', 'overflowing_bins', 'other', 'uncertain'], {
  message: '类别必须是 road_damage / overflowing_bins / other / uncertain 之一',
});

export const statusSchema = z.enum(
  ['pending_review', 'confirmed', 'in_progress', 'resolved', 'invalid', 'duplicate'],
  { message: '未知的报告状态' },
);

export const createReportSchema = z
  .object({
    category: categorySchema,
    description: z.string().max(600, '描述不能超过 600 字').optional().default(''),
    latitude: z.number().finite('纬度必须是数字'),
    longitude: z.number().finite('经度必须是数字'),
    location_accuracy_m: z.number().min(0).max(100_000).nullable().optional().default(null),
    location_source: z.enum(['geolocation', 'manual']).optional().default('manual'),
    image_paths: z
      .array(z.string().min(1).max(300))
      .max(UPLOAD_LIMITS.maxFiles, `最多上传 ${UPLOAD_LIMITS.maxFiles} 张照片`)
      .optional()
      .default([]),
    /** 提交端用于防止重复提交的幂等键 */
    client_request_id: z.string().max(64).optional(),
  })
  .superRefine((value, ctx) => {
    // 先判断最常见的录入错误（经纬度颠倒），再报范围错误，让提示更具体
    if (looksSwapped(value.latitude, value.longitude)) {
      ctx.addIssue({ code: 'custom', path: ['latitude'], message: '经纬度疑似颠倒，请检查点位' });
      return;
    }
    if (value.latitude < -90 || value.latitude > 90) {
      ctx.addIssue({ code: 'custom', path: ['latitude'], message: '纬度范围 -90 ~ 90' });
    }
    if (value.longitude < -180 || value.longitude > 180) {
      ctx.addIssue({ code: 'custom', path: ['longitude'], message: '经度范围 -180 ~ 180' });
    }
  });

export const classifySchema = z.object({
  image_path: z.string().min(1, '缺少图片路径').max(300),
});

export const statusPatchSchema = z.object({
  status: statusSchema,
  note: z.string().min(3, '请填写至少 3 个字的处理说明').max(500, '说明不能超过 500 字'),
  confirmed_category: categorySchema.optional(),
});

export const prioritySchema = z.object({
  severity: z.number().min(1, '分值范围 1–5').max(5, '分值范围 1–5'),
  exposure: z.number().min(1, '分值范围 1–5').max(5, '分值范围 1–5'),
  frequency: z.number().min(1, '分值范围 1–5').max(5, '分值范围 1–5'),
  duration: z.number().min(1, '分值范围 1–5').max(5, '分值范围 1–5'),
  reason: z.string().min(3, '请说明本次评分依据').max(500, '说明不能超过 500 字'),
});

export const duplicateReviewSchema = z.object({
  candidate_id: z.string().min(1),
  review_status: z.enum(['pending', 'confirmed', 'dismissed']),
});

export const reportQuerySchema = z.object({
  /** minLng,minLat,maxLng,maxLat */
  bbox: z
    .string()
    .regex(/^-?\d+(\.\d+)?(,-?\d+(\.\d+)?){3}$/, 'bbox 格式应为 minLng,minLat,maxLng,maxLat')
    .optional(),
  categories: z.string().optional(),
  statuses: z.string().optional(),
  days: z.coerce.number().int().min(1).max(365).optional(),
  minCpi: z.coerce.number().min(1).max(5).optional(),
  q: z.string().max(120).optional(),
  limit: z.coerce.number().int().min(1).max(500).optional(),
  offset: z.coerce.number().int().min(0).max(100_000).optional(),
  sort: z.enum(['recent', 'priority']).optional(),
});

export const loginSchema = z.object({
  email: z.string().min(3, '请输入邮箱').max(160),
  password: z.string().min(1, '请输入密码').max(200),
});

export function issuesToFieldErrors(error: z.ZodError): Record<string, string> {
  const result: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.length ? issue.path.join('.') : '_form';
    if (!result[key]) result[key] = issue.message;
  }
  return result;
}

export function parseCsvEnum<T extends string>(raw: string | undefined, allowed: readonly T[]): T[] {
  if (!raw) return [];
  const set = new Set(allowed);
  return raw
    .split(',')
    .map((item) => item.trim())
    .filter((item): item is T => set.has(item as T));
}
