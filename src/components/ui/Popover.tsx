import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef, type ReactNode, type RefObject } from 'react';
import { spring } from '@/lib/motion';
import { cn } from '@/lib/cn';
import { Layer } from './Layer';
import { useAnchoredPosition, type AnchorPlacement } from './useAnchoredPosition';

/** 버튼에 붙어 뜨는 작은 창 (색 고르기 · 아이콘 고르기 등). 바깥 클릭 · Esc 로 닫힘 */
export function Popover({
  open,
  anchor,
  onClose,
  label,
  width = 260,
  placement = 'bottom-start',
  className,
  children,
}: {
  open: boolean;
  anchor: RefObject<HTMLElement | null>;
  onClose: () => void;
  label: string;
  width?: number;
  placement?: AnchorPlacement;
  className?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const { style, up, origin } = useAnchoredPosition({ open, anchor, popup: ref, placement, width });
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (ref.current?.contains(t) || anchor.current?.contains(t)) return;
      closeRef.current();
    };
    // 편집 창(Dialog) 안에서 열려도 Esc 는 이 창만 닫음
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopImmediatePropagation();
      closeRef.current();
      anchor.current?.focus();
    };
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('keydown', onKey, true);
    };
  }, [open, anchor]);

  return (
    <Layer>
      <AnimatePresence>
        {open && (
          <motion.div
            ref={ref}
            role="dialog"
            aria-label={label}
            className={cn('scroll-thin fixed z-[120] rounded-xl border border-border-strong bg-surface p-3 shadow-[0_16px_40px_rgb(0_0_0/0.3)]', className)}
            style={{ ...style, transformOrigin: origin }}
            initial={{ opacity: 0, scale: 0.96, y: up ? 4 : -4 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, transition: { duration: 0.12 } }}
            transition={spring.snappy}
          >
            {children}
          </motion.div>
        )}
      </AnimatePresence>
    </Layer>
  );
}
