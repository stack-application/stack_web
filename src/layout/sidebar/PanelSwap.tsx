import { AnimatePresence, motion } from 'motion/react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { spring } from '@/lib/motion';

/**
 * 사이드바 내용 바꾸기 (앱 메뉴 ↔ Stack 메뉴).
 * 들어오는 내용은 통째로 흐려지지 않는다 — Stack 아이콘이 날아와 앉는 동안 투명해지지 않게.
 * 대신 안쪽 요소를 FadeIn 으로 하나씩 나타내고, 나가는 내용만 흐려지며 빠진다.
 */
export function PanelSwap({ id, fill = false, className, children }: { id: string; fill?: boolean; className?: string; children: ReactNode }) {
  return (
    <div className={cn('relative', fill && 'flex min-h-0 flex-1 flex-col', className)}>
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.div key={id} className={cn(fill && 'flex min-h-0 flex-1 flex-col')} exit={{ opacity: 0, transition: { duration: 0.12 } }}>
          {children}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

/** 패널 안 요소가 살짝 떠오르며 나타남 */
export function FadeIn({ className, delay = 0, children }: { className?: string; delay?: number; children: ReactNode }) {
  return (
    <motion.div className={className} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ ...spring.smooth, delay }}>
      {children}
    </motion.div>
  );
}
