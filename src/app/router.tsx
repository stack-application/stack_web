import { createBrowserRouter } from 'react-router';
import { AppShell } from '@/layout/AppShell';
import { AuthCallbackPage } from '@/pages/AuthCallbackPage';
import { ErrorPage } from '@/pages/ErrorPage';
import { LegalPage } from '@/pages/LegalPage';
import { LoginPage } from '@/pages/LoginPage';
import { NotFoundPage } from '@/pages/NotFoundPage';
import { Placeholder } from '@/pages/Placeholder';
import { SettingsPage } from '@/pages/SettingsPage';
import { StackPage } from '@/pages/StackPage';

// GitHub Pages 프로젝트 사이트(/<repo>/) 에서도 동작하도록 base 경로를 basename 으로 사용
const basename = import.meta.env.BASE_URL.replace(/\/$/, '') || '/';

export const router = createBrowserRouter(
  [
    // 로그인 계열: 사이드바 없는 단독 화면
    { path: '/login', element: <LoginPage />, errorElement: <ErrorPage /> },
    { path: '/auth/callback', element: <AuthCallbackPage />, errorElement: <ErrorPage /> },
    { path: '/terms', element: <LegalPage kind="terms" />, errorElement: <ErrorPage /> },
    { path: '/privacy', element: <LegalPage kind="privacy" />, errorElement: <ErrorPage /> },
    {
      path: '/',
      element: <AppShell />,
      errorElement: <ErrorPage />,
      children: [
        {
          index: true,
          element: <Placeholder title="피드" description="가입한 Stack 의 새 글이 여기에 모여요." note="피드는 게시판 단계에서 만들어요." />,
        },
        { path: 'notifications', element: <Placeholder title="알림" note="실시간 알림은 이후 단계에서 만들어요." /> },
        { path: 'explore', element: <Placeholder title="Stack 탐색" description="새로운 Stack 을 찾아보세요." note="Stack 탐색은 Stack 데이터 단계에서 만들어요." /> },
        { path: 'search', element: <Placeholder title="검색" note="검색은 게시판 단계 이후에 만들어요." /> },
        { path: 'new', element: <Placeholder title="Stack 만들기" note="Stack 만들기는 Stack 데이터 단계에서 만들어요." /> },
        { path: 'settings', element: <SettingsPage /> },
        // Stack 화면 (위젯 레이아웃은 이후 단계). 하위 경로도 일단 같은 화면
        { path: 's/:stackSlug/*', element: <StackPage /> },
        // 개발 전용 화면 (배포 빌드에서는 제외)
        ...(import.meta.env.DEV ? [{ path: 'dev/crop', lazy: async () => ({ Component: (await import('@/pages/dev/CropPlayground')).CropPlayground }) }] : []),
        { path: '*', element: <NotFoundPage /> },
      ],
    },
  ],
  { basename },
);
