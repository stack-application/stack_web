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
  row = false,
  appear = false,
}: {
  id: string;
  children: ReactNode;
  className?: string;
  inline?: boolean;
  /** 남은 높이를 채움 (부모가 flex 세로일 때) */
  fill?: boolean;
  /** 가로 줄 안에서 남은 폭을 채우고 줄어들 수 있게 (머리 줄의 제목 ↔ 입력 칸 등, 내용이 폭을 밀어내지 않음) */
  row?: boolean;
  /** 처음 그려질 때도 나타나는 애니메이션 (안쪽 요소의 첫 애니메이션도 막지 않음) */
  appear?: boolean;
}) {
  return (
    <div className={cn('relative', inline && 'inline-flex', fill && 'flex flex-1 flex-col', row && 'flex min-w-0 items-center', className)}>
      <AnimatePresence mode="popLayout" initial={appear}>
        <motion.div
          key={id}
          className={inline ? 'inline-flex' : fill ? 'flex min-h-0 flex-1 flex-col' : row ? 'flex min-w-0 flex-1 items-center' : undefined}
          // transform 글자로 → 브라우저 합성에서 돎 (안쪽을 그리느라 바빠도 끊기지 않음)
          initial={{ opacity: 0, transform: 'translateY(4px)', filter: 'blur(2px)' }}
          animate={{ opacity: 1, transform: 'translateY(0px)', filter: 'blur(0px)', transitionEnd: { filter: 'none', transform: 'none' } }}
          exit={{ opacity: 0, transform: ['translateY(0px)', 'translateY(-4px)'], filter: 'blur(2px)', transition: { duration: 0.12 } }}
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
