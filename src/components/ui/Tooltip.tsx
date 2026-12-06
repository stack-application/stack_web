import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { spring } from '@/lib/motion';
import { cn } from '@/lib/cn';
import { Layer } from './Layer';

type Side = 'right' | 'bottom' | 'top';

// 툴팁 하나가 닫힌 직후 다른 툴팁은 지연 없이 바로 뜬다 (레일 아이콘을 훑을 때 자연스럽게)
let lastHiddenAt = 0;

export function Tooltip({
  label,
  side = 'right',
  shortcut,
  disabled,
  className,
  children,
}: {
  label: ReactNode;
  side?: Side;
  shortcut?: string;
  disabled?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const [rect, setRect] = useState<DOMRect | null>(null);
  // 툴팁 폭 (화면 밖으로 나가지 않게 가로 위치를 맞출 때) — 그리기 전에 재서 잘린 모습이 보이지 않음
  const tip = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    if (rect && tip.current) setWidth(tip.current.offsetWidth);
  }, [rect, label]);

  const show = () => {
    if (disabled || !ref.current) return;
    window.clearTimeout(timer.current);
    const warm = performance.now() - lastHiddenAt < 500;
    timer.current = window.setTimeout(() => ref.current && setRect(ref.current.getBoundingClientRect()), warm ? 0 : 400);
  };
  const hide = () => {
    window.clearTimeout(timer.current);
    setRect((r) => {
      if (r) lastHiddenAt = performance.now();
      return null;
    });
  };

  useEffect(() => () => window.clearTimeout(timer.current), []);
  useEffect(() => {
    if (!rect) return;
    window.addEventListener('scroll', hide, true);
    return () => window.removeEventListener('scroll', hide, true);
  }, [rect]);

  // 화면 양옆 8px 안으로
  const clampX = (left: number) => Math.max(8, Math.min(left, window.innerWidth - width - 8));
  const center = rect ? rect.left + rect.width / 2 : 0;
  const pos =
    rect &&
    (side === 'right'
      ? { left: clampX(rect.right + 10), top: rect.top + rect.height / 2, y: '-50%', from: { x: -4 } }
      : side === 'bottom'
        ? { left: clampX(center - width / 2), top: rect.bottom + 8, from: { y: -4 } }
        : { left: clampX(center - width / 2), bottom: window.innerHeight - rect.top + 8, from: { y: 4 } });

  return (
    <span
      ref={ref}
      className={cn('inline-flex', className)}
      onPointerEnter={(e) => e.pointerType === 'mouse' && show()}
      onPointerLeave={hide}
      onPointerDown={hide}
      onFocus={(e) => (e.target as HTMLElement).matches(':focus-visible') && show()}
      onBlur={hide}
    >
      {children}
      <Layer>
        <AnimatePresence>
          {pos && (
            <motion.div
              ref={tip}
              role="tooltip"
              className="pointer-events-none fixed z-[100] flex w-max max-w-[min(22rem,calc(100vw-1rem))] items-center gap-2 rounded-lg border border-border-strong bg-surface-2 px-2.5 py-1.5 text-[13px] font-medium text-text shadow-[0_6px_20px_rgb(0_0_0/0.18)]"
              style={{
                left: pos.left,
                top: 'top' in pos ? pos.top : undefined,
                bottom: 'bottom' in pos ? pos.bottom : undefined,
                y: 'y' in pos ? pos.y : undefined,
              }}
              initial={{ opacity: 0, scale: 0.96, ...pos.from }}
              animate={{ opacity: 1, scale: 1, x: 0, y: 'y' in pos ? pos.y : 0 }}
              exit={{ opacity: 0, scale: 0.96, transition: { duration: 0.1 } }}
              transition={spring.snappy}
            >
              {label}
              {shortcut && <kbd className="font-sans text-xs text-text-subtle">{shortcut}</kbd>}
            </motion.div>
          )}
        </AnimatePresence>
      </Layer>
    </span>
  );
}
