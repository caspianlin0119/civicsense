'use client';

import { useEffect } from 'react';
import { RotateCcw, TriangleAlert } from 'lucide-react';
import { Button, ButtonLink } from '@/components/ui/button';

export default function PublicError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('[civicsense] page error:', error);
  }, [error]);

  return (
    <div className="mx-auto grid min-h-[60vh] max-w-md place-items-center px-5 py-16 text-center">
      <div>
        <div className="mx-auto grid h-11 w-11 place-items-center rounded-xl bg-amber-soft text-amber">
          <TriangleAlert className="h-5 w-5" strokeWidth={1.8} />
        </div>
        <p className="eyebrow mt-5">Something went wrong</p>
        <h1 className="mt-2 text-[22px] font-semibold tracking-[-0.02em] text-ink">这个页面暂时没能加载</h1>
        <p className="mt-2 text-[12.5px] leading-relaxed text-muted">
          可能是数据文件正在写入或服务短暂不可用。可以重试一次，或者先回到地图。
          {error.digest ? (
            <span className="mono mt-2 block text-[10px] text-muted-soft">digest {error.digest}</span>
          ) : null}
        </p>
        <div className="mt-5 flex justify-center gap-2">
          <Button onClick={reset} size="sm">
            <RotateCcw className="h-3.5 w-3.5" />
            重试
          </Button>
          <ButtonLink href="/map" variant="secondary" size="sm">
            打开地图
          </ButtonLink>
        </div>
      </div>
    </div>
  );
}
