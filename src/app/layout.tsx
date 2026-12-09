import type { Metadata, Viewport } from 'next';
import '@fontsource-variable/inter';
import '@fontsource-variable/jetbrains-mono';
import './globals.css';
import { assetPath } from '@/lib/runtime';

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000'),
  title: {
    default: 'CivicSense · 社区公共设施问题地图',
    template: '%s · CivicSense',
  },
  description:
    '发现路面破损、垃圾桶满溢等社区公共设施问题，拍张照片、在地图上标个位置就能提交。审核通过后问题会出现在公开地图上，处理进度随时可查。',
  applicationName: 'CivicSense',
  keywords: ['社区治理', '公共设施', '问题上报', '地图', '无锡'],
  authors: [{ name: 'CivicSense' }],
  openGraph: {
    title: 'CivicSense · 社区公共设施问题地图',
    description: '发现问题，在地图上标出来。',
    type: 'website',
    locale: 'zh_CN',
    images: [{ url: assetPath('/og.png'), width: 1200, height: 630, alt: 'CivicSense 社区问题地图' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'CivicSense · 社区公共设施问题地图',
    description: '发现问题，在地图上标出来。',
    images: [assetPath('/og.png')],
  },
  robots: {
    index: true,
    follow: true,
    googleBot: { index: true, follow: true },
  },
};

export const viewport: Viewport = {
  themeColor: '#0e6f58',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body className="min-h-dvh antialiased">{children}</body>
    </html>
  );
}

