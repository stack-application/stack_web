import { AnimatePresence, motion } from 'motion/react';
import type { ReactNode } from 'react';
import { spring } from '@/lib/motion';
import { cn } from '@/lib/cn';

/**
 * 내용이 바뀔 때(불러오는 중 → 결과, 게스트 → 로그인 등) 이전 내용은 흐려지며 빠지고 새 내용이 떠오른다.
 * id 가 바뀌면 전환. 크기가 다른 내용끼리도 겹쳐서 교차되도록 popLayout 을 쓴다.
 */
export function Swap({ id, children, className, inline = false }: { id: string; children: ReactNode; className?: string; inline?: boolean }) {
  return (
    <div className={cn('relative', inline && 'inline-flex', className)}>
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.div
          key={id}
          className={inline ? 'inline-flex' : undefined}
          initial={{ opacity: 0, y: 4, filter: 'blur(2px)' }}
          animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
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
