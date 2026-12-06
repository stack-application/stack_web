import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { AnimatedLogo } from '@/components/AnimatedLogo';
import { MARK_RATIO, StackLogo } from '@/components/StackLogo';
import { clearNext, peekNext } from '@/features/auth/api';
import { AuthLayout } from '@/features/auth/AuthLayout';
import { needsConsent } from '@/features/auth/ConsentScreen';
import { useAuth } from '@/features/auth/session';
import { useMe } from '@/features/auth/useMe';
import { useIntro, type LogoBox } from '@/layout/intro';
import { spring } from '@/lib/motion';
import { useSidebar } from '@/stores/ui';
import { usePageTitle } from '@/hooks/usePageTitle';

/**
 * 앱에 들어갔을 때 로고 아이콘이 놓일 자리 (기본 사이드바 / 얇은 사이드바 / 휴대폰 상단 바).
 * 각 위치의 실제 배치(여백·크기)와 같아야 함 — PanelHeader · SlimSidebar · TopBar
 */
function logoTarget(next: string): LogoBox | null {
  if (next.startsWith('/s/')) return null; // Stack 화면에는 사이드바 로고가 없음
  const w = window.innerWidth;
  const box = (left: number, top: number, height: number): LogoBox => ({ left, top, width: height * MARK_RATIO, height });
  if (w < 768) {
    const h = 20; // 상단 바: 왼쪽 여백 8, 32px 칸 가운데
    return box(8 + (32 - h * MARK_RATIO) / 2, 8 + (32 - h) / 2, h);
  }
  const sb = useSidebar.getState();
  if (w < 1024 || sb.slim) {
    const h = 22; // 얇은 사이드바: 68px 폭 가운데 40px 칸, 그 가운데
    return box((68 - h * MARK_RATIO) / 2, 4 + (40 - h) / 2, h);
  }
  if (sb.collapsed) return null;
  return box(24, (56 - 18) / 2, 18); // 기본 사이드바(머리 줄 56px · 왼쪽 24px): 가로형 로고의 아이콘 부분
}

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Google 에서 돌아오는 곳. 코드 교환은 Supabase 클라이언트가 자동으로 처리(PKCE).
 * 성공하면 "환영해요" → 아이콘이 앱의 로고 자리로 날아가 겹치고 → 앱이 나타난다.
 */
export function AuthCallbackPage() {
  usePageTitle('로그인');
  const navigate = useNavigate();
  const session = useAuth((s) => s.session);
  const ready = useAuth((s) => s.ready);
  const me = useMe();
  const [next] = useState(peekNext);
  const tileRef = useRef<HTMLSpanElement>(null);
  const [flight, setFlight] = useState<{ from: DOMRect; to: LogoBox } | null>(null);
  const [failed, setFailed] = useState(() => {
    const p = new URLSearchParams(window.location.search);
    const h = new URLSearchParams(window.location.hash.slice(1));
    return !!(p.get('error') || h.get('error'));
  });

  const name = (session?.user.user_metadata?.full_name as string | undefined) ?? (session?.user.user_metadata?.name as string | undefined);

  const go = () => {
    clearNext();
    navigate(next, { replace: true });
  };

  // 로그인 성공: 환영 인사를 잠깐 보여 준 뒤 앱으로
  useEffect(() => {
    if (!session || me.isPending) return;
    const t = window.setTimeout(() => {
      const consent = !me.data || needsConsent(me.data);
      if (consent) return go(); // 처음 가입: 동의 화면이 먼저 (동의하면 그때 펼침 연출)
      const to = logoTarget(next);
      // 앱이 나타나는 동안 아이콘을 도착 자리에 계속 보여 줌
      useIntro.getState().arm(to ?? undefined);
      if (!to || !tileRef.current || reducedMotion()) return go();
      setFlight({ from: tileRef.current.getBoundingClientRect(), to });
    }, 950);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session, me.isPending]);

  useEffect(() => {
    if (!ready || session || failed) return;
    const t = window.setTimeout(() => setFailed(true), 3000);
    return () => window.clearTimeout(t);
  }, [ready, session, failed]);

  const state = failed ? 'failed' : session ? 'done' : 'loading';

  return (
    <AuthLayout back={state === 'failed'} fade={!!flight}>
      <div className="flex flex-col items-center text-center">
        <motion.span
          ref={tileRef}
          className="block text-text"
          style={{ visibility: flight ? 'hidden' : 'visible' }}
          animate={{ scale: state === 'done' ? 1.06 : 1 }}
          transition={spring.smooth}
        >
          <AnimatedLogo key={state} className="block h-14 w-auto" mode={state === 'loading' ? 'loading' : 'intro'} />
        </motion.span>
        <AnimatePresence mode="wait" initial={false}>
          {!flight && (
            <motion.div
              key={state}
              initial={{ opacity: 0, y: 8, filter: 'blur(4px)' }}
              animate={{ opacity: 1, y: 0, filter: 'blur(0px)', transitionEnd: { filter: 'none' } }}
              exit={{ opacity: 0, y: -6, filter: 'blur(4px)', transition: { duration: 0.18 } }}
              transition={spring.smooth}
              className="mt-6"
            >
              {state === 'loading' && <p className="text-[15px] text-text-muted">로그인하는 중…</p>}
              {state === 'done' && (
                <p className="text-xl font-semibold tracking-tight">
                  {name ? (
                    <>
                      환영해요, <span className="text-accent">{name}</span> 님
                    </>
                  ) : (
                    '환영해요'
                  )}
                </p>
              )}
              {state === 'failed' && (
                <div className="max-w-sm">
                  <h1 className="text-xl font-semibold">로그인하지 못했어요</h1>
                  <p className="mt-2 text-sm text-text-muted">Google 로그인이 취소되었거나 문제가 생겼어요. Stack 은 Google 계정으로만 가입할 수 있어요.</p>
                  <Link
                    to="/login"
                    replace
                    className="mt-6 inline-flex h-9 items-center rounded-lg bg-accent px-4 text-sm font-medium text-on-accent transition-colors hover:bg-accent-hover"
                  >
                    다시 시도
                  </Link>
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* 로고 넘겨주기: 화면 가운데의 타일이 앱의 로고 자리로 날아가 정확히 겹친 뒤 앱으로 전환 */}
      {flight && (
        <motion.span
          aria-hidden
          className="fixed z-50 block text-text"
          initial={{ left: flight.from.left, top: flight.from.top, width: flight.from.width, height: flight.from.height }}
          animate={{ left: flight.to.left, top: flight.to.top, width: flight.to.width, height: flight.to.height }}
          transition={{ type: 'spring', duration: 0.55, bounce: 0 }}
          onAnimationComplete={go}
        >
          <StackLogo className="block size-full" />
        </motion.span>
      )}
    </AuthLayout>
  );
}
