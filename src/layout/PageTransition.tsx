import { AnimatePresence, motion, type Variants } from 'motion/react';
import { useRef, type ReactNode } from 'react';
import { spring } from '@/lib/motion';
import { applyPlannedScroll } from './scrollMemory';

/** 사이드바 메뉴 순서 (위 → 아래) */
const SIDEBAR_ORDER = ['/search', '/', '/notifications', '/messages', '/explore', '/saved', '/shop', '/events', '/new', '/settings'];
/** 휴대폰 바텀 내비게이션 순서 (왼 → 오) */
const BOTTOM_ORDER = ['/', '/explore', '/notifications', '/settings'];

const exitEase = [0.4, 0, 1, 1] as const;

/**
 * 화면 전체가 움직이므로 성능을 우선:
 * - x · y 대신 transform 글자로 → 브라우저 합성(GPU)에서 돌아 새 화면을 그리느라 바빠도 끊기지 않음
 * - 흐림(blur) 없음 (화면 전체를 흐리면 휴대폰 GPU 가 프레임마다 큰 그림을 다시 흐림)
 * - 끝나면 transform 을 none 으로 (남아 있으면 안쪽 fixed 요소의 기준이 바뀜)
 *   → 나갈 때는 시작 값을 꼭 적는다 (없으면 'none' 에서 시작해 scale(0) 처럼 엉뚱한 곳에서 출발)
 */
const VARIANTS: Record<'x' | 'y', Variants> = {
  y: {
    initial: (d: number) => ({ opacity: 0, transform: `translateY(${16 * d}px)` }),
    animate: { opacity: 1, transform: 'translateY(0px)', transitionEnd: { transform: 'none' }, transition: spring.smooth },
    exit: (d: number) => ({ opacity: 0, transform: ['translateY(0px)', `translateY(${-10 * d}px)`], transition: { duration: 0.12, ease: exitEase } }),
  },
  x: {
    initial: (d: number) => ({ opacity: 0, transform: `translateX(${16 * d}px)` }),
    animate: { opacity: 1, transform: 'translateX(0px)', transitionEnd: { transform: 'none' }, transition: spring.smooth },
    exit: (d: number) => ({ opacity: 0, transform: ['translateX(0px)', `translateX(${-10 * d}px)`], transition: { duration: 0.12, ease: exitEase } }),
  },
};

/**
 * 메뉴(페이지) 전환. 들어오는 방향이 메뉴 순서를 따른다.
 * - 사이드바: 아래 메뉴로 가면 아래에서, 위 메뉴로 가면 위에서 (axis y)
 * - 휴대폰 바텀 내비: 오른쪽 탭이면 오른쪽에서, 왼쪽 탭이면 왼쪽에서 (axis x)
 */
export function PageTransition({ pathname, axis, children }: { pathname: string; axis: 'x' | 'y'; children: ReactNode }) {
  const state = useRef({ path: pathname, dir: 1 });
  if (state.current.path !== pathname) {
    const order = axis === 'x' ? BOTTOM_ORDER : SIDEBAR_ORDER;
    const a = order.indexOf(state.current.path);
    const b = order.indexOf(pathname);
    state.current = { path: pathname, dir: a < 0 || b < 0 ? 1 : Math.sign(b - a) || 1 };
  }
  const dir = state.current.dir;

  // 나가는 화면은 보던 스크롤 위치 그대로 빠지고, 다 빠진 뒤(화면이 비어 있을 때) 스크롤을 옮김 (새 페이지는 맨 위, 뒤로 가면 보던 자리 — scrollMemory)
  // → 애니메이션 도중에 스크롤이 튀지 않는다
  return (
    <AnimatePresence
      mode="wait"
      initial={false}
      custom={dir}
      onExitComplete={applyPlannedScroll}
    >
      <motion.div
        key={pathname}
        custom={dir}
        variants={VARIANTS[axis]}
        initial="initial"
        animate="animate"
        exit="exit"
        className="flex min-h-full flex-1 flex-col"
      >
        {children}
      </motion.div>
    </AnimatePresence>
  );
}
