import { motion } from 'motion/react';
import type { ReactNode } from 'react';
import { spring } from '@/lib/motion';
import { cn } from '@/lib/cn';

/** 체크하면 체크 표시가 그려지듯 나타나는 체크박스 */
export function Checkbox({
  checked,
  onChange,
  children,
  size = 'md',
  className,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  children: ReactNode;
  size?: 'md' | 'lg';
  className?: string;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={cn('group flex min-w-0 items-center gap-3 rounded-lg text-left outline-offset-2', className)}
    >
      <motion.span
        className={cn(
          'grid shrink-0 place-items-center rounded-md border transition-colors duration-200',
          size === 'lg' ? 'size-6' : 'size-5',
          checked ? 'border-accent bg-accent text-on-accent' : 'border-border-strong bg-bg group-hover:border-text-subtle',
        )}
        animate={{ scale: checked ? [1, 0.88, 1] : 1 }}
        transition={{ duration: 0.28 }}
      >
        <svg viewBox="0 0 16 16" fill="none" className={size === 'lg' ? 'size-4' : 'size-3.5'} aria-hidden>
          <motion.path
            d="M3.5 8.5 6.5 11.5 12.5 4.5"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            initial={false}
            animate={{ pathLength: checked ? 1 : 0, opacity: checked ? 1 : 0 }}
            transition={spring.snappy}
          />
        </svg>
      </motion.span>
      <span className="min-w-0 flex-1">{children}</span>
    </button>
  );
}
