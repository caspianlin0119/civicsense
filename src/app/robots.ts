import type { MetadataRoute } from 'next';

// 静态导出时这些元数据路由必须在构建期产出
export const dynamic = 'force-static';

export default function robots(): MetadataRoute.Robots {
  const base = (process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000').replace(/\/$/, '');

  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        // 管理后台与被删除的记录不需要被搜索引擎收录
        disallow: ['/admin', '/admin/', '/api/'],
      },
    ],
    sitemap: `${base}/sitemap.xml`,
  };
}

