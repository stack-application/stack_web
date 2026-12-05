import { useEffect } from 'react';
import { useNavigate } from 'react-router';

export { useNotificationsRealtime } from './api';

/** 기기 알림을 눌렀을 때 이미 열린 창이면: 새로고침 없이 그 화면으로 (서비스 워커가 알려 줌) */
export function usePushOpen() {
  const navigate = useNavigate();
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    const onMessage = (e: MessageEvent) => {
      const d = e.data as { type?: unknown; path?: unknown } | null;
      if (d?.type !== 'stack-open' || typeof d.path !== 'string' || !/^[A-Za-z0-9/_-]{0,200}$/.test(d.path)) return;
      navigate(`/${d.path}`);
    };
    navigator.serviceWorker.addEventListener('message', onMessage);
    return () => navigator.serviceWorker.removeEventListener('message', onMessage);
  }, [navigate]);
}
