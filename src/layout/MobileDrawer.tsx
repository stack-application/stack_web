import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router';
import { spring } from '@/lib/motion';
import { useDrawer } from '@/stores/ui';
import { Sidebar } from './sidebar/Sidebar';

/** 모바일/태블릿: 왼쪽에서 밀려 나오는 서랍. 왼쪽으로 밀거나 바깥을 누르면 닫힌다 */
export function MobileDrawer() {
  const open = useDrawer((s) => s.open);
  const setOpen = useDrawer((s) => s.setOpen);
  const { pathname } = useLocation();
  const panelRef = useRef<HTMLDivElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);

  // 페이지 이동하면 닫기
  useEffect(() => setOpen(false), [pathname, setOpen]);

  useEffect(() => {
    if (!open) return;
    returnFocus.current = document.activeElement as HTMLElement | null;
    requestAnimationFrame(() => panelRef.current?.focus());
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      returnFocus.current?.focus?.();
    };
  }, [open, setOpen]);

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            aria-hidden
            className="fixed inset-0 z-40 bg-black/45"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.25 }}
            onClick={() => setOpen(false)}
          />
          <motion.div
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-label="사이드바"
            tabIndex={-1}
            className="fixed inset-y-0 left-0 z-50 w-[min(calc(100vw-56px),320px)] overflow-hidden rounded-r-2xl border-r border-border shadow-[0_16px_48px_rgb(0_0_0/0.3)] outline-none"
            style={{ paddingTop: 'env(safe-area-inset-top)' }}
            initial={{ x: '-100%' }}
            animate={{ x: 0 }}
            exit={{ x: '-100%' }}
            transition={spring.smooth}
            drag="x"
            dragDirectionLock
            dragConstraints={{ left: 0, right: 0 }}
            dragElastic={{ left: 1, right: 0 }}
            dragTransition={{ bounceStiffness: 700, bounceDamping: 60 }}
            onDragEnd={(_, info) => {
              if (info.offset.x < -72 || info.velocity.x < -450) setOpen(false);
            }}
          >
            <Sidebar mode="drawer" />
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
