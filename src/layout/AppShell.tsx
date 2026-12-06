import { AnimatePresence, motion, type Variants } from 'motion/react';
import { ScrollArea } from '@/components/ui/ScrollArea';
import { useEffect, useRef } from 'react';
import { useLocation, useMatch, useOutlet } from 'react-router';
import { ConsentScreen, needsConsent } from '@/features/auth/ConsentScreen';
import { DeletionPendingScreen } from '@/features/auth/DeletionPendingScreen';
import { useAuth } from '@/features/auth/session';
import { useMe, useMeRealtime } from '@/features/auth/useMe';
import { SearchPalette, useSearchPalette } from '@/features/search/SearchPalette';
import { useMyStacks, useMyStacksRealtime, useStackBadgesRealtime } from '@/features/stacks/queries';
import { useNotificationsRealtime, usePushOpen, usePushSync } from '@/features/notifications/hooks';
import { useMessagesRealtime } from '@/features/messages/api';
import { useFriendsRealtime } from '@/features/friends/api';
import { SuspensionBanner } from '@/features/reports/SuspensionBanner';
import { useHotkey } from '@/hooks/useHotkey';
import { useIsDesktop, useIsPhone } from '@/hooks/useMediaQuery';
import { spring } from '@/lib/motion';
import { useDrawer, useLastAppPath, usePeek, useSidebar } from '@/stores/ui';
import { BottomNav } from './BottomNav';
import { useIntro } from './intro';
import { IntroReveal } from './IntroReveal';
import { InstallAsk } from '@/features/pwa/InstallAsk';
import { InAppNotices } from '@/features/notifications/InAppNotices';
import { useDailyCheckIn } from '@/features/shop/api';
import { DockedSidebar, FlyoutSidebar, PeekSidebar } from './DesktopSidebar';
import { MobileDrawer } from './MobileDrawer';
import { PageTransition } from './PageTransition';
import { useScrollMemory } from './scrollMemory';
import { StackPickNavigator } from './sidebar/StackPanel';
import { FocusHeader, SidebarExpandButton, StackTopBar, TopBar } from './TopBar';

/**
 * 일반 ↔ Stack 전환. custom = 방향 (1: Stack 으로 들어감, -1: 나옴, 0: Stack 끼리 이동)
 * 들어갈 때: 일반 화면은 살짝 작아지며 흐려지고, Stack 화면은 살짝 크게 시작해 제자리로 (안으로 들어가는 느낌)
 */
// 화면 전체 전환은 transform 글자 · 투명도만 (나갈 때는 시작 값을 적음 — 끝난 뒤 none 이라 안 적으면 scale(0) 에서 출발) (브라우저 합성에서 돌아 끊기지 않음 · 흐림 없음 — PageTransition 참고)
const areaVariants: Variants = {
  initial: (d: number) => ({ opacity: 0, transform: `scale(${d > 0 ? 1.02 : d < 0 ? 0.98 : 1})` }),
  animate: { opacity: 1, transform: 'scale(1)', transitionEnd: { transform: 'none' } },
  exit: (d: number) => ({ opacity: 0, transform: ['scale(1)', `scale(${d > 0 ? 0.98 : d < 0 ? 1.02 : 1})`], transition: { duration: 0.22 } }),
};

const headerVariants: Variants = {
  initial: (d: number) => ({ opacity: 0, transform: `translateY(${d >= 0 ? 6 : -6}px)` }),
  animate: { opacity: 1, transform: 'translateY(0px)', transitionEnd: { transform: 'none' } },
  exit: (d: number) => ({ opacity: 0, transform: ['translateY(0px)', `translateY(${d >= 0 ? -6 : 6}px)`], transition: { duration: 0.16 } }),
};

/**
 * 앱 공통 틀.
 * - 일반 화면: 왼쪽 사이드바 + 페이지 (상단 바는 휴대폰만)
 * - Stack 안: 같은 사이드바(내용은 Stack 메뉴) + Stack 화면. 휴대폰은 Stack 상단 바(나가기 · 이름 · 글 검색)
 * - Stack 만들기: 사이드바 없이 얇은 헤더만
 */
export function AppShell() {
  const isDesktop = useIsDesktop();
  const isPhone = useIsPhone();
  const { pathname } = useLocation();
  const stackSlug = useMatch('/s/:stackSlug/*')?.params.stackSlug;
  // 집중 화면: Stack 안 · Stack 만들기 → 사이드바·바텀 내비 없이 얇은 헤더만
  const focusTitle = pathname === '/new' ? 'Stack 만들기' : null;
  const inStack = !!stackSlug || !!focusTitle;

  const collapsed = useSidebar((s) => s.collapsed);
  const toggleCollapsed = useSidebar((s) => s.toggleCollapsed);
  const hidePeek = usePeek((s) => s.hide);
  const drawer = useDrawer();
  const setLastAppPath = useLastAppPath((s) => s.set);
  const outlet = useOutlet();
  const me = useMe();

  // 전환 방향: 화면 구역(일반 / 각 Stack)이 바뀔 때만 정하고, 전환이 끝날 때까지 유지
  const area = stackSlug ? `stack:${stackSlug}` : focusTitle ? `focus:${pathname}` : 'app';
  const transition = useRef({ area, inStack, direction: 0 });
  if (transition.current.area !== area) {
    const from = transition.current.inStack;
    transition.current = { area, inStack, direction: from === inStack ? 0 : inStack ? 1 : -1 };
  }
  const direction = transition.current.direction;
  // 전환이 도는 페이지 단위 (설정 안 탭 · 대화 바꾸기는 한 페이지로)
  const pagePath = pathname.replace(/^(\/s\/[^/]+\/settings)\/.*$/, '$1').replace(/^\/messages\/.*$/, '/messages');
  // 본문 스크롤은 페이지마다 따로 (새 페이지는 맨 위, 뒤로 가면 보던 자리)
  useScrollMemory(`${area}|${pagePath}`, area);

  useMeRealtime();
  // 오늘 처음 열면 출석 포인트
  useDailyCheckIn();
  useMyStacksRealtime();
  useStackBadgesRealtime((useMyStacks().data ?? []).map((s) => s.id));
  useNotificationsRealtime();
  usePushSync();
  useMessagesRealtime();
  useFriendsRealtime();
  usePushOpen();

  // 로그인/첫 동의 직후 한 번: 실제 화면이 처음 그려질 때 펼침 연출
  const introPending = useIntro((s) => s.pending);
  const introLogo = useIntro((s) => s.logo);
  const sessionExists = useAuth((s) => !!s.session);
  const gated = !!me.data && (!!me.data.deletionScheduledFor || needsConsent(me.data));
  const intro = introPending && !gated && !(sessionExists && me.isPending);
  useEffect(() => {
    if (!intro) return;
    const t = window.setTimeout(() => useIntro.getState().done(), 900);
    return () => window.clearTimeout(t);
  }, [intro]);

  // Stack 밖에 있을 때의 경로를 기억 → Stack 에서 "나가기" 하면 돌아갈 곳
  useEffect(() => {
    if (!inStack) setLastAppPath(pathname);
  }, [inStack, pathname, setLastAppPath]);

  // Ctrl(⌘) + \ : 사이드바 접기/펼치기 (모바일에서는 서랍). Stack 안에서는 사이드바가 없으므로 끔
  useHotkey(
    'Backslash',
    () => {
      if (isDesktop) {
        hidePeek();
        toggleCollapsed();
      } else if (isPhone) drawer.setOpen(!drawer.open);
    },
    { enabled: !focusTitle },
  );
  // Ctrl(⌘) + K : 검색
  // Ctrl(⌘) + K : 검색 팝업 (어디서든)
  useHotkey('KeyK', () => useSearchPalette.getState().setOpen(!useSearchPalette.getState().open));

  // 탈퇴 대기 중인 계정: 앱 대신 복구 화면만
  if (me.data?.deletionScheduledFor) return <DeletionPendingScreen me={me.data} />;
  // 약관에 동의하기 전(또는 약관 개정 후 재동의 전): 동의 화면만
  if (me.data && needsConsent(me.data)) return <ConsentScreen me={me.data} />;

  // 로그인 직후: 로고가 자리잡은 뒤 화면 전체가 부드럽게 나타남
  return (
    <IntroReveal active={intro} logo={introLogo} className="flex h-dvh overflow-hidden bg-bg text-text">
      <a
        href="#main"
        className="fixed top-2 left-2 z-[200] -translate-y-16 rounded-lg bg-accent px-3 py-2 text-sm font-medium text-on-accent transition-transform focus:translate-y-0"
      >
        본문으로 건너뛰기
      </a>
      {/* Stack 안에서도 같은 사이드바 (내용만 Stack 메뉴로). Stack 만들기 같은 집중 화면에서만 숨김 */}
      {isPhone ? (
        // 휴대폰: 바텀 내비게이션 + (Stack 탭으로 여는) 서랍
        !focusTitle && <MobileDrawer />
      ) : isDesktop ? (
        <>
          <DockedSidebar hidden={!!focusTitle} />
          {collapsed && !focusTitle && <PeekSidebar />}
        </>
      ) : (
        // 태블릿: 얇은 사이드바 고정 + 옆에 띄워 보는 전체 사이드바
        <>
          <DockedSidebar hidden={!!focusTitle} forceSlim />
          {!focusTitle && <FlyoutSidebar />}
        </>
      )}
      <div className="relative flex min-w-0 flex-1 flex-col">
        <motion.div className="relative shrink-0">
          {/* 헤더는 휴대폰 · 집중 화면만 (데스크톱 · 태블릿은 사이드바가 이름 · 나가기 · 검색을 맡음) */}
          <AnimatePresence mode="popLayout" initial={false} custom={direction}>
            {(isPhone || !!focusTitle) && (
              <motion.div
                key={focusTitle ? 'focus' : stackSlug ? `stack:${stackSlug}` : 'app'}
                custom={direction}
                variants={headerVariants}
                initial="initial"
                animate="animate"
                exit="exit"
                transition={spring.smooth}
              >
                {focusTitle ? <FocusHeader title={focusTitle} /> : stackSlug ? <StackTopBar /> : <TopBar />}
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>
        <SidebarExpandButton hidden={!!focusTitle} />
        {/* 본문 스크롤: 막대가 자리를 차지하지 않음 (스크롤이 생기거나 없어져도 폭이 그대로) */}
        <ScrollArea as="main" id="main" tabIndex={-1} contain={false} outerClassName="flex-1" className="relative outline-none">
          <SuspensionBanner />
          <AnimatePresence mode="popLayout" initial={false} custom={direction}>
            <motion.div
              key={area}
              custom={direction}
              variants={areaVariants}
              initial="initial"
              animate="animate"
              exit="exit"
              transition={spring.gentle}
              className="relative flex min-h-full origin-top flex-col"
              data-area={area}
            >
              <PageTransition pathname={pagePath} axis={isPhone ? 'x' : 'y'}>
                {outlet}
              </PageTransition>
            </motion.div>
          </AnimatePresence>
        </ScrollArea>
        <AnimatePresence initial={false}>
          {isPhone && !focusTitle && (
            <motion.div
              key="bottom-nav"
              initial={{ transform: 'translateY(100%)', opacity: 0 }}
              animate={{ transform: 'translateY(0%)', opacity: 1, transitionEnd: { transform: 'none' } }}
              exit={{ transform: ['translateY(0%)', 'translateY(100%)'], opacity: 0 }}
              transition={spring.smooth}
            >
              <BottomNav />
            </motion.div>
          )}
        </AnimatePresence>
      </div>
      <SearchPalette />
      {/* 처음 들어왔을 때 한 번: 앱으로 설치할지 */}
      <InstallAsk />
      {/* 보고 있을 때 온 새 알림: 화면 위에 잠깐 */}
      <InAppNotices />
      {stackSlug && <StackPickNavigator />}
    </IntroReveal>
  );
}
