import type { MetadataRoute } from 'next';

// 静态导出时这些元数据路由必须在构建期产出
export const dynamic = 'force-static';

/** 每小时重新生成，让新公开的报告能进入站点地图 */
export const revalidate = 3600;

/** 站点地图：静态页面 + 当前公开的报告详情页 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = (process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000').replace(/\/$/, '');

  const staticRoutes: MetadataRoute.Sitemap = [
    { url: `${base}/`, changeFrequency: 'daily', priority: 1 },
    { url: `${base}/map`, changeFrequency: 'hourly', priority: 0.9 },
    { url: `${base}/report/new`, changeFrequency: 'monthly', priority: 0.6 },
    { url: `${base}/my-reports`, changeFrequency: 'monthly', priority: 0.3 },
  ];

  try {
    const { listMapPoints } = await import('@/lib/db/backend');
    const { points } = await listMapPoints({ limit: 300 });
    const reports: MetadataRoute.Sitemap = points.map((point) => ({
      url: `${base}/reports/${point.public_id}`,
      lastModified: point.created_at,
      changeFrequency: 'weekly',
      priority: 0.5,
    }));
    return [...staticRoutes, ...reports];
  } catch {
    return staticRoutes;
  }
}

