import { QueryClient } from '@tanstack/react-query';

/**
 * 서버 데이터 캐시. 실시간(Realtime) 이벤트가 오면 해당 쿼리를 갱신/무효화하는 방식으로
 * 새로고침 없이 모든 화면이 최신 상태를 유지하도록 한다.
 */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      gcTime: 5 * 60_000,
      retry: (count, err) => count < 2 && !(err instanceof Error && /40[134]/.test(err.message)),
      refetchOnWindowFocus: true,
    },
  },
});
