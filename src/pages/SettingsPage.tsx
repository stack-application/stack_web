import { useQuery } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'motion/react';
import { LogIn, LogOut, PanelLeft, PanelLeftDashed, RefreshCw } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useLocation } from 'react-router';
import { GoogleLogo } from '@/components/GoogleLogo';
import { Button } from '@/components/ui/Button';
import { Swap } from '@/components/ui/Swap';
import { toast } from '@/components/ui/Toaster';
import { signInWithGoogle, signOut } from '@/features/auth/api';
import { DeleteAccountDialog } from '@/features/auth/DeleteAccountDialog';
import { useAuth, useSession } from '@/features/auth/session';
import { useMe, type MyProfile } from '@/features/auth/useMe';
import { ProfileEditor } from '@/features/profile/ProfileEditor';
import { ThemeManager } from '@/features/theme/ThemeManager';
import { useIsDesktop } from '@/hooks/useMediaQuery';
import { useSidebar } from '@/stores/ui';
import { AnimatedNumber } from '@/components/ui/AnimatedNumber';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { pingSupabase } from '@/lib/supabase';
import { spring } from '@/lib/motion';
import { cn } from '@/lib/cn';
import { Collapse } from '@/components/ui/Collapse';
import { isIosBrowser, promptInstall, useInstall } from '@/features/pwa/install';
import { Download, Share } from 'lucide-react';
import { usePageTitle } from '@/hooks/usePageTitle';

export function SettingsPage() {
  usePageTitle('설정');
  return (
    <div className="mx-auto w-full max-w-3xl px-5 pt-6 pb-10 lg:px-10 lg:pt-8 lg:pb-12">
      <h1 className="text-2xl font-semibold tracking-tight">설정</h1>
      <p className="mt-1.5 text-[15px] text-text-muted">계정과 화면을 설정해요.</p>

      <div className="mt-8 flex flex-col gap-3">
        <AccountSection />
        <ProfileSlot />
        <ThemeManager />
        <SidebarStyleSection />
        <InstallSection />
        <Section title="문의 · 신고" description="이용 문의, 권리 침해(저작권 · 명예훼손 등) 신고, 개인정보 요청은 이메일로 보내 주세요.">
          <a
            href="mailto:kcomwe1022@gmail.com"
            className="inline-flex h-9 shrink-0 items-center rounded-lg border border-border-strong px-3.5 text-sm transition-colors hover:bg-surface-2"
          >
            kcomwe1022@gmail.com
          </a>
        </Section>
        <Section title="Stack 연결 상태" description="Stack 서버와 잘 연결되어 있는지 확인해요.">
          <ConnectionStatus />
        </Section>
        <DangerZone />
      </div>
    </div>
  );
}

/** 계정 영역: 불러오는 중 → 로그인 안 됨 / 내 계정 이 바뀔 때 전환 */
function AccountSection() {
  const session = useSession();
  const ready = useAuth((s) => s.ready);
  const me = useMe();
  const key = !ready || (session && me.isPending) ? 'loading' : !session || !me.data ? 'guest' : `user:${me.data.id}`;
  return (
    <Swap id={key}>
      <AccountSectionContent />
    </Swap>
  );
}

function AccountSectionContent() {
  const session = useSession();
  const ready = useAuth((s) => s.ready);
  const me = useMe();
  const { pathname } = useLocation();
  const [pending, setPending] = useState(false);

  if (!ready || (session && me.isPending)) {
    return <div className="h-[92px] animate-pulse rounded-2xl border border-border bg-surface" />;
  }

  if (!session || !me.data) {
    return (
      <Section title="계정" description="로그인하면 Stack 에 참여하고 글을 쓸 수 있어요.">
        <Button
          variant="primary"
          loading={pending}
          icon={<LogIn className="size-4" />}
          onClick={() => {
            setPending(true);
            signInWithGoogle(pathname).catch((e: Error) => {
              setPending(false);
              toast(e.message, 'danger');
            });
          }}
        >
          Google 로 로그인
        </Button>
      </Section>
    );
  }

  return (
    <section className="flex flex-col gap-4 rounded-2xl border border-border bg-surface p-5 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 items-center gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-full border border-border bg-bg">
          <GoogleLogo className="size-5" />
        </span>
        <div className="min-w-0">
          <h2 className="text-[15px] font-semibold">계정</h2>
          <p className="truncate text-sm text-text-muted">{session.user.email} 로 로그인했어요</p>
        </div>
      </div>
      <Button
        icon={<LogOut className="size-4" />}
        onClick={async () => {
          await signOut();
          toast('로그아웃했어요');
        }}
      >
        로그아웃
      </Button>
    </section>
  );
}

function DangerZone() {
  const me = useMe();
  return (
    <AnimatePresence initial={false}>
      {me.data && (
        <Collapse
          key="danger"
          initial={{ opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: 'auto' }}
          exit={{ opacity: 0, height: 0 }}
          transition={spring.smooth}
        >
          <DangerZoneContent me={me.data} />
        </Collapse>
      )}
    </AnimatePresence>
  );
}

function DangerZoneContent({ me }: { me: MyProfile }) {
  const [open, setOpen] = useState(false);
  return (
    <section className="mt-6 flex flex-col gap-4 rounded-2xl border border-[color-mix(in_srgb,var(--c-danger)_35%,var(--c-border))] p-5 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <h2 className="text-[15px] font-semibold text-danger">회원 탈퇴</h2>
        <p className="mt-0.5 text-sm text-text-muted">요청 후 3일 뒤 계정과 모든 데이터가 완전히 삭제돼요. 그 전에는 복구할 수 있어요.</p>
      </div>
      <Button variant="secondary" className="shrink-0 text-danger" onClick={() => setOpen(true)}>
        탈퇴하기
      </Button>
      <DeleteAccountDialog open={open} onClose={() => setOpen(false)} me={me} />
    </section>
  );
}

/** 로그인했을 때만: 프로필(사진 · 닉네임 · 아이디) */
function ProfileSlot() {
  const me = useMe();
  return (
    <AnimatePresence initial={false}>
      {me.data && (
        <Collapse
          key="profile"
          initial={{ opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: 'auto' }}
          exit={{ opacity: 0, height: 0 }}
          transition={spring.smooth}
        >
          <ProfileEditor me={me.data} />
        </Collapse>
      )}
    </AnimatePresence>
  );
}

function SidebarStyleSection() {
  const isDesktop = useIsDesktop();
  const slim = useSidebar((s) => s.slim);
  const setSlim = useSidebar((s) => s.setSlim);
  if (!isDesktop) return null;
  return (
    <Section title="사이드바" description="넓게 보거나 아이콘만 얇게 볼 수 있어요.">
      <SegmentedControl
        label="사이드바 모양"
        value={slim ? 'slim' : 'full'}
        onChange={(v) => setSlim(v === 'slim')}
        segments={[
          { value: 'full', label: '기본', icon: <PanelLeft className="size-3.5" /> },
          { value: 'slim', label: '얇게', icon: <PanelLeftDashed className="size-3.5" /> },
        ]}
      />
    </Section>
  );
}

function Section({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-4 rounded-2xl border border-border bg-surface p-5 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <h2 className="text-[15px] font-semibold">{title}</h2>
        <p className="mt-0.5 text-sm text-text-muted">{description}</p>
      </div>
      {children}
    </section>
  );
}

function ConnectionStatus() {
  const q = useQuery({ queryKey: ['supabase-ping'], queryFn: ({ signal }) => pingSupabase(signal), refetchInterval: 15_000, staleTime: 0 });
  const state = q.isPending ? 'pending' : q.isError ? 'error' : 'ok';
  return (
    <div className="flex items-center gap-3">
      <span className="flex items-center gap-2 text-sm">
        <span
          className={cn(
            'size-2 rounded-full transition-colors duration-300',
            state === 'ok' ? 'bg-success' : state === 'error' ? 'bg-danger' : 'bg-text-subtle',
          )}
        />
        <Swap id={state} inline>
          {state === 'ok' && (
            <span className="flex items-baseline gap-1 whitespace-nowrap">
              연결됨 · <AnimatedNumber value={q.data ?? 0} /> ms
            </span>
          )}
          {state === 'error' && <span className="whitespace-nowrap text-danger">연결 실패</span>}
          {state === 'pending' && <span className="whitespace-nowrap text-text-muted">확인 중…</span>}
        </Swap>
      </span>
      <motion.button
        type="button"
        onClick={() => void q.refetch()}
        disabled={q.isFetching}
        whileTap={{ scale: 0.94 }}
        transition={spring.snappy}
        aria-label="다시 확인"
        className="grid size-8 place-items-center rounded-lg border border-border bg-bg text-text-muted transition-colors hover:text-text disabled:opacity-60"
      >
        <motion.span
          animate={{ rotate: q.isFetching ? 360 : 0 }}
          transition={q.isFetching ? { duration: 0.8, repeat: Infinity, ease: 'linear' } : { duration: 0 }}
          className="grid"
        >
          <RefreshCw className="size-3.5" />
        </motion.span>
      </motion.button>
    </div>
  );
}

/** 앱으로 설치 (홈 화면 · 작업 표시줄에서 바로 열기) */
function InstallSection() {
  const prompt = useInstall((st) => st.prompt);
  const installed = useInstall((st) => st.installed);
  const ios = isIosBrowser();
  const state = installed ? 'installed' : prompt ? 'ready' : ios ? 'ios' : 'menu';
  return (
    <Section
      title="앱으로 설치"
      description={
        state === 'ios'
          ? '공유 버튼을 누른 뒤 "홈 화면에 추가"를 고르면 앱처럼 쓸 수 있어요.'
          : '설치하면 홈 화면이나 작업 표시줄에서 바로 열 수 있어요.'
      }
    >
      <Swap id={state} inline>
        {state === 'installed' ? (
          <span className="text-sm text-text-muted">이 기기에 설치되어 있어요</span>
        ) : state === 'ready' ? (
          <Button
            variant="primary"
            icon={<Download className="size-4" />}
            onClick={() => void promptInstall().then((ok) => ok && toast('Stack 을 설치했어요.', 'success'))}
          >
            설치하기
          </Button>
        ) : state === 'ios' ? (
          <span className="inline-flex items-center gap-1.5 text-sm text-text-muted">
            <Share className="size-4" />
            공유 → 홈 화면에 추가
          </span>
        ) : (
          <span className="text-sm text-text-subtle">브라우저 메뉴의 "앱 설치"로 설치할 수 있어요</span>
        )}
      </Swap>
    </Section>
  );
}
