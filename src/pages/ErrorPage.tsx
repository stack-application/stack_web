import { motion } from 'motion/react';
import { isRouteErrorResponse, useRouteError } from 'react-router';
import { spring } from '@/lib/motion';
import { usePageTitle } from '@/hooks/usePageTitle';

export function ErrorPage() {
  usePageTitle('오류');
  const error = useRouteError();
  // 내부 오류 내용은 콘솔에만 남기고 화면에는 노출하지 않는다
  if (import.meta.env.DEV) console.error(error);
  const status = isRouteErrorResponse(error) ? error.status : null;

  return (
    <main className="grid min-h-dvh place-items-center bg-bg px-6 text-center text-text">
      <motion.div initial={{ opacity: 0, y: 10, filter: 'blur(4px)' }} animate={{ opacity: 1, y: 0, filter: 'blur(0px)', transitionEnd: { filter: 'none' } }} transition={spring.gentle}>
        <p className="text-sm font-semibold text-danger">{status ?? '오류'}</p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">문제가 발생했어요</h1>
        <p className="mt-2 text-sm text-text-muted">잠시 후 다시 시도해 주세요.</p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="mt-6 inline-flex h-9 items-center rounded-lg bg-accent px-4 text-sm font-medium text-on-accent transition-colors hover:bg-accent-hover"
        >
          새로고침
        </button>
      </motion.div>
    </main>
  );
}
