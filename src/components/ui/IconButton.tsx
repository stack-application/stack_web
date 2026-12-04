import { motion, type HTMLMotionProps } from 'motion/react';
import { forwardRef } from 'react';
import { spring } from '@/lib/motion';
import { cn } from '@/lib/cn';

/** 아이콘 전용 버튼. aria-label 필수 */
export const IconButton = forwardRef<HTMLButtonElement, HTMLMotionProps<'button'> & { 'aria-label': string }>(
  function IconButton({ className, ...props }, ref) {
    return (
      <motion.button
        ref={ref}
        type="button"
        whileTap={{ scale: 0.92 }}
        transition={spring.snappy}
        className={cn(
          'grid size-8 shrink-0 place-items-center rounded-lg text-text-muted transition-colors duration-150 hover:bg-surface-2 hover:text-text',
          className,
        )}
        {...props}
      />
    );
  },
);
