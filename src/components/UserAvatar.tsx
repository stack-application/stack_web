import { useState } from 'react';
import { FRAME_CLASS } from '@/features/looks/catalog';
import { useLooks } from '@/features/looks/looks';
import { cn } from '@/lib/cn';

/**
 * 사용자 프로필 사진 (없거나 못 불러오면 이름 첫 글자).
 * userId 를 주면 그 사람이 상점에서 고른 테두리를 함께 (테두리 굵기는 글자 크기(em) 에 맞춰 사진 크기를 따라감)
 */
export function UserAvatar({
  name,
  url,
  className,
  userId,
  frame: forced,
}: {
  name: string;
  url: string | null;
  className?: string;
  userId?: string | null;
  /** 테두리를 직접 (상점 미리 보기). undefined 면 userId 의 것 */
  frame?: string | null;
}) {
  const [failed, setFailed] = useState(false);
  const own = useLooks(forced === undefined ? userId : null).frame;
  const frame = forced === undefined ? own : forced;
  const frameClass = frame ? FRAME_CLASS[frame] : undefined;
  const face = (extra?: string) => (
    <span className={cn('relative grid shrink-0 place-items-center overflow-hidden rounded-full bg-accent-soft font-semibold text-accent select-none', extra)}>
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
  if (!frameClass) return face(className);
  // 테두리: 바깥 칸이 크기 · 여백을 갖고, 안쪽 사진이 꽉 참 (테두리는 바깥 칸의 ::before)
  return <span className={cn('avatar-frame relative grid shrink-0 rounded-full', frameClass, className)}>{face('size-full')}</span>;
}
