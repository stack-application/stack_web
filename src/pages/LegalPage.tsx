import { motion } from 'motion/react';
import { ArrowLeft } from 'lucide-react';
import { Link } from 'react-router';
import { LegalContent } from '@/legal/LegalContent';
import { PRIVACY, TERMS } from '@/legal/documents';
import { spring } from '@/lib/motion';
import { usePageTitle } from '@/hooks/usePageTitle';

/** /terms, /privacy — 로그인 없이 누구나 볼 수 있는 단독 페이지 */
export function LegalPage({ kind }: { kind: 'terms' | 'privacy' }) {
  const doc = kind === 'terms' ? TERMS : PRIVACY;
  usePageTitle(doc.title);
  return (
    <div className="min-h-dvh bg-bg text-text">
      <header className="sticky top-0 z-10 border-b border-border bg-bg/85 backdrop-blur-md" style={{ paddingTop: 'env(safe-area-inset-top)' }}>
        <div className="mx-auto flex h-12 max-w-2xl items-center gap-2 px-3">
          <button
            type="button"
            onClick={() => (window.history.length > 1 ? window.history.back() : undefined)}
            className="grid size-8 place-items-center rounded-lg text-text-muted transition-colors hover:bg-surface-2 hover:text-text"
            aria-label="뒤로"
          >
            <ArrowLeft className="size-4" />
          </button>
          <span className="text-[14px] font-medium">{doc.title}</span>
          <nav className="ml-auto flex gap-1 text-[13px]">
            <Link
              to="/terms"
              replace
              className={kind === 'terms' ? 'rounded-md bg-surface-2 px-2 py-1 text-text' : 'rounded-md px-2 py-1 text-text-muted hover:text-text'}
            >
              이용약관
            </Link>
            <Link
              to="/privacy"
              replace
              className={kind === 'privacy' ? 'rounded-md bg-surface-2 px-2 py-1 text-text' : 'rounded-md px-2 py-1 text-text-muted hover:text-text'}
            >
              개인정보 처리방침
            </Link>
          </nav>
        </div>
      </header>
      <motion.main
        key={kind}
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={spring.gentle}
        className="mx-auto max-w-2xl px-5 py-10"
      >
        <h1 className="mb-6 text-2xl font-semibold tracking-tight">{doc.title}</h1>
        <LegalContent doc={doc} />
      </motion.main>
    </div>
  );
}
