import { useId } from 'react';
import { cn } from '@/lib/cn';

/**
 * 입체(3D) 느낌 아이콘: 말랑한 그라데이션 + 위쪽 반사광 + 아래 두께 (그림자는 없음).
 * 색은 index.css 의 .ill3d 변수 (--ill-*) — 테마마다 같은 재질감
 */

/** 포인트 동전 */
export function PointCoin3D({ className }: { className?: string }) {
  const id = useId().replace(/:/g, '');
  return (
    <svg viewBox="4 1.5 40 41.5" aria-hidden className={cn('ill3d inline-block shrink-0', className)}>
      <defs>
        <radialGradient id={`${id}f`} cx="35%" cy="28%" r="80%">
          <stop offset="0" stopColor="var(--ill-gold-hi)" />
          <stop offset="0.55" stopColor="var(--ill-gold)" />
          <stop offset="1" stopColor="var(--ill-gold-lo)" />
        </radialGradient>
        <linearGradient id={`${id}e`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--ill-gold)" />
          <stop offset="1" stopColor="var(--ill-gold-deep)" />
        </linearGradient>
        <linearGradient id={`${id}i`} x1="0.2" y1="0" x2="0.8" y2="1">
          <stop offset="0" stopColor="var(--ill-gold-lo)" />
          <stop offset="1" stopColor="var(--ill-gold-hi)" />
        </linearGradient>
      </defs>
      {/* 두께 */}
      <circle cx="24" cy="23.5" r="19" fill={`url(#${id}e)`} />
      {/* 앞면 */}
      <circle cx="24" cy="21" r="19" fill={`url(#${id}f)`} />
      {/* 안쪽 테 */}
      <circle cx="24" cy="21" r="14.2" fill="none" stroke={`url(#${id}i)`} strokeWidth="2.2" />
      {/* P */}
      <path
        d="M19.6 29V13.6h5.6c3.5 0 5.6 1.9 5.6 4.9s-2.1 4.9-5.6 4.9h-2.3V29z M22.9 20.6h2.1c1.6 0 2.5-.8 2.5-2.1s-.9-2.1-2.5-2.1h-2.1z"
        fill="var(--ill-gold-deep)"
        fillRule="evenodd"
        opacity="0.85"
      />
      {/* 반사광 */}
      <ellipse cx="17" cy="11.5" rx="7" ry="3.6" transform="rotate(-28 17 11.5)" fill="var(--ill-shine)" opacity="0.75" />
      <circle cx="31.5" cy="31" r="1.6" fill="var(--ill-shine)" opacity="0.45" />
    </svg>
  );
}

/** '초기 멤버' 새싹 배지 */
export function SproutBadge3D({ className }: { className?: string }) {
  const id = useId().replace(/:/g, '');
  return (
    <svg viewBox="4 1.5 40 41.5" aria-hidden className={cn('ill3d inline-block shrink-0', className)}>
      <defs>
        <radialGradient id={`${id}b`} cx="35%" cy="25%" r="85%">
          <stop offset="0" stopColor="var(--ill-mint-hi)" />
          <stop offset="0.6" stopColor="var(--ill-mint)" />
          <stop offset="1" stopColor="var(--ill-mint-lo)" />
        </radialGradient>
        <linearGradient id={`${id}l`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="var(--ill-leaf-hi)" />
          <stop offset="1" stopColor="var(--ill-leaf)" />
        </linearGradient>
        <linearGradient id={`${id}r`} x1="1" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--ill-leaf-hi)" />
          <stop offset="1" stopColor="var(--ill-leaf-lo)" />
        </linearGradient>
      </defs>
      {/* 받침 (동그란 배지) */}
      <circle cx="24" cy="23.5" r="19" fill="var(--ill-mint-lo)" />
      <circle cx="24" cy="21" r="19" fill={`url(#${id}b)`} />
      {/* 흙 */}
      <ellipse cx="24" cy="30.5" rx="8.5" ry="3" fill="var(--ill-soil)" />
      {/* 줄기 */}
      <path d="M24 30.5c0-4 .2-7.5 0-10.5" stroke="var(--ill-leaf-lo)" strokeWidth="2.4" strokeLinecap="round" fill="none" />
      {/* 왼쪽 잎 */}
      <path d="M23.6 21.5c-1-5.2-5.2-8.4-11-8 0 5.6 4.4 9.4 11 8z" fill={`url(#${id}l)`} />
      {/* 오른쪽 잎 */}
      <path d="M24.4 19.5c.4-5.8 4.6-9.6 11.2-9.6.2 6.2-4.4 10.6-11.2 9.6z" fill={`url(#${id}r)`} />
      {/* 잎 반사광 */}
      <path d="M15.4 15.2c2 .2 3.8 1.2 5 2.8" stroke="var(--ill-shine)" strokeWidth="1.4" strokeLinecap="round" fill="none" opacity="0.7" />
      <path d="M28.4 13.6c1.6-1 3.2-1.5 5-1.6" stroke="var(--ill-shine)" strokeWidth="1.4" strokeLinecap="round" fill="none" opacity="0.7" />
      {/* 배지 반사광 */}
      <ellipse cx="16" cy="9.6" rx="6.4" ry="2.8" transform="rotate(-28 16 9.6)" fill="var(--ill-shine)" opacity="0.55" />
    </svg>
  );
}
