'use client';

import { useCallback, useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, ImageIcon, X } from 'lucide-react';
import { cn, imageUrl } from '@/lib/utils';

export interface GalleryImage {
  id: string;
  storage_path: string;
}

/**
 * 报告照片展示 + 点击放大。图片来自受控路由 /api/uploads，
 * 不在这里发起任何新的数据请求。
 */
export default function ImageGallery({
  images,
  publicId,
  className,
}: {
  images: GalleryImage[];
  publicId: string;
  className?: string;
}) {
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  const isOpen = openIndex !== null;

  const close = useCallback(() => setOpenIndex(null), []);
  const step = useCallback(
    (delta: number) => {
      setOpenIndex((prev) => {
        if (prev === null) return prev;
        const next = (prev + delta + images.length) % images.length;
        return next;
      });
    },
    [images.length],
  );

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
      if (event.key === 'ArrowLeft') step(-1);
      if (event.key === 'ArrowRight') step(1);
    };
    document.addEventListener('keydown', onKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [isOpen, close, step]);

  if (images.length === 0) {
    return (
      <div className="grid h-[240px] place-items-center bg-paper-deep text-[12px] text-muted">
        <span className="flex items-center gap-2">
          <ImageIcon className="h-4 w-4" />
          该报告没有照片
        </span>
      </div>
    );
  }

  return (
    <>
      <div className={cn(images.length > 1 ? 'grid gap-0.5 bg-line sm:grid-cols-2' : '', className)}>
        {images.map((image, index) => (
          <button
            key={image.id}
            type="button"
            onClick={() => setOpenIndex(index)}
            className="group relative block w-full cursor-zoom-in overflow-hidden bg-paper-deep focus-visible:outline-none"
            aria-label={`放大第 ${index + 1} 张照片`}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={imageUrl(image.storage_path)}
              alt={`${publicId} 现场照片 ${index + 1}`}
              className="h-[300px] w-full object-cover transition-transform duration-500 group-hover:scale-[1.02]"
              loading={index === 0 ? 'eager' : 'lazy'}
            />
            <span className="pointer-events-none absolute bottom-2 right-2 rounded-md bg-ink/70 px-1.5 py-0.5 text-[10px] text-white opacity-0 transition-opacity group-hover:opacity-100">
              点击放大
            </span>
          </button>
        ))}
      </div>

      {isOpen ? (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-ink/90 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="照片查看"
          onClick={close}
        >
          <button
            type="button"
            onClick={close}
            className="absolute right-4 top-4 grid h-10 w-10 place-items-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20"
            aria-label="关闭"
          >
            <X className="h-5 w-5" />
          </button>

          {images.length > 1 ? (
            <>
              <button
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  step(-1);
                }}
                className="absolute left-3 grid h-10 w-10 place-items-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20"
                aria-label="上一张"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
              <button
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  step(1);
                }}
                className="absolute right-3 grid h-10 w-10 place-items-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20"
                aria-label="下一张"
              >
                <ChevronRight className="h-5 w-5" />
              </button>
            </>
          ) : null}

          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={imageUrl(images[openIndex].storage_path)}
            alt={`${publicId} 现场照片 ${openIndex + 1}`}
            className="max-h-[86vh] max-w-[92vw] rounded-lg object-contain shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          />

          <p className="absolute bottom-4 left-1/2 -translate-x-1/2 rounded-full bg-white/10 px-3 py-1 font-mono text-[10.5px] text-white/80">
            {openIndex + 1} / {images.length} · {publicId}
          </p>
        </div>
      ) : null}
    </>
  );
}
