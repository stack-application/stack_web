import { motion } from 'motion/react';
import { ArrowLeft } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';

/** 로그인 계열 화면의 단독 틀 (사이드바 없음). 배경은 아주 옅은 점 격자만 */
export function AuthLayout({ children, back = true, fade = false }: { children: ReactNode; back?: boolean; /** 배경 격자를 서서히 지움 (앱으로 넘어갈 때) */ fade?: boolean }) {
  return (
    <div className="relative grid min-h-dvh place-items-center overflow-hidden bg-bg px-5 py-16 text-text">
      <motion.div
        aria-hidden
        initial={false}
        animate={{ opacity: fade ? 0 : 0.6 }}
        transition={{ duration: 0.35 }}
        className="pointer-events-none absolute inset-0"
        style={{
          backgroundImage: 'radial-gradient(var(--c-border-strong) 1px, transparent 1px)',
          backgroundSize: '22px 22px',
          maskImage: 'radial-gradient(ellipse 60% 55% at 50% 45%, black, transparent)',
          WebkitMaskImage: 'radial-gradient(ellipse 60% 55% at 50% 45%, black, transparent)',
        }}
      />
      {back && (
        <Link
          to="/"
          className="absolute left-4 flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-sm text-text-muted transition-colors hover:bg-surface-2 hover:text-text"
          style={{ top: 'max(1rem, env(safe-area-inset-top))' }}
        >
          <ArrowLeft className="size-4" />
          둘러보기
        </Link>
      )}
      <div className="relative w-full max-w-[400px]">{children}</div>
    </div>
  );
}
