'use client';

import { useEffect } from 'react';
import { RotateCcw, TriangleAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';

export default function AdminError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('[civicsense:admin] page error:', error);
  }, [error]);

  return (
    <div className="flex min-h-[60vh] items-center justify-center">
      <div className="max-w-md text-center">
        <div className="mx-auto grid h-11 w-11 place-items-center rounded-xl bg-rose-soft text-rose">
          <TriangleAlert className="h-5 w-5" strokeWidth={1.8} />
        </div>
        <p className="eyebrow mt-5">Console error</p>
        <h1 className="mt-2 text-[20px] font-semibold tracking-[-0.02em] text-ink">管理端页面加载失败</h1>
        <p className="mt-2 text-[12.5px] leading-relaxed text-muted">
          操作可能未生效，请重试。若持续失败，检查数据文件是否可写（.data/db.json）。
        </p>
        <Button className="mt-5" size="sm" onClick={reset}>
          <RotateCcw className="h-3.5 w-3.5" />
          重试
        </Button>
      </div>
    </div>
  );
}
