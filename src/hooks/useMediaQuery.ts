import { useSyncExternalStore } from 'react';

export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia(query);
      mq.addEventListener('change', cb);
      return () => mq.removeEventListener('change', cb);
    },
    () => window.matchMedia(query).matches,
  );
}

/** lg(1024px) 이상 = 사이드바 고정, 미만 = 서랍 */
export const useIsDesktop = () => useMediaQuery('(min-width: 1024px)');

/** 768px 미만 = 휴대폰 (바텀 내비게이션) */
export const useIsPhone = () => useMediaQuery('(max-width: 767px)');
