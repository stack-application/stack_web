import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from '@/app/App';
import { startAuth } from '@/features/auth/session';
import { startPwa } from '@/features/pwa/install';
import '@/styles/index.css';

// 클릭재킹 방지: GitHub Pages 는 X-Frame-Options/frame-ancestors 헤더를 줄 수 없으므로 배포본에서 직접 차단
if (import.meta.env.PROD && window.top !== window.self) {
  document.documentElement.innerHTML = '';
  throw new Error('Stack 은 다른 사이트 안에 삽입될 수 없습니다.');
}

startAuth();
startPwa();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
