import { motion } from 'motion/react';
import { Link } from 'react-router';
import { spring } from '@/lib/motion';
import { usePageTitle } from '@/hooks/usePageTitle';

export function NotFoundPage() {
  usePageTitle('페이지를 찾을 수 없어요');
  return (
    <div className="grid flex-1 place-items-center px-6 py-20 text-center">
      <motion.div initial={{ opacity: 0, y: 10, filter: 'blur(4px)' }} animate={{ opacity: 1, y: 0, filter: 'blur(0px)', transitionEnd: { filter: 'none' } }} transition={spring.gentle}>
        <p className="text-sm font-semibold text-accent">404</p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">페이지를 찾을 수 없어요</h1>
        <p className="mt-2 text-sm text-text-muted">주소가 바뀌었거나 삭제된 페이지일 수 있어요.</p>
        <Link
          to="/"
          className="mt-6 inline-flex h-9 items-center rounded-lg bg-accent px-4 text-sm font-medium text-on-accent transition-colors hover:bg-accent-hover"
        >
          홈으로
        </Link>
      </motion.div>
    </div>
  );
}
