'use client';

import { useEffect, useState } from 'react';
import { formatDateTime, formatRelative } from '@/lib/utils';

/**
 * 相对时间（如「3 小时前」）在服务端与客户端渲染时必然不同步，
 * 直接渲染会触发 hydration mismatch。
 *
 * 策略：首次渲染（服务端 + 客户端 hydration）统一输出绝对时间，
 * 挂载后再切换为相对时间，并每分钟刷新一次。
 */
export default function RelativeTime({
  value,
  className,
  title,
}: {
  value: string | Date;
  className?: string;
  title?: string;
}) {
  const [text, setText] = useState(() => formatDateTime(value));

  useEffect(() => {
    const update = () => setText(formatRelative(value));
    update();
    const timer = setInterval(update, 60_000);
    return () => clearInterval(timer);
  }, [value]);

  return (
    <time className={className} dateTime={typeof value === 'string' ? value : value.toISOString()} title={title}>
      {text}
    </time>
  );
}
