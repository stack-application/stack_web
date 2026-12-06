import { motion } from 'motion/react';
import { ChevronLeft, SmilePlus } from 'lucide-react';
import { useEffect, useState, type RefObject } from 'react';
import { Popover } from '@/components/ui/Popover';
import { Swap } from '@/components/ui/Swap';
import type { AnchorPlacement } from '@/components/ui/useAnchoredPosition';
import { EmojiFinder } from '@/features/icons/IconPicker';
import { cn } from '@/lib/cn';
import { spring } from '@/lib/motion';

/** 자주 쓰는 반응 (한 번에 누르게) — 나머지는 '모든 이모지' 에서 */
export const QUICK_REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '🙏'] as const;

/**
 * 반응 고르기: 자주 쓰는 6개 + '모든 이모지' (찾기 · 묶음). 고르면 닫힘.
 * full: 처음부터 모든 이모지 (자주 쓰는 것은 바깥에 이미 있을 때)
 */
export function ReactionPicker({
  open,
  onClose,
  anchor,
  mine,
  onPick,
  placement = 'top-start',
  full = false,
}: {
  open: boolean;
  onClose: () => void;
  anchor: RefObject<HTMLElement | null>;
  /** 내가 이미 단 반응 (표시) */
  mine: string[];
  onPick: (emoji: string) => void;
  placement?: AnchorPlacement;
  full?: boolean;
}) {
  const [all, setAll] = useState(full);
  useEffect(() => {
    if (open) setAll(full);
  }, [open, full]);
  const pick = (e: string) => {
    onClose();
    onPick(e);
  };
  return (
    <Popover open={open} onClose={onClose} anchor={anchor} label="반응 고르기" width={all ? 312 : 280} placement={placement}>
      <Swap id={all ? 'all' : 'quick'}>
        {all ? (
          <div className="p-2">
            {!full && (
              <button
                type="button"
                onClick={() => setAll(false)}
                className="mb-1.5 inline-flex h-7 items-center gap-1 rounded-md px-1.5 text-[12px] text-text-muted transition-colors hover:bg-surface-2 hover:text-text"
              >
                <ChevronLeft className="size-3.5" />
                자주 쓰는 반응
              </button>
            )}
            <EmojiFinder value={mine} onPick={pick} />
          </div>
        ) : (
          <div className="flex items-center gap-0.5 p-1">
            {QUICK_REACTIONS.map((e) => (
              <motion.button
                key={e}
                type="button"
                whileTap={{ scale: 0.85 }}
                transition={spring.snappy}
                aria-label={`${e} 반응`}
                aria-pressed={mine.includes(e)}
                onClick={() => pick(e)}
                className={cn('grid size-9 place-items-center rounded-lg text-[19px] transition-colors hover:bg-surface-2', mine.includes(e) && 'bg-accent-soft')}
              >
                {e}
              </motion.button>
            ))}
            <span className="mx-0.5 h-6 w-px bg-border" aria-hidden />
            <button
              type="button"
              aria-label="모든 이모지"
              title="모든 이모지"
              onClick={() => setAll(true)}
              className="grid size-9 place-items-center rounded-lg text-text-muted transition-colors hover:bg-surface-2 hover:text-text"
            >
              <SmilePlus className="size-[18px]" />
            </button>
          </div>
        )}
      </Swap>
    </Popover>
  );
}
