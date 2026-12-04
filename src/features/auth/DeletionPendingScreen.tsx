import { useQueryClient } from '@tanstack/react-query';
import { motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { AnimatedNumber } from '@/components/ui/AnimatedNumber';
import { Button } from '@/components/ui/Button';
import { toast } from '@/components/ui/Toaster';
import { UserAvatar } from '@/components/UserAvatar';
import { spring } from '@/lib/motion';
import { cancelAccountDeletion, signOut } from './api';
import { meKey, type MyProfile } from './useMe';

const two = (n: number) => String(n).padStart(2, '0');

/** 탈퇴 대기 중인 계정으로 로그인했을 때: 남은 시간 + 복구 / 로그아웃 */
export function DeletionPendingScreen({ me }: { me: MyProfile }) {
  const qc = useQueryClient();
  const deadline = new Date(me.deletionScheduledFor!).getTime();
  const [now, setNow] = useState(() => Date.now());
  const [pending, setPending] = useState(false);

  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);

  const left = Math.max(0, deadline - now);
  const expired = left === 0;

  // 기한이 지나면 서버가 곧 계정을 삭제하므로 이 기기에서도 로그아웃
  useEffect(() => {
    if (expired) void signOut();
  }, [expired]);

  const restore = async () => {
    setPending(true);
    try {
      await cancelAccountDeletion();
      qc.setQueryData<MyProfile>(meKey(me.id), (p) => (p ? { ...p, deletionScheduledFor: null } : p));
      toast('계정을 복구했어요. 다시 만나서 반가워요!', 'success');
    } catch (e) {
      toast((e as Error).message, 'danger');
      setPending(false);
    }
  };

  const s = Math.floor(left / 1000);
  const parts = [
    { v: Math.floor(s / 86400), unit: '일', fmt: String },
    { v: Math.floor((s % 86400) / 3600), unit: '시간', fmt: two },
    { v: Math.floor((s % 3600) / 60), unit: '분', fmt: two },
    { v: s % 60, unit: '초', fmt: two },
  ];

  return (
    <div className="grid min-h-dvh place-items-center bg-bg px-5 py-16 text-text">
      <motion.div
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={spring.gentle}
        className="w-full max-w-md text-center"
      >
        <UserAvatar name={me.displayName} url={me.avatarUrl} className="mx-auto size-16 text-2xl" />
        <h1 className="mt-5 text-2xl font-semibold tracking-tight">탈퇴 대기 중인 계정이에요</h1>
        <p className="mt-2 text-[15px] text-text-muted">
          <span className="font-medium text-text">{me.displayName}</span> 님의 계정은 아래 시간이 지나면 완전히 삭제돼요.
          <br />
          그 전에 복구하면 모든 것이 그대로 돌아와요.
        </p>

        <div className="mt-8 grid grid-cols-4 gap-2" role="timer" aria-label="완전 삭제까지 남은 시간">
          {parts.map((p) => (
            <div key={p.unit} className="rounded-xl border border-border bg-surface py-3">
              <AnimatedNumber value={p.v} format={p.fmt} className="text-2xl font-semibold" />
              <div className="mt-0.5 text-xs text-text-subtle">{p.unit}</div>
            </div>
          ))}
        </div>
        <p className="mt-3 text-xs text-text-subtle">
          {new Date(deadline).toLocaleString('ko-KR', { dateStyle: 'long', timeStyle: 'short' })} 삭제 예정
        </p>

        <div className="mt-8 flex flex-col gap-2">
          <Button variant="primary" className="h-11 text-[15px]" loading={pending} disabled={expired} onClick={restore}>
            계정 복구하기
          </Button>
          <Button variant="ghost" className="h-11" disabled={pending} onClick={() => void signOut()}>
            로그아웃
          </Button>
        </div>
      </motion.div>
    </div>
  );
}
