import { createBrowserRouter } from 'react-router';
import { CreateStackPage } from '@/features/stacks/create/CreateStackPage';
import { ExplorePage } from '@/features/explore/ExplorePage';
import { AdminPage } from '@/features/admin/AdminPage';
import { FeedPage } from '@/features/feed/FeedPage';
import { NotificationsPage } from '@/features/notifications/NotificationsPage';
import { StackSettingsPage } from '@/features/stacks/settings/StackSettingsPage';
import { InvitePage } from '@/pages/InvitePage';
import { AppShell } from '@/layout/AppShell';
import { AuthCallbackPage } from '@/pages/AuthCallbackPage';
import { ErrorPage } from '@/pages/ErrorPage';
import { LegalPage } from '@/pages/LegalPage';
import { LoginPage } from '@/pages/LoginPage';
import { NotFoundPage } from '@/pages/NotFoundPage';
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
        { index: true, element: <FeedPage /> },
        { path: 'notifications', element: <NotificationsPage /> },
        { path: 'explore', element: <ExplorePage /> },
        { path: 'admin', element: <AdminPage /> },
        { path: 'new', element: <CreateStackPage /> },
        { path: 'settings', element: <SettingsPage /> },
        // 메시지 · 친구
        { path: 'messages', lazy: async () => ({ Component: (await import('@/features/messages/MessagesPage')).MessagesPage }) },
        { path: 'messages/:handle', lazy: async () => ({ Component: (await import('@/features/messages/MessagesPage')).MessagesPage }) },
        { path: 'saved', lazy: async () => ({ Component: (await import('@/features/bookmarks/SavedPage')).SavedPage }) },
        { path: 'shop', lazy: async () => ({ Component: (await import('@/features/shop/ShopPage')).ShopPage }) },
        { path: 'events', lazy: async () => ({ Component: (await import('@/features/events/EventsPage')).EventsPage }) },
        { path: 'friends', lazy: async () => ({ Component: (await import('@/features/friends/FriendsPage')).FriendsPage }) },
        // 프로필 (이름 · 사진을 누르면)
        { path: 'u/:handle', lazy: async () => ({ Component: (await import('@/features/profile/ProfilePage')).ProfilePage }) },
        // Stack 첫 화면 (정해진 배치). 하위 경로도 일단 같은 화면
        { path: 's/:stackSlug/settings', element: <StackSettingsPage /> },
        { path: 's/:stackSlug/settings/:section', element: <StackSettingsPage /> },
        { path: 's/:stackSlug/invite/:code', element: <InvitePage /> },
        // 글쓰기 · 글 보기 (에디터가 커서 필요할 때 불러옴)
        { path: 's/:stackSlug/write', lazy: async () => ({ Component: (await import('@/features/posts/WritePage')).WritePage }) },
        { path: 's/:stackSlug/write/:postId', lazy: async () => ({ Component: (await import('@/features/posts/WritePage')).WritePage }) },
        { path: 's/:stackSlug/p/:postId', lazy: async () => ({ Component: (await import('@/features/posts/PostPage')).PostPage }) },
        { path: 's/:stackSlug/*', element: <StackPage /> },
        // 개발 전용 화면 (배포 빌드에서는 제외)
        ...(import.meta.env.DEV
          ? [
              { path: 'dev/crop', lazy: async () => ({ Component: (await import('@/pages/dev/CropPlayground')).CropPlayground }) },
              { path: 'dev/editor', lazy: async () => ({ Component: (await import('@/pages/dev/EditorPlayground')).EditorPlayground }) },
              { path: 'dev/fake-stack', lazy: async () => ({ Component: (await import('@/pages/dev/FakeStackPlayground')).FakeStackPlayground }) },
              { path: 'dev/celebrate', lazy: async () => ({ Component: (await import('@/pages/dev/CelebratePlayground')).CelebratePlayground }) },
            ]
          : []),
        { path: '*', element: <NotFoundPage /> },
      ],
    },
  ],
  { basename },
);
