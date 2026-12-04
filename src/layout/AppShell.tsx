import { AnimatePresence, LayoutGroup, motion, type Variants } from 'motion/react';
import { useEffect, useRef } from 'react';
import { useLocation, useMatch, useNavigate, useOutlet } from 'react-router';
import { ConsentScreen, needsConsent } from '@/features/auth/ConsentScreen';
import { DeletionPendingScreen } from '@/features/auth/DeletionPendingScreen';
import { useAuth } from '@/features/auth/session';
import { useMe, useMeRealtime } from '@/features/auth/useMe';
import { useHotkey } from '@/hooks/useHotkey';
import { useIsDesktop, useIsPhone } from '@/hooks/useMediaQuery';
import { spring } from '@/lib/motion';
import { useDrawer, useLastAppPath, usePeek, useSidebar } from '@/stores/ui';
import { BottomNav } from './BottomNav';
import { useIntro } from './intro';
import { IntroReveal } from './IntroReveal';
import { DockedSidebar, FlyoutSidebar, PeekSidebar } from './DesktopSidebar';
import { MobileDrawer } from './MobileDrawer';
import { PageTransition } from './PageTransition';
import { StackHeader, TopBar } from './TopBar';

/**
 * 일반 ↔ Stack 전환. custom = 방향 (1: Stack 으로 들어감, -1: 나옴, 0: Stack 끼리 이동)
 * 들어갈 때: 일반 화면은 살짝 작아지며 흐려지고, Stack 화면은 살짝 크게 시작해 제자리로 (안으로 들어가는 느낌)
 */
const areaVariants: Variants = {
  initial: (d: number) => ({ opacity: 0, scale: d > 0 ? 1.02 : d < 0 ? 0.98 : 1, filter: 'blur(6px)' }),
  animate: { opacity: 1, scale: 1, filter: 'blur(0px)' },
  exit: (d: number) => ({ opacity: 0, scale: d > 0 ? 0.98 : d < 0 ? 1.02 : 1, filter: 'blur(6px)', transition: { duration: 0.22 } }),
};

const headerVariants: Variants = {
  initial: (d: number) => ({ opacity: 0, y: d >= 0 ? 6 : -6 }),
  animate: { opacity: 1, y: 0 },
  exit: (d: number) => ({ opacity: 0, y: d >= 0 ? -6 : 6, transition: { duration: 0.16 } }),
};

/**
 * 앱 공통 틀.
 * - 일반 화면: 왼쪽 사이드바 + 상단 바 + 페이지
 * - Stack 안: 사이드바는 통째로 숨기고, 얇은 헤더 + Stack 화면만
 */
export function AppShell() {
  const isDesktop = useIsDesktop();
  const isPhone = useIsPhone();
  const { pathname } = useLocation();
  const stackSlug = useMatch('/s/:stackSlug/*')?.params.stackSlug;
  const inStack = !!stackSlug;

  const collapsed = useSidebar((s) => s.collapsed);
  const toggleCollapsed = useSidebar((s) => s.toggleCollapsed);
  const hidePeek = usePeek((s) => s.hide);
  const drawer = useDrawer();
  const setLastAppPath = useLastAppPath((s) => s.set);
  const navigate = useNavigate();
  const outlet = useOutlet();
  const me = useMe();

  // 전환 방향: 화면 구역(일반 / 각 Stack)이 바뀔 때만 정하고, 전환이 끝날 때까지 유지
  const area = stackSlug ? `stack:${stackSlug}` : 'app';
  // 들어온 곳의 사이드바와 같은 layoutId 공간을 써야 Stack 아이콘이 이어서 날아간다.
  // 떠 있던 사이드바는 이동하자마자 닫히므로, 구역이 바뀌는 순간의 값으로 고정한다.
  const peekOpen = usePeek((s) => s.open);
  const currentScope = isPhone ? 'drawer' : isDesktop ? (collapsed ? 'peek' : 'docked') : peekOpen ? 'flyout' : 'docked';
  const transition = useRef({ area, inStack, direction: 0, scope: currentScope });
  if (transition.current.area !== area) {
    const from = transition.current.inStack;
    transition.current = { area, inStack, direction: from === inStack ? 0 : inStack ? 1 : -1, scope: currentScope };
  }
  const direction = transition.current.direction;
  const layoutScope = transition.current.scope;

  useMeRealtime();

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
    { enabled: !inStack },
  );
  // Ctrl(⌘) + K : 검색
  useHotkey('KeyK', () => navigate('/search'), { enabled: !inStack });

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
      {isPhone ? (
        // 휴대폰: 바텀 내비게이션 + (Stack 탭으로 여는) 서랍
        !inStack && <MobileDrawer />
      ) : isDesktop ? (
        <>
          <DockedSidebar hidden={inStack} />
          {collapsed && !inStack && <PeekSidebar />}
        </>
      ) : (
        // 태블릿: 얇은 사이드바 고정 + 옆에 띄워 보는 전체 사이드바
        <>
          <DockedSidebar hidden={inStack} forceSlim />
          {!inStack && <FlyoutSidebar />}
        </>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <motion.div
          className="relative shrink-0"
        >
          <AnimatePresence mode="popLayout" initial={false} custom={direction}>
            <motion.div
              key={stackSlug ? 'stack' : 'app'}
              custom={direction}
              variants={headerVariants}
              initial="initial"
              animate="animate"
              exit="exit"
              transition={spring.smooth}
            >
              {stackSlug ? (
                <LayoutGroup id={layoutScope}>
                  <StackHeader slug={stackSlug} />
                </LayoutGroup>
              ) : (
                <TopBar />
              )}
            </motion.div>
          </AnimatePresence>
        </motion.div>
        <motion.main
          id="main" tabIndex={-1} className="scroll-thin relative min-h-0 flex-1 overflow-x-hidden overflow-y-auto outline-none">
          <AnimatePresence mode="popLayout" initial={false} custom={direction}>
            <motion.div
              key={area}
              custom={direction}
              variants={areaVariants}
              initial="initial"
              animate="animate"
              exit="exit"
              transition={spring.gentle}
              className="relative min-h-full origin-top"
            >
              <PageTransition pathname={pathname} axis={isPhone ? 'x' : 'y'}>
                {outlet}
              </PageTransition>
            </motion.div>
          </AnimatePresence>
        </motion.main>
        <AnimatePresence initial={false}>
          {isPhone && !inStack && (
            <motion.div
              key="bottom-nav"
              initial={{ y: '100%', opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: '100%', opacity: 0 }}
              transition={spring.smooth}
            >
              <BottomNav />
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </IntroReveal>
  );
}
