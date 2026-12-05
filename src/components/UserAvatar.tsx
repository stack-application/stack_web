import { useState } from 'react';
import { cn } from '@/lib/cn';

/** 사용자 프로필 사진 (없거나 못 불러오면 이름 첫 글자) */
export function UserAvatar({ name, url, className }: { name: string; url: string | null; className?: string }) {
  const [failed, setFailed] = useState(false);
  return (
    <span className={cn('relative grid shrink-0 place-items-center overflow-hidden rounded-full bg-accent-soft font-semibold text-accent select-none', className)}>
      {url && !failed ? (
        <img
          src={url}
          alt=""
          referrerPolicy="no-referrer"
          decoding="async"
          draggable={false}
          onError={() => setFailed(true)}
          className="size-full object-cover"
        />
      ) : (
        <span aria-hidden>{[...name][0] ?? '?'}</span>
      )}
    </span>
  );
}
