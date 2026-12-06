import { AnimatePresence, motion, type Variants } from 'motion/react';
import { useRef, type ReactNode } from 'react';
import { spring } from '@/lib/motion';
import { applyPlannedScroll } from './scrollMemory';

/** 사이드바 메뉴 순서 (위 → 아래) */
const SIDEBAR_ORDER = ['/search', '/', '/notifications', '/messages', '/explore', '/saved', '/shop', '/events', '/new', '/settings'];
/** 휴대폰 바텀 내비게이션 순서 (왼 → 오) */
const BOTTOM_ORDER = ['/', '/explore', '/notifications', '/settings'];

const exitEase = [0.4, 0, 1, 1] as const;

const VARIANTS: Record<'x' | 'y', Variants> = {
  y: {
    initial: (d: number) => ({ opacity: 0, y: 16 * d, filter: 'blur(3px)' }),
    animate: { opacity: 1, y: 0, filter: 'blur(0px)', transitionEnd: { filter: 'none' }, transition: spring.smooth },
    exit: (d: number) => ({ opacity: 0, y: -10 * d, filter: 'blur(2px)', transition: { duration: 0.12, ease: exitEase } }),
  },
  x: {
    initial: (d: number) => ({ opacity: 0, x: 16 * d, filter: 'blur(3px)' }),
    animate: { opacity: 1, x: 0, filter: 'blur(0px)', transitionEnd: { filter: 'none' }, transition: spring.smooth },
    exit: (d: number) => ({ opacity: 0, x: -10 * d, filter: 'blur(2px)', transition: { duration: 0.12, ease: exitEase } }),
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
