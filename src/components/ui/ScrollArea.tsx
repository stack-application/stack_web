import { motion } from 'motion/react';
import { forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type HTMLAttributes, type ReactNode } from 'react';
import { cn } from '@/lib/cn';

/**
 * 스크롤바가 자리를 차지하지 않는 세로 스크롤 영역 (본문 · 사이드바 · 대화상자 · 메뉴 등 모든 스크롤에 씀).
 * 기본 스크롤바는 숨기고, 내용 위에 얇은 막대를 겹쳐 그린다 (올리거나 스크롤할 때만 보임, 끌어서 이동 가능).
 * → 스크롤이 생기거나 없어져도 내용 폭이 바뀌지 않음 (레이아웃이 뒤틀리지 않게)
 *
 * outerClassName: 바깥(크기 · flex · 최대 높이), className: 안쪽 스크롤 영역(여백 등)
 * ref 는 안쪽 스크롤 영역. as="main" 이면 안쪽이 <main>. layoutScroll: 안쪽에서 레이아웃 애니메이션을 쓸 때
 */
export const ScrollArea = forwardRef<
  HTMLDivElement,
  {
    className?: string;
    outerClassName?: string;
    children: ReactNode;
    as?: 'div' | 'main';
    layoutScroll?: boolean;
    /** 끝까지 스크롤했을 때 바깥(페이지)까지 이어서 밀지 않음. 본문처럼 맨 바깥 스크롤이면 false */
    contain?: boolean;
  } & Omit<HTMLAttributes<HTMLDivElement>, 'className' | 'children' | 'onDrag' | 'onDragStart' | 'onDragEnd' | 'onAnimationStart'>
>(function ScrollArea({ className, outerClassName, children, as = 'div', layoutScroll, contain = true, onScroll: onScrollProp, ...rest }, forwarded) {
  const ref = useRef<HTMLDivElement>(null);
  useImperativeHandle(forwarded, () => ref.current!, []);
  // 막대 길이만 상태로 (바뀔 때만 다시 그림). 위치 · 보이기는 스크롤마다 바뀌므로 DOM 에 바로 (스크롤 중 다시 그리지 않음)
  const [barHeight, setBarHeight] = useState(0);
  const barRef = useRef<HTMLDivElement>(null);
  const top = useRef(0);
  const idle = useRef<number | undefined>(undefined);
  const active = useRef(false);

  const place = () => {
    if (barRef.current) barRef.current.style.transform = `translateY(${top.current}px)`;
  };
  const measure = () => {
    const el = ref.current;
    if (!el) return;
    const { scrollTop, scrollHeight, clientHeight } = el;
    if (scrollHeight <= clientHeight + 1) return setBarHeight(0);
    const height = Math.max(28, (clientHeight * clientHeight) / scrollHeight);
    top.current = (scrollTop / (scrollHeight - clientHeight)) * (clientHeight - height);
    // 같으면 그대로 (다시 그리지 않게)
    setBarHeight((h) => (Math.abs(h - height) < 0.5 ? h : height));
    place();
  };
  // 막대가 새로 생기면 지금 위치에
  useLayoutEffect(place, [barHeight]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    measure();
    let raf = 0;
    const soon = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(measure);
    };
    const ro = new ResizeObserver(soon);
    ro.observe(el);
    // 내용 높이가 바뀌어도 (펼치기 · 목록 추가)
    const watch = () => [...el.children].forEach((c) => ro.observe(c));
    watch();
    const mo = new MutationObserver(() => {
      watch();
      soon();
    });
    mo.observe(el, { childList: true, subtree: true });
    return () => {
      ro.disconnect();
      mo.disconnect();
      cancelAnimationFrame(raf);
      window.clearTimeout(idle.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const setActive = (on: boolean) => {
    if (active.current === on) return;
    active.current = on;
    if (barRef.current) barRef.current.dataset.active = String(on);
  };
  const onScroll = (e: React.UIEvent<HTMLDivElement>) => {
    measure();
    setActive(true);
    window.clearTimeout(idle.current);
    idle.current = window.setTimeout(() => setActive(false), 800);
    onScrollProp?.(e);
  };

  // 막대를 끌면 그만큼 스크롤
  const drag = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = ref.current;
    if (!el) return;
    e.preventDefault();
    const startY = e.clientY;
    const startTop = el.scrollTop;
    const ratio = (el.scrollHeight - el.clientHeight) / Math.max(1, el.clientHeight - barHeight);
    const target = e.currentTarget;
    target.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => (el.scrollTop = startTop + (ev.clientY - startY) * ratio);
    const up = () => {
      target.removeEventListener('pointermove', move);
      target.removeEventListener('pointerup', up);
      target.removeEventListener('pointercancel', up);
    };
    target.addEventListener('pointermove', move);
    target.addEventListener('pointerup', up);
    target.addEventListener('pointercancel', up);
  };

  const Inner = as === 'main' ? motion.main : motion.div;
  return (
    <div className={cn('group/scroll relative flex min-h-0 flex-col', outerClassName)}>
      <Inner
        ref={ref}
        layoutScroll={layoutScroll}
        onScroll={onScroll}
        className={cn('no-scrollbar min-h-0 flex-1 overflow-x-hidden overflow-y-auto', contain && 'overscroll-contain', className)}
        {...rest}
      >
        {children}
      </Inner>
      {barHeight > 0 && (
        <div
          ref={barRef}
          aria-hidden
          onPointerDown={drag}
          data-active={active.current}
          className="absolute top-0 right-0 z-[5] w-2.5 cursor-default touch-none py-0.5 opacity-0 transition-opacity duration-200 group-hover/scroll:opacity-100 data-[active=true]:opacity-100"
          style={{ height: barHeight, transform: `translateY(${top.current}px)` }}
        >
          <div className="mx-auto h-full w-1 rounded-full bg-border-strong transition-[width] duration-150 hover:w-1.5" />
        </div>
      )}
    </div>
  );
});
