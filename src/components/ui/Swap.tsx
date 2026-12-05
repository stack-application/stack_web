import { AnimatePresence, motion } from 'motion/react';
import type { ReactNode } from 'react';
import { spring } from '@/lib/motion';
import { cn } from '@/lib/cn';

/**
 * 내용이 바뀔 때(불러오는 중 → 결과, 게스트 → 로그인 등) 이전 내용은 흐려지며 빠지고 새 내용이 떠오른다.
 * id 가 바뀌면 전환. 크기가 다른 내용끼리도 겹쳐서 교차되도록 popLayout 을 쓴다.
 */
export function Swap({
  id,
  children,
  className,
  inline = false,
  fill = false,
  appear = false,
}: {
  id: string;
  children: ReactNode;
  className?: string;
  inline?: boolean;
  /** 남은 높이를 채움 (부모가 flex 세로일 때) */
  fill?: boolean;
  /** 처음 그려질 때도 나타나는 애니메이션 (안쪽 요소의 첫 애니메이션도 막지 않음) */
  appear?: boolean;
}) {
  return (
    <div className={cn('relative', inline && 'inline-flex', fill && 'flex flex-1 flex-col', className)}>
      <AnimatePresence mode="popLayout" initial={appear}>
        <motion.div
          key={id}
          className={inline ? 'inline-flex' : fill ? 'flex min-h-0 flex-1 flex-col' : undefined}
          initial={{ opacity: 0, y: 4, filter: 'blur(2px)' }}
          animate={{ opacity: 1, y: 0, filter: 'blur(0px)', transitionEnd: { filter: 'none' } }}
          exit={{ opacity: 0, y: -4, filter: 'blur(2px)', transition: { duration: 0.12 } }}
          transition={spring.snappy}
        >
          {children}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

/** 나타나고 사라질 때 크기·투명도로 (배지, 점, 체크 표시 등 작은 요소) */
export function Pop({ show, children, className }: { show: boolean; children: ReactNode; className?: string }) {
  return (
    <AnimatePresence initial={false}>
      {show && (
        <motion.span
          className={className}
          initial={{ opacity: 0, scale: 0.5 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.5 }}
          transition={spring.snappy}
        >
          {children}
        </motion.span>
      )}
    </AnimatePresence>
  );
}
