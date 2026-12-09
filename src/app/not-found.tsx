import { Compass, MapPin } from 'lucide-react';
import { ButtonLink } from '@/components/ui/button';

export default function NotFound() {
  return (
    <div className="grid min-h-dvh place-items-center px-5">
      <div className="w-full max-w-md text-center">
        <div className="mx-auto grid h-12 w-12 place-items-center rounded-xl bg-ink text-paper">
          <Compass className="h-6 w-6" strokeWidth={1.6} />
        </div>
        <p className="eyebrow mt-6">404 · not found</p>
        <h1 className="mt-2 text-[24px] font-semibold tracking-[-0.02em] text-ink">
          这条记录不在图上
        </h1>
        <p className="mt-2 text-[13px] leading-relaxed text-muted">
          报告编号可能不正确，或者记录已被删除。你可以回到地图查看当前公开的点位。
        </p>
        <div className="mt-6 flex justify-center gap-2">
          <ButtonLink href="/map">
            <MapPin className="h-4 w-4" />
            打开问题地图
          </ButtonLink>
          <ButtonLink href="/" variant="secondary">
            返回首页
          </ButtonLink>
        </div>

      </div>
    </div>
  );
}


