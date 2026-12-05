import { AnimatePresence, motion } from 'motion/react';
import { ScrollArea } from '@/components/ui/ScrollArea';
import { useEffect, useId, useRef, type ReactNode } from 'react';
import { spring } from '@/lib/motion';
import { Layer } from './Layer';

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** 모달 대화상자: Esc/바깥 클릭으로 닫힘(dismissable), 포커스 가둠, 닫히면 원래 위치로 포커스 복귀 */
export function Dialog({
  open,
  onClose,
  title,
  description,
  dismissable = true,
  wide = false,
  fitContent = false,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  dismissable?: boolean;
  /** 긴 문서용 넓은 대화상자 */
  wide?: boolean;
  /** 내용 크기에 맞춤 (사진 편집처럼 내용이 스스로 크기를 정할 때) */
  fitContent?: boolean;
  children: ReactNode;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const descId = useId();
  // 닫기 함수는 그릴 때마다 새로 만들어지는 경우가 많음 → 최신 것만 기억 (아래 효과가 다시 돌며 포커스를 첫 칸으로 되돌리지 않게)
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const returnTo = document.activeElement as HTMLElement | null;
    requestAnimationFrame(() => {
      const first = panelRef.current?.querySelector<HTMLElement>('[data-autofocus]') ?? panelRef.current?.querySelector<HTMLElement>(FOCUSABLE);
      (first ?? panelRef.current)?.focus();
    });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && dismissable) {
        e.preventDefault();
        closeRef.current();
      } else if (e.key === 'Tab' && panelRef.current) {
        const els = [...panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
        if (!els.length) return;
        const first = els[0]!;
        const last = els[els.length - 1]!;
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      returnTo?.focus?.();
    };
  }, [open, dismissable]);

  return (
    <Layer>
      <AnimatePresence>
        {open && (
          <div className="fixed inset-0 z-[110] flex items-end justify-center p-3 sm:items-center sm:p-6">
            <motion.div
              aria-hidden
              className="absolute inset-0 bg-black/50"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              onClick={() => dismissable && onClose()}
            />
            {/* layoutRoot: 창이 가운데 정렬로 움직여도 안의 애니메이션(선택 표시 · 숫자)이 따라 흔들리지 않게 */}
            <motion.div
              ref={panelRef}
              layoutRoot
              role="dialog"
              aria-modal="true"
              aria-labelledby={titleId}
              aria-describedby={description ? descId : undefined}
              tabIndex={-1}
              className={`relative flex max-h-[min(92dvh,900px)] flex-col rounded-2xl border border-border-strong bg-surface p-6 shadow-[0_24px_64px_rgb(0_0_0/0.35)] outline-none ${fitContent ? 'w-auto max-w-[calc(100vw-24px)]' : wide ? 'w-full max-w-xl' : 'w-full max-w-md'}`}
              initial={{ opacity: 0, y: 24, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.98, transition: { duration: 0.15 } }}
              transition={spring.smooth}
            >
              <h2 id={titleId} className="text-lg font-semibold tracking-tight">
                {title}
              </h2>
              {description && (
                <div id={descId} className="mt-1.5 text-sm leading-relaxed text-text-muted">
                  {description}
                </div>
              )}
              {/* 세로로만 스크롤 (옆으로 밀리지 않게). layoutScroll: 스크롤해도 선택 표시·굴러가는 숫자 같은 애니메이션 위치가 어긋나지 않게 */}
              <ScrollArea layoutScroll outerClassName="mt-5">
                {children}
              </ScrollArea>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </Layer>
  );
}
