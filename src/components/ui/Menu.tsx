import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { spring } from '@/lib/motion';
import { usePeek } from '@/stores/ui';
import { cn } from '@/lib/cn';

type Placement = 'bottom-start' | 'bottom-end' | 'top-start';

/** 앵커 요소에 붙어 뜨는 메뉴 (바깥 클릭/Esc 로 닫힘, 방향키 이동) */
export function Menu({
  open,
  onClose,
  anchor,
  placement = 'bottom-start',
  width = 240,
  label,
  children,
}: {
  open: boolean;
  onClose: () => void;
  anchor: RefObject<HTMLElement | null>;
  placement?: Placement;
  width?: number;
  label: string;
  children: ReactNode;
}) {
  const menuRef = useRef<HTMLDivElement>(null);
  const [style, setStyle] = useState<React.CSSProperties>({});

  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const r = anchor.current?.getBoundingClientRect();
      if (!r) return;
      const w = Math.min(width, window.innerWidth - 16);
      let left = placement === 'bottom-end' ? r.right - w : r.left;
      left = Math.max(8, Math.min(left, window.innerWidth - w - 8));
      setStyle(
        placement === 'top-start'
          ? { left, bottom: window.innerHeight - r.top + 6, width: w }
          : { left, top: r.bottom + 6, width: w },
      );
    };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [open, anchor, placement, width]);

  useEffect(() => {
    if (!open) return;
    const items = () => [...(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not([disabled])') ?? [])];
    requestAnimationFrame(() => items()[0]?.focus());

    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (menuRef.current?.contains(t) || anchor.current?.contains(t)) return;
      onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        anchor.current?.focus();
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const list = items();
        const i = list.indexOf(document.activeElement as HTMLElement);
        list[(i + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length]?.focus();
      } else if (e.key === 'Tab') onClose();
    };
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, onClose, anchor]);

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          ref={menuRef}
          role="menu"
          aria-label={label}
          className="fixed z-[90] rounded-xl border border-border-strong bg-surface p-1.5 shadow-[0_12px_32px_rgb(0_0_0/0.22)]"
          style={{ ...style, transformOrigin: placement === 'top-start' ? 'bottom left' : placement === 'bottom-end' ? 'top right' : 'top left' }}
          initial={{ opacity: 0, scale: 0.96, y: placement === 'top-start' ? 4 : -4 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.97, transition: { duration: 0.12 } }}
          transition={spring.snappy}
          // 잠깐 보기 사이드바에서 연 메뉴 위로 마우스가 가도 사이드바가 닫히지 않게
          onPointerEnter={() => usePeek.getState().open && usePeek.getState().show()}
          onPointerLeave={() => usePeek.getState().open && usePeek.getState().hideSoon()}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

export function MenuItem({
  icon,
  children,
  hint,
  danger,
  disabled,
  onSelect,
}: {
  icon?: ReactNode;
  children: ReactNode;
  hint?: ReactNode;
  danger?: boolean;
  disabled?: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      disabled={disabled}
      onClick={onSelect}
      className={cn(
        'flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-sm outline-none transition-colors duration-150',
        'focus-visible:bg-surface-2 enabled:hover:bg-surface-2 disabled:cursor-not-allowed disabled:opacity-45',
        danger ? 'text-danger' : 'text-text',
      )}
    >
      {icon && <span className={cn('grid size-4 place-items-center', danger ? 'text-danger' : 'text-text-muted')}>{icon}</span>}
      <span className="flex-1 truncate">{children}</span>
      <AnimatePresence initial={false}>
        {hint && (
          <motion.span
            className="text-xs text-text-subtle"
            initial={{ opacity: 0, scale: 0.6 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.6 }}
            transition={spring.snappy}
          >
            {hint}
          </motion.span>
        )}
      </AnimatePresence>
    </button>
  );
}

export function MenuSeparator() {
  return <div role="separator" className="mx-1 my-1.5 h-px bg-border" />;
}

export function MenuLabel({ children }: { children: ReactNode }) {
  return <div className="px-2.5 pt-1.5 pb-1 text-xs font-medium text-text-subtle">{children}</div>;
}
