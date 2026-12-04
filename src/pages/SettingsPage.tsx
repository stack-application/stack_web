import { useQuery } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'motion/react';
import { LogIn, LogOut, Monitor, Moon, PanelLeft, PanelLeftDashed, RefreshCw, Sun } from 'lucide-react';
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
import { useIsDesktop } from '@/hooks/useMediaQuery';
import { useSidebar } from '@/stores/ui';
import { AnimatedNumber } from '@/components/ui/AnimatedNumber';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { pingSupabase } from '@/lib/supabase';
import { spring } from '@/lib/motion';
import { cn } from '@/lib/cn';
import { useThemeStore } from '@/theme/store';
import { useActiveTheme } from '@/theme/useThemeSync';

export function SettingsPage() {
  return (
    <div className="mx-auto w-full max-w-3xl px-5 py-8 lg:px-10 lg:py-12">
      <h1 className="text-2xl font-semibold tracking-tight">설정</h1>
      <p className="mt-1.5 text-[15px] text-text-muted">계정과 화면을 설정해요.</p>

      <div className="mt-8 flex flex-col gap-3">
        <AccountSection />
        <ProfileSlot />
        <Section title="테마" description="기본 테마 또는 시스템 설정을 따라가요.">
          <ThemePicker />
        </Section>
        <SidebarStyleSection />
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
        <motion.div
          key="danger"
          initial={{ opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: 'auto' }}
          exit={{ opacity: 0, height: 0 }}
          transition={spring.smooth}
          className="overflow-hidden"
        >
          <DangerZoneContent me={me.data} />
        </motion.div>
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
        <motion.div
          key="profile"
          initial={{ opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: 'auto' }}
          exit={{ opacity: 0, height: 0 }}
          transition={spring.smooth}
          className="overflow-hidden"
        >
          <ProfileEditor me={me.data} />
        </motion.div>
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

function ThemePicker() {
  const choice = useThemeStore((s) => s.choice);
  const setChoice = useThemeStore((s) => s.setChoice);
  const theme = useActiveTheme();
  return (
    <div className="flex items-center gap-3">
      <div className="hidden items-center gap-1 sm:flex" aria-label={`현재 테마: ${theme.name}`}>
        {(['bg', 'text', 'accent'] as const).map((k) => (
          <span key={k} className="size-4 rounded-full border border-border-strong" style={{ backgroundColor: `var(--c-${k})` }} />
        ))}
      </div>
      <SegmentedControl
        label="테마 선택"
        value={choice === 'system' || choice === 'light' || choice === 'dark' ? choice : 'system'}
        onChange={setChoice}
        segments={[
          { value: 'system', label: '시스템', icon: <Monitor className="size-3.5" /> },
          { value: 'light', label: '라이트', icon: <Sun className="size-3.5" /> },
          { value: 'dark', label: '다크', icon: <Moon className="size-3.5" /> },
        ]}
      />
    </div>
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
