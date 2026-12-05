import { motion } from 'motion/react';
import type { ReactNode } from 'react';
import { spring } from '@/lib/motion';

/** 글 화면에서 쓰는 안내 (로그인 필요 · 권한 없음 · 없는 글 등) */
export function PageNotice({ icon, title, children, action }: { icon: ReactNode; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <motion.div
      className="flex flex-1 flex-col items-center justify-center px-5 py-20 text-center"
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={spring.smooth}
    >
      <span className="grid size-11 place-items-center rounded-full bg-surface-2 text-text-subtle">{icon}</span>
      <p className="mt-3 text-[15px] font-medium text-text">{title}</p>
      {children && <p className="mt-1 max-w-sm text-[13px] text-text-subtle">{children}</p>}
      {action && <div className="mt-5">{action}</div>}
    </motion.div>
  );
}
