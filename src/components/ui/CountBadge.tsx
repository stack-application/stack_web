import { AnimatePresence, motion } from 'motion/react';
import { AnimatedNumber } from './AnimatedNumber';
import { spring } from '@/lib/motion';
import { cn } from '@/lib/cn';

/** 숫자 배지 — 0 이면 사라지고, 값이 바뀌면 숫자가 굴러간다 */
export function CountBadge({
  count,
  tone = 'accent',
  className,
  label,
}: {
  count: number;
  tone?: 'accent' | 'danger' | 'muted';
  className?: string;
  label?: string;
}) {
  return (
    <AnimatePresence initial={false}>
      {count > 0 && (
        <motion.span
          aria-label={label ? `${label} ${count}개` : undefined}
          initial={{ opacity: 0, scale: 0.6 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.6 }}
          transition={spring.snappy}
          className={cn(
            'inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-1.5 text-[11px] font-semibold',
            tone === 'accent' && 'bg-accent text-on-accent',
            tone === 'danger' && 'bg-danger text-bg',
            tone === 'muted' && 'bg-surface-2 text-text-muted',
            className,
          )}
        >
          {count > 99 ? '99+' : <AnimatedNumber value={count} />}
        </motion.span>
      )}
    </AnimatePresence>
  );
}
