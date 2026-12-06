import { motion } from 'motion/react';
import { useState } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router';
import { AnimatedLogo } from '@/components/AnimatedLogo';
import { GoogleLogo } from '@/components/GoogleLogo';
import { Spinner } from '@/components/ui/Spinner';
import { Swap } from '@/components/ui/Swap';
import { toast } from '@/components/ui/Toaster';
import { safeNext, signInWithGoogle } from '@/features/auth/api';
import { AuthLayout } from '@/features/auth/AuthLayout';
import { useSession } from '@/features/auth/session';
import { spring } from '@/lib/motion';
import { usePageTitle } from '@/hooks/usePageTitle';

const rise = (delay: number) => ({
  initial: { opacity: 0, y: 10, filter: 'blur(4px)' },
  animate: { opacity: 1, y: 0, filter: 'blur(0px)', transitionEnd: { filter: 'none' } },
  transition: { ...spring.gentle, delay },
});

export function LoginPage() {
  usePageTitle('로그인');
  const session = useSession();
  const [params] = useSearchParams();
  const next = safeNext(params.get('next'));
  const [pending, setPending] = useState(false);

  if (session) return <Navigate to={next} replace />;

  const start = async () => {
    setPending(true);
    try {
      await signInWithGoogle(next); // 성공하면 Google 로 이동
    } catch (e) {
      setPending(false);
      toast((e as Error).message, 'danger');
    }
  };

  return (
    <AuthLayout>
      <motion.div
        initial={{ opacity: 0, y: 18, scale: 0.98, filter: 'blur(6px)' }}
        animate={{ opacity: 1, y: 0, scale: 1, filter: 'blur(0px)', transitionEnd: { filter: 'none' } }}
        transition={spring.gentle}
        className="rounded-3xl border border-border bg-surface/80 px-7 pt-9 pb-7 text-center shadow-[0_1px_0_rgb(255_255_255/0.04)_inset,0_24px_64px_rgb(0_0_0/0.18)] backdrop-blur-xl sm:px-9"
      >
        <motion.span {...rise(0.05)} className="mx-auto block w-fit text-text">
          <AnimatedLogo className="h-14 w-auto" delay={0.25} />
        </motion.span>

        <motion.h1 {...rise(0.16)} className="mt-6 text-[22px] font-semibold tracking-tight">
          Stack 에 오신 걸 환영해요
        </motion.h1>
        <motion.p {...rise(0.22)} className="mt-2 text-[15px] leading-relaxed text-text-muted">
          Google 계정 하나로 바로 시작해요.
          <br />
          따로 회원가입은 필요 없어요.
        </motion.p>

        <motion.div {...rise(0.3)}>
          <motion.button
            type="button"
            onClick={start}
            disabled={pending}
            whileTap={pending ? undefined : { scale: 0.98 }}
            transition={spring.snappy}
            className="group relative mt-8 flex h-12 w-full items-center justify-center gap-3 overflow-hidden rounded-xl border border-border-strong bg-bg text-[15px] font-medium transition-colors duration-200 hover:border-text-subtle disabled:cursor-wait"
          >
            {/* 호버 시 빛이 한 번 지나감 */}
            <span
              aria-hidden
              className="pointer-events-none absolute inset-y-0 -left-1/2 w-1/2 -skew-x-12 bg-gradient-to-r from-transparent via-[color-mix(in_srgb,var(--c-text)_7%,transparent)] to-transparent transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:translate-x-[300%]"
            />
            <Swap id={pending ? 'pending' : 'idle'}>
              <span className="relative flex items-center gap-3">
                {pending ? <Spinner className="size-5 text-text-muted" /> : <GoogleLogo className="size-5" />}
                {pending ? 'Google 로 이동하는 중…' : 'Google 로 계속하기'}
              </span>
            </Swap>
          </motion.button>
        </motion.div>

        <motion.p {...rise(0.38)} className="mt-6 text-xs text-text-subtle">
          <Link to="/terms" className="underline-offset-2 transition-colors hover:text-text-muted hover:underline">
            이용약관
          </Link>
          <span className="mx-1.5">·</span>
          <Link to="/privacy" className="underline-offset-2 transition-colors hover:text-text-muted hover:underline">
            개인정보 처리방침
          </Link>
        </motion.p>
      </motion.div>
    </AuthLayout>
  );
}
