import { useQuery, useQueryClient } from '@tanstack/react-query';
import { motion } from 'motion/react';
import { ArrowRight, Link2Off, LogIn, UserPlus } from 'lucide-react';
import { useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router';
import { StackAvatar } from '@/components/StackAvatar';
import { Button } from '@/components/ui/Button';
import { Swap } from '@/components/ui/Swap';
import { toast } from '@/components/ui/Toaster';
import { signInWithGoogle } from '@/features/auth/api';
import { useUserId } from '@/features/auth/session';
import { getInvite, joinStack, refreshMembers, useMyStatus } from '@/features/stacks/members/api';
import { stackLogoUrl } from '@/features/stacks/queries';
import { spring } from '@/lib/motion';
import { usePageTitle } from '@/hooks/usePageTitle';

const REASON: Record<string, string> = {
  revoked: '취소된 초대 링크예요.',
  expired: '기간이 지난 초대 링크예요.',
  used_up: '사용 횟수를 다 쓴 초대 링크예요.',
  closed: '지금은 이 Stack 이 가입을 받지 않아요.',
  missing: '없는 초대 링크예요. 주소를 다시 확인해 주세요.',
};

/** 초대 링크로 들어온 화면: Stack 미리보기 + 가입 */
export function InvitePage() {
  const { code = '' } = useParams();
  const uid = useUserId();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const invite = useQuery({ queryKey: ['invite', code], queryFn: () => getInvite(code), staleTime: 30_000 });
  const status = useMyStatus(invite.data?.stackId);
  const [busy, setBusy] = useState(false);

  const inv = invite.data;
  usePageTitle(inv ? `${inv.name} 초대` : '초대');
  const state = invite.isPending
    ? 'loading'
    : !inv
      ? 'missing'
      : uid && status.data?.role
        ? 'member'
        : inv.status !== 'ok'
          ? inv.status
          : uid
            ? 'ready'
            : 'guest';

  const join = async () => {
    if (!inv) return;
    setBusy(true);
    try {
      await joinStack(inv.stackId, null, code);
      refreshMembers(qc, inv.stackId);
      await qc.invalidateQueries({ queryKey: ['stacks'] });
      toast(`‘${inv.name}’ 멤버가 됐어요`, 'success');
      navigate(`/s/${inv.slug}`, { replace: true });
    } catch (e) {
      toast((e as Error).message, 'danger');
      setBusy(false);
    }
  };

  return (
    <div className="grid flex-1 place-items-center px-5 py-16">
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={spring.gentle}
        className="flex w-full max-w-sm flex-col items-center rounded-2xl border border-border bg-surface px-6 py-8 text-center"
      >
        <Swap id={state}>
          {state === 'loading' ? (
            <div className="h-48" />
          ) : !inv ? (
            <Problem text={REASON.missing!} />
          ) : (
            <div className="flex flex-col items-center">
              <span className="size-20 overflow-hidden rounded-[26%] text-3xl shadow-[0_12px_32px_rgb(0_0_0/0.25)]">
                <StackAvatar name={inv.name} icon={{ url: inv.logoPath ? stackLogoUrl(inv.logoPath) : undefined, color: inv.logoColor }} />
              </span>
              <p className="mt-5 text-[13px] text-text-muted">초대를 받았어요</p>
              <h1 className="mt-1 text-xl font-semibold tracking-tight">{inv.name}</h1>
              <p className="mt-0.5 text-[12px] text-text-subtle">/s/{inv.slug}</p>
              <div className="mt-6 w-full">
                {state === 'member' ? (
                  <Button
                    variant="primary"
                    className="w-full"
                    icon={<ArrowRight className="size-4" />}
                    onClick={() => navigate(`/s/${inv.slug}`, { replace: true })}
                  >
                    이미 멤버예요 · 들어가기
                  </Button>
                ) : state === 'guest' ? (
                  <Button variant="primary" className="w-full" icon={<LogIn className="size-4" />} onClick={() => void signInWithGoogle(pathname)}>
                    로그인하고 가입하기
                  </Button>
                ) : state === 'ready' ? (
                  <Button variant="primary" className="w-full" icon={<UserPlus className="size-4" />} loading={busy} onClick={() => void join()}>
                    초대 받아 가입하기
                  </Button>
                ) : (
                  <Problem text={REASON[state] ?? REASON.missing!} />
                )}
              </div>
            </div>
          )}
        </Swap>
      </motion.div>
    </div>
  );
}

function Problem({ text }: { text: string }) {
  return (
    <div className="flex flex-col items-center gap-2 text-text-muted">
      <span className="grid size-10 place-items-center rounded-xl bg-surface-2">
        <Link2Off className="size-5" />
      </span>
      <p className="text-sm">{text}</p>
    </div>
  );
}
