import { motion } from 'motion/react';
import { useId, type ReactNode } from 'react';
import { spring } from '@/lib/motion';
import { cn } from '@/lib/cn';

export interface Segment<T extends string> {
  value: T;
  label: ReactNode;
  icon?: ReactNode;
}

/** 선택 표시가 미끄러지듯 이동하는 세그먼트 컨트롤 */
export function SegmentedControl<T extends string>({
  value,
  onChange,
  segments,
  label,
  className,
}: {
  value: T;
  onChange: (v: T) => void;
  segments: Segment<T>[];
  label: string;
  className?: string;
}) {
  const id = useId();
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cn('relative inline-flex gap-0.5 rounded-xl border border-border bg-surface p-1', className)}
      onKeyDown={(e) => {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
        e.preventDefault();
        const i = segments.findIndex((s) => s.value === value);
        const next = segments[(i + (e.key === 'ArrowRight' ? 1 : -1) + segments.length) % segments.length];
        if (next) {
          onChange(next.value);
          (e.currentTarget.querySelector(`[data-value="${CSS.escape(next.value)}"]`) as HTMLElement | null)?.focus();
        }
      }}
    >
      {segments.map((s) => {
        const active = s.value === value;
        return (
          <motion.button
            key={s.value}
            type="button"
            role="radio"
            aria-checked={active}
            tabIndex={active ? 0 : -1}
            data-value={s.value}
            onClick={() => onChange(s.value)}
            whileTap={{ scale: 0.96 }}
            transition={spring.snappy}
            className={cn(
              'relative flex h-8 items-center gap-1.5 rounded-[9px] px-3 text-[13px] font-medium outline-offset-0 transition-colors duration-200',
              active ? 'text-text' : 'text-text-muted hover:text-text',
            )}
          >
            {active && (
              <motion.span
                layoutId={`${id}-indicator`}
                className="absolute inset-0 z-0 rounded-[9px] bg-bg shadow-[0_1px_2px_rgb(0_0_0/0.08),0_0_0_1px_var(--c-border)]"
                transition={spring.snappy}
              />
            )}
            <span className="relative z-[1] flex items-center gap-1.5">
              {s.icon}
              {s.label}
            </span>
          </motion.button>
        );
      })}
    </div>
  );
}
